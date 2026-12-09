import {
  censusRegionOf,
  censusRegionStates,
  type CensusRegion,
} from "./census-regions";
import basket from "../data/living-costs/basket.json" with { type: "json" };
import { dollarsOfPriceUnits } from "../world-opening-scale";

/**
 * Where the everyday basket's relationships come from: what a household of
 * each size spends on each retained category, in points of the price index
 * (data/living-costs/basket.json). Actual housing, vehicle purchases and
 * tuition are settled by their own writers. Public transit, health premiums
 * and medical services await separate bindings.
 */
export const LIVING_COSTS_SOURCE =
  "src/core2/data/living-costs/basket.json (BLS Consumer Expenditure Survey 2024 by household size, over the CPI-U: a relationship, never a dollar figure)";
export type LivingCostsRegion = CensusRegion | "national";
export type LivingCostsSize = "1" | "2" | "3" | "4" | "5plus";

/** When the survey the basket's relationships were measured from was published. */
export const REPRESENTATIVE_LIVING_COSTS = {
  source: LIVING_COSTS_SOURCE,
  sourceYear: 2024,
  // A637 reports December 2025; month-end is a conservative availability cutoff.
  sourceAvailableBy: "2025-12-31",
} as const;

const CATEGORIES = basket.categories as unknown as Readonly<
  Record<
    string,
    {
      readonly label: string;
      readonly annualPriceUnitsBySize: Readonly<
        Record<LivingCostsSize, number>
      >;
    }
  >
>;

/**
 * What a household of this size pays for everyday living in this world: each
 * category's spending in points of the price index (the Consumer Expenditure
 * Survey's relationship) times this world's own price index on its first day
 * (owner, Dec 7, 2026: "No real figures in my game"). Includes children;
 * five or more people read the survey's last column.
 */
export function worldMonthlyHouseholdLivingCosts(
  seed: string,
  startedAt: string,
  householdSize: number,
) {
  if (!Number.isSafeInteger(householdSize) || householdSize < 1)
    throw new Error(
      "Living-cost household size must be a positive whole count",
    );
  const size = (
    householdSize >= 5 ? "5plus" : String(householdSize)
  ) as LivingCostsSize;
  const categories = Object.entries(CATEGORIES).map(([key, row]) => ({
    key,
    label: row.label,
    /** Dollars a year in this world. */
    annualMeanUsd: dollarsOfPriceUnits(
      row.annualPriceUnitsBySize[size],
      seed,
      startedAt,
    ),
  }));
  return {
    householdSize,
    sizeColumn: size,
    monthlyMinor: Math.round(
      (categories.reduce((sum, row) => sum + row.annualMeanUsd, 0) * 100) / 12,
    ),
    categories,
  };
}

let supportedStates: ReadonlySet<string> | undefined;
/** Territories have no CES regional column; they read as the nation. */
export function livingCostsRegionForState(
  stateKey: string | null,
): LivingCostsRegion {
  const state = stateKey?.startsWith("US-") ? stateKey.slice(3) : stateKey;
  return state && (supportedStates ??= new Set(censusRegionStates())).has(state)
    ? censusRegionOf(state)
    : "national";
}
