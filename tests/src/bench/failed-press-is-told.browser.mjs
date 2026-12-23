/* global process, console, document, window, URL, fetch */
// When Day, Week or Continue fails, the player is told beside the buttons, in the game's own words,
// and the same button works again. The server is made to refuse each press once, with a reason that
// holds a record id: the reason shows in dev mode only. A drawn place by default; BENCH_SEED replays
// one, SHOTS_DIR saves the pictures.
// Run against a fresh bench: node tests/src/bench/failed-press-is-told.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { finishTalk, startLife } from "../../support/start-life.mjs";

const SAID = JSON.parse(
  readFileSync(
    new URL("../../../src/bench/data/controls.json", import.meta.url),
    "utf8",
  ),
).time.failed;
const REASON = "No scene on record for person_0123456789abcdef.";
/** Weeks played looking for a scene that stops the day. */
const WEEKS = 40;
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

try {
  await page.route("**/api/newlife*", (route) => {
    const url = new URL(route.request().url());
    if (process.env.BENCH_SEED)
      url.searchParams.set("seed", process.env.BENCH_SEED);
    return route.continue({ url: url.toString() });
  });
  // `startLife` prints the seed and the place.
  await startLife(page, {
    url: `http://localhost:${process.env.BENCH_PORT ?? 3000}/play`,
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
  assert.deepEqual(faults, []);
  console.log("PASS a press that fails is told, and works when pressed again");
} finally {
  await browser.close();
}
