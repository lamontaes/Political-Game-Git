/**
 * The record a disaster the world makes leaves, and the strengths its damage
 * is sized by (src/core2/data/disasters/damage.json). Shared by the town's
 * disasters engine (modules/disasters.ts) and the rest of the country's
 * (modules/national-events.ts), so both size a disaster by the same rule: the
 * hazard's homes damaged per resident of the places it reached, times how
 * hard it hit each (the county's hazard record for the season and against the
 * other counties', climate.ts `hazardIntensity`), moved by the warming; a damaged home's repairs a share of its value; household aid and
 * the public repair cost per dollar of home damage; and the federal share of
 * that public cost from the law in force. Every amount comes from the world's
 * own residents, homes and laws (owner, Dec 7, 2026: no real figures).
 */
import damageData from "./data/disasters/damage.json" with { type: "json" };
import shockData from "./data/disasters/regional-shock.json" with { type: "json" };
import budgetBases from "../../data/research/money/public-budget-bases.json" with { type: "json" };
import type { CoreAPI } from "./types";
import type { Hazard } from "./modules/climate";

export const NATIONAL_EVENTS_MODULE_ID = "national-events";

/** The hazards a disaster comes from (heat and drought have no hazard record of disasters yet). */
export const DISASTER_HAZARDS = ["flood", "storm", "wildfire"] as const;
export type DisasterHazard = (typeof DISASTER_HAZARDS)[number];

interface Strength {
  readonly value: number;
}
interface HazardDamage {
  readonly damagedHomesPerResident: Strength;
  readonly repairShareOfValue: Strength;
  readonly householdAidPerRepairDollar: Strength;
  readonly publicCostPerRepairDollar: Strength;
  readonly countyShareOfPublicCost: Strength;
  readonly declarationLagDays: Strength;
}

/** A hazard's damage strengths (damage.json). */
export function hazardDamage(hazard: Hazard): HazardDamage | undefined {
  return (damageData.hazards as Record<string, HazardDamage | undefined>)[
    hazard
  ];
}

/** The kind of disaster a hazard makes, in FEMA's incident words ("Severe Storm"), which the words and the cabinet read. */
export function incidentTypeOf(hazard: Hazard): string {
  return (
    (damageData.incidentTypes as Record<string, string | undefined>)[hazard] ??
    ""
  );
}

/** How much of a whole disaster a county's own exposure holds for a disaster begun elsewhere in its state to reach it. */
export const COUNTY_REACH_EXPOSURE: number =
  damageData.countyReachExposure.value;

/** The day of a month (1 to `lastDay`) a build-up of `rate` a month crossed `whole`, having held `before` on the first. */
export function crossingDay(
  before: number,
  rate: number,
  whole: number,
  lastDay: number,
): number {
  if (rate <= 0) return 1;
  // The day the month's even build-up reaches the whole: the first day when
  // it was already there, the last when it gets there only at the month's end.
  const day = Math.ceil(((whole - before) / rate) * lastDay);
  return day < 1 ? 1 : day > lastDay ? lastDay : day;
}

/**
 * The federal share of eligible public repair costs: the statutory share, or
 * the lower one where a law has the states share disaster costs (both from the
 * parameter table; whether the law is in force is the caller's read).
 */
export function federalPublicShare(api: CoreAPI, statesShare: boolean): number {
  return statesShare
    ? api.parameter("disasterFederalShareWhenStatesShare")
    : api.parameter("disasterStatutoryFederalShare");
}

export const STATE_POPULATION = (
  budgetBases as unknown as {
    places: Record<
      string,
      {
        population2024?: number;
        puertoRicoPopulation2025?: number;
        islandAreaPopulation2020?: number;
      }
    >;
  }
).places;

export interface NationalEventRow {
  readonly id: string;
  readonly kind: "disaster";
  /** The day it begins. */
  readonly date: string;
  readonly stateKey: string;
  readonly counties: number;
  readonly incidentType: string;
  /** The world's own number for the disaster, the key to its detail. */
  readonly disasterNumber: number;
  /** The hazard it came from (flood, storm or wildfire). */
  readonly hazard: Hazard;
  /** The counties (FIPS) it reached in the state: those whose own exposure held enough of a disaster. */
  readonly countyCodes: readonly string[];
  /** The people living in those counties, from the world's regions. */
  readonly struckPopulation: number;
  /** The people living in the state, from the world's regions. */
  readonly statePopulation: number;
  /** Homes it damaged: each struck county's residents times the hazard's damage per resident and how hard it hit there (its hazard record), moved by the warming. */
  readonly damagedHomes: number;
  /** What a damaged home was worth in the world the day it began (set that day). */
  readonly homeValueMinor?: number;
}

/**
 * The share of a state's jobs a disaster takes for its recovery: the worst
 * disaster's loss (jobsLossAtWorstShare) scaled in a straight line by the
 * homes the disaster damaged per resident of the struck counties over the
 * damage at which research finds that loss, and by the struck counties' share
 * of the state. Zero where the counties have no residents in the world. The
 * regional economy reads it as a fading offset (`regionalShock`).
 */
export function disasterJobsLossShare(
  api: CoreAPI,
  eventId: string,
): { readonly stateKey: string; readonly share: number } | undefined {
  const row = api
    .moduleState(NATIONAL_EVENTS_MODULE_ID)
    .table("events")
    .get(eventId) as unknown as NationalEventRow | undefined;
  if (!row) return undefined;
  const struck = row.struckPopulation ?? 0;
  const state = row.statePopulation ?? 0;
  if (!(struck > 0) || !(state > 0))
    return { stateKey: row.stateKey, share: 0 };
  const perResident = row.damagedHomes / struck;
  return {
    stateKey: row.stateKey,
    share:
      shockData.jobsLossAtWorstShare.value *
      (perResident / shockData.worstDamagedHomesPerResident.value) *
      (struck / state),
  };
}
