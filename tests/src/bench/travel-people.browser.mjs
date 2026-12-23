/* global process, console, document, getComputedStyle */
// Travel's people (owner, Dec 1 sitting, P42 to P44: "Don't say why it's listed. Again, I hate these
// subtexts." "it shouldn't say who's there. It should say like people of interest. And it should be
// small." "it highlights, but I can't click on these people."), on the bench (npm run bench) with a
// life in progress: no place says why it is listed, the people at a place sit under a small
// "People of interest", and every name there opens that person's card. Run:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/travel-people.browser.mjs [shot.png]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const [shot] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  assert.ok(
    (await (await ready).json()).life,
    "no life in progress on the bench",
  );
  await page.locator("#front-continue:not([disabled])").click();
  await page.locator("#front").waitFor({ state: "hidden" });
  await page.waitForTimeout(1500);
  while (await page.locator("#returns .night-buttons button:visible").count()) {
    await page.locator("#returns .night-buttons button:visible").first().click();
    await page.waitForTimeout(800);
  }
  await page.locator('.ring[data-tab="travel"]').click();
  await page.locator(".travel-tile").first().waitFor();

  // Open each place: none says why it is listed; the first with people shows a small section
  // whose names open cards.
  const tiles = await page.locator(".travel-tile").count();
  let withPeople = 0;
  let checked = 0;
  for (let at = 0; at < tiles && checked < 3; at += 1) {
    await page.locator(".travel-tile").nth(at).click();
    await page.locator(".travel-hero h2").waitFor();
    await page.waitForTimeout(500);
    const text = await page.locator(".travel-detail").innerText();
    assert.doesNotMatch(
      text,
      /why it'?s listed/i,
      `place ${at} says why it is listed`,
    );
    assert.doesNotMatch(text, /who'?s there/i, `place ${at} says who is there`);
    const names = page.locator(".travel-people .nm");
    if (!(await names.count())) continue;
    withPeople += 1;
    const head = await page.locator(".travel-people .sechead").innerText();
    assert.match(head, /people of interest/i);
    const sizes = await page.evaluate(() => ({
      body: parseFloat(
        getComputedStyle(document.querySelector(".travel-people .hispeople"))
          .fontSize,
      ),
      head: parseFloat(
        getComputedStyle(document.querySelector(".travel-people .sechead"))
          .fontSize,
      ),
      read: parseFloat(
        getComputedStyle(document.querySelector(".travel-hero h2")).fontSize,
      ),
    }));
    assert.ok(
      sizes.body <= 15 && sizes.head <= 14 && sizes.read > sizes.body * 1.5,
      JSON.stringify(sizes),
    );
    if (shot && withPeople === 1) await page.screenshot({ path: shot });
    // A name opens that person's card.
    const name = (await names.first().innerText()).trim();
    await names.first().click();
    await page.locator("#person:not([hidden])").waitFor();
    const card = await page
      .locator("#card-name, #person-name, #person h2")
      .first()
      .innerText()
      .catch(() => "");
    console.log(`TRAVEL PEOPLE: ${name} opened a card (${card.slice(0, 40)})`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    await page.locator('.ring[data-tab="travel"]').click();
    await page.locator(".travel-tile").first().waitFor();
    checked += 1;
  }
  assert.ok(withPeople > 0, "no place showed people of interest");
  assert.deepEqual(errors, []);
  console.log(`TRAVEL PEOPLE BROWSER: ok (${withPeople} places with people)`);
} finally {
  await browser.close();
}
