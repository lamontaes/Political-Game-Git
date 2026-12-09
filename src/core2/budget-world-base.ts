/**
 * A government's opening budget from the world's own tax base (owner, Dec 7, 2026: "No real figures in my
 * game"; Nov 8: budgets move "from each state's own simulated economy and its own laws"). The base is the
 * world's wage bill a resident in its opening month: the world's payroll jobs times its hourly pay times a
 * worker's paid hours, over the nation's residents. A line a law taxes is that law's rate in force on the
 * world's base: income tax and payroll taxes on a year's average pay (the same withholding a paycheck pays),
 * the general sales tax on what the sales tax reaches, the property tax on the homes it reaches, a profit
 * tax on profits. Every other revenue line is a share of the wage bill. Spending is the year's revenue
 * times the level's spending over revenue, divided by the level's mix. Every strength is in
 * `src/core2/data/budgets/world-base.json`; nothing here is a published level, so two worlds whose pay or laws
 * differ open with different budgets.
 */
import worldBase from "./data/budgets/world-base.json" with { type: "json" };
import type { LawInForceAnswer } from "./laws-in-force";
import { withholdingFor } from "./tax-withholding";
import type { TaxIndex } from "./tax-index";

/** The base rows a government reads: the nation's, a state's, a county's (with or without a city beside it) or a city's. */
export type WorldBaseName =
  "federal" | "state" | "county" | "county-whole" | "city";

/** The world's pay in its opening month, the one dollar scale every budget is written in. */
export interface WorldWages {
  /** A worker's year of pay, dollars. */
  readonly annualPayPerWorker: number;
  /** Payroll jobs over the nation's residents. */
  readonly workersPerResident: number;
}

/** The laws in force a government's taxes are read from. A law the place does not have is absent. */
export interface WorldBudgetLaws {
  readonly incomeTax?: LawInForceAnswer;
  readonly socialSecurity?: LawInForceAnswer;
  readonly medicare?: LawInForceAnswer;
  readonly salesTax?: LawInForceAnswer;
  /** The combined property tax a home pays, percent of its value. */
  readonly propertyTaxPercent?: number | null;
  readonly corporateIncomeTax?: LawInForceAnswer;
  readonly index?: TaxIndex;
}

interface LevelRow {
  readonly otherRevenueShareOfWages: Readonly<Record<string, number>>;
  readonly spendingOverRevenue: number;
  readonly spendingMix: Readonly<Record<string, number>>;
}
const DATA = worldBase as unknown as {
  parameters: {
    incomeTaxReachOverAveragePay: { federal: number; state: number };
    payrollTaxReachOverAveragePay: { value: number };
    taxableSpendingShareOfWages: { value: number };
    homeValueOverWages: { value: number };
    profitShareOfWages: { state: number; federal: number };
    propertyTaxLevelShare: Record<string, number>;
  };
  levels: Record<WorldBaseName, LevelRow>;
  stopgaps: { spendingMix: string; federalDeficit: string };
  federalDebt: Record<
    "heldOverRevenue" | "intragovernmentalOverHeld" | "limitOverTotal",
    { value: number }
  >;
};
const P = DATA.parameters;

/** The nation's opening debt as multiples of the world's own federal revenue and debt (`world-base.json` federalDebt). */
export const WORLD_FEDERAL_DEBT = {
  heldOverRevenue: DATA.federalDebt.heldOverRevenue.value,
  intragovernmentalOverHeld: DATA.federalDebt.intragovernmentalOverHeld.value,
  limitOverTotal: DATA.federalDebt.limitOverTotal.value,
} as const;

/** The registered stopgaps a world budget stands on, for the caller to mark. */
export const WORLD_BUDGET_STOPGAPS = DATA.stopgaps;

/** Where a world budget's strengths come from, for the row's source. */
export const WORLD_BUDGET_SOURCE =
  "This world's wage bill and the taxes in force (src/core2/budget-world-base.ts; strengths in src/core2/data/budgets/world-base.json)";

/** The law levels a base row collects: a county beside no city collects the city's share too. */
function levelsOf(base: WorldBaseName): ReadonlySet<string> {
  switch (base) {
    case "federal":
      return new Set(["federal"]);
    case "state":
      return new Set(["state"]);
    case "county":
      return new Set(["county"]);
    case "county-whole":
      return new Set(["county", "city", "township"]);
    case "city":
      return new Set(["city", "township"]);
  }
}

