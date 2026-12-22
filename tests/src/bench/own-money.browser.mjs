/* global process, URL, URLSearchParams, console, document */
// "Put in your own money" (the CTO's played run, Dec 22): the tile shows what the player
// holds, a sum typed there arrives in the campaign and the screen says so under Campaign,
// and with nothing left it says why nothing can go in. A player files in a drawn place,
// gives everything they hold, and reads the tile before and after.
// BENCH_SEED replays one world. Run against a fresh bench:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/own-money.browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { chooseTrailAct } from "../../support/trail-act.mjs";
import { moneyWords } from "../../../src/english/plain-words.mjs";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };

const words = controls.campaignContribute;
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: process.env.SHOT_DIR ? 2 : 1,
});
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const shot = (name) =>
  process.env.SHOT_DIR
    ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` })
    : undefined;
const campaign = async () =>
  (await (await page.request.get(`${base}/api/campaign`)).json()).campaigns[0];
const sheet = () => page.locator("#sheet-body").innerText();
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  // A working adult, so there is money to put in.
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "nonbinary",
    birthYear: 1980,
    birthMonth: 6,
    birthDay: 15,
  });
  const seed =
    process.env.BENCH_SEED ??
    (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  const made = await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, date: "2026-10-12", person })}`,
    { timeout: 300000 },
  );
  assert.equal(made.status(), 200);
  await page.reload();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  const where = `${await page.locator("#card-place").innerText()}, seed ${seed}`;
  console.log("Place:", where);
  const { contestId } = await fileWhenFilingOpens(page);
  assert.ok(contestId, `${where}: the player could file for nothing`);
  await page
    .locator('[data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await page.locator(".campaign-board").first().waitFor();
  await page
    .locator(".campaign-board, #sheet-body")
    .getByRole("button", { name: controls.campaignBoard.trail, exact: true })
    .first()
    .click();
  await chooseTrailAct(page, words.give);
  const before = await campaign();
  console.log(`Held: ${moneyWords(before.ownCashMinor)}`);
  assert.ok(
    before.ownCashMinor >= 100,
    `${where}: a working adult holds no money, so nothing can be proved here`,
  );
  const held = await sheet();
  assert.ok(
    held.includes(words.have) && held.includes(moneyWords(before.ownCashMinor)),
    `${where}: the tile doesn't show what the player has: ${held}`,
  );
  const give = page
    .locator("#sheet-body .action, #sheet-body button")
    .filter({ hasText: words.give })
    .last();
  assert.ok(await give.isDisabled(), `${where}: Give works with no amount`);
  await shot("own-1-before");
  const all = Math.floor(before.ownCashMinor / 100);
  await page.locator("#sheet-body .number-box").last().fill(String(all));
  await shot("own-2-typed");
  const heading = await page.locator("#sheet-title").innerText();
  const answered = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/campaign/act",
  );
  await give.click();
  await answered;
  await page.getByText(words.nothing).waitFor();
  const after = await campaign();
  assert.equal(
    after.campaign.raisedMinor - before.campaign.raisedMinor,
    all * 100,
    `${where}: the money didn't arrive in the campaign`,
  );
  const said = await sheet();
  assert.ok(
    said.includes(words.went.replace("{amount}", moneyWords(all * 100))),
    `${where}: the screen doesn't say what went in: ${said}`,
  );
  assert.equal(
    await page.locator("#sheet-title").innerText(),
    heading,
    `${where}: giving money left the Campaign screen`,
  );
  // Nothing left: the tile says so and offers no box to type in.
  assert.equal(
    await page.locator("#sheet-body .number-box").count(),
    0,
    `${where}: a box to type a sum in with no money to give`,
  );
  await shot("own-3-after");
  assert.deepEqual(errors, [], `${where}: page errors`);
  console.log(`PASS ${where}: ${moneyWords(all * 100)} went in`);
} finally {
  await browser.close();
}
