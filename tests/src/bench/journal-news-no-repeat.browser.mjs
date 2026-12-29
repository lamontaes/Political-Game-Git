/* global process, console, document */
// My life needs its title only in the frame. A quiet newspaper needs no filler.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startLife } from "../../support/start-life.mjs";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER || undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
try {
  const life = await startLife(page, { fresh: true });
  await page
    .locator('#rings [data-tab="journal"]')
    .first()
    .evaluate((tab) => tab.click());
  await page.locator(".life-story").waitFor();
  const title = await page.locator("#sheet-title").innerText();
  assert.equal(title, "My life");
  assert.equal(
    await page.locator("#sheet-body").getByText(title, { exact: true }).count(),
    0,
  );
  if (process.env.SHOT_DIR)
    await page.screenshot({
      path: `${process.env.SHOT_DIR}/journal-after.png`,
    });
  await page
    .locator('#rings [data-tab="news"]')
    .first()
    .evaluate((tab) => tab.click());
  await page.locator(".news-board").waitFor();
  await page.waitForTimeout(1200);
  const news = await page.evaluate(() => ({
    filler: /Nothing (from .+ )?(here )?yet\./.test(
      document.getElementById("sheet-body").textContent,
    ),
    stories: document.querySelectorAll(".news-list > *").length,
  }));
  if (process.env.SHOT_DIR)
    await page.screenshot({ path: `${process.env.SHOT_DIR}/news-after.png` });
  assert.equal(
    news.filler,
    false,
    `${life.placeName}: a filler line on the News page`,
  );
  console.log(
    `ok: ${life.placeName}: the title "${title}" is not repeated over its page; News (${news.stories} headlines) has no filler line`,
  );
} finally {
  await browser.close();
}
