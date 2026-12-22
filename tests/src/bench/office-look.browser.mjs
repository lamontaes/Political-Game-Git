/* global process, URL, URLSearchParams, console, document */
// Every kind of office, as the player sees it from the seat. A new game's player holds none, so
// ui-look never reaches these screens. This builds one world in a place drawn from all 56, steps in as
// one holder of each kind of office it has (the Advanced start's own list), plays each a few weeks by
// pressing the buttons the screen offers, opens the office's screens and reads every word on them.
// The rules and what they mean are in tests/support/play-rules.mjs; the ones main still breaks are in
// tests/guards/not-on-yet.json. Never presses "Decide for me", so a duty the game settled by itself is
// one the player was not given.
// Run against a fresh bench: node tests/src/bench/office-look.browser.mjs
//   OFFICE_LOOK_SEED replays a world, OFFICE_LOOK_WEEKS sets the weeks in each seat, OFFICE_LOOK_ONLY
//   names the kinds to play (a comma between), UI_LOOK_SHOTS saves a picture of each office.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import {
  decidedForYou,
  judge,
  passedAndFailed,
  readWords,
  storiesWithoutBody,
} from "../../support/play-rules.mjs";
import { scanEngineText, scanNoWords } from "../../support/ui-look-scan.mjs";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const SHOTS = process.env.UI_LOOK_SHOTS;
const WEEKS = Number(process.env.OFFICE_LOOK_WEEKS ?? 3);
const ONLY = process.env.OFFICE_LOOK_ONLY?.split(",");
const words = JSON.parse(
  readFileSync(
    new URL("../../../src/bench/data/controls.json", import.meta.url),
    "utf8",
  ),
);
/** What the play never presses: leaving it to the game, reading a bill's paper, speaking on it. */
const PASS_OVER = [
  words.meeting.own,
  words.desk.own,
  words.bill.open,
  words.meeting.speakFor,
  words.meeting.speakAgainst,
];

const started = Date.now();
const tell = (line) =>
  console.log(
    `office-look [${Math.round((Date.now() - started) / 1000)} s] ${line}`,
  );
const findings = [];
/** How many of its cases each rule looked at. */
const cases = {
  "no-words": 0,
  "engine-text": 0,
  "story-without-body": 0,
  "decided-for-you": 0,
  "reason-ignored": 0,
  "passed-and-failed": 0,
};
const add = (rule, rows, where) => {
  for (const row of rows)
    findings.push({ rule, about: row.about, said: `"${row.said}" (${where})` });
};

const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

const get = async (path) => {
  const reply = await page.request.get(`${base}${path}`);
  if (!reply.ok())
    throw new Error(
      `${path} answered ${reply.status()}: ${await reply.text()}`,
    );
  return reply.json();
};
const post = async (path) => {
  const reply = await page.request.post(`${base}${path}`);
  if (!reply.ok())
    throw new Error(
      `${path} answered ${reply.status()}: ${await reply.text()}`,
    );
  return reply.json();
};
const shown = (id) => page.locator(`#${id}`).isVisible();

/** Read every word on the screen now. */
async function readScreen(where) {
  findings.push(...(await readWords(page, "body", where)));
  cases["no-words"] += 1;
  cases["engine-text"] += 1;
}

/** The scans find what they are for: planted faults, and plain twins they must pass. */
async function selfTest() {
  const own = await browser.newPage();
  await own.setContent(`<body>
<section id="bad"><h3></h3><button style="width:40px;height:20px"></button>
  <p>I work as a legislature-lower</p><p>us-federal-positions:health.medicare-drug-price-negotiation</p>
  <p>Due 2025-02-11</p><p>1162.7587 looking</p><p>macro-month:2025-02</p><p>undefined votes</p></section>
<section id="ok"><h3>Bills</h3><button aria-label="Close" style="width:40px;height:20px"></button>
  <p>A long-term plan at 10:30 AM</p><p>Ordinance 2025-10</p><p>$1,162.75 a month, 4.2 percent</p>
  <p>A well-to-do 45-year-old: yes</p></section></body>`);
  const count = async (scan, at) => (await own.evaluate(scan, at)).length;
  assert.deepEqual(
    {
      blank: await count(scanNoWords, "#bad"),
      engine: await count(scanEngineText, "#bad"),
      blankTwin: await count(scanNoWords, "#ok"),
      engineTwin: await count(scanEngineText, "#ok"),
    },
    // The empty heading draws no box, so only the empty button is on the screen.
    { blank: 1, engine: 6, blankTwin: 0, engineTwin: 0 },
    "a scan misses its planted fault or fails its plain twin",
  );
  await own.close();
}

