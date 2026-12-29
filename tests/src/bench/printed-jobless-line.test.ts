import { describe, expect, it } from "vitest";
import { metricsView } from "../../../src/bench/metrics";
import { metricsRows } from "../../support/metrics-rows";
import { wordPrintedStory } from "../../../src/bench/archive-words";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";

const SEED = "599e6f66e9c1d25a";
const MONTHS = ["2025-02", "2025-03", "2025-04", "2025-05", "2025-06"];

describe("the jobless count on Metrics", () => {
  it("keeps each month's one jobless count (Washington, Kansas)", () => {
    const world = buildBenchWorld(SEED, gameStartDate(), { twoLevel: true });
    const { core, placeId } = world;
    const api = coreAPI(core);
    const where = `${world.place.displayName} (seed ${SEED})`;
    expect(world.place.displayName).toBe("Washington, Kansas");
    advanceCore(core, "2025-06-05" as never);

    const months = api.moduleState("world-metrics").table("months");
    let told = 0;
    let lastLooking = 0;
    for (const month of MONTHS) {
      const record = core.durableLog.get(
        `outcome-web.month:${placeId}:${month}` as never,
      ) as { id: string; date: string; topic: string } | undefined;
      expect(record, `${where}: ${month}'s conditions record`).toBeTruthy();
      // The month row the story read: the day before the web's record.
      const row = months.get(`metrics:${placeId}:${month}-02`) as unknown as
        { unemployed: number } | undefined;
      expect(row, `${where}: ${month}'s month row`).toBeTruthy();
      expect(Number.isInteger(row!.unemployed), where).toBe(true);
      expect(row!.unemployed, where).toBeGreaterThanOrEqual(0);
      told++;
      lastLooking = row!.unemployed;
    }
    expect(told, where).toBe(MONTHS.length);
    // The latest month's same count on the Metrics tab.
    const june = months.get(`metrics:${placeId}:2025-06-02`) as unknown as {
      unemployed: number;
    };
    const tab = metricsRows(metricsView(core, placeId), "city").find(
      (r) => r.key === "seekers",
    );
    expect(tab?.now, where).toBe(june.unemployed);
    expect(lastLooking, where).toBeGreaterThan(1);
  }, 150_000);
});
