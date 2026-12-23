/**
 * A body's seats up together are one race to everyone in it. A resident at
 * the door weighs everyone standing, whichever seat each filed for; a yes for
 * any seat is read as one for the first is; each sitting member is judged on
 * their own votes; and a candidate hears the yeses given for every seat, not
 * only their own. The town and its board are drawn; the ballot (two sitting
 * members and two residents against them) and the members' votes are staged.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  CAMPAIGNS_MODULE_ID,
  knockDoors,
  raceReading,
} from "../../../src/core2/modules/campaigns";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  RECORD_MODULE_ID,
  recordVote,
  votesOf,
  type VoteRecordRow,
} from "../../../src/core2/modules/record";
import {
  countedField,
  countedVoters,
  doorAppealOf,
  doorChoicesOf,
  holdElection,
  seatHolder,
  VOTING_MODULE_ID,
  type BallotRow,
} from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { setKeepEveryonesWhy } from "../../../src/core2/why-kept";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Places opened before giving up. */
const DRAWS = 8;
const START = "2026-01-05";

function severalSeats() {
  const passedOver: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "several-seats-one-race");
    const where = `${place.name} (${place.key}), run seed ${seed}:${draw}`;
    const { core } = buildBenchWorld(place.seed, START, {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const sitting = (c: ContestRow) => {
      const holder = seatHolder(api, c)?.personId;
      return holder && holder !== core.playerId
        ? core.people.get(holder as PersonId)
        : undefined;
    };
    const race = (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]
    )
      .filter(
        (c) =>
          c.electionDate > core.date &&
          ["city", "township", "county"].includes(c.level),
      )
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => atLargeGroup(api, c))
      .find(
        (group) =>
          group.length > 1 && group.slice(0, 2).every((c) => sitting(c)),
      );
    if (!race) {
      passedOver.push(`${where}: no board with two seats up together`);
      continue;
    }
    const members = race.slice(0, 2).map((c) => sitting(c)!);
    const challengers = [...core.people.values()]
      .filter(
        (p) =>
          p.alive &&
          p.id !== core.playerId &&
          p.placeId === members[0]!.placeId &&
          p.birthDate < "1996" &&
          !members.some((m) => m.id === p.id),
      )
      .sort((a, b) => a.id.localeCompare(b.id));
    // One more name than there are seats at least, or nobody can lose; and two
    // residents besides, to be asked at the door.
    const against = Math.max(4, race.length + 1) - members.length;
    if (challengers.length < against + 2) {
      passedOver.push(`${where}: too few residents known by name`);
      continue;
    }
    const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
    const file = (personId: string, contest: ContestRow): FilingRow => {
      const row = {
        id: `filing:${contest.id}:${personId}`,
        contestId: contest.id,
        personId,
        filedOn: core.date,
        filedWith: "test",
        platform: [],
        party: null,
        status: "on-ballot",
      };
      filings.put(row);
      return row as FilingRow;
    };
    const field = [
      file(members[0]!.id, race[0]!),
      file(members[1]!.id, race[1]!),
      ...challengers
        .slice(0, against)
        .map((p, n) => file(p.id, race[n % race.length]!)),
    ];
    return {
      core,
      api,
      race,
      field,
      where,
      others: challengers.slice(against),
    };
  }
  throw new Error(
    `seed ${seed}: no drawn town had one: ${passedOver.join("; ")}`,
  );
}

