/* global process, console, fetch, URLSearchParams */
// The ballot paper names each race's district (S17, the deputy CTO's Dec 5 assignment): at Homosassa
// Springs, Florida, the Nov 3, 2026 ballot held four papers titled "For Commissioner" and nothing
// to tell them apart. On the bench (npm run bench), a life in a world drawn from BALLOT_SEED (else
// a fresh seed) in places drawn from all 56 plays to election day, and the check reads the polling
// scene the server sends and the headings the ballot draws:
//   - no two papers on one ballot carry the same title: an office with several districts names
//     each paper's district ("Commissioner (District 3)"), as the Government page does;
//   - the ballot screen's own module heads each race with that title;
//   - at the polls, every name is on one page of the ballot and only one (tests/support/ballot-pages.mjs).
// A world whose ballot repeats no office is passed over and named. BALLOT_PLACE=<place key> with
// BALLOT_SEED=<the whole seed> replays one world exactly. Worlds are drawn one after another until
// BALLOT_READ (default 2) had a repeated office to read, at most BALLOT_WORLDS (default 6); the
// run names every world it passed over and how many it read.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { checkBallotPages } from "../../support/ballot-pages.mjs";
import { drawPlace } from "../../../scripts/core2-year/place.ts";

const base = `http://localhost:${process.env.BENCH_PORT ?? 3000}`;
const runSeed = process.env.BALLOT_SEED ?? `ballot-district-${Date.now()}`;
const replay = process.env.BALLOT_PLACE;
const worlds = replay ? 1 : Number(process.env.BALLOT_WORLDS ?? 6);
const wanted = Number(process.env.BALLOT_READ ?? 2);
const target = process.env.BALLOT_DATE ?? "2026-11-03";
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? "/usr/bin/chromium",
});

const person = JSON.stringify({
  givenName: "Pat",
  familyName: "Voter",
  gender: "female",
  birthYear: 1985,
  birthMonth: 6,
  birthDay: 1,
});

/** A POST to the bench, its body read whatever the status. */
const post = async (page, path, query) => {
  const res = await page.request.post(
    `${base}${path}?${new URLSearchParams(query)}`,
    { timeout: 900000 },
  );
  return { ok: res.ok(), body: await res.json().catch(() => ({})) };
};

/** Plays through each stop the day brings, keeping the polling scene the server sends. */
const settle = async (page, packet, got) => {
  let at = packet;
  for (let k = 0; k < 60 && at?.kind === "stop"; k += 1) {
    const { body } = await post(page, "/api/resume", { pauseId: at.pauseId });
    if (body.pollingPlace) got.scene = body.pollingPlace;
    at = body.packet;
  }
};

/** A life to the morning of election day; the polling scene, or null where the day brings none. */
const toElectionDay = async (page, place, seed) => {
  const made = await post(page, "/api/newlife", {
    seed,
    placeKey: place,
    person,
  });
  const life = made.body;
  const got = { scene: null };
  for (let hop = 0; hop < 80 && !got.scene; hop += 1) {
    const now = await post(page, "/api/play", { id: life.personId });
    await settle(page, now.body.packet, got);
    const res = await post(page, "/api/advance", {
      mode: "calendar",
      date: target,
    });
    if (res.body.pollingPlace) got.scene = res.body.pollingPlace;
    if (res.ok && res.body.packet?.kind === "stop") {
      await settle(page, res.body.packet, got);
      continue;
    }
    if (res.ok || /can.t go backward/.test(JSON.stringify(res.body))) break;
    if (/polling place first/.test(JSON.stringify(res.body))) {
      if (got.scene) break;
      await post(page, "/api/polling-place/leave", { id: life.personId });
      continue;
    }
    assert.fail(
      `${place} (${seed}): ${JSON.stringify(res.body).slice(0, 160)}`,
    );
  }
  return { scene: got.scene, personId: life.personId };
};

/** The headings the ballot screen draws for a scene's contests, rendered by the bench's own module. */
const headings = (page, contests) =>
  page.evaluate(async (races) => {
    const { controls } = {
      controls: await (await fetch("/api/controls")).json(),
    };
    const { ballotPaper } = await import("/ui/ballot-paper.mjs");
    const paper = ballotPaper({
      heading: "",
      contests: races,
      labels: { ...controls.polling, sharedWords: {} },
      topic: (question) => question,
      view: { page: 0, person: null },
      onMark: () => {},
      onCast: () => {},
      know: async () => null,
      onLeave: () => {},
    });
    return [...paper.querySelectorAll(".ballot-race")].map((h) =>
      h.textContent.replace(/\s+/g, " ").trim(),
    );
  }, contests);

const seen = [];
const failures = [];
let read = 0;
let paged = 0;
try {
  for (let w = 0; w < worlds && read < wanted; w += 1) {
    const seed = replay ? runSeed : `${runSeed}:${w}`;
    const drawn = replay ? null : drawPlace(runSeed, `ballot-district-${w}`);
    const place = replay ?? drawn.key;
    const label = `${drawn ? `${drawn.name} (${place})` : `place ${place}`}, seed ${seed}`;
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/play`);
    const { scene } = await toElectionDay(page, place, seed);
    if (!scene) {
      seen.push(`${label}: no ballot on ${target}; passed over`);
      await page.close();
      continue;
    }
    // The same ballot on the page: the player goes to the polls when they open and turns its pages.
    await page.reload();
    await page.locator("#front-continue").click();
    const goVote = page.locator("#election-day button", { hasText: "Go vote" });
    for (let hour = 0; hour < 24 && !(await goVote.isVisible()); hour += 1) {
      await page.getByRole("button", { name: "Hour", exact: true }).click();
      await goVote.waitFor({ timeout: 5000 }).catch(() => {});
    }
    await goVote.click();
    const pages = await checkBallotPages(page);
    paged = Math.max(paged, pages);
    const titles = scene.contests.map((c) => c.title);
    // The ballot repeats an office when two papers share the office a district would tell apart:
    // read as the papers' titles with a district's words taken off.
    const office = (title) => title.replace(/\s*\(District [^)]*\)$/, "");
    const offices = titles.map(office);
    const repeated = offices.filter((o, i) => offices.indexOf(o) !== i);
    if (!repeated.length) {
      seen.push(
        `${label}: ${titles.length} papers, no office repeats; passed over`,
      );
      await page.close();
      continue;
    }
    read += 1;
    seen.push(`${label}: ${titles.length} papers: ${titles.join(" | ")}`);
    const twins = titles.filter((t, i) => titles.indexOf(t) !== i);
    if (twins.length)
      failures.push(
        `${label}: papers share a title, so a voter cannot tell the districts apart: ${[...new Set(twins)].join(", ")}`,
      );
    const drawnHeadings = await headings(page, scene.contests);
    for (const line of titles) {
      if (!drawnHeadings.some((h) => h.startsWith(line)))
        failures.push(`${label}: the ballot draws no heading "${line}"`);
    }
    assert.deepEqual(errors, [], `${label}: page errors`);
    await page.close();
  }
  console.log(seen.join("\n"));
  console.log(`${read} world(s) had a repeated office and were read`);
  assert.deepEqual(failures, [], `\n${failures.join("\n")}`);
  assert.ok(paged > 1, "no ballot here was long enough for a second page");
  console.log("ok: each race on the ballot paper names its district");
} finally {
  await browser.close();
}