/** Press one button and wait until the page has answered it. */
async function press(locator) {
  await locator.click({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(250);
}

/**
 * Before the vote, each colleague at the meeting is asked: a colleague with a bill before the two of
 * them that day talks about it, whatever else they say.
 */
async function askColleagues(where, seat) {
  const meeting = await get("/api/meeting");

  const bills = (meeting?.items ?? []).filter((item) => !item.takenUp);
  const seated = (meeting?.members ?? [])
    .filter((member) => !member.you)
    .map((member) => member.key);
  // The room names a member by the same id the list of officeholders does.
  const colleague = holders.find(
    (row) =>
      row.personId !== seat.personId &&
      (seated.includes(row.personId) ||
        seated.includes(`official:${row.personId}`)),
  );
  if (!bills.length) return;
  if (!colleague)
    throw new Error(`no colleague known among ${seated.join(", ")}`);
  const talk = await post(
    `/api/talk/open?otherId=${encodeURIComponent(colleague.personId)}`,
  );
  if (!talk?.lines?.length) return;
  const about = JSON.stringify(
    talk.lines.map((line) => [line.subjectId, line.sourceRecordIds]),
  );
  cases["reason-ignored"] += 1;
  if (!bills.some((item) => about.includes(item.billId)))
    add(
      "reason-ignored",
      [
        {
          about: "a colleague with a vote that day",
          said: talk.lines.map((line) => line.text).join(" "),
        },
      ],
      where,
    );
  await post("/api/talk/leave");
}
let holders = [];

/** Answer whatever holds the day, as a player would, reading each screen, until the week button is free. */
async function clearTheDay(where, seat) {
  let asked = "";
  for (let step = 0; step < 400; step += 1) {
    if (await shown("meeting")) {
      const title = await page.locator("#meeting-title").innerText();
      if (asked !== title) {
        asked = title;
        await page.waitForTimeout(400);
        await readScreen(`${where}, ${title}`);
        await askColleagues(where, seat);
      }
      await press(await answer("#meeting-items", "#meeting-adjourn"));
    } else if (await shown("desk")) {
      await page.waitForTimeout(300);
      await readScreen(`${where}, the desk`);
      const button = await answer("#desk-items");
      if (button) await press(button);
    } else if (await shown("election-day"))
      await press(page.locator("#election-day-acts button").last());
    else if (await shown("ballot"))
      await press(page.locator("#ballot button").last());
    else if (await shown("returns"))
      await press(page.locator("#returns button").last());
    else if (await shown("talk")) {
      const reply = page.locator("#talk-choices .reply").first();
      await readScreen(`${where}, a talk`);
      if (await reply.isVisible()) await press(reply);
      else if (await shown("talk-next"))
        await press(page.locator("#talk-next"));
      else if (await shown("talk-leave"))
        await press(page.locator("#talk-leave"));
    } else if (await shown("continue")) await press(page.locator("#continue"));
    else if (await page.locator("#week").isEnabled()) {
      // Free now, and still free once the page has settled: a scene may open a moment later.
      await page.waitForTimeout(500);
      if (
        (await page.locator("#week").isEnabled()) &&
        !(await shown("talk")) &&
        !(await shown("desk")) &&
        !(await shown("meeting"))
      )
        return;
    }
    await page.waitForTimeout(150);
  }
  throw new Error(`${where}: the day never came free again`);
}

/** The next button to press on a panel: the first that answers the first open matter, else the panel's own way on. */
async function answer(panel, otherwise) {
  const buttons = page.locator(`${panel} button:enabled`);
  for (let at = 0; at < (await buttons.count()); at += 1) {
    const button = buttons.nth(at);
    if (!(await button.isVisible())) continue;
    if (await button.evaluate((node) => node.closest(".choice-menu") !== null))
      continue;
    const said = (await button.innerText()).trim();
    if (PASS_OVER.includes(said)) continue;
    // A post offered with "Decided for me" already picked is left open instead: naming no one is the
    // player's own choice, and naming the one the game picked would not be.
    if (
      said === words.orders["post-issue"] ||
      said === words.nominations.nominate
    )
      continue;
    return button;
  }
  return otherwise ? page.locator(otherwise) : null;
}

/** The page has its answers and has drawn them. */
async function settled() {
  await page.waitForTimeout(200);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(300);
}

/** Open a tab of the rail, and a page of it when named. */
async function openMenu(ring, tab) {
  await page
    .locator(`#rings [data-tab="${ring}"]`)
    .first()
    .evaluate((node) => node.click());
  await settled();
  if (!tab) return true;
  const button = page
    .locator("#sheet-tabs")
    .getByRole("button", { name: tab, exact: true });
  if (!(await button.count())) return false;
  await button.first().click();
  await settled();
  return true;
}
async function closeMenu() {
  if (await shown("sheet-close")) await page.locator("#sheet-close").click();
}

/** Each failed bill a chamber had passed: open its page and read whether it says why the bill failed. */
async function readFailedBills() {
  const failed = (await get("/api/bills/following")).filter(
    (bill) =>
      bill.status === "failed" &&
      bill.floor.some((row) => /pass|adopt/i.test(row.result ?? "")),
  );
  if (failed.length) {
    await openMenu("politics", words.titles.bills);
    await page.locator("#sheet-body .pick").first().waitFor();
  }
  let read = 0;
  for (const bill of failed) {
    if (read === 6) break;
    const row = page
      .locator("#sheet-body .pick")
      .filter({ hasText: bill.title })
      .filter({ hasText: bill.number })
      .first();
    if (!(await row.count()))
      throw new Error(
        `${bill.number} "${bill.title}" is not on the Bills page`,
      );
    await row.click();
    await settled();
    cases["passed-and-failed"] += 1;
    findings.push(
      ...passedAndFailed({
        number: bill.number,
        floor: bill.floor,
        page: await page.locator("#sheet-body").innerText(),
      }),
    );
    read += 1;
  }
  await closeMenu();
  return `${failed.length} failed bills a chamber had passed, ${read} read`;
}

/** Build an Advanced world, and return its place and everyone who holds an office in it. */
async function buildWorld() {
  if (process.env.OFFICE_LOOK_SEED)
    await page.route("**/api/seed", async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        response,
        json: {
          ...(await response.json()),
          seed: process.env.OFFICE_LOOK_SEED,
        },
      });
    });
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
  const body = await response.json();
  if (!response.ok()) throw new Error(`the world did not build: ${body.error}`);
  await page.locator("#front-pick:not([hidden])").waitFor();
  return {
    seed: new URL(response.url()).searchParams.get("seed"),
    place: body.placeName,
    holders: await get("/api/advanced/officeholders"),
  };
}

