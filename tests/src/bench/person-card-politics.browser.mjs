/* global process, URL, console */
// The person card opened from Politics stands as the People card does: the bust in its own column
// and the name beside it, not under it (S8, Dec 3; Yigo, Guam, seed fee68eee: the card's column was
// 320 px for a 440 px bust, so the bust slid under the name and its column scrolled sideways).
// Draws up to six places, opens the first name on Politics > Government, and checks the geometry.
// BENCH_SEED replays one world. Run against a fresh bench: node tests/src/bench/person-card-politics.browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";
import { scanScrollers } from "../../support/ui-look-scan.mjs";

const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER || undefined,
});
const passedOver = [];
let reached = 0;
try {
  for (let draw = 1; draw <= 6 && !reached; draw += 1) {
    const page = await (
      await browser.newContext({ viewport: { width: 1440, height: 900 } })
    ).newPage();
    page.setDefaultTimeout(120000);
    if (process.env.BENCH_SEED)
      await page.route("**/api/newlife*", (route) => {
        const url = new URL(route.request().url());
        url.searchParams.set("seed", process.env.BENCH_SEED);
        return route.continue({ url: url.toString() });
      });
    const life = await startLife(page, { fresh: true });
    const where = `${life.placeName} (seed ${life.seed})`;
    await page
      .locator('#rings [data-tab="politics"]')
      .first()
      .evaluate((e) => e.click());
    await page.waitForTimeout(900);
    await page
      .locator("#sheet-tabs button", { hasText: "Government" })
      .first()
      .click();
    await page.waitForTimeout(600);
    const name = page.locator("#sheet-body .nm").first();
    if (!(await name.count())) {
      passedOver.push(`${where}: no name on Government`);
      await page.context().close();
      continue;
    }
    await name.click();
    await page.locator("#person").waitFor({ state: "visible" });
    await page.waitForTimeout(900);
    const bust = page.locator("#person .mxbust").first();
    if (!(await bust.count())) {
      passedOver.push(`${where}: the card has no bust`);
      await page.context().close();
      continue;
    }
    const geometry = await page.evaluate(() => {
      const box = (selector) =>
        document.querySelector(selector)?.getBoundingClientRect();
      const left = document.querySelector("#person .mx3left");
      return {
        bust: box("#person .mxbust"),
        name: box("#person .strip-name"),
        column: box("#person .mx3left"),
        sideways: left.scrollWidth - left.clientWidth,
      };
    });
    console.log(
      `Seed: ${life.seed} Place: ${life.placeName}; bust right ${Math.round(geometry.bust.right)}, name left ${Math.round(geometry.name.left)}`,
    );
    assert.ok(
      geometry.name.left >= geometry.bust.right - 1,
      `${where}: the name starts at ${Math.round(geometry.name.left)}, under the bust that ends at ${Math.round(geometry.bust.right)}`,
    );
    assert.ok(
      geometry.sideways <= 1,
      `${where}: the bust column scrolls sideways by ${geometry.sideways} px`,
    );
    assert.deepEqual(
      (await page.evaluate(scanScrollers, "#person")).filter(
        (row) => !row.full,
      ),
      [],
      `${where}: the card scrolls with room to spare`,
    );
    reached += 1;
    await page.context().close();
  }
  for (const note of passedOver) console.log("passed over:", note);
  assert.ok(reached, "no drawn place gave a person card with a bust");
  console.log("ok: the card from Politics keeps its bust beside the name");
} finally {
  await browser.close();
}
