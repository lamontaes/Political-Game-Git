/**
 * Losing an owned home (owner, Oct 14, 2026: "whatever happens if you don't
 * pay your house"). A mortgage behind past the federal 120 days (Regulation
 * X) goes to foreclosure under the state's law from data (judicial or
 * nonjudicial, its notice and sale timeline, any redemption period). The
 * household can still catch up before the sale. At the sale an outside buyer
 * pays the home's value less the foreclosure discount. The lender takes what
 * it is owed from that, its books carrying any shortfall as a loss, and the
 * household keeps any surplus. After the redemption period the household is
 * removed, and goes where its records take it, as after an eviction.
 *
 * Counted owners default by the same rule times their count: their group's
 * housing arrears say how many of the group's owners are behind, the ones
 * with the least income first. A removed counted owner stays counted without
 * a home, as an evicted counted renter does.
 */
import { townOutsideOf } from "./opening-outside-market";
import { addDays, makeIsoDate } from "./kernel/dates";
import foreclosureData from "./data/housing/foreclosure.json" with { type: "json" };
import { stopgap } from "./stopgaps";
import { transferCash } from "./budgets-treasury";
import { endFlowPart, endResidentFlow } from "./resident-flows";
import { ownMortgageFlowId } from "./housing-mortgages";
import { householdIncome, residentsRuntime } from "./residents-reads";
import { leaveCountedHome } from "./housing-homeless";
import { formerHome } from "./housing-former-home";
import { homeValueToday } from "./housing-price-level";
import { listHome } from "./housing-writes";
import type { ModuleRow } from "./module-data";
import type { CoreAPI, CoreState } from "./types";

const HOUSING = "housing";
const table = (api: CoreAPI, name: string) =>
  api.moduleState(HOUSING).table(name);
const core = (api: CoreAPI) => api.state as CoreState;

interface StateSteps {
  readonly process: string;
  readonly noticeOfDefaultDays: number | null;
  readonly saleNoticeDays: number | null;
  readonly typicalDaysToComplete: number | null;
  readonly redemptionDaysAfterSale: number | null;
  readonly statute: string;
  readonly confidence: string;
}

const DATA = foreclosureData as unknown as {
  federalDelinquencyDays: number;
  nationalTypicalDaysToComplete: number;
  places: Record<string, StateSteps>;
};

/**
 * The typical days from first filing to sale for each foreclosure process: the
 * median of the places whose own average is published (ATTOM, Q2 2026), so a
 * place without one takes its process's median, not the nation's, which a few
 * slow judicial places pull up.
 */
const PROCESS_TYPICAL_DAYS = (() => {
  const by = new Map<string, number[]>();
  for (const row of Object.values(DATA.places))
    if (row.typicalDaysToComplete !== null)
      by.set(row.process, [
        ...(by.get(row.process) ?? []),
        row.typicalDaysToComplete,
      ]);
  return new Map(
    [...by].map(([process, days]) => {
      const sorted = [...days].sort((a, b) => a - b);
      const mid = sorted.length >> 1;
      // Whole days.
      return [
        process,
        Math.round(
          sorted.length % 2
            ? sorted[mid]!
            : (sorted[mid - 1]! + sorted[mid]!) / 2,
        ),
      ] as const;
    }),
  );
})();

/** A mortgage the housing engine holds. */
export interface MortgageRow {
  readonly id: string;
  readonly householdId: string;
  readonly holderId: string;
  readonly balanceMinor: number;
  readonly paymentMinor: number;
  readonly monthsLeft: number;
  /** Consecutive months paid nothing toward principal. */
  readonly missedMonths?: number;
  readonly foreclosedAt?: string;
  /** The home went on the market (housing-sale.ts): no more monthly payments; the sale pays it off. */
  readonly listedAt?: string;
}

