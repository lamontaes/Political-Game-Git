/** Opening cash: what a family at a given income keeps in its accounts (SCF 2022's shape). */
import { parameter as p } from "./parameters";
import { dollarsOfPayHours } from "./world-opening-scale";
import scf from "../../data/research/money/scf-transaction-accounts-2022.json" with { type: "json" };

/**
 * The share of a year's income a family keeps in checking, savings and money market accounts, by
 * where its income stands against a year of the nation's average pay: the Survey of Consumer
 * Finances 2022 median held by families that hold such accounts, for each income group
 * (`data/research/money/scf-transaction-accounts-2022.json`), with each group's income read as
 * years of 2022's average pay (calibration only). Between two groups the share is read along a
 * line in the logarithm of that standing; outside them it takes the nearest group's share.
 * `averageYear` is a year of average pay in the world the family lives in.
 */
export function transactionBalanceShare(
  annualPay: number,
  averageYear: number,
): number {
  const calibrationYear =
    p("scfCalibrationAverageHourlyEarnings") * p("annualWorkHours");
  const points = scf.groups.map((group) => ({
    logStanding: Math.log(group.medianFamilyIncome / calibrationYear),
    share: group.medianTransactionAccounts / group.medianFamilyIncome,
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
 * How a family's balance runs against all families' at its head's age: the
 * survey's median for the head's age group over the median for all families
 * (younger heads hold less, heads of 65 to 74 the most). It multiplies the
 * income group's median, taking age and income as separate effects.
 */
export function ageBalanceFactor(headAge: number): number {
  const rows = scf.byAgeOfHead.groups;
  let row = rows[0]!;
  for (const next of rows) if (headAge >= next.fromAge) row = next;
  return row.medianTransactionAccounts / scf.byAgeOfHead.allFamiliesMedian;
}

/**
 * What a family at this income, and with a head of this age when it is known, keeps in its
 * accounts in this world: its income times the share a family at its standing keeps, standing
 * read against this world's own average pay. Every opening cash reads this.
 */
export function medianTransactionBalance(
  annualPay: number,
  world: { seed: string; startedAt: string },
  headAge?: number,
): number {
  const averageYear = dollarsOfPayHours(
    p("annualWorkHours"),
    world.seed,
    world.startedAt,
  );
  return (
    annualPay *
    transactionBalanceShare(annualPay, averageYear) *
    (headAge === undefined ? 1 : ageBalanceFactor(headAge))
  );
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
  /** The household's oldest adult's age, when known. */
  headAge?: number,
): number[] {
  if (adults <= p("zero")) return [];
  const reserve = Math.round(
    draw *
      medianTransactionBalance(
        earnings * Math.max(p("one"), workers),
        { seed, startedAt },
        headAge,
      ) *
      p("minorPerDollar"),
  );
  return Array.from(
    { length: adults },
    (_, n) =>
      Math.floor(reserve / adults) +
      (n < reserve % adults ? p("one") : p("zero")),
  );
}
