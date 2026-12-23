/**
 * How many of the people who stay home are registered, by age group. Everyone
 * who votes is registered, so a group's turnout says how many of its people at
 * home can be. In a small town a group can vote more than the same group did in
 * the survey the registered share comes from, sometimes more than that share.
 * Then its people at home are as registered as the survey's were. The election
 * is counted either way.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace, type DrawnPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { countedResidents } from "../../../src/core2/elections-reads";
import {
  cpsAgeBand,
  cpsRegistered,
  cpsTurnout,
} from "../../../src/core2/electorate-places";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { lawChain } from "../../../src/core2/modules/laws";
import { resultOf, turnoutsOn } from "../../../src/core2/modules/voting";
import { ageOn, isDemoted } from "../../../src/core2/counted-groups";
import { coreAPI } from "../../../src/core2/state";
import { propensityOf } from "../../../src/core2/turnout";
import { ageOnElection, turnoutWeb } from "../../../src/core2/turnout-web";

const SEED = process.env.GOLDEN_PATH_SEED || randomBytes(8).toString("hex");
const DAY = "2026-11-03";
const DRAWS = 12;

interface Group {
  readonly band: string;
  readonly people: number;
  /** The share of the group who vote, everyone counted. */
  readonly votes: number;
  readonly surveyVoted: number;
  readonly surveyRegistered: number;
  /** The registered share of those at home, as the count kept it. */
  readonly atHome: number;
}

/**
 * One town played through election day and its races checked for a count. Then,
 * on that same day, people like each of its adults are asked one question
 * together. They have ids of their own, so none has been to the polls already
 * and the voters asked are exactly these. Then the likeliest tenth of each
 * age group is asked by itself, as an election only the keen are asked in: a
 * group that votes more. Both are given back by age group.
 */
function played(
  { key, seed, state }: DrawnPlace,
  where: string,
): { readonly all: readonly Group[]; readonly keen: readonly Group[] } {
  const { core } = buildBenchWorld(seed, makeIsoDate("2026-10-20"), {
    twoLevel: true,
    placeKey: key,
  });
  const before = setBookkeeping(false);
  try {
    advanceCore(core, makeIsoDate(DAY));
  } finally {
    setBookkeeping(before);
  }
  const api = coreAPI(core);
  const contests = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as ContestRow[];
  const today = contests.filter((c) => c.electionDate === DAY);
  expect(
    today.filter((c) => resultOf(api, c.id)).length,
    `${where}: races counted on ${DAY}`,
  ).toBeGreaterThan(0);

  const { townPlaceId } = lawChain(api);
  const adult = (p: { birthDate: string; placeId?: string }) =>
    p.placeId === townPlaceId && ageOn(p.birthDate, core.date) >= 18;
  const voters = [
    ...[...core.people.values()]
      .filter((p) => p.alive && !isDemoted(p) && adult(p))
      .map((p) => ({ ...p, weight: 1 })),
    ...countedResidents(core).filter(adult),
  ].map(({ id, traits, birthDate, placeId, weight }) => ({
    id: `like:${id}`,
    traits,
    birthDate,
    placeId,
    weight,
  }));
  expect(voters.length, `${where}: adults`).toBeGreaterThan(5);
  const usps = state.slice(-2);
  const all = asked(api, voters, usps, where);
  const likeliest = new Map<string, (typeof voters)[number][]>();
  for (const { voter } of [...all.each].sort((a, b) => b.chance - a.chance)) {
    const band = cpsAgeBand(ageOn(voter.birthDate, core.date))!;
    likeliest.set(band, [...(likeliest.get(band) ?? []), voter]);
  }
  const keen = [...likeliest.values()].flatMap((band) =>
    band
      .slice(0, Math.ceil(band.length / 10))
      .map((voter) => ({ ...voter, id: `keen:${voter.id}` })),
  );
  return { all: all.groups, keen: asked(api, keen, usps, where).groups };
}

type Voter = Parameters<typeof turnoutsOn>[1][number]["voter"] & {
  readonly weight: number;
  readonly placeId: string;
};

