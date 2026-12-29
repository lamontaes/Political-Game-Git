/* global document, console, process */
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";
import {
  closeCard,
  faces,
  openCard,
  openPeople,
} from "../../support/people-map.mjs";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1672, height: 941 } });
page.setDefaultTimeout(30000);
await page.route("**/api/controls", async (route) => {
  const response = await route.fetch();
  const data = await response.json();
  const { readFile } = await import("node:fs/promises");
  await route.fulfill({
    json: {
      ...data,
      ...JSON.parse(await readFile("src/bench/data/controls.json", "utf8")),
    },
  });
});
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log("PAGE ERROR", e.message);
});
try {
  // The one start: a new life (or the saved one) with its opening played through.
  await startLife(page);
  const name = await page.locator("#card-name").innerText();
  const clock = await page.locator("#card-clock").textContent();
  console.log(
    "Player:",
    name,
    "Place:",
    await page.locator("#card-place").innerText(),
  );
  await openPeople(page);
  // Owner, Oct 27: family is never a tab on People; the groups are filters.
  // The group buttons on the title's row are filters, not tabs.
  const tabs = (await page.locator("#sheet-tabs .tab").allInnerTexts()).join(
    " ",
  );
  assert.doesNotMatch(tabs, /\bfamily\b/i, `People has a Family tab: ${tabs}`);
  // Each person stands on the map once.
  const ids = await faces(page).evaluateAll((nodes) =>
    nodes.map((n) => n.dataset.person),
  );
  assert.equal(
    new Set(ids).size,
    ids.length,
    "someone stands on the map twice",
  );
  // A face opens that person's card, and closing it lands back on the map.
  const shown = () =>
    page.locator("#person-facts .person-sheet-name").textContent();
  let followed = "no name to follow on any card in this draw";
  for (let at = 0; at < Math.min(ids.length, 6); at++) {
    const name = (await faces(page).nth(at).innerText()).split("\n")[0];
    await openCard(page, at);
    const from = await shown();
    assert.equal(from.toLowerCase(), name.toLowerCase(), "the wrong card");
    // A name on a card opens that person, and Close still returns to the map.
    const link = page.locator("#person-facts .person-relative").first();
    const has = await link.count();
    if (has) {
      await link.click();
      await page.waitForFunction(
        (name) =>
          document.querySelector("#person-facts .person-sheet-name")
            ?.textContent !== name,
        from,
      );
      followed = `${from} -> ${await shown()}`;
    }
    await closeCard(page);
    if (has) break;
  }
  console.log(`PEOPLE FOLLOW: ${followed}`);
  assert.equal(await page.locator("#card-clock").textContent(), clock);
  assert.deepEqual(errors, []);
  console.log("PASS the map, a card from a face and unchanged clock");
} finally {
  await browser.close();
}
