/* global process, URL, URLSearchParams, console, document */
// Buying an ad is a scene (owner: every campaign act is a scene): the
// outlet with the player at it, then what the buy cost and how many it reached. Usage: SEED=<seed> node tests/src/bench/ad-buy.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { boardButton, openCampaign } from "../../support/campaign-board.mjs";
import { devModeOn, devDonorsGive } from "../../support/dev-setup.mjs";

const shots = process.argv[2];
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
// Every wording the bank has for an ad that could not run before any money came in: none raised, or no time for sale.
const NONE = Object.values(
  JSON.parse(readFileSync("data/english/parts/campaign-standing.json", "utf8"))
    .parts,
)
  .filter((part) => /^ad-none-(unraised|unsold)$/.test(part.tag?.key ?? ""))
  .map(
    (part) =>
      new RegExp(
        `^${part.text.replaceAll(/[.$]/g, "\\$&").replaceAll(/\{\w+\}/g, ".+")}$`,
      ),
  );
assert.ok(NONE.length, "the bank has no line for an ad that could not run");
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(`${base}/play`);
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "nonbinary",
    birthYear: 1980,
    birthMonth: 6,
    birthDay: 15,
  });
  const seed =
    process.env.SEED ??
    (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, date: "2026-10-12", person })}`,
    { timeout: 300000 },
  );
  await page.reload();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log(
    "Seed:",
    seed,
    "Place:",
    await page.locator("#card-place").innerText(),
  );
  // Filing opens on a set day: the weeks go by until a race is open.
  const filed = (await fileWhenFilingOpens(page)).filingId;
  assert.ok(filed, "the player could file for nothing in this town");
  // The campaign holds nothing yet: the ad cannot be bought, and says so.
  await openCampaign(page);
  const buy = async () => {
    const ask = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/campaign/act",
    );
    await boardButton(page, "ad").click();
    const result = await (await ask).json();
    await page.locator("#talk:visible").waitFor();
    await page.waitForTimeout(900);
    return {
      result,
      text: (await page.locator("#talk-lines").innerText()).trim(),
    };
  };
  const none = await buy();
  assert.equal(none.result.spentMinor, 0);
  assert.equal(none.text, none.result.line);
  assert.ok(
    NONE.some((line) => line.test(none.text)),
    `not one of the bank's lines for an ad that could not run: ${none.text}`,
  );
  // Money comes in from the donors, the campaign day's own raise-money choice (dev mode, on the Calendar).
  // Options opens from the room, so the menu is closed once the ad's scene is lived through.
  await openCampaign(page);
  await page.locator("#sheet-close").click();
  await devModeOn(page);
  const gave = await devDonorsGive(page);
  assert.ok(gave.raisedMinor > 0, "no donor gave the campaign anything");
  // Leave the card and come back, so it shows what the campaign holds now.
  await page.locator('#rings [data-tab="calendar"]').click();
  await page.locator(".calendar-board").waitFor();
  await openCampaign(page);
  const bought = await buy();
  assert.ok(bought.result.spentMinor > 0, "the buy spent nothing");
  assert.equal(bought.text, bought.result.line);
  assert.match(bought.text, /\$[\d,]+/);
  assert.ok(bought.text.includes(String(bought.result.reached)), bought.text);
  console.log("Bought:", bought.text);
  if (shots) await page.screenshot({ path: `${shots}/ad-1-1440x900.png` });
  console.log("No money:", none.text);
  assert.deepEqual(errors, []);
  console.log("ad buy: pass");
} finally {
  await browser.close();
}
