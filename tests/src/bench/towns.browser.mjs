/* global process, console, document, getComputedStyle, URL */
// The creator's typed town search in a real browser, on the bench (npm run bench). Two typed
// searches on a drawn seed: (1) a town name the records repeat inside one state, typed with that
// state ("Midway, Arkansas"): every row of that name shows a population and its own "in <county>"
// line, so no two rows read the same; (2) a state's name alone, drawn from all 56 places: the
// plate offers at most six rows, none scrolls, each shows a population, no two read the same,
// they read in the creator's own font, and choosing one names the town with its state. Set
// BENCH_PORT for a server not on 3000; screenshots go to test-results/proof/typed-towns/.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const out =
  process.env.BENCH_SCREENSHOT_DIR ?? "test-results/proof/typed-towns";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
mkdirSync(out, { recursive: true });
const localities = JSON.parse(
  readFileSync("src/core2/data/places/localities.json", "utf8"),
).rows;
// The (state, name) pairs the records repeat, counted without the app's code.
const seen = new Map();
for (const [, name, usps] of localities) {
  const at = `${usps}|${name}`;
  seen.set(at, (seen.get(at) ?? 0) + 1);
}
const repeated = [...seen]
  .filter(([, count]) => count > 1)
  .map(([at]) => at.split("|"))
  .sort((a, b) => a.join("|").localeCompare(b.join("|")));
const drawFrom = (list, purpose) =>
  list[
    parseInt(
      createHash("sha256")
        .update(`${seed}:${purpose}`)
        .digest("hex")
        .slice(0, 8),
      16,
    ) % list.length
  ];

const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const failures = [];
/** Types a search and reads the plate: each row's words, the font it reads in, whether it scrolls. */
async function typed(text) {
  const asked = page.waitForResponse((r) => {
    const url = new URL(r.url());
    return (
      url.pathname === "/api/creator/places" &&
      url.searchParams.get("q") === text
    );
  });
  await page.locator("#cr-town-search").fill(text);
  await asked;
  await page.locator("#cr-towns button").first().waitFor();
  return page.evaluate(() => {
    const fontOf = (node) => {
      const s = getComputedStyle(node);
      return `${s.fontFamily} ${s.fontSize} ${s.textTransform}`;
    };
    const plate = document.getElementById("cr-towns");
    return {
      rows: [...plate.querySelectorAll("button")].map((b) => ({
        name: b.querySelector(".town-name")?.textContent.trim() ?? "",
        count: b.querySelector(".town-count")?.textContent.trim() ?? "",
        county: b.querySelector(".town-county")?.textContent.trim() ?? "",
        fonts: [...b.querySelectorAll("span, small")].map(fontOf),
      })),
      scrolls: plate.scrollHeight > plate.clientHeight + 1,
      gender: fontOf(document.querySelector("[data-gender]")),
    };
  });
}
/** The words a row reads as, as a player sees them. */
const words = (row) =>
  [row.name, row.count, row.county].filter(Boolean).join(" ");

try {
  const states = await (
    await page.request.get(`${base}/api/creator/states`)
  ).json();
  const stateName = (usps) =>
    states.find((row) => row.key === `US-${usps}`)?.name;
  const [dupState, dupTown] = drawFrom(repeated, "towns-browser-repeat");
  const drawn = drawFrom(states, "towns-browser-state");
  console.log(
    `Repeated name: ${dupTown}, ${stateName(dupState)}; drawn state: ${drawn.name}; seed: ${seed}`,
  );
  await page.goto(`${base}/play`);
  await page.locator("#new-life").click();
  await page.locator("#new-advanced").click();
  await page.locator("#seed").fill(seed);
  await page.locator("#front-close").click();
  await page.locator("#new-start").click();
  await page.locator("#cr-screen:not([hidden])").waitFor();
  await page.locator("[data-gender=male]").click();
  await page.locator("#cr-given").fill("Test");
  await page.locator("#cr-family").fill("Person");

  try {
    const label = `${dupTown}, ${stateName(dupState)}`;
    const plate = await typed(label);
    await page.screenshot({ path: `${out}/repeated-name.png` });
    console.log(
      `${label}: ${plate.rows.length} rows: ${plate.rows.map(words).join(" | ")}`,
    );
    assert.ok(
      plate.rows.filter((row) => row.name === label).length >= 2,
      `${label}: the records repeat this name, but the plate offers it once`,
    );
    for (const row of plate.rows.filter((r) => r.name === label))
      assert.match(
        row.county,
        /^in .+/,
        `${label}: a repeated name with no county line: ${words(row)}`,
      );
    for (const row of plate.rows)
      assert.match(
        row.count,
        /\d[\d,]* \S+$/,
        `${label}: no count on ${words(row)}`,
      );
    const dupes = plate.rows
      .map(words)
      .filter((t, i, all) => all.indexOf(t) !== i);
    assert.equal(
      dupes.length,
      0,
      `${label}: rows read the same: ${dupes.join(" | ")}`,
    );
    console.log(`PASS ${label}`);
  } catch (error) {
    failures.push(error.message);
    console.log("FAIL", error.message);
  }

  try {
    await page.locator("#cr-town-search").fill("");
    const plate = await typed(drawn.name);
    await page.screenshot({ path: `${out}/${drawn.key}-plate.png` });
    console.log(
      `${drawn.name}: ${plate.rows.length} rows, first "${words(plate.rows[0])}"`,
    );
    assert.ok(
      plate.rows.length >= 1 && plate.rows.length <= 6,
      `${drawn.name}: the plate offers ${plate.rows.length} rows`,
    );
    assert.ok(!plate.scrolls, `${drawn.name}: the town plate scrolls`);
    for (const row of plate.rows) {
      assert.match(
        row.count,
        /\d[\d,]* \S+$/,
        `${drawn.name}: no count on ${words(row)}`,
      );
      assert.ok(
        row.fonts.length && row.fonts.every((font) => font === plate.gender),
        `${drawn.name}: the town rows are not in the creator's own font: ${row.fonts.join(" | ")} against ${plate.gender}`,
      );
    }
    const dupes = plate.rows
      .map(words)
      .filter((t, i, all) => all.indexOf(t) !== i);
    assert.equal(
      dupes.length,
      0,
      `${drawn.name}: rows read the same: ${dupes.join(" | ")}`,
    );
    // Choosing a row fills the town and its state.
    await page.locator("#cr-towns button").first().click();
    const chosen = await page.locator("#cr-place-summary-name").innerText();
    assert.equal(
      chosen,
      plate.rows[0].name,
      `${drawn.name}: choosing "${words(plate.rows[0])}" left "${chosen}" for the place`,
    );
    console.log(`PASS ${drawn.name}`);
  } catch (error) {
    failures.push(error.message);
    console.log("FAIL", error.message);
  }
  assert.deepEqual(errors, [], `page errors: ${errors.join(" | ")}`);
  assert.deepEqual(failures, [], failures.join("\n"));
} finally {
  await browser.close();
}
