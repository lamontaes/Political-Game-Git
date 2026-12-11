/**
 * An island area's state government carries its residents as this world's
 * century made them (its towns summed, `stateTownsSummary`; owner, Dec 7,
 * 2026: "Every number comes from the world's own simulation, run from
 * 1925"), and group B shares a budget line's change to the town by them.
 * Played world, an island place drawn from the five by a seed nobody chose.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  residentsOf,
  townShare,
} from "../../../src/core2/law-reach/group-b-money";
import { governments } from "../../../src/core2/modules/budgets";
import { coreAPI } from "../../../src/core2/state";
import { stateTownsSummary } from "../../../src/core2/town-century";

const ISLANDS = ["US-AS", "US-GU", "US-MP", "US-PR", "US-VI"];
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

function drawIsland() {
  for (let n = 0; n < 5000; n += 1) {
    const place = drawPlace(`${seed}:${n}`, "territory-residents");
    if (ISLANDS.includes(place.state)) return place;
  }
  throw new Error("no island place drawn");
}

it(`every island area has people in the world's century (seed ${seed})`, () => {
  for (const key of ISLANDS)
    expect(stateTownsSummary(key, seed)?.population ?? 0, key).toBeGreaterThan(
      0,
    );
});

it(`the state government of an island place carries its residents (seed ${seed})`, () => {
  const place = drawIsland();
  const where = `${place.name} (${place.key}), seed ${seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const state = governments(api).find((g) => g.level === "state")!;
  const expected = stateTownsSummary(state.id, api.state.seed)!.population;
  expect(expected, where).toBeGreaterThan(0);
  expect(state.residents, where).toBe(expected);
  expect(residentsOf(api, state), where).toBe(expected);
  const share = townShare(api, state);
  expect(share, where).toBeGreaterThan(0);
  expect(share, where).toBeLessThanOrEqual(1);
}, 600_000);
