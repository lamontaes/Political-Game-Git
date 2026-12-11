/**
 * Owners' mortgages at the opening, from each household's own money. An
 * owner bought its home the year its own pay, set aside at the buying
 * engine's pace since it came of age, first covered the down payment
 * (`boughtYearOf`); it still owes while that loan's 30-year term runs and its
 * cash does not cover what is left. The loan is the price then (today's
 * value moved back by this world's price level), the down payment for a
 * first or repeat buyer and this world's own rate that year. No published
 * share of owners with a mortgage, or of when owners moved in, sets any of
 * it (owner, Dec 7, 2026: "No real figures in my game"). The town bank holds
 * loans up to what its capital carries; the rest are held outside the town.
 * Each is a monthly payment to its holder: a standing bill for a full
 * household, a residents flow for counted ones.
 */
import housingData from "./data/housing/housing.json" with { type: "json" };
import type { FinanceContractInput } from "./modules/finance";
import type { MacroParameter } from "./macro-model";
import type { ResidentFlowInput } from "./residents";
import { DAYS_PER_YEAR } from "./household-income";
import { economyMonthBefore, pastPriceRatio } from "./housing-price-path";
import { stopgap } from "./stopgaps";
import type { IsoDate, Source } from "./types";

const DATA = housingData.mortgage;

/**
 * What a household sets aside toward a down payment in a year on `incomeMinor`
 * a day: the buying engine's own pace, at which a household on the town's
 * median pay covers a first-time buyer's down payment at the first-time
 * buyer's median age. Who owns on day one and the year each owner bought
 * both read it.
 */
export function downPaymentSavedPerYear(
  incomeMinor: number,
  p: MacroParameter,
): number {
  const pace =
    (DATA.downPayment.firstTime * p("housingHomeValuePerIncome")) /
    (p("housingFirstTimeBuyerMedianAge") - p("housingOwnerMinimumAge"));
  return incomeMinor * DAYS_PER_YEAR * pace;
}

/**
 * The year an owner bought its home: its coming of age plus the years its
 * own pay, set aside at the buying engine's pace (the same pace that decides
 * who owns on day one), takes to cover the down payment on the home its
 * income stands for. Never later than the year before the opening and never
 * before it came of age.
 */
export function boughtYearOf(
  owner: {
    readonly oldest: number;
    readonly valueMinor: number;
    readonly incomeMinor: number;
  },
  year: number,
  p: MacroParameter,
): number {
  const adult = owner.oldest + p("housingOwnerMinimumAge");
  const perYear = downPaymentSavedPerYear(owner.incomeMinor, p);
  const years =
    perYear > 0
      ? (owner.valueMinor * DATA.downPayment.firstTime) / perYear
      : Number.POSITIVE_INFINITY;
  return Math.max(adult, Math.min(year - 1, Math.round(adult + years)));
}

export const MORTGAGE_PREFIX = "mortgage:";
export const MORTGAGE_TERMS_KEY = "housingMortgages";
export const countedMortgageFlowId = (placeId: string, holderId: string) =>
  `${MORTGAGE_PREFIX}residents:${placeId}:${holderId}`;
/** A filled-in household's own flow for a loan held outside the town (`releaseResidentHousehold`). */
export const ownMortgageFlowId = (
  placeId: string,
  holderId: string,
  householdId: string,
) => `${countedMortgageFlowId(placeId, holderId)}:${householdId}`;

export interface MortgageOwner {
  id: string;
  counted: boolean;
  memberIds: readonly string[];
  payerIds: readonly string[];
  /** Oldest member's birth year. */
  oldest: number;
  /** Household cash at the opening. */
  liquidMinor: number;
  /** Household pay, cents a day. */
  incomeMinor: number;
  /** Today's value of the home. */
  valueMinor: number;
}

export interface MortgageTerms {
  householdId: string;
  holderId: string;
  boughtYear: number;
  rate: number;
  originalMinor: number;
  balanceMinor: number;
  paymentMinor: number;
  monthsLeft: number;
}

/** What is left of a loan after `paid` monthly payments. */
function balanceAfter(
  principal: number,
  monthlyRate: number,
  months: number,
  paid: number,
): number {
  if (monthlyRate <= 0) return principal * (1 - paid / months);
  const g = (1 + monthlyRate) ** paid,
    n = (1 + monthlyRate) ** months;
  return (principal * (n - g)) / (n - 1);
}

/**
 * The loan a household took when it bought its home in `boughtYear`, as it
 * stands at `startedAt`: the price then (today's value moved back by the
 * world's price level), the down payment for a first or repeat buyer,
 * the rate that year and the payments made since. Undefined once paid off.
 * The opening's mortgages and the housing history's restated ones (a full
 * owner who moved in after the drawn year) are both this one formula.
 */
