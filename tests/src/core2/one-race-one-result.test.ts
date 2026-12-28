/**
 * What a race leaves behind, in small towns drawn from all 56 places:
 * a race for several seats is told once, with every winner, and each keeps
 * the party they filed with whichever seat they are given; a member who wins
 * their seat again keeps the day their service began; and the ward
 * races a player is shown are the ones the clerk takes their filing for. A place without the case
 * is passed over by name. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { electionResults, ownRace } from "../../../src/bench/results";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { allGovernmentUnits } from "../../../src/core2/reference/government-units";
import { councilElectionMethod } from "../../../src/core2/gov-rules/council-election-method";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { openCampaigns } from "../../../src/core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  atLargeGroup,
  ballot,
  checkEligibility,
  openElections,
  seatIsAnotherDistrict,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  openOffices,
  seatWinner,
  servingTermsOnSeat,
} from "../../../src/core2/modules/offices";
import { openParties } from "../../../src/core2/modules/parties";
import {
  mayVoteOn,
  openVoting,
  resultOf,
  VOTING_MODULE_ID,
} from "../../../src/core2/modules/voting";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 12;
const START = "2025-06-02";

beforeAll(() => void setBookkeeping(false));
afterAll(() => void setBookkeeping(true));

const at = (place: ReturnType<typeof drawPlace>, draw: number) =>
  `${place.name} (${place.key}), run seed ${seed}, draw ${draw}, place seed ${place.seed}`;

/** The town a new life starts in, with everything running. */
function playedTown(draw: number, purpose: string) {
  const place = drawPlace(`${seed}:${draw}`, purpose);
  const { core } = buildBenchWorld(place.seed, START, {
    twoLevel: true,
    placeKey: place.key,
  });
  return townOf(core, at(place, draw));
}

/** A small town with only what its elections read. */
function town(
  draw: number,
  purpose: string,
  accept?: (key: string) => boolean,
) {
  const place = drawPlace(`${seed}:${draw}`, purpose, accept);
  const core = createLifeCore(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: START,
      minimumPeople: 60,
    }),
  ) as CoreState;
  openOffices(core, place.seed, core.date);
  openElections(core);
  openCampaigns(core);
  openParties(core);
  openVoting(core);
  return townOf(core, at(place, draw));
}

function townOf(core: CoreState, where: string) {
  const api = coreAPI(core);
  const contests = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  ).filter((c) => ["city", "township", "county"].includes(c.level));
  const adults = [...core.people.values()].filter((p) =>
    mayVoteOn(api, p.id, core.date),
  );
  return { core, api, where, contests, adults };
}

/** The first drawn town `find` has a case in; fails with every town passed over. */
function firstTown<T>(
  purpose: string,
  build: (draw: number, purpose: string) => ReturnType<typeof townOf>,
  find: (drawn: ReturnType<typeof townOf>) => T | null,
) {
  const passed: string[] = [];
  for (let draw = 1; draw <= DRAWS; draw += 1) {
    const drawn = build(draw, purpose);
    const found = find(drawn);
    if (found) return { ...drawn, found, draw };
    passed.push(drawn.where);
  }
  throw new Error(`no drawn town had the case:\n${passed.join("\n")}`);
}