/**
 * A member of a town's or a county's body writes a bill, by the act their Draft button makes, so a
 * coming meeting has a vote and the game stops for it. True when the bill is on its way.
 */
async function writeBill(seat) {
  if (["state", "federal"].includes(seat.level)) return false;
  const view = await get(`/api/seat?id=${encodeURIComponent(seat.personId)}`);
  const body = view.bodies.find((row) => !row.byRequest);
  if (!body) return false;
  for (const question of view.questions) {
    const bill = await post(
      `/api/seat/act?${new URLSearchParams({ kind: "draft", officeId: body.officeId, question, value: "1" })}`,
    );
    if (bill.status === "drafted") return true;
  }
  throw new Error("no question in the catalog could be drafted");
}

/**
 * Step in as an officeholder: the first from the Advanced list, the rest from the title's Continue. The
 * game does not let go of a seat whose day still holds a meeting or a deadline, so the seat left (`last`)
 * lives on a day at a time until its day is done.
 */
async function stepIn(seat, last) {
  if (!last) {
    await page.locator("#pick-search").fill(seat.name);
    await page
      .locator(`#pick-list button[data-record="${seat.termId}"]`)
      .click();
    await page.locator("#pick-play").click();
  } else {
    for (let day = 0; ; day += 1) {
      const reply = await page.request.post(
        `${base}/api/play?id=${encodeURIComponent(seat.personId)}`,
      );
      if (reply.ok()) break;
      const said = await reply.text();
      if (day === 14 || !said.includes("A held deadline"))
        throw new Error(said);
      // The refusal leaves the page behind the server: take the day up where it is held.
      await page.goto(`${base}/play`);
      await page.locator("#front-continue:enabled").click();
      await page.waitForTimeout(800);
      await clearTheDay(`leaving ${last.title}`, last);
      await page.locator("#day").click();
      await page.waitForTimeout(400);
      await clearTheDay(`leaving ${last.title}`, last);
    }
    await page.goto(`${base}/play`);
    await page.locator("#front-continue:enabled").click();
  }
  await page.waitForFunction(() =>
    document.getElementById("card-name")?.textContent.trim(),
  );
}

