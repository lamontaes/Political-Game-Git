/* global process, URL, console, document, setTimeout */
// A second quick press of a vote at a meeting acts once and is never a page error
// (play-meeting-second-vote-press-page-error): a member of a local body in a drawn
// place reaches the meeting, presses Yes on the first item twice without waiting,
// and the panel shows one vote of theirs, the result, and no page error. The way
// to the meeting is meeting.browser.mjs's. BENCH_SEED replays; SHOTS_DIR saves it.
// Run against a fresh bench: node tests/src/bench/meeting-double-vote.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
const SHOTS = process.env.SHOTS_DIR;
/** Longest the way to a meeting may take: under the job step's own limit, so a stuck day is named. */
const LIMIT = 5 * 60000;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
/** Presses a button the loop just saw. One the page took away meanwhile was answered by the page: look again. */
const press = (button) =>
  button.click({ timeout: 3000 }).catch((error) => {
    if (error.name !== "TimeoutError") throw error;
  });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const visible = (id) =>
  page
    .locator(`#${id}`)
    .isVisible()
    .catch(() => false);
try {
  if (process.env.BENCH_SEED)
    await page.route("**/api/newlife*", (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("seed", process.env.BENCH_SEED);
      return route.continue({ url: url.toString() });
    });
  // A place can have no local body to sit on: take a new draw and name the one passed over.
  let seed = "";
  let names = [];
  let at = -1;
  for (let attempt = 1; attempt <= 5 && at < 0; attempt += 1) {
    const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
    await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
    await ready;
    await page.locator("#new-life").click();
    const built = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/newlife",
      { timeout: 600000 },
    );
    await page.locator("#new-advanced").click();
    await page.locator("#front-advanced:not([hidden])").waitFor();
    await page.locator("#advanced-build").click();
    seed = new URL((await built).url()).searchParams.get("seed");
    await page.locator("#front-pick:not([hidden])").waitFor();
    names = await page.locator("#pick-list button").allInnerTexts();
    // A meeting is a town's or a county's: a state's chamber, D.C.'s council among them, votes on
    // its floor. The list names each holder's term, and the server the level of the office.
    const holders = await (
      await page.request.get(
        new URL("/api/advanced/officeholders", page.url()).href,
      )
    ).json();
    const local = new Set(
      holders
        .filter((row) => !["state", "federal"].includes(row.level))
        .map((row) => row.termId),
    );
    const terms = await page
      .locator("#pick-list button")
      .evaluateAll((all) => all.map((button) => button.dataset.record));
    at = names.findIndex(
      (t, i) =>
        local.has(terms[i]) &&
        /council|commissioner|alderm|trustee|supervisor|selectm/i.test(t),
    );
    if (at < 0) console.log(`passed over draw ${attempt}: seed ${seed}`);
  }
  assert.ok(at >= 0, "no member of a body to step in as in five draws");
  await page.locator("#pick-list button").nth(at).click();
  await page.locator("#pick-play").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log(
    "Seed:",
    seed,
    "Place:",
    await page.locator("#card-place").innerText(),
    "Player:",
    names[at],
  );
  for (let i = 0; i < 20; i += 1) {
    if (await visible("talk-next")) await press(page.locator("#talk-next"));
    else if (await visible("continue")) await press(page.locator("#continue"));
    else if (!(await page.locator("#week").isDisabled())) break;
    await page.waitForTimeout(800);
  }
  // Draft the first bill the body has the power to pass.
  await page
    .locator('#rings [data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  await page.waitForTimeout(1200);
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Your office" })
    .click();
  // Writing a bill opens from the board: a list of subjects beside the chosen one's page.
  await page.locator('.office-board [data-act="write-a-bill"]').first().click();
  await page.locator(".draft-card .pick").first().waitFor();
  const picked = await page.evaluate(async () => {
    const option = [...document.querySelectorAll(".draft-card .pick")].find(
      (o) => !/Not a power|preempts|levy no|restricts/i.test(o.textContent),
    );
    if (!option) return null;
    option.click();
    await new Promise((done) => setTimeout(done, 100));
    return option.querySelector("b").textContent;
  });
  assert.ok(picked, "the body has no bill it may draft");
  await page
    .locator("#sheet-body button", { hasText: /^Draft$/ })
    .first()
    .click();
  await page.waitForTimeout(2500);
  await page.locator("#sheet-close").click();
  // On to the meeting: the bound is on the days played, not on the talks answered along the way.
  let panel = false;
  let days = 0;
  const from = Date.now();
  while (days < 120 && !panel) {
    if (Date.now() - from > LIMIT) {
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/meeting-held.png` });
      const held = await page.evaluate(() =>
        document.body.innerText.replace(/\s+/g, " ").slice(0, 600),
      );
      assert.fail(
        `seed ${seed}: no meeting after ${days} days and ${LIMIT / 60000} minutes; the screen says: ${held}`,
      );
    }
    if (await visible("meeting")) panel = true;
    // A committee they chair, or a bill on their desk: the first answer it offers.
    else if (await visible("desk"))
      await press(page.locator("#desk-items button:enabled:visible").first());
    else if (await visible("talk-next"))
      await press(page.locator("#talk-next"));
    else if (await visible("continue")) await press(page.locator("#continue"));
    else if (await visible("talk")) {
      const reply = page.locator("#talk-choices .reply").first();
      if (await reply.count()) await press(reply);
      else if (await visible("talk-leave"))
        await press(page.locator("#talk-leave"));
    } else if (!(await page.locator("#day").isDisabled())) {
      await page.locator("#day").click();
      days += 1;
    }
    await page.waitForTimeout(900);
  }
  assert.ok(panel, "no meeting in 120 days");
  await page.waitForTimeout(1500);
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/meeting-before-vote.png` });
  const first = page.locator("#meeting-items .meeting-item").first();
  const yes = first.locator(".meeting-acts button", { hasText: /^Yes$/ });
  // Two presses as a quick double-click lands them: the second before the panel redraws.
  await yes.evaluate((button) => {
    button.click();
    button.click();
  });
  await page.waitForTimeout(2500);
  if (SHOTS)
    await page.screenshot({ path: `${SHOTS}/meeting-double-vote.png` });
  const after = await page.evaluate(() => {
    const item = document.querySelector("#meeting-items .meeting-item");
    return {
      result: item.querySelector(".meeting-result")?.textContent.trim() ?? "",
      mine: item.querySelectorAll(
        ".meeting-member.you.vote-yes, .meeting-member.you.vote-no, .meeting-member.you.vote-abstain",
      ).length,
    };
  });
  console.log("after a double press of Yes:", after);
  assert.deepEqual(errors, [], `seed ${seed}: page errors`);
  assert.ok(after.result, `seed ${seed}: no result after the vote`);
  assert.equal(
    after.mine,
    1,
    `seed ${seed}: the player's vote is not shown once`,
  );
  console.log("PASS a double press of Yes votes once, with no page error");
} finally {
  await browser.close();
}
