/**
 * A Puerto Rico municipio has a budget (Nation, Nov 9): before, the territory
 * had only a state row, so a municipio's budget was $0 in and out (Toa Alta,
 * found by the Screens ten-place sweep). Its opening budget is now the world's
 * own (owner, Dec 7, 2026: no real figures in the game): the taxes in force on
 * the world's wage bill for the residents it governs, so each line sits within
 * the world's draw around its residents times what one resident's line comes
 * to, and it still has a budget a year on.
 * A municipio drawn from the island's by a seed nobody chose.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { openLaws } from "../../../src/core2/modules/laws";
import {
  budgetsOf,
  governments,
  openBudgets,
  worldBaseLinesPerResident,
} from "../../../src/core2/modules/budgets";

const START = "2026-01-05";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

function drawMunicipio() {
  for (let n = 0; n < 5000; n += 1) {
    const place = drawPlace(`${seed}:${n}`, "pr-municipio-budget");
    if (place.state === "US-PR") return place;
  }
  throw new Error(`no Puerto Rico place drawn (seed ${seed})`);
}

const sum = (lines: Readonly<Record<string, number>>) =>
  Object.values(lines).reduce((n, v) => n + v, 0);

describe("a Puerto Rico municipio's budget", () => {
  it(`opens around its residents times a resident's world-base lines, and keeps revenue and spending a year on (seed ${seed})`, () => {
    const place = drawMunicipio();
    const where = `${place.name} (${place.key}), seed ${seed}`;
    const core = createLifeCore(
      buildPopulation({
        seed: place.seed,
        placeKey: place.key,
        startedAt: START,
        minimumPeople: 30,
      }),
    );
    openLaws(core);
    openBudgets(core);
    const api = coreAPI(core);
    const town = governments(api).find((g) => g.base === "county-whole");
    expect(town, `${where}: the municipio's government`).toBeDefined();
    expect(town!.residents, where).toBeGreaterThan(0);
    const opening = [...budgetsOf(api, town!.id)].sort(
      (a, b) => a.fiscalYear - b.fiscalYear,
    )[0]!;
    // One resident's lines under the law in force on the opening day, times the residents it
    // governs: each line of the opening sits within this world's draw around that base.
    const one = worldBaseLinesPerResident(api, "county-whole", "US-PR");
    const spread = api.parameter("budgetWorldLineSpreadShare");
    for (const side of ["revenueMinor", "spendingMinor"] as const) {
      expect(
        sum(opening[side]),
        `${where}: ${opening.id} ${side}`,
      ).toBeGreaterThan(0);
      expect(
        Object.keys(opening[side]).sort(),
        `${where}: ${side} lines`,
      ).toEqual(Object.keys(one[side]).sort());
      for (const [line, perResident] of Object.entries(one[side])) {
        const base = perResident * town!.residents;
        expect(
          Math.abs(opening[side][line]! - base),
          `${where}: ${opening.id} ${side} ${line} against ${town!.residents} residents times ${perResident}`,
        ).toBeLessThanOrEqual(spread * base + town!.residents);
      }
    }
    expect(Object.keys(opening.spendingMinor).length, where).toBeGreaterThan(5);

    advanceCore(core, "2027-07-02");
    const latest = [...budgetsOf(api, town!.id)].sort(
      (a, b) => b.fiscalYear - a.fiscalYear,
    )[0]!;
    expect(
      sum(latest.revenueMinor),
      `${where}: ${latest.id} revenue`,
    ).toBeGreaterThan(0);
    expect(
      sum(latest.spendingMinor),
      `${where}: ${latest.id} spending`,
    ).toBeGreaterThan(0);
    const dollars = (minor: number) =>
      (minor / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
    process.stdout.write(
      `PR municipio budget: ${where}; ${opening.id}: revenue USD ${dollars(sum(opening.revenueMinor))} for ${town!.residents} residents; ${latest.id}: revenue USD ${dollars(sum(latest.revenueMinor))}, spending USD ${dollars(sum(latest.spendingMinor))}\n`,
    );
  }, 300_000);
});
