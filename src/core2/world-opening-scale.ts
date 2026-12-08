/**
 * What a dollar is worth in a world on its first day: the opening month of its own economy
 * (`historyMonths`, the published series moved by the world's offsets), read before anyone in
 * it exists. A law amount the century set as a share of pay (owner, Dec 7, 2026: "No real
 * figures in my game") is that share of this world's pay, so the minimum wage and pay come from
 * the same economy and neither waits on the other.
 */
import { historyMonths } from "./macro-model";
import { MACRO_PARAMETERS } from "./macro-reads";
import { parameter } from "./parameters";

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
