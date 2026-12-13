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
import {
  COUNTRY_AGE_BANDS,
  COUNTRY_BAND_AGES,
  COUNTRY_BAND_KEYS,
} from "./country-vital";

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
 * Dollars in this world for a figure the game holds against the price index (a basket of goods
 * measured as index points): the same relationship for things priced like goods, not like work.
 */
export function dollarsOfPriceUnits(
  units: number,
  seed: string,
  startedAt: string,
): number {
  return units * worldOpeningScale(seed, startedAt).priceIndex;
}

/** One adult age band of the country tier as the opening reads it. */
export interface OpeningEmploymentBand {
  /** The band's name, `COUNTRY_AGE_BANDS` order. */
  readonly id: string;
  /** The band's first and last age. */
  readonly ages: readonly [number, number];
  /** The band's share of all residents. */
  readonly residentShare: number;
  /** The share of the band at work on the world's first day. */
  readonly employedShare: number;
}

/**
 * Who works on a world's first day, by the country tier's adult age bands: the tier's own rule for
 * how much of a band takes part in work (`countryParticipation`, the rule its months run on) times
 * the share of the labor force this world's own century (`historyMonths`) employs in its opening
 * month. The same rule the tier steps, read at the opening, so the people a town opens with work
 * at the rate the world they live in does (owner, Dec 7, 2026: "Real pay, jobs... come from the
 * world"). Nobody under the tier's first adult band (18) opens with a job.
 */
export function openingEmploymentBands(
  seed: string,
  startedAt: string,
): readonly OpeningEmploymentBand[] {
  // The tier's own rows (`countryRules` reads the same names).
  const p = (name: string) => MACRO_PARAMETERS[name]?.value ?? parameter(name);
  const atWork = 1 - worldOpeningScale(seed, startedAt).unemploymentPct / 100;
  return COUNTRY_AGE_BANDS.map((id, band) => ({
    id,
    ages: COUNTRY_BAND_AGES[band]!,
    residentShare: p(`countryAdultShare${COUNTRY_BAND_KEYS[band]}`),
    employedShare: Math.min(
      1,
      p(`countryParticipation${COUNTRY_BAND_KEYS[band]}`) * atWork,
    ),
  }));
}

/** The opening employment band holding an age, or undefined under the first adult band. */
export function openingEmploymentBand(
  age: number,
  seed: string,
  startedAt: string,
): OpeningEmploymentBand | undefined {
  const band = COUNTRY_BAND_AGES.findIndex(
    ([from, to]) => age >= from && age <= to,
  );
  return band < 0 ? undefined : openingEmploymentBands(seed, startedAt)[band];
}
