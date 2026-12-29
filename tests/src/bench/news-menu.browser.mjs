/* global process, URL, console, document */
// One news look (owner, Dec 1, P29, C22, S24: "Two news looks", "The pop-up covers the date card's Day
// and Week buttons", "The tab row wraps, with 'Nation' alone on a second line"), on the bench
// (npm run bench), a new life in a drawn place on its first evening: the toast's Open opens the News
// menu on that very story, with no second reader pop-up in the page; the menu leaves the date card's
// Day and Week where they were, at two window sizes; and ten papers' tabs sit on one row. Run:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/news-menu.browser.mjs [shots dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { playOpening } from "../../support/start-life.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const [shots] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  const made = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
    { timeout: 300000 },
  );
  await page.locator("#new-life").click();
  if (await page.locator("#new-advanced").isVisible())
    await page.locator("#new-advanced").click();
  await page.locator("#new-world").click();
  const response = await made;
  assert.equal(response.status(), 200);
  await playOpening(page, (await response.json()).sceneMomentId ?? null);
  const seed = new URL(response.url()).searchParams.get("seed");
  await page.locator("#news-surface:not([hidden])").waitFor();
  console.log(
    "Place:",
    await page.locator("#card-place").innerText(),
    "Seed:",
    seed,
  );

  // The Day and Week buttons' centers, before any menu is open.
  const centers = () =>
    page.evaluate(() =>
      ["Day", "Week"].map((name) => {
        const button = [...document.querySelectorAll("#card button")].find(
          (b) => b.textContent.trim() === name,
        );
        const r = button.getBoundingClientRect();
        return [name, r.left + r.width / 2, r.top + r.height / 2];
      }),
    );
  const topmost = (points) =>
    page.evaluate(
      (list) =>
        list.map(([name, x, y]) => {
          const hit = document.elementFromPoint(x, y);
          return [name, hit?.closest("#sheet") ? "sheet" : "other"];
        }),
      points,
    );
  const points = await centers();
  assert.equal(points.length, 2, "the date card has Day and Week");

  // The toast's Open: the News menu, on that story.
  const headline = await page.locator("#news-surface-headline").innerText();
  await page.locator("#news-surface-open").click();
  await page.locator(".news-board .news-story.lead").waitFor();
  assert.equal(
    await page.locator("#news-reader").count(),
    0,
    "a second news reader is still in the page",
  );
  assert.equal(
    (await page.locator(".news-story.lead .news-headline").innerText()).trim(),
    headline.trim(),
    "the menu did not open on the toast's story",
  );
  if (shots) await page.screenshot({ path: `${shots}/news-open-1440x900.png` });

  // The menu never sits over Day and Week unless every other menu does too.
  const covered = async () => {
    const hits = await topmost(points);
    return hits.filter(([, who]) => who === "sheet").map(([name]) => name);
  };
  const newsCovers = await covered();
  await page.locator("#sheet-close").click();
  await page.locator('.side-button[data-tab="journal"]').click();
  await page.locator("#sheet-body").waitFor();
  const journalCovers = await covered();
  assert.deepEqual(
    newsCovers,
    journalCovers,
    `News covers ${newsCovers} but the Journal covers ${journalCovers}`,
  );
  await page.locator("#sheet-close").click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.locator('.side-button[data-tab="news"]').click();
  await page.locator(".news-board").waitFor();
  const small = await centers();
  const newsCoversSmall = await topmost(small).then((hits) =>
    hits.filter(([, who]) => who === "sheet").map(([name]) => name),
  );
  await page.locator("#sheet-close").click();
  await page.locator('.side-button[data-tab="journal"]').click();
  await page.locator("#sheet-body").waitFor();
  const journalCoversSmall = await topmost(small).then((hits) =>
    hits.filter(([, who]) => who === "sheet").map(([name]) => name),
  );
  assert.deepEqual(newsCoversSmall, journalCoversSmall);
  await page.locator("#sheet-close").click();

  // Ten papers' tabs (a place with the TV stations, the networks and the shows) sit on one row.
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await page.locator('.side-button[data-tab="news"]').click();
    await page.locator(".news-board .tab-rail").waitFor();
    const rows = await page.evaluate(() => {
      const rail = document.querySelector(".news-board .tab-rail");
      const names = [
        "The Marietta Gazette",
        "WAQJ-TV",
        "WELR-TV",
        "WBHR-TV",
        "WSCA-TV",
        "Liberty News Network",
        "Lodestar News Network",
        "Straight Talk Show",
        "The American Ledger",
        "The Crossroads",
      ];
      const first = rail.querySelector(".tab");
      rail.replaceChildren(
        ...names.map((name) => {
          const tab = first.cloneNode(true);
          tab.textContent = name;
          return tab;
        }),
      );
      const tops = new Set(
        [...rail.querySelectorAll(".tab")].map((tab) => tab.offsetTop),
      );
      return {
        rows: tops.size,
        overflow: rail.scrollWidth - rail.clientWidth,
        railWidth: rail.clientWidth,
      };
    });
    assert.equal(
      rows.rows,
      1,
      `${width}x${height}: the news tabs wrap onto ${rows.rows} rows`,
    );
    assert.ok(
      rows.overflow <= 1,
      `${width}x${height}: the tab row runs ${rows.overflow}px past its box`,
    );
    if (shots)
      await page.screenshot({
        path: `${shots}/news-tabs-${width}x${height}.png`,
      });
    await page.locator("#sheet-close").click();
  }
  assert.deepEqual(errors, []);
  console.log("NEWS MENU BROWSER: ok");
} finally {
  await browser.close();
}
