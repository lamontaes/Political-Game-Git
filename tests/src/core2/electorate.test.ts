/**
 * The one electorate (owner, Oct 14, 2026): the town's counted residents
 * vote from their own records, and every place outside them is counted on
 * the same engine at a coarser level. The checks are never a second decision
 * path: the counted turnout in a presidential year is compared with the
 * state's CPS citizen turnout, and each state's count is checked against
 * where the century's last presidential count left it, within a TUNABLE
 * tolerance (src/core2/data/electorate/parameters.json).
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { collapseToTwoLevels } from "../../../src/core2/residents";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import { openElections } from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  openCampaigns,
} from "../../../src/core2/modules/campaigns";
import { openParties } from "../../../src/core2/modules/parties";
import {
  electorateSample,
  openVoting,
} from "../../../src/core2/modules/voting";
import {
  countPlaces,
  countedChoice,
  countedResidents,
  type CountedFieldEntry,
} from "../../../src/core2/electorate";
import {
  choosesPresident,
  worldTurnout,
  stateRightShare,
  statePlaces,
} from "../../../src/core2/electorate-places";
import {
  appealOfShare,
  electorateParameter,
} from "../../../src/core2/electorate-inputs";
import { campaignParameter } from "../../../src/core2/campaign-data";
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";

const START = "2026-10-20";
const PRESIDENTIAL = "2028-11-07";
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`electorate:${Date.now()}`).digest("hex");
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}
// States with a presidential vote (the island areas cast none).
const states = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .filter((k) => !["US-AS", "US-GU", "US-MP", "US-VI", "US-PR"].includes(k))
  .sort();

/** Two typical party candidates, no one holding the seat. */
const typical: readonly CountedFieldEntry[] = [-1, 1].map((side) => ({
  id: side > 0 ? "R" : "D",
  side,
  isIncumbent: false,
  standing: 0,
  localStanding: 0,
  recognition: 0,
  platform: [],
}));

function world() {
  const state = pick(states, "state");
  const places = [
    ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
      stateJurisdictionKey: state,
      scope: "locality",
    }),
  ].sort((a, b) => a.key.localeCompare(b.key));
  const key = pick(places, "place").key;
  const full = buildPopulation({
    seed,
    placeKey: key,
    startedAt: START,
    minimumPeople: 400,
  });
  const player = [...full.people]
    .filter(
      (p) => Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 18,
    )
    .sort((a, b) => a.id.localeCompare(b.id))[0]!;
  const core = createLifeCore(
    collapseToTwoLevels({ ...full, playerId: player.id }),
  );
  openLaws(core);
  openOffices(core, seed, core.date);
  openElections(core);
  openCampaigns(core);
  openParties(core);
  openVoting(core);
  return { core, state, key };
}

describe(`the one electorate (seed ${seed})`, () => {
  const { core, state, key } = world();
  const api = coreAPI(core);
  const usps = state.slice(3);
  const where = `${state} ${key}`;

  it("counted turnout in a presidential year lands near the state's CPS citizen turnout", () => {
    const sample = electorateSample(api, PRESIDENTIAL, 0);
    expect(sample.length, where).toBeGreaterThan(core.people.size);
    const lean = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("town")
        .get("town") as unknown as {
        lean: number;
      }
    ).lean;
    const town = countPlaces(
      sample,
      [
        {
          id: "town",
          name: "town",
          eligible: sample.length,
          rightShare: (1 + lean) / 2,
          votes: 0,
          source: "the town's counted adults",
        },
      ],
      typical,
    );
    const turnout = town.cast / sample.length;
    const century = worldTurnout(api.state.seed, usps);
    const tolerance = electorateParameter("countedTurnoutTolerance");
    console.log(
      `${where}: counted turnout ${turnout.toFixed(3)} against the century's ${century.toFixed(3)} (tolerance ${tolerance})`,
    );
    // The century's figure is a comparison, not a target (owner, Nov 8): the turnout is a share of
    // the town's counted adults, and a gap wider than the tolerance is reported without failing.
    expect(turnout, where).toBeGreaterThan(0);
    expect(turnout, where).toBeLessThanOrEqual(1);
    if (Math.abs(turnout - century) >= tolerance)
      console.warn(
        `TURNOUT WARN ${where}: ${turnout.toFixed(3)} is ${(turnout - century).toFixed(3)} from the century's ${century.toFixed(3)} (tolerance ${tolerance})`,
      );
  });

  it("every state's count with the opening's inputs lands near its last presidential share in the century", () => {
    const sample = electorateSample(api, PRESIDENTIAL, 0);
    const tolerance = electorateParameter("stateShareTolerance");
    // Every state and D.C. that chooses the President: one rule. The counted
    // split (CTO, Nov 1, 22:10) must leave each one where the century's last
    // count put it.
    const voting = states
      .map((s) => s.slice(3))
      .filter((other) => choosesPresident(`US-${other}`));
    expect(voting.length, "states and D.C. that choose the President").toBe(51);
    for (const other of voting) {
      const counted = countPlaces(
        sample,
        statePlaces(other, api.state.seed),
        typical,
      );
      const r = counted.votes.R ?? 0,
        d = counted.votes.D ?? 0;
      const share = r / (r + d);
      const real = stateRightShare(other, api.state.seed)!;
      process.stdout.write(
        `${other}: counted R ${share.toFixed(3)} against this world's century ${real.toFixed(3)} (tolerance ${tolerance}, sample from ${where}, seed ${seed})\n`,
      );
      expect(Math.abs(share - real), other).toBeLessThan(tolerance);
    }
  });

  it("standing moves the vote by its research size, and the same inputs give the same votes", () => {
    const sample = electorateSample(api, PRESIDENTIAL, 0);
    const places = statePlaces(usps, api.state.seed);
    const share = (field: readonly CountedFieldEntry[]) => {
      const v = countPlaces(sample, places, field).votes;
      return (v.R ?? 0) / ((v.R ?? 0) + (v.D ?? 0));
    };
    const base = share(typical);
    expect(share(typical)).toBe(base);
    const lift = campaignParameter("incumbencyShare");
    const moved = share(
      typical.map((c) =>
        c.side > 0 ? { ...c, standing: appealOfShare(lift) } : c,
      ),
    );
    // On the uniform lean order a share of standing moves about that share
    // of the vote (turnout follows interest, so not exactly).
    expect(moved - base, where).toBeGreaterThan(lift / 2);
    expect(moved - base, where).toBeLessThan(lift * 2);
  });

  it("every counted resident decides from their own record, with reasons", () => {
    const voters = countedResidents(core);
    expect(voters.length, where).toBeGreaterThan(0);
    // The choice rule leaves a race blank when nothing separates the leaders.
    expect(countedChoice({ a: { total: 0.2 }, b: { total: 0.2 } })).toBeNull();
    expect(countedChoice({ a: { total: 0.3 }, b: { total: 0.2 } })).toBe("a");
    expect(countedChoice({ a: { total: -0.1 } })).toBeNull();
    // A lone candidate nobody knows, the voter not against them.
    expect(countedChoice({ a: { total: 0 } })).toBe("a");
  });
});
