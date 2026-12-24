/* global process, console, document, getComputedStyle, innerHeight, innerWidth, MutationObserver, URL, URLSearchParams, window */
// The opening (wire-opening-and-home, engine map line 1): a new life opens on
// the President's address in the talk box, staged by the director as the
// `address` scene at home, in the President's own recorded words, before the
// player does anything. Both ways in are played: New game, and Play as the town's
// mayor (the CTO, Dec 22). Every box of it, at two sizes, shows the President once:
// on the talk box, never in the corner as well (owner, Nov 23). A television a
// room paints is part of the picture and is not counted. Then Skip scene ends it.
// Run against a fresh bench; the page draws the places (GOLDEN_PATH_SEED pins one):
// node --import tsx tests/src/bench/opening-address.browser.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { chromium } from "playwright";

const shots = process.argv[2];
const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const SIZES = [
  [1440, 900],
  [960, 640],
];
/** Most towns with a government have a mayor; a run this long without one is a fault. Engineering value. */
const DRAWS = 12;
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
  const title = async () => {
    const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
    await page.goto(`${base}/play`);
    await ready;
  };
  const answered = (path) =>
    page.waitForResponse((r) => new URL(r.url()).pathname === path, {
      timeout: 420_000,
    });
  const seedOf = (response) => new URL(response.url()).searchParams.get("seed");
  /** The way in most games take: New game, and the person the world makes. */
  const newGame = async () => {
    const made = answered("/api/newlife");
    await page.locator("#new-life").click();
    if (await page.locator("#new-advanced").isVisible())
      await page.locator("#new-advanced").click();
    await page.locator("#new-world").click();
    const life = await (await made).json();
    const seed = seedOf(await made);
    return { ...life, where: `New game, ${life.placeName}, seed ${seed}` };
  };
  /** Play as: a built world, and its town's mayor. A town with no mayor gets another draw. */
  const playAsMayor = async () => {
    for (let draw = 1; draw <= DRAWS; draw++) {
      const made = answered("/api/newlife");
      const listed = answered("/api/advanced/officeholders");
      await page.locator("#new-life").click();
      await page.locator("#new-advanced").click();
      await page.locator("#advanced-build").click();
      const world = await (await made).json();
      const seed = seedOf(await made);
      const mayor = (await (await listed).json()).find(
        (holder) => holder.title === "Mayor",
      );
      if (!mayor) {
        const none = `Play as: ${world.placeName}, seed ${seed}, has no mayor`;
        if (pinned) throw new Error(none);
        console.log(`${none}; drawing again`);
        await title();
        continue;
      }
      // Said before the clicks, so a click that fails names its town and seed.
      console.log(
        `Play as: stepping in as ${mayor.name}, ${world.placeName}, seed ${seed}`,
      );
      await page.locator("#pick-search").fill(mayor.name);
      await page.locator(`#pick-list [data-record="${mayor.termId}"]`).click();
      // Both are waited for together: a click that fails is the error shown, not
      // the unanswered wait that follows it when the browser closes.
      const [played] = await Promise.all([
        answered("/api/play"),
        page.locator("#pick-play").click(),
      ]);
      const life = await played.json();
      return {
        ...life,
        placeName: world.placeName,
        where: `Play as the mayor, ${world.placeName}, seed ${seed}`,
      };
    }
    throw new Error(`no town with a mayor in ${DRAWS} draws`);
  };
  /** The game this way in opens on the address, whole, and nothing is open before it. */
  const opensOnTheAddress = async (enter) => {
    await title();
    const { where, ...life } = await enter();
    console.log(`${where}; scene: ${life.sceneMomentId}`);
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
            path: `${shots}/${enter === newGame ? "new-game" : "play-as"}-${width}x${height}-${part + 1}.png`,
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
    // The first screen after it says who the player is and where (the CTO, Dec 22;
    // Story's first play of the stretch, point 10: "Nothing says I'm the mayor").
    // Read as a player reads it: whole, on the screen, at both sizes.
    const note = page.locator("#you-note");
    await note.waitFor({ state: "visible" }).catch(() => {
      throw new Error(`${where}: nothing on the first screen says who I am`);
    });
    const told = (await note.innerText()).replace(/\s+/g, " ").trim();
    const me = await (
      await page.request.get(
        `${base}/api/known?${new URLSearchParams({ id: life.personId, other: life.personId })}`,
      )
    ).json();
    assert.ok(
      told.toLowerCase().includes(me.name.toLowerCase()),
      `${where}: "${told}" doesn't name ${me.name}`,
    );
    assert.ok(
      told.includes(life.placeName),
      `${where}: "${told}" doesn't say ${life.placeName}`,
    );
    if (enter === playAsMayor)
      assert.match(told, /\bmayor\b/, `${where}: "${told}" never says mayor`);
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      if (shots)
        await page.screenshot({
          path: `${shots}/${enter === newGame ? "new-game" : "play-as"}-${width}x${height}-after.png`,
        });
      const over = await page.evaluate(() => {
        const box = (node) => node.getBoundingClientRect();
        const note = document.getElementById("you-note");
        const own = box(note);
        const wrong = [];
        if (own.left < 0 || own.top < 0) wrong.push("off the window");
        if (own.right > innerWidth || own.bottom > innerHeight)
          wrong.push("off the window");
        for (const node of note.querySelectorAll("span:not([data-close])"))
          if (node.checkVisibility() && node.scrollWidth > node.clientWidth + 1)
            if (getComputedStyle(node).display !== "inline")
              wrong.push(`cut off: ${node.textContent}`);
        for (const id of [
          "filing-note",
          "news-surface",
          "here",
          "rings",
          "card",
        ])
          for (const node of [document.getElementById(id)]) {
            if (!node?.checkVisibility()) continue;
            const other = box(node);
            if (
              own.left < other.right &&
              other.left < own.right &&
              own.top < other.bottom &&
              other.top < own.bottom
            )
              wrong.push(`over ${id}`);
          }
        return wrong;
      });
      assert.deepEqual(over, [], `${where} at ${width}x${height}: the note`);
    }
    // The Journal's note uses the same corner once days pass.
    await page.locator("#hour").click();
    await note.waitFor({ state: "hidden" });
    console.log(`${where}: the first screen says "${told}"`);
    assert.deepEqual(errors, []);
    console.log(`${where}: ${parts} boxes at two sizes, pass`);
  };
  await opensOnTheAddress(newGame);
  await opensOnTheAddress(playAsMayor);
} finally {
  await browser.close();
}
