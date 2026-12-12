/**
 * Opening cash: what a household holds in its accounts on the world's first
 * day, from its own pay and its own living cost in this world. Every household
 * holds a cushion of its own outflows (`moneyBufferDays` of its living cost,
 * the rule a household with no pay already opened by), and a household whose
 * pay is more than its living cost also holds what the month in hand leaves:
 * the world opens with the month's pay paid and its cost not yet spent. What
 * earlier months left is not counted yet (pool item
 * world-opening-savings-read-from-household-record: savings carried from the
 * household's own past). Its living cost is the one household-cost.ts charges
 * it in play, so the balance moves with this world's pay and prices.
 */
import { parameter as p } from "./parameters";
import { householdDailyCostMinor } from "./household-cost";

/** The household the balance is for, when the caller knows it. */
export interface OpeningHousehold {
  /** People in it, when its cost is not given (one when neither is). */
  readonly size?: number;
  /** Its own living cost a day in minor units, as the engines charge it in play. */
  readonly dailyCostMinor?: number;
}

/**
 * What a household with this pay in a year (dollars) keeps in its accounts in
 * this world, in dollars: its cushion of days of living cost, plus its monthly
 * pay less its monthly living cost, when that is more than nothing (the month
 * in hand). Its living cost is the one the caller
 * charges it in play; with none given, this world's everyday basket for a
 * household of its size (`householdDailyCostMinor`, no shelter), whose prices
 * are this world's own. Every opening cash reads this.
 */
export function medianTransactionBalance(
  annualPay: number,
  world: { seed: string; startedAt: string },
  household: OpeningHousehold = {},
): number {
  const pay = Math.max(annualPay, p("zero"));
  const dailyCost =
    household.dailyCostMinor ??
    householdDailyCostMinor({
      seed: world.seed,
      startedAt: world.startedAt,
      size: household.size ?? p("one"),
      rent: null,
      parameter: p,
    });
  const dailyCostUsd = dailyCost / p("minorPerDollar");
  const cushion = dailyCostUsd * p("moneyBufferDays");
  const surplus =
    pay / p("monthsPerYear") -
    (dailyCostUsd * p("daysPerMeanYear")) / p("monthsPerYear");
  return surplus > p("zero") ? cushion + surplus : cushion;
}

/**
 * A household's opening cash shared among its adults: its cushion and what
 * its pay leaves over its living cost, times its own savings draw, its workers times
 * the place's earnings, where a household with no recorded worker keeps that
 * of one earner. The county's sampled households and the relatives placed
 * around the town open by this one rule. Returns each adult's share in cents,
 * in the order given.
 */
export function householdOpeningCash(
  earnings: number,
  workers: number,
  adults: number,
  seed: string,
  startedAt: string,
  /** The household's own savings draw against the balance (`householdBalanceDraw`, household-balance-draw.ts). */
  draw: number,
  /** The household's size and, when it has one, its own living cost. */
  household: OpeningHousehold = {},
): number[] {
  if (adults <= p("zero")) return [];
  const reserve = Math.round(
    draw *
      medianTransactionBalance(
        earnings * Math.max(p("one"), workers),
        { seed, startedAt },
        household,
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