let where = "no world";
const played = [];
const unplayed = [];
try {
  await selfTest();
  const world = await buildWorld();
  where = `${world.place}, seed ${world.seed}`;
  tell(where);
  holders = world.holders;
  // One holder of each kind of office, by the title the game gives it.
  const kinds = new Map();
  for (const holder of world.holders)
    if (!kinds.has(holder.title)) kinds.set(holder.title, holder);
  let last = null;
  for (const [title, seat] of kinds) {
    if (ONLY && !ONLY.includes(title)) continue;
    const at = `as ${title}`;
    try {
      const before = findings.length;
      await stepIn(seat, last);
      last = seat;
      await clearTheDay(at, seat);
      const since = (await get("/api/title")).life.date;
      const wrote = await writeBill(seat);
      const asked = cases["reason-ignored"];
      // The bill's meeting may be a month off: played on to, or to the end of the second month.
      for (
        let week = 0;
        week < WEEKS ||
        (wrote && cases["reason-ignored"] === asked && week < 9);
        week += 1
      ) {
        await page.locator("#week").click();
        await page.waitForTimeout(400);
        await clearTheDay(at, seat);
      }
      const office = await openMenu("politics", "Your office");
      await readScreen(`${at}, Your office`);
      if (SHOTS)
        await page.screenshot({
          path: `${SHOTS}/your-office-as-${title.replace(/\W+/g, "-").toLowerCase()}.png`,
        });
      await closeMenu();
      await openMenu("news");
      await readScreen(`${at}, the news`);
      await closeMenu();
      const id = encodeURIComponent(seat.personId);
      const acts = (await get(`/api/office?id=${id}`)).acts;
      const news = await get(`/api/news?id=${id}`);
      cases["decided-for-you"] += acts.filter((act) => act.date > since).length;
      cases["story-without-body"] += news.length;
      findings.push(
        ...decidedForYou(acts, since).map((row) => ({
          ...row,
          said: `${row.said} (${at})`,
        })),
        ...storiesWithoutBody(news),
      );
      played.push(title);
      tell(
        `${title}: from ${since}${office ? "" : ", no Your office tab"}, ${findings.length - before} found`,
      );
    } catch (error) {
      // A seat the play could not get through is a failure below, after the others are played.
      unplayed.push(`${title}: ${String(error.message).split("\n")[0]}`);
      tell(`stopped as ${unplayed.at(-1)}`);
      if (SHOTS)
        await page
          .screenshot({ path: `${SHOTS}/stopped-as-${played.length}.png` })
          .catch(() => {});
    }
  }
  tell(await readFailedBills());
} finally {
  await browser.close();
}
if (errors.length)
  console.log(`page errors seen:\n  ${[...new Set(errors)].join("\n  ")}`);
const failures = judge(findings, cases, where);
if (unplayed.length)
  failures.push(`offices that could not be played: ${unplayed.join(" | ")}`);
assert.ok(played.length, "no office was played");
assert.deepEqual(failures, [], "a screen broke a rule that is on");
console.log(`PASS ${played.length} kinds of office, ${where}`);
