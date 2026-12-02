/* global process, console, document, URL */
// Politics → Government never cuts a line at the panel's foot (MENU-LOOK, "Menus never scroll as
// a page"): a body with many recent votes beside what is coming up shows the votes that fit,
// whole, and the rest are not drawn (no scrolling box, no arrows), so the last line under them is never cut at
// the panel's foot. BENCH_SEEDS (comma list) replays worlds; the default draws one place.
// Run against a fresh bench: node tests/src/bench/government-votes-fit.browser.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { playOpening } from "../../support/start-life.mjs";

// An empty seed draws a place; a named seed replays one (the ordinary run draws one place).
const seeds = (process.env.BENCH_SEEDS ?? "").split(",");
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const errors = [];
try {
  for (const seed of seeds) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(120000);
    page.on("pageerror", (e) => errors.push(e.message));
    if (seed)
      await page.route("**/api/newlife*", (route) => {
        const url = new URL(route.request().url());
        url.searchParams.set("seed", seed);
        return route.continue({ url: url.toString() });
      });
    const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
    await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
    await ready;
    const built = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/newlife",
      { timeout: 600000 },
    );
    await page.locator("#new-life").click();
    if (await page.locator("#new-advanced").isVisible())
      await page.locator("#new-advanced").click();
    await page.locator("#new-world").click();
    await playOpening(page, (await (await built).json()).sceneMomentId ?? null);
    await page.waitForFunction(() =>
      document.getElementById("card-name").textContent.trim(),
    );
    console.log(
      "Place:",
      await page.locator("#card-place").innerText(),
      "Seed:",
      new URL((await built).url()).searchParams.get("seed"),
    );
    await page
      .locator('#rings [data-tab="politics"]')
      .first()
      .evaluate((e) => e.click());
    await page.locator(".government-screen").waitFor();
    for (const level of ["Local", "State", "Federal"]) {
      const tab = page
        .locator("#sheet-body button, #sheet-body .tab")
        .filter({ hasText: new RegExp(`^${level}$`) })
        .first();
      if (await tab.count()) {
        await tab.click();
        await page.waitForTimeout(700);
      }
      const seen = await page.evaluate(() => {
        const body = document.getElementById("sheet-body");
        const foot = body.getBoundingClientRect().bottom;
        return {
          cut: [...body.querySelectorAll("*")]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              return (
                e.children.length === 0 &&
                e.textContent.trim() &&
                r.height > 0 &&
                r.bottom > foot + 1 &&
                !e.closest(".pager")
              );
            })
            .map((e) => e.textContent.trim().slice(0, 40)),
        };
      });
      console.log(`${level}: ${seen.cut.length} lines cut at the foot`);
      assert.deepEqual(seen.cut, [], `${level}: lines cut at the panel's foot`);
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log("PASS Government never cuts a line at the panel's foot");
} finally {
  await browser.close();
}
