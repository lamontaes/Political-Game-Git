/* global process, document, CustomEvent */
// The Issues sheet ends on the foot of its lists' last whole row when a law's page runs taller than
// the room (the CTO's Dec 2 ruling on blank under a list; #11380's look check failed on a world whose
// first law reached 45,000 households and named dozens of people). A drawn world, the law's page made
// longer than the sheet at several window heights through the sheet's own refit; at every height the
// sheet's body ends where the subject list's last whole row does, with no blank under it.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";
import { scanBlank } from "../../support/ui-look-scan.mjs";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const heights = [900, 880, 860, 840, 820, 800, 780];
try {
  const life = await startLife(page, { fresh: true });
  process.stdout.write(`Place: ${life.placeName} Seed: ${life.seed}\n`);
  const open = async (name) => {
    if (!(await page.locator("#sheet").isVisible()))
      await page
        .locator('#rings [data-tab="politics"]')
        .first()
        .evaluate((tab) => tab.click());
    await page.locator("#sheet-tabs button", { hasText: name }).first().click();
    await page.waitForTimeout(1500);
  };
  const seen = [];
  for (const height of heights) {
    await page.setViewportSize({ width: 1440, height });
    // Another tab and back builds the sheet again for this window's height.
    await open("Elections");
    await open("Issues");
    const made = await page.evaluate(() => {
      const body = document.getElementById("sheet-body");
      const detail = document.querySelector(".issues-laws > .roster-page");
      if (!detail) return null;
      const model = detail.lastElementChild;
      // The law's page runs longer: more of its own last part, then the sheet refits as it does
      // whenever a page is drawn.
      for (
        let i = 0;
        i < 60 && body.scrollHeight <= body.clientHeight + 40;
        i += 1
      )
        detail.append(model.cloneNode(true));
      detail.dispatchEvent(new CustomEvent("roster-page", { bubbles: true }));
      return body.scrollHeight > body.clientHeight + 1;
    });
    if (made === null) continue;
    await page.waitForTimeout(1500);
    const shape = await page.evaluate(() => {
      const body = document.getElementById("sheet-body");
      const feet = [...body.querySelectorAll(".pager")]
        .filter((p) => p.scrollHeight - p.clientHeight > 1)
        .map((p) => p.getBoundingClientRect().bottom);
      return {
        scrolls: body.scrollHeight - body.clientHeight > 1,
        bodyFoot: body.getBoundingClientRect().bottom,
        listFoot: Math.max(0, ...feet),
      };
    });
    const blank = await page.evaluate(scanBlank, "#sheet");
    if (!shape.scrolls || !shape.listFoot) continue;
    seen.push(height);
    assert.deepEqual(
      blank,
      [],
      `blank under the Issues sheet's list at ${height} px`,
    );
    assert.ok(
      shape.bodyFoot - shape.listFoot <= 1,
      `the sheet's body runs ${Math.round(shape.bodyFoot - shape.listFoot)} px past its list's last whole row at ${height} px`,
    );
  }
  assert.ok(
    seen.length >= 3,
    `the sheet scrolled at only ${seen.length} window heights`,
  );
  process.stdout.write(
    `ok: the Issues sheet ends on its list's last whole row at ${seen.length} window heights (${seen.join(", ")} px)\n`,
  );
} finally {
  await browser.close();
}
