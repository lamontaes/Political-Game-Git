/* global process, document */
// A law's long list on the Issues sheet stands in a box inside its page, so the sheet's body never
// scrolls and no blank is left under a list (the CTO's Dec 2 ruling on blank under a list, and the
// owner's "The main menu shouldn't really be scrolling. It should be things inside."; #11380's look
// check failed on a world whose first law reached 45,000 households and named dozens of people).
// A drawn world; the law's "What this did" answer is the real shape with dozens of named people,
// served at the API's edge, at several window heights. At each: the body does not scroll, nothing is
// blank under a list, and the box of rows ends on a whole row.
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
const answer = (people) => [
  {
    lawId: "law:test:long-list",
    level: "state",
    value: 1,
    unit: "",
    effectiveDate: "2024-03-21",
    replacedOn: null,
    repeal: false,
    billId: null,
    records: people + 3,
    fullInTown: { people: 108, amountMinor: 830813 },
    fullElsewhere: { people: 27, amountMinor: 581154 },
    counted: { people: 45517.8, amountMinor: 574908920 },
    named: Array.from({ length: people }, (_, i) => ({
      personId: `person:test:${i}`,
      name: `Resident Number ${i + 1} Of The Long List`,
      inTown: i % 2 === 0,
      amountMinor: 32010 + i * 100,
      endedOn: null,
    })),
    organizations: { count: 0, amountMinor: 0 },
    namedOrganizations: [],
  },
];
try {
  const life = await startLife(page, { fresh: true });
  process.stdout.write(`Place: ${life.placeName} Seed: ${life.seed}\n`);
  await page.route("**/api/law/did?*", (route) =>
    route.fulfill({ json: answer(40) }),
  );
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
    const shape = await page.evaluate(() => {
      const body = document.getElementById("sheet-body");
      const box = document.querySelector(".issues-laws > .roster-page .pager");
      const scrolls = body.scrollHeight - body.clientHeight > 1;
      if (!box) return { bodyScrolls: scrolls, box: false };
      const foot = box.getBoundingClientRect().bottom;
      let last = box.getBoundingClientRect().top;
      for (const row of box.querySelector(".pager-grid").children) {
        const bottom = row.getBoundingClientRect().bottom;
        if (bottom <= foot + 1) last = Math.max(last, bottom);
      }
      return {
        bodyScrolls: scrolls,
        box: true,
        boxScrolls: box.scrollHeight - box.clientHeight > 1,
        blankUnderRow: foot - last,
      };
    });
    seen.push(height);
    assert.equal(
      shape.bodyScrolls,
      false,
      `the Issues sheet's body scrolls at ${height} px`,
    );
    assert.ok(shape.box, `the law's list is not a box at ${height} px`);
    assert.ok(
      shape.boxScrolls,
      `the law's list holds all its rows at ${height} px`,
    );
    assert.ok(
      shape.blankUnderRow <= 1,
      `the law's list shows a row cut at its foot (${Math.round(shape.blankUnderRow)} px past the last whole row) at ${height} px`,
    );
    assert.deepEqual(
      await page.evaluate(scanBlank, "#sheet"),
      [],
      `blank under a list on the Issues sheet at ${height} px`,
    );
  }
  assert.ok(
    seen.length >= 5,
    `the law's page was built at ${seen.length} heights`,
  );
  process.stdout.write(
    `ok: the Issues sheet's long list stands in its own box at ${seen.length} window heights (${seen.join(", ")} px)\n`,
  );
} finally {
  await browser.close();
}
