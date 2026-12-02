/* global document, console, process */
// A pick row's small line (a federal bill's "H.R. 2 · United States House of Representatives") that is
// longer than its list wraps inside the row; it is never cut at the list's edge and the list never
// scrolls sideways (ui-look: "scroll with free space" on Bills, axis x). Run with BENCH_PORT and
// BENCH_BROWSER.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const port = process.env.BENCH_PORT ?? "3000";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
try {
  await page.goto(`http://localhost:${port}/play`);
  const result = await page.evaluate(() => {
    const list = document.createElement("nav");
    list.className = "pick-list";
    list.style.cssText =
      "position:fixed;left:40px;top:40px;width:250px;overflow-x:auto;z-index:99";
    const row = document.createElement("button");
    row.className = "pick";
    const name = document.createElement("b");
    name.textContent =
      "A bill for an act to repeal the law on limits on power plant carbon.";
    const aside = document.createElement("span");
    aside.textContent = "H.R. 2 · United States House of Representatives";
    row.append(name, aside);
    list.append(row);
    document.body.append(list);
    const out = {
      listScrolls: list.scrollWidth - list.clientWidth,
      asideRight: aside.getBoundingClientRect().right,
      listRight: list.getBoundingClientRect().right,
    };
    list.remove();
    return out;
  });
  assert.ok(
    result.listScrolls <= 1,
    `the list scrolls sideways by ${result.listScrolls}px`,
  );
  assert.ok(
    result.asideRight <= result.listRight + 1,
    "the aside runs past the list's edge",
  );
  console.log("PASS a long aside wraps inside its row");
} finally {
  await browser.close();
}
