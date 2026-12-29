import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import {
  filingsOfPerson,
  playerContests,
} from "../../../src/core2/modules/elections";
import { activeRace } from "../../../src/director/pages/world/race";
it("a household page cannot treat another candidate’s contest as the player's race in Sherrodsville", () => {
  setBookkeeping(false);
  const { core, playerId } = buildBenchWorld("scan-25", gameStartDate(), {
    twoLevel: true,
    placeKey: "3972242",
  });
  const api = coreAPI(core);
  const contests = playerContests(api);
  expect(contests.length).toBeGreaterThan(0);
  for (const date of [core.date, "2025-11-04"]) {
    if (date > core.date) advanceCore(core, date);
    expect(filingsOfPerson(api, playerId!)).toEqual([]);
    for (const c of contests)
      expect(
        activeRace({
          core,
          playerId: playerId!,
          contestId: c.id,
          at: { date: core.date, minuteOfDay: 1230, outing: false },
          byPhone: false,
        }),
      ).toBeUndefined();
  }
}, 900_000);
