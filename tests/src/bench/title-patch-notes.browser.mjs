/* global process, console, document */
// Patch notes on the title, in a real browser on the bench (npm run bench): the item is live,
// the builds list newest first, the chosen build has a single list and heading jumps, choosing
// another build shows its own notes, and the sheet never scrolls as a page (owner, Oct 29; the
// Nov 8 front mock, fr-notes).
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
  const item = page.locator("#front-patch-notes");
  assert.equal(await item.isDisabled(), false, "Patch notes is grayed out");
  await item.click();
  await page.locator("#sheet:not([hidden])").waitFor();
  await page.locator("#sheet-body .notes-build").first().waitFor();
  const read = () =>
    page.evaluate(() => {
      const body = document.getElementById("sheet-body");
      return {
        title: document.getElementById("sheet-title").textContent,
        builds: [
          ...document.querySelectorAll("#sheet-body .notes-build b"),
        ].map((b) => b.textContent),
        chosen: document.querySelector("#sheet-body .notes-build.on b")
          ?.textContent,
        headings: [
          ...document.querySelectorAll("#sheet-body .notes-body h4"),
        ].map((h) => h.textContent),
        text: body.querySelector(".notes-body").innerText,
        all: body.innerText,
        scrolls: body.scrollHeight > body.clientHeight + 2,
        strays: [...document.querySelectorAll("#sheet button")].filter((b) =>
          /^\s*(continue|back)\s*$/i.test(b.textContent ?? ""),
        ).length,
      };
    });
  const newest = await read();
  console.log(
    `${newest.title}: ${newest.builds.length} builds, newest ${newest.chosen}; headings: ${newest.headings.join(", ")}`,
  );
  assert.equal(newest.title, "Patch notes");
  const notes = page.locator("#sheet-body .notes-pair p");
  assert.ok((await notes.count()) > 0, "the chosen build has change entries");
  const jumps = page.getByTestId("notes-jump");
  assert.equal(await jumps.count(), newest.headings.length);
  await jumps.last().click();
  assert.equal(
    await jumps.last().evaluate((node) => node.classList.contains("on")),
    true,
  );
  assert.ok(newest.builds.length >= 2, "the builds are listed");
  assert.equal(newest.chosen, newest.builds[0], "the newest build is chosen");
  assert.match(newest.chosen ?? "", /\d+\.\d+\.\d+/, "the build is named");
  assert.ok(
    newest.headings.length >= 1,
    "at least one heading for the chosen build",
  );
  assert.ok(!/unreleased/i.test(newest.all), "nothing unreleased on the page");
  assert.equal(newest.scrolls, false, "the sheet scrolls");
  assert.equal(newest.strays, 0, "a Continue or Back button");
  await page.locator("#sheet-body .notes-build").nth(1).click();
  const second = await read();
  assert.equal(
    second.chosen,
    newest.builds[1],
    "the chosen build did not change",
  );
  assert.notEqual(
    second.text,
    newest.text,
    "the notes did not change with the build",
  );
  // New game closes the notes (owner, Nov 23, P2: "when I click new game, the patch notes
  // still stay on top of it").
  await page.locator("#new-life").evaluate((b) => b.click());
  await page.locator("#front-new:not([hidden])").waitFor();
  assert.equal(
    await page.locator("#sheet").isHidden(),
    true,
    "the patch notes stay open over New game",
  );
  assert.deepEqual(errors, [], errors.join("; "));
  console.log("ok: Patch notes opens from the title");
} finally {
  await browser.close();
}
