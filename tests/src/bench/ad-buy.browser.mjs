/* global process, URL, URLSearchParams, console, document */
// Buying an ad says its price and reach first, and the player confirms: a
// campaign with no money is told so and charged nothing, a look at the price
// spends nothing, and the receipt holds what the player was told. Usage: SEED=<seed> node tests/src/bench/ad-buy.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chooseTrailAct } from "../../support/trail-act.mjs";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { openCampaignTrail } from "../../support/campaign-trail.mjs";
import { devModeOn, devDonorsGive } from "../../support/dev-setup.mjs";

const shots = process.argv[2];
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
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
  const price = async () => {
    const ask = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/campaign/quote",
    );
    await (await chooseTrailAct(page, /^Ad$/)).click();
    const quote = await (await ask).json();
    await page.locator("#sheet-body .row", { hasText: "Funds" }).waitFor();
    return quote;
  };
  const card = async () =>
    (await page.locator("#sheet-body").innerText()).trim();
  let mine;
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname === "/api/campaign" && url.searchParams.get("id"))
      mine = url.href;
  });
  const spent = async () => {
    assert.ok(mine, "the screen never read the campaign");
    const view = await (await page.request.get(mine)).json();
    return view.campaigns.find((c) => c.filing.id === filed).campaign
      .spentMinor;
  };
  await openCampaignTrail(page);
  const none = await price();
  assert.equal(none.costMinor, 0);
  assert.match(await card(), /0 people reached/);
  assert.equal(await page.getByRole("button", { name: /^Confirm/ }).count(), 0);
  assert.equal(await spent(), 0);
  // Money comes in from the donors, the campaign day's own raise-money choice (dev mode, on the Calendar).
  await page.locator("#sheet-close").click();
  await devModeOn(page);
  const gave = await devDonorsGive(page);
  assert.ok(gave.raisedMinor > 0, "no donor gave the campaign anything");
  // Leave the card and come back, so it shows what the campaign holds now.
  await page.locator('#rings [data-tab="calendar"]').click();
  await page.locator(".calendar-board").waitFor();
  await openCampaignTrail(page);
  const told = await price();
  assert.ok(told.costMinor > 0, "the ad had no price");
  assert.equal(await spent(), 0, "looking at the price spent money");
  if (shots) await page.screenshot({ path: `${shots}/ad-0-1440x900.png` });
  const act = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/campaign/act",
  );
  await page.getByRole("button", { name: /^Confirm/ }).click();
  const bought = await (await act).json();
  assert.equal(bought.spentMinor, told.costMinor);
  assert.equal(bought.audience, told.reach);
  assert.equal(await spent(), told.costMinor);
  await page.locator("#sheet-body .row", { hasText: "Paid" }).waitFor();
  const receipt = await card();
  assert.match(receipt, /\$[\d,]+/);
  console.log("Bought:", receipt.replaceAll("\n", " · "));
  if (shots) await page.screenshot({ path: `${shots}/ad-1-1440x900.png` });
  assert.deepEqual(errors, []);
  console.log("ad buy: pass");
} finally {
  await browser.close();
}
