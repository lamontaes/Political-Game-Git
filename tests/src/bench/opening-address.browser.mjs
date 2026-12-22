/* global process, console, document, getComputedStyle, innerHeight, innerWidth, MutationObserver, URL, window */
// The opening (wire-opening-and-home, engine map line 1): a new life opens on
// the President's address in the talk box, staged by the director as the
// `address` scene at home, in the President's own recorded words, before the
// player does anything. Every box of it, at two sizes, shows the President once:
// on the talk box, never in the corner as well (owner, Nov 23). A television a
// room paints is part of the picture and is not counted. Then Skip scene ends it.
// Run against a fresh bench; the page draws the place (GOLDEN_PATH_SEED pins one):
// node --import tsx tests/src/bench/opening-address.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const shots = process.argv[2];
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const SIZES = [
  [1440, 900],
  [960, 640],
];
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const errors = [];
try {
  const page = await browser.newPage({
    viewport: { width: SIZES[0][0], height: SIZES[0][1] },
  });
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (e) => errors.push(e.message));
  const pinned = process.env.GOLDEN_PATH_SEED;
  if (pinned)
    await page.route("**/api/newlife?*", (route) => {
      const url = new URL(route.request().url());
      url.searchParams.set("seed", pinned);
      return route.continue({ url: url.href });
    });
  // From New game to the end of the speech, every moment a player could move time
  // on, or saw the room with no speech in it. The page is watched, not polled, so
  // a moment too short to click still counts (the CTO's reading, Dec 22).
  await page.addInitScript(() => {
    window.openTooSoon = new Set();
    document.addEventListener("DOMContentLoaded", () => {
      const $ = (id) => document.getElementById(id);
      let started = false;
      let spoken = false;
      const look = () => {
        if ($("front").classList.contains("loading")) started = true;
        if (!started || window.speechOver) return;
        if (!$("talk").hidden) spoken = true;
        if (!$("front").hidden) return;
        if (!spoken) window.openTooSoon.add("the empty room");
        for (const id of ["hour", "day", "week"])
          if ($(id).checkVisibility() && !$(id).disabled)
            window.openTooSoon.add(`the ${id} button`);
      };
      new MutationObserver(look).observe(document.body, {
        attributes: true,
        childList: true,
        subtree: true,
      });
    });
  });
  const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
  await page.goto(`${base}/play`);
  await ready;
  const made = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/newlife",
    { timeout: 420_000 },
  );
  await page.locator("#new-life").click();
  if (await page.locator("#new-advanced").isVisible())
    await page.locator("#new-advanced").click();
  await page.locator("#new-world").click();
  const life = await (await made).json();
  const seed = new URL((await made).url()).searchParams.get("seed");
  const where = `${life.placeName}, seed ${seed}`;
  console.log(`Place: ${where}; scene: ${life.sceneMomentId}`);
  assert.match(
    life.sceneMomentId ?? "none",
    /president\.address/,
    `${where}: the game does not open on the President's address`,
  );
  const story = await (
    await page.request.get(
      `${base}/api/story?momentId=${encodeURIComponent(life.sceneMomentId)}`,
    )
  ).json();
  const speaker = story.speech.speakerId;
  assert.ok(
    story.beats.some((beat) => !beat.inRoom),
    `${where}: the address never cuts away, so the corner was not tested`,
  );
  await page.locator("#talk").waitFor({ state: "visible" });
  // A narration lead comes first, with only Continue. Press it until Skip
  // scene shows, at most five times, so a lead that never ends fails here.
  const skip = page.locator("#talk-skip");
  for (let step = 0; step < 5 && !(await skip.isVisible()); step++) {
    await page.locator("#talk-next").click();
    await page.waitForTimeout(300);
  }
  const line = () => page.locator("#talk-lines").innerText();
  const parts = story.beats.length;
  for (let part = 0; part < parts; part++) {
    const said = await line();
    const name = await page.locator("#talk-name").innerText();
    assert.ok(said.trim(), `${where}, box ${part + 1}: nothing is said`);
    assert.ok(name, `${where}, box ${part + 1}: the speaker is not named`);
    await page.waitForLoadState("networkidle");
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      // Fully on screen: faded all the way in, the face drawn, inside the window.
      await page
        .waitForFunction((who) => {
          const speaker = document.querySelector(
            `#talk-strip .busts-person[data-person="${who}"]`,
          );
          if (!speaker?.checkVisibility()) return false;
          for (let at = speaker; at; at = at.parentElement)
            if (getComputedStyle(at).opacity !== "1") return false;
          const faces = [...speaker.querySelectorAll("img")];
          const box = speaker.getBoundingClientRect();
          return (
            faces.length > 0 &&
            faces.every((img) => img.complete && img.naturalWidth > 0) &&
            box.width > 0 &&
            box.left >= 0 &&
            box.top >= 0 &&
            box.right <= innerWidth &&
            box.bottom <= innerHeight
          );
        }, speaker)
        .catch(() => {
          throw new Error(
            `${where}, box ${part + 1} at ${width}x${height}: ${name} is never fully on screen on the talk box`,
          );
        });
      const shown = await page.evaluate(
        (who) =>
          [...document.querySelectorAll(".busts-person")]
            .filter(
              (row) => row.checkVisibility() && !row.closest("#tv-screen"),
            )
            .filter((row) => row.dataset.person === who)
            .map((row) => row.closest("[id]")?.id),
        speaker,
      );
      if (shots)
        await page.screenshot({
          path: `${shots}/opening-address-${width}x${height}-${part + 1}.png`,
        });
      assert.deepEqual(
        shown,
        ["talk-strip"],
        `${where}, box ${part + 1} at ${width}x${height}: ${name} is on screen in ${shown.join(" and ")}`,
      );
    }
    assert.ok(await skip.isVisible(), "the address offers Skip scene");
    assert.equal((await skip.innerText()).trim(), "Skip scene");
    if (part === parts - 1) break;
    await page.locator("#talk-next").click();
    await page.waitForFunction(
      (was) => document.getElementById("talk-lines").innerText !== was,
      said,
    );
  }
  assert.deepEqual(
    await page.evaluate(() => {
      window.speechOver = true;
      return [...window.openTooSoon];
    }),
    [],
    `${where}: open to the player before the President has spoken`,
  );
  const last = await line();
  await skip.click();
  await skip.waitFor({ state: "hidden" });
  assert.ok(
    await page.locator("#week").isEnabled(),
    `${where}: time still can't be moved once the speech is over`,
  );
  assert.ok(
    !(await page.locator("#talk").isVisible()) || (await line()) !== last,
    "Skip scene ended the address",
  );
  assert.deepEqual(errors, []);
  console.log(`opening address: ${parts} boxes at two sizes, pass`);
} finally {
  await browser.close();
}
