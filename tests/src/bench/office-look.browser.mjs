/* global process, URL, console, document */
// Pictures only: Your office as the player sees it from a seat, for the pull requests that change that
// screen (CTO, Dec 10). A new game's player holds no seat, so ui-look never reaches it. This steps in as
// an officeholder through the Advanced start's own list (the dev route a player uses), plays a week and
// saves Your office. It asserts nothing and always exits 0: it judges no pull request, its own included.
// Each seat takes up to three drawn worlds, and every world passed over is named.
// Run against a fresh bench with UI_LOOK_SHOTS set: node tests/src/bench/office-look.browser.mjs
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { playThroughOpening } from "./opening.mjs";

const SHOTS = process.env.UI_LOOK_SHOTS;
if (!SHOTS) {
  console.log("office-look: UI_LOOK_SHOTS is not set, so nothing is pictured");
  process.exit(0);
}
mkdirSync(SHOTS, { recursive: true });
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
// The seat, by the part of its term record that names the office.
const SEATS = [
  { name: "governor", record: ":governor:" },
  { name: "mayor", record: ":mayor:" },
];
const DRAWS = 3;

const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const visible = (id) =>
  page
    .locator(`#${id}`)
    .isVisible()
    .catch(() => false);

/** Click through whatever the day brings until the week button is free again. */
async function clearTheDay() {
  for (let i = 0; i < 30; i += 1) {
    const replies = page.locator("#talk-choices .reply");
    if ((await replies.count()) > 0 && (await replies.first().isVisible()))
      await replies.first().click();
    else if (await visible("talk-next"))
      await page.locator("#talk-next").click();
    else if (await visible("talk-leave"))
      await page.locator("#talk-leave").click();
    else if (await visible("continue")) await page.locator("#continue").click();
    else if (!(await page.locator("#week").isDisabled())) return;
    await page.waitForTimeout(800);
  }
}

/** Build an Advanced world and return its seed and place. */
async function buildWorld() {
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  await page.locator("#new-life").click();
  const built = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
    { timeout: 600000 },
  );
  await page.locator("#new-advanced").click();
  await page.locator("#front-advanced:not([hidden])").waitFor();
  await page.locator("#advanced-build").click();
  const response = await built;
  const seed = new URL(response.url()).searchParams.get("seed") ?? "";
  const place = (await response.json().catch(() => ({}))).placeName ?? "";
  await page.locator("#front-pick:not([hidden])").waitFor();
  return { seed, place };
}

async function picture(seat) {
  for (let draw = 1; draw <= DRAWS; draw += 1) {
    const { seed, place } = await buildWorld();
    const row = page
      .locator(`#pick-list button[data-record*="${seat.record}"]`)
      .first();
    if (!(await row.count())) {
      console.log(
        `office-look: ${seat.name}: passed over draw ${draw}, ${place}, seed ${seed}: no ${seat.name} to step in as`,
      );
      continue;
    }
    const who = (await row.innerText()).replace(/\s+/g, " ").trim();
    await row.click();
    await page.locator("#pick-play").click();
    await page.waitForFunction(() =>
      document.getElementById("card-name").textContent.trim(),
    );
    await playThroughOpening(page);
    // Control binds when the clock next advances: play a week, then clear what it brings.
    await page.locator("#week").click();
    await clearTheDay();
    await page
      .locator('#rings [data-tab="politics"]')
      .first()
      .evaluate((e) => e.click());
    await page.waitForTimeout(1200);
    const tab = page
      .locator("#sheet-tabs")
      .getByRole("button", { name: "Your office" });
    if (!(await tab.count())) {
      console.log(
        `office-look: ${seat.name}: ${place}, seed ${seed}, ${who}: Politics shows no Your office tab`,
      );
      return;
    }
    await tab.first().click();
    await page.waitForTimeout(1200);
    const file = `${SHOTS}/your-office-as-${seat.name}.png`;
    await page.screenshot({ path: file });
    console.log(
      `office-look: ${seat.name}: ${place}, seed ${seed}, playing as ${who}: ${file}`,
    );
    return;
  }
  console.log(`office-look: ${seat.name}: no ${seat.name} in ${DRAWS} draws`);
}

try {
  for (const seat of SEATS) {
    try {
      await picture(seat);
    } catch (error) {
      console.log(
        `office-look: ${seat.name}: stopped: ${String(error.message).split("\n")[0]}`,
      );
    }
  }
} finally {
  await browser.close();
}
