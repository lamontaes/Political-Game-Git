/**
 * What a dollar is worth in a world on its first day: the opening month of its own economy
 * (`historyMonths`, the end of the world's own century from 1925), read before anyone in
 * it exists. A law amount the century set as a share of pay (owner, Dec 7, 2026: "No real
 * figures in my game") is that share of this world's pay, so the minimum wage and pay come from
 * the same economy and neither waits on the other.
 */
import { historyMonths } from "./macro-model";
import { default as macroParameters } from "./data/macro/parameters.json";
import { default as countryParameters } from "./data/country/parameters.json";
import { parameter, type Parameter } from "./parameters";

/** The macro tables' parameters, read here as `MACRO_PARAMETERS` (macro-reads.ts) reads them, so this file loads without the economy's front door. */
const MACRO_PARAMETERS = {
  ...macroParameters,
  ...countryParameters,
} as unknown as Readonly<Record<string, Parameter>>;

export interface WorldOpeningScale {
  /** Average hourly earnings in the opening month, dollars. */
  readonly hourlyEarnings: number;
  /** The price index in the opening month. */
  readonly priceIndex: number;
  /** A worker's paid hours in a year, which turn hourly pay into a year's pay. */
  readonly hoursPerYear: number;
  /** Payroll jobs in the opening month, thousands. */
  readonly payrollJobsThousands: number;
  /** Average hourly earnings in each month up to the opening, oldest first: what the world paid before it opened. */
  readonly hourlyEarningsByMonth: readonly number[];
  /** The unemployment rate in the opening month, percent. */
  readonly unemploymentPct: number;
}

const kept = new Map<string, WorldOpeningScale>();

export function worldOpeningScale(
  seed: string,
  startedAt: string,
): WorldOpeningScale {
  const key = `${seed}|${startedAt}`;
  let scale = kept.get(key);
  if (!scale) {
    // The macro tables first, then the core's own (the same lookup a world's parameters make).
    const p = (name: string) =>
      MACRO_PARAMETERS[name]?.value ?? parameter(name);
    const months = historyMonths(startedAt, seed, p);
    const opening = months.at(-1);
    if (!opening) throw new Error(`No opening month for ${startedAt}`);
    scale = {
      hourlyEarnings: opening.hourlyEarnings,
      priceIndex: opening.priceIndex,
      hoursPerYear: p("countryHoursPerYear"),
      payrollJobsThousands: opening.payrollJobsThousands,
      hourlyEarningsByMonth: months.map((m) => m.hourlyEarnings),
      unemploymentPct: opening.unemploymentPct,
    };
    kept.set(key, scale);
  }
  return scale;
}

/** The world's average hourly earnings `years` before its opening month, or its earliest month when it has none that old. */
export function worldHourlyEarningsBefore(
  seed: string,
  startedAt: string,
  years: number,
): number {
  const months = worldOpeningScale(seed, startedAt).hourlyEarningsByMonth;
  return months[Math.max(0, months.length - 1 - years * 12)]!;
}

/**
 * Dollars in this world for a figure the game holds as hours of the nation's average pay: what a
 * thing pays or costs against what an hour of work pays, the one relationship a published dollar
 * figure is allowed to give (owner, Nov 16: "Stop pegging things to real numbers"; Dec 7: "Real
 * data was only calibration for the math and relationships"). The level is this world's own pay on
 * its first day, so every wage, rent, balance and book a town opens with comes from the same
 * economy the century ran.
 */
export function dollarsOfPayHours(
  hours: number,
  seed: string,
  startedAt: string,
): number {
  return hours * worldOpeningScale(seed, startedAt).hourlyEarnings;
}

/**
 * Dollars in this world for a figure the game holds in points of the price index (a basket of
 * goods measured as index points when it was surveyed). A point is turned into hours of the
 * nation's average pay by the one relationship the survey month gives (`payHoursPerPricePoint`,
 * what a point of prices cost in hours of work then), and those hours into dollars at this
 * world's own pay on its first day. The world's own price index is not the scale: it runs from 100
 * in 1925, so a point of the published index is not a point of the world's.
 */
export function dollarsOfPriceUnits(
  units: number,
  seed: string,
  startedAt: string,
): number {
  return dollarsOfPayHours(
    units * parameter("payHoursPerPricePoint"),
    seed,
    startedAt,
  );
}

/**
 * How many more or fewer people of an age work in this world than in the calibration year: the
 * share of the labor force this world employs on its first day against the share employed when the
 * age pattern was measured. A band's employed share is the measured age pattern times this, so who
 * works at the opening follows the world's own economy, not the published year.
 */
export function worldEmploymentFactor(seed: string, startedAt: string): number {
  const measured = parameter("employmentCalibrationUnemploymentPct");
  const worldUnemployment = worldOpeningScale(seed, startedAt).unemploymentPct;
  return (100 - worldUnemployment) / (100 - measured);
}
