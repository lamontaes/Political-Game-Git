/* global process, console, document, window, URL */
// Election night on its longest nights (ui/election-night.mjs), at 1440x900, 1280x800 and
// 1024x768: many places, nine names for seven seats, fourteen races in town, a governor's race in
// every state. A drawn town seldom has all of these at once, so the nights here are made up and
// only the page is looked at: everything is inside it, on one line, with nothing to scroll. It reads
// the page's own files and needs no bench. NIGHT_SHOTS saves a picture of each page.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";
import { nightFit } from "../../support/night-pages.mjs";

const bench = new URL("../../../src/bench/", import.meta.url);
const root = new URL("../../../public/", import.meta.url);
const controls = JSON.parse(
  readFileSync(new URL("data/controls.json", bench), "utf8"),
);
const NAMES = [
  "Christopher Zamora",
  "Kimberly Coleman-Whitfield",
  "Theresa Burgess",
  "Robert Noel",
  "Naomi Moreno",
  "Emerson Gallegos",
  "Alexandria Montgomery",
  "Billy Drake",
  "Connie O'Neill",
];
const PLACES = [
  "Pottawattamie County",
  "St. Joseph County",
  "Yukon-Koyukuk Census Area",
  "Prince George's County",
  "Lake County",
  "Madison County",
  "Pulaski",
];
const TITLES = [
  "Commissioner of Labor and Industries",
  "Sheriff",
  "State Representative (District 32)",
  "U.S. Senator",
];
const LINE =
  "It's over. Christopher Zamora took it by 41,237 votes, and the last of it came in from Pulaski just now.";

/** A night with `names` in the race for `seats`, `places` reporting, other races of these sizes, and so on. */
function made({ names, seats = 1, places, races, states, guests, calls }) {
  const ids = NAMES.slice(0, names).map((_, at) => `person-${at}`);
  const votes = (at, share) => Math.round((names - at) * 41237 * share);
  const totals = (share, over) =>
    ids.map((id, at) => ({
      id,
      votes: votes(at, share),
      ...(over && at < seats ? { won: true } : {}),
      ...(over && !at && seats === 1 && names > 1 ? { by: 41237 } : {}),
      ...(!over && !at && share ? { ahead: votes(0, share) } : {}),
    }));
  const reporting = PLACES.slice(0, places);
  const guest = (at) => ({
    personId: `guest-${at}`,
    name: NAMES[at],
    face: null,
    role: at ? controls.campaignBoard.volunteer : "Husband",
  });
  return {
    title: "County Commissioner (District 3)",
    voted: 1234567,
    settled: true,
    places,
    people: Object.fromEntries(
      ids.map((id, at) => [id, { name: NAMES[at], face: null }]),
    ),
    steps: [
      ...reporting.map((_, count) => ({
        lines: [{ text: LINE }],
        in: count,
        totals: totals(count / places),
        places: reporting.slice(0, count).map((name) => ({
          name,
          cast: 123456,
          votes: Object.fromEntries(ids.map((id, at) => [id, votes(at, 0.1)])),
        })),
        waiting: reporting.slice(count),
      })),
      {
        lines: [{ text: LINE }],
        in: places,
        totals: totals(1, true),
        rows: [
          { label: controls.localRaces.seats, value: String(seats) },
          { label: controls.results.yourRace, value: controls.results.won },
        ],
        places: [],
        waiting: [],
      },
    ],
    others: races.map((size, race) => ({
      title: TITLES[race % TITLES.length],
      candidates: NAMES.slice(0, size).map((name, at) => ({
        id: `other-${race}-${at}`,
        name,
        face: null,
        votes: 9000 - at * 700,
        ...(at ? {} : { won: true, by: 700 }),
      })),
    })),
    nation: Array.from({ length: states }, (_, at) => ({
      state: at % 2 ? "Massachusetts" : "Northern Mariana Islands",
      winnerParty: at % 2 ? "Democratic" : "Republican",
      marginPoints: (at % 19) + 1,
    })),
    scene: { people: Array.from({ length: guests }, (_, at) => guest(at)) },
    reader: { personId: "guest-1", name: NAMES[1], face: null, calls },
    asker: guests ? { name: NAMES[6] } : null,
  };
}
const nights = {
  alone: made({
    names: 1,
    places: 0,
    races: [],
    states: 0,
    guests: 0,
    calls: true,
  }),
  town: made({ names: 2, places: 0, races: [2, 1], states: 0, guests: 3 }),
  three: made({ names: 3, places: 7, races: [4, 9], states: 4, guests: 5 }),
  county: made({
    names: 4,
    places: 7,
    races: [2, 3, 2, 1, 4, 2, 2, 3, 1, 2, 2, 2, 2, 5],
    states: 50,
    guests: 5,
  }),
  seats: made({
    names: 9,
    seats: 7,
    places: 7,
    races: [8, 3],
    states: 3,
    guests: 5,
  }),
};
const missing = [];
const TYPES = { css: "text/css", mjs: "text/javascript", html: "text/html" };
const browser = await chromium.launch({
  executablePath: process.env.BENCH_BROWSER ?? undefined,
});
try {
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on("pageerror", (error) => {
      throw error;
    });
    await page.route("**/*", (route) => {
      const path = new URL(route.request().url()).pathname.slice(1);
      const file = [new URL(path, bench), new URL(path, root)].find(existsSync);
      if (!file) {
        // Only a picture may be missing: in another font the words take other room.
        if (!/\.(png|jpg|webp|svg|ico)$/.test(path)) missing.push(path);
        return route.abort();
      }
      // The page alone: the game that drives it stays out.
      const body = path.endsWith(".html")
        ? readFileSync(file, "utf8").replace(/<script[^]*?<\/script>/g, "")
        : readFileSync(file);
      return route.fulfill({
        body,
        contentType: TYPES[path.split(".").pop()] ?? "application/octet-stream",
      });
    });
    await page.goto("http://night.test/play.html");
    for (const [name, night] of Object.entries(nights)) {
      const pages = await page.evaluate(
        async ([night, labels]) => {
          const screen = await import("/ui/election-night.mjs");
          const pages = screen.nightPages(night);
          const panel = document.getElementById("returns");
          document.getElementById("front").hidden = true;
          panel.hidden = false;
          window.drawNight = (at) =>
            panel.replaceChildren(
              screen.electionNight({
                night,
                page: pages[at],
                next: at < pages.length - 1,
                labels,
              }),
            );
          return pages.length;
        },
        [
          night,
          {
            ...controls.returns,
            seats: controls.localRaces.seats,
            yourRace: controls.results.yourRace,
            won: controls.results.won,
            voted: controls.floor.voted,
            moreRaces: controls.polling.more,
            others: controls.titles.campaigns,
            leave: controls.travel.goHome,
          },
        ],
      );
      for (let at = 0; at < pages; at += 1) {
        await page.evaluate((at) => window.drawNight(at), at);
        await page.evaluate(() => document.fonts.ready);
        if (process.env.NIGHT_SHOTS)
          await page.screenshot({
            path: `${process.env.NIGHT_SHOTS}/${name}-${at + 1}-${width}.png`,
          });
        assert.deepEqual(
          await nightFit(page),
          { outside: [], cut: [], wrapped: [], scrolls: [] },
          `${name}, page ${at + 1} of ${pages}, ${width}x${height}`,
        );
      }
      console.log(`${width}x${height} ${name}: ${pages} pages fit`);
    }
    assert.deepEqual(missing, [], "files the page asked for");
    await page.close();
  }
} finally {
  await browser.close();
}