export function mortgageFrom(
  owner: { readonly oldest: number; readonly valueMinor: number },
  boughtYear: number,
  at: {
    readonly usps: string;
    readonly startedAt: string;
    readonly seed: string;
    readonly p: MacroParameter;
  },
):
  | {
      rate: number;
      down: number;
      original: number;
      payment: number;
      balance: number;
      paid: number;
    }
  | undefined {
  const { p } = at;
  const year = Number(at.startedAt.slice(0, "YYYY".length));
  const months = p("macroMonthsPerYear"),
    termMonths = p("housingMortgageTermYears") * months;
  const paid = (year - boughtYear) * months;
  if (paid >= termMonths) return undefined;
  const down =
    boughtYear - owner.oldest < p("housingFirstTimeBuyerMedianAge")
      ? DATA.downPayment.firstTime
      : DATA.downPayment.repeat;
  // What the home cost then: today's value moved back by this world's price level.
  const price =
    owner.valueMinor *
    pastPriceRatio(at, at.startedAt, `${boughtYear}-07-01`, p);
  const original = price * (1 - down);
  const rate =
    economyMonthBefore(`${boughtYear}-06`, at, p).ratePct / p("macroHundred");
  const r = rate / months;
  const payment = Math.round(
    r > 0
      ? (original * r) / (1 - (1 + r) ** -termMonths)
      : original / termMonths,
  );
  const balance = Math.round(balanceAfter(original, r, termMonths, paid));
  if (payment <= 0 || balance <= 0) return undefined;
  return { rate, down, original, payment, balance, paid };
}

export function openingMortgages(input: {
  owners: readonly MortgageOwner[];
  startedAt: IsoDate;
  dueAt: IsoDate;
  bankId: string;
  /** The state, for its prices. */
  usps: string;
  /** The world's seed, for its prices. */
  seed: string;
  /** What the town bank's capital lets it hold. */
  bankRoomMinor: number;
  /** Holders outside the town; without one the town bank holds every loan. */
  outsideId?: string;
  account?: { accountId: string; placeId: string };
  placeId: string;
  p: MacroParameter;
  source: Source;
}): {
  contracts: FinanceContractInput[];
  flows: ResidentFlowInput[];
  terms: MortgageTerms[];
  /** The year every owner bought its home, mortgaged or not. */
  boughtYears: Record<string, number>;
} {
  const { owners, p } = input;
  const year = Number(input.startedAt.slice(0, "YYYY".length));
  const months = p("macroMonthsPerYear"),
    termMonths = p("housingMortgageTermYears") * months;
  const bought = new Map<string, number>(
    owners.map((owner) => [owner.id, boughtYearOf(owner, year, p)]),
  );
  stopgap("SG-WORLD-housing-mortgage-history");
  const contracts: FinanceContractInput[] = [],
    flows: ResidentFlowInput[] = [],
    terms: MortgageTerms[] = [],
    counted = new Map<string, Record<string, number>>();
  let room = input.bankRoomMinor;
  for (const owner of owners) {
    if (owner.valueMinor <= 0) continue;
    const boughtYear = bought.get(owner.id)!;
    const loan = mortgageFrom(owner, boughtYear, input);
    // Paid off: the term has run, or the household's cash covers what is left.
    if (!loan || owner.liquidMinor >= loan.balance) continue;
    const { rate, down, original, payment, balance, paid } = loan;
    const id = `${MORTGAGE_PREFIX}${owner.id}`;
    // A full household's standing bill can only pay a recorded local account, so the bank holds those loans.
    const holderId =
      !input.outsideId || !owner.counted || balance <= room
        ? input.bankId
        : input.outsideId;
    if (holderId === input.bankId) room -= balance;
    terms.push({
      householdId: owner.id,
      holderId,
      boughtYear,
      rate,
      originalMinor: Math.round(original),
      balanceMinor: balance,
      paymentMinor: payment,
      monthsLeft: termMonths - paid,
    });
    const source: Source = {
      ...input.source,
      estimatedFrom: `Bought in ${boughtYear} at ${(rate * 100).toFixed(2)}% for 30 years with ${(down * 100).toFixed(0)}% down; ${termMonths - paid} payments left.`,
    };
    if (!owner.counted)
      contracts.push({
        id,
        householdId: owner.id,
        payerIds: [...owner.payerIds],
        payeeId: holderId,
        kind: "household-purchase",
        amountMinor: payment,
        dueAt: input.dueAt,
        periodMonths: 1,
        accruesArrears: true,
        source,
      });
    else if (input.account) {
      const parts = counted.get(holderId) ?? {};
      parts[id] = payment;
      counted.set(holderId, parts);
    }
  }
  // The wider population's mortgages are one monthly flow per place and holder, by household (as its purchases are).
  for (const [holderId, parts] of [...counted].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const total = Object.values(parts).reduce((n, value) => n + value, 0);
    if (!input.account || total <= 0) continue;
    flows.push({
      id: countedMortgageFlowId(input.placeId, holderId),
      kind: "purchase",
      financeKind: "household.mortgage",
      payerId: input.account.accountId,
      payeeId: holderId,
      residentsId: input.account.accountId,
      placeId: input.placeId,
      amountMinor: total,
      firstAt: input.dueAt,
      cadence: { kind: "months", every: 1, day: 1 },
      salesReceipt: false,
      marketAdjusted: false,
      amountByContract: parts,
      source: input.source,
    });
  }
  return { contracts, flows, terms, boughtYears: Object.fromEntries(bought) };
}
