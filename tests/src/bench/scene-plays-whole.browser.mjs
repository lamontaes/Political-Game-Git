/* global process, URL, console, document, setTimeout */
// A scene that comes due plays from its first line to its last, once, however the player presses.
// In drawn towns, playing a member of a local body week by week, this presses at the three moments
// that used to lose one:
//   early  - the card's Continue, while a scene is still on its way to the talk box;
//   twice  - Continue again and again at the end of a talk, while the day is still going on from it
//            (behind counts the times another scene came next);
//   after  - the card's Continue again, while the day goes on from an adjourned meeting.
// The server's answers are held at those moments, so the presses land there every time.
// The first scene also fails to load once, and the first meeting or desk three times running: each
// has to open all the same, with no stop answered meanwhile.
// TOWNS is how many to draw; BENCH_SEED replays the first; SHOTS_DIR saves a scene's screen.
// Run against a fresh bench: node tests/src/bench/scene-plays-whole.browser.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { memberInPickList } from "../../support/pick-member.mjs";
import { playThroughOpening } from "./opening.mjs";

const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TOWNS = Number(process.env.TOWNS ?? 1);
/** Presses in one town, some ten weeks of play, before it is passed over as too quiet. */
const PRESSES = 110;
/** Towns drawn for each one wanted, before the test says no town had all three moments. */
const DRAWS = 5;
/** Bills the player drafts on the first day. */
const BILLS = 3;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});

