/**
 * One race, one result every reader agrees on
 * (director-concession-received-plays-for-the-loser). In a body's at-large
 * race (several seats filled from one field, "vote for N"), each seat keeps
 * its own result record, but a candidate is named on exactly one of them: a
 * seated winner on their own seat's, a candidate who missed the cut once (on
 * the race's first seat's). So a winner remembers "elected" once and never
 * "lost", a candidate outside the top N remembers "lost" once; the concession
 * call a winner takes comes from a candidate who missed the cut, never from
 * another winner or themselves, and none plays where nobody missed it; and
 * the race reads "won" on the screens for whichever seat the count gave.
 *
 * The case is pinned from data: a small town whose calendar holds an
 * at-large race and a single seat on the same early day, so a failure can
 * only mean the code failed. Residents file one more than the seats, so
 * someone misses the cut, and two for the single seat, whose record keeps
 * every candidate named and the runner-up as the caller.
 * The drawn test below reads both sides every run: a race where someone
 * missed the cut (a call) and one where nobody did (no call).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { electionDayLine } from "../../../src/director/election-day";
import { electionResults, ownRace } from "../../../src/bench/results";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  atLargeGroup,
  checkEligibility,
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  filingDeadlineFor,
  withdrawFiling,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { gatherSignatures } from "../../support/campaign-petition-kit";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { civicFill } from "../../../src/director/civic-roles";
import type { Moment } from "../../../src/director/types";

interface Settled {
  readonly id: string;
  readonly personIds: readonly string[];
  readonly facts?: Readonly<Record<string, string>>;
}

const contestsOf = (core: CoreState) =>
  coreAPI(core)
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as ContestRow[];

const filingsOf = (core: CoreState, contestId: string) =>
  (
    coreAPI(core)
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .rows() as unknown as {
      contestId: string;
      personId: string;
      status: string;
    }[]
  ).filter((f) => f.contestId === contestId);

const recordsOf = (core: CoreState, race: readonly ContestRow[]) =>
  race.map(
    (c) =>
      core.durableLog.get(`election-result:${c.id}` as never) as unknown as
        Settled | undefined,
  );

const callersOf = (core: CoreState, personId: string, causeId: string) =>
  civicFill(
    "opponent",
    core,
    {
      personId: personId as PersonId,
      causeId,
      date: core.date,
    } as unknown as Moment,
    new Set(),
  );

/**
 * Every candidate of a decided at-large race: named once, elected or lost as
 * the count's cut says, a winner's caller one who missed the cut, the race
 * read as won for a seated candidate. Returns the line it logs.
 */
