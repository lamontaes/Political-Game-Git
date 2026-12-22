/**
 * A "yes" at the door is near-binding (owner, Oct 29), in a random place.
 *
 * A campaign's knock that asks for the vote leaves a pledge row with each
 * resident who would vote for the candidate now, full people and counted
 * residents alike, and one word a race: a yes to a new candidate replaces a
 * yes to a rival. The ballot reads it as the voter's own word, so a pledged
 * voter with nothing heavy against it votes for the candidate; a rival the
 * voter is closer to weakens it by how much closer, with no roll.
 */
import { createHash } from "node:crypto";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  countedAppeal,
  countedChoice,
  countedResidents,
  type CountedFieldEntry,
} from "../../../src/core2/electorate";
import { electorateParameter } from "../../../src/core2/electorate-inputs";
import { drawPlace } from "../../../scripts/core2-year/place";
import { describe, expect, it } from "vitest";
import { buildPopulation } from "../../../src/core2/population";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { applyCoreEvent, coreAPI } from "../../../src/core2/state";
import { setKeepEveryonesWhy } from "../../../src/core2/why-kept";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  ballot,
  fileCandidacy,
  openContests,
  openElections,
  petitionCirculating,
  petitionOf,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  knockDoors,
  openCampaigns,
  pledgeOf,
  pledgesOf,
  raceContestIds,
  type PledgeRow,
} from "../../../src/core2/modules/campaigns";
import { ACCEPTING_MOVES } from "../../../src/core2/modules/press";
import { SPEECH_HEARD } from "../../../src/core2/modules/speech";
import { openLaws } from "../../../src/core2/modules/laws";
import { openParties, partiesHere } from "../../../src/core2/modules/parties";
import { novemberGeneralElectionDay } from "../../../src/core2/gov-rules/town-election-calendar";
import type { CoreAPI } from "../../../src/core2/types";
import {
  VOTING_MODULE_ID,
  countedBallotsOf,
  doorAppealOf,
  doorChoicesOf,
  holdElection,
  openVoting,
  pledgeDoubt,
  resultOf,
  type BallotRow,
} from "../../../src/core2/modules/voting";
import {
  campaignParameter,
  PLATFORM_QUESTIONS,
} from "../../../src/core2/campaign-data";
import campaignParameters from "../../../src/core2/data/campaigns/parameters.json" with { type: "json" };
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceToFilingOpen } from "../../support/gov-test-clock";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const START = "2026-01-05";
/**
 * The file's seed: fixed, so every run draws the same places and the same
 * people, and printed with every place it names; GOLDEN_PATH_SEED replays
 * another draw.
 */
const seed = process.env.GOLDEN_PATH_SEED ?? "door-pledge-2026-11-13";
const states = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .sort();
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}
function randomPlace(salt: string) {
  const state = pick(states, `state${salt}`);
  const places = [
    ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
      stateJurisdictionKey: state,
      scope: "locality",
    }),
  ].sort((a, b) => a.key.localeCompare(b.key));
  return pick(places, `place${salt}`);
}

/**
 * Two residents filed for the soonest local or state race that takes both, or
 * undefined. The world opens on the start date and a place whose filing
 * windows open later (the nomination calendar's own dates) has nothing to
 * file for that day, so the clock moves to the first day one opens, as a
 * player there would wait for it.
 */
function filedRace(
  place: string,
  takes: (api: CoreAPI, contest: ContestRow) => boolean = () => true,
) {
  const core = createLifeCore(
    buildPopulation({
      seed,
      placeKey: place,
      startedAt: START,
      minimumPeople: 60,
    }),
  );
  openLaws(core);
  openOffices(core, seed, core.date);
  openElections(core);
  openCampaigns(core);
  openParties(core);
  advanceToFilingOpen(core);
  const api = coreAPI(core);
  const adults = townResidentsByCash(core, coreAPI(core)).filter(
    (p) => Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
  );
  const platform = [`${pick(PLATFORM_QUESTIONS, "q1")}=1`];
  const against = [`${pick(PLATFORM_QUESTIONS, "q1")}=-1`];
  for (const open of openContests(api).filter(
    (c) => c.level !== "federal" && takes(api, c),
  )) {
    const filed: FilingRow[] = [];
    for (const [n, person] of adults.slice(0, 2).entries()) {
      const result = fileCandidacy(api, {
        personId: person.id,
        contestId: open.id,
        platform: n ? against : platform,
      });
      if (result.status === "refused") break;
      if (["petitioning", "on-ballot"].includes(result.filing.status ?? ""))
        filed.push(result.filing);
    }
    if (filed.length === 2) return { core, api, contest: open, filed };
  }
  return undefined;
}

