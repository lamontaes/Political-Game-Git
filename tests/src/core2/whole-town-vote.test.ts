import { expect, it } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { advanceDate } from "../../../src/core2/calendar";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  allContests,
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
  placesOf,
} from "../../../src/core2/modules/voting";

// A small Luther from the 1,000-seed sample. Only the field, early choices
// and loss of residents are staged. The population draw and count are real.
it(
  "keeps early marks without replacing residents lost from a whole town",
  { timeout: 300_000 },
  () => {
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
      const [a, b] = voters.slice(0, 2).map((v) => v.id);
      const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
      for (const id of [a!, b!])
        filings.put({
          id: "test:" + id,
          contestId: race.id,
          personId: id,
          platform: [],
          filedOn: core.date,
          filedWith: "clerk",
          status: "on-ballot",
        });
      for (const voter of voters.slice(-24))
        api.updatePerson(voter.id, { alive: false });
      castBallot(api, voters[2]!.id, race.id, a!);
      castBallot(api, voters[3]!.id, race.id, b!);
      castBallot(api, voters[4]!.id, race.id, a!);
      advanceDate(core, addDaysText(core.date, 1));
      const today = electorateRoll(api);
      expect(today.length).toBeLessThan(voters.length);
      for (const voter of today)
        if (!voters.slice(2, 5).some((v) => v.id === voter.id))
          castBallot(api, voter.id, race.id, null);
      const result = holdElection(api, race.id);
      expect(placesOf(api, race.id)).toHaveLength(0);
      expect(result.electorate).toBe(today.length);
      expect(result.totals).toEqual({ [a!]: 2, [b!]: 1 });
    } finally {
      setBookkeeping(before);
    }
  },
);
