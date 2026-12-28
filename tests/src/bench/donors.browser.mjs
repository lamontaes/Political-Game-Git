/* global process, URL, URLSearchParams, console, document */
// Call donors from the Campaigns screen: the list of people reached, each with
// what they gave or why not, and the raised total moving by the sum.
// Usage: BENCH_PORT=3121 BENCH_BROWSER=... node tests/src/bench/donors.browser.mjs <before|after>
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chooseTrailAct } from "../../support/trail-act.mjs";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { openCampaignTrail } from "../../support/campaign-trail.mjs";
const mode = process.argv[2] ?? "after";
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const out = process.argv[3] ?? "test-results/proof/donors";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1672, height: 941 } });
page.setDefaultTimeout(30000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
// The campaign board's money is the large figure: what the campaign has raised.
const dollarsIn = (text) => Number(text.replace(/[^0-9.]/g, ""));
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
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
  const placeName = await page.locator("#card-place").innerText();
  console.log("Seed:", seed, "Place:", placeName);
  // Filing opens on a set day: the weeks go by until a race is open.
  const filed = (await fileWhenFilingOpens(page)).contestId;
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
  const raisedBefore = dollarsIn(
    await page.locator(".campaign-head .money-figure").first().innerText(),
  );
  console.log("Raised before:", raisedBefore);
  await page.screenshot({ path: `${out}/${mode}-1-campaigns.png` });
  await openCampaignTrail(page);
  const calls = await chooseTrailAct(page, "Call donors");
  if (!(await calls.count())) {
    console.log(
      "Call donors is out of reach; the page says:",
      await page.locator(".travel-detail").innerText(),
    );
    await page.screenshot({ path: `${out}/${mode}-2-grayed.png` });
  } else {
    // The player starts the calls and each is its own request, shown as it
    // is answered; a call that stops the clock or brings someone to talk ends
    // the session there.
    const result = { calls: [] };
    page.on("response", async (r) => {
      if (new URL(r.url()).pathname !== "/api/campaign/day") return;
      const answer = await r.json();
      if (answer.paused) console.log("Paused by:", answer.packet?.kind);
      result.calls.push(...(answer.calls ?? []));
    });
    await calls.click();
    await page.getByRole("button", { name: "Start", exact: true }).click();
    const said = [];
    for (let i = 0; i < 80 && result.calls.length < 3; i += 1) {
      await page.waitForTimeout(500);
      if (!(await page.getByText("min per call").count())) break;
      said.push(await page.locator("#sheet-body").innerText());
    }
    await page.screenshot({ path: `${out}/${mode}-2-after-calls.png` });
    const stop = page.getByRole("button", { name: "Stop", exact: true });
    if (await stop.count()) await stop.click().catch(() => {});
    await page.waitForTimeout(2500);
    if (await page.getByText("min per call").count())
      said.push(await page.locator("#sheet-body").innerText());
    const body = said.join("\n");
    await page.waitForTimeout(500);
    if (await page.locator("#talk-next:visible").count())
      await page.locator("#talk-next").click();
    await page
      .locator('[data-tab="politics"]')
      .first()
      .evaluate((e) => e.click());
    await page
      .locator("#sheet-tabs")
      .getByRole("button", { name: "Campaign", exact: true })
      .click();
    await page.locator(".campaign-board").first().waitFor();
    const raisedAfter = dollarsIn(
      await page.locator(".campaign-head .money-figure").first().innerText(),
    );
    if (Number.isNaN(raisedAfter))
      console.log(
        "Sheet body:",
        body.slice(0, 600),
        JSON.stringify(result).slice(0, 600),
      );
    console.log("Raised after:", raisedAfter);
    if (mode === "after") {
      const sum = result.calls.reduce((t, c) => t + c.givenMinor, 0);
      assert.ok(result.calls.length > 0, "the call reached people");
      assert.equal(Math.round((raisedAfter - raisedBefore) * 100), sum);
      for (const call of result.calls) {
        assert.ok(call.line.includes(call.name), call.line);
      }
      console.log("People:", result.calls.map((c) => c.line).join(" | "));
      assert.ok(
        body.includes(result.calls[0].line),
        `the call is shown: ${result.calls[0].line}`,
      );
    } else {
      console.log(
        "Before: the screen after the call reads:",
        (
          await page.locator(".campaign-head .money-figure").first().innerText()
        ).slice(0, 300),
      );
    }
  }
  assert.deepEqual(errors, []);
  console.log("PASS donors", mode);
} finally {
  await browser.close();
}