/** Places a pledge-turnout case draws, at most, before it gives up. */
const TURNOUT_DRAWS = 12;

/**
 * One race of the kind asked for, in the first drawn place that has one whose
 * candidate reaches the November ballot whatever the primary does: a contest
 * with no primary, or a state whose primary is a party's (two residents filing
 * with no party go straight to November). A top-two or top-four primary
 * could put the test's candidate out before the knocks count (Alaska's
 * governor race, seed e22c12e6, Nov 13), so such a race is never taken. The
 * candidate knocks fourteen evenings once the petitions are in; the rival
 * knocks one. Every place passed over is named with its reason.
 */
function pledgeTurnoutRace(
  kind: string,
  takes: (contest: ContestRow) => boolean,
  only?: string,
) {
  const previousWhy = setKeepEveryonesWhy(true);
  const passedOver: string[] = [];
  try {
    const draws = only
      ? [only]
      : Array.from(
          { length: TURNOUT_DRAWS },
          (_, n) => randomPlace(`:turnout:${kind}:${n}`).key,
        );
    for (const place of draws) {
      const world = filedRace(
        place,
        (api, contest) =>
          takes(contest) &&
          (!contest.primaryDate ||
            !/top-(two|four)/.test(
              partiesHere(api)[0]?.nominationMethod ?? "",
            )),
      );
      if (!world) {
        passedOver.push(`${place}: no ${kind} two residents could file for`);
        continue;
      }
      const { core, api, contest, filed } = world;
      openVoting(core);
      const [mine, theirs] = filed as [FilingRow, FilingRow];
      const dues = filed
        .filter((f) => petitionCirculating(api, f.id))
        .map((f) => petitionOf(api, f.id)!.due)
        .sort();
      if (dues.length) advanceCore(core, addDays(makeIsoDate(dues.at(-1)!), 1));
      if (core.date >= contest.electionDate) {
        passedOver.push(`${place}: the petitions close after the election`);
        continue;
      }
      for (let evening = 0; evening < 14; evening++)
        knockDoors(api, {
          filingId: mine.id,
          canvasserId: mine.personId,
          hours: 4,
        });
      knockDoors(api, {
        filingId: theirs.id,
        canvasserId: theirs.personId,
        hours: 6,
        fillCounted: false,
      });
      advanceCore(core, contest.electionDate);
      const where = `${place}, ${contest.id} (seed ${seed}); passed over: ${passedOver.join("; ") || "none"}`;
      // Chosen so: the candidate is still on the ballot to hold anyone to a yes.
      expect(
        ballot(api, contest.id).some((f) => f.personId === mine.personId),
        `${where}: the candidate left the ballot before election day`,
      ).toBe(true);
      const holds = new Set(
        (
          api
            .moduleState(CAMPAIGNS_MODULE_ID)
            .table("pledges")
            .query("byCandidate", [mine.personId]) as unknown as PledgeRow[]
        )
          .filter((p) => p.contestId === contest.id)
          .map((p) => p.voterId),
      );
      const ballots = (
        api
          .moduleState(VOTING_MODULE_ID)
          .table("ballots")
          .query("byContest", [contest.id]) as unknown as BallotRow[]
      ).filter((b) => !filed.some((f) => f.personId === b.voterId));
      const propensity = (b: BallotRow) =>
        (b.turnoutReasons as unknown as { propensity?: number }).propensity ??
        0;
      const held = ballots.filter((b) => holds.has(b.voterId));
      const other = ballots.filter(
        (b) =>
          !holds.has(b.voterId) &&
          !pledgesOf(api, b.voterId).some((p) => p.contestId === contest.id),
      );
      if (held.length < 10 || other.length < 10) {
        passedOver.push(
          `${place}: ${held.length} holding a yes, ${other.length} others (fewer than ten)`,
        );
        continue;
      }
      // Each voter turns out by their own reasons; the shares check the
      // total, never one voter.
      const mean = (rows: readonly BallotRow[]) =>
        rows.reduce((t, b) => t + propensity(b), 0) / rows.length;
      const race = {
        place,
        held: held.length,
        heldShare: mean(held),
        otherShare: mean(other),
        heldVoted: held.filter((b) => b.voted).length / held.length,
        otherVoted: other.filter((b) => b.voted).length / other.length,
        line: "",
      };
      race.line = `PLEDGE TURNOUT, ${kind}: ${where}; ${held.filter((b) => b.voted).length} of ${held.length} holding a yes voted (share ${race.heldShare.toFixed(3)}), ${other.filter((b) => b.voted).length} of ${other.length} others (share ${race.otherShare.toFixed(3)})`;
      process.stdout.write(`${race.line}\n`);
      return race;
    }
    throw new Error(
      `seed ${seed}: no drawn place had a ${kind}; passed over: ${passedOver.join("; ")}`,
    );
  } finally {
    setKeepEveryonesWhy(previousWhy);
  }
}

