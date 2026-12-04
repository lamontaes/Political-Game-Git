/* global process, URL, URLSearchParams, console, document */
// The campaign board names its race (the 2026-11-04 mock; owner's ruling on the
// board, Oct 27): across the top the office running for, the day it is decided in
// words, and the money raised once, large. A player files in a drawn place, opens
// Politics > Campaign and reads the head against what /api/campaign gave the board.
// BENCH_SEED replays one world. Run against a fresh bench on port 3000:
//   node tests/src/bench/campaign-board-head.browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { moneyWords } from "../../../src/english/plain-words.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  // A grown resident, so the records let them file for the town's offices.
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
  await page.locator("#front-continue").waitFor();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  const place = await page.locator("#card-place").innerText();
  const where = `${place}, seed ${seed}`;
  console.log("Seed:", seed, "Place:", place);
  const { contestId } = await fileWhenFilingOpens(page);
  assert.ok(contestId, `${where}: the player could file for nothing`);
  await page
    .locator('[data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  const served = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/campaign",
  );
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  const campaigns = (await (await served).json()).campaigns;
  await page.locator(".campaign-board").first().waitFor();
  const head = await page.locator(".campaign-head").first().innerText();
  const title = await page
    .locator(".campaign-head h2")
    .first()
    .evaluate((n) => n.textContent.trim());
  const contest = campaigns[0].contest;
  assert.ok(contest?.title, `${where}: the board's race has no title`);
  assert.equal(title, contest.title, `${where}: the head names the race`);
  assert.ok(head.includes("Election day"), `${where}: no election day`);
  assert.ok(
    !/\d{4}-\d{2}-\d{2}/.test(head),
    `${where}: the election day is not in words: ${head}`,
  );
  // The money raised stands once, in the head.
  const body = await page.locator("#sheet-body").innerText();
  assert.equal(
    body.split("Raised").length - 1,
    1,
    `${where}: "Raised" should stand once`,
  );
  assert.ok(head.includes("Raised"), `${where}: Raised is not in the head`);
  const raised = await page
    .locator(".campaign-head .money-figure")
    .first()
    .innerText();
  assert.equal(
    raised.trim(),
    moneyWords(campaigns[0].campaign.raisedMinor),
    `${where}: the head's money is the campaign's raised amount`,
  );
  assert.ok(!body.includes("undefined"), `${where}: undefined on the board`);
  if (process.env.SHOT_DIR)
    await page.screenshot({
      path: `${process.env.SHOT_DIR}/campaign-head.png`,
    });
  assert.deepEqual(errors, [], `${where}: page errors`);
  console.log(
    `ok: ${where}: the board heads "${title}" | ${head.replace(/\n+/g, " | ")}`,
  );
} finally {
  await browser.close();
}
