/* global process, console, document, getComputedStyle */
// The creator in a real browser, on the bench (npm run bench): New game →
// Start a life at 1440x900. The gender buttons share one top and bottom edge, the labels' locks
// share one left edge, and every text field and button (the name fields, the birthday button, the
// typed town) shows its box at rest, empty or filled.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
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
  // The gold name is set apart from the first control by a drawn rule and a
  // gap, on the title menu, the New game choice and the creator.
  const header = (first) =>
    page.evaluate((sel) => {
      const title = document.querySelector("#front .title");
      const control = document.querySelector(sel);
      const t = title.getBoundingClientRect();
      const c = control.getBoundingClientRect();
      return {
        gap: c.top - t.bottom,
      };
    }, first);
  const checkHeader = async (name, first) => {
    const h = await header(first);
    console.log(`${name}: gap under the heading ${h.gap}`);
    assert.ok(
      h.gap >= 12,
      `${name}: the first control sits against the heading`,
    );
    if (process.env.SHOT_DIR)
      await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
  };
  await page.locator("#new-life").click();
  await checkHeader("new-game", "#new-start");
  await page.locator("#new-start").click();
  await page.locator("#cr-screen:not([hidden])").waitFor();
  await page.mouse.move(1400, 880); // nothing hovered
  await page.waitForTimeout(500);
  const fields = await page.evaluate(() =>
    ["#cr-given", "#cr-family", ".date-trigger", "#cr-town-search"].map(
      (sel) => {
        const node = document.querySelector(sel);
        const color = getComputedStyle(node).borderTopColor;
        const alpha = Number(
          (color.match(/rgba?\(([^)]+)\)/)?.[1].split(",")[3] ?? "1").trim(),
        );
        return { sel, alpha, value: node.value || node.textContent.trim() };
      },
    ),
  );
  for (const f of fields) console.log(`${f.sel}: box ${f.alpha}, "${f.value}"`);
  for (const f of fields)
    assert.ok(f.alpha > 0, `${f.sel} shows no box at rest`);
  // The three gender buttons are one row: one top and one bottom edge.
  const genders = await page.evaluate(() =>
    [...document.querySelectorAll("[data-gender]")].map((b) => {
      const r = b.getBoundingClientRect();
      return { top: r.top.toFixed(1), bottom: r.bottom.toFixed(1) };
    }),
  );
  assert.equal(
    new Set(genders.map((g) => g.top)).size,
    1,
    "the gender buttons do not share a top edge",
  );
  assert.equal(
    new Set(genders.map((g) => g.bottom)).size,
    1,
    "the gender buttons do not share a bottom edge",
  );
  await checkHeader("creator", "#cr-character button, #cr-character input");
  // One grid: the locks and their labels share a left edge, the name fields share the gender
  // buttons' left edge, and the birthday button and the town field share the labels' left edge.
  const edges = await page.evaluate(() => {
    const left = (sel) =>
      document.querySelector(sel).getBoundingClientRect().left;
    return {
      labels: ["gender", "name", "birthday", "town"].map((row) =>
        left(`[data-lock=${row}]`),
      ),
      fields: [
        "#cr-given",
        "#cr-family",
        "[data-testid=gender-choices] .action",
      ].map(left),
      wide: [".date-trigger", "#cr-town-search"].map(left),
    };
  });
  console.log("label edges", edges.labels, "field edges", edges.fields);
  assert.equal(
    new Set(edges.labels.map((x) => x.toFixed(0))).size,
    1,
    "the row locks do not share one left edge",
  );
  assert.equal(
    new Set(edges.fields.map((x) => x.toFixed(0))).size,
    1,
    "the name fields and the gender buttons do not share one left edge",
  );
  assert.equal(
    new Set([...edges.wide, ...edges.labels].map((x) => x.toFixed(0))).size,
    1,
    "the birthday button and the town field do not line up with the labels",
  );
  // Picking a gender changes no button's size.
  const sizes = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("[data-gender]")].map((b) => {
        const r = b.getBoundingClientRect();
        return `${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
      }),
    );
  const before = await sizes();
  for (const gender of ["female", "male", "nonbinary"]) {
    await page.locator(`[data-gender=${gender}]`).click();
    assert.deepEqual(
      await sizes(),
      before,
      `picking ${gender} resized a gender button`,
    );
  }
  await page.locator("[data-gender=male]").click();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assert.deepEqual(errors, []);
  console.log(
    "PASS the creator's rows line up and every creator field shows its box",
  );
} finally {
  await browser.close();
}
