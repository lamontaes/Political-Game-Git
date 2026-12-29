/* global process, URL, URLSearchParams, console, document */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { boardButton, openCampaign } from "../../support/campaign-board.mjs";
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1672, height: 941 } });
page.setDefaultTimeout(30000);
const errors = [];
const shots = process.env.CAMPAIGN_SHOTS ?? "test-results/proof";
page.on("pageerror", (e) => errors.push(e.message));
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  // A grown resident (born 1980), so the records let them file for the town's offices.
  const person = JSON.stringify({
    givenName: "Pat",
    familyName: "Candidate",
    gender: "nonbinary",
    birthYear: 1980,
    birthMonth: 6,
    birthDay: 15,
  });
  const seed = (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  const made = await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, date: "2026-10-12", person })}`,
    { timeout: 300000 },
  );
  assert.equal(made.status(), 200);
  console.log("Seed:", seed);
  await page.reload();
  await page.locator("#front-continue").waitFor();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log("Place:", await page.locator("#card-place").innerText());
  // File for the first office the player can: the records decide which.
  // Filing opens on a set day: the weeks go by until a race is open.
  const { contestId: filed, tried } = await fileWhenFilingOpens(page);
  console.log("Filed for:", filed, tried.join("\n"));
  assert.ok(filed, "the player could file for nothing in this town");
  await page
    .locator('[data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await page.locator(".campaign-board").first().waitFor();
  const body = await page.locator("#sheet-body").innerText();
  assert.ok(!body.includes("undefined"));
  // Every act is on the board itself, one button each (owner, Dec 1: "I shouldn't have to click
  // that every time"), with the player's own stands beside them.
  for (const act of [
    "doors",
    "calls",
    "event",
    "forum",
    "interview",
    "party",
    "volunteer",
    "endorsement",
    "ad",
    "poll",
    "speech",
    "where-i-stand",
  ])
    assert.equal(
      await page.locator(`[data-testid="board-${act}"]`).count(),
      1,
      `the board has exactly one "${act}" button`,
    );
  for (const act of ["mail", "contribute"])
    assert.equal(
      await page.locator(`[data-testid="campaign-${act}"]`).count(),
      1,
      `the board has exactly one "${act}" button`,
    );
  await page.screenshot({ path: `${shots}/campaign.png` });
  // Travel holds places to go and nothing of the campaign: the offices that take filings, and
  // the places the town's own records give (one can be a business with "Campaign" in its name).
  const served = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/goto",
  );
  await page.locator("#sheet-close").click();
  await page.locator('.side-button[data-tab="travel"]').click();
  await page.locator(".travel-tile").first().waitFor();
  const places = [
    ...(await (await served).json()).map((place) => place.name),
    // The way home, while the player is out.
    controls.travel.home,
  ];
  const tiles = await page
    .locator("#sheet-body .travel-tile")
    .evaluateAll((nodes) =>
      nodes.map((n) => ({
        title: n.dataset.place,
        filing: Boolean(n.dataset.filing),
      })),
    );
  console.log("Travel:", tiles.map((tile) => tile.title).join(" | "));
  assert.deepEqual(
    tiles
      .filter((tile) => !tile.filing && !places.includes(tile.title))
      .map((tile) => tile.title),
    [],
    "Travel shows something that is no place to go",
  );
  await page.screenshot({ path: `${shots}/travel.png` });
  await openCampaign(page);
  // Taking an interview and an event runs the engine's own act; each answers with its own record.
  for (const name of ["interview", "event"]) {
    const button = boardButton(page, name);
    if (await button.isDisabled()) {
      const why = await button.getAttribute("data-reason");
      assert.ok(why, `${name} is disabled and does not say why`);
      console.log(`${name}: not available today: ${why}`);
      continue;
    }
    const day = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/campaign/day",
    );
    await button.click();
    const result = await (await day).json();
    console.log(
      name,
      JSON.stringify({
        kind: result.kind,
        interview: result.interview,
        reached: result.reached,
        scene: result.scene?.place,
      }),
    );
    if (result.kind === "interview") assert.ok(result.interview?.id);
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${shots}/${result.kind}.png`,
    });
    await openCampaign(page);
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS every campaign act is on the Campaign board and Travel has none",
  );
} finally {
  await browser.close();
}
