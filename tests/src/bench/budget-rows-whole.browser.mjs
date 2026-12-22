/* global process, console, document */
// A budget department's row keeps its whole name and its head, in a real browser on the bench
// (npm run bench) (carryover N16-66: "a cut-off budget label; heads on only some rows"): in the
// department list a name as long as "Housing and community development" with a head under it
// is not cut off and the head does not run out of its row. Then, opened at 1440x900 and again at
// 1280x720, the screen ends inside its panel: the page does not scroll, the department list
// scrolls in its own box, and no row of it is cut at the foot. Each size opens the screen afresh.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
/** Politics, then Budgets, once the department list has settled on whole rows. */
async function openBudgets() {
  await page
    .locator('#rings [data-tab="politics"]')
    .first()
    .evaluate((tab) => tab.click());
  await page.locator("#sheet button", { hasText: "Budgets" }).first().click();
  await page.locator(".bsdept").first().waitFor();
  await page.waitForTimeout(1200);
}
/** How the open screen sits in its panel, each in pixels, and the rows its list cuts. */
const panelFit = () =>
  page.evaluate(() => {
    const body = document.getElementById("sheet-body");
    const sheet = document.getElementById("sheet").getBoundingClientRect();
    const list = document.querySelector(".bsdepts").getBoundingClientRect();
    return {
      pastPanel: body.scrollHeight - body.clientHeight,
      listPastPanel: Math.max(0, Math.round(list.bottom - sheet.bottom)),
      cutRows: [...document.querySelectorAll(".bsdept")].filter((row) => {
        const box = row.getBoundingClientRect();
        return box.top < list.bottom - 1 && box.bottom > list.bottom + 1;
      }).length,
    };
  });
try {
  await startLife(page, { fresh: true });
  await openBudgets();
  const shape = await page.evaluate(() => {
    const model = document.querySelector(".bsdept");
    const row = model.cloneNode(true);
    row.classList.remove("sel");
    row.querySelector("b").textContent = "Housing and community development";
    row.querySelector("em").textContent = "$1.5 billion";
    const head = row.querySelector("span") ?? document.createElement("span");
    head.textContent = "Jeffrey Summers";
    row.append(head);
    model.parentElement.append(row);
    const name = row.querySelector("b");
    const result = {
      clipped: name.scrollHeight > name.clientHeight + 1,
      headOut:
        head.getBoundingClientRect().bottom >
        row.getBoundingClientRect().bottom + 1,
      grew:
        row.scrollHeight <= Math.ceil(row.getBoundingClientRect().height) + 1,
    };
    row.remove();
    return result;
  });
  assert.equal(shape.clipped, false, "the department name is cut off");
  assert.equal(shape.headOut, false, "the head runs out of its row");
  assert.equal(shape.grew, true, "the row does not grow to its content");
  console.log("ok: a long department name with a head is whole inside its row");
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ]) {
    await page.locator("#sheet-close").click();
    await page.setViewportSize({ width, height });
    await openBudgets();
    const fit = await panelFit();
    console.log(`Budgets at ${width}x${height}`, JSON.stringify(fit));
    assert.deepEqual(
      fit,
      { pastPanel: 0, listPastPanel: 0, cutRows: 0 },
      `Budgets does not fit its panel at ${width}x${height}`,
    );
  }
} finally {
  await browser.close();
}
