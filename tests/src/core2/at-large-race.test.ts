/**
 * An at-large race is one race (elections-at-large-race-pooled): in a played
 * world, a body's at-large seats up on one day are counted together. Every
 * seat's contest counts the same field with the same totals, each voter
 * votes for up to as many as there are seats, the top finishers are seated
 * (each in one seat, a holder among them in their own), and no one wins two
 * seats. A yes at a door to a candidate for any of the seats is read by the
 * count, and whoever gave one still votes for as many as there are seats, as
 * everyone else does. A place drawn from all 56; one with no such race decided in the
 * window is passed over by name. Set GOLDEN_PATH_SEED to reproduce a run.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  type PledgeRow,
} from "../../../src/core2/modules/campaigns";
import { countedChoices } from "../../../src/core2/electorate";
import {
  countedBallotsOf,
  VOTING_MODULE_ID,
  type ResultRow,
} from "../../../src/core2/modules/voting";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import { candidacyParameter } from "../../../src/core2/candidate-pool";
import {
  CANDIDACY_MODULE_ID,
  decisionOf,
  type WeighedContest,
} from "../../../src/core2/modules/candidacy";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;

it(`a body's at-large seats up on one day are one race, the top finishers seated (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "at-large-race");
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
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
    // The first local at-large race of two seats or more on the calendar,
    // grouped here from the records (the same office and day, seats without a
    // district, no special or primary), apart from the engine's own grouping.
    const seatRows = api.moduleState(OFFICES_MODULE_ID).table("seats");
    const atLarge = (c: ContestRow) =>
      ["city", "township", "county"].includes(c.level) &&
      !c.special &&
      !c.primaryDate &&
      !(seatRows.get(c.seatId) as { district?: string | null } | undefined)
        ?.district;
    const race = contests()
      .filter(atLarge)
      .sort((a, b) => a.electionDate.localeCompare(b.electionDate))
      .map((c) =>
        contests()
          .filter(
            (o) =>
              atLarge(o) &&
              o.officeId === c.officeId &&
              o.electionDate === c.electionDate,
          )
          .sort((a, b) =>
            a.seatId.localeCompare(b.seatId, "en", { numeric: true }),
          ),
      )
      .find((group) => group.length > 1);
    if (race)
      expect(atLargeGroup(api, race[0]!).length, where).toBe(race.length);
    if (!race) {
      tried.push(`${where}: no local at-large race of two seats`);
      continue;
    }
    advanceCore(core, addDays(makeIsoDate(race[0]!.electionDate), -1));
    // The yeses the race's campaigns hold on the eve: the count reads them on
    // the day, and the next campaign turn drops them.
    const seatIds = new Set(race.map((c) => c.id));
    const yeses = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("pledges")
        .rows() as unknown as PledgeRow[]
    ).filter((p) => seatIds.has(p.contestId));
    advanceCore(core, addDays(makeIsoDate(race[0]!.electionDate), 2));
    const results = api.moduleState(VOTING_MODULE_ID).table("results");
    const rows = race.map(
      (c) => results.get(`result:${c.id}`) as unknown as ResultRow | undefined,
    );
    if (rows.some((r) => !r)) {
      tried.push(`${where}: ${race[0]!.id} and its seats not all decided`);
      continue;
    }
    // Each would-be candidate weighed the whole race: a newcomer running for
    // one seat counted, in their field, those already running for the race's
    // other seats (the seat's weighing row keeps how many).
    const weighed = api.moduleState(CANDIDACY_MODULE_ID).table("weighed");
    const fieldWeight = candidacyParameter(api, "candidacyFieldWeight");
    let checked = 0;
    for (const c of race) {
      const row = weighed.get(c.id) as unknown as WeighedContest | undefined;
      if (!row?.raceRunners) continue;
      for (const id of row.runIds) {
        const field = decisionOf(api, c.id, id)?.reasons.field;
        if (field === undefined) continue; // a holder standing again
        checked += 1;
        expect(
          -field / fieldWeight,
          `${where}: ${id} in ${c.id} did not count the race's ${row.raceRunners} other runners`,
        ).toBeGreaterThanOrEqual(row.raceRunners - 1e-9);
      }
    }
    const kept = api
      .moduleState(VOTING_MODULE_ID)
      .table("countedBallots")
      .get(`counted:${race[0]!.id}`) as unknown as {
      readonly field: readonly {
        readonly id: string;
        readonly scandal?: number;
      }[];
      readonly voterIds: readonly string[];
      readonly weight: readonly number[];
      readonly pledges: readonly (Readonly<Record<string, number>> | null)[];
      readonly split: readonly (readonly number[])[];
    };
    const at = new Map(kept.voterIds.map((id, i) => [id, i]));
    const ballots = countedBallotsOf(api, race[0]!.id);
    // No resident holds more yeses in the race than they have votes.
    const heldBy = new Map<string, number>();
    for (const yes of yeses)
      heldBy.set(yes.voterId, (heldBy.get(yes.voterId) ?? 0) + 1);
    for (const [id, held] of heldBy)
      expect(
        held,
        `${where}: ${id} holds ${held} yeses in a race for ${race.length} seats`,
      ).toBeLessThanOrEqual(race.length);
    // A counted resident whose yes holds in full (only a scandal about the
    // candidate can undo a counted resident's) votes for the candidate they
    // said yes to, whichever of the seats that candidate filed for.
    let inFull = 0;
    const several = new Map<string, number>();
    for (const yes of yeses) {
      const i = at.get(yes.voterId);
      const j = kept.field.findIndex((f) => f.id === yes.candidateId);
      if (i === undefined || j < 0 || kept.field[j]!.scandal) continue;
      expect(
        kept.split[i]![j],
        `${where}: ${yes.voterId} said yes to ${yes.candidateId} for ${yes.contestId}, and their household's vote did not go to them`,
      ).toBeGreaterThanOrEqual(Math.min(1, kept.weight[i]!) - 1e-9);
      inFull += 1;
      several.set(yes.voterId, (several.get(yes.voterId) ?? 0) + 1);
    }
    const twoOrMore = [...several.values()].filter((n) => n > 1).length;
    // Each yes, in whichever seat's contest it was given, reached the count
    // (the seats after the first used to have theirs dropped), and a counted
    // resident who gave one casts a vote for each seat, not that one alone.
    let otherSeats = 0;
    const left = new Set<string>();
    let whole = 0;
    for (const yes of yeses) {
      const i = at.get(yes.voterId);
      if (i === undefined || !kept.pledges[i]) continue;
      const say = `${where}: ${yes.voterId}'s yes to ${yes.candidateId} in ${yes.contestId}`;
      // Someone who left the race is owed no vote, and only they are off it.
      if (!kept.field.some((f) => f.id === yes.candidateId)) {
        const filing = (
          api
            .moduleState(ELECTIONS_MODULE_ID)
            .table("filings")
            .rows() as unknown as FilingRow[]
        ).find(
          (f) =>
            f.contestId === yes.contestId && f.personId === yes.candidateId,
        );
        expect(
          core.people.get(yes.candidateId as PersonId)?.alive === false
            ? "dead"
            : filing?.status,
          `${say}, who is not in the count`,
        ).toMatch(/^(dead|withdrawn|short)$/);
        left.add(yes.candidateId);
        continue;
      }
      expect(kept.pledges[i]![yes.candidateId], say).toBeGreaterThan(0);
      const choices = countedChoices(ballots[i]!.appeal, race.length);
      expect(
        kept.split[i]!.reduce((n, votes) => n + votes, 0),
        say,
      ).toBeCloseTo(choices.length * kept.weight[i]!, 9);
      for (const id of choices)
        expect(
          kept.split[i]![kept.field.findIndex((f) => f.id === id)],
          say,
        ).toBeCloseTo(kept.weight[i]!, 9);
      if (choices.length === race.length) whole += 1;
      if (yes.contestId !== race[0]!.id) otherSeats += 1;
    }
    if (!whole || !otherSeats || !twoOrMore) {
      tried.push(
        `${where}: ${yeses.length} yeses on the eve, ${whole} from counted residents who marked every seat, ${otherSeats} for a seat after the first, ${twoOrMore} residents with two or more`,
      );
      continue;
    }
    const counted = rows as ResultRow[];
    const totals = counted[0]!.totals;
    const field = Object.keys(totals);
    // One race: every seat counted the same field to the same totals.
    for (const row of counted) {
      expect(Object.keys(row.totals).sort(), where).toEqual([...field].sort());
      for (const id of field)
        expect(row.totals[id], `${where}: ${row.id} ${id}`).toBe(totals[id]);
    }
    // Each voter votes for up to as many as there are seats: with more
    // candidates than seats, the votes outnumber the voters.
    const votes = field.reduce((n, id) => n + totals[id]!, 0);
    if (field.length > race.length)
      expect(votes, where).toBeGreaterThan(counted[0]!.electorate);
    // The top finishers are seated, one seat each.
    const winners = counted.map((r) => r.winnerId).filter(Boolean) as string[];
    expect(new Set(winners).size, where).toBe(winners.length);
    const ranked = [...field].sort((a, b) => totals[b]! - totals[a]!);
    for (const id of winners)
      expect(
        ranked.indexOf(id),
        `${where}: ${id} seated from place ${ranked.indexOf(id) + 1}`,
      ).toBeLessThan(race.length);
    process.stdout.write(
      `AT LARGE ${where}: ${race.length} seats on ${race[0]!.electionDate} (${race.map((c) => c.id).join(", ")}); ${field.length} candidates, ${votes} votes from ${counted[0]!.electorate} voters; newcomers checked against the race's field ${checked}; counted yeses ${whole} on full ballots, ${otherSeats} for a seat after the first; ${inFull} yeses held in full, each with its vote, ${twoOrMore} residents with two or more; ${left.size} promised a vote had left the race; seated ${counted.map((r) => `${r.contestId.split(":").slice(-2, -1)[0]}: ${r.winnerId} (${totals[r.winnerId ?? ""] ?? 0})`).join("; ")}${tried.length ? `; passed over: ${tried.join("; ")}` : ""}\n`,
    );
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 3_600_000);