describe("a door yes is near-binding", () => {
  it("the knock writes a yes from each resident who would vote for the candidate, one a race, and the ballot holds the voter to it", () => {
    const previousWhy = setKeepEveryonesWhy(true);
    try {
      const draws = [
        ...(process.env.GOLDEN_PATH_PLACE_KEY
          ? [process.env.GOLDEN_PATH_PLACE_KEY]
          : []),
        ...Array.from({ length: 8 }, (_, n) => randomPlace(`:${n}`).key),
      ];
      let place = "";
      let world: ReturnType<typeof filedRace>;
      for (place of draws) {
        world = filedRace(place);
        if (world) break;
      }
      expect(world, `no race two residents could file for`).toBeDefined();
      const { core, api, contest, filed } = world!;
      console.log(`door pledges: playing ${place}, seed ${seed}`);
      openVoting(core);
      const [mine, theirs] = filed as [FilingRow, FilingRow];
      // A door that carries a petition asks for a signature, not the vote:
      // knock once the petitions are in.
      const dues = filed
        .filter((f) => petitionCirculating(api, f.id))
        .map((f) => petitionOf(api, f.id)!.due)
        .sort();
      if (dues.length) advanceCore(core, addDays(makeIsoDate(dues.at(-1)!), 1));
      expect(
        core.date < contest.electionDate,
        `${place} (seed ${seed}): the petitions close after the election`,
      ).toBe(true);
      const pledgeTo = (voterId: string, candidateId: string) =>
        pledgeOf(api, voterId, candidateId, contest.id);
      // Evenings of doors until someone says yes (a town can mostly prefer
      // the rival), up to a fortnight of them.
      const met: ReturnType<typeof knockDoors>[number][] = [];
      for (
        let evening = 0;
        evening < 14 && !met.some((c) => pledgeTo(c.voterId, mine.personId));
        evening++
      )
        met.push(
          ...knockDoors(api, {
            filingId: mine.id,
            canvasserId: mine.personId,
            hours: 4,
          }),
        );
      expect(met.length, `${place}: nobody opened`).toBeGreaterThan(0);
      // A yes is said by each resident who would vote for the candidate now,
      // naming the visit; nobody else says it.
      const causesOf = new Map<string, string[]>();
      for (const cause of met)
        causesOf.set(cause.voterId, [
          ...(causesOf.get(cause.voterId) ?? []),
          cause.id,
        ]);
      for (const [voterId, causes] of causesOf) {
        const pledge = pledgeTo(voterId, mine.personId);
        const choices = doorChoicesOf(api, voterId, contest.id);
        if (choices?.includes(mine.personId)) {
          expect(causes, `${place}: ${voterId}`).toContain(pledge?.causeId);
          expect(pledge!.canvasserId).toBe(mine.personId);
        } else
          expect(
            pledge,
            `${place}: ${voterId} chose ${choices?.join()}`,
          ).toBeNull();
      }
      expect(
        [...causesOf.keys()].some((v) => pledgeTo(v, mine.personId)),
        `${place} (seed ${seed}): no yes at ${met.length} doors`,
      ).toBe(true);
      // A counted resident's door answer is written by the same rule,
      // without filling them in.
      knockDoors(api, {
        filingId: theirs.id,
        canvasserId: theirs.personId,
        hours: 6,
        fillCounted: false,
      });
      // Yes's to a candidate in this race: a candidate who is also running
      // elsewhere holds yes's there too.
      const allPledges = (candidateId: string) =>
        (
          api
            .moduleState(CAMPAIGNS_MODULE_ID)
            .table("pledges")
            .query("byCandidate", [candidateId]) as unknown as PledgeRow[]
        ).filter((p) => p.contestId === contest.id);
      const countedPledges = allPledges(theirs.personId).filter(
        (p) => p.causeId === null,
      );
      // One word a seat: no resident holds more yeses in the race than it
      // fills seats, and each yes to the rival went to one they would vote for.
      const raceIds = raceContestIds(api, contest.id);
      for (const p of [
        ...allPledges(theirs.personId),
        ...allPledges(mine.personId),
      ])
        expect(
          pledgesOf(api, p.voterId).filter((w) => raceIds.includes(w.contestId))
            .length,
          `${place}: ${p.voterId}'s yeses in a race for ${raceIds.length}`,
        ).toBeLessThanOrEqual(raceIds.length);
      for (const p of allPledges(theirs.personId)) {
        expect(doorChoicesOf(api, p.voterId, contest.id)).toContain(
          theirs.personId,
        );
      }
      const pledged = [...causesOf.keys()].filter((v) =>
        pledgeTo(v, mine.personId),
      );
      expect(pledged.length, `${place}: every yes switched`).toBeGreaterThan(0);

      // A rival the voter is closer to undoes the word by how much closer.
      const tested = core.people.get(pledged[0]!)!;
      const pledge = pledgeOf(api, tested.id, mine.personId, contest.id)!;
      const field = filed.map((f) => ({ id: f.personId }));
      const before = pledgeDoubt(api, tested, 0, pledge, field);
      api.meet(tested.id, theirs.personId, {
        placeId: tested.householdId,
        sourceId: `test:${tested.id}`,
        cause: "neighbors",
        hours: 40,
      });
      const after = pledgeDoubt(api, tested, 0, pledge, field);
      expect(after, `${place}: closeness to a rival`).toBeGreaterThan(before);
      expect(after).toBeLessThanOrEqual(1);

      // The count is in at the end of election day; the pledges are read
      // then, as the ballot read them, since the race's first campaign turn
      // after election day drops them (`closeRace`).
      advanceCore(core, contest.electionDate);
      expect(resultOf(api, contest.id), `${place}: no result`).not.toBeNull();
      const ballots = api
        .moduleState(VOTING_MODULE_ID)
        .table("ballots")
        .query("byContest", [contest.id]) as unknown as BallotRow[];
      const weight = campaignParameter("doorPledgeWeight");
      const onBallot = new Set(ballot(api, contest.id).map((f) => f.personId));
      // The yes a voter holds on election day is the record's, not the list
      // the first knock made. A later knock that ends in a no leaves it as it
      // was (near-binding, owner Oct 29); only a yes to a rival in the race
      // replaces it (`answerAtDoor`), so a voter met at the first knock who
      // holds none by the count holds a rival's.
      const keptYes = (voterId: string) =>
        pledgeOf(api, voterId, mine.personId, contest.id);
      const movedOn = pledged.filter((v) => !keptYes(v));
      const rivalYes = (voterId: string) =>
        pledgesOf(api, voterId).some(
          (p) => p.contestId === contest.id && p.candidateId !== mine.personId,
        );
      // A voter's word goes only to a rival who now outweighs it: one who
      // holds no yes to the candidate holds a rival's in this race, and their
      // ballot carries no pledge part for the candidate.
      for (const voterId of movedOn) {
        expect(
          rivalYes(voterId),
          `${place} (seed ${seed}): ${voterId} lost a yes with no yes to a rival`,
        ).toBe(true);
        const part = ballots.find((x) => x.voterId === voterId)?.appeal[
          mine.personId
        ];
        expect(
          part?.pledge ?? 0,
          `${place} (seed ${seed}): ${voterId} voted on a yes it gave a rival`,
        ).toBe(0);
      }
      console.log(
        `door pledges: ${place}, seed ${seed}; ${movedOn.length} of ${pledged.length} voters who said yes at the first knock gave a rival their yes by election day`,
      );
      // Only a candidate still on the ballot holds anyone to a door "yes".
      if (!onBallot.has(mine.personId)) return;
      let held = 0;
      for (const voterId of pledged) {
        const b = ballots.find((x) => x.voterId === voterId);
        if (!b?.voted || b.voterId === tested.id) continue;
        // A voter who gave a rival their yes holds no word to weigh here
        // (read above).
        const word = keptYes(b.voterId);
        if (!word) continue;
        // A candidate in the race backs themselves; a voter who also told
        // another candidate yes weighs both words.
        if (
          pledgesOf(api, b.voterId).some(
            (p) =>
              p.contestId === contest.id && p.candidateId !== mine.personId,
          ) ||
          onBallot.has(b.voterId)
        )
          continue;
        // The ballot carries their word, as far as it still holds: undone
        // only by what heavy they learned since (pledgeDoubt).
        const part = b.appeal[mine.personId]?.pledge ?? 0;
        // How far the word held is what the ballot kept on its day: the ties and news
        // moved after it, so recomputing the doubt now would read a later world.
        const holds = b.appeal[mine.personId]?.pledgeHeld;
        expect(holds, `${place}: ${b.id} kept no held word`).toBeDefined();
        expect(part, `${place}: ${b.id} pledge as held`).toBeCloseTo(
          weight * holds!,
          6,
        );
        if (holds === 0) continue;
        // Held in full, it decides the vote for the candidate.
        if (part === weight) {
          expect(
            b.choice,
            `${place}: ${b.id} broke a held pledge ${JSON.stringify(b.appeal)}`,
          ).toBe(mine.personId);
          held += 1;
        }
      }
      // Their word at the door is also a word to vote, each voter's by their
      // own reasons: where the ballot still holds the yes, the turnout of
      // one who voted carries the pledge reason. Whether the pledged as a
      // group turn out more than the town's others is the parameter's total
      // check, the next test.
      for (const b of ballots.filter((x) => x.voted))
        if (
          keptYes(b.voterId) &&
          (b.appeal[mine.personId]?.pledge ?? 0) > 0 &&
          !onBallot.has(b.voterId)
        )
          expect(
            b.turnoutReasons.pledge ?? 0,
            `${place}: ${b.id} turnout without its word`,
          ).toBeGreaterThan(0);
      // A record standing for one household carries the pledge on its own
      // ballot; one standing for several votes one household on its word.
      const counted = countedBallotsOf(api, contest.id);
      const kept = api
        .moduleState(VOTING_MODULE_ID)
        .table("countedBallots")
        .get(`counted:${contest.id}`) as unknown as
        | {
            readonly voterIds: readonly string[];
            readonly weight: readonly number[];
            readonly pledgedChoices?: readonly (readonly number[])[];
          }
        | undefined;
      for (const p of countedPledges) {
        const at = kept?.voterIds.indexOf(p.voterId) ?? -1;
        if (at < 0) continue;
        if (kept!.weight[at]! <= 1)
          expect(
            counted[at]!.appeal[theirs.personId]?.pledge,
            `${place}: counted ${p.voterId}`,
          ).toBeGreaterThan(0);
        else
          expect(
            kept!.pledgedChoices?.[at]?.[0],
            `${place}: counted ${p.voterId} of ${kept!.weight[at]}`,
          ).toBeGreaterThanOrEqual(0);
      }
      console.log(
        `door pledges: ${place}, seed ${seed}; ${pledged.length} of ${causesOf.size} residents met said yes; ${held} held ballots voted as pledged; ${countedPledges.length} counted residents pledged to the rival; doubt from a closer rival ${before.toFixed(2)} -> ${after.toFixed(2)}`,
      );
    } finally {
      setKeepEveryonesWhy(previousWhy);
    }
  }, 300_000);

  it("in a general election, the pledged as a group turn out at the rate stated intent predicts, above the town's others (the parameter's total check)", () => {
    // campaign-door-pledge-turnout-total: the voters who still hold a yes on
    // election day turn out inside the cited 46% to 87% (Rogers and Aida,
    // measured in a general and a statewide off-year election; Pew's 61% to
    // 73%, a midterm), and more than the adults who gave no yes. The band is
    // sourced from general and statewide elections, so it is read only on
    // one: a state race on November's general election day.
    const race = pledgeTurnoutRace(
      "state race on November's general election day",
      (contest) =>
        contest.level === "state" &&
        contest.electionDate ===
          novemberGeneralElectionDay(Number(contest.electionDate.slice(0, 4))),
    );
    // The pledged's own shares, pooled, sit inside the cited band, and more
    // of them voted than of the others.
    expect(race.heldShare, race.line).toBeGreaterThanOrEqual(0.46);
    expect(race.heldShare, race.line).toBeLessThanOrEqual(0.87);
    expect(race.heldVoted, race.line).toBeGreaterThan(race.otherVoted);
  }, 300_000);

  it("in an off-cycle local race, the pledged turn out above their neighbors, and above what the same people would without their word", () => {
    // A city race off November's general election day draws few voters (the
    // adults who gave no yes voted at 0.04 to 0.12 in the off-cycle council
    // races measured on Nov 13), and the cited band, measured in general
    // elections, is not a target here. What the mechanic promises in every
    // race is the lift. The people who say yes at a door already lean toward
    // voting (the race matters more to them), so their neighbors are not the
    // whole comparison: the same race is played again with the pledge's
    // turnout weight at zero, the same people saying yes, and the pledged
    // must turn out more with their word than without it. Measured on Nov 13
    // (5465956, seed door-pledge-2026-11-13): 0.417 with the word, 0.153
    // without it, 0.043 for their neighbors, a lift from a low base that the
    // weight's source predicts (about 10% to about half).
    const kind = "local race off November's general election day";
    const takes = (contest: ContestRow) => {
      const year = Number(contest.electionDate.slice(0, 4));
      return (
        contest.level !== "state" &&
        (year % 2 === 1 ||
          contest.electionDate !== novemberGeneralElectionDay(year))
      );
    };
    const race = pledgeTurnoutRace(kind, takes);
    const row = campaignParameters.parameters.doorPledgeTurnoutWeight;
    const weight = row.value;
    row.value = 0;
    let without: ReturnType<typeof pledgeTurnoutRace>;
    try {
      without = pledgeTurnoutRace(
        `${kind}, no word to vote`,
        takes,
        race.place,
      );
    } finally {
      row.value = weight;
    }
    const line = `${race.line}; without the word: share ${without.heldShare.toFixed(3)} of ${without.held}`;
    // The same people said yes in both plays: the doors do not read turnout.
    expect(without.held, line).toBe(race.held);
    expect(race.heldShare, line).toBeGreaterThan(without.heldShare);
    expect(race.heldShare, line).toBeGreaterThan(race.otherShare);
  }, 300_000);
});

