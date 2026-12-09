/**
 * How far the law's indexed tax amounts have moved since their dollar year
 * (pool item money-tax-brackets-and-benefits-not-indexed-to-prices). A law
 * row that says it is indexed (`terms.indexed`: every income tax a world
 * opens with, in its opening year's dollars) has its brackets, standard
 * deduction or wage base raised once a year, each January, by the rise in
 * prices or in average pay since January of its dollar year, as the statutes
 * do (26 U.S.C. 1(f), 42 U.S.C. 430). Read from the economy's own months
 * (the macro module's `months` table), so the town and the country tier move
 * by the same index. Only forward: in or before the dollar year the amounts
 * stand as written.
 */
import type { CoreAPI, CoreState } from "./types";
import { macroMonthAt } from "./macro-reads";

/** What an indexed amount moves with. */
export type TaxIndexBy = "prices" | "wages";

/** The factor an amount written in `dollarYear` is raised by this year. */
export type TaxIndex = (by: TaxIndexBy, dollarYear: number) => number;

interface MonthRow {
  readonly priceIndex?: number;
  readonly hourlyEarnings?: number;
}

/** The economy's index reader for the law in force today, or none where the world keeps no economy. `monthOf` reads a month the economy has made; the outlook passes its own months, still unlived. */
export function taxIndexOf(
  api: CoreAPI,
  date: string = api.state.date,
  monthOf: (month: string) => MonthRow | undefined = (month) =>
    macroMonthAt(api, month),
): TaxIndex | undefined {
  if (!(api.state as CoreState).modules.has("macro")) return undefined;
  const year = Number(date.slice(0, 4));
  return (by, dollarYear) => {
    if (!(year > dollarYear)) return 1;
    // stopgapId: SG-WORLD-tax-index-january
    const at = (y: number) => monthOf(`${y}-01`);
    const field = by === "prices" ? "priceIndex" : "hourlyEarnings";
    const now = at(year)?.[field];
    const then = at(dollarYear)?.[field];
    return now && then && now > 0 && then > 0 ? now / then : 1;
  };
}

/**
 * How far this world's own prices or pay have moved since the year it opened,
 * for a threshold written in the opening year's dollars: exactly 1 through the
 * opening year and in a world with no economy, then January's reading over
 * the opening January. Read once per pass by whoever holds the threshold.
 */
export function sinceOpeningIndex(
  api: CoreAPI,
  by: TaxIndexBy,
  date: string = api.state.date,
): number {
  const index = taxIndexOf(api, date);
  if (!index) return 1;
  return index(by, Number(api.state.startedAt.slice(0, 4)));
}