function checkRace(
  core: CoreState,
  race: readonly ContestRow[],
  where: string,
): string {
  const settled = recordsOf(core, race).map((r) => r!);
  const totals = JSON.parse(String(settled[0]!.facts?.totals)) as Record<
    string,
    number
  >;
  const ranked = Object.entries(totals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const winners = new Set(settled.map((r) => String(r.facts?.winnerId)));
  const lines: string[] = [];
  for (const [id, votes] of ranked) {
    if (!core.people.has(id as PersonId)) continue;
    const named = settled.filter((r) => r.personIds.includes(id));
    const elected = named.filter((r) => r.facts?.winnerId === id).length;
    const lost = named.filter((r) => r.facts?.winnerId !== id).length;
    const seated = winners.has(id);
    const who = `${where}: ${id} (${votes} votes, ${seated ? "seated" : "missed the cut"})`;
    // One result every reader agrees on: elected once or lost once.
    expect(elected, `${who} remembers "elected"`).toBe(seated ? 1 : 0);
    expect(lost, `${who} remembers "lost"`).toBe(seated ? 0 : 1);
    // Every seat's record agrees on who missed the cut, and names the race.
    for (const r of settled) {
      expect(
        (JSON.parse(String(r.facts?.outIds ?? "[]")) as string[]).includes(id),
        `${who} in ${r.id}'s outIds`,
      ).toBe(!seated);
      expect(r.facts?.race, `${r.id} names its race`).toBe(race[0]!.id);
      expect(r.facts?.seats, `${r.id} names its seats`).toBe(
        String(race.length),
      );
    }
    let callers: PersonId[] = [];
    if (seated) {
      const own = settled.find((r) => r.facts?.winnerId === id)!;
      callers = callersOf(core, id, own.id);
      // A winner's call comes from one who missed the cut, or none.
      for (const caller of callers) {
        expect(caller, `${who} called by themselves`).not.toBe(id);
        expect(winners.has(caller), `${who} called by ${caller}, seated`).toBe(
          false,
        );
      }
      if (ranked.every(([other]) => winners.has(other)))
        expect(callers, `${who}: nobody missed the cut, so no call`).toEqual(
          [],
        );
    }
    // The race reads won on the screens whichever seat they filed for, on
    // election night as on the results screen; and with more than one name
    // in the race, no seat of it is told as unopposed.
    expect(ownRace(core, id)?.won, `${who} own race`).toBe(seated);
    const told = electionResults(core, id).filter((r) =>
      race.some((c) => c.id === r.contestId),
    );
    expect(told.length, `${who}: one race for its seats, told once`).toBe(1);
    for (const row of told) {
      expect(row.mine?.won, `${who} on election night, ${row.contestId}`).toBe(
        seated,
      );
      expect(row.unopposed, `${row.contestId} told as unopposed`).toBe(
        ranked.length === 1,
      );
      // Election night's call can name everyone the count seated, not one of three (S50).
      expect(
        row.winners.map((w) => w.id).sort(),
        `${who} winners on ${row.contestId}`,
      ).toEqual([...winners].sort());
    }
    lines.push(
      `${id} ${votes} ${seated ? "seated" : "out"} elected ${elected} lost ${lost}${callers.length ? ` caller ${callers[0]} (${totals[callers[0]!] ?? 0})` : ""}`,
    );
  }
  return `${race.length} seats on ${race[0]!.electionDate} (${race[0]!.id}); ${lines.join("; ")}`;
}

/** A place and its at-large race, pinned from the calendar the world is built with. */
interface Pin {
  readonly name: string;
  readonly key: string;
  readonly worldSeed: string;
  /** The race's first seat. */
  readonly raceId: string;
  /** A single seat decided the same day. */
  readonly singleId: string;
}

// A five-seat council and the mayor on one August day, in a small town:
// read without playing a day, by building drawn places and listing their
// contests.
const NORTH_COURTLAND: Pin = {
  name: "North Courtland, Alabama",
  key: "0155044",
  worldSeed: "57991bf91d582506371821c6dd040c6557845a437a8b2035954fde34881fd75a",
  raceId: "contest:seat:gus2025:160661:council:0:2025-08-26",
  singleId: "contest:seat:gus2025:160661:mayor:0:2025-08-26",
};

/** Residents of the town who may run for `seatId` and are not running, in id order. */
function residentsFor(core: CoreState, seatId: string): string[] {
  const api = coreAPI(core);
  const townId = core.people.get(core.playerId!)?.placeId;
  return [...core.people.values()]
    .filter(
      (p) =>
        p.alive &&
        p.placeId === townId &&
        p.id !== core.playerId &&
        !(
          api
            .moduleState(ELECTIONS_MODULE_ID)
            .table("filings")
            .query("byPerson", [p.id]) as unknown as { status: string }[]
        ).some((row) => ["petitioning", "on-ballot"].includes(row.status)) &&
        !checkEligibility(api, p.id, seatId, null).some((c) => !c.met),
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => p.id);
}

it(`${NORTH_COURTLAND.name}: every candidate of an at-large race is named once, elected or lost as the cut says; a single seat is unchanged`, () => {
  setBookkeeping(false);
  const pin = NORTH_COURTLAND;
  const where = `${pin.name} (${pin.key}), world seed ${pin.worldSeed}`;
  const { core } = buildBenchWorld(pin.worldSeed, gameStartDate(), {
    twoLevel: true,
    placeKey: pin.key,
  });
  const api = coreAPI(core);
  const first = contestsOf(core).find((c) => c.id === pin.raceId);
  expect(first, `${where}: ${pin.raceId} on the calendar`).toBeDefined();
  const race = [...atLargeGroup(api, first!)];
  expect(race.length, `${where}: ${pin.raceId} is pooled`).toBeGreaterThan(1);
  // Residents file the day filing opens: one more than the seats, spread
  // over the seats, so someone misses the cut whoever else files; and two
  // for the single seat, so it has a rival.
  advanceToRaceFiling(core, first!);
  const filed: string[] = [];
  const fileFor = (personId: string, seatId: string) => {
    const result = fileCandidacy(api, {
      personId,
      contestId: seatId,
      platform: [],
    });
    if (["petitioning", "on-ballot"].includes(result.status ?? ""))
      filed.push(result.filing.id);
  };
  for (const id of residentsFor(core, race[0]!.id)) {
    if (filed.length > race.length) break;
    fileFor(id, race[filed.length % race.length]!.id);
  }
  expect(filed.length, `${where}: residents filed for the council`).toBe(
    race.length + 1,
  );
  for (const id of residentsFor(core, pin.singleId).slice(0, 2))
    fileFor(id, pin.singleId);
  gatherSignatures(core, ...filed);
  advanceCore(core, addDays(makeIsoDate(race[0]!.electionDate), 2));
  expect(
    recordsOf(core, race).every((r) => !!r),
    `${where}: every seat of ${race[0]!.id} decided`,
  ).toBe(true);
  // The field is who stood on the ballot: a rival who announced before
  // filing opened and withdrew (`withdrawFiling`) left the race.
  const field = new Set(
    race.flatMap((c) =>
      filingsOf(core, c.id)
        .filter((f) => f.status !== "withdrawn")
        .map((f) => f.personId),
    ),
  );
  expect(field.size, `${where}: someone misses the cut`).toBeGreaterThan(
    race.length,
  );
  const line = checkRace(core, race, where);
  // The single seat keeps every candidate named and the runner-up as its
  // winner's caller, as before.
  const single = core.durableLog.get(
    `election-result:${pin.singleId}` as never,
  ) as unknown as Settled | undefined;
  expect(
    single?.facts?.winnerId,
    `${where}: ${pin.singleId} decided`,
  ).toBeTruthy();
  const totals = JSON.parse(String(single!.facts!.totals)) as Record<
    string,
    number
  >;
  const winnerId = String(single!.facts!.winnerId);
  const others = Object.keys(totals)
    .filter((id) => id !== winnerId && core.people.has(id as PersonId))
    .sort();
  expect(
    others.length,
    `${where}: ${pin.singleId} has a rival`,
  ).toBeGreaterThan(0);
  expect(single!.facts?.race, `${single!.id} is no pooled race`).toBe(
    undefined,
  );
  expect(
    [...single!.personIds].filter((id) => id !== winnerId).sort(),
    `${single!.id} names every candidate`,
  ).toEqual(others);
  expect(
    JSON.parse(String(single!.facts!.outIds)),
    `${single!.id} outIds`,
  ).toEqual(others);
  const runnerUp = Object.entries(totals)
    .filter(([id]) => id !== winnerId && core.people.has(id as PersonId))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  expect(callersOf(core, winnerId, single!.id), `${single!.id} caller`).toEqual(
    runnerUp ? [runnerUp] : [],
  );
  process.stdout.write(
    `AT LARGE ${where}: ${line}; single ${single!.id}: ${others.length + 1} named, caller ${runnerUp}\n`,
  );
}, 600_000);

// A winner is called by someone the count left out, and by no one where the
// count left no one out (the case the replays on main showed wrong: every
// winner also "lost", another calling). Whether a place's field fills its
// seats exactly is the world's to decide (since #11260 residents' groups ask
// members to run, so a pinned town that had exactly five candidates now has
// seven), so the test reads both sides from drawn worlds and fails unless every
// run sees both: a race where someone was left out (a call) and one where
// nobody was (no call) (the CTO on #10377, Dec 10). Each world's first race
// that fills several seats is read as the world filed it. When a side is still
// missing after that, the world's next such race is built for it by the test
// and labeled so: one more resident than the seats files the day filing opens
// (someone left out), or exactly as many residents as the seats file and every
// other filing the clerk has not decided is withdrawn each day until filing
// closes (nobody left out, unless a rival the clerk already put on the ballot
// stays, and then the race is read as it fell). Every place passed over is
// named with why (E13, Dec 4).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 4;

function fieldOf(core: CoreState, race: readonly ContestRow[]) {
  return new Set(
    race.flatMap((c) =>
      filingsOf(core, c.id)
        .filter((f) => f.status !== "withdrawn")
        .map((f) => f.personId),
    ),
  );
}

type Side = "someone left out" | "nobody left out";

/** Residents file so the race is built for `side`; returns the label it reads under. */
function buildSide(core: CoreState, race: readonly ContestRow[], side: Side) {
  const api = coreAPI(core);
  advanceToRaceFiling(core, race[0]!);
  const mine = new Set<string>();
  const filed: string[] = [];
  const want = side === "someone left out" ? race.length + 1 : race.length;
  for (const id of residentsFor(core, race[0]!.id)) {
    if (filed.length >= want) break;
    const result = fileCandidacy(api, {
      personId: id,
      contestId: race[filed.length % race.length]!.id,
      platform: [],
    });
    if (["petitioning", "on-ballot"].includes(result.status ?? "")) {
      filed.push(result.filing.id);
      mine.add(id);
    }
  }
  const pull = () => {
    if (side !== "nobody left out") return;
    for (const c of race)
      for (const f of filingsOf(core, c.id))
        if (!mine.has(f.personId)) withdrawFiling(api, c.id, f.personId);
  };
  pull();
  gatherSignatures(core, ...filed);
  pull();
  const closes = race
    .map((c) => filingDeadlineFor(api, c))
    .sort()
    .at(-1)!;
  while (core.date < closes && side === "nobody left out") {
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    pull();
  }
  return `built by the test for ${side}: ${filed.length} residents filed for ${race.length} seats${side === "nobody left out" ? ", every other undecided filing withdrawn until filing closed" : ""}`;
}

it(`a winner is called exactly where someone was left out of the cut, and every run sees both (seed ${seed})`, () => {
  setBookkeeping(false);
  const seen = new Set<Side>();
  const lines: string[] = [];
  const passedOver: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS && seen.size < 2; attempt += 1) {
    const place = drawPlace(seed, `at-large-result:relationship:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    // Every race of the place that fills several seats, the earliest first.
    const groups = new Map<string, ContestRow[]>();
    for (const c of contestsOf(core)) {
      if (c.special || !c.filingOpens) continue;
      const group = [...atLargeGroup(api, c)];
      if (group.length > 1)
        groups.set(
          group
            .map((row) => row.id)
            .sort()
            .join("|"),
          group,
        );
    }
    const ordered = [...groups.values()].sort((a, b) =>
      a[0]!.electionDate.localeCompare(b[0]!.electionDate),
    );
    if (!ordered.length) {
      passedOver.push(`${where} (no race that fills several seats)`);
      continue;
    }
    let read = 0;
    for (const [index, race] of ordered.entries()) {
      if (seen.size === 2) break;
      const closes = race
        .map((c) => filingDeadlineFor(api, c))
        .sort()
        .at(-1)!;
      if (index > 0 && closes <= core.date) {
        passedOver.push(
          `${where}: ${race[0]!.id} (filing closed ${closes}, before the race read before it was decided)`,
        );
        continue;
      }
      const missing = (["nobody left out", "someone left out"] as const).find(
        (side) => !seen.has(side),
      )!;
      const label =
        index === 0 ? "as the world filed it" : buildSide(core, race, missing);
      advanceCore(core, addDays(makeIsoDate(race[0]!.electionDate), 2));
      const settled = recordsOf(core, race);
      expect(
        settled.every((r) => !!r),
        `${where}: every seat of ${race[0]!.id} decided`,
      ).toBe(true);
      const line = checkRace(core, race, where);
      let outs = 0;
      for (const r of settled) {
        const winnerId = String(r!.facts?.winnerId);
        const out = JSON.parse(String(r!.facts?.outIds ?? "[]")) as string[];
        outs = Math.max(outs, out.length);
        const callers = callersOf(core, winnerId, r!.id);
        expect(
          callers.length > 0,
          `${where}: ${r!.id}, ${out.length} left out, called by ${callers.length}`,
        ).toBe(out.length > 0);
      }
      const side: Side = outs > 0 ? "someone left out" : "nobody left out";
      seen.add(side);
      read += 1;
      lines.push(
        `${race[0]!.id}, ${label}: ${fieldOf(core, race).size} on the ballot for ${race.length} seats (${side}): ${line}`,
      );
    }
    if (!read) passedOver.push(`${where} (no race it could read)`);
  }
  process.stdout.write(
    `AT LARGE RELATIONSHIP seed ${seed}: ${lines.join(" | ")}; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
  );
  expect(
    [...seen].sort(),
    `both sides within ${ATTEMPTS} drawn places (seed ${seed}); read ${lines.join(" | ")}; passed over ${passedOver.join("; ") || "none"}`,
  ).toEqual(["nobody left out", "someone left out"]);
}, 900_000);

/**
 * A race with several seats hands the call's wording `seats`, `winners` and `several` in place of
 * the one `winner` (S50), so no line can name one of them as the winner. Until Story writes a
 * piece that reads `winners`, the board alone says who was elected.
 */
it("the night's call never names one winner of a race for several seats", () => {
  const fact = (text: string) => ({
    text,
    sourceRecordIds: ["election-result:x"],
  });
  const moment = {
    key: "p:c:call",
    worldSeed: "seed",
    recordIds: ["election-result:x"],
  };
  const one = {
    winner: fact("Ann Lee"),
    office: fact("Council member"),
    cast: fact("2,571"),
  };
  const several = {
    office: one.office,
    cast: one.cast,
    seats: fact("3"),
    winners: fact("Ann Lee, Bo Chen and Cy Diaz"),
    several: fact("yes"),
  };
  expect(electionDayLine("returns-call", one, moment)).not.toBeNull();
  const line = electionDayLine("returns-call", several, moment);
  if (line)
    for (const name of ["Ann Lee", "Bo Chen", "Cy Diaz"])
      expect(line.text).toContain(name);
});
