/** Opening cash: what a family at a given income keeps in its accounts, by the country tier's own rule. */
import { parameter as p } from "./parameters";
import { dollarsOfPayHours } from "./world-opening-scale";
import countryRows from "./data/country/parameters.json" with { type: "json" };

const COUNTRY = countryRows as unknown as Record<string, { value: number }>;
const FIFTHS = [1, 2, 3, 4, 5] as const;

/**
 * The share of a year's income a family keeps on hand, by where its income
 * stands against a year of this world's average pay: the country tier's own
 * rule for each income fifth (`countryCashMonthsFifth*` months of income kept
 * as cash, at `countryPayRelativeFifth*` times the average pay), the same rule
 * the tier opens and runs its households by. Between two fifths the share is
 * read along a line in the logarithm of that standing; outside them it takes
 * the nearest fifth's share. `averageYear` is a year of average pay in the
 * world the family lives in.
 */
export function transactionBalanceShare(
  annualPay: number,
  averageYear: number,
): number {
  const points = FIFTHS.map((fifth) => ({
    logStanding: Math.log(COUNTRY[`countryPayRelativeFifth${fifth}`]!.value),
    share:
      COUNTRY[`countryCashMonthsFifth${fifth}`]!.value / p("monthsPerYear"),
  }));
  const first = points[0]!;
  const last = points.at(-1)!;
  if (annualPay <= 0 || averageYear <= 0) return 0;
  const logStanding = Math.log(annualPay / averageYear);
  if (logStanding <= first.logStanding) return first.share;
  if (logStanding >= last.logStanding) return last.share;
  const upper = points.findIndex((point) => point.logStanding >= logStanding);
  const low = points[upper - 1]!;
  const high = points[upper]!;
  const along =
    (logStanding - low.logStanding) / (high.logStanding - low.logStanding);
  return low.share + along * (high.share - low.share);
}

/**
 * What a family at this income keeps in its accounts in this world: its
 * income times the share a family at its standing keeps, standing read against
 * this world's own average pay. Every opening cash reads this.
 */
export function medianTransactionBalance(
  annualPay: number,
  world: { seed: string; startedAt: string },
): number {
  const averageYear = dollarsOfPayHours(
    p("annualWorkHours"),
    world.seed,
    world.startedAt,
  );
  return annualPay * transactionBalanceShare(annualPay, averageYear);
}

/**
 * A household's opening cash shared among its adults: the median balance at
 * its pay times its own savings draw, its workers times the place's earnings, where a household with no
 * recorded worker keeps that of one earner. The county's sampled households
 * and the relatives placed around the town open by this one rule. Returns
 * each adult's share in cents, in the order given.
 */
export function householdOpeningCash(
  earnings: number,
  workers: number,
  adults: number,
  seed: string,
  startedAt: string,
  /** The household's own savings draw against the median (`householdBalanceDraw`, household-balance-draw.ts). */
  draw: number,
): number[] {
  if (adults <= p("zero")) return [];
  const reserve = Math.round(
    draw *
      medianTransactionBalance(earnings * Math.max(p("one"), workers), {
        seed,
        startedAt,
      }) *
      p("minorPerDollar"),
  );
  return Array.from(
    { length: adults },
    (_, n) =>
      Math.floor(reserve / adults) +
      (n < reserve % adults ? p("one") : p("zero")),
  );
}
