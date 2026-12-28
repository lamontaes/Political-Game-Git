// The figures the approved drawing shows and the game already keeps (Dec 28): the town's
// unemployment rate, pay, earnings, employers' jobs and businesses, and the state's money
// and people. In a drawn town on day one, read from the records.
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { lawChain } from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";
import { metricsView } from "../../../src/bench/metrics";
import { metricsRows } from "../../support/metrics-rows";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

it(`Metrics shows the town's rate as a percent and the state's money and people, seed ${seed}`, () => {
  setBookkeeping(false);
  try {
    const place = drawPlace(seed, "metrics-kept-figures");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    // The first monthly row is written after the opening days.
    advanceCore(core, "2025-01-21" as never);
    const view = metricsView(core, lawChain(coreAPI(core)).townPlaceId);
    const city = new Map(metricsRows(view, "city").map((r) => [r.key, r]));
    const atWork = city.get("employed")!.now;
    const looking = city.get("seekers")!.now;
    expect(atWork + looking, where).toBeGreaterThan(0);
    expect(city.get("unemployment")!.now, where).toBeCloseTo(
      (100 * looking) / (atWork + looking),
      6,
    );
    for (const key of ["employerJobs", "typicalPay", "businesses"])
      expect(city.get(key)?.now, `${where}: ${key}`).toBeGreaterThan(0);
    const state = new Map(metricsRows(view, "state").map((r) => [r.key, r]));
    for (const key of ["statePeople", "revenue", "spending"])
      expect(state.get(key)?.now, `${where}: ${key}`).toBeGreaterThan(0);
  } finally {
    setBookkeeping(true);
  }
}, 400_000);
