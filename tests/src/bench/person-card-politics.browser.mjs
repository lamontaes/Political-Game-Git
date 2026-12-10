/* global process, URL, console, document, getComputedStyle, requestAnimationFrame */
// The person card opened from Politics stands as the People card does: the bust in its own column
// and the name beside it, not under it (S8, Dec 3; Yigo, Guam, seed fee68eee: the card's column was
// 320 px for a 440 px bust, so the bust slid under the name and its column scrolled sideways).
// Draws up to six places, opens up to six names on Politics > Government, and checks each card's geometry:
// the name beside the bust, no sideways scroll, and (S11) no column running past the panel: a story longer than
// its section scrolls inside it, ending on a whole line (no line cut at a box's edge). How far the card runs past the panel is printed.
// BENCH_SEED replays one world. Run against a fresh bench: node tests/src/bench/person-card-politics.browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";
import { scanClipped, scanScrollers } from "../../support/ui-look-scan.mjs";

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
      // The card fits its story again once the faces are in: wait for them, then two frames.
      await page.evaluate(() =>
        document.fonts.ready.then(
          () =>
            new Promise((done) =>
              requestAnimationFrame(() => requestAnimationFrame(done)),
            ),
        ),
      );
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
          // How far any column of the card runs past the foot of its panel.
          past: Math.max(
            ...[
              ...document.querySelectorAll(
                "#person .strip-screen, #person .mx3left, #person .mx3main, #person .mx3col",
              ),
            ].map((n) => n.getBoundingClientRect().bottom - panel.bottom),
          ),
          // Whether the story is longer than its section (printed, so a run says if one scrolled).
          scrolls: (() => {
            const body = document.querySelector("#person [data-life] .secbody");
            return Boolean(body && body.scrollHeight > body.clientHeight + 1);
          })(),
          // A story longer than its section scrolls inside that section.
          storyCut: (() => {
            const body = document.querySelector("#person [data-life] .secbody");
            return Boolean(
              body &&
              body.scrollHeight > body.clientHeight + 1 &&
              !["auto", "scroll"].includes(getComputedStyle(body).overflowY),
            );
          })(),
        };
      });
      console.log(
        `Seed: ${life.seed} Place: ${life.placeName}; ${geometry.who}: bust right ${Math.round(geometry.bust.right)}, name left ${Math.round(geometry.name.left)}, past the panel ${Math.round(geometry.past)}, story scrolls: ${geometry.scrolls ? "yes" : "no"}`,
      );
      assert.ok(
        geometry.name.left >= geometry.bust.right - 1,
        `${where}: ${geometry.who}'s name starts at ${Math.round(geometry.name.left)}, under the bust that ends at ${Math.round(geometry.bust.right)}`,
      );
      assert.ok(
        geometry.past <= 1,
        `${where}: ${geometry.who}'s card runs ${Math.round(geometry.past)} px past the panel`,
      );
      assert.ok(
        !geometry.storyCut,
        `${where}: ${geometry.who}'s story is longer than its section and does not scroll`,
      );
      assert.ok(
        geometry.sideways <= 1,
        `${where}: the bust column scrolls sideways by ${geometry.sideways} px`,
      );
      assert.deepEqual(
        await page.evaluate(scanClipped, "#person"),
        [],
        `${where}: a line of ${geometry.who}'s card is cut at a box's edge`,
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