it("everyone in a race for several seats is weighed, promised and heard as one race", () => {
  const was = setBookkeeping(false);
  try {
    const { core, api, race, field, where, others } = severalSeats();
    const ids = field.map((f) => f.personId).sort();
    const [first, second, , later] = field as [
      FilingRow,
      FilingRow,
      FilingRow,
      FilingRow,
    ];

    // Each sitting member on their own votes: a vote one of them casts, on a
    // question already voted on (by them, or by anyone where their own board
    // has no vote on record yet), moves the town's view of that member and of
    // nobody else in the race.
    // (The day's view of a field is kept by its order, so each reading lists
    // the candidates in a new one.)
    let turned = 0;
    const standings = () => {
      const order = [...field.slice(turned), ...field.slice(0, turned)];
      turned += 1;
      return new Map(
        countedField(api, race[0]!, order).map((e) => [e.id, e.standing]),
      );
    };
    const question = [
      ...[first, second].flatMap((f) => votesOf(api, f.personId)),
      ...(api
        .moduleState(RECORD_MODULE_ID)
        .table("votes")
        .rows() as unknown as VoteRecordRow[]),
    ].map((vote) => vote.stance.question)[0];
    if (!question) throw new Error(`${where}: nobody has a vote on record`);
    const before = [standings()];
    for (const [n, member] of [first, second].entries()) {
      recordVote(api, {
        personId: member.personId,
        billId: `bill:test:${n}`,
        measureId: `measure:test:${n}`,
        body: "test board",
        vote: "yes",
        stance: { question, position: 2 },
      } as never);
      const [was, now] = [before.at(-1)!, standings()];
      before.push(now);
      expect(
        ids.filter((id) => now.get(id) !== was.get(id)),
        `${where}: whose standing moved when ${member.personId} voted on ${question}`,
      ).toEqual([member.personId]);
    }

    // A door weighs everyone in the race, whichever seat it was knocked for.
    const named = others[0]!;
    const counted = countedVoters(api).find(
      (v) => v.placeId === named.placeId && v.birthDate < "1996",
    );
    for (const seat of race.slice(0, 2))
      for (const voter of [named.id, ...(counted ? [counted.id] : [])])
        expect(
          Object.keys(doorAppealOf(api, voter, seat.id)!).sort(),
          `${where}: whom ${voter} weighs at a door for ${seat.id}`,
        ).toEqual(ids);

    // A resident known by name says yes to someone filed for a later seat.
    const heardFrom = others[1]!;
    const pledges = api.moduleState(CAMPAIGNS_MODULE_ID).table("pledges");
    for (const voter of [named, heardFrom])
      pledges.put({
        id: `${voter.id}|${later.contestId}|${later.personId}`,
        voterId: voter.id,
        candidateId: later.personId,
        contestId: later.contestId,
        date: "2026-01-02",
        canvasserId: later.personId,
        causeId: null,
        firmness: 1,
      });
    for (const seat of race.slice(0, 2)) {
      expect(
        doorAppealOf(api, named.id, seat.id)![later.personId]!.pledge,
        `${where}: ${named.id}'s yes for a later seat`,
      ).toBeGreaterThan(0);
      expect(doorChoicesOf(api, named.id, seat.id), where).toContain(
        later.personId,
      );
    }

    // The first member, up for the first seat, hears of it from someone they
    // know who has been in touch since.
    api.meet(heardFrom.id, first.personId as PersonId, {
      placeId: heardFrom.householdId,
      sourceId: "test:in-touch",
      cause: "neighbors",
      hours: 2,
    });
    const member = core.people.get(first.personId as PersonId)!;
    const reading = raceReading(api, first.id, member, member.placeId);
    expect(reading?.rivalId, `${where}: the rival they hear of`).toBe(
      later.personId,
    );
    expect(reading!.toldPledgeIds, where).toContain(
      `${heardFrom.id}|${later.contestId}|${later.personId}`,
    );

    // And at their own doors: whoever answers names the later seat's candidate.
    for (const v of [
      ...[...core.people.values()].filter((p) => p.id !== core.playerId),
      ...countedVoters(api),
    ])
      pledges.put({
        id: `${v.id}|${later.contestId}|${later.personId}`,
        voterId: v.id,
        candidateId: later.personId,
        contestId: later.contestId,
        date: "2026-01-02",
        canvasserId: later.personId,
        causeId: null,
        firmness: 1,
      });
    knockDoors(api, {
      filingId: first.id,
      canvasserId: first.personId as PersonId,
      hours: 8,
    });
    const answers = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("doors")
        .query("byCampaign", [first.id]) as unknown as {
        readonly told?: Readonly<Record<string, readonly string[]>>;
      }[]
    ).flatMap((row) => Object.entries(row.told ?? {}));
    expect(answers.length, `${where}: residents who answered`).toBeGreaterThan(
      0,
    );
    // Everyone names them but a candidate in the race: that one has a vote for
    // themself, so with the seats' votes full they may have none left to keep
    // the word with, and then it is gone from what they told the campaign.
    let namedThem = 0;
    for (const [voter, told] of answers) {
      if (
        ids.includes(voter) &&
        !doorChoicesOf(api, voter, race[0]!.id)?.includes(later.personId)
      ) {
        process.stdout.write(
          `SEVERAL SEATS ${where}: ${voter} runs in the race and kept no vote for ${later.personId}\n`,
        );
        expect(told, `${where}: what ${voter} told them`).not.toContain(
          later.personId,
        );
        continue;
      }
      expect(told, `${where}: what ${voter} told them`).toContain(
        later.personId,
      );
      namedThem += 1;
    }
    expect(
      namedThem,
      `${where}: residents who named the later seat's candidate`,
    ).toBeGreaterThan(0);
    // Election day: the race is worth going out for by the gap between a
    // voter's first choice and the first person their votes can't reach, over
    // the whole race. (Another race that day may be worth more to them.)
    const kept = setKeepEveryonesWhy(true);
    try {
      holdElection(api, race[0]!.id);
    } finally {
      setKeepEveryonesWhy(kept);
    }
    const cast = (
      api
        .moduleState(VOTING_MODULE_ID)
        .table("ballots")
        .query("byContest", [race[0]!.id]) as unknown as BallotRow[]
    ).filter((b) => Object.keys(b.appeal).length > race.length);
    expect(cast.length, `${where}: ballots with reasons`).toBeGreaterThan(0);
    for (const b of cast) {
      const totals = Object.values(b.appeal)
        .map((a) => a.total)
        .sort((x, y) => y - x);
      expect(
        b.turnoutReasons.interest,
        `${where}: what the race is worth to ${b.voterId}`,
      ).toBeGreaterThanOrEqual(totals[0]! - totals[race.length]! - 1e-9);
    }
    process.stdout.write(
      `SEVERAL SEATS ${where}: ${race.length} seats of ${race[0]!.officeId}; a vote each on ${question}; ${answers.length} answered the first member's doors; ${cast.length} ballots weighed\n`,
    );
  } finally {
    setBookkeeping(was);
  }
}, 300_000);
