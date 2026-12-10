/**
 * A place's fair market rents and income limits in this world, and the
 * bedrooms a household leases. Read by the opening, births and the shelter
 * stand-in. The rents and limits are this world's own: the nation's
 * relationship between what a lease and a family's income are worth and what
 * an hour of work pays (HUD FY2025 over the national average hourly earnings,
 * src/core2/data/housing/parameters.json `housingFairRent*PayHours`), times
 * this world's own pay on its first day (owner, Dec 7, 2026: "No real figures
 * in my game"). No published area's rent is read.
 */
import { stopgap } from "./stopgaps";
import { dollarsOfPayHours } from "./world-opening-scale";
import housingParameters from "./data/housing/parameters.json" with { type: "json" };
import type { EntityId } from "./kernel/brands";

const HOUSING_ROWS = housingParameters as unknown as Record<
  string,
  { value: number }
>;

// ─── Fair market rents ──────────────────────────────────────────────────

export interface HudRentRow {
  /** Fair market rent, dollars a month, efficiency through four bedrooms. */
  readonly rents: readonly [number, number, number, number, number];
  /** Very low (50%) income limit for a family of four, dollars a year. */
  readonly veryLow4: number;
  /** Low (80%) income limit for a family of four, dollars a year. */
  readonly low4: number;
  /** What the row stands for; kept out of player text. */
  readonly area: string;
}

/** Where the rents' relationship comes from, for a record's citation. */
export const FAIR_RENT_SOURCE =
  "src/core2/data/housing/parameters.json housingFairRent*PayHours and housing*IncomeLimitPayHours (HUD FY2025 fair market rents and income limits over the national average hourly pay: relationships, times this world's own opening pay)";

const BEDROOM_KEYS = [
  "housingFairRentStudioPayHours",
  "housingFairRentOneBedroomPayHours",
  "housingFairRentTwoBedroomPayHours",
  "housingFairRentThreeBedroomPayHours",
  "housingFairRentFourBedroomPayHours",
] as const;

const rows = new Map<string, HudRentRow>();

/** This world's rents and income limits: the nation's relationships times its opening pay. */
function worldRow(seed: string, startedAt: string): HudRentRow {
  const key = `${seed}|${startedAt}`;
  let row = rows.get(key);
  if (!row) {
    const dollars = (hours: number) =>
      Math.round(dollarsOfPayHours(hours, seed, startedAt));
    row = {
      area: "world",
      rents: BEDROOM_KEYS.map((name) =>
        dollars(HOUSING_ROWS[name]!.value),
      ) as unknown as HudRentRow["rents"],
      veryLow4: dollars(HOUSING_ROWS.housingVeryLowIncomeLimitPayHours!.value),
      low4: dollars(HOUSING_ROWS.housingLowIncomeLimitPayHours!.value),
    };
    rows.set(key, row);
  }
  return row;
}

/** A state's fair market rents in this world. */
export function hudStateRentRow(
  _stateKey: string,
  seed: string,
  startedAt: string,
): HudRentRow {
  // stopgapId: SG-WORLD-housing-fair-rent-national
  stopgap("SG-WORLD-housing-fair-rent-national");
  return worldRow(seed, startedAt);
}

/** A place's fair market rents and income limits in this world. */
export function hudRentRowFor(
  _jurisdictionId: EntityId,
  seed: string,
  startedAt: string,
): HudRentRow {
  // stopgapId: SG-WORLD-housing-fair-rent-national
  stopgap("SG-WORLD-housing-fair-rent-national");
  return worldRow(seed, startedAt);
}

/**
 * Representative occupancy rule for a first lease, not measured unit geometry.
 * Preserve the existing two-people-per-bedroom rule and HUD table's 0–4 range.
 * Once recorded, the home's bedrooms survive later leases and renewals.
 */
export function bedroomsForHousehold(people: number): number {
  if (!Number.isSafeInteger(people) || people < 1)
    throw new Error("First lease requires recorded household members");
  return people === 1 ? 0 : Math.min(4, Math.ceil(people / 2));
}
