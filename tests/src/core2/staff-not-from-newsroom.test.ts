/**
 * Officials don't hire the town's reporters as aides. In Hatteras, North
 * Carolina (place 3730100), a small town whose papers and stations each open
 * with one reporter, the officials' staff reviews once took every one of them
 * on 2025-02-24, leaving no one to cover the town. Run past that review, no
 * aide is someone from the opening newsroom, and every town outlet still has
 * its reporter.
 */
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { newsroomHere, outletsHere } from "../../../src/core2/modules/press";
import { STAFF_MODULE_ID } from "../../../src/core2/modules/staff";
import { coreAPI } from "../../../src/core2/state";

it("officials don't hire the town's reporters as aides (Hatteras, NC)", () => {
  setBookkeeping(false);
  try {
    const { core } = buildBenchWorld(
      "staff-not-from-newsroom",
      gameStartDate(),
      {
        twoLevel: true,
        placeKey: "3730100",
      },
    );
    const api = coreAPI(core);
    const newsroom = newsroomHere(api);
    expect(newsroom.size).toBeGreaterThan(0);
    advanceCore(core, makeIsoDate("2025-03-10"));
    const aides = api
      .moduleState(STAFF_MODULE_ID)
      .table("staff")
      .rows()
      .map((row) => (row as unknown as { personId: string }).personId);
    expect(aides.filter((id) => newsroom.has(id))).toEqual([]);
    for (const outlet of outletsHere(api).filter((o) => o.tier !== "national"))
      expect(outlet.reporterIds.length, outlet.id).toBeGreaterThan(0);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);
