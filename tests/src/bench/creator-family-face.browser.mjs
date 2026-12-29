/* global process, console, document, URL */
// A creator life's family looks related to the face the player chose
// (play-creator-look-and-family-share-an-origin), on the bench (npm run bench):
// the creator with the deep skin tone and the Random place, the opening played,
// then People: each household member's face is shown with its head file, for
// the screenshot beside the player's. Run:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/creator-family-face.browser.mjs [shots dir] [tone]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { playOpening } from "../../support/start-life.mjs";
import {
  closeCard,
  faces,
  openCard,
  openPeople,
} from "../../support/people-map.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const [shots, tone = "deep"] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(900000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
  await page.goto(`${base}/play`);
  await page.locator("#new-life").click();
  await page.locator("#new-start").click();
  await page.locator("#cr-random").click();
  await page.waitForFunction(() => document.getElementById("cr-given").value);
  await page.locator("[data-gender=female]").click();
  await page.locator("#cr-given").fill("Test");
  await page.locator("#cr-family").fill("Person");
  await page.waitForFunction(() => document.getElementById("cr-given").value);
  await page.locator("#cr-screen:not([hidden])").waitFor();
  const line = page.locator("[data-testid=engine-appearance-skin]");
  for (let i = 0; i < 16; i += 1) {
    if (
      (await line.locator(".look-value").innerText())
        .toLowerCase()
        .includes(tone)
    )
      break;
    await line.getByRole("button").last().click();
    await page.waitForTimeout(250);
  }
  const heads = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("img")]
        .map((img) => img.getAttribute("src") ?? "")
        .filter((path) => /head/.test(path)),
    );
  await page.locator("#cr-bust .bust-stack:not(.loading)").waitFor();
  const mine = (await heads()).filter((p) => p.includes("bust"));
  const born = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
  );
  await page.locator("#cr-begin").click();
  const reply = await born;
  const { placeName, sceneMomentId } = await reply.json();
  console.log(
    "Seed:",
    new URL(reply.url()).searchParams.get("seed"),
    "Place:",
    placeName,
    "chosen head:",
    mine.join(", "),
  );
  await playOpening(page, sceneMomentId ?? null);
  // A scene at home can follow the opening: Continue until the card is free.
  for (let i = 0; i < 120; i += 1) {
    const free = async () =>
      (await page.locator("#card:not([hidden])").count()) > 0 &&
      !(await page.locator("#talk").isVisible());
    if (await free()) {
      await page.waitForTimeout(1500);
      if (await free()) break;
    }
    const next = page.getByRole("button", { name: /^Continue$/ }).first();
    const skip = page.getByRole("button", { name: /Skip scene/ }).first();
    if (await next.isVisible()) await next.click();
    else if (await skip.isVisible()) await skip.click();
    await page.waitForTimeout(500);
  }
  await page.locator("#card:not([hidden])").waitFor({ timeout: 20000 });
  const close = page.locator("#sheet-close");
  if (await close.isVisible()) await close.click();
  await openPeople(page);
  await page.waitForTimeout(1500);
  const family = await faces(page).evaluateAll((nodes) =>
    nodes.map((node) => ({
      name: node.innerText.replace(/\s+/g, " ").trim(),
      heads: [...node.querySelectorAll("img")]
        .map((img) => img.getAttribute("src") ?? "")
        .filter((path) => /head/.test(path)),
    })),
  );
  for (const row of family)
    console.log(`  ${row.name}: ${row.heads.join(", ")}`);
  if (shots) await page.screenshot({ path: `${shots}/people.png` });
  // Each family member's card, with their face.
  for (let i = 0; i < family.length; i += 1) {
    await openCard(page, i);
    if (shots) await page.screenshot({ path: `${shots}/people-${i + 1}.png` });
    await closeCard(page);
  }
  assert.deepEqual(errors, [], "page errors");
  console.log("PASS People shows the family");
} finally {
  await browser.close();
}
