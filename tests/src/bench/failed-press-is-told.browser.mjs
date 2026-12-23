/* global process, console, document, window, URL, fetch */
// When Day, Week or Continue fails, the player is told beside the buttons, in the game's own words,
// and the same button works again. A mark or a cast that fails is told on the ballot, which stays up
// as it was marked, so nobody thinks they voted who did not. The server is made to refuse each press
// once, with a reason that holds a record id: the reason shows in dev mode only. A drawn place by
// default; BENCH_SEED replays one (with BENCH_PLACE, and BENCH_DATE for a place that votes later,
// for the ballot), SHOTS_DIR saves the pictures.
// Run against a fresh bench: node --import tsx tests/src/bench/failed-press-is-told.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { drawPlace } from "../../../scripts/core2-year/place.ts";
import { electionInYear } from "../../../src/core2/elections-calendar.ts";
import { gameStartDate } from "../../../src/core2/game-start.ts";
import { placeStateKey } from "../../../src/core2/place-map.ts";
import { pageShape } from "../../support/ballot-pages.mjs";
import { finishTalk, startLife } from "../../support/start-life.mjs";
import { toElectionDay, toThePolls } from "../../support/to-the-polls.mjs";

const SAID = JSON.parse(
  readFileSync(
    new URL("../../../src/bench/data/controls.json", import.meta.url),
    "utf8",
  ),
).time.failed;
const REASON = "No scene on record for person_0123456789abcdef.";
/** Weeks played looking for a scene that stops the day. */
const WEEKS = 40;
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
/** The most places drawn for one with a race that day. */
const DRAWS = 5;
/** A town that votes in the game's first spring, or null: weeks of play, where most vote years on. */
const earlyVote = (place) => {
  const date = electionInYear({
    office: { level: "municipality", kind: "council", termYears: 4 },
    stateKey: placeStateKey(place),
    placeGeoid: place,
    year: Number(gameStartDate().slice(0, 4)),
    onDate: gameStartDate(),
  })?.electionDate;
  return date && Number(date.slice(5, 7)) <= 6 ? date : null;
};
const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: SHOTS ? 2 : 1,
});
page.setDefaultTimeout(120000);
const faults = [];
page.on("pageerror", (e) => faults.push(e.message));

const note = page.locator("#press-failed");
const free = (id) =>
  page.waitForFunction(
    (button) => !document.getElementById(button).disabled,
    id,
  );
/** Press the button with the server refusing once, see it told, then press it again. */
async function failsThenWorks(id, route, between = () => {}) {
  await free(id);
  let refused = 0;
  await page.route(
    route,
    async (r) => {
      refused += 1;
      await r.fulfill({ status: 400, json: { error: REASON } });
    },
    { times: 1 },
  );
  await page.locator(`#${id}`).click();
  await note.waitFor({ state: "visible" });
  assert.equal(refused, 1, `${id}: the server refused the press`);
  assert.equal((await note.innerText()).trim(), SAID, `${id}: what is said`);
  // It can really be seen: on the screen, inside the card, and nothing drawn over it.
  const seen = await page.locator("#press-failed-line").evaluate((line) => {
    const box = line.getBoundingClientRect();
    const card = document.getElementById("card").getBoundingClientRect();
    const on = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    return {
      whole:
        box.height > 10 &&
        box.left >= card.left &&
        box.right <= card.right &&
        box.top >= card.top &&
        box.bottom <= Math.min(card.bottom, window.innerHeight),
      uncovered: on === line,
    };
  });
  assert.deepEqual(seen, { whole: true, uncovered: true }, `${id}: in sight`);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${id}.png` });
  // Dev mode adds the reason itself.
  await page.evaluate(() => document.body.classList.add("dev"));
  assert.match(await note.innerText(), /person_0123456789abcdef/);
  await page.evaluate(() => document.body.classList.remove("dev"));
  await free(id);
  between();
  const answered = page.waitForResponse(route);
  await page.locator(`#${id}`).click();
  assert.equal((await answered).status(), 200, `${id}: the second press`);
  await note.waitFor({ state: "hidden" });
  console.log(`${id}: told, and pressed again it worked`);
}
/** Once the last press is over: the clock's buttons are free, a talk is open, or Continue is. */
const settled = () =>
  page.waitForFunction(() => {
    const up = (id) => {
      const node = document.getElementById(id);
      return !node.hidden && !node.disabled;
    };
    return up("week") || up("talk") || up("continue");
  });
