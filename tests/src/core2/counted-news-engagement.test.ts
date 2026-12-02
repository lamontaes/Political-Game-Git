/**
 * A counted member's kept engagement is the number worked out fresh: read back
 * after days that rebuild groups (a birth, a death, a birthday) and after a
 * restore, for every counted member of a drawn place.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  countedNewsGroups,
  engagementOfMember,
} from "../../../src/core2/counted-news-views";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { countedEngagement } from "../../../src/core2/modules/views";
import { restoreWorld, snapshotWorld } from "../../../src/core2/snapshot";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(replay, "counted-news-engagement");
it(`a member's kept engagement equals the fresh read in ${place.name} (${replay})`, () => {
  setBookkeeping(false);
  const core = buildBenchWorld(place.seed, gameStartDate(), {
    placeKey: place.key,
    twoLevel: true,
  }).core;
  const api = coreAPI(core);
  const store = () => residentsRuntime(core as CoreState)!.store;
  let compared = 0;
  const check = () => {
    // The news desk reads every group, which keeps each counted member's value.
    expect(countedNewsGroups(api).length).toBeGreaterThan(0);
    const s = store();
    for (let m = 0; m < s.memberCount; m++) {
      const voter = s.factsOf(m);
      expect(
        engagementOfMember(api, s, m, voter),
        `${core.date}: ${voter.id}`,
      ).toBe(countedEngagement(api, voter));
      compared += 1;
    }
  };
  check();
  const opened = core.date;
  for (const day of [10, 40]) {
    advanceCore(core, addDays(makeIsoDate(opened), day));
    check();
  }
  // A restore drops what was kept; every member reads back the same.
  const saved = snapshotWorld(core);
  advanceCore(core, addDays(makeIsoDate(opened), 70));
  check();
  restoreWorld(core, saved);
  check();
  expect(compared).toBeGreaterThan(0);
}, 600_000);
