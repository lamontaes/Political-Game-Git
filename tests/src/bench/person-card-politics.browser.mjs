/* global process, URL, console, document, getComputedStyle */
// The person card opened from Politics stands as the People card does: the bust in its own column
// and the name beside it, not under it (S8, Dec 3; Yigo, Guam, seed fee68eee: the card's column was
// 320 px for a 440 px bust, so the bust slid under the name and its column scrolled sideways).
// Draws up to six places, opens up to six names on Politics > Government, and checks each card's geometry:
// the name beside the bust and no sideways scroll, and the card's body ends inside the panel, scrolling
// when its story is longer than it shows (S11). What each card holds beyond its panel is printed.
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
    const names = page.locator("#sheet-body .nm, #sheet-body .member-card");
    const total = Math.min(6, await names.count());
    if (!total) {
      passedOver.push(`${where}: no name on Government`);
      await page.context().close();
      continue;
    }
    let opened = 0;
    for (let at = 0; at < total; at += 1) {
      // A card's close brings back the Government page: open it afresh for the next name.
      if (at) {
        if (await page.locator("#person-close").isVisible())
          await page.locator("#person-close").click();
        if (!(await page.locator("#sheet-tabs").isVisible())) {
          await page
            .locator('#rings [data-tab="politics"]')
            .first()
            .evaluate((e) => e.click());
          await page.waitForTimeout(700);
        }
        await page
          .locator("#sheet-tabs button", { hasText: "Government" })
          .first()
          .click();
        await page.waitForTimeout(500);
      }
      await names.nth(at).click();
      await page.locator("#person").waitFor({ state: "visible" });
      await page.waitForTimeout(900);
      if (!(await page.locator("#person .mxbust").count())) continue;
      opened += 1;
      const geometry = await page.evaluate(() => {
        const box = (selector) =>
          document.querySelector(selector)?.getBoundingClientRect();
        const left = document.querySelector("#person .mx3left");
        const panel = box("#person");
        return {
          who: document.querySelector("#person .strip-name")?.textContent,
          bust: box("#person .mxbust"),
          name: box("#person .strip-name"),
          sideways: left.scrollWidth - left.clientWidth,
          // The card's body ends inside the panel, and a story longer than it shows scrolls there.
          body: (() => {
            const facts = document.querySelector("#person-facts");
            return {
              over: Math.round(
                facts.getBoundingClientRect().bottom - panel.bottom,
              ),
              longer: facts.scrollHeight - facts.clientHeight,
              scrolls: ["auto", "scroll"].includes(
                getComputedStyle(facts).overflowY,
              ),
            };
          })(),
        };
      });
      console.log(
        `Seed: ${life.seed} Place: ${life.placeName}; ${geometry.who}: bust right ${Math.round(geometry.bust.right)}, name left ${Math.round(geometry.name.left)}, the body runs ${geometry.body.over} px past the panel and holds ${geometry.body.longer} px more than it shows`,
      );
      assert.ok(
        geometry.name.left >= geometry.bust.right - 1,
        `${where}: ${geometry.who}'s name starts at ${Math.round(geometry.name.left)}, under the bust that ends at ${Math.round(geometry.bust.right)}`,
      );
      assert.ok(
        geometry.body.over <= 1,
        `${where}: ${geometry.who}'s card body runs ${geometry.body.over} px past the panel`,
      );
      assert.ok(
        geometry.body.longer <= 1 || geometry.body.scrolls,
        `${where}: ${geometry.who}'s card holds ${geometry.body.longer} px more than it shows and does not scroll`,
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
        `${where}: ${geometry.who}'s card scrolls with room to spare`,
      );
    }
    if (!opened) {
      passedOver.push(`${where}: no card had a bust`);
      await page.context().close();
      continue;
    }
    reached += 1;
    await page.context().close();
  }
  for (const note of passedOver) console.log("passed over:", note);
  assert.ok(reached, "no drawn place gave a person card with a bust");
  console.log("ok: the card from Politics keeps its bust beside the name");
} finally {
  await browser.close();
}