/** Asks these voters one question together: each one's chance before being on the rolls does anything to it, and each age group's share. */
function asked<V extends Voter>(
  api: ReturnType<typeof coreAPI>,
  voters: readonly V[],
  usps: string,
  where: string,
): {
  readonly groups: readonly Group[];
  readonly each: readonly { readonly voter: V; readonly chance: number }[];
} {
  const date = api.state.date;
  const went = turnoutsOn(
    api,
    voters.map((voter) => ({
      voter,
      appeal: { yes: { total: 1 }, no: { total: -1 } },
    })),
  );
  const sums = new Map<
    string,
    { people: number; votes: number; atHome: Set<number> }
  >();
  const each = voters.map((voter, i) => {
    const t = went[i]!;
    const band = cpsAgeBand(ageOn(voter.birthDate, date))!;
    const sum = sums.get(band) ?? { people: 0, votes: 0, atHome: new Set() };
    const web = turnoutWeb(
      api,
      voter.placeId,
      ageOnElection(voter.birthDate, date),
      undefined,
      false,
    );
    const chance = Math.min(1, propensityOf(t) * (web?.factor ?? 1));
    sum.people += voter.weight;
    sum.votes += voter.weight * chance;
    sum.atHome.add(t.nonVotersRegistered);
    sums.set(band, sum);
    if (chance < 1)
      expect(t.propensity, `${where}: ${voter.id} is certain`).toBeLessThan(1);
    return { voter, chance };
  });
  const groups = [...sums].map(([band, sum]) => {
    expect(sum.atHome.size, `${where}: one share for ${band}`).toBe(1);
    return {
      band,
      people: sum.people,
      votes: sum.votes / sum.people,
      surveyVoted: cpsTurnout(usps, band)!.turnout,
      surveyRegistered: cpsRegistered(usps, band)!,
      atHome: [...sum.atHome][0]!,
    };
  });
  return { groups, each };
}

/** Checks each group's share, and gives back the groups that vote more than the survey's did. */
function check(groups: readonly Group[], where: string): readonly Group[] {
  for (const g of groups) {
    const survey = (g.surveyRegistered - g.surveyVoted) / (1 - g.surveyVoted);
    const said = `${where}: ${g.band}, ${g.people} people, ${g.votes} vote, the survey's ${g.surveyVoted}`;
    expect(g.atHome, said).toBeGreaterThan(0);
    if (g.votes >= g.surveyVoted) expect(g.atHome, said).toBeCloseTo(survey, 9);
    else {
      // Everyone registered is a voter or at home: the two add up to the survey's share.
      expect(g.votes + g.atHome * (1 - g.votes), said).toBeCloseTo(
        g.surveyRegistered,
        9,
      );
      expect(g.atHome, said).toBeGreaterThan(survey);
    }
  }
  const over = groups.filter((g) => g.votes > g.surveyVoted);
  process.stdout.write(
    `stay-home-registered ${where}: ${groups.map((g) => `${g.band} votes ${g.votes.toFixed(3)} (survey ${g.surveyVoted}, registered ${g.surveyRegistered}), at home ${g.atHome.toFixed(3)}`).join("; ")}\n`,
  );
  return over;
}

describe("the registered share of the people who stay home", () => {
  it("counts the election in Mountain Lakes, New Hampshire, where older voters out-vote the survey's registered share", () => {
    const place = drawPlace("edge-8", "turnout-edge");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    expect(place.key, where).toBe("3349600");
    const { all, keen } = played(place, where);
    const over = check([...all, ...keen], where);
    expect(over.length, where).toBeGreaterThan(0);
  }, 300_000);

  it("holds in a small town drawn at random where a group votes more than the survey's did", () => {
    const passed: string[] = [];
    for (let n = 0; n < DRAWS; n++) {
      const place = drawPlace(`${SEED}-${n}`, "stay-home-registered", (key) => {
        const people = placePopulation(key, "") ?? 0;
        return people >= 20 && people <= 600;
      });
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { all, keen } = played(place, where);
      if (check([...all, ...keen], where).length) return;
      passed.push(where);
    }
    throw new Error(
      `Seed ${SEED}: no group voted more than the survey's in ${passed.join("; ")}`,
    );
  }, 900_000);
});
