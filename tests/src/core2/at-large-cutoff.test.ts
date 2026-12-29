import { expect, it } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  atLargeGroup,
  ballot,
  ELECTIONS_MODULE_ID,
  openElections,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { openCampaigns } from "../../../src/core2/modules/campaigns";
import { openParties } from "../../../src/core2/modules/parties";
import {
  openVoting,
  holdElection,
  beatenRunnerUp,
} from "../../../src/core2/modules/voting";
import type { TieRow } from "../../../src/core2/election-ties";

// Stage only the field. Hold the count directly as in empty-race.test.ts.
// The town, votes, cutoff, legal decision and any new contest are the engine's.
function count(placeKey: string) {
  setBookkeeping(false);
  const seed = "public-group-" + placeKey;
  const core = createLifeCore(
    buildPopulation({
      seed,
      placeKey,
      startedAt: "2025-01-20",
      minimumPeople: 200,
    }),
  );
  openLaws(core);
  openOffices(core, seed, core.date);
  openElections(core);
  openCampaigns(core);
  openParties(core);
  openVoting(core);
  const api = coreAPI(core),
    state = api.moduleState(ELECTIONS_MODULE_ID);
  const contests = state.table("contests");
  const race = (contests.rows() as unknown as ContestRow[])
    .filter((c) => c.family === "municipalOffice")
    .map((c) => atLargeGroup(api, c))
    .find((g) => g.length > 1)!;
  const adults = [...core.people.values()]
    .filter((p) => p.alive && p.birthDate < "1995-01-01")
    .map((p) => p.id)
    .sort();
  const ids = adults.slice(0, race.length + 1);
  for (const seat of race) expect(ballot(api, seat.id)).toHaveLength(0);
  ids.forEach((id, i) =>
    state.table("filings").put({
      id: "test:0:" + id,
      contestId: race[i % race.length]!.id,
      personId: id,
      party: ["Democratic", "Republican", null][i % 3] ?? null,
      platform: [],
      filedOn: core.date,
      filedWith: "clerk",
      status: "on-ballot",
    }),
  );
  const results = race.map((c) => holdElection(api, c.id));
  const totals = results[0]!.totals;
  const ties = race
    .map((c) => state.table("ties").get("tie:" + c.id))
    .filter(Boolean) as unknown as TieRow[];
  const rows = race.map((c) => core.durableLog.get("election-result:" + c.id)!);
  for (const result of results) expect(result.totals).toEqual(totals);
  for (const id of ids)
    expect(rows.filter((r) => r.personIds.includes(id))).toHaveLength(1);
  return { api, race, rows, ids, results, ties, totals, contests };
}

it("keeps both finalists in a real second election when they filed for different seats", () => {
  const { api, race, rows, results, ties, contests, totals } = count("1301808");
  expect(ties).toHaveLength(1);
  const tie = ties[0]!;
  expect(tie.method).toBe("new-election");
  expect(tie.winnerId).toBeNull();
  expect(tie.tied).toHaveLength(2);
  expect(totals[tie.tied[0]!]).toBe(totals[tie.tied[1]!]);
  expect(results.filter((r) => !r.winnerId)).toHaveLength(1);
  for (const row of rows)
    expect(JSON.parse(String(row.facts?.outIds))).toEqual([]);
  const seconds = race
    .map((c) => contests.get(c.id + ":second"))
    .filter(Boolean) as unknown as ContestRow[];
  expect(seconds).toHaveLength(1);
  expect(seconds[0]!.electionDate > tie.date).toBe(true);
  expect(
    ballot(api, seconds[0]!.id)
      .map((f) => f.personId)
      .sort(),
  ).toEqual([...tie.tied].sort());
});

it("keeps the last-place finisher as the only opponent when the cutoff is clear", () => {
  const { rows, results, ties, totals, ids } = count("0155044");
  expect(ties).toHaveLength(0);
  const ranked = ids.sort((a, b) => totals[b]! - totals[a]!);
  const last = ranked.at(-1)!;
  expect(totals[ranked.at(-2)!]!).toBeGreaterThan(totals[last]!);
  expect(results.map((r) => r.winnerId).sort()).toEqual(
    ranked.slice(0, -1).sort(),
  );
  for (const row of rows) {
    expect(JSON.parse(String(row.facts?.outIds))).toEqual([last]);
    expect(beatenRunnerUp(row.facts, String(row.facts?.winnerId))).toEqual({
      id: last,
      votes: totals[last],
    });
  }
});