/** The state's steps, with the days from first filing to sale. */
export function foreclosureSteps(usps: string): StateSteps & {
  daysToSale: number;
  redemptionDays: number;
} {
  const row = DATA.places[usps];
  // stopgapId: SG-WORLD-housing-foreclosure-steps
  if (!row || row.confidence !== "high")
    stopgap("SG-WORLD-housing-foreclosure-steps");
  const statutory =
    (row?.noticeOfDefaultDays ?? 0) + (row?.saleNoticeDays ?? 0);
  return {
    process: row?.process ?? "judicial",
    noticeOfDefaultDays: row?.noticeOfDefaultDays ?? null,
    saleNoticeDays: row?.saleNoticeDays ?? null,
    typicalDaysToComplete: row?.typicalDaysToComplete ?? null,
    redemptionDaysAfterSale: row?.redemptionDaysAfterSale ?? null,
    statute: row?.statute ?? "",
    confidence: row?.confidence ?? "low",
    // Sales follow the state's average time from first filing to sale; the
    // median of its process where none is published, the nation's only for a
    // process no place has an average for (the statute's notices are the floor).
    daysToSale: Math.max(
      1,
      statutory,
      row?.typicalDaysToComplete ??
        PROCESS_TYPICAL_DAYS.get(row?.process ?? "judicial") ??
        DATA.nationalTypicalDaysToComplete,
    ),
    redemptionDays: Math.max(0, row?.redemptionDaysAfterSale ?? 0),
  };
}

/**
 * The counted owners behind on their mortgage this month: each group's
 * housing arrears over its owners' payments, least income first.
 */
export function countedOwnersBehind(api: CoreAPI): Set<string> {
  const rt = residentsRuntime(core(api));
  const behind = new Set<string>();
  if (!rt) return behind;
  const payment = new Map<string, number>();
  for (const row of table(api, "mortgages").rows() as unknown as MortgageRow[])
    // A mortgage on a home for sale is paid off from the sale, not month by month.
    if (!row.foreclosedAt && !row.listedAt && row.monthsLeft > 0)
      payment.set(row.householdId, row.paymentMinor);
  const byGroup = new Map<
    number,
    { id: string; payment: number; income: number }[]
  >();
  for (const h of rt.store.liveHouseholds()) {
    if (h.gone || h.tenure !== "mortgage") continue;
    const pay = payment.get(h.id);
    if (!pay) continue;
    const list = byGroup.get(h.group) ?? [];
    list.push({ id: h.id, payment: pay, income: householdIncome(rt, h) });
    byGroup.set(h.group, list);
  }
  for (const [group, list] of byGroup) {
    let arrears = rt.arrears.get(group) ?? 0;
    for (const h of [...list].sort(
      (a, b) => a.income - b.income || a.id.localeCompare(b.id),
    )) {
      if (arrears <= 0) break;
      behind.add(h.id);
      arrears -= h.payment;
    }
  }
  return behind;
}

/**
 * Mortgages behind past the federal delinquency period go to foreclosure:
 * the lender files and the sale is set by the state's timeline. Returns the
 * cases opened, for the housing engine to schedule.
 */
export function startForeclosures(
  api: CoreAPI,
  usps: string,
): { caseId: string; saleAt: string }[] {
  const c = core(api);
  const daysPerMonth =
    api.parameter("jobsDaysPerYear") / api.parameter("macroMonthsPerYear");
  const months = Math.ceil(DATA.federalDelinquencyDays / daysPerMonth);
  const steps = foreclosureSteps(usps);
  const opened: { caseId: string; saleAt: string }[] = [];
  for (const row of table(
    api,
    "mortgages",
  ).rows() as unknown as MortgageRow[]) {
    if (row.foreclosedAt || (row.missedMonths ?? 0) <= months) continue;
    if (
      table(api, "foreclosures").query("openByMortgage", [row.id, true]).length
    )
      continue;
    const caseId = `foreclosure:${row.id}:${c.date}`;
    const saleAt = addDays(makeIsoDate(c.date), steps.daysToSale);
    table(api, "foreclosures").put({
      id: caseId,
      mortgageId: row.id,
      householdId: row.householdId,
      holderId: row.holderId,
      // Counted while its household is: a full household may pay a loan held
      // outside the town as a flow of its own, with no contract.
      counted: !!residentsRuntime(c)?.store.liveHousehold(row.householdId),
      open: true,
      stage: "filed",
      filedAt: c.date,
      saleAt,
      missedMonthsAtFiling: row.missedMonths ?? 0,
      balanceAtFilingMinor: row.balanceMinor,
      law: steps,
    } as unknown as ModuleRow);
    opened.push({ caseId, saleAt });
  }
  return opened;
}

