import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import worldBase from "../../../src/core2/data/budgets/world-base.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import { budgetView, lineName } from "../../../src/bench/budget";
import { buildBenchWorld } from "../../../src/bench/world";

// Pinned (Nov 16, trial batch). Before, the seed came at run time from
// process.env GOLDEN_PATH_SEED or randomBytes, so the places it drew changed
// every run. The fixed seed below draws Bodcaw, Arkansas (0507450) first for
// "budget-line-names".
// Limit: the slowest case took 14 s, run two files at a time (Nov 16,
// Train 6d12556a); each case's limit is about twice that, 30 s.
const seed = "pin-budget-line-names";
const place = drawPlace(seed, "budget-line-names");

it("draws its pinned place from the fixed seed", () => {
  expect(drawPlace(seed, "budget-line-names")).toMatchObject({
    key: "0507450",
    name: "Bodcaw, Arkansas",
  });
});

describe("every budget line has the name its source table gives it", () => {
  it("lists any line key the world's base writes with no name", () => {
    // The lines a law's tax writes (src/core2/budget-world-base.ts), and every
    // other revenue and spending line each level's row in world-base.json keeps.
    const keys = new Set<string>([
      "individualIncomeTax",
      "payrollTaxes",
      "generalSalesTax",
      "propertyTax",
      "corporateIncomeTax",
    ]);
    for (const row of Object.values(
      worldBase.levels as Record<
        string,
        {
          otherRevenueShareOfWages: Record<string, number>;
          spendingMix: Record<string, number>;
        }
      >,
    ))
      for (const key of [
        ...Object.keys(row.otherRevenueShareOfWages),
        ...Object.keys(row.spendingMix),
      ])
        keys.add(key);
    expect([...keys].filter((key) => !lineName(key))).toEqual([]);
  });
  it(`names every line the screen shows for the town (${place.name}, seed ${seed})`, () => {
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const view = budgetView(world.core, world.playerId!);
    const shown = view.governments.flatMap((gov) => [
      ...(gov.latest?.revenue ?? []),
      ...(gov.latest?.spending ?? []),
    ]);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.filter((row) => !row.name).map((row) => row.line)).toEqual([]);
  }, 30_000);
});
