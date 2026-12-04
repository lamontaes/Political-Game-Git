/* global process, console, document */
// A race the player is too young to file for says on its disabled File for it, on hover, the age
// to file, the player's age and the day they reach it (E23, Dec 4: the day was in the filing
// overlay until the Oct 28 sitting removed that rules panel; the Dec 1 ruling puts a refusal's
// reason on the disabled button). A fresh life on the bench (npm run bench) at a drawn place,
// the Elections page, each race's page in turn. Every race the player is too young for names a
// day in the reason; a place whose races are all open to the player is reported, not passed.
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/too-young-race-says-day.browser.mjs [shots dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { finishTalk, startLife } from "../../support/start-life.mjs";

const [shots] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(900000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  const life = await startLife(page, { fresh: true });
  console.log("Place:", life.placeName, "Seed:", life.seed);
  await finishTalk(page);
  const close = page.locator("#sheet-close");
  if (await close.isVisible()) await close.click();
  await page.locator('.ring[data-tab="politics"]').click();
  await page.locator("#sheet:not([hidden])").waitFor();
  await page.locator('#sheet-tabs [data-tab="campaigns"]').click();
  await page.locator("#sheet-body .roster-row").first().waitFor();
  const rows = page.locator("#sheet-body .roster-row[data-contest]");
  const count = await rows.count();
  const reasons = [];
  for (let at = 0; at < count; at += 1) {
    await rows.nth(at).click();
    await page.locator("#sheet-body .roster-page").waitFor();
    await page.waitForTimeout(300);
    const reason = await page.evaluate(() => {
      const stuck = [
        ...document.querySelectorAll(
          '#sheet-body [data-testid="file-for-it-disabled"]',
        ),
      ].find((b) => /age to file/i.test(b.dataset.reason ?? ""));
      return stuck ? stuck.dataset.reason : null;
    });
    if (reason) {
      reasons.push(reason);
      if (shots && reasons.length === 1) {
        const stuck = page
          .locator('#sheet-body [data-testid="file-for-it-disabled"]')
          .first();
        const box = await stuck.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.locator(".reason-plate:not([hidden])").waitFor();
        await page.screenshot({ path: `${shots}/too-young-race.png` });
        await page.mouse.move(4, 4);
      }
    }
  }
  console.log(`${count} races, ${reasons.length} too young:`);
  for (const reason of reasons) console.log(`   ${reason}`);
  assert.ok(
    reasons.length > 0,
    "no race the new player is too young for at this place",
  );
  // The year is always printed: the life starts at 18 and no minimum age sits within
  // a year of that, so the day is never in the current year (which the words drop).
  for (const reason of reasons)
    assert.match(
      reason,
      /You reach it on [A-Z][a-z]+ \d{1,2}, \d{4}\.$/,
      `no day in: ${reason}`,
    );
  assert.deepEqual(errors, [], "page errors");
  console.log("PASS a too-young race says the day the player reaches the age");
} finally {
  await browser.close();
}