it("a race for several seats is told once, and each winner keeps the party they filed with", () => {
  // The coming race is looked for in the town's elections alone, which open
  // in seconds; the town that has one is then played in full.
  const race = (drawn: ReturnType<typeof townOf>) =>
    drawn.contests
      .filter(
        (c) =>
          !c.special &&
          !c.primaryDate &&
          c.electionDate > START &&
          c.electionDate <= "2026-12-31",
      )
      .sort((a, b) => a.electionDate.localeCompare(b.electionDate))
      .map((c) => atLargeGroup(drawn.api, c))
      .find((g) => g.length > 1 && drawn.adults.length > g.length + 1);
  const { draw } = firstTown("one-race-one-result", town, (drawn) =>
    race(drawn) ? true : null,
  );
  const { core, api, where, adults, ...played } = playedTown(
    draw,
    "one-race-one-result",
  );
  const found = race({ core, api, where, adults, ...played })!;
  expect(found, where).toBeDefined();
  const day = found[0]!.electionDate;
  advanceCore(core, addDays(makeIsoDate(day), -1));
  // Everyone on the ballot filed for the last seat, one more than the race
  // has seats, so the count has to give most of them another seat.
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  for (const seat of found)
    for (const f of ballot(api, seat.id))
      filings.put({ ...f, status: "withdrawn" } as never);
  const last = found.at(-1)!;
  const parties = ["Democratic", "Republican"];
  const field = adults
    .filter((p) => core.people.get(p.id)?.alive)
    .slice(0, found.length + 1);
  field.forEach((person, i) =>
    filings.put({
      id: `filing:${last.id}:${person.id}`,
      personId: person.id,
      contestId: last.id,
      filedOn: core.date,
      filedWith: "clerk",
      platform: [],
      party: parties[i % 2],
      status: "on-ballot",
    } as never),
  );
  advanceCore(core, addDays(makeIsoDate(day), 1));
  const seated = found.map((c) => resultOf(api, c.id)!);
  const winners = seated.map((r) => r.winnerId).filter(Boolean) as string[];
  expect(new Set(winners).size, where).toBe(found.length);

  const loser = field.find((p) => !winners.includes(p.id))!.id;
  for (const viewer of [winners[0]!, loser]) {
    const told = electionResults(core, viewer).filter((r) =>
      found.some((c) => c.id === r.contestId),
    );
    expect(told.length, `${where}: the race told to ${viewer}`).toBe(1);
    expect(
      told[0]!.winners.map((w) => w.id).sort(),
      `${where}: everyone seated`,
    ).toEqual([...winners].sort());
    expect(told[0]!.mine, where).toEqual({
      won: viewer !== loser,
      undecided: false,
    });
  }

  // While the last seat is tied and nobody has it, a tied candidate has
  // neither won nor lost.
  const results = api.moduleState(VOTING_MODULE_ID).table("results");
  const tied = [loser, seated.at(-1)!.winnerId!];
  found.forEach((contest, i) => {
    const totals = { ...seated[i]!.totals };
    totals[tied[0]!] = totals[tied[1]!]!;
    results.put({
      ...seated[i]!,
      totals,
      ...(i === found.length - 1
        ? { winnerId: null, winnerCandidateId: undefined }
        : {}),
    } as never);
  });
  for (const id of tied) {
    expect(
      electionResults(core, id).find((r) => r.contestId === found[0]!.id)?.mine,
      `${where}: ${id}, tied`,
    ).toEqual({ won: false, undecided: true });
    expect(ownRace(core, id), `${where}: ${id}, tied`).toBeNull();
  }
  for (const row of seated) results.put(row as never);

  advanceCore(
    core,
    addDays(
      makeIsoDate(
        seated
          .map((r) => r.takesOffice!)
          .sort()
          .at(-1)!,
      ),
      1,
    ),
  );
  let checked = 0;
  found.forEach((contest, i) => {
    const term = servingTermsOnSeat(api, contest.seatId).find(
      (t) => t.personId === seated[i]!.winnerId,
    );
    if (!term) return; // moved, died or resigned before the day
    checked += 1;
    const filed = field.findIndex((p) => p.id === term.personId);
    expect(term.party, `${where}: ${contest.seatId}`).toBe(parties[filed % 2]);
  });
  expect(checked, `${where}: seated`).toBeGreaterThan(1);
  process.stdout.write(
    `ONE RACE ${where}: ${found[0]!.title}, ${found.length} seats on ${day}, ${checked} seated with their party\n`,
  );
}, 300_000);

it("a member who wins their seat again keeps the day their service began", () => {
  const { core, api, where, found } = firstTown(
    "service-goes-on",
    town,
    ({ api, contests }) =>
      contests
        .map((c) => ({ c, term: servingTermsOnSeat(api, c.seatId)[0] }))
        .find(({ term }) => term?.personId && term.endDate) ?? null,
  );
  const { c } = found;
  const term = found.term!;
  const began = term.serviceStart ?? term.startDate;
  const win = (personId: string, endDate: string) =>
    seatWinner(api, {
      seatId: term.seatId,
      officeId: term.officeId,
      personId,
      identity: term.identity,
      party: term.party ?? null,
      endDate,
      reached: "elected",
      resultId: c.id,
      title: c.title,
      winnerId: personId,
      news: false,
    });
  core.date = makeIsoDate(term.endDate!);
  win(term.personId!, "2035-01-01");
  const again = servingTermsOnSeat(api, term.seatId)[0]!;
  expect(again.startDate, where).toBe(term.endDate);
  expect(again.serviceStart, where).toBe(began);
  // Someone new starts their own service.
  const other = [...core.people.keys()].find((id) => id !== term.personId)!;
  core.date = makeIsoDate("2035-01-01");
  win(other, "2039-01-01");
  const next = servingTermsOnSeat(api, term.seatId)[0]!;
  expect(next.serviceStart ?? next.startDate, where).toBe("2035-01-01");
  process.stdout.write(`SERVICE ${where}: ${c.title}, since ${began}\n`);
}, 300_000);

it("the races shown to a player are the ones the clerk takes their filing for", () => {
  // Only a council whose own charter sets ward seats is elected by ward.
  const byWard = new Set(
    allGovernmentUnits()
      .filter((unit) => {
        const method = councilElectionMethod(unit);
        return method?.basis === "charter" && method.wardSeats > 1;
      })
      .map((unit) => unit.placeGeoid),
  );
  const { core, api, where, found, adults } = firstTown(
    "one-ward-map",
    (draw, purpose) => town(draw, purpose, (key) => byWard.has(key)),
    ({ contests, adults }) => {
      const wards = contests.filter(
        (c) => c.family === "municipalOffice" && c.district,
      );
      return new Set(wards.map((c) => c.district)).size > 1 && adults.length > 8
        ? wards
        : null;
    },
  );
  let own = 0;
  for (const person of adults) {
    core.playerId = person.id;
    for (const contest of found) {
      const asked = checkEligibility(api, person.id, contest.id, null).find(
        (check) => check.rule === "district-residency",
      );
      if (!asked) continue; // lives outside the town, or holds the seat
      if (asked.met) own += 1;
      expect(
        seatIsAnotherDistrict(api, contest.id),
        `${where}: ${person.id}, ${contest.title} ward ${contest.district}`,
      ).toBe(!asked.met);
    }
  }
  expect(
    own,
    `${where}: someone lives in a ward up for election`,
  ).toBeGreaterThan(0);
  process.stdout.write(
    `WARDS ${where}: ${adults.length} adults, ${found.length} ward races\n`,
  );
}, 300_000);
