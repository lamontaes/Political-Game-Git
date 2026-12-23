/* global process, console, document, URL, window, getComputedStyle */
// Loading worth watching, in a real browser on the bench (npm run bench):
// New Game in a place chosen in the creator (LOAD_PLACE "State|Town", default
// Storrs, Connecticut, the fixed town for path 3) shows, while the first scene is drawn, the world's story panel: a
// year counter that moves, journal lines that appear, and a
// story told in words, with no map. At 1440x900, 1280x800 and 1024x768 the
// panel sits inside the window, nothing is drawn past it and nothing in it
// scrolls. LOAD_SHOTS saves a
// picture per size.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { chooseTown } from "../../support/creator.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
// The place, as the creator names it: state, then town.
const [state, town] = (process.env.LOAD_PLACE ?? "Connecticut|Storrs").split(
  "|",
);
const shots = process.env.LOAD_SHOTS;
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(`${base}/play`);
  await page.locator("#new-life").click();
  await page.locator("#new-start").click();
  await page.locator("#cr-screen:not([hidden])").waitFor();
  await page.locator("[data-gender=female]").click();
  await page.locator("#cr-given").fill("Test");
  await page.locator("#cr-family").fill("Person");
  await page.waitForFunction(() => document.getElementById("cr-given").value);
  await chooseTown(page, { town, state });
  await page.locator("#cr-screen:not([hidden])").waitFor();
  const made = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
    { timeout: 600000 },
  );
  await page.locator("#cr-begin").click();
  // The lines run from the start, one after another, with no step named.
  await page.waitForFunction(
    () => document.querySelectorAll("#front-status span").length >= 3,
  );
  const lines = await page.locator("#front-status span").allInnerTexts();
  const { default: bank } = await import(
    "../../../data/english/parts/loading-steps.json",
    { with: { type: "json" } }
  );
  const said = new Set(bank.parts.map((part) => part.text));
  for (const line of lines)
    assert.ok(said.has(line), `${line} is not a loading line`);
  await page.locator("#loading-story:not([hidden])").waitFor();
  const firstYear = await page.locator("#loading-year").innerText();
  await page.waitForFunction(
    () => document.querySelectorAll("#loading-journal p").length >= 1,
  );
  const sizes = [
    [1440, 900],
    [1280, 800],
    [1024, 768],
  ];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const fit = await page.evaluate(() => {
      const panel = document.getElementById("front");
      const box = panel.getBoundingClientRect();
      const journal = document.getElementById("loading-journal");
      return {
        inside:
          box.left >= 0 &&
          box.top >= 0 &&
          box.right <= window.innerWidth &&
          box.bottom <= window.innerHeight,
        journalScrollbar: getComputedStyle(journal).overflowY !== "hidden",
        // The place's name on the card stays on one line (owner, Nov 23, P31).
        titleLines: (() => {
          const t = document.querySelector("#front > .title");
          return Math.round(
            t.getBoundingClientRect().height /
              parseFloat(getComputedStyle(t).lineHeight),
          );
        })(),
        lines: document.querySelectorAll("#loading-journal p").length,
        year: document.getElementById("loading-year").textContent,
        // A face only on this year, the last of the story.
        early:
          document.getElementById("loading-year").textContent !== "2025" &&
          document.querySelectorAll("#loading-faces figure").length,
        // Anything drawn past the panel's foot or sides.
        over: [...panel.querySelectorAll("*")]
          .filter((n) => {
            const r = n.getBoundingClientRect();
            // A shape's hover title has no box.
            if (!r.width && !r.height) return false;
            return (
              r.bottom > box.bottom + 0.5 ||
              r.right > box.right + 0.5 ||
              r.left < box.left - 0.5
            );
          })
          .map((n) => `${n.tagName}.${n.getAttribute("class")}`),
      };
    });
    console.log(`${width}x${height}`, JSON.stringify(fit));
    if (shots) await page.screenshot({ path: `${shots}/loading-${width}.png` });
    assert.ok(fit.inside, `${width}x${height}: the panel leaves the window`);
    assert.ok(!fit.early, `${width}x${height}: a face on an earlier year`);
    assert.equal(
      fit.titleLines,
      1,
      `${width}x${height}: the place title wraps`,
    );
    assert.deepEqual(fit.over, [], `${width}x${height}: drawn past the panel`);
    assert.ok(!fit.journalScrollbar, `${width}x${height}: the journal scrolls`);
    assert.equal(
      await page.locator("#loading-map, .gov-map").count(),
      0,
      "a map on the loading screen",
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const place = (await (await made).json()).placeName;
  await page.locator("#loading-story").waitFor({ state: "hidden" });
  const lastYear = await page.locator("#loading-year").innerText();
  console.log(`Place: ${place} Years: ${firstYear} to ${lastYear}`);
  assert.notEqual(firstYear, lastYear, "the year counter never moved");
  assert.deepEqual(errors, []);
  console.log("PASS the loading screen plays the world's story at three sizes");
} finally {
  await browser.close();
}
