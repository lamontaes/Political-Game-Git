/* global process, URL, console, document */
// A duty asks a mayor on the page: the faces are the people it names, an answer that fails is shown
// and not redrawn as if nothing happened, and the duty can still be answered afterward.
// BENCH_SEED replays a world; SHOTS_DIR saves screens; BENCH_PORT names the bench.
// Run against a fresh bench: node tests/src/bench/office-duty-answer.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { playThroughOpening } from "./opening.mjs";

const FAILED = JSON.parse(
  readFileSync(
    new URL("../../../src/bench/data/controls.json", import.meta.url),
    "utf8",
  ),
).time.failed;
const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const shot = (name) =>
  SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const desk = page.locator("#desk");
const deskText = () => desk.innerText();
try {
  if (process.env.BENCH_SEED)
    await page.route("**/api/newlife*", (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("seed", process.env.BENCH_SEED);
      return route.continue({ url: url.toString() });
    });
  let seed = "";
  let asked = "";
  for (let attempt = 1; attempt <= 5 && !asked; attempt += 1) {
    const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
    await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
    await ready;
    await page.locator("#new-life").click();
    const built = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/newlife",
      { timeout: 600000 },
    );
    await page.locator("#new-advanced").click();
    await page.locator("#front-advanced:not([hidden])").waitFor();
    await page.locator("#advanced-build").click();
    seed = new URL((await built).url()).searchParams.get("seed");
    await page.locator("#front-pick:not([hidden])").waitFor();
    const names = await page.locator("#pick-list button").allInnerTexts();
    const at = names.findIndex((text) => /\nMayor/i.test(text));
    if (at < 0) {
      console.log(`draw ${attempt}: seed ${seed} has no mayor`);
      continue;
    }
    await page.locator("#pick-list button").nth(at).click();
    await page.locator("#pick-play").click();
    await page.waitForFunction(() =>
      document.getElementById("card-name").textContent.trim(),
    );
    const place = await page.locator("#card-place").innerText();
    console.log("Seed:", seed, "Place:", place);
    await playThroughOpening(page);

    // Day after day, until office hours with somebody stop the mayor.
    for (let press = 0; press < 80 && !asked; press += 1) {
      await page.waitForTimeout(700);
      if (await desk.isVisible()) {
        if (/office hours with/i.test(await deskText()))
          asked = await deskText();
        else await desk.locator("button:enabled").last().click();
        continue;
      }
      const next = page
        .locator(
          "#office-note-close:visible, #talk-options button:visible:enabled, #talk-replies button:visible:enabled, #continue:visible:enabled, #day:visible:enabled",
        )
        .first();
      if (await next.count()) await next.click().catch(() => {});
    }
    if (!asked) console.log(`nobody came to office hours in ${place}`);
  }
  assert.ok(asked, "nobody came to a mayor's office hours in five draws");
  await page.waitForTimeout(1000);
  const faces = (await page.locator("#here").innerText())
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /\S \S/.test(line));
  console.log("Asked:", asked.replace(/\n+/g, " | "), "Faces:", faces);
  assert.ok(faces.length, "nobody is in the room");
  assert.deepEqual(
    faces.filter((name) => !asked.toLowerCase().includes(name.toLowerCase())),
    [],
    `the faces are not who is waiting: ${faces}`,
  );
  // And nobody named is missing: "with A, B and C", before the answers. More than it names, it counts.
  const named = /office hours with ([^\n]+)/i.exec(asked)[1];
  if (!/\d/.test(named))
    assert.equal(
      named.split(/, (?:and )?| and /i).length,
      faces.length,
      `asked about ${named}, but the room has ${faces}`,
    );
  await shot("asked");

  // The answer fails once: the player is told.
  await page.route("**/api/orders?*", (route) =>
    route.fulfill({ status: 500, json: { error: "The answer broke." } }),
  );
  await desk.locator("button:enabled").first().click();
  // On the desk itself, in the game's words; the reason is for dev mode.
  await desk
    .getByText(FAILED)
    .waitFor({ timeout: 10000 })
    .catch(() => assert.fail("an answer failed and the desk said nothing"));
  assert.doesNotMatch(await deskText(), /The answer broke/, "the raw reason");
  await shot("answer-failed");
  await page.unroute("**/api/orders?*");
  assert.match(await deskText(), /office hours with/i, "the duty is gone");
  await desk.locator("button:enabled").first().click();
  await page.waitForTimeout(3000);
  await shot("answered");
  console.log("ok");
} finally {
  await browser.close();
}
