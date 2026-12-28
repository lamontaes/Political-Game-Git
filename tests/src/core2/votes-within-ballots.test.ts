/**
 * Every count comes out in whole people, and its votes never pass the ballots
 * they were cast on. Before, each candidate's votes were rounded apart from
 * the ballots, area by area, so a count printed a few more votes than people
 * voted. The shared rounding (`wholeVotes`) is checked over 300 fields, then
 * a drawn town's own races are counted in play and read back. Set
 * GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  countPlaces,
  requireVotesWithinBallots,
  wholeVotes,
  type CountedFieldEntry,
  type RacePlace,
} from "../../../src/core2/electorate";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ELECTIONS_MODULE_ID,
  atLargeGroup,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  VOTING_MODULE_ID,
  placesOf,
  type ResultRow,
} from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const sum = (votes: Readonly<Record<string, number>>) =>
  Object.values(votes).reduce((a, b) => a + b, 0);

/** A field of `n` with standings a step apart, over 24 areas of different sizes. */
function race(n: number, turn: number, seats = 1) {
  const field: CountedFieldEntry[] = Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    standing: 0.07 * i + turn * 0.003,
    side: 0,
    isIncumbent: false,
    localStanding: 0,
    recognition: 0,
    platform: [],
  }));
  const places: RacePlace[] = Array.from({ length: 24 }, (_, p) => ({
    id: `p${p}`,
    name: `p${p}`,
    eligible: 900 + p * 137 + turn * 31,
    rightShare: 0.3 + p * 0.015,
    votes2024: 0,
    source: "test",
  }));
  const sample = Array.from({ length: 9 }, (_, v) => ({
    id: `v${v}`,
    rank: (v + 0.5) / 9,
    readiness: 0.1 * (v % 3) - 0.1,
    incumbentLean: 0,
    weight: 1,
  }));
  return countPlaces(sample, places, field, undefined, seats);
}

describe("votes and ballots", () => {
  it("300 races of three to seven names give exactly as many votes as ballots, in every area", () => {
    for (let n = 3; n <= 7; n += 1)
      for (let turn = 0; turn < 60; turn += 1) {
        const counted = race(n, turn);
        expect(sum(counted.votes), `${n} names, turn ${turn}`).toBe(
          counted.cast,
        );
        counted.places.forEach((place, at) => {
          expect(sum(place.votes)).toBe(place.cast);
          // Nobody's count moves by a whole vote from what was cast for them.
          for (const id of Object.keys(place.votes))
            expect(
              Math.abs(place.votes[id]! - counted.exact[at]![id]!),
            ).toBeLessThan(1.5);
        });
      }
  });

  it("a race for several seats keeps up to that many votes a ballot, and no candidate passes the ballots", () => {
    for (const seats of [2, 3])
      for (let n = seats + 1; n <= 7; n += 1)
        for (let turn = 0; turn < 20; turn += 1) {
          const { votes, cast, places } = race(n, turn, seats);
          expect(sum(votes)).toBe(cast * seats);
          for (const place of places)
            for (const id of Object.keys(place.votes))
              expect(place.votes[id]).toBeLessThanOrEqual(place.cast);
        }
  });

  it("choices left blank stay blank", () => {
    // 100.4 people, three seats, 150.6 of their 301.2 choices marked.
    const counted = wholeVotes({ a: 90.3, b: 60.3 }, 100.4, 3, "test");
    expect(counted.ballots).toBe(100);
    expect(sum(counted.votes)).toBe(150);
    // Two who drew even stay even; the odd vote is a blank, not a gift to the
    // one listed first.
    expect(wholeVotes({ a: 210.5, b: 210.5 }, 421, 1, "test")).toEqual({
      votes: { a: 210, b: 210 },
      ballots: 421,
    });
  });

  it("stops, and says so, when votes pass what the ballots allow", () => {
    expect(() => wholeVotes({ a: 60, b: 41 }, 100, 1, "Ward 2")).toThrow(
      "Ward 2: 101 votes on 100 ballots for 1 seat",
    );
    expect(() =>
      requireVotesWithinBallots({ a: 101, b: 5 }, 100, 3, "Ward 2"),
    ).toThrow("Ward 2: a has 101 votes on 100 ballots");
    expect(() =>
      requireVotesWithinBallots({ a: 100, b: 100, c: 101 }, 100, 3, "Ward 2"),
    ).toThrow();
  });

  it("a drawn town's own races come out within their ballots, area by area", () => {
    setBookkeeping(false);
    try {
      const passed: string[] = [];
      for (let draw = 1; draw <= 12; draw += 1) {
        const place = drawPlace(`${seed}:${draw}`, "votes-within-ballots");
        const where = `${place.name} (${place.key}), run seed ${seed}, draw ${draw}, place seed ${place.seed}`;
        const { core } = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const api = coreAPI(core);
        const contests = () =>
          api
            .moduleState(ELECTIONS_MODULE_ID)
            .table("contests")
            .rows() as unknown as ContestRow[];
        const next = contests()
          .map((c) => c.electionDate)
          .filter((date) => date > core.date)
          .sort()[0];
        if (!next || next > addDays(makeIsoDate(core.date), 330)) {
          passed.push(`${where}: no race within the year`);
          continue;
        }
        advanceCore(core, addDays(makeIsoDate(next), 1));
        const results = (
          api
            .moduleState(VOTING_MODULE_ID)
            .table("results")
            .rows() as unknown as ResultRow[]
        ).filter((r) => r.date === next && sum(r.totals) > 0);
        const contested = results.filter(
          (r) => Object.values(r.totals).filter((n) => n > 0).length > 1,
        );
        if (!contested.length) {
          passed.push(`${where}: nobody contested a race on ${next}`);
          continue;
        }
        for (const result of results) {
          const contest = contests().find((c) => c.id === result.contestId);
          const seats = contest ? atLargeGroup(api, contest).length : 1;
          const said = `${where}: ${result.contestId}`;
          expect(sum(result.totals), said).toBeLessThanOrEqual(
            result.electorate * seats,
          );
          expect(sum(result.countedVotes), said).toBeLessThanOrEqual(
            result.countedTurnout * seats,
          );
          for (const n of Object.values(result.totals)) {
            expect(Number.isInteger(n), said).toBe(true);
            expect(n, said).toBeLessThanOrEqual(result.electorate);
          }
          for (const area of placesOf(api, result.contestId))
            expect(
              sum(area.votes),
              `${said}, ${area.name}`,
            ).toBeLessThanOrEqual(area.cast * seats);
        }
        process.stdout.write(
          `VOTES WITHIN BALLOTS ${where}: ${results.length} counts on ${next}, ${contested.length} contested: ${contested
            .slice(0, 3)
            .map((r) => `${sum(r.totals)} votes on ${r.electorate} ballots`)
            .join("; ")}\n`,
        );
        return;
      }
      throw new Error(
        `no drawn town held a contested race:\n${passed.join("\n")}`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 600_000);
});
