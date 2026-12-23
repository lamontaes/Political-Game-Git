/**
 * The order the player's home pays in (owner, Dec 23, 2026): food and medicine
 * first, then the rent or the mortgage, then everything else. Which parts of
 * the everyday basket come first is data (housing.json, `playerHome`). The
 * game has no power bill of its own to put with them: the rent stands for a
 * rent with its utilities. For every other home each of these answers zero.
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

const daysTo = (core: CoreState, at: string): number =>
  Math.max(0, daysBetween(makeIsoDate(core.date), makeIsoDate(at)));

/** The first of next month, when the month's living costs fall due. */
function nextFirst(core: CoreState): string {
  const [year, month] = core.date.split("-").map(Number) as [number, number];
  return month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

/** What the rent must leave behind: next month's food and medicine, less the pay due in before then. */
export function essentialsAheadMinor(
  core: CoreState,
  householdId: string,
): number {
  const month = essentialsMinor(core, householdId);
  if (!month) return 0;
  const pay = dailyPay(core, core.households.get(householdId)!.memberIds);
  return Math.max(0, month - pay * daysTo(core, nextFirst(core)));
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
