/* global process, console, fetch */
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
import { toElectionDay, toThePolls } from "../../support/to-the-polls.mjs";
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
      deviceScaleFactor: process.env.BALLOT_SHOTS ? 2 : 1,
    });
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${base}/play`);
    const { scene } = await toElectionDay(page, {
      base,
      place,
      seed,
      target,
    });
    if (!scene) {
      seen.push(`${label}: no ballot on ${target}; passed over`);
      await page.close();
      continue;
    }
    // The same ballot on the page: the player goes to the polls and turns its pages.
    await toThePolls(page);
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
