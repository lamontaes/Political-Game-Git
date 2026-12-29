/* global process, console, document, getComputedStyle */
// Metrics opens on numbers and draws a measure's line only when it is clicked (owner,
// Nov 12; the drawing approved Dec 28). In a drawn place at 1440x900: the page opens with
// big figures and the table and no line; a click puts the measure's line, with each year's
// value written on it, where the figures were; a second click brings the figures back; no
// area, state or country page scrolls; and nothing on it is a bar or a pie.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";

const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
try {
  const life = await startLife(page, { fresh: true });
  await page
    .locator('#rings [data-tab="politics"]')
    .first()
    .evaluate((b) => b.click());
  await page.locator("#sheet button", { hasText: "Metrics" }).first().click();
  await page.locator(".metrics-screen").waitFor();

  const look = () =>
    page.evaluate(() => {
      const body = document.getElementById("sheet-body");
      const count = (selector) => document.querySelectorAll(selector).length;
      return {
        cards: count(".metrics-card"),
        rows: count("button.metrics-row"),
        lines: count(".metrics-screen polyline"),
        values: count(".metrics-screen text.trend-value"),
        years: count(".metrics-screen text.trend-year"),
        bars: count(
          ".metrics-screen rect, .metrics-screen path, .metrics-screen circle:not(.trend-dot)",
        ),
        over: body.scrollHeight - body.clientHeight,
        card: getComputedStyle(document.getElementById("card")).visibility,
      };
    });

  const places = page.locator(".metrics-level");
  let drawn = 0;
  for (let place = 0; place < (await places.count()); place++) {
    await places.nth(place).click();
    const areas = page.locator(".metrics-area");
    for (let at = 0; at < Math.max(1, await areas.count()); at++) {
      if (await areas.count()) await areas.nth(at).click();
      const opened = await look();
      const where = `${life.placeName} (seed ${life.seed}), place ${place}, area ${at}`;
      assert.equal(opened.lines, 0, `${where}: a line was drawn unasked`);
      assert.ok(opened.cards > 0 && opened.cards <= 4, `${where}: no figures`);
      assert.ok(opened.over <= 1, `${where}: scrolls by ${opened.over}`);
      assert.equal(opened.card, "visible", `${where}: the clock is hidden`);
      if (!opened.rows) continue;
      const row = page.locator("button.metrics-row").first();
      const key = await row.getAttribute("data-measure");
      await row.click();
      await page.waitForSelector(`.metrics-screen[data-measure="${key}"]`);
      const clicked = await look();
      assert.equal(clicked.lines, 1, `${where}: ${key} drew no line`);
      assert.equal(clicked.cards, 0, `${where}: figures beside the line`);
      assert.equal(clicked.bars, 0, `${where}: bars or pies drawn`);
      assert.ok(
        clicked.values >= 2 && clicked.values === clicked.years,
        `${where}: each year needs its value written on the line`,
      );
      assert.ok(clicked.over <= 1, `${where}: line scrolls by ${clicked.over}`);
      await page.locator(`button.metrics-row[data-measure="${key}"]`).click();
      const again = await look();
      assert.equal(again.lines, 0, `${where}: a second click kept the line`);
      assert.equal(again.cards, opened.cards, `${where}: figures not back`);
      drawn++;
    }
  }
  assert.ok(drawn > 0, "no measure opened a line");
  console.log(`metrics-timeline: ${drawn} pages drew a line on a click`);
} finally {
  await browser.close();
}
