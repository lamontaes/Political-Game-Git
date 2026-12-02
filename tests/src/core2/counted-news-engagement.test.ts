/**
 * A counted news group's engagement is the same number whether it is worked
 * out fresh for every member or kept by member: after the opening, and after
 * days that rebuild groups (a birth, a death, a birthday).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { countedNewsGroups } from "../../../src/core2/counted-news-views";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { countedEngagement } from "../../../src/core2/modules/views";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(replay, "counted-news-engagement");
it(`a group's kept engagement equals the fresh read in ${place.name} (${replay})`, () => {
  setBookkeeping(false);
  const core = buildBenchWorld(place.seed, gameStartDate(), {
    placeKey: place.key,
    twoLevel: true,
  }).core;
  const api = coreAPI(core);
  const store = residentsRuntime(core)!.store;
  const fresh = (groupId: string): number | undefined => {
    const group = store.groups.find((g) => g.id === groupId)!;
    let count = 0,
      engagement = 0;
    for (const hix of group.households) {
      const h = store.households[hix]!;
      const weight = store.weightOf(h);
      for (const m of store.countedMembers(h)) {
        const voter = store.factsOf(m);
        if (ageOnDate(voter.birthDate, core.date) < api.parameter("votingAge"))
          continue;
        if (core.people.has(voter.id)) continue;
        count += weight;
        engagement += countedEngagement(api, voter) * weight;
      }
    }
    return count > 0 ? engagement / count : undefined;
  };
  let compared = 0;
  const check = () => {
    const groups = countedNewsGroups(api);
    expect(groups.length).toBeGreaterThan(0);
    for (const group of groups) {
      const expected = fresh(group.id.replace(/^counted-news:/, ""));
      if (expected === undefined) continue;
      expect(group.engagement, `${core.date}: ${group.id}`).toBe(expected);
      compared += 1;
    }
  };
  check();
  const opened = core.date;
  for (const day of [10, 40]) {
    advanceCore(core, addDays(makeIsoDate(opened), day));
    check();
  }
  expect(compared).toBeGreaterThan(0);
}, 600_000);