/** The place a home's household lives in, full or counted, and how many households its record stands for. */
function homePlace(
  c: CoreState,
  householdId: string,
): { placeId: string; weight: number } | undefined {
  const full = c.households.get(householdId);
  if (full) return { placeId: full.placeId, weight: 1 };
  const store = residentsRuntime(c)?.store;
  const at = store?.householdOf.get(householdId);
  const counted = at === undefined ? undefined : store!.households[at];
  return counted
    ? { placeId: counted.placeId, weight: store!.weightOf(counted) }
    : undefined;
}

/** What the home brings at a foreclosure sale: its value today by the one value rule, at the sale's share. */
function salePrice(api: CoreAPI, householdId: string, caseId: string): number {
  const dwelling = table(api, "dwellings").get(`dwelling:${householdId}`) as
    { valueMinor?: number; priceLevel?: number } | undefined;
  const at = homePlace(core(api), householdId);
  const value = at
    ? homeValueToday(
        api,
        at.placeId,
        dwelling?.valueMinor ?? 0,
        dwelling?.priceLevel,
      )
    : (dwelling?.valueMinor ?? 0);
  // The home goes to market this month, for sale until a buyer takes it.
  // The outside market bought it at auction; it is then for sale from that buyer.
  const auction =
    at && townOutsideOf(core(api).organizations.values(), at.placeId);
  if (at && auction)
    listHome(api, at.placeId, at.weight, caseId, auction.id, {
      valueMinor: dwelling?.valueMinor ?? 0,
      ...(dwelling?.priceLevel !== undefined
        ? { priceLevel: dwelling.priceLevel }
        : {}),
    });
  return Math.round(value * api.parameter("housingForeclosureSaleShare"));
}

/**
 * The sale date: a household caught up (its payments current again) keeps
 * the home; otherwise the home is sold, the lender is paid from the sale and
 * writes off the rest, and removal follows the redemption period. Returns
 * the removal date, or null when the case ended.
 */