/** Places the weighted-record case draws before it gives up (each costs a world build and a few evenings of knocking). */
const DRAWS = 8;
/** Weeks the world goes on, at most, until a race is open for filing. */
const MOST_WEEKS = 78;

describe("a door yes holds for the one household the door reached", () => {
  it("in a town whose counted records each stand for several households, the pledged household votes on its word and the rest as they would have", () => {
    // A played-world town whose counted records each stand for several real
    // households (the opening's count scale, as a town opened at its Census
    // size above its generated sample has): draws go on until a door reaches
    // a counted record that votes in the race.
    // Each place passed over is named with the gate that rejected it.
    const passedOver: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "door-pledge-weighted");
      const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
      setBookkeeping(false);
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        countScale: 3,
      });
      const weighted = new Set(
        countedResidents(core)
          .filter((v) => v.weight > 1)
          .map((v) => v.id),
      );
      if (!weighted.size) {
        passedOver.push(
          `${where}: no counted record stands for several households`,
        );
        continue;
      }
      const api = coreAPI(core);
      const adults = [...core.people.values()]
        .filter(
          (p) =>
            p.alive &&
            Number(core.date.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >=
              35,
        )
        .sort((a, b) => a.id.localeCompare(b.id));
      let filed: FilingRow[] = [];
      let contestId = "";
      let electionDate = "";
      // The opening has no race open for filing yet: the world goes on a week at a time, bounded,
      // until one is open to two residents.
      for (let week = 0; week <= MOST_WEEKS && !contestId; week += 1) {
        if (week) advanceCore(core, addDays(makeIsoDate(core.date), 7));
        for (const contest of openContests(api)) {
          filed = [];
          for (const [n, person] of adults.slice(0, 2).entries()) {
            const result = fileCandidacy(api, {
              personId: person.id,
              contestId: contest.id,
              platform: [`${PLATFORM_QUESTIONS[0]}=${n ? -1 : 1}`],
            });
            if (result.status === "refused") break;
            filed.push(result.filing);
          }
          if (filed.length === 2) {
            contestId = contest.id;
            electionDate = contest.electionDate;
            break;
          }
        }
      }
      if (!contestId) {
        passedOver.push(
          `${where}: no open race two residents could file for in ${MOST_WEEKS} weeks`,
        );
        continue;
      }
      // A door that carries a petition asks for a signature, not the vote:
      // the candidates gather their signatures at the doors, then knock for
      // votes once the petitions are in.
      for (const f of filed)
        for (
          let evening = 0;
          evening < 30 &&
          petitionCirculating(api, f.id) &&
          petitionOf(api, f.id)!.signed < petitionOf(api, f.id)!.needed;
          evening++
        )
          knockDoors(api, {
            filingId: f.id,
            canvasserId: f.personId,
            hours: 4,
            fillCounted: false,
          });
      const dues = filed
        .filter((f) => petitionCirculating(api, f.id))
        .map((f) => petitionOf(api, f.id)!.due)
        .sort();
      if (dues.length) advanceCore(core, addDays(makeIsoDate(dues.at(-1)!), 1));
      const onBallot = new Set(ballot(api, contestId).map((f) => f.personId));
      if (
        filed.some((f) => petitionCirculating(api, f.id)) ||
        core.date >= electionDate ||
        !onBallot.has(filed[0]!.personId)
      ) {
        passedOver.push(
          `${where}: the candidates were not on the ballot before the election`,
        );
        continue;
      }
      const mine = filed[0]!;
      // A volunteer-style evening (counted openers stay counted) until a
      // weighted record says yes.
      let pledged: PledgeRow | undefined;
      for (let evening = 0; evening < 20 && !pledged; evening++) {
        knockDoors(api, {
          filingId: mine.id,
          canvasserId: mine.personId,
          hours: 4,
          fillCounted: false,
        });
        // A yes in this race: a candidate who is also running elsewhere
        // (a world official in the town) holds yes's there too.
        pledged = (
          api
            .moduleState(CAMPAIGNS_MODULE_ID)
            .table("pledges")
            .query("byCandidate", [mine.personId]) as unknown as PledgeRow[]
        ).find(
          (p) =>
            p.contestId === contestId &&
            p.causeId === null &&
            weighted.has(p.voterId),
        );
      }
      if (!pledged) {
        passedOver.push(`${where}: no door reached a weighted counted record`);
        continue;
      }
      // A counted resident's visit is read as a full person's knowledge is:
      // their own recognition of the candidate in place of the town's share,
      // and the visit's warmth; the other candidates are as they were.
      const resident = countedResidents(core).find(
        (v) =>
          doorAppealOf(api, v.id, contestId) && !pledgesOf(api, v.id).length,
      );
      expect(resident, `${where}: no counted adult to visit`).toBeDefined();
      const visit = {
        candidateId: filed[1]!.personId,
        agreement: 0.25,
        warmth: 0.2,
      };
      const without = doorAppealOf(api, resident!.id, contestId)!;
      const visited = doorAppealOf(api, resident!.id, contestId, visit)!;
      for (const [id, a] of Object.entries(without))
        expect(
          visited[id]!.total,
          `${where}: ${resident!.id} ${id}`,
        ).toBeCloseTo(
          id === visit.candidateId
            ? a.total -
                a.recognition +
                campaignParameter("countedRecognitionWeight") +
                visit.agreement +
                visit.warmth
            : a.total,
          9,
        );
      expect(doorChoicesOf(api, resident!.id, contestId, visit)?.[0]).toBe(
        countedChoice(visited) ?? undefined,
      );
      // The player's word after a speech has its vote as one given at a door does:
      // the voter keeps no more words in the race than it fills seats, so
      // where it fills one the word to the rival is taken back.
      const speaker = mine.personId;
      const rival = filed[1]!.personId;
      const listener = core.people.get(core.playerId!)!;
      const race = raceContestIds(api, contestId);
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("pledges")
        .put({
          ...pledged,
          id: `${listener.id}|${contestId}|${rival}`,
          candidateId: rival,
          voterId: listener.id,
          firmness: 1,
        } as never);
      const heard = {
        date: core.date,
        placeId: listener.placeId,
        source: { tag: "SOURCED", citation: "test", asOf: core.date },
      } as const;
      applyCoreEvent(core, {
        ...heard,
        id: "speech:test:door-pledge",
        kind: SPEECH_HEARD,
        personIds: [listener.id, speaker],
        facts: { "views:speaker": speaker },
      } as never);
      applyCoreEvent(core, {
        ...heard,
        id: "scene-reply:test:door-pledge",
        kind: "scene.reply",
        personIds: [listener.id, speaker],
        facts: {
          typeKey: "speech-afterward",
          causeId: "speech:test:door-pledge",
          move: [...ACCEPTING_MOVES][0]!,
        },
      } as never);
      const words = pledgesOf(api, listener.id)
        .filter((p) => race.includes(p.contestId))
        .map((p) => p.candidateId);
      expect(words, `${where}: the word after the speech`).toContain(speaker);
      expect(
        words.length,
        `${where}: words kept in a race for ${race.length}`,
      ).toBeLessThanOrEqual(race.length);
      holdElection(api, contestId);
      const kept = api
        .moduleState(VOTING_MODULE_ID)
        .table("countedBallots")
        .get(`counted:${contestId}`) as unknown as {
        readonly field: readonly {
          readonly id: string;
          readonly side: number;
        }[];
        readonly voterIds: readonly string[];
        readonly weight: readonly number[];
        readonly pledgedChoices?: readonly (readonly number[])[];
        readonly split: readonly (readonly number[])[];
      };
      const at = kept.voterIds.indexOf(pledged.voterId);
      // Not in the race's electorate (a ward seat elsewhere in town): redraw.
      if (at < 0) {
        passedOver.push(
          `${where}: the reached record is not in the race's electorate`,
        );
        continue;
      }
      expect(kept.weight[at], `${where}: weight`).toBeGreaterThan(1);
      // The pledged household voted for the candidate on its word.
      const mineAt = kept.field.findIndex((f) => f.id === mine.personId);
      expect(mineAt, `${where}: on the counted ballot`).toBeGreaterThanOrEqual(
        0,
      );
      expect(
        kept.pledgedChoices?.[at]?.[0],
        `${where}: pledged household`,
      ).toBe(mineAt);
      // The rest of the record divide by their appeal without the pledge
      // (CTO, Nov 1): whole to its top on a ballot with party labels, by each
      // candidate's logistic share at appealPerShare's slope without them,
      // and the pledged household's one vote on top.
      const recordBallot = countedBallotsOf(api, contestId)[at]!;
      expect(recordBallot.appeal[mine.personId]?.pledge ?? 0).toBe(0);
      const restWeight = kept.weight[at]! - 1;
      const ids = kept.field.map((f) => f.id);
      const expected: Record<string, number> = { [mine.personId]: 1 };
      const top = countedChoice(recordBallot.appeal);
      if (kept.field.some((f) => f.side !== 0) || ids.length === 1) {
        if (top) expected[top] = (expected[top] ?? 0) + restWeight;
      } else {
        const k = 4 / electorateParameter("appealPerShare");
        const pull = (id: string) =>
          Math.exp(k * recordBallot.appeal[id]!.total);
        const sum = ids.reduce((n, id) => n + pull(id), 0);
        for (const id of ids)
          expected[id] = (expected[id] ?? 0) + (restWeight * pull(id)) / sum;
      }
      for (const [j, id] of ids.entries())
        expect(
          kept.split[at]![j]!,
          `${where}: the rest of ${kept.weight[at]} households for ${id}`,
        ).toBeCloseTo(expected[id] ?? 0, 9);
      // Name the place used and every place passed over, so a passing run says
      // where it proved the case.
      process.stdout.write(
        `WEIGHTED RECORD seed ${seed}: proved in ${where}; passed over ${passedOver.length}: ${passedOver.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `seed ${seed}: no drawn town had a weighted counted record that a door reached and that votes in the race; passed over: ${passedOver.join("; ")}`,
    );
  }, 3_600_000);
});

describe("a held door yes lifts its candidate in proportion to how far it holds", () => {
  // Three candidates whose other reasons (standing) differ; a voter at the
  // center, so party adds nothing. B leads A by 5 appeal units without any
  // pledge, more than twice the pledge weight.
  const entry = (id: string, standing: number): CountedFieldEntry => ({
    id,
    side: 0,
    isIncumbent: false,
    standing,
    localStanding: 0,
    recognition: 0,
    platform: [],
  });
  const field = [entry("A", 0), entry("B", 5), entry("C", 1)];
  const read = (pledges: Record<string, number>) =>
    countedAppeal(0, field, {
      inTown: true,
      local: false,
      incumbentLean: 0,
      pledges,
    });
  const weight = campaignParameter("doorPledgeWeight");
  const gap = 5; // B's total less A's, with no pledge

  it("held in full, the pledged candidate leads the best rival by the pledge weight whatever the other reasons sum to", () => {
    const appeal = read({ A: 1 });
    expect(appeal.A!.total - appeal.B!.total).toBeCloseTo(weight, 9);
    expect(countedChoice(appeal)).toBe("A");
  });

  it("held halfway, it adds half the weight and closes half the gap, so a rival leading by more than that still leads", () => {
    const appeal = read({ A: 0.5 });
    expect(appeal.A!.pledge).toBeCloseTo(weight / 2, 9);
    expect(appeal.A!.pledgeLift).toBeCloseTo(gap / 2, 9);
    expect(appeal.A!.total - appeal.B!.total).toBeCloseTo(
      -gap / 2 + weight / 2,
      9,
    );
  });

  it("fully doubted, it adds nothing, and it never lifts above a lone leader", () => {
    expect(read({ A: 0 }).A!.total).toBeCloseTo(0, 9);
    const lead = read({ B: 1 });
    expect(lead.B!.pledgeLift ?? 0).toBe(0);
    expect(lead.B!.total).toBeCloseTo(5 + weight, 9);
  });

  it("a voter holding a yes to two candidates is lifted symmetrically: the two read each other's pledge-free totals, so neither runs away", () => {
    const appeal = read({ A: 1, B: 1 });
    // A: 0 + weight + (5 - 0); B: 5 + weight + 0: the order of the pledge-free totals is kept and the two tie only where the words are held equally.
    expect(appeal.A!.total).toBeCloseTo(5 + weight, 9);
    expect(appeal.B!.total).toBeCloseTo(5 + weight, 9);
    expect(appeal.C!.total).toBeCloseTo(1, 9);
  });
});