/** The sum of a law's rates, percent, at the levels a base row collects. */
function ratePercent(
  answer: LawInForceAnswer | undefined,
  levels: ReadonlySet<string>,
): number {
  let rate = 0;
  for (const l of answer?.levels ?? []) {
    if (!l.row || l.setAside || !levels.has(l.level)) continue;
    const value = l.row.value;
    if (typeof value === "number" && value > 0) rate += value;
  }
  return rate;
}

/** What one worker at the world's average pay pays each level in a year, dollars, by the law in force. */
function perWorker(
  wages: WorldWages,
  laws: WorldBudgetLaws,
  levels: ReadonlySet<string>,
): { income: number; payroll: number } {
  const none: LawInForceAnswer = { levels: [] } as unknown as LawInForceAnswer;
  const lines = withholdingFor({
    paidMinor: Math.round(wages.annualPayPerWorker * 100),
    periodDays: 365,
    yearToDateMinor: 0,
    incomeTax: laws.incomeTax ?? none,
    socialSecurity: laws.socialSecurity ?? none,
    medicare: laws.medicare ?? none,
    ...(laws.index ? { index: laws.index } : {}),
  });
  let income = 0;
  let payroll = 0;
  for (const line of lines) {
    if (!levels.has(line.level)) continue;
    if (line.tax === "income") income += line.minor / 100;
    else payroll += line.minor / 100;
  }
  return { income, payroll };
}

/**
 * A government's year at the world's base, in minor units: revenue by line and spending by line, for
 * `residents` people.
 */
export function worldBudgetLines(
  base: WorldBaseName,
  residents: number,
  wages: WorldWages,
  laws: WorldBudgetLaws,
): {
  revenueMinor: Record<string, number>;
  spendingMinor: Record<string, number>;
} {
  const row = DATA.levels[base];
  const levels = levelsOf(base);
  const wageBill = wages.annualPayPerWorker * wages.workersPerResident;
  const workers = residents * wages.workersPerResident;
  const dollars: Record<string, number> = {};
  const add = (line: string, v: number) => {
    if (v > 0) dollars[line] = (dollars[line] ?? 0) + v;
  };
  const paid = perWorker(wages, laws, levels);
  add(
    "individualIncomeTax",
    paid.income *
      workers *
      P.incomeTaxReachOverAveragePay[base === "federal" ? "federal" : "state"],
  );
  if (base === "federal")
    // The employer pays the same share the worker does (26 U.S.C. 3111).
    add(
      "payrollTaxes",
      2 * paid.payroll * workers * P.payrollTaxReachOverAveragePay.value,
    );
  else
    add(
      "generalSalesTax",
      (ratePercent(laws.salesTax, levels) / 100) *
        P.taxableSpendingShareOfWages.value *
        wageBill *
        residents,
    );
  if (base !== "federal" && (laws.propertyTaxPercent ?? 0) > 0)
    add(
      "propertyTax",
      ((laws.propertyTaxPercent ?? 0) / 100) *
        P.homeValueOverWages.value *
        (P.propertyTaxLevelShare[base] ?? 0) *
        wageBill *
        residents,
    );
  if (base === "federal" || base === "state")
    add(
      "corporateIncomeTax",
      (ratePercent(laws.corporateIncomeTax, levels) / 100) *
        P.profitShareOfWages[base] *
        wageBill *
        residents,
    );
  for (const [line, share] of Object.entries(row.otherRevenueShareOfWages))
    add(line, share * wageBill * residents);
  const revenue = Object.values(dollars).reduce((n, v) => n + v, 0);
  const spent = revenue * row.spendingOverRevenue;
  const revenueMinor = Object.fromEntries(
    Object.entries(dollars).map(([k, v]) => [k, Math.round(v * 100)]),
  );
  const spendingMinor = Object.fromEntries(
    Object.entries(row.spendingMix).map(([k, share]) => [
      k,
      Math.round(spent * share * 100),
    ]),
  );
  return { revenueMinor, spendingMinor };
}

/** State and local spending together for each resident, dollars: what the country tier opens a state's budget at. */
export function worldStateAndLocalSpendingPerResident(
  wages: WorldWages,
  laws: WorldBudgetLaws,
): number {
  const sum = (lines: Record<string, number>) =>
    Object.values(lines).reduce((n, v) => n + v, 0) / 100;
  const state = worldBudgetLines("state", 1, wages, laws);
  const local = worldBudgetLines("county-whole", 1, wages, laws);
  // What the state passes to its local governments is counted once.
  return (
    sum(state.spendingMinor) +
    sum(local.spendingMinor) -
    (state.spendingMinor["localAid"] ?? 0) / 100
  );
}