async function playTown(town) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(120000);
  const faults = [];
  page.on("pageerror", (e) => faults.push(`page error: ${e.message}`));
  const path = (r) => new URL(r.url()).pathname;
  const query = (r, key) => new URL(r.url()).searchParams.get(key);

  // What the player has been shown of the scene the clock is held for.
  let due; // the next scene a stop holds, until it is drawn
  let behind = []; // the stop's other scenes, which come after it
  let drawn; // the scene in the talk box
  let pressed = 0; // presses made since it was drawn
  const told = [];
  const first = new Map(); // first replies given, by scene
  const did = { early: 0, twice: 0, behind: 0, after: 0 };
  let twice = 0; // rooms still to be asked for by a double press
  let resumed = 0;
  let going = 0; // resumes the server has yet to answer
  let sent; // the stop the last of them answers
  let held = false; // the next resume is held, so presses land while it is on its way
  let nextStory;

  await page.route("**/api/scene?*", async (route) => {
    if (twice > 0 && (twice -= 1) === 0) {
      // The second press's room waits for the next scene to open, or for the day to go on without one.
      await Promise.race([nextStory, wait(4000)]);
      await wait(300);
    } else {
      // With a scene due the room is slow, so there is always a gap before the scene opens.
      await wait(100);
      if (due) await wait(1200);
    }
    await route.continue().catch(() => {});
  });
  await page.route("**/api/resume*", async (route) => {
    if (held) await wait(700);
    await route.continue().catch(() => {});
  });
  const refusals = ["scene", "panel", "panel", "panel"]; // what has yet to fail to load
  let unopened; // a meeting or desk that failed to load, until it opens
  await page.route(
    /\/api\/(story|meeting|desk|orders)(\?.*)?$/,
    async (route) => {
      const what = path(route.request()) === "/api/story" ? "scene" : "panel";
      if (
        route.request().method() !== "GET" ||
        (what === "scene" && !due) ||
        !refusals.includes(what)
      )
        return route.continue().catch(() => {});
      refusals.splice(refusals.indexOf(what), 1);
      if (what === "panel") unopened = path(route.request());
      await route.fulfill({ status: 500, json: { error: "Not now." } });
    },
  );
  page.on("request", (r) => {
    if (path(r) === "/api/resume") {
      resumed += 1;
      if (unopened) faults.push(`went on before it opened: ${unopened}`);
      if (going && sent === query(r, "pauseId"))
        faults.push(`the same stop was answered twice: ${sent}`);
      going += 1;
      sent = query(r, "pauseId");
      if (due) faults.push(`went on before the scene was shown: ${due}`);
      else if (behind.length)
        faults.push(`went on without a scene of the same stop: ${behind}`);
      else if (drawn && pressed === 0)
        faults.push(`the scene was put away with nothing pressed: ${drawn}`);
      drawn = undefined;
    }
    if (path(r) === "/api/story/reply" && /^\d+$/.test(query(r, "path"))) {
      const scene = `${query(r, "momentId")} ${query(r, "typeKey")}`;
      first.set(scene, (first.get(scene) ?? 0) + 1);
      if (first.get(scene) > 1) faults.push(`the scene started over: ${scene}`);
    }
  });
  const answered = async (r) => {
    if (path(r) === "/api/resume") going -= 1;
    if (path(r) === "/api/resume" && r.status() >= 400)
      faults.push(`the server refused: ${await r.text()}`);
    if (["/api/resume", "/api/advance"].includes(path(r)) && r.ok()) {
      const modules = (await r.json()).packet?.stop?.modules ?? [];
      [due, ...behind] = modules
        .filter((m) => m.moduleId === "p13-story-director")
        .map((m) => m.recordId);
    }
    if (path(r) === unopened && r.ok()) unopened = undefined;
    if (path(r) === "/api/story" && r.ok()) {
      const story = await r.json();
      const line = story.narration[0]?.text ?? story.talk?.opening[0]?.text;
      if (behind.includes(query(r, "momentId"))) {
        due = query(r, "momentId");
        behind = behind.slice(behind.indexOf(due) + 1);
      }
      if (query(r, "momentId") !== due) return;
      await page.waitForFunction(
        (text) =>
          !document.getElementById("talk").hidden &&
          document.getElementById("talk-lines").textContent.includes(text),
        line,
        { timeout: 5000 },
      );
      drawn = due;
      due = undefined;
      pressed = 0;
      told.push(line);
    }
  };
  page.on("response", (r) => {
    void answered(r).catch((e) => faults.push(`${path(r)}: ${e.message}`));
  });

  // A town can have no local body to sit on: draw again and name the one passed over.
  let seed = "";
  let at = -1;
  let names = [];
  await page.route("**/api/newlife*", (route) => {
    const url = new URL(route.request().url());
    if (process.env.BENCH_SEED && town === 1)
      url.searchParams.set("seed", process.env.BENCH_SEED);
    return route.continue({ url: url.toString() });
  });
  for (let draw = 1; draw <= 5 && at < 0; draw += 1) {
    const ready = page.waitForResponse((r) => r.url().endsWith("/api/title"));
    await page.goto(`http://localhost:${process.env.BENCH_PORT ?? 3000}/play`);
    await ready;
    await page.locator("#new-life").click();
    const built = page.waitForResponse((r) => path(r) === "/api/newlife", {
      timeout: 600000,
    });
    await page.locator("#new-advanced").click();
    await page.locator("#front-advanced:not([hidden])").waitFor();
    await page.locator("#advanced-build").click();
    seed = query(await built, "seed");
    seed = process.env.BENCH_SEED && town === 1 ? process.env.BENCH_SEED : seed;
    await page.locator("#front-pick:not([hidden])").waitFor();
    names = await page.locator("#pick-list button").allInnerTexts();
    at = await memberInPickList(page);
    if (at < 0) console.log(`passed over draw ${draw}: seed ${seed}`);
  }
  assert.ok(at >= 0, "no member of a body to step in as in five draws");
  await page.locator("#pick-list button").nth(at).click();
  await page.locator("#pick-play").click();
  await page.waitForFunction(() =>
    document.getElementById("card-name").textContent.trim(),
  );
  const place = await page.locator("#card-place").innerText();
  console.log("Seed:", seed, "Place:", place, "Player:", names[at]);
  await playThroughOpening(page);

  // Politics opens on Your office once it was used, and its tab asks for it again: the second answer
  // comes late here, as it can on a slow machine, and must not draw over the page opened since.
  let seatsAsked = 0;
  await page.route("**/api/seat?*", async (route) => {
    seatsAsked += 1;
    if (seatsAsked > 1) await wait(1500);
    await route.continue();
    seatsAsked -= 1;
  });

  // Bills of their own bring people to the door, one after another, and a meeting to vote at.
  for (let bill = 0; bill < BILLS; bill += 1) {
    await page
      .locator('#rings [data-tab="politics"]')
      .first()
      .evaluate((e) => e.click());
    await page
      .locator("#sheet-tabs")
      .getByRole("button", { name: "Your office" })
      .click();
    await page
      .locator('.office-board [data-act="write-a-bill"]')
      .first()
      .click();
    // A subject the body can't pass says why beside its name, and its Draft is off.
    const subjects = page.locator(
      '.draft-card .pick:not([data-blocked="true"])',
    );
    await subjects.first().waitFor();
    if (bill === 1) {
      await wait(2500);
      assert.equal(
        await page.locator(".draft-card").count(),
        1,
        `${place}, seed ${seed}: Write a bill closed by itself`,
      );
    }
    // The list is drawn again once what the body may pass is known: a town with fewer drafts fewer.
    const took = await subjects
      .nth(bill)
      .click({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (!took) {
      await page.locator("#sheet-close").click();
      break;
    }
    const drafted = page.waitForResponse(
      (r) => r.request().method() === "POST" && r.ok(),
    );
    await page
      .locator("#sheet-body button", { hasText: /^Draft$/ })
      .first()
      .click();
    await drafted;
    await page.locator("#sheet-close").click();
  }

  await page.unroute("**/api/seat?*");

  const visible = (id) => page.locator(`#${id}`).isVisible();
  const click = (selector, times = 1) =>
    page.evaluate(
      ([css, n]) => {
        // Only what the player can see can be pressed.
        const node = document.querySelector(css);
        if (node?.checkVisibility())
          for (let i = 0; i < n; i += 1) node.click();
      },
      [selector, times],
    );
  const done = () =>
    did.early && did.twice && did.after && !refusals.length && !unopened;
  let waited = 0;
  for (let i = 0; i < PRESSES && !done() && !faults.length; i += 1) {
    await wait(250);
    if (due) {
      // The scene is on its way: Continue is pressed at it, over and over.
      await click("#continue");
      did.early += 1;
      waited += 1;
      if (waited > 60) faults.push(`the scene never came: ${due}`);
      continue;
    }
    waited = 0;
    if (await visible("meeting")) {
      const yes = page.locator("#meeting-items .meeting-acts button", {
        hasText: /^Yes$/,
      });
      if (await yes.count()) {
        await yes
          .first()
          .click({ timeout: 3000 })
          .catch(() => {});
        continue;
      }
      const before = resumed;
      held = true;
      await click("#meeting-adjourn");
      for (let n = 0; n < 40 && resumed === before; n += 1) await wait(50);
      if (going) did.after += 1;
      for (let n = 0; n < 5 && going; n += 1) {
        await click("#continue");
        await wait(100);
      }
      held = false;
    } else if (await visible("desk")) await click("#desk-items button:enabled");
    else if (await visible("ballot"))
      await click("#ballot button:last-of-type");
    else if (await visible("election-day"))
      await click("#election-day-acts button:last-child");
    else if (await visible("talk")) {
      pressed += 1;
      if (SHOTS && told.length === 1)
        await page.screenshot({ path: `${SHOTS}/scene-${town}.png` });
      if (await page.locator("#talk-choices .reply").count())
        await click("#talk-choices .reply");
      else if (await visible("talk-next")) {
        const scenes = told.length;
        nextStory = page
          .waitForResponse((r) => path(r) === "/api/story", { timeout: 4000 })
          .catch(() => {});
        twice = 2;
        held = true;
        await click("#talk-next", 2);
        await wait(300);
        if (going) did.twice += 1;
        // On through the moment the day has stopped again and its scene is not yet drawn.
        for (let n = 0; n < 150 && (going || due) && !faults.length; n += 1) {
          // Once the next scene is due, a press of its own box would only move it on a line.
          if (going) await click("#talk-next");
          await click("#continue");
          await wait(100);
        }
        held = false;
        await wait(300);
        // Another scene is behind this one: both presses are over before it is judged.
        if (due || told.length > scenes) {
          await nextStory;
          await wait(1000);
          did.behind += 1;
        }
        twice = 0;
      } else await click("#talk-leave");
    } else {
      if (await visible("continue")) await click("#continue");
      else await click("#week");
      await Promise.race([
        page.waitForResponse((r) => /resume|advance/.test(path(r)), {
          timeout: 60000,
        }),
        wait(3000),
      ]).catch(() => {});
    }
  }
  assert.deepEqual(faults, [], `${place}, seed ${seed}`);
  await page.close();
  const whole = Boolean(done());
  console.log(
    `${whole ? "PASS" : "passed over, too quiet"} ${place}: ${told.length} scenes whole`,
    did,
  );
  return whole;
}

try {
  let played = 0;
  for (let draw = 1; draw <= TOWNS * DRAWS && played < TOWNS; draw += 1)
    if (await playTown(draw)) played += 1;
  assert.equal(played, TOWNS, "too few towns had all three moments");
} finally {
  await browser.close();
}
