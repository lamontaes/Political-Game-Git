import { expect, it } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { advanceDate } from "../../../src/core2/calendar";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices, whoHolds } from "../../../src/core2/modules/offices";
import {
  allContests,
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  openElections,
} from "../../../src/core2/modules/elections";
import { openCampaigns } from "../../../src/core2/modules/campaigns";
import { openParties } from "../../../src/core2/modules/parties";
import {
  openVoting,
  holdElection,
  electorateRoll,
  castBallot,
  recountOf,
  resultOf,
} from "../../../src/core2/modules/voting";

import { stableHash } from "../../../src/core2/kernel/ids";
import { runModuleCalendar } from "../../../src/core2/module-calendar";
import { electionResults } from "../../../src/bench/results";
import { registerControlledPersonV1 } from "../../../src/core2/player-control-state-v1";

// Two candidate pairs in the same drawn Michigan town, one for each
// position of the lot winner in the ID ordering of an equal count.
it.each([0, 1])(
  "recounts and seats the recorded lot winner at ID position %i",
  { timeout: 300_000 },
  (position) => {
    const before = setBookkeeping(false);
    try {
      const seed = "21dc54dd-d4b5-4ccc-908b-a7074a9983c2";
      const core = createLifeCore(
        buildPopulation({ seed, placeKey: "2649740", startedAt: "2025-01-20" }),
      );
      openLaws(core);
      openOffices(core, seed, core.date);
      openElections(core);
      openCampaigns(core);
      openParties(core);
      openVoting(core);
      const api = coreAPI(core);
      const race = allContests(api).find(
        (c) => c.family === "municipalOffice" && c.title === "Mayor",
      )!;
      const voters = electorateRoll(api);
      const a = voters[0]!.id;
      const b = voters.slice(1).find(({ id }) => {
        const pair = [a, id].sort();
        const slips = pair.map((key) =>
          stableHash(`lot:${race.id}:${pair.join(",")}:${key}`),
        );
        return slips[position]! < slips[1 - position]!;
      })!.id;
      const pair = [a, b].sort();
      const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
      for (const id of pair)
        filings.put({
          id: "test:" + id,
          contestId: race.id,
          personId: id,
          platform: [],
          filedOn: core.date,
          filedWith: "clerk",
          status: "on-ballot",
        });
      advanceDate(core, makeIsoDate(race.electionDate));
      for (const [i, v] of voters.entries())
        castBallot(api, v.id, race.id, pair[i] ?? null);
      const result = holdElection(api, race.id);
      const winner = pair[position]!;
      expect(result.totals).toEqual({ [a]: 1, [b]: 1 });
      expect(result.winnerCandidateId).toBe(winner);
      const tie = () =>
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("ties")
          .get("tie:" + race.id);
      expect(tie()).toMatchObject({ method: "lot", winnerId: winner });
      const recount = recountOf(api, race.id)!;
      expect(recount).toMatchObject({
        kind: "automatic",
        status: "open",
        margin: 0,
        base: 2,
        leaderId: winner,
        trailingId: pair[1 - position],
      });
      const screen = () =>
        electionResults(core, a).find((r) => r.contestId === race.id)!;
      expect(screen()).toMatchObject({
        settled: false,
        winners: [],
        winner: null,
      });
      advanceDate(core, makeIsoDate(recount.ends));
      runModuleCalendar(core, api);
      expect(recountOf(api, race.id)?.status).toBe("confirmed");
      expect(resultOf(api, race.id)?.winnerCandidateId).toBe(winner);
      expect(screen()).toMatchObject({
        settled: true,
        winners: [{ id: winner }],
      });
      advanceDate(core, makeIsoDate(result.takesOffice!));
      runModuleCalendar(core, api);
      expect(whoHolds(api, race.seatId)?.personId).toBe(winner);
      expect(tie()).toMatchObject({ method: "lot", winnerId: winner });
    } finally {
      setBookkeeping(before);
    }
  },
);

it.each([
  { player: 1, fourth: 5, outcome: "settled" },
  { player: 3, fourth: 5, outcome: "offered" },
  { player: 1, fourth: 22, outcome: "automatic" },
])(
  "compares third with fourth in a three-seat race ($outcome)",
  { timeout: 300_000 },
  ({ player, fourth, outcome }) => {
    const before = setBookkeeping(false);
    try {
      const seed = "21dc54dd-d4b5-4ccc-908b-a7074a9983c2";
      const core = createLifeCore(
        buildPopulation({ seed, placeKey: "2649740", startedAt: "2025-01-20" }),
      );
      openLaws(core);
      openOffices(core, seed, core.date);
      openElections(core);
      openCampaigns(core);
      openParties(core);
      openVoting(core);
      const api = coreAPI(core);
      const race = allContests(api).find(
        (c) =>
          c.family === "municipalOffice" &&
          c.title === "Council member" &&
          atLargeGroup(api, c).length === 3,
      )!;
      const seats = atLargeGroup(api, race);
      const field = electorateRoll(api)
        .filter((v) => v.target === "person")
        .map((v) => v.id)
        .sort()
        .slice(10, 14);
      const me = field[player]!;
      core.playerId = me;
      registerControlledPersonV1(core, me);
      const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
      for (const id of field)
        filings.put({
          id: "test:" + id,
          contestId: seats[0]!.id,
          personId: id,
          platform: [],
          filedOn: core.date,
          filedWith: "clerk",
          status: "on-ballot",
        });
      advanceDate(core, makeIsoDate(race.electionDate));
      const marks = [90, 56, 22, fourth].flatMap((n, i) =>
        Array<string>(n).fill(field[i]!),
      );
      const voters = electorateRoll(api)
        .map((row) => row.id)
        .sort();
      expect(voters.length).toBeGreaterThanOrEqual(marks.length);
      for (const [i, id] of voters.entries())
        castBallot(api, id, seats[0]!.id, marks[i] ?? null);
      const results = seats.map((s) => holdElection(api, s.id));
      const counts = seats.flatMap((s) => recountOf(api, s.id) ?? []);
      const screen = () =>
        electionResults(core, me).find((r) =>
          seats.some((s) => s.id === r.contestId),
        )!;
      const winners = results.map((r) => r.winnerCandidateId);
      if (outcome === "settled") {
        expect(counts).toHaveLength(0);
        expect(new Set(winners)).toEqual(new Set(field.slice(0, 3)));
      } else {
        expect(counts).toHaveLength(1);
        const count = counts[0]!;
        expect(count.base).toBe(marks.length);
        expect(screen()).toMatchObject({ settled: false, winners: [] });
        if (outcome === "offered") {
          expect(count).toMatchObject({
            kind: "requested",
            status: "offered",
            margin: 17,
            leaderId: field[2],
            trailingId: me,
          });
          return;
        }
        expect(count).toMatchObject({
          kind: "automatic",
          status: "open",
          margin: 0,
        });
        expect(new Set([count.leaderId, count.trailingId])).toEqual(
          new Set(field.slice(2)),
        );
        expect(new Set(winners)).toEqual(
          new Set([field[0], field[1], count.leaderId]),
        );
        advanceDate(core, makeIsoDate(count.ends));
        runModuleCalendar(core, api);
        expect(recountOf(api, count.contestId)?.status).toBe("confirmed");
      }
      expect(screen().settled).toBe(true);
      expect(new Set(screen().winners.map((w) => w.id))).toEqual(
        new Set(winners),
      );
    } finally {
      setBookkeeping(before);
    }
  },
);