/** Get through whatever stopped the day until the clock's buttons are free. */
async function rest() {
  await settled();
  while (await page.locator("#week").isDisabled()) {
    if (await page.locator("#talk").isVisible()) await finishTalk(page);
    else await page.locator("#continue").click();
    await settled();
  }
}
/** The ballot, each press refused once: it stays up as marked and says so, then the press works. */
async function ballotFailsThenWorks() {
  const run = process.env.BENCH_SEED ?? `failed-ballot-${Date.now()}`;
  const passed = [];
  let scene = null;
  for (let draw = 0; draw < DRAWS && !scene; draw += 1) {
    const seed = process.env.BENCH_PLACE ? run : `${run}:${draw}`;
    const place =
      process.env.BENCH_PLACE ??
      drawPlace(seed, "failed-ballot", (key) => Boolean(earlyVote(key))).key;
    const target = process.env.BENCH_DATE ?? earlyVote(place);
    assert.ok(target, `${place} does not vote in the first spring: BENCH_DATE`);
    console.log(`ballot: ${place}, seed ${seed}, voting ${target}`);
    ({ scene } = await toElectionDay(page, { base, place, seed, target }));
    if (!scene) passed.push(`${place} (${seed}): no race that day`);
  }
  assert.ok(scene, `no ballot to press: ${passed.join("; ")}`);
  await toThePolls(page);
  await page.locator("#ballot .ballot-know .ballot-person").first().waitFor();
  assert.deepEqual(await pageShape(page), {
    lopsided: false,
    picksUnder: 1,
    officeSizes: 1,
    picksFromNobody: 0,
  });
  const told = page.locator("#ballot-failed");
  const marks = () =>
    page.locator('#ballot .ballot-choice[aria-pressed="true"]').count();
  const refuse = async (route, button, marked) => {
    await page.route(
      route,
      (r) => r.fulfill({ status: 400, json: { error: REASON } }),
      { times: 1 },
    );
    await button.click();
    await told.waitFor({ state: "visible" });
    assert.equal((await told.innerText()).trim(), SAID, `${route}: is said`);
    assert.ok(await page.locator("#ballot").isVisible(), `${route}: ballot up`);
    assert.equal(await marks(), marked, `${route}: the marks stay`);
  };
  const first = page.locator("#ballot .ballot-choice").first();
  await refuse(/\/api\/polling-place\/mark/, first, 0);
  await first.click();
  await page
    .locator('#ballot .ballot-choice[aria-pressed="true"]')
    .first()
    .waitFor();
  assert.equal(await told.count(), 0, "the note goes once a mark works");
  while (await page.locator("#ballot-more").isVisible())
    await page.locator("#ballot-more").click();
  await refuse(/\/api\/polling-place\/cast/, page.locator("#ballot-cast"), 1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ballot.png` });
  const cast = page.waitForResponse(/\/api\/polling-place\/cast/);
  await page.locator("#ballot-cast").click();
  assert.equal((await cast).status(), 200, "the second cast");
  await page.locator("#ballot").waitFor({ state: "hidden" });
  console.log("ballot: told, and pressed again it worked");
}

try {
  await page.route("**/api/newlife*", (route) => {
    const url = new URL(route.request().url());
    if (process.env.BENCH_SEED)
      url.searchParams.set("seed", process.env.BENCH_SEED);
    return route.continue({ url: url.toString() });
  });
  // `startLife` prints the seed and the place.
  await startLife(page, {
    url: `${base}/play`,
    fresh: true,
  });
  await rest();
  await failsThenWorks("day", /\/api\/advance/);
  await rest();
  await failsThenWorks("week", /\/api\/advance/);
  await rest();
  // Continue is what the player has when the day is stopped for a scene that will not load.
  let loads = false;
  await page.route("**/api/story?*", (route) =>
    loads
      ? route.continue()
      : route.fulfill({ status: 400, json: { error: REASON } }),
  );
  let weeks = 0;
  while (!(await page.locator("#continue").isVisible())) {
    assert.ok((weeks += 1) <= WEEKS, `no scene stopped ${WEEKS} weeks`);
    await page.locator("#week").click();
    await settled();
  }
  assert.equal((await note.innerText()).trim(), SAID, "a scene did not load");
  // One stop can hold several scenes, and each that will not load is told in turn: Continue goes on
  // past one that failed twice to the next, and asks for the day only after the last.
  const scenes = await page.evaluate(async () => {
    const { life } = await (await fetch("/api/title")).json();
    return life.packet.stop.modules.filter(
      (row) =>
        row.kind === "interrupt" && row.moduleId === "p13-story-director",
    ).length;
  });
  assert.ok(scenes >= 1, "the stop holds the scene that failed");
  let asked = 0;
  const count = (request) => {
    if (new URL(request.url()).pathname === "/api/resume") asked += 1;
  };
  page.on("request", count);
  for (let next = 2; next <= scenes; next += 1) {
    await free("continue");
    await page.locator("#continue").click();
    await settled();
    await note.waitFor({ state: "visible" });
    assert.equal(
      (await note.innerText()).trim(),
      SAID,
      `scene ${next} of ${scenes} did not load`,
    );
  }
  page.off("request", count);
  assert.equal(asked, 0, "the day went on before every scene was told");
  console.log(`continue: the stop held ${scenes} scene(s), each told`);
  await failsThenWorks("continue", /\/api\/resume/, () => (loads = true));
  await page.unrouteAll();
  await ballotFailsThenWorks();
  assert.deepEqual(faults, []);
  console.log("PASS a press that fails is told, and works when pressed again");
} finally {
  await browser.close();
}
