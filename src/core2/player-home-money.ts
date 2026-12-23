/**
 * The order the player's home pays in (the CTO's brief, Dec 23, 2026): what
 * food and medicine cost first, then the rent or the mortgage, then everything
 * else. Which parts of the everyday basket come first is data (housing.json,
 * `playerHome`). The game has no power bill to put with them, and a home's
 * living costs don't record which part bought food, so what comes first is an
 * amount of money (stopgap SG-WORLD-player-home-food-is-an-amount). For every
 * other home each of these answers zero.
 */
import housingData from "./data/housing/housing.json" with { type: "json" };
import { daysBetween, makeIsoDate } from "./kernel/dates";
import { isPlayerHomeBill, playerHomeId } from "./player-home";
import { worldMonthlyHouseholdLivingCosts } from "./reference/living-costs-data";
import type { CoreState } from "./types";

const FIRST: ReadonlySet<string> = new Set(
  housingData.playerHome.basketPaidBeforeHome,
);

/** The members' current daily pay, from their open jobs. */
export function dailyPay(
  core: CoreState,
  memberIds: readonly string[],
): number {
  let pay = 0;
  for (const id of memberIds) {
    const job = core.jobs.get(core.people.get(id)?.jobId ?? "");
    if (job && job.endsAt === undefined) pay += job.wageDailyMinor;
  }
  return pay;
}

/** The player's home's food and medicine for a month; none for any other home. */
export function essentialsMinor(core: CoreState, householdId: string): number {
  if (householdId !== playerHomeId(core)) return 0;
  const people = core.households
    .get(householdId)!
    .memberIds.filter((id) => core.people.get(id)?.alive).length;
  if (!people) return 0;
  const usd = worldMonthlyHouseholdLivingCosts(
    core.seed,
    core.startedAt,
    people,
  )
    .categories.filter((row) => FIRST.has(row.key))
    .reduce((n, row) => n + row.annualMeanUsd, 0);
  return Math.round((usd * 100) / 12);
}

/** The part of this month's food and medicine the home hasn't spent on living yet. */
export function essentialsUnspentMinor(
  core: CoreState,
  householdId: string,
): number {
  const month = essentialsMinor(core, householdId);
  if (!month) return 0;
  const now = core.date.slice(0, 7);
  const plan = core.finance.livingPlans.get(householdId);
  const outside = core.households.get(householdId)!.outsideLivingPaid;
  const spent =
    (plan?.lastAt?.slice(0, 7) === now ? plan.lastPaidMinor : 0) +
    (outside?.month === now ? outside.minor : 0);
  return Math.max(0, month - spent);
}

/**
 * The player's home always eats: what its food and medicine cost in the month
 * of its last shopping day beyond what it had to spend. It counts as eaten,
 * nobody is owed it, and the shops' books show only what they were paid.
 */
export function fedMinor(core: CoreState, householdId: string): number {
  const plan = core.finance.livingPlans.get(householdId);
  if (!plan?.lastAt) return 0;
  const outside = core.households.get(householdId)?.outsideLivingPaid;
  const spent =
    plan.lastPaidMinor +
    (outside?.month === plan.lastAt.slice(0, 7) ? outside.minor : 0);
  return Math.max(0, essentialsMinor(core, householdId) - spent);
}

const daysTo = (core: CoreState, at: string): number =>
  Math.max(0, daysBetween(makeIsoDate(core.date), makeIsoDate(at)));

/** The first of next month, when the month's living costs fall due. */
function nextFirst(core: CoreState): string {
  const [year, month] = core.date.split("-").map(Number) as [number, number];
  return month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

/** This month's food and medicine, while the home still has a day to buy them on: today, when the rent falls due the same day. */
function essentialsDueMinor(core: CoreState, householdId: string): number {
  const plan = core.finance.livingPlans.get(householdId);
  const outside = core.households.get(householdId)!.outsideLivingPaid;
  const stillToBuy =
    (plan !== undefined && plan.dueAt < nextFirst(core)) ||
    outside?.month !== core.date.slice(0, 7);
  return stillToBuy ? essentialsUnspentMinor(core, householdId) : 0;
}

/**
 * What the rent must leave behind: this month's food and medicine if they
 * aren't bought yet, and next month's, less the pay due in before then.
 */
export function essentialsAheadMinor(
  core: CoreState,
  householdId: string,
): number {
  const month = essentialsMinor(core, householdId);
  if (!month) return 0;
  const pay = dailyPay(core, core.households.get(householdId)!.memberIds);
  return (
    essentialsDueMinor(core, householdId) +
    Math.max(0, month - pay * daysTo(core, nextFirst(core)))
  );
}

/**
 * What the player's home keeps back from everything that comes after the rent:
 * its next rent or mortgage and next month's food and medicine, all month
 * long, less the pay that comes in by then.
 */
export function heldForPlayerHome(
  core: CoreState,
  householdId: string,
): number {
  if (householdId !== playerHomeId(core)) return 0;
  const pay = dailyPay(core, core.households.get(householdId)!.memberIds);
  let bills = 0,
    byDueDay = 0;
  for (const id of core.finance.obligationsByHousehold.get(householdId) ?? []) {
    const row = core.finance.contracts.get(id);
    if (!row || row.endedAt || !isPlayerHomeBill(core, row)) continue;
    bills += row.amountMinor;
    byDueDay += Math.max(0, row.amountMinor - pay * daysTo(core, row.dueAt));
  }
  return Math.max(
    byDueDay,
    bills +
      essentialsMinor(core, householdId) -
      pay * daysTo(core, nextFirst(core)),
  );
}
