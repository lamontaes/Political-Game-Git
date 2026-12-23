/**
 * Rent assistance from a housing budget line. A government whose housing line
 * stands above its Census base pays the extra to as many of the town's
 * renting households as it covers at the average voucher, the households with
 * the least income per member first. The help goes to the landlord, as rental
 * assistance does (24 CFR 982.451): rent already owed first, then up to a month
 * of rent ahead (housing-landlord-help.ts), full and counted households alike. A cut that leaves the
 * line at its base, or too small to cover a household, ends that household's
 * help.
 */
import { appliedOn, lawApplied, lawNoLongerApplies } from "./law-reach/applied";
import {
  budgetToday,
  HOUSING_LINE_KEY,
  housingLineMeasureId,
} from "./law-reach/group-a-money";
import { mechanicRow } from "./law-reach/group-a-reads";
import { townShare } from "./law-reach/group-b-money";
import lawParameters from "./data/laws/reach-group-a-parameters.json" with { type: "json" };
import { BUDGETS_MODULE_ID, governments, lineExtra } from "./modules/budgets";
import {
  payLandlordFor,
  rentersByGroup,
  rentToCover,
} from "./housing-landlord-help";
import { tenants } from "./housing-occupancy";
import { lawChain, lawInForce, LAWS_MODULE_ID } from "./modules/laws";
import { noteLinePaid } from "./budgets-treasury";
import type { CoreAPI, CoreState } from "./types";

export const HOUSING_ASSISTANCE_KEY = HOUSING_LINE_KEY;

/** Pay this month's rent assistance and end it for households no longer covered. */
export function payRentAssistance(
  api: CoreAPI,
  /** The town's median monthly pay (the housing engine's town figures): a stand-in for the area median family income a voucher's limit is measured against, which the game does not keep (see `housingVoucherIncomeLimitShare`). */
  townMedianPayMinor: () => number,
): void {
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return;
  const c = api.state as CoreState;
  const annual = lawParameters.parameters.housingAssistanceAnnualMinor.value;
  const months = api.parameter("macroMonthsPerYear");
  const funded = new Set<string>();
  // The vouchers each household has had this month, from every government: one that
  // got a few cents from its county's line still gets the rest from its town's.
  const had = new Map<string, number>();
  let renters: ReturnType<typeof tenants> | undefined;
  let counted: ReturnType<typeof rentersByGroup> | undefined;
  let referred: ReadonlySet<string> | undefined;
  for (const gov of governments(api)) {
    const budget = budgetToday(api, gov);
    if (!budget) continue;
    // The line above its Census base: this year's amendments and every budget bill the body has passed, which later years' budgets start from.
    const extra = lineExtra(api, gov, budget, "housing");
    // A state's or county's line is shared across all its people: the played
    // town receives the part its own people stand for (1 for the city's own
    // line). ESTIMATED from the population share, as renter households are
    // not recorded for the whole government.
    const share = townShare(api, gov);
    // stopgapId: SG-GOV-rent-help-population-share
    if (share < 1 && extra > 0)
      api.stopgap("SG-GOV-rent-help-population-share");
    let slots = (extra * share) / annual;
    if (!(slots > 0)) continue;
    // The measure that last changed this line is the law the help is paid under.
    const lawId = String(
      mechanicRow(api, housingLineMeasureId(gov.id))?.facts.lawId ?? budget.id,
    );
    renters ??= tenants(api);
    counted ??= rentersByGroup(api, renters);
    referred ??= referredRenters(api);
    // A household an official referred at office hours, with its notice still
    // open, is served first; then the least income per member.
    const ranked = renters
      .filter((t) => t.memberIds.length > 0)
      .sort(
        (a, b) =>
          Number(referred!.has(b.id)) - Number(referred!.has(a.id)) ||
          a.incomeMinor / a.memberIds.length -
            b.incomeMinor / b.memberIds.length ||
          a.id.localeCompare(b.id),
      );
    for (const tenant of ranked) {
      if (slots <= 0) break;
      // A counted household uses one slot per household it stands for; the last one may be served in part.
      const before = had.get(tenant.id) ?? 0;
      const served = Math.min(tenant.weight - before, slots);
      if (served <= 0) continue;
      had.set(tenant.id, before + served);
      slots -= served;
      // The last household may be served in part, full or counted alike.
      const amount =
        (Math.min(annual / months, rentToCover(api, tenant, counted!)) *
          served) /
        tenant.weight;
      const source = {
        tag: "ESTIMATED" as const,
        asOf: c.date,
        citation: `${budget.id}: housing line above its Census base, paid as rent assistance at the average voucher.`,
        estimatedFrom: `HUD Picture of Subsidized Households 2023, average voucher ${annual} a year`,
      };
      const id = `rent-assistance:${tenant.id}:${c.date}:${gov.id}`;
      const paid = payLandlordFor(api, {
        id,
        payerId: gov.organizationId,
        tenant,
        amountMinor: amount,
        source,
      });
      funded.add(tenant.id);
      if (paid > 0)
        lawApplied(api, {
          key: HOUSING_ASSISTANCE_KEY,
          lawId,
          targetId: tenant.id,
          target: tenant.tier === "full" ? "household" : "group",
          count: tenant.weight,
          engine: "housing",
          what: "rent-assistance",
          amountMinor: paid,
        });
    }
  }
  // Households that were helped and are not covered this month.
  for (const row of appliedOn(api, HOUSING_ASSISTANCE_KEY))
    if (!funded.has(row.targetId))
      lawNoLongerApplies(api, HOUSING_ASSISTANCE_KEY, row.targetId);
  payHousingVouchers(api, funded, townMedianPayMinor);
}

