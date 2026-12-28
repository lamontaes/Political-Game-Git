/**
 * How the town itself voted in a race wider than the town, in places drawn
 * from all 56: every one of the town's voters is in the town's part, none of
 * them sits with everywhere else, and the two parts come to the race's count,
 * candidate by candidate, in the general election and in the primary. A place
 * with no such race is passed over by name. Set GOLDEN_PATH_SEED to reproduce.
 */
import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { placeReferencePopulation } from "../../../src/core2/gov-rules/place-population";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  VOTING_MODULE_ID,
  resultOf,
  townPrimaryReturnOf,
  townReturnOf,
  type TownReturn,
} from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 12;

beforeAll(() => void setBookkeeping(false));
afterAll(() => void setBookkeeping(true));

function town(
  draw: number,
  purpose: string,
  startedAt: string,
  /** The fewest people the town may have. */
  atLeast = 0,
) {
  const world = drawPlace(`${seed}:${draw}`, purpose).seed;
  const place = drawPlace(
    `${seed}:${draw}`,
    purpose,
    (key) => (placeReferencePopulation(key, world)?.value ?? 0) >= atLeast,
  );
  const where = `${place.name} (${place.key}), run seed ${seed}, draw ${draw}, place seed ${place.seed}`;
  const { core } = buildBenchWorld(place.seed, startedAt, {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const wide = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  ).filter((c) => ["state", "federal"].includes(c.level));
  return { core, api, where, place, wide };
}

const sum = (votes: Readonly<Record<string, number>>) =>
  Object.values(votes).reduce((n, v) => n + v, 0);

function addsUp(
  where: string,
  split: TownReturn,
  totals: Readonly<Record<string, number>>,
) {
  for (const [id, votes] of Object.entries(totals)) {
    expect(split.town.votes[id], `${where}: ${id}`).toBeGreaterThanOrEqual(0);
    expect(split.elsewhere.votes[id], `${where}: ${id}`).toBeGreaterThanOrEqual(
      0,
    );
    expect(
      split.town.votes[id]! + split.elsewhere.votes[id]!,
      `${where}: ${id}`,
    ).toBe(votes);
  }
  expect(sum(split.town.votes), where).toBeLessThanOrEqual(split.town.ballots);
  expect(sum(split.elsewhere.votes), where).toBeLessThanOrEqual(
    split.elsewhere.ballots,
  );
}

it("a race wider than the town keeps the town's own vote, and it adds up", () => {
  const passed: string[] = [];
  for (let draw = 1; draw <= DRAWS; draw += 1) {
    const { core, api, where, place, wide } = town(
      draw,
      "town-vote",
      "2026-10-19",
      20_000,
    );
    advanceCore(core, makeIsoDate("2026-11-04"));
    const rows = api.moduleState(VOTING_MODULE_ID).table("places");
    let checked = 0;
    // A town whose own records stand for a few people fewer than live there.
    let withRest = 0;
    for (const contest of wide) {
      const result = resultOf(api, contest.id);
      if (!result || !sum(result.placeVotes)) continue;
      const split = townReturnOf(api, contest.id)!;
      expect(split, `${where}: ${contest.id}`).not.toBeNull();
      addsUp(`${where}: ${contest.id}`, split, result.totals);
      // Everywhere else is the places counted that are not the town, read
      // from their own rows, so none of the town's people hide among them.
      const away = (
        rows.query("byContest", [contest.id]) as unknown as {
          placeId: string;
          cast: number;
          votes: Record<string, number>;
        }[]
      ).filter((row) => !row.placeId.startsWith("town:"));
      expect(split.elsewhere.ballots, `${where}: ${contest.id}`).toBe(
        away.reduce((n, row) => n + row.cast, 0),
      );
      for (const id of Object.keys(result.totals))
        expect(split.elsewhere.votes[id], `${where}: ${contest.id}`).toBe(
          away.reduce((n, row) => n + (row.votes[id] ?? 0), 0),
        );
      // The same town, at the same moment, votes in its own races with as
      // many eligible people as it does here.
      expect(
        result.namedEligible +
          result.countedEligible +
          (result.townRest?.eligible ?? 0),
        `${where}: ${contest.id}, the town's eligible voters`,
      ).toBeGreaterThan(eligibleFloor(core, place.key));
      checked += 1;
      if (result.townRest?.cast) withRest += 1;
    }
    if (!withRest) {
      passed.push(where);
      continue;
    }
    process.stdout.write(
      `TOWN VOTE ${where}: ${checked} races, ${withRest} with voters past its named and counted residents\n`,
    );
    return;
  }
  throw new Error(`no drawn town had such a race:\n${passed.join("\n")}`);
}, 300_000);

/** Half the adults a town this size has at the share its own people are adults. */
function eligibleFloor(core: CoreState, placeKey: string) {
  const here = [...core.people.values()].filter((p) => p.alive);
  const adults = here.filter((p) => p.birthDate <= "2008-11-03").length;
  const population = Number(core.placeMetadata.referencePopulation);
  expect(population, placeKey).toBeGreaterThan(0);
  return (Math.max(population, here.length) * adults) / here.length / 2;
}

it("a primary keeps the town's own vote too", () => {
  const passed: string[] = [];
  for (let draw = 1; draw <= DRAWS; draw += 1) {
    const { core, api, where, wide } = town(
      draw,
      "town-vote-primary",
      "2026-04-01",
    );
    const race = wide
      .filter((c) => c.primaryDate && c.primaryDate > "2026-04-02")
      .sort((a, b) => a.primaryDate!.localeCompare(b.primaryDate!))[0];
    if (race) advanceCore(core, addDays(makeIsoDate(race.primaryDate!), 1));
    const split = race && townPrimaryReturnOf(api, race.id);
    if (!split || !sum(split.elsewhere.votes)) {
      passed.push(where);
      continue;
    }
    addsUp(
      `${where}: ${race.id}`,
      split,
      Object.fromEntries(
        Object.keys(split.town.votes).map((id) => [
          id,
          split.town.votes[id]! + split.elsewhere.votes[id]!,
        ]),
      ),
    );
    expect(split.town.ballots, where).toBeGreaterThan(0);
    expect(sum(split.town.votes), where).toBeGreaterThan(0);
    process.stdout.write(
      `TOWN PRIMARY ${where}: ${race.title}, ${split.town.ballots} of ${split.town.ballots + split.elsewhere.ballots} ballots\n`,
    );
    return;
  }
  throw new Error(`no drawn town had such a primary:\n${passed.join("\n")}`);
}, 300_000);
