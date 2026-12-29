import { expect, it } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { advanceDate } from "../../../src/core2/calendar";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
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
} from "../../../src/core2/modules/voting";
import { runModuleCalendar } from "../../../src/core2/module-calendar";
import { electionNight } from "../../../src/bench/election-night";
import { ownRace } from "../../../src/bench/results";

// A drawn Luther with three seats. Stage the field and marks only.
// All seats share the totals. Each candidate experiences one result.
it(
  "links a pooled win and loss to their own records through the next morning",
  { timeout: 300_000 },
  () => {
    const previous = setBookkeeping(false);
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
      const first = allContests(api).find(
        (c) =>
          c.family === "municipalOffice" && atLargeGroup(api, c).length === 3,
      )!;
      const group = atLargeGroup(api, first);
      const roll = electorateRoll(api);
      const candidates = roll.slice(0, 5).map((v) => v.id);
      const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
      candidates.forEach((id, i) =>
        filings.put({
          id: "test:" + id,
          contestId: group[i % group.length]!.id,
          personId: id,
          platform: [],
          filedOn: core.date,
          filedWith: "clerk",
          status: "on-ballot",
        }),
      );
      const day = makeIsoDate(first.electionDate);
      advanceDate(core, day);
      for (const [i, v] of roll.entries()) {
        const slot = i % 10;
        castBallot(
          api,
          v.id,
          first.id,
          candidates[slot < 4 ? 0 : slot < 7 ? 1 : slot < 9 ? 2 : 3]!,
        );
      }
      const results = group.map((c) => holdElection(api, c.id));
      const winners = results.map((r) => r.winnerId);
      expect(new Set(winners).size).toBe(3);
      expect(winners).not.toContain(null);
      for (const at of [day, addDays(day, 1)]) {
        advanceDate(core, at);
        for (const id of candidates) {
          const own = ownRace(core, id)!;
          const night = electionNight(core, id)!;
          const record = core.durableLog.get(night.recordId)!;
          expect(night.recordId).toBe(own.recordId);
          expect(night.contestId).toBe(own.contestId);
          expect(record.personIds).toContain(id);
          expect(
            api.knows(id, `event:${night.recordId}:experienced`)?.learnedAt,
          ).toBe(day);
          expect(night.mine?.won).toBe(winners.includes(id));
          if (night.mine?.won) expect(record.facts?.winnerId).toBe(id);
          else expect(JSON.parse(record.facts!.outIds!)).toContain(id);
        }
        const observer = roll.at(-1)!.id;
        expect(electionNight(core, observer)?.mine).toBeNull();
        expect(
          api.knows(
            observer,
            `event:election-result:${group[0]!.id}:experienced`,
          ),
        ).toBeUndefined();
      }
      advanceDate(core, addDays(day, 2));
      expect(electionNight(core, candidates[0]!)).toBeNull();
      advanceDate(core, makeIsoDate(results[0]!.takesOffice!));
      runModuleCalendar(core, api);
      group.forEach((seat, i) => {
        const holder = whoHolds(api, seat.seatId)!;
        expect(holder.personId).toBe(winners[i]);
        expect(holder.term?.startDate).toBe(results[i]!.takesOffice);
      });
    } finally {
      setBookkeeping(previous);
    }
  },
);
