/* global process, console, document, getComputedStyle */
// Panels that never scroll and Politics that reopens where it was left (owner, Dec 1 sitting, S1,
// S29 and S41: "A tall, narrow panel that scrolls, with Quit to title cut off at the bottom edge",
// "The Travel copy of the actions collapses ... with a scroll bar", "Politics always reopens on
// Government > Federal, never the tab I was on"), on the bench (npm run bench): a grown resident in
// a drawn place files for a seat, then Options, Travel, Campaign and Where I stand each show whole
// with nothing in them scrolling, and Politics reopens on the tab it was left on. Run:
//   BENCH_BROWSER=/opt/pw-browsers/chromium node tests/src/bench/panels-no-scroll.browser.mjs [shots dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { URLSearchParams } from "node:url";
import { fileWhenFilingOpens } from "../../support/start-life.mjs";
import { boardButton, openCampaign } from "../../support/campaign-board.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const [shots] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const person = JSON.stringify({
  givenName: "Pat",
  familyName: "Candidate",
  gender: "nonbinary",
  birthYear: 1980,
  birthMonth: 6,
  birthDay: 15,
});
/** Anything in the open panel that scrolls, or a panel too short for what it holds. */
const scrollers = () =>
  page.evaluate(() => {
    const found = [...document.querySelectorAll("#sheet *")]
      .filter((e) => {
        const style = getComputedStyle(e);
        return (
          /(auto|scroll)/.test(style.overflowY) &&
          e.scrollHeight > e.clientHeight + 1 &&
          e.clientHeight > 40
        );
      })
      .map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`);
    const sheet = document.getElementById("sheet");
    const body = document.getElementById("sheet-body");
    if (body.scrollHeight > body.clientHeight + 1) found.push("#sheet-body");
    if (sheet.scrollHeight > sheet.clientHeight + 1) found.push("#sheet");
    return found;
  });
const shot = (name) =>
  shots ? page.screenshot({ path: `${shots}/${name}.png` }) : null;
try {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  const seed = (await (await page.request.get(`${base}/api/seed`)).json()).seed;
  const made = await page.request.post(
    `${base}/api/newlife?${new URLSearchParams({ seed, person })}`,
    { timeout: 300000 },
  );
  assert.equal(made.status(), 200);
  await page.reload();
  await page.locator("#front-continue").waitFor();
  await page.locator("#front-continue").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  console.log(
    "Place:",
    await page.locator("#card-place").innerText(),
    "seed",
    seed,
  );
  const { contestId, tried } = await fileWhenFilingOpens(page);
  assert.ok(
    contestId,
    `the player could file for nothing in this town: ${tried.join("; ")}`,
  );

  // Options: whole, with Quit to title inside the panel.
  await page.keyboard.press("Escape");
  await page.locator('[data-testid="quit-to-title"]').waitFor();
  await page.waitForTimeout(600);
  assert.deepEqual(await scrollers(), [], "Options scrolls");
  const fits = await page.evaluate(() => {
    const quit = document
      .querySelector('[data-testid="quit-to-title"]')
      .getBoundingClientRect();
    const sheet = document.getElementById("sheet").getBoundingClientRect();
    return quit.bottom <= sheet.bottom && quit.top >= sheet.top;
  });
  assert.ok(fits, "Quit to title is cut off at the panel's edge");
  await shot("options");
  await page.locator("#sheet-close").click();

  // Travel: nothing scrolls.
  await page.locator('.side-button[data-tab="travel"]').click();
  await page.locator(".travel-tile").first().waitFor();
  await page.waitForTimeout(600);
  console.log("Travel lists", await page.locator(".travel-tile").count());
  assert.deepEqual(await scrollers(), [], "Travel scrolls");
  await shot("travel");
  // Campaign and the pages inside it: nothing scrolls and every button is inside the panel.
  const whole = async (what) => {
    await page.waitForTimeout(800);
    assert.deepEqual(await scrollers(), [], `${what} scrolls`);
    const cut = await page.evaluate(() => {
      const sheet = document
        .getElementById("sheet-body")
        .getBoundingClientRect();
      return [...document.querySelectorAll("#sheet-body button")]
        .filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width && (r.bottom > sheet.bottom || r.right > sheet.right);
        })
        .map((b) => b.textContent);
    });
    assert.deepEqual(cut, [], `${what}: cut off at the panel's edge`);
    await shot(what.replaceAll(" ", "-").toLowerCase());
  };
  await openCampaign(page);
  await whole("Campaign");
  await boardButton(page, "where-i-stand").click();
  await page.locator(".stand-table").waitFor();
  await whole("Where I stand");
  // x goes back to Campaign, never out of the menu.
  await page.locator("#sheet-close").click();
  await page.locator(".campaign-board").first().waitFor();
  await page.locator("#sheet-close").click();

  // Politics reopens on the tab it was left on. Each press waits for its page to be drawn: the
  // server answers one request at a time, so a press made too early waits behind the last.
  const politics = page.locator('.side-button[data-tab="politics"]');
  const onTab = (name) =>
    page.waitForFunction(
      (want) =>
        !document.getElementById("sheet").hidden &&
        document.querySelector("#sheet-tabs .tab.on")?.textContent === want &&
        document.querySelector("#sheet-body .roster-screen.bills"),
      name,
      { timeout: 120000 },
    );
  await politics.click();
  await page
    .locator("#sheet-tabs")
    .getByRole("button", { name: "Bills", exact: true })
    .click();
  await onTab("Bills");
  await page.locator("#sheet-close").click();
  await page.waitForFunction(() => document.getElementById("sheet").hidden);
  await politics.click();
  await onTab("Bills");
  await shot("politics-reopened");
  assert.deepEqual(errors, []);
  console.log("PANELS NO SCROLL BROWSER: ok");
} finally {
  await browser.close();
}
