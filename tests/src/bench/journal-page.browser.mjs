/* global process, console */
// Only the Journal shortcut may choose an opening. You and the filters just read it.
import { startLife } from "../../support/start-life.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const shots = process.argv[2];
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
try {
  await startLife(page, { fresh: true, url: base + "/play" });
  const rail = (key) => page.locator(`.side-button[data-tab="${key}"]`);
  const story = page.locator(".life-story");
  const visit = async (button, method, label = "All of it") => {
    const old = await story.elementHandles();
    const response = page.waitForResponse((r) =>
      r.url().includes("/api/journal/opening?"),
    );
    await button.click();
    const r = await response;
    assert.equal(r.request().method(), method);
    assert.equal(r.status(), 200);
    if (old.length)
      await page.waitForFunction((node) => !node.isConnected, old[0]);
    await page
      .locator(".life-stretches .on")
      .filter({ hasText: label })
      .waitFor();
    assert.equal(await page.locator("#sheet-title").innerText(), "My life");
    assert.equal(await story.locator(".life-head h2").innerText(), label);
    const { opening } = await r.json();
    assert.deepEqual(
      await story.locator(".life-opening p").allTextContents(),
      opening && label === "All of it" ? opening.split("\n\n") : [],
    );
    return opening;
  };
  await rail("who").click();
  await page.locator(".you-page").waitFor();
  const history = page.locator('#sheet-tabs [data-tab="history"]');
  assert.equal(await visit(history, "GET"), null);
  const records = await story.innerText();
  const family = page
    .locator(".life-stretches")
    .getByText("Family", { exact: true });
  await visit(family, "GET", "Family");
  const opening = await visit(rail("journal"), "POST");
  if (!opening) assert.equal(await story.innerText(), records);
  if (shots) await page.screenshot({ path: shots + "/journal.png" });
  assert.equal(await visit(family, "GET", "Family"), opening);
  await rail("journal").click();
  await page.locator("#sheet").waitFor({ state: "hidden" });
  assert.equal(await visit(rail("journal"), "POST"), opening);
  await rail("who").click();
  await page.locator(".you-page").waitFor();
  assert.equal(await visit(history, "GET"), opening);
  assert.deepEqual(errors, []);
  console.log("ok: Journal opens My life and preserves the selected opening");
} finally {
  await browser.close();
}