/** Households whose open eviction case an official referred at office hours (`referRentNotice`). */
function referredRenters(api: CoreAPI): ReadonlySet<string> {
  const out = new Set<string>();
  for (const row of api
    .moduleState("housing")
    .table("cases")
    .query("byOpen", [true]) as unknown as {
    householdId: string;
    referredBy?: string;
  }[])
    if (row.referredBy) out.add(row.householdId);
  return out;
}

/** The federal question that makes a housing voucher an entitlement. */
export const HOUSING_VOUCHERS_KEY =
  "us-federal-positions:housing.vouchers-for-every-eligible-family";

/**
 * Vouchers for every eligible family: while the federal law is in force, the
 * federal Treasury pays each renting household whose income is at most the
 * very-low-income limit the part of its rent above its own share of income
 * (42 U.S.C. 1437f(o)), full and counted households by the same rule. A
 * household a housing line already helps this month is not paid twice. The
 * money counts against the federal income security line, which carries
 * housing assistance, so the close pays only the rest outside.
 */
function payHousingVouchers(
  api: CoreAPI,
  helped: ReadonlySet<string>,
  median: () => number,
): void {
  const c = api.state as CoreState;
  if (!api.state.modules.has(LAWS_MODULE_ID)) return;
  const law = lawInForce(api, HOUSING_VOUCHERS_KEY);
  const federal = governments(api).find((g) => g.level === "federal");
  const paidTo = new Set<string>();
  if (law.value === 1 && federal) {
    const params = lawParameters.parameters;
    const limit = params.housingVoucherIncomeLimitShare.value;
    const own = params.housingVoucherTenantIncomeShare.value;
    const town = lawChain(api).townPlaceId;
    const lawId = law.governing?.id ?? HOUSING_VOUCHERS_KEY;
    let townMedian: number | undefined;
    const all = tenants(api);
    const counted = rentersByGroup(api, all);
    for (const tenant of all) {
      if (helped.has(tenant.id) || tenant.memberIds.length === 0) continue;
      if (tenant.placeId !== town) continue;
      if (tenant.incomeMinor > (townMedian ??= median()) * limit) continue;
      const amount = Math.floor(
        Math.min(
          tenant.rentMinor,
          Math.max(0, tenant.rentMinor - tenant.incomeMinor * own),
        ),
      );
      if (amount <= 0) continue;
      const source = {
        tag: "ESTIMATED" as const,
        asOf: c.date,
        citation: `${lawId}: a housing voucher for every eligible family pays the rent above the household's own share of income (42 U.S.C. 1437f(o)).`,
        estimatedFrom: `The town's median monthly pay as the area median; the lease's rent as the payment standard.`,
      };
      const id = `housing-voucher:${tenant.id}:${c.date}`;
      const paid = payLandlordFor(api, {
        id,
        payerId: federal.organizationId,
        tenant,
        amountMinor: Math.min(amount, rentToCover(api, tenant, counted)),
        source,
      });
      if (paid <= 0) continue;
      paidTo.add(tenant.id);
      noteLinePaid(api, federal.id, "incomeSecurity", paid);
      lawApplied(api, {
        key: HOUSING_VOUCHERS_KEY,
        lawId,
        targetId: tenant.id,
        target: tenant.tier === "full" ? "household" : "group",
        count: tenant.weight,
        engine: "housing",
        what: "housing-voucher-paid",
        amountMinor: paid,
      });
    }
  }
  for (const row of appliedOn(api, HOUSING_VOUCHERS_KEY))
    if (!paidTo.has(row.targetId))
      lawNoLongerApplies(api, HOUSING_VOUCHERS_KEY, row.targetId);
}