export function foreclosureSale(api: CoreAPI, caseId: string): string | null {
  const c = core(api);
  const row = table(api, "foreclosures").get(caseId) as unknown as {
    id: string;
    mortgageId: string;
    householdId: string;
    holderId: string;
    counted: boolean;
    open: boolean;
    [key: string]: unknown;
  };
  if (!row?.open) return null;
  const mortgage = table(api, "mortgages").get(row.mortgageId) as unknown as
    MortgageRow | undefined;
  if (!mortgage) return null;
  if ((mortgage.missedMonths ?? 0) === 0) {
    table(api, "foreclosures").put({
      ...row,
      open: false,
      stage: "reinstated",
      closedAt: c.date,
    } as unknown as ModuleRow);
    return null;
  }
  const price = salePrice(api, row.householdId, caseId);
  const owed = mortgage.balanceMinor;
  // The town's outside market stands for the buyer at the sale.
  const buyer = townOutsideOf(
    c.organizations.values(),
    c.households.get(row.householdId)?.placeId,
  );
  const source = {
    tag: "ESTIMATED" as const,
    asOf: c.date,
    citation: String(
      (row.law as { statute?: string } | undefined)?.statute ||
        "State foreclosure law (data/research/housing/foreclosure-steps-2026.json).",
    ),
    estimatedFrom: `Foreclosure sale of ${row.householdId}'s home after ${mortgage.missedMonths} missed months.`,
  };
  let toLender = 0;
  let surplus = 0;
  if (buyer && price > 0) {
    // The outside market that buys the home can also hold its mortgage:
    // paying itself moves no cash, and the loan is settled all the same.
    toLender =
      row.holderId === buyer.id
        ? Math.min(price, owed)
        : transferCash(
            api,
            `foreclosure-sale:${caseId}`,
            buyer.id,
            row.holderId,
            Math.min(price, owed),
            source,
          );
    if (price > owed && !row.counted) {
      const first = c.households.get(row.householdId)?.memberIds[0];
      if (first)
        surplus = transferCash(
          api,
          `foreclosure-surplus:${caseId}`,
          buyer.id,
          first,
          price - owed,
          source,
        );
    }
  }
  const loss = Math.max(0, owed - toLender);
  table(api, "mortgages").put({
    ...mortgage,
    balanceMinor: 0,
    monthsLeft: 0,
    foreclosedAt: c.date,
  } as unknown as ModuleRow);
  // The lender's books carry what the sale didn't cover: its capital (the credit engine's
  // equity) counts the mortgage's balance, now zero, against only the cash recovered.
  const redemption = Number(
    (row.law as { redemptionDays?: number } | undefined)?.redemptionDays ?? 0,
  );
  const removalAt = addDays(makeIsoDate(c.date), Math.max(1, redemption));
  table(api, "foreclosures").put({
    ...row,
    stage: "sold",
    soldAt: c.date,
    salePriceMinor: price,
    owedAtSaleMinor: owed,
    recoveredMinor: toLender,
    surplusMinor: surplus,
    lossMinor: loss,
    removalAt,
  } as unknown as ModuleRow);
  return removalAt;
}

/**
 * Removal after the sale: the mortgage bill or flow ends (it was settled at
 * the sale), the home is no longer the household's, and a counted household
 * stays counted without a home (`leaveCountedHome`). Returns whether there is
 * a household to place.
 */
export function foreclosureRemoval(api: CoreAPI, caseId: string): boolean {
  const c = core(api);
  const row = table(api, "foreclosures").get(caseId) as unknown as {
    id: string;
    mortgageId: string;
    householdId: string;
    counted: boolean;
    open: boolean;
    [key: string]: unknown;
  };
  if (!row?.open) return false;
  if (c.finance.contracts.has(row.mortgageId)) {
    if (!c.finance.contracts.get(row.mortgageId)!.endedAt)
      api.endStandingContract(row.mortgageId);
  } else {
    const merged = [...(residentsRuntime(c)?.flows.values() ?? [])].find(
      (flow) => flow.amountByContract?.[row.mortgageId] !== undefined,
    );
    if (merged) endFlowPart(c, merged.id, row.mortgageId);
    // A full household's own flow to a lender outside the town ends with the loan.
    const placeId = c.households.get(row.householdId)?.placeId;
    if (placeId)
      endResidentFlow(
        c,
        ownMortgageFlowId(placeId, String(row.holderId), row.householdId),
        "foreclosed",
      );
  }
  table(api, "foreclosures").put({
    ...row,
    open: false,
    stage: "removed",
    removedAt: c.date,
  } as unknown as ModuleRow);
  table(api, "dwellings").put(
    formerHome(
      table(api, "dwellings").get(`dwelling:${row.householdId}`) as Parameters<
        typeof formerHome
      >[0],
      {
        householdId: row.householdId,
        tenure: "removed",
        basis: "foreclosure",
        date: c.date,
      },
    ) as unknown as ModuleRow,
  );
  if (row.counted) {
    const h = residentsRuntime(c)?.store.liveHousehold(row.householdId);
    if (h) return leaveCountedHome(api, h);
  }
  return c.households.has(row.householdId);
}
