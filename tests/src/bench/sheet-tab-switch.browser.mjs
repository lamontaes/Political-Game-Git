/* global process, console, document, setTimeout */
// A tab switched to shows nothing of the tab it left while it loads (the look check's Person card
// click timed out on a name still on the page from the Elections race page, after Government had
// taken its place; a player could click the same stale name under the new tab's label). The sheet
// body is empty at once, the panel keeps its width, and the new tab's screen then fills it.
// Run against a fresh bench: node tests/src/bench/sheet-tab-switch.browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";

const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let slow = false;
// While `slow`, every Politics read waits: the tab being switched to is still loading.
await page.route("**/api/government?*", async (route) => {
  if (slow) await new Promise((resolve) => setTimeout(resolve, 2500));
  await route.continue();
});
try {
  await startLife(page, {
    url: `http://localhost:${process.env.BENCH_PORT ?? 3000}/play`,
  });
  console.log(
    "Place:",
    await page.locator("#card-place").innerText(),
    "Player:",
    await page.locator("#card-name").innerText(),
  );
  await page
    .locator('#rings [data-tab="politics"]')
    .first()
    .evaluate((e) => e.click());
  await page.locator("#sheet-tabs button", { hasText: "Elections" }).click();
  await page.locator("#sheet-body nav.pick-list").waitFor();
  const before = await page.evaluate(() => ({
    kids: document.getElementById("sheet-body").children.length,
    width: Math.round(
      document.getElementById("sheet").getBoundingClientRect().width,
    ),
  }));
  assert.ok(before.kids > 0, "the Elections page has nothing on it");
  slow = true;
  await page.locator("#sheet-tabs button", { hasText: "Parties" }).click();
  await page.waitForTimeout(400);
  const during = await page.evaluate(() => ({
    kids: document.getElementById("sheet-body").children.length,
    names: document.querySelectorAll("#sheet-body .pick, #sheet-body .nm")
      .length,
    width: Math.round(
      document.getElementById("sheet").getBoundingClientRect().width,
    ),
  }));
  console.log(
    `before ${JSON.stringify(before)} while loading ${JSON.stringify(during)}`,
  );
  assert.equal(
    during.kids,
    0,
    "the Elections page is still on the sheet while Parties loads",
  );
  assert.equal(during.names, 0, "a name from the old tab can still be clicked");
  assert.ok(
    Math.abs(during.width - before.width) <= 2,
    `the panel jumped from ${before.width} to ${during.width} wide while loading`,
  );
  slow = false;
  await page.locator("#sheet-body .parties-screen").waitFor();
  assert.deepEqual(errors, []);
  console.log("sheet tab switch: pass");
} finally {
  await browser.close();
}
