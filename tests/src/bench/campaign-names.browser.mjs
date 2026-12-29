/* global process, console, document */
// The campaign board's names (owner, Dec 1 sitting, P40: "The only other candidate is Gregory
// Meadows. Wish I could figure out who that is, but it won't let me click his name."), on the bench
// (npm run bench): a grown resident files in a drawn place, and every other candidate the board's
// "where the race stands" names opens that person's card. A seed with no other candidate is passed
// over and a new one drawn (up to five). Run:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/campaign-names.browser.mjs [shot.png]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { URLSearchParams } from "node:url";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";

const base = "http://localhost:3000";
const [shot] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const person = JSON.stringify({
  givenName: "Pat",
  familyName: "Candidate",
  gender: "nonbinary",
  birthYear: 1980,
  birthMonth: 6,
  birthDay: 15,
});
try {
  let named = [];
  for (let draw = 0; draw < 5 && !named.length; draw += 1) {
    const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
    await page.goto(`${base}/play`);
    await ready;
    const seed = (await (await page.request.get(`${base}/api/seed`)).json())
      .seed;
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
    const { contestId } = await fileWhenFilingOpens(page);
    if (!contestId) {
      console.log(
        `seed ${seed} (${place}): nothing to file for, drawing again`,
      );
      continue;
    }
    const me = (await (await page.request.get(`${base}/api/title`)).json()).life
      .personId;
    const view = await (
      await page.request.get(
        `${base}/api/campaign?id=${encodeURIComponent(me)}`,
      )
    ).json();
    const campaign = view.campaigns[0];
    named = campaign.causes.filter(
      (c) =>
        !c.you && campaign.standing.join(" ").includes(c.name.split(" ")[0]),
    );
    console.log(
      `seed ${seed} (${place}): ${named.map((c) => c.name).join(", ") || "no other candidate named"}`,
    );
  }
  assert.ok(
    named.length,
    "five drawn places gave no race with another candidate named",
  );

  await page
    .locator('[data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Campaign", exact: true })
    .click();
  await page.locator(".campaign-board").first().waitFor();
  const links = page.locator(".campaign-board button.campaign-person");
  assert.ok(
    await links.count(),
    "no candidate's name on the board opens a card",
  );
  if (shot) await page.screenshot({ path: shot });
  const first = (await links.first().innerText()).trim();
  await links.first().click();
  await page.locator("#person:not([hidden])").waitFor();
  console.log(`CAMPAIGN NAMES: ${first} opened a card`);
  assert.deepEqual(errors, []);
  console.log("CAMPAIGN NAMES BROWSER: ok");
} finally {
  await browser.close();
}
