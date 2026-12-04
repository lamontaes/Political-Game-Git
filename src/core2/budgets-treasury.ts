/**
 * A treasury pays its adopted budget (budgets engine): once a month each
 * government's revenue from outside the town's own flows arrives, and each
 * line of its budget pays a twelfth of the year. A line pays first what the
 * town's own engines already paid on it (public pay drawn on the line,
 * law-driven benefits), then aid to the lower treasuries in the game, then
 * the town's share of its purchases to the town's business that the
 * government's body awarded the line's contract (the contracts module); the rest goes to the outside account as spending elsewhere, recorded
 * by line. The federal treasury borrows the month's gap from the groups that hold its debt and pays its net interest to them; a
 * state, county or city treasury pays what it holds and records the rest as
 * short. Social Security paid in town follows the federal line.
 */
import { publicPayTreasuries } from "./public-work-pay";
import { type LineAddition } from "./budgets-line-payers";
import spendingData from "./data/budgets/treasury-spending.json" with { type: "json" };
import payeeData from "./data/budgets/spending-payees.json" with { type: "json" };
import debtData from "./data/budgets/federal-debt.json" with { type: "json" };
import federalBudget from "../../data/research/money/federal-budget-fy2025.json" with { type: "json" };
import payerData from "./data/budgets/revenue-payers.json" with { type: "json" };
import type { CoreAPI, CoreState, OrganizationInput, Source } from "./types";
import { outsideMarketAccount, townOutsideOf } from "./opening-outside-market";
import type { ModuleRow } from "./module-data";
import {
  BUDGETS_MODULE_ID,
  lineWithoutBills,
  budgetWorldFactor,
  budgetWorldShares,
  budgetsOf,
  carriedMeasureOf,
  enactedBudgetChanges,
  governments,
  type BudgetRow,
  type GovernmentRow,
} from "./modules/budgets";
import {
  appliedOn,
  lawApplied,
  lawNoLongerApplies,
  emitLawEffectLearned,
} from "./law-reach/applied";
import { LAWS_MODULE_ID, lawChain, lawInForce, webReach } from "./modules/laws";
import {
  countedRetirementAwards,
  rerateCountedRetirement,
  residentsRuntime,
} from "./modules/residents";
import { countedJobHeads, countedJobsOf } from "./modules/residents";
import { setRecipientIncomeAmount } from "./finance-state";
import { retirementClaims } from "./modules/retirement-claims";
import {
  NEWS_MODULE_ID,
  newsKey,
  storiesHeard,
  type Story,
} from "./modules/news";
import { carriersOf, fieldsOf } from "./module-fields";
import { allCountryStates, allMacroMonths, macroMonthAt } from "./macro-reads";
import { lawRowById } from "./modules/laws-reads";
export { cutRibbon, ribbonsToCut } from "./modules/projects";
export { employerArrears, profitTaxArrears } from "./modules/employer-taxes";
export type {
  EmployerTaxRecord,
  ProfitTaxRecord,
} from "./modules/employer-taxes";
export {
  bankDepositLiability,
  drawSavingsToCover,
  moveBankDeposit,
} from "./accounts";
export { financeIndex } from "./finance-state";
export {
  FinancePlanningSession,
  guardWorkFinanceResult,
  prepareWorkFinancePlan,
} from "./finance-plan";
export type { PreparedFinancePlan, PreparedWorkFinance } from "./finance-plan";
export { cashJournalParameters } from "./cash-host";
export {
  admitSelectedCashAct,
  cancelUncompletedCashAct,
  resolveSelectedCashAct,
} from "./act-cash";
export type { CashActSelection } from "./act-cash";
export {
  admitCompositeFinanceCreditSources,
  cancelCompositeFinanceCreditSources,
  ensureFinanceCashModule,
  finishCompositeFinanceCreditSources,
  releaseCompositeFinanceCreditSources,
  resolveCompositeFinanceCreditSources,
} from "./finance-cash";
export type { CreditReceipt } from "./finance-types";
export { recordIncomeTaxApplied } from "./tax-applied";
export {
  businessAvailableCredit,
  endRecipientIncomeAtDeath,
  handOverContractsAtDeath,
} from "./finance-state";
export type {
  BusinessBooksState,
  ResidentWageShortfall,
} from "./finance-types";
export { bankDeposit, personOutflowsForMonth } from "./accounts";
export { openOutsideBudgets } from "./modules/outside-budgets";
export { openEmployerTaxes } from "./modules/employer-taxes";
export { openContracts } from "./modules/contracts";
export { openProjects } from "./modules/projects";
export { transferCash } from "./world-transfer";
export { CONTRACTS_MODULE_ID, OWNER_RELATION } from "./modules/contracts";
export type { ContractAwardRow } from "./modules/contracts";
export { FinanceReadGuard } from "./finance-plan";
export { ACCOUNTS_MODULE } from "./accounts";
export { PURCHASE_TAX_MODULE } from "./modules/purchase-tax";
export { schoolsLineAboveBase } from "./school-budget-line";
export { transfer, transferSplit } from "./accounts";

type Tagged = { value: number; tag: string; source: string; spread?: number[] };
const DATA = spendingData as unknown as {
  parameters: Record<string, Tagged>;
  postLines: {
    lines: Record<string, string>;
    byEmployerClass: Record<string, string>;
    federal: string;
  };
  aid: {
    flows: { payer: string; payee: string; revenueLine: string }[];
    fromLines: Record<string, string[]>;
    matchLines: Record<string, string>;
  };
  providers: {
    lines: Record<
      string,
      { classifications: string[]; purchasedShare: Tagged }
    >;
  };
};

const PAYEES = payeeData as unknown as {
  payees: Record<string, { name: string; kind: string }>;
  lines: Record<string, Record<string, number>>;
  fallbackLine: string;
};
/** The id prefix of each kind of payment to a payee group (outside-flows.json rows). */
const PAYEE_PREFIX: Readonly<Record<string, string>> = {
  wages: "treasury-wages",
  purchases: "treasury-purchases",
  benefits: "treasury-benefits",
  bonds: "treasury-bonds",
  grants: "treasury-grants",
};

const DEBT = debtData as unknown as {
  interestLine: string;
  balanceAsOf: string;
  holders: { id: string; name: string; share: number }[];
};

/** What the federal treasury owes one group of lenders. */
export interface DebtRow {
  readonly id: string;
  readonly name: string;
  /** What the holder is owed, as whole units of `DEBT_SPLIT` and a remainder (exact past 2^53 minor units; read it with `debtBalanceMinor`). */
  readonly balanceWhole: number;
  readonly balanceRest: number;
  /** What the holder has lent in all, in the same split (read it with `debtBorrowedMinor`). */
  readonly borrowedWhole: number;
  readonly borrowedRest: number;
  /** Principal repaid from a surplus (`repayFederalSurplus`); maturing debt is otherwise rolled over. */
  readonly repaidMinor: number;
  readonly interestPaidMinor: number;
}

/**
 * A federal debt sum is kept as whole units of this size plus a remainder, both safe integers, so
 * it stays exact however long a save runs (the plain sum passes 2^53 minor units in a long save).
 * A power of two well inside the safe range; a storage split, not a game number.
 */
export const DEBT_SPLIT = 2 ** 50;
/** The sum a split holds, as a number (exact while it is a safe integer, rounded after). */
function debtMinor(whole: number, rest: number): number {
  return whole * DEBT_SPLIT + rest;
}
/** The exact sum a split holds. */
function debtExact(whole: number, rest: number): bigint {
  return BigInt(whole) * BigInt(DEBT_SPLIT) + BigInt(rest);
}
/** A split plus one safe amount, exactly. */
function addDebt(
  whole: number,
  rest: number,
  amount: number,
): { whole: number; rest: number } {
  const total = BigInt(rest) + BigInt(amount);
  const unit = BigInt(DEBT_SPLIT);
  return {
    whole: whole + Number(total / unit),
    rest: Number(total % unit),
  };
}
/** A split less one safe amount, exactly (never below zero). */
function subtractDebt(
  whole: number,
  rest: number,
  amount: number,
): { whole: number; rest: number } {
  const left = debtExact(whole, rest) - BigInt(amount);
  const total = left > 0n ? left : 0n;
  const unit = BigInt(DEBT_SPLIT);
  return { whole: Number(total / unit), rest: Number(total % unit) };
}
/** A holder's balance and lifetime lending as numbers, for shares and limits (rounded once past 2^53). */
export const debtBalanceMinor = (h: DebtRow) =>
  debtMinor(h.balanceWhole, h.balanceRest);
export const debtBorrowedMinor = (h: DebtRow) =>
  debtMinor(h.borrowedWhole, h.borrowedRest);
/** The same, exact. */
export const debtBalanceExact = (h: DebtRow) =>
  debtExact(h.balanceWhole, h.balanceRest);
export const debtBorrowedExact = (h: DebtRow) =>
  debtExact(h.borrowedWhole, h.borrowedRest);
const balanceOf = debtBalanceMinor;
const borrowedOf = debtBorrowedMinor;

/** Split a total by weights so the parts add up to it exactly (largest remainder). */
function splitBy(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((a, b) => a + b, 0);
  exact
    .map((x, i) => ({ i, rest: x - Math.floor(x) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i)
    .forEach(({ i }) => {
      if (left-- > 0) parts[i]! += 1;
    });
  return parts;
}

/** This world's share of the federal debt each holder holds and lends, drawn around the published shares. */
function holderShares(api: CoreAPI): number[] {
  const shares = budgetWorldShares(
    api,
    "budget-world:federal-debt-holders",
    Object.fromEntries(DEBT.holders.map((h) => [h.id, h.share])),
  );
  return DEBT.holders.map((h) => shares[h.id]!);
}

/** This world's mix of who a spending line pays outside the town, drawn around the published mix. */
function payeeShares(api: CoreAPI, line: string): Record<string, number> {
  const known = PAYEES.lines[line] ? line : PAYEES.fallbackLine;
  return budgetWorldShares(
    api,
    `budget-world:payees:${known}`,
    PAYEES.lines[known]!,
  );
}

/**
 * The federal debt by holder. The first read opens the balance at this
 * world's debt held by the public (the Treasury's Debt to the Penny moved by
 * the world's factor) split by this world's holder shares.
 */
export function federalDebtOf(api: CoreAPI): DebtRow[] {
  const rows = table(api, "federalDebt");
  if (!rows.rows().length) {
    const held =
      (federalBudget as unknown as { debtHeldByPublic: Record<string, number> })
        .debtHeldByPublic[DEBT.balanceAsOf] ?? 0;
    const opening = splitBy(
      Math.round(
        held *
          100 *
          budgetWorldFactor(
            api,
            "budget-world:federal-debt",
            "budgetWorldDebtSpreadShare",
          ),
      ),
      holderShares(api),
    );
    DEBT.holders.forEach((h, i) =>
      rows.put({
        id: h.id,
        name: h.name,
        ...(() => {
          const balance = addDebt(0, 0, opening[i]!);
          return { balanceWhole: balance.whole, balanceRest: balance.rest };
        })(),
        borrowedWhole: 0,
        borrowedRest: 0,
        repaidMinor: 0,
        interestPaidMinor: 0,
      } as unknown as ModuleRow),
    );
  }
  return DEBT.holders.map((h) => rows.get(h.id) as unknown as DebtRow);
}

const PAYERS = payerData as unknown as {
  lines: Record<
    string,
    {
      payer: { id: string; name: string };
      dueMonths: number[];
      dueDay: number;
      /** The transfer's kind for a line that is not a tax; a tax is `treasury-tax`. */
      transfer?: string;
    }
  >;
};

export function treasuryParameter(key: string): number {
  const row = DATA.parameters[key];
  if (!row) throw new Error(`Unknown treasury parameter: ${key}`);
  return row.value;
}

/** The line a state or local government pays its bondholders from (Census function 89, interest on general debt). */
const INTEREST_LINE = "interest";
/** What a state pays to borrow, in basis points over a AAA-rated state (the outcome web's measure its fiscal laws move). */
const BORROWING_COST = "gov.borrowing-cost";

/**
 * What a state pays to borrow, as a fraction a year: the world's own long
 * Treasury yield in the last completed month (the macro record's
 * treasury10Pct, a percent). A state borrows at that yield plus its own
 * spread, so a law that moves the spread moves the cost by its share of the
 * yield. None where the world keeps no macro record yet.
 */
export function stateBorrowingRate(api: CoreAPI): number | undefined {
  const drivers = budgetDrivers(api);
  return drivers ? drivers.yield / PERCENT : undefined;
}
/** A percent is one hundredth (the unit the macro record keeps its yields in). */
const PERCENT = 100;

/**
 * The share of its planned interest a state owes this month: the outcome
 * web's change in what the state pays to borrow (basis points its fiscal
 * laws added or took off, gov.borrowing-cost) over the state's own rate on
 * its debt, so a law that lowers the spread lowers every interest payment.
 * One where the web moved nothing.
 */
function interestFactor(api: CoreAPI): number {
  const chain = lawChain(api);
  const added = webReach(api, chain.townPlaceId, BORROWING_COST).added;
  if (!added) return 1;
  // stopgapId: SG-EFFECT-WEB-prices-gov-borrowing: the change reprices the
  // whole interest line at once, not only the bonds issued after it, and only
  // the state's; no record keeps a government's bonds by issue date.
  api.stopgap("SG-EFFECT-WEB-prices-gov-borrowing");
  const rate = stateBorrowingRate(api);
  if (rate === undefined) return 1;
  return Math.max(
    0,
    1 + added / treasuryParameter("basisPointsPerUnit") / rate,
  );
}

const LEVEL_ORDER = { federal: 0, state: 1, county: 2, city: 3 } as const;

/** Revenue lines a flow in the town already pays (withholding, sales tax, property tax). */
const TOWN_PAID_LINES = new Set([
  "individualIncomeTax",
  "payrollTaxes",
  "generalSalesTax",
  "propertyTax",
]);

const table = (api: CoreAPI, name: string) =>
  api.moduleState(BUDGETS_MODULE_ID).table(name);

export function budgetInForce(
  api: CoreAPI,
  governmentId: string,
): BudgetRow | undefined {
  return budgetsOf(api, governmentId)
    .filter((b) => b.startsOn <= api.state.date)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .at(-1);
}

function townResidents(api: CoreAPI): number {
  return (
    Number(api.state.placeMetadata.referencePopulation) || api.state.people.size
  );
}

/** The town's residents as a share of the government's (1 for the town's own). */
export function townShareOf(api: CoreAPI, gov: GovernmentRow): number {
  // A city governs the town and no more, except an island municipality, which
  // governs every village it covers (its row is sized by all of them).
  const residents =
    gov.level === "federal"
      ? treasuryParameter("usResidents2024")
      : gov.residents;
  if (gov.level === "city" && !(residents > townResidents(api))) return 1;
  return residents > 0 ? Math.min(1, townResidents(api) / residents) : 0;
}

/**
 * The outside account public money comes from and goes to: the town's
 * outside market (buyers and sellers outside the town), else any other
 * outside account in the town, else any. A public employer's own outside
 * account is its pay authority's (opening-public-pay.ts) and carries only that
 * employer's government's wages, so a treasury's national-scale flows never
 * run through it.
 */
export function outsideAccountOf(api: CoreAPI): string | undefined {
  const town = lawChain(api).townPlaceId;
  const orgs = [...api.state.organizations.values()].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  return (
    townOutsideOf(orgs, town) ?? orgs.find((o) => o.outsideFlow !== undefined)
  )?.id;
}

/**
 * The outside account, opened when public money is the first thing to come
 * from beyond the town: a town whose firms keep no books has bought and sold
 * nothing outside yet, so its one outside account (`outsideMarketAccount`)
 * opens with the treasury's opening stock, as a campaign's first purchase
 * from outside opens it (campaigns.ts, `outsideSeller`).
 */
export function openOutsideAccountOf(api: CoreAPI): string {
  const found = outsideAccountOf(api);
  if (found) return found;
  const account = outsideMarketAccount(
    lawChain(api).townPlaceId,
    api.state.date,
  );
  api.addOrganization(account);
  return account.id;
}

/**
 * The line a public post's pay draws on: the longest matching prefix; a job
 * whose id names no post (an opening employer's staff) draws on its
 * employer's line by the employer's class, else general administration.
 */
export function lineForPost(
  level: string,
  jobId: string,
  employerClass?: string,
): string {
  if (level === "federal") return DATA.postLines.federal;
  const post = jobId.startsWith("job:public:")
    ? jobId.slice("job:public:".length)
    : jobId.startsWith("job:office:")
      ? jobId.slice("job:".length)
      : jobId;
  let best = "";
  for (const prefix of Object.keys(DATA.postLines.lines))
    if (post.startsWith(prefix) && prefix.length > best.length) best = prefix;
  if (!best && employerClass) {
    const byClass = DATA.postLines.byEmployerClass[employerClass];
    if (byClass) return byClass;
  }
  return DATA.postLines.lines[best] ?? DATA.postLines.lines["town:"]!;
}

// The registry of in-town engines that pay a line this month without a payday
// lives in a leaf module: engines register at import time, and a registry held
// here was read before it was set when an engine's file was entered first.
export type { LineAddition };

/** The recorded payment of a bill's carried change to a line. */
const BILL_LINE_PAID = "budget-line-paid";

/** The laws that raised a line: the bills' carried change, and each law reach registered as adding its own share. */
function lawsOnLine(
  api: CoreAPI,
  gov: GovernmentRow,
  line: string,
): LineAddition[] {
  const out = fieldsOf(api.state, "lineAdditions")
    .flatMap((a) => a.additions(api, gov) as readonly LineAddition[])
    .filter((a) => a.line === line);
  const carried = enactedBudgetChanges(api, gov.id)[line] ?? 0;
  const by = carried > 0 ? carriedMeasureOf(api, gov.id, line) : null;
  if (by)
    out.push({
      line,
      key: `budget-line:${line}`,
      lawId: by,
      annualMinor: carried,
      what: BILL_LINE_PAID,
    });
  return out;
}

/**
 * What a bill that moved a federal grant line adds to the line a state, county
 * or town spends that grant on (`DATA.aid.matchLines`): the receiver's federal
 * aid for the year, times the share of the federal grant lines' base the bill
 * moved. This is the same share `grantLineChanges` pays on top of the base aid
 * each month, so the line rises by the dollars that arrive for it.
 */
export function grantPassThrough(
  api: CoreAPI,
  gov: GovernmentRow,
  revenueMinor: Readonly<Record<string, number>>,
): Readonly<Record<string, number>> {
  const flow = DATA.aid.flows.find(
    (f) => f.payer === "federal" && f.payee === gov.level,
  );
  const aid = flow ? (revenueMinor[flow.revenueLine] ?? 0) : 0;
  if (aid <= 0) return {};
  const federalGov = governments(api).find((g) => g.level === "federal");
  const budget = federalGov
    ? budgetsOf(api, federalGov.id)
        .filter((b) => b.startsOn <= api.state.date)
        .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0]
    : undefined;
  if (!federalGov || !budget) return {};
  const fy = Number(budget.startsOn.slice(0, 4));
  const grantLines = DATA.aid.fromLines["federal"] ?? [];
  const baseTotal = grantLines.reduce(
    (n, line) => n + lineWithoutBills(api, federalGov, fy, line),
    0,
  );
  if (baseTotal <= 0) return {};
  const out: Record<string, number> = {};
  for (const [grantLine, spentOn] of Object.entries(DATA.aid.matchLines)) {
    const byBills =
      (budget.spendingMinor[grantLine] ?? 0) -
      lineWithoutBills(api, federalGov, fy, grantLine);
    if (byBills === 0) continue;
    out[spentOn] =
      (out[spentOn] ?? 0) + Math.round((aid * byBills) / baseTotal);
  }
  return out;
}

/** A law that raised a line, with the share of the line it added. */
type RaisedBy = LineAddition & { readonly share: number };

/**
 * The laws that raised a line, each with its share of it. Money is one pool
 * within a line, so a law's share of every payment the line makes is its
 * annual addition over the line.
 */
function raisedBy(
  api: CoreAPI,
  gov: GovernmentRow,
  line: string,
  lineAnnualMinor: number,
): RaisedBy[] {
  if (lineAnnualMinor <= 0) return [];
  // One payment per law row: a row that raised the line twice is paid once.
  const byRow = new Map<string, LineAddition>();
  for (const l of lawsOnLine(api, gov, line)) {
    const held = byRow.get(l.lawId);
    byRow.set(
      l.lawId,
      held ? { ...held, annualMinor: held.annualMinor + l.annualMinor } : l,
    );
  }
  const laws = [...byRow.values()].map((l) => ({
    ...l,
    share: l.annualMinor / lineAnnualMinor,
  }));
  const total = laws.reduce((n, l) => n + l.share, 0);
  return total > 1 ? laws.map((l) => ({ ...l, share: l.share / total })) : laws;
}

/** One month's aid from a higher treasury to a lower one; a bill's part of a grant line names the bill. */
interface AidPayment {
  readonly to: GovernmentRow;
  /** The receiving government's revenue line (federal aid, state aid). */
  readonly line: string;
  minor: number;
  /** The payer's spending line a bill moved, for the bill's part. */
  readonly from?: string;
  readonly law?: LineAddition;
}

/**
 * What the bills that moved a federal grant line do to each lower treasury's
 * aid this month. The aid a state, county or town receives from the federal
 * grant lines (its budgeted federal aid) is split among those lines by their
 * base amounts in the federal budget; each line's part moves with the line in
 * force over its base, as the share of the line's own grants it pays to the
 * states and towns. A raise is paid on top under the bill that raised the
 * line, a cut comes off the month's aid, so a bill on federal transportation
 * reaches the town's and the state's treasuries by the share of the line they
 * receive. With every line at its base nothing changes.
 */
function grantLineChanges(
  api: CoreAPI,
  gov: GovernmentRow,
  budget: BudgetRow,
  aid: AidPayment[],
): {
  added: AidPayment[];
  cut: { to: GovernmentRow; minor: number; law: LineAddition }[];
} {
  const added: AidPayment[] = [];
  const cut: { to: GovernmentRow; minor: number; law: LineAddition }[] = [];
  const fy = Number(budget.startsOn.slice(0, 4));
  const bases = (DATA.aid.fromLines[gov.level] ?? []).map((line) => ({
    line,
    base: lineWithoutBills(api, gov, fy, line),
  }));
  const baseTotal = bases.reduce((n, b) => n + b.base, 0);
  if (baseTotal <= 0) return { added, cut };
  for (const { line, base } of bases) {
    if (base <= 0) continue;
    // What the bills in force added to (or cut from) the line, in dollars.
    const inForce = budget.spendingMinor[line] ?? 0;
    const byBills = inForce - base;
    if (byBills === 0) continue;
    const laws = lineLaws(api, gov, line, inForce);
    for (const a of aid) {
      if (a.from) continue;
      // Each grant's part of those dollars, by its share of the lines' base.
      const change = Math.round((a.minor * byBills) / baseTotal);
      if (change === 0) continue;
      if (change > 0) {
        let left = change;
        laws.forEach((law, i) => {
          const minor =
            i === laws.length - 1 ? left : Math.round(change * law.share);
          left -= minor;
          if (minor > 0)
            added.push({ to: a.to, line: a.line, minor, from: line, law });
        });
        // A raise no recorded bill made (none today) is paid with the base aid.
        if (!laws.length) a.minor += change;
      } else {
        const off = Math.min(a.minor, -change);
        a.minor -= off;
        laws.forEach((law) =>
          cut.push({ to: a.to, minor: Math.round(off * law.share), law }),
        );
      }
    }
  }
  return { added, cut };
}

/**
 * The bills that moved a line from its base, each with its share of the
 * move: the laws that raised it (`raisedBy`), or the bill that cut it.
 */
function lineLaws(
  api: CoreAPI,
  gov: GovernmentRow,
  line: string,
  lineAnnualMinor: number,
): RaisedBy[] {
  const raised = raisedBy(api, gov, line, lineAnnualMinor);
  if (raised.length) {
    const total = raised.reduce((n, l) => n + l.share, 0);
    return raised.map((l) => ({ ...l, share: l.share / total }));
  }
  const carried = enactedBudgetChanges(api, gov.id)[line] ?? 0;
  const by = carried < 0 ? carriedMeasureOf(api, gov.id, line) : null;
  return by
    ? [
        {
          line,
          key: `budget-line:${line}`,
          lawId: by,
          annualMinor: carried,
          what: BILL_LINE_PAID,
          share: 1,
        },
      ]
    : [];
}

/** A row the treasury recorded for a law that no longer raises the line it paid ends. */
function endLineLaws(
  api: CoreAPI,
  keys: ReadonlySet<string>,
  touched: ReadonlySet<string>,
): void {
  for (const key of keys)
    for (const row of appliedOn(api, key))
      if (
        row.engine === BUDGETS_MODULE_ID &&
        row.what.endsWith("-paid") &&
        !touched.has(row.id)
      )
        lawNoLongerApplies(api, key, row.targetId);
}

/**
 * The fiscal rules a treasury reads as it budgets (a balanced budget, pension
 * funding, a minimum reserve): each month's close reads the rules in force and
 * applies them to the budget it then pays from, before any line is paid.
 */
/**
 * Whether an employer and a treasury belong to one government: the same
 * recorded government key, or, for a state's or the nation's office, the same
 * jurisdiction.
 */
export function sameGovernment(
  employer: Pick<OrganizationInput, "governmentFacts">,
  treasury: Pick<OrganizationInput, "governmentFacts">,
): boolean {
  const facts = employer.governmentFacts;
  if (facts?.governmentKey !== undefined)
    return facts.governmentKey === treasury.governmentFacts?.governmentKey;
  return (
    facts?.governmentKind === "jurisdiction" &&
    facts.governmentJurisdictionId !== undefined &&
    facts.governmentJurisdictionId ===
      treasury.governmentFacts?.governmentJurisdictionId
  );
}

/**
 * The government whose treasury pays an employer's staff: the treasury itself
 * employs a post it hired; an opening employer of the same government (the
 * county's offices, the town's police department) is paid from that treasury.
 */
export function employerGovernment(
  api: CoreAPI,
  organizationId: string,
): GovernmentRow | undefined {
  const employer = api.state.organizations.get(organizationId);
  return governments(api).find(
    (g) =>
      g.organizationId === organizationId ||
      (employer !== undefined &&
        sameGovernment(
          employer,
          api.state.organizations.get(g.organizationId)!,
        )),
  );
}

/** The share of a spending line that is wages (the rest buys goods and services, makes benefit payments or pays interest), in this world's payee mix. */
export function lineWageShare(api: CoreAPI, line: string): number {
  return payeeShares(api, line).workers ?? 0;
}

/** A payday from a treasury: the pay is that line's money spent in town. */
export function notePublicPay(
  api: CoreAPI,
  input: {
    readonly id: string;
    readonly organizationId: string;
    readonly jobId: string;
    readonly personId: string;
    readonly paidMinor: number;
  },
): void {
  if (input.paidMinor <= 0) return;
  const employer = api.state.organizations.get(input.organizationId);
  const gov = employerGovernment(api, input.organizationId);
  if (!gov) return;
  noteLinePaid(
    api,
    gov.id,
    lineForPost(gov.level, input.jobId, employer?.classification),
    input.paidMinor,
  );
}

/**
 * A treasury paid a line's money in town between closes (a payday, Medicaid's
 * part of a covered member's care to the medical seller): it counts against
 * the line at the close, so the close does not pay it a second time.
 */
export function noteLinePaid(
  api: CoreAPI,
  governmentId: string,
  line: string,
  paidMinor: number,
): void {
  if (paidMinor <= 0) return;
  const since = sinceCloseOf(api, governmentId);
  table(api, "sinceClose").put({
    ...since,
    id: governmentId,
    lines: {
      ...since.lines,
      [line]: (since.lines[line] ?? 0) + paidMinor,
    },
  } as unknown as ModuleRow);
}

/**
 * A government pays a program's running cost out of one of its budget lines
 * to the suppliers outside the town (ballot printers, the postal service,
 * the motor vehicle office): the money leaves the treasury's account for the
 * outside account, is kept as a payment by line, and counts against the line
 * so the month's close does not pay it a second time. Returns what was paid
 * (less than asked where the treasury holds less).
 */
export function chargeLine(
  api: CoreAPI,
  gov: GovernmentRow,
  input: {
    readonly id: string;
    readonly line: string;
    readonly amountMinor: number;
    readonly reasonKey: string;
    readonly source: Source;
  },
): number {
  const amountMinor = Math.floor(input.amountMinor);
  const outside = outsideAccountOf(api);
  if (amountMinor <= 0 || !outside) return 0;
  const accounts = api.accounts();
  const receipt = accounts.transfer({
    id: input.id,
    from: accounts.main(gov.organizationId),
    to: accounts.main(outside),
    amountMinor,
    reasonKey: input.reasonKey,
    source: input.source,
    partial: true,
  });
  const paid = receipt.paidMinor;
  if (paid <= 0) return 0;
  const payee = PAYEES.payees["contractors"]!;
  table(api, "spendingPayments").put({
    id: input.id,
    governmentId: gov.id,
    line: input.line,
    payeeId: "contractors",
    payeeName: payee.name,
    kind: payee.kind,
    date: api.state.date,
    amountMinor: paid,
  } as unknown as ModuleRow);
  const since = sinceCloseOf(api, gov.id);
  table(api, "sinceClose").put({
    id: gov.id,
    lines: {
      ...since.lines,
      [input.line]: (since.lines[input.line] ?? 0) + paid,
    },
    charged: {
      ...since.charged,
      [input.line]: (since.charged?.[input.line] ?? 0) + paid,
    },
  } as unknown as ModuleRow);
  return paid;
}

/** What a treasury has paid suppliers outside the town on its lines since its last close (`chargeLine`), not yet in a month's record. */
export function chargedSinceClose(api: CoreAPI, governmentId: string): number {
  return Object.values(sinceCloseOf(api, governmentId).charged ?? {}).reduce(
    (a, b) => a + b,
    0,
  );
}

/**
 * What a treasury paid on its lines since its last close: the in-town wages
 * it paid (`notePublicPay`) and, within that, what it paid suppliers outside
 * the town (`chargeLine`, `charged`). Both count against the line at the close.
 */
function sinceCloseOf(
  api: CoreAPI,
  governmentId: string,
): {
  readonly lines: Record<string, number>;
  readonly charged?: Record<string, number>;
} {
  return (
    (table(api, "sinceClose").get(governmentId) as unknown as
      | {
          lines: Record<string, number>;
          charged?: Record<string, number>;
        }
      | undefined) ?? { lines: {} }
  );
}

/** What a treasury keeps back at a close: wages for the coming month of the employees it pays, and what it still owes them. */
export function payrollReserve(api: CoreAPI, gov: GovernmentRow): number {
  const core = api.state as CoreState;
  const monthDays =
    treasuryParameter("daysPerYear") / treasuryParameter("monthsPerYear");
  let reserve = 0;
  // Its own post-holders, and the employers of the same government whose
  // payroll it funds (a town's departments): the close must leave their
  // wages in the account, or the lines paid out first leave nothing to pay.
  const funded = new Set<string>([gov.organizationId]);
  const links = publicPayTreasuries(core);
  for (const employer of core.organizations.values()) {
    const authorityId = employer.publicPayAuthority?.id;
    if (
      authorityId !== undefined &&
      links.get(authorityId)?.treasuryId === gov.organizationId
    )
      funded.add(employer.id);
  }
  for (const employerId of funded) {
    for (const jobId of core.finance.jobsByOrganization.get(employerId) ?? []) {
      const job = core.jobs.get(jobId);
      if (!job) continue;
      reserve += core.work.totalsByJob.get(jobId)?.arrearsMinor ?? 0;
      if (job.endsAt === undefined) reserve += job.wageDailyMinor * monthDays;
    }
    // Its counted workers, whose wages this treasury pays too, each job for
    // the jobs its employer's staffing set it to stand for.
    for (const job of countedJobsOf(core, employerId))
      reserve += job.wageDailyMinor * monthDays * countedJobHeads(core, job);
  }
  return Math.round(reserve);
}

/** A month of the open standing payments out of a treasury's account, from their cadences. */
export function standingReserve(api: CoreAPI, accountId: string): number {
  const monthDays =
    treasuryParameter("daysPerYear") / treasuryParameter("monthsPerYear");
  let reserve = 0;
  for (const row of api.accounts().obligationsFrom(accountId)) {
    const cadence = row.cadence;
    if (!cadence) continue;
    reserve +=
      cadence.kind === "months"
        ? row.amountMinor / cadence.every
        : (row.amountMinor * monthDays) / cadence.every;
  }
  return Math.round(reserve);
}

/**
 * A tax the town's own payers paid straight to a treasury (a corporation's
 * profit tax): kept against that line so the outside group that pays the
 * rest of the line owes that much less at its next installment, and no dollar
 * of the line is paid twice.
 */
export function noteTownRevenue(
  api: CoreAPI,
  input: {
    readonly governmentId: string;
    readonly line: string;
    readonly paidMinor: number;
  },
): void {
  if (input.paidMinor <= 0) return;
  const id = `${input.governmentId}:${input.line}`;
  const had =
    (
      table(api, "townRevenue").get(id) as unknown as
        { minor: number } | undefined
    )?.minor ?? 0;
  table(api, "townRevenue").put({
    id,
    minor: had + input.paidMinor,
  } as unknown as ModuleRow);
}

/**
 * The room left this year on the line a public post's pay draws on: the
 * government's whole line (its offices serve all its residents) less the
 * yearly pay of everyone the treasury already pays from it.
 */
export function publicPayRoom(
  api: CoreAPI,
  employerId: string,
  post: string,
): number {
  const gov = governments(api).find((g) => g.organizationId === employerId);
  if (!gov) return 0;
  const budget = budgetInForce(api, gov.id);
  if (!budget) return 0;
  const core = api.state as CoreState;
  const employerClass = core.organizations.get(employerId)?.classification;
  const line = lineForPost(gov.level, post, employerClass);
  let committed = 0;
  for (const job of core.jobs.values())
    if (
      job.organizationId === employerId &&
      job.endsAt === undefined &&
      lineForPost(gov.level, job.id, employerClass) === line
    )
      committed += job.wageDailyMinor * treasuryParameter("daysPerYear");
  // Only the part of a line that is wages can pay a post: the rest buys
  // goods and services, makes benefit payments or pays interest.
  return Math.round(
    (budget.spendingMinor[line] ?? 0) * lineWageShare(api, line) - committed,
  );
}

/**
 * The most a post may pay a day: the wage room its budget line has left,
 * shared evenly by the posts still to fill on that line. A small town's
 * department head is paid what the line carries, as the pay source says
 * ("small towns pay less"); undefined where no budget is in force, so the
 * post is paid its usual rate.
 */
export function postPayCapDaily(
  api: CoreAPI,
  employerId: string,
  post: string,
  postsToFill: number,
): number | undefined {
  const gov = governments(api).find((g) => g.organizationId === employerId);
  if (!gov || !budgetInForce(api, gov.id)) return undefined;
  const room = Math.max(0, publicPayRoom(api, employerId, post));
  return Math.floor(
    room / Math.max(1, postsToFill) / treasuryParameter("daysPerYear"),
  );
}

export interface TreasuryLine {
  readonly dueMinor: number;
  readonly inTownMinor: number;
  /** Of what was paid on the line since the last close, what went to suppliers outside the town (`chargeLine`): counted in inTownMinor. */
  readonly chargedMinor?: number;
  readonly aidMinor: number;
  readonly providersMinor: number;
  readonly outsideMinor: number;
  readonly shortMinor: number;
}

export interface TreasuryMonthRow {
  readonly id: string;
  readonly governmentId: string;
  readonly date: string;
  readonly budgetId: string;
  readonly revenueFromOutsideMinor: number;
  /** What the treasury took in this month: the credits to its accounts on the cash journal's per-owner totals since its last close (every payer's money, the town's own payers' included); a treasury's first close reports the receipts the close paid in. */
  readonly collectedMinor: number;
  /** Wages of the government's opening employers the treasury couldn't cover, in all, at the close. */
  readonly publicPayShortfallMinor: number;
  readonly aidReceivedMinor: number;
  readonly aidPaidMinor: number;
  readonly borrowedMinor: number;
  /** The month's borrowing and interest, by group of lenders. */
  readonly borrowedByHolder: Readonly<Record<string, number>>;
  readonly interestByHolder: Readonly<Record<string, number>>;
  readonly lines: Readonly<Record<string, TreasuryLine>>;
  /** Every payment this close made, by transfer id. */
  readonly paymentIds: readonly string[];
}

/** A town business that bids for a kind of public work: how many it employs and what a worker costs it a day. */
export interface ProviderFirm {
  readonly organizationId: string;
  readonly staff: number;
  /** The mean daily wage across its jobs, the cost its bid rests on. */
  readonly wageDailyMinor: number;
}

/** The town's businesses that do each kind of work. */
function providersIndex(api: CoreAPI): Map<string, ProviderFirm[]> {
  const core = api.state as CoreState;
  const town = lawChain(api).townPlaceId;
  const kinds = new Set(
    Object.values(DATA.providers.lines).flatMap((l) => l.classifications),
  );
  const staff = new Map<string, { n: number; wages: number }>();
  const count = (orgId: string, wageDailyMinor: number) => {
    const org = core.organizations.get(orgId);
    if (
      !org ||
      org.placeId !== town ||
      org.outsideFlow !== undefined ||
      !kinds.has(org.classification ?? "")
    )
      return;
    const row = staff.get(orgId) ?? { n: 0, wages: 0 };
    row.n += 1;
    row.wages += wageDailyMinor;
    staff.set(orgId, row);
  };
  for (const job of core.jobs.values())
    if (job.endsAt === undefined) count(job.organizationId, job.wageDailyMinor);
  const rt = residentsRuntime(core);
  if (rt)
    for (const job of rt.jobs.values())
      if (!core.jobs.has(job.id)) count(job.organizationId, job.wageDailyMinor);
  const out = new Map<string, ProviderFirm[]>();
  for (const [orgId, row] of [...staff].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const kind = core.organizations.get(orgId)!.classification!;
    out.set(kind, [
      ...(out.get(kind) ?? []),
      {
        organizationId: orgId,
        staff: row.n,
        wageDailyMinor: row.wages / row.n,
      },
    ]);
  }
  return out;
}

/** The contract a government's body awarded for one spending line. */
export interface ContractAward {
  readonly id: string;
  readonly organizationId: string;
}

/** What the contracts module gives the treasury: who won a line's work, and a record of each payment. */
export interface ContractAwarder {
  award(
    api: CoreAPI,
    input: {
      readonly gov: GovernmentRow;
      readonly line: string;
      readonly monthlyMinor: number;
      readonly firms: readonly ProviderFirm[];
    },
  ): ContractAward | null;
  paid(
    api: CoreAPI,
    awardId: string,
    payment: { readonly id: string; readonly amountMinor: number },
  ): void;
}
/** How a government's body chooses among bids: the contracts module carries it (`contractAwarder`). */
function contractAwarderOf(api: CoreAPI): ContractAwarder | undefined {
  return carriersOf(api.state, "contractAwarder")[0]?.contractAwarder as
    ContractAwarder | undefined;
}

/** What this treasury couldn't cover of its opening employers' wages, by the core's own record. */
function publicPayShortfallOf(api: CoreAPI, gov: GovernmentRow): number {
  let total = 0;
  for (const [authorityId, link] of publicPayTreasuries(api.state))
    if (link.treasuryId === gov.organizationId)
      total += api.publicPayShortfallMinor(authorityId);
  return total;
}

/**
 * What the country tier's states withheld from pay in the last month it stepped, in dollars:
 * the federal income tax and the two payroll taxes, summed over every state's rest (the part
 * the town's own records count is paid by the town's own people, so it is not here).
 */
export interface CountryWithholding {
  readonly month: number;
  readonly federalIncome: number;
  readonly federalPayroll: number;
  /** The mean month of the federal income tax the tier withheld over its last twelve months (the year a re-budgeted plan was set from). */
  readonly yearMeanFederalIncome: number;
}
/**
 * What the country tier's states withheld in the last month each stepped, read from the macro
 * module's own table (this file cannot import the module). Each state's row is its rest: the
 * part the town's own records count is taken out before the state steps, so the town's own
 * people are not counted twice. None where the world keeps no tier.
 */
function countryWithholdingOf(api: CoreAPI): CountryWithholding | undefined {
  if (!(api.state as CoreState).modules.has("macro")) return undefined;
  let month = 0;
  let federalIncome = 0;
  let federalPayroll = 0;
  const incomeByMonth = new Map<number, number>();
  for (const row of allCountryStates(api)) {
    const moved = row.whatMoved;
    const last = moved[moved.length - 1];
    if (!last) continue;
    month = Math.max(month, last.month);
    for (const step of moved)
      for (const line of step.withheld)
        if (line.level === "federal" && line.tax === "income")
          incomeByMonth.set(
            step.month,
            (incomeByMonth.get(step.month) ?? 0) + line.dollars,
          );
    for (const line of last.withheld) {
      if (line.level !== "federal") continue;
      if (line.tax === "income") federalIncome += line.dollars;
      else federalPayroll += line.dollars;
    }
  }
  const lastYear = [...incomeByMonth.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-treasuryParameter("monthsPerYear"))
    .map(([, dollars]) => dollars);
  const yearMeanFederalIncome = lastYear.length
    ? lastYear.reduce((a, v) => a + v, 0) / lastYear.length
    : 0;
  return month > 0
    ? { month, federalIncome, federalPayroll, yearMeanFederalIncome }
    : undefined;
}

/**
 * What a treasury receives from outside the town's flows in a month: each
 * revenue line, less the part the town's own flows pay (withholding, sales
 * tax, property tax). A line with named payers (charges and fees among them)
 * is paid by them, not here.
 */
export function outsideRevenueMonthly(
  api: CoreAPI,
  gov: GovernmentRow,
  budget: BudgetRow,
  aided: ReadonlySet<string>,
  /** Lines the country tier's own withholding pays instead (federal income tax). */
  paidByTier: ReadonlySet<string> = new Set(),
): number {
  const away = 1 - townShareOf(api, gov);
  let annual = 0;
  for (const [line, amount] of Object.entries(budget.revenueMinor)) {
    if (aided.has(`${gov.level}|${line}`)) continue;
    if (paidByTier.has(line)) continue;
    // A line with named payers is paid by them on its due dates, below.
    if (PAYERS.lines[line]) continue;
    annual += TOWN_PAID_LINES.has(line) ? amount * away : amount;
  }
  return Math.round(annual / treasuryParameter("monthsPerYear"));
}

/**
 * The share of a revenue line the government's own payers fund: a property, sales, income or payroll line's
 * town share (`townShareOf`). The rest of that line, and every other line, is paid at plan from outside by
 * `outsideRevenueMonthly`, the named installments and the country tier.
 */
export function payerShareOfLine(
  api: CoreAPI,
  gov: GovernmentRow,
  line: string,
): number {
  return TOWN_PAID_LINES.has(line) ? townShareOf(api, gov) : 0;
}

/**
 * What a treasury was paid at plan between two dates: the monthly outside stand-in, each named installment
 * (the outside's part and the part the town's own payers credited toward it) and the tier's payments, each
 * recorded where it was paid. What a treasury collected over the same months, less this, is what its own
 * payers sent.
 */
export function paidAtPlanMinor(
  api: CoreAPI,
  gov: GovernmentRow,
  from: string,
  to: string,
): number {
  let paid = 0;
  for (const m of treasuryMonthsOf(api, gov.id))
    if (m.date >= from && m.date < to) paid += m.revenueFromOutsideMinor;
  for (const t of table(api, "taxPayments").query("byGovernment", [
    gov.id,
  ]) as unknown as {
    date: string;
    amountMinor: number;
    townPaidMinor: number;
  }[])
    if (t.date >= from && t.date < to) paid += t.amountMinor + t.townPaidMinor;
  return paid;
}

/** Revenue lines a treasury in the game pays as aid, by payee level. */
export function aidedLines(
  api: CoreAPI,
  govs: readonly GovernmentRow[] = governments(api),
): Set<string> {
  const levels = new Set(govs.map((g) => g.level));
  return new Set(
    DATA.aid.flows
      .filter((f) => levels.has(f.payer as GovernmentRow["level"]))
      .map((f) => `${f.payee}|${f.revenueLine}`),
  );
}

/**
 * What an account's standing payments ask of it from today to the next
 * monthly close: each obligation due by then, with what it already owes.
 */
function standingDue(api: CoreAPI, account: string, date: string): number {
  const next = new Date(
    Date.UTC(
      Number(date.slice(0, 4)),
      Number(date.slice(5, 7)),
      Number(date.slice(8, 10)),
    ),
  )
    .toISOString()
    .slice(0, 10);
  return api
    .accounts()
    .obligationsFrom(account)
    .filter((row) => row.nextDueAt !== undefined && row.nextDueAt <= next)
    .reduce(
      (sum, row) =>
        sum + row.amountMinor + (row.accruesArrears ? row.arrearsMinor : 0),
      0,
    );
}

/** The law series that sets the statutory debt limit, in dollars of total public debt. */
export const DEBT_LIMIT = "debt-limit";

/**
 * The statutory debt limit in this world's debt held by the public: the
 * public-held debt at the last record plus the room the limit leaves over the
 * total debt then, moved by the same factor that sized this world's opening
 * debt. The limit is the one Congress has in force (`DEBT_LIMIT`); before any
 * act sets it, the opening one (P.L. 119-21 sec. 72001: $41.1 trillion).
 * stopgapId: SG-LAWS-debt-limit-opening-statute
 */
function debtLimitMinor(api: CoreAPI, holders: readonly DebtRow[]): number {
  const budget = federalBudget as unknown as {
    debtHeldByPublic: Record<string, number>;
    totalPublicDebt: Record<string, number>;
    debtLimit: number;
  };
  const enacted = api.state.modules.has(LAWS_MODULE_ID)
    ? lawInForce(api, DEBT_LIMIT).levels.find(
        (l) => l.level === "federal" && typeof l.row?.value === "number",
      )?.row
    : undefined;
  if (!enacted) api.stopgap("SG-LAWS-debt-limit-opening-statute");
  const limit = enacted?.value ?? budget.debtLimit;
  const held = budget.debtHeldByPublic[DEBT.balanceAsOf] ?? 0;
  const lastDate = Object.keys(budget.totalPublicDebt).sort().pop()!;
  const room = limit - budget.totalPublicDebt[lastDate]!;
  const opening = holders.reduce(
    (n, h) => n + balanceOf(h) - borrowedOf(h) + h.repaidMinor,
    0,
  );
  const factor = held > 0 ? opening / (held * 100) : 1;
  return Math.round(
    ((budget.debtHeldByPublic[lastDate] ?? held) + room) * 100 * factor,
  );
}

/** The statutory debt limit in this world's public-held debt, in minor units, for tests and screens. */
export function federalDebtLimit(api: CoreAPI): number {
  return debtLimitMinor(api, federalDebtOf(api));
}

const PAY_FOR_DEBT_LIMIT =
  "us-federal-positions:budget.pay-for-a-higher-debt-limit";

/**
 * The U.S. Treasury borrows an amount from the groups that hold its debt, in
 * their shares, into its account; returns what each group lent. Where
 * Congress has made a higher debt limit something to pay for, the statutory
 * limit holds and the Treasury borrows no more than the room under it; the
 * month's payments are then prorated by the close (the same rule as any
 * treasury short of cash). Otherwise the limit is raised whenever it binds.
 * stopgapId: SG-LAWS-debt-limit-binding
 */
function borrowFederal(
  api: CoreAPI,
  gov: GovernmentRow,
  outside: string,
  wantedMinor: number,
): Record<string, number> {
  const accounts = api.accounts();
  const date = api.state.date;
  const lent: Record<string, number> = {};
  const holders = federalDebtOf(api);
  let amountMinor = wantedMinor;
  const limitLaw = api.state.modules.has(LAWS_MODULE_ID)
    ? lawInForce(api, PAY_FOR_DEBT_LIMIT)
    : null;
  if (limitLaw?.value === 1) {
    api.stopgap("SG-LAWS-debt-limit-binding");
    const owed = holders.reduce((n, h) => n + balanceOf(h), 0);
    amountMinor = Math.max(
      0,
      Math.min(wantedMinor, debtLimitMinor(api, holders) - owed),
    );
    // The law reached the U.S. Treasury: its borrowing is held to the room under the limit.
    if (limitLaw.governing)
      lawApplied(api, {
        key: PAY_FOR_DEBT_LIMIT,
        lawId: limitLaw.governing.id,
        targetId: gov.organizationId,
        target: "organization",
        engine: BUDGETS_MODULE_ID,
        what: "borrowing-held-to-the-debt-limit",
        amountMinor: amountMinor - wantedMinor,
      });
  }
  const wanted = splitBy(amountMinor, holderShares(api));
  holders.forEach((holder, i) => {
    if (wanted[i]! <= 0) return;
    const paid = accounts.transfer({
      // What the holder has lent so far keeps each borrowing's id its own.
      id: `federal-borrowing:${holder.id}:${gov.id}:${date}:${debtBorrowedExact(holder)}`,
      from: accounts.main(outside),
      to: accounts.main(gov.organizationId),
      amountMinor: wanted[i]!,
      reasonKey: "federal-borrowing",
      source: {
        tag: "SOURCED",
        citation:
          "U.S. Treasury, Monthly Treasury Statement fiscal 2025: outlays beyond receipts are financed by borrowing from the public; the holders and their shares are src/core2/data/budgets/federal-debt.json",
        asOf: date,
      },
    }).paidMinor;
    lent[holder.id] = paid;
    const balance = addDebt(holder.balanceWhole, holder.balanceRest, paid);
    const borrowed = addDebt(holder.borrowedWhole, holder.borrowedRest, paid);
    table(api, "federalDebt").put({
      ...holder,
      balanceWhole: balance.whole,
      balanceRest: balance.rest,
      borrowedWhole: borrowed.whole,
      borrowedRest: borrowed.rest,
    } as unknown as ModuleRow);
  });
  return lent;
}

/**
 * A standing federal payment added between closes (a benefit from tomorrow),
 * or one it pays today (`todayMinor`: its share of Medicaid's part of the
 * month's care), is paid from what the U.S. Treasury holds; it borrows any
 * day what its account lacks for the payments due before the next close, as
 * it does at each close. A town's other treasuries pay what they hold.
 */
export function fundFederalStanding(api: CoreAPI, todayMinor = 0): void {
  const outside = outsideAccountOf(api);
  const gov = governments(api).find((g) => g.level === "federal");
  if (!outside || !gov) return;
  const main = api.accounts().main(gov.organizationId);
  const short =
    standingDue(api, main, api.state.date) +
    todayMinor -
    api.accounts().balance(main);
  if (short > 0) borrowFederal(api, gov, outside, short);
}

/**
 * How far the economy's tax base has moved since the plan was calibrated (the start of the first budget): the
 * nation's payroll jobs times hourly earnings (the wage bill) in the last
 * completed month over the same in the month the budget took effect. A tax's
 * installment is its plan times this, so receipts rise and fall with jobs and
 * pay, not with the plan alone. One when there is no macro record yet.
 * (SG-GOV-outside-revenue-base-national: the nation's wage bill stands for
 * every government's base until the states' own bases are read from the
 * regional rows.)
 */
/**
 * The revenue lines another government's budget pays into (federal aid, a state's local aid). What a treasury
 * receives on them is set by the payer's budget and by any law that moves the line, never by this government's own
 * collections, so a government's receipts for its own next budget leave them out.
 */
export function aidRevenueLines(): ReadonlySet<string> {
  return new Set(DATA.aid.flows.map((f) => f.revenueLine));
}

/**
 * What the world's own people, prices, debt and borrowing cost stand at in the last completed month: the drivers a
 * federal budget's lines move with from one year to the next (people the household lines reach, prices every
 * purchase is made at, the debt and its yield for interest). A budget row keeps the drivers it was written with, so
 * next year's budget reads the ratio, never a published level. None when the world keeps no macro record yet.
 */
export interface BudgetDrivers {
  readonly people: number;
  readonly prices: number;
  readonly debt: number;
  readonly yield: number;
}
export function budgetDrivers(api: CoreAPI): BudgetDrivers | undefined {
  if (!(api.state as CoreState).modules.has("macro")) return undefined;
  const debt = federalDebtOf(api).reduce((n, h) => n + balanceOf(h), 0);
  const months = allMacroMonths(api);
  let last: (typeof months)[number] | undefined;
  for (const m of months) if (!last || m.month > last.month) last = m;
  let people = 0;
  for (const row of allCountryStates(api))
    for (const cell of row.cells ?? []) people += cell.people;
  if (people <= 0 || !last || debt <= 0) return undefined;
  return {
    people,
    prices: last.priceIndex,
    debt,
    yield: Math.max(0.01, last.treasury10Pct),
  };
}

export function taxBaseIndex(
  api: CoreAPI,
  budgetStartsOn: string,
  lastMonth: string,
): number {
  if (!(api.state as CoreState).modules.has("macro")) return 1;
  api.stopgap("SG-GOV-outside-revenue-base-national");
  const row = (month: string) => macroMonthAt(api, month);
  const base = row(budgetStartsOn.slice(0, 7));
  const now = row(lastMonth);
  if (!base || !now) return 1;
  return (
    (now.payrollJobsThousands * now.hourlyEarnings) /
    (base.payrollJobsThousands * base.hourlyEarnings)
  );
}

/**
 * What a treasury took in since its last close: the credits to its accounts
 * on the cash journal's own per-owner totals, less the mark taken at the last
 * close, so every tax a payer sent straight to it counts, town payers' too.
 * A treasury's first close has no mark yet and reports the receipts the close
 * itself paid in.
 */
function collectedThisMonth(
  api: CoreAPI,
  gov: GovernmentRow,
  fromTheClose: number,
): number {
  const credited = Number(
    (api.state as CoreState).cashJournal.totalsByOwner.get(gov.organizationId)
      ?.grossCreditMinor ?? 0,
  );
  const prior = table(api, "creditMarks").get(gov.id) as unknown as
    { credited: number } | undefined;
  table(api, "creditMarks").put({
    id: gov.id,
    credited,
  } as unknown as ModuleRow);
  return prior ? Math.max(0, credited - prior.credited) : fromTheClose;
}

/** The month's close for every treasury: revenue in, then each budget line out, top down. */
/**
 * What the tier withheld under the federal income-tax rows in the month this treasury first read
 * it, the base later months are measured against. None while the tier has withheld nothing and
 * nothing is kept (a world whose federal law has no income tax at the start): that line stays on
 * its plan until there is a base to measure from.
 */
function tierBaseOf(
  api: CoreAPI,
  gov: GovernmentRow,
  tier: CountryWithholding,
  budget: BudgetRow,
): number | undefined {
  // Each budget's plan has its own base: the opening plan is the tax in the month it was first read; a plan
  // re-budgeted from a year's collections is that year's mean month, so growth is counted once, not again each year.
  const id = `${gov.id}:individualIncomeTax:${budget.id}`;
  const kept = table(api, "tierBases").get(id) as unknown as
    { dollars: number } | undefined;
  if (kept) return kept.dollars > 0 ? kept.dollars : undefined;
  const rebudgeted =
    budget.revenuePlanMonth !== undefined &&
    budget.revenuePlanMonth !== budget.startsOn.slice(0, 7);
  const dollars = rebudgeted ? tier.yearMeanFederalIncome : tier.federalIncome;
  if (dollars <= 0) return undefined;
  table(api, "tierBases").put({
    id,
    dollars,
    month: tier.month,
  } as unknown as ModuleRow);
  return dollars;
}

/**
 * The federal treasury's individual income tax from the country tier: the month's plan for what
 * the rest of the country pays (the line less the town's share) moves with what the tier's
 * workers had withheld under the federal income-tax rows in force, against the month the
 * treasury first read it. A federal rate change reaches this line the next month; the payers are
 * the tier's households and employers, recorded with the tier's month.
 */
function payFromTier(
  api: CoreAPI,
  gov: GovernmentRow,
  budget: BudgetRow,
  tier: CountryWithholding,
  base: number,
  outside: string,
  date: string,
  source: Source,
  namedCollected: Map<string, number>,
): void {
  const line = "individualIncomeTax";
  const planned = budget.revenueMinor[line] ?? 0;
  if (planned <= 0) return;
  const index = tier.federalIncome / base;
  const away = 1 - townShareOf(api, gov);
  const amount = Math.round(
    ((planned * away) / treasuryParameter("monthsPerYear")) * index,
  );
  if (amount <= 0) {
    // A tax at nothing pays nothing, and the month says so.
    table(api, "taxPayments").put({
      id: `treasury-withholding:${line}:country:${gov.id}:${date}`,
      governmentId: gov.id,
      line,
      payerId: "country-workers",
      payerName: "Workers and employers elsewhere in the country",
      dueOn: date,
      date,
      amountMinor: 0,
      installmentMinor: 0,
      baseIndex: index,
      townPaidMinor: 0,
      tierMonth: tier.month,
    } as unknown as ModuleRow);
    return;
  }
  const receipt = api.accounts().transfer({
    id: `treasury-withholding:${line}:country:${gov.id}:${date}`,
    from: api.accounts().main(outside),
    to: api.accounts().main(gov.organizationId),
    amountMinor: amount,
    reasonKey: "treasury-withholding",
    source,
  });
  table(api, "taxPayments").put({
    id: receipt.id,
    governmentId: gov.id,
    line,
    payerId: "country-workers",
    payerName: "Workers and employers elsewhere in the country",
    dueOn: date,
    date,
    amountMinor: receipt.paidMinor,
    installmentMinor: amount,
    baseIndex: index,
    townPaidMinor: 0,
    tierMonth: tier.month,
  } as unknown as ModuleRow);
  namedCollected.set(
    gov.id,
    (namedCollected.get(gov.id) ?? 0) + receipt.paidMinor,
  );
}

export function closeTreasuries(api: CoreAPI, source: Source): void {
  const outside = outsideAccountOf(api);
  if (!outside) return;
  const c = openClose(api, source, outside);
  payOutsideRevenue(c);
  payNamedInstallments(c);
  closeEachTreasury(c);
}

/** What the close reads once: the parameters, the governments in order, each one's budget, the aid lines and the country tier's withholding. */
function openClose(api: CoreAPI, source: Source, outside: string) {
  for (const rule of fieldsOf(api.state, "treasuryRule")) rule(api);
  const accounts = api.accounts();
  const date = api.state.date;
  const months = treasuryParameter("monthsPerYear");
  const govs = [...governments(api)].sort(
    (a, b) =>
      LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.id.localeCompare(b.id),
  );
  const budgets = new Map(
    govs.map((g) => [g.id, budgetInForce(api, g.id)] as const),
  );
  const aided = aidedLines(api, govs);
  const fromOutside = new Map<string, number>();
  const namedCollected = new Map<string, number>();
  const tier = countryWithholdingOf(api);
  const tierBase = new Map<string, number>();
  if (tier)
    for (const gov of govs) {
      if (gov.level !== "federal") continue;
      const federal = budgets.get(gov.id);
      if (!federal) continue;
      const base = tierBaseOf(api, gov, tier, federal);
      if (base !== undefined) tierBase.set(gov.id, base);
    }
  return {
    api,
    source,
    outside,
    accounts,
    date,
    months,
    govs,
    budgets,
    aided,
    fromOutside,
    namedCollected,
    tier,
    tierBase,
  };
}

type Close = ReturnType<typeof openClose>;

/** The outside revenue each treasury takes in, and the country tier's withholding where the tier carries it. */
function payOutsideRevenue(c: Close): void {
  const {
    api,
    source,
    outside,
    accounts,
    date,
    govs,
    budgets,
    aided,
    fromOutside,
    namedCollected,
    tier,
    tierBase,
  } = c;
  for (const gov of govs) {
    const budget = budgets.get(gov.id);
    if (!budget) continue;
    const base = tierBase.get(gov.id);
    const monthly = outsideRevenueMonthly(
      api,
      gov,
      budget,
      aided,
      base !== undefined ? new Set(["individualIncomeTax"]) : undefined,
    );
    if (tier && base !== undefined)
      payFromTier(
        api,
        gov,
        budget,
        tier,
        base,
        outside,
        date,
        source,
        namedCollected,
      );
    if (monthly <= 0) continue;
    const receipt = accounts.transfer({
      id: `outside-revenue:${gov.id}:${date}`,
      from: accounts.main(outside),
      to: accounts.main(gov.organizationId),
      amountMinor: monthly,
      reasonKey: "outside-revenue",
      source,
    });
    fromOutside.set(gov.id, receipt.paidMinor);
    table(api, "outsideRevenue").put({
      id: receipt.id,
      governmentId: gov.id,
      date,
      amountMinor: receipt.paidMinor,
    } as unknown as ModuleRow);
  }
}

/** The taxes with named payers: each installment due last month, paid by its group of payers. */
function payNamedInstallments(c: Close): void {
  const {
    api,
    source,
    outside,
    accounts,
    date,
    govs,
    budgets,
    namedCollected,
  } = c;
  // The taxes with named payers: each installment due last month is paid by
  // its group of payers, the due date recorded.
  const lastMonth = new Date(
    Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 2, 1),
  )
    .toISOString()
    .slice(0, 7);
  const dueMonth = Number(lastMonth.slice(5, 7));
  for (const gov of govs) {
    const budget = budgets.get(gov.id);
    if (!budget) continue;
    for (const [line, rule] of Object.entries(PAYERS.lines)) {
      const annual = budget.revenueMinor[line] ?? 0;
      if (annual <= 0 || !rule.dueMonths.includes(dueMonth)) continue;
      // What the town's own payers already paid on this line comes off the
      // installment, the rest carrying to the next one.
      // The plan's installment moved by the economy's tax base since the budget year began.
      const baseIndex = taxBaseIndex(
        api,
        budget.revenuePlanMonth ?? budget.startsOn.slice(0, 7),
        lastMonth,
      );
      const installment = Math.round(
        (annual / rule.dueMonths.length) * baseIndex,
      );
      const townId = `${gov.id}:${line}`;
      const townPaid =
        (
          table(api, "townRevenue").get(townId) as unknown as
            { minor: number } | undefined
        )?.minor ?? 0;
      const credited = Math.min(townPaid, installment);
      table(api, "townRevenue").put({
        id: townId,
        minor: townPaid - credited,
      } as unknown as ModuleRow);
      const receipt = accounts.transfer({
        id: `${rule.transfer ?? "treasury-tax"}:${line}:${rule.payer.id}:${gov.id}:${date}`,
        from: accounts.main(outside),
        to: accounts.main(gov.organizationId),
        amountMinor: installment - credited,
        reasonKey: rule.transfer ?? "treasury-tax",
        source,
      });
      table(api, "taxPayments").put({
        id: receipt.id,
        governmentId: gov.id,
        line,
        payerId: rule.payer.id,
        payerName: rule.payer.name,
        dueOn: `${lastMonth}-${String(rule.dueDay).padStart(2, "0")}`,
        date,
        amountMinor: receipt.paidMinor,
        installmentMinor: installment,
        baseIndex,
        townPaidMinor: credited,
      } as unknown as ModuleRow);
      namedCollected.set(
        gov.id,
        (namedCollected.get(gov.id) ?? 0) + receipt.paidMinor + credited,
      );
    }
  }
}

/** What the close sets up for every treasury: who provides each line's work, the aid received, the rows recorded for the laws that raised a line, and a line sum. */
function openRun(c: Close) {
  const { api } = c;
  const providers = providersIndex(api);
  const aidReceived = new Map<string, number>();
  // The rows the laws that raised a line were recorded on this close, and the
  // keys they could have been recorded under.
  const lineLawRows = new Set<string>();
  const lineLawKeys = new Set(
    fieldsOf(api.state, "lineAdditions").flatMap((a) => a.keys),
  );
  const total = (lines: Readonly<Record<string, number>>) =>
    Object.values(lines).reduce((a, b) => a + b, 0);
  return { ...c, providers, aidReceived, lineLawRows, lineLawKeys, total };
}
type Run = ReturnType<typeof openRun>;
type Gov = Close["govs"][number];
type Budget = NonNullable<ReturnType<Close["budgets"]["get"]>>;
type Planned = ReturnType<typeof planTreasury>;
type Funded = Planned & ReturnType<typeof fundTreasury>;

/** Each treasury's own close, in the order of the governments. */
function closeEachTreasury(c: Close): void {
  const r = openRun(c);
  for (const gov of r.govs) closeTreasury(r, gov);
  settleClose(r);
}

/** The close's last words: the reserves swept, the federal surplus repaid, the line laws ended, Social Security's level applied and the landed money attributed. */
function settleClose(r: Run): void {
  const {
    api,
    source,
    outside,
    date,
    govs,
    budgets,
    lineLawRows,
    lineLawKeys,
  } = r;
  sweepReserves(api, govs, budgets, outside, date, source);
  repayFederalSurplus(api, govs, outside, date);
  endLineLaws(api, lineLawKeys, lineLawRows);
  applySocialSecurityLevel(api);
  attributeLanded(api);
}

/** One treasury's close: it carries its lines or passes them on, plans the month, pays it and keeps it. */
function closeTreasury(r: Run, gov: Gov): void {
  const budget = r.budgets.get(gov.id);
  if (!budget) return;
  if (carryThrough(r, gov, budget)) return;
  const planned = planTreasury(r, gov, budget);
  const funded = { ...planned, ...fundTreasury(r, gov, budget, planned) };
  keepTreasuryMonth(r, gov, budget, funded);
}

/** A treasury that carries no lines of its own passes what it collected to the government below that carries the budget. */
function carryThrough(r: Run, gov: Gov, budget: Budget): boolean {
  const {
    api,
    source,
    accounts,
    date,
    govs,
    budgets,
    fromOutside,
    namedCollected,
    aidReceived,
    total,
  } = r;
  // Where the finances record a jurisdiction's whole government at a lower
  // level (one government doing both jobs), this treasury carries no lines
  // of its own: what it collects passes to the government below that
  // carries the budget.
  if (!total(budget.spendingMinor) && !total(budget.revenueMinor)) {
    const carrier = govs.find(
      (g) =>
        LEVEL_ORDER[g.level] > LEVEL_ORDER[gov.level] &&
        total(budgets.get(g.id)?.spendingMinor ?? {}) > 0,
    );
    const main = accounts.main(gov.organizationId);
    const held = Math.max(0, accounts.balance(main));
    const paymentIds: string[] = [];
    if (carrier && held > 0) {
      const id = `treasury-aid:${gov.id}:${carrier.id}:passThrough:${date}`;
      const paid = accounts.transfer({
        id,
        from: main,
        to: accounts.main(carrier.organizationId),
        amountMinor: held,
        reasonKey: "treasury-aid",
        source,
      }).paidMinor;
      aidReceived.set(carrier.id, (aidReceived.get(carrier.id) ?? 0) + paid);
      paymentIds.push(id);
    }
    table(api, "treasuryMonths").put({
      id: `treasury-month:${gov.id}:${date}`,
      governmentId: gov.id,
      date,
      budgetId: budget.id,
      revenueFromOutsideMinor: fromOutside.get(gov.id) ?? 0,
      collectedMinor: collectedThisMonth(
        api,
        gov,
        (fromOutside.get(gov.id) ?? 0) +
          (namedCollected.get(gov.id) ?? 0) +
          (aidReceived.get(gov.id) ?? 0),
      ),
      publicPayShortfallMinor: publicPayShortfallOf(api, gov),
      aidReceivedMinor: aidReceived.get(gov.id) ?? 0,
      aidPaidMinor: carrier ? held : 0,
      borrowedMinor: 0,
      borrowedByHolder: {},
      interestByHolder: {},
      lines: {},
      paymentIds,
    } satisfies TreasuryMonthRow as unknown as ModuleRow);
    return true;
  }
  return false;
}

/** What the treasury owes this month: its lines since the last close, what each is due, the aid it sends and how its purchases are shared with the town's businesses. */
function planTreasury(r: Run, gov: Gov, budget: Budget) {
  const { api, months, govs, budgets, providers } = r;
  const sinceClose = sinceCloseOf(api, gov.id);
  const since = sinceClose.lines;
  const chargedSince = sinceClose.charged ?? {};
  table(api, "sinceClose").put({ id: gov.id, lines: {} } as ModuleRow);
  const inTown: Record<string, number> = { ...since };
  for (const carrier of carriersOf(api.state, "linePayments"))
    for (const [line, minor] of Object.entries(carrier.linePayments!(api, gov)))
      inTown[line] = (inTown[line] ?? 0) + minor;
  // A line pays its twelfth and whatever it fell short last month.
  const owed =
    (
      table(api, "arrears").get(gov.id) as unknown as
        { lines: Record<string, number> } | undefined
    )?.lines ?? {};
  const due: Record<string, number> = {};
  // A state's interest this month is its twelfth at what it now pays to borrow.
  const interest = gov.level === "state" ? interestFactor(api) : 1;
  for (const [line, amount] of Object.entries(budget.spendingMinor))
    due[line] = Math.round(
      (amount / months) * (line === INTEREST_LINE ? interest : 1),
    );
  for (const [line, minor] of Object.entries(owed))
    due[line] = (due[line] ?? 0) + minor;
  // Aid to each lower treasury, charged to the lines that carry it.
  const aid: AidPayment[] = [];
  for (const flow of DATA.aid.flows) {
    if (flow.payer !== gov.level) continue;
    for (const to of govs.filter((g) => g.level === flow.payee)) {
      const minor = Math.round(
        (budgets.get(to.id)?.revenueMinor[flow.revenueLine] ?? 0) / months,
      );
      if (minor > 0) aid.push({ to, line: flow.revenueLine, minor });
    }
  }
  // A bill that moved a grant line moves that line's part of the aid: a
  // raise is paid on top, under the bill's own payment id; a cut comes off.
  const lineChanges =
    gov.level === "federal"
      ? grantLineChanges(api, gov, budget, aid)
      : { added: [], cut: [] };
  const lineAid = lineChanges.added;
  const baseAidTotal = aid.reduce((s, a) => s + a.minor, 0);
  aid.push(...lineAid);
  const aidTotal = aid.reduce((s, a) => s + a.minor, 0);
  const fromLines = (DATA.aid.fromLines[gov.level] ?? []).filter(
    (l) => (due[l] ?? 0) > 0,
  );
  const fromDue = fromLines.reduce((s, l) => s + due[l]!, 0);
  const aidCharged: Record<string, number> = {};
  let charged = 0;
  fromLines.forEach((line, i) => {
    const share =
      i === fromLines.length - 1
        ? Math.min(due[line]!, baseAidTotal - charged)
        : Math.min(
            due[line]!,
            Math.round((baseAidTotal * due[line]!) / fromDue),
          );
    aidCharged[line] = Math.max(0, share);
    charged += aidCharged[line]!;
  });
  // What a bill added to a line's aid is charged to that line.
  for (const a of lineAid)
    aidCharged[a.from!] = Math.min(
      due[a.from!] ?? 0,
      (aidCharged[a.from!] ?? 0) + a.minor,
    );
  // The town's share of each line's purchases, to the town's businesses.
  const share = townShareOf(api, gov);
  const awarded: Record<string, ContractAward> = {};
  const plan: Record<string, { providers: number; outside: number }> = {};
  for (const [line, d] of Object.entries(due)) {
    const left = Math.max(0, d - (inTown[line] ?? 0) - (aidCharged[line] ?? 0));
    const rule = DATA.providers.lines[line];
    const firms = rule
      ? rule.classifications.flatMap((k) => providers.get(k) ?? [])
      : [];
    const bought = rule
      ? Math.min(left, Math.round(d * share * rule.purchasedShare.value))
      : 0;
    // The body chooses among the town's firms; with no firm, or no
    // contracts engine, the purchase goes to the outside account.
    const awarder = contractAwarderOf(api);
    const award =
      bought > 0 && firms.length && awarder
        ? awarder.award(api, {
            gov,
            line,
            monthlyMinor: bought,
            firms,
          })
        : null;
    const providerMinor = award ? bought : 0;
    if (award) awarded[line] = award;
    plan[line] = { providers: providerMinor, outside: left - providerMinor };
  }
  const need =
    aidTotal +
    Object.values(plan).reduce((s, p) => s + p.providers + p.outside, 0);
  return {
    chargedSince,
    inTown,
    due,
    aid,
    lineChanges,
    aidTotal,
    aidCharged,
    awarded,
    plan,
    need,
  };
}

/** Paying the month: what the treasury holds, what the federal treasury borrows, each line paid in order, and the aid sent down. */
function fundTreasury(r: Run, gov: Gov, budget: Budget, a: Planned) {
  const { api, source, outside, accounts, date, aidReceived, lineLawRows } = r;
  const { aid, lineChanges, need } = a;
  const main = accounts.main(gov.organizationId);
  // The next month's wages, and any earned and unpaid, are kept back from
  // the lines so the payroll is paid first (a treasury that spent it all at
  // each close left its own employees unpaid).
  // The federal treasury keeps back a month of the standing payments laws
  // set up from its account (a Medicaid share, a benefit): they fall due on
  // their own dates between closes, and its daily receipts alone do not
  // cover them in a small town, so the month's borrowing leaves them funded.
  let have =
    accounts.balance(main) -
    (gov.level === "federal"
      ? standingReserve(api, main)
      : payrollReserve(api, gov));
  let borrowed = 0;
  const borrowedByHolder: Record<string, number> = {};
  const interestByHolder: Record<string, number> = {};
  if (gov.level === "federal" && have < need) {
    // The U.S. Treasury borrows what the month's payments need beyond what
    // it holds (past the month of standing payments it keeps back), issued
    // to the groups that hold its debt in their shares.
    Object.assign(
      borrowedByHolder,
      borrowFederal(api, gov, outside, need - have),
    );
    borrowed = Object.values(borrowedByHolder).reduce((n, v) => n + v, 0);
    have += borrowed;
  }
  const scale = need > 0 ? Math.min(1, Math.max(0, have) / need) : 1;
  const paymentIds: string[] = [];
  const pay = (
    id: string,
    to: string,
    amount: number,
    reasonKey: string,
  ): number => {
    const amountMinor = Math.floor(amount * scale);
    if (amountMinor <= 0) return 0;
    const receipt = accounts.transfer({
      id,
      from: main,
      to,
      amountMinor,
      reasonKey,
      source,
      partial: true,
    });
    if (receipt.paidMinor > 0) paymentIds.push(id);
    return receipt.paidMinor;
  };
  /**
   * One payment to a payee, with each law that raised the line paying its
   * share under its own payment id (which names the law row) and recording
   * whom it reached: the firm that won the line's work, and the town's
   * outside market, where the payee groups elsewhere are paid.
   */
  const payOut = (
    id: string,
    to: string,
    amount: number,
    reasonKey: string,
    raised: readonly RaisedBy[],
    payeeId: string,
  ) => {
    const parts: { id: string; paid: number }[] = [];
    let rest = amount;
    for (const law of raised) {
      const part = Math.floor(amount * law.share);
      if (part <= 0) continue;
      rest -= part;
      const lawPaymentId = `${id.slice(0, id.length - date.length - 1)}:${law.lawId}:${date}`;
      const paid = pay(lawPaymentId, to, part, reasonKey);
      if (paid <= 0) continue;
      parts.push({ id: lawPaymentId, paid });
      lawApplied(api, {
        key: law.key,
        lawId: law.lawId,
        targetId: payeeId,
        target: "organization",
        engine: BUDGETS_MODULE_ID,
        what: law.what,
        amountMinor: paid,
      });
      lineLawRows.add(`applied|${law.key}|${payeeId}`);
    }
    const base = pay(id, to, rest, reasonKey);
    return {
      base,
      parts,
      paid: base + parts.reduce((n, part) => n + part.paid, 0),
    };
  };
  let aidPaid = 0;
  for (const a of aid) {
    const paid = pay(
      a.law
        ? `treasury-aid:${gov.id}:${a.to.id}:${a.line}:${a.from}:${a.law.lawId}:${date}`
        : `treasury-aid:${gov.id}:${a.to.id}:${a.line}:${date}`,
      accounts.main(a.to.organizationId),
      a.minor,
      "treasury-aid",
    );
    aidPaid += paid;
    aidReceived.set(a.to.id, (aidReceived.get(a.to.id) ?? 0) + paid);
    if (a.law && paid > 0) {
      // The government the bill's money reached, and how much.
      lawApplied(api, {
        key: a.law.key,
        lawId: a.law.lawId,
        targetId: a.to.id,
        target: "government",
        engine: BUDGETS_MODULE_ID,
        what: a.law.what,
        amountMinor: paid,
        received: true,
      });
      lineLawRows.add(`applied|${a.law.key}|${a.to.id}`);
    }
  }
  // A bill that cut a grant line reached each government by the aid it no
  // longer sends.
  for (const cut of lineChanges.cut) {
    lawApplied(api, {
      key: cut.law.key,
      lawId: cut.law.lawId,
      targetId: cut.to.id,
      target: "government",
      engine: BUDGETS_MODULE_ID,
      what: cut.law.what,
      amountMinor: -cut.minor,
      received: true,
    });
    lineLawRows.add(`applied|${cut.law.key}|${cut.to.id}`);
  }
  return {
    borrowed,
    borrowedByHolder,
    interestByHolder,
    paymentIds,
    pay,
    payOut,
    aidPaid,
  };
}

/** The month kept: each line's payment, what was left short, and the treasury's month row. */
function keepTreasuryMonth(r: Run, gov: Gov, budget: Budget, a: Funded): void {
  const {
    api,
    outside,
    accounts,
    date,
    fromOutside,
    namedCollected,
    aidReceived,
    lineLawKeys,
  } = r;
  const {
    chargedSince,
    inTown,
    due,
    aidTotal,
    aidCharged,
    awarded,
    plan,
    borrowed,
    borrowedByHolder,
    interestByHolder,
    paymentIds,
    pay,
    payOut,
    aidPaid,
  } = a;
  const lines: Record<string, TreasuryLine> = {};
  for (const [line, d] of Object.entries(due)) {
    const p = plan[line]!;
    let providersPaid = 0;
    const winner = awarded[line];
    const raised = raisedBy(api, gov, line, budget.spendingMinor[line] ?? 0);
    lineLawKeys.add(`budget-line:${line}`);
    if (winner) {
      const id = `treasury:${gov.id}:budget-line:${line}:${winner.organizationId}:${date}`;
      const out = payOut(
        id,
        accounts.main(winner.organizationId),
        p.providers,
        `treasury-spending:${line}`,
        raised,
        winner.organizationId,
      );
      providersPaid = out.paid;
      if (out.base > 0)
        contractAwarderOf(api)?.paid(api, winner.id, {
          id,
          amountMinor: out.base,
        });
      for (const part of out.parts)
        contractAwarderOf(api)?.paid(api, winner.id, {
          id: part.id,
          amountMinor: part.paid,
        });
    }
    let outsidePaid = 0;
    if (gov.level === "federal" && line === DEBT.interestLine) {
      // Net interest is paid to the groups that hold the debt, by what each holds.
      const holders = federalDebtOf(api);
      const owed = splitBy(p.outside, holders.map(balanceOf));
      holders.forEach((holder, i) => {
        const paid = pay(
          `treasury-interest:${holder.id}:${gov.id}:${date}`,
          accounts.main(outside),
          owed[i]!,
          "treasury-interest",
        );
        if (paid <= 0) return;
        outsidePaid += paid;
        interestByHolder[holder.id] = paid;
        const row = table(api, "federalDebt").get(
          holder.id,
        ) as unknown as DebtRow;
        table(api, "federalDebt").put({
          ...row,
          interestPaidMinor: row.interestPaidMinor + paid,
        } as unknown as ModuleRow);
      });
    } else {
      // The part of the line that leaves the town goes to the groups the
      // line pays, each by its share of the line.
      const shares = payeeShares(api, line);
      const groups = Object.entries(shares);
      const owed = splitBy(
        p.outside,
        groups.map(([, share]) => share),
      );
      groups.forEach(([payeeId], i) => {
        const payee = PAYEES.payees[payeeId]!;
        const id = `${PAYEE_PREFIX[payee.kind]}:${payeeId}:${gov.id}:budget-line:${line}:${date}`;
        const out = payOut(
          id,
          accounts.main(outside),
          owed[i]!,
          `treasury-spending:${payee.kind}`,
          raised,
          api.state.organizations.get(outside)?.placeId ?? outside,
        );
        if (out.paid <= 0) return;
        outsidePaid += out.paid;
        for (const [rowId, paid] of [
          [id, out.base] as const,
          ...out.parts.map((part) => [part.id, part.paid] as const),
        ])
          if (paid > 0)
            table(api, "spendingPayments").put({
              id: rowId,
              governmentId: gov.id,
              line,
              payeeId,
              payeeName: payee.name,
              kind: payee.kind,
              date,
              amountMinor: paid,
            } as unknown as ModuleRow);
      });
    }
    const aidLine = aidCharged[line] ?? 0;
    // Aid is paid in full before the lines when it can be; charge it at the paid rate.
    const aidPaidLine =
      aidTotal > 0 ? Math.round((aidLine * aidPaid) / aidTotal) : 0;
    lines[line] = {
      dueMinor: d,
      inTownMinor: inTown[line] ?? 0,
      ...(chargedSince[line] ? { chargedMinor: chargedSince[line] } : {}),
      aidMinor: aidPaidLine,
      providersMinor: providersPaid,
      outsideMinor: outsidePaid,
      shortMinor: Math.max(
        0,
        d - (inTown[line] ?? 0) - aidPaidLine - providersPaid - outsidePaid,
      ),
    };
  }
  // In-town pay on a line the budget doesn't carry is still spending from it.
  for (const [line, minor] of Object.entries(inTown))
    if (!lines[line] && minor > 0)
      lines[line] = {
        dueMinor: 0,
        inTownMinor: minor,
        ...(chargedSince[line] ? { chargedMinor: chargedSince[line] } : {}),
        aidMinor: 0,
        providersMinor: 0,
        outsideMinor: 0,
        shortMinor: 0,
      };
  const short: Record<string, number> = {};
  for (const [line, row] of Object.entries(lines))
    if (row.shortMinor > 0) short[line] = row.shortMinor;
  table(api, "arrears").put({ id: gov.id, lines: short } as ModuleRow);
  table(api, "treasuryMonths").put({
    id: `treasury-month:${gov.id}:${date}`,
    governmentId: gov.id,
    date,
    budgetId: budget.id,
    revenueFromOutsideMinor: fromOutside.get(gov.id) ?? 0,
    collectedMinor: collectedThisMonth(
      api,
      gov,
      (fromOutside.get(gov.id) ?? 0) +
        (namedCollected.get(gov.id) ?? 0) +
        (aidReceived.get(gov.id) ?? 0),
    ),
    publicPayShortfallMinor: publicPayShortfallOf(api, gov),
    aidReceivedMinor: aidReceived.get(gov.id) ?? 0,
    aidPaidMinor: aidPaid,
    borrowedMinor: borrowed,
    borrowedByHolder,
    interestByHolder,
    lines,
    paymentIds,
  } satisfies TreasuryMonthRow as unknown as ModuleRow);
}

/**
 * What a state or local treasury holds above its reserve is invested outside
 * the town (trust funds, securities), as real governments do with a surplus,
 * so a Census year that ran a surplus does not pile up in the account month
 * after month (SG-GOV-reserve-sweep). The federal treasury pays down its
 * debt instead (`repayFederalSurplus`).
 */
function sweepReserves(
  api: CoreAPI,
  govs: readonly GovernmentRow[],
  budgets: ReadonlyMap<string, BudgetRow | undefined>,
  outside: string,
  date: string,
  source: Source,
): void {
  const accounts = api.accounts();
  for (const gov of govs) {
    const budget = budgets.get(gov.id);
    if (!budget || gov.level === "federal") continue;
    const yearly = Object.values(budget.spendingMinor).reduce(
      (a, v) => a + v,
      0,
    );
    const main = accounts.main(gov.organizationId);
    const keep =
      (yearly / treasuryParameter("monthsPerYear")) *
        treasuryParameter("reserveMonthsOfSpending") +
      payrollReserve(api, gov);
    const excess = Math.floor(accounts.balance(main) - keep);
    if (excess <= 0) continue;
    const receipt = accounts.transfer({
      id: `reserve-sweep:${gov.id}:${date}`,
      from: main,
      to: accounts.main(outside),
      amountMinor: excess,
      reasonKey: "reserve-sweep",
      source,
    });
    table(api, "reserveSweeps").put({
      id: receipt.id,
      governmentId: gov.id,
      date,
      amountMinor: receipt.paidMinor,
    } as unknown as ModuleRow);
  }
}

/**
 * What the U.S. Treasury holds after the month's payments, above the month of
 * standing payments it keeps back, repays the groups that hold its debt, in
 * the shares of what each is owed: a surplus pays down debt held by the
 * public, as the Treasury does with one, and never piles up in its account.
 * Without it, a world whose receipts passed its spending kept every surplus
 * dollar: at Inarajan, Guam (seed 426e846c…a834) the account grew from $1
 * million in June 2031 to $777 billion that November, and the outside
 * market's net past 2^53 cents in year 13.
 */
function repayFederalSurplus(
  api: CoreAPI,
  govs: readonly GovernmentRow[],
  outside: string,
  date: string,
): void {
  const gov = govs.find((g) => g.level === "federal");
  if (!gov) return;
  const accounts = api.accounts();
  const main = accounts.main(gov.organizationId);
  const excess = Math.floor(
    accounts.balance(main) - standingReserve(api, main),
  );
  if (excess <= 0) return;
  const holders = federalDebtOf(api);
  const owed = holders.map((h) => balanceOf(h));
  const total = owed.reduce((a, b) => a + b, 0);
  if (total <= 0) return;
  const parts = splitBy(Math.min(excess, total), owed);
  holders.forEach((holder, i) => {
    const amountMinor = Math.min(parts[i]!, owed[i]!);
    if (amountMinor <= 0) return;
    const paid = accounts.transfer({
      id: `federal-repayment:${holder.id}:${gov.id}:${date}`,
      from: main,
      to: accounts.main(outside),
      amountMinor,
      reasonKey: "federal-repayment",
      source: {
        tag: "SOURCED",
        citation:
          "U.S. Treasury, Monthly Treasury Statement: a surplus of receipts over outlays reduces debt held by the public; the holders and their shares are src/core2/data/budgets/federal-debt.json",
        asOf: date,
      },
    }).paidMinor;
    if (paid <= 0) return;
    const balance = subtractDebt(holder.balanceWhole, holder.balanceRest, paid);
    table(api, "federalDebt").put({
      ...holder,
      balanceWhole: balance.whole,
      balanceRest: balance.rest,
      repaidMinor: holder.repaidMinor + paid,
    } as unknown as ModuleRow);
  });
}

interface LandedRow {
  readonly id: string;
  readonly personId: string;
  readonly obligationId: string;
  readonly date: string;
  readonly measureId: string;
  readonly lawId: string;
  readonly series: string;
  readonly share: number;
  readonly learnedFrom?: string;
}

/**
 * A change in the tax taken from someone's pay lands on them: their take-home
 * pay is smaller or larger by `share` of what it was, and they feel it. The
 * same event and the same learning as an award's change (`attributeLanded`):
 * they tie it to the law that did it only if they heard of it.
 */
export function landTaxChange(
  api: CoreAPI,
  input: {
    readonly personId: string;
    readonly obligationId: string;
    readonly lawId: string;
    readonly series: string;
    /** The change in take-home pay as a share of the earlier take-home pay (negative: they keep less). */
    readonly share: number;
  },
): void {
  const person = api.state.people.get(input.personId);
  if (!person?.alive || input.share === 0) return;
  const scale = treasuryParameter("benefitChangeImpulseScale");
  const id = `event:law.effect-landed:${api.state.date}:${input.obligationId}`;
  api.emit({
    id,
    date: api.state.date,
    kind: "law.effect-landed",
    personIds: [input.personId],
    placeId: person.placeId,
    moodImpulse: scale * input.share,
    stressImpulse: scale * Math.max(0, -input.share),
    facts: { obligationId: input.obligationId, lawId: input.lawId },
    publicRecord: false,
    source: {
      tag: "SOURCED",
      citation: "The tax withheld from their pay changed with a law",
      asOf: api.state.date,
    },
  });
  const row: LandedRow = {
    id,
    personId: input.personId,
    obligationId: input.obligationId,
    date: api.state.date,
    measureId: input.lawId,
    lawId: input.lawId,
    series: input.series,
    share: input.share,
  };
  table(api, "landed").put(row as unknown as ModuleRow);
  attribute(api, row);
}

/**
 * A change to someone's award lands on them: their next payment is smaller
 * or larger, and they feel it, by the share of the award it moved. Nothing
 * here says why. Whether they tie it to the law that did it is what they
 * learn (`attributeLanded`).
 */
function landOn(
  api: CoreAPI,
  personId: string,
  obligationId: string,
  from: number,
  to: number,
  measureId: string | undefined,
): void {
  const person = api.state.people.get(personId);
  if (!person?.alive || from <= 0) return;
  const share = (to - from) / from;
  const scale = treasuryParameter("benefitChangeImpulseScale");
  const id = `event:law.effect-landed:${api.state.date}:${obligationId}`;
  api.emit({
    id,
    date: api.state.date,
    kind: "law.effect-landed",
    personIds: [personId],
    placeId: person.placeId,
    moodImpulse: scale * share,
    stressImpulse: scale * Math.max(0, -share),
    facts: {
      obligationId,
      fromMinor: String(from),
      toMinor: String(to),
    },
    publicRecord: false,
    source: {
      tag: "SOURCED",
      citation: "Social Security award changed with the federal line",
      asOf: api.state.date,
    },
  });
  const lawId = measureId?.split("#")[0] ?? "";
  const law = lawId
    ? (lawRowById(api, lawId) as unknown as { series?: string } | undefined)
    : undefined;
  const row: LandedRow = {
    id,
    personId,
    obligationId,
    date: api.state.date,
    measureId: measureId ?? "",
    lawId,
    series: law?.series ?? "",
    share,
  };
  table(api, "landed").put(row as unknown as ModuleRow);
  attribute(api, row);
}

/**
 * Someone ties a change to their award to the law that did it only when they
 * learned of it: a story they heard about the law, or about the Social
 * Security line it changed. Then they hold a view on that law, citing the
 * story; until then they only felt the change.
 */
function attribute(api: CoreAPI, row: LandedRow): void {
  // A world with no news has no stories to learn from.
  if (row.learnedFrom || !row.series || !api.state.modules.has(NEWS_MODULE_ID))
    return;
  const story = storiesHeard(api, row.personId).find(
    (s) =>
      (row.lawId && s.facts.lawId === row.lawId) ||
      (s.kind === "budget-line-changed" &&
        s.facts.line === "socialSecurity" &&
        s.facts.measureId === row.measureId),
  );
  if (!story) return;
  const person = api.state.people.get(row.personId);
  if (!person?.alive) return;
  const scale = treasuryParameter("benefitChangeImpulseScale");
  emitLawEffectLearned(api, {
    id: `event:law.effect-learned:${api.state.date}:${row.obligationId}`,
    personId: row.personId,
    placeId: person.placeId,
    topic: row.series,
    desiredChange: row.share < 0 ? "repeal" : "enact",
    moodImpulse: scale * row.share,
    stressImpulse: scale * Math.max(0, -row.share),
    facts: {
      lawId: row.lawId,
      measureId: row.measureId,
      learnedFrom: newsKey(story.id),
      landedId: row.id,
    },
    source: {
      tag: "SOURCED",
      citation: `Learned from ${story.id} that ${row.lawId} changed their Social Security`,
      asOf: api.state.date,
    },
  });
  table(api, "landed").put({
    ...row,
    learnedFrom: story.id,
  } as unknown as ModuleRow);
}

/**
 * The story that taught a person why their award changed, for the learned
 * event with this id: its row on the landed table names the story it cites.
 */
export function learnedStoryOf(
  api: CoreAPI,
  personId: string,
  learnedEventId: string,
): Story | undefined {
  const row = (table(api, "landed").rows() as unknown as LandedRow[]).find(
    (r) =>
      r.personId === personId &&
      r.learnedFrom &&
      learnedEventId.endsWith(`:${r.obligationId}`),
  );
  return row?.learnedFrom
    ? storiesHeard(api, personId).find((s) => s.id === row.learnedFrom)
    : undefined;
}

/** Each close, recipients who since heard why their award changed tie it to the law. */
export function attributeLanded(api: CoreAPI): void {
  for (const row of table(api, "landed").rows() as unknown as LandedRow[])
    if (!row.learnedFrom) attribute(api, row);
}

/** The months in a year, as the treasuries count them. */
export const treasuryMonthsPerYear = (): number =>
  treasuryParameter("monthsPerYear");

export function treasuryMonthsOf(
  api: CoreAPI,
  governmentId: string,
): readonly TreasuryMonthRow[] {
  return table(api, "treasuryMonths").query("byGovernment", [
    governmentId,
  ]) as unknown as TreasuryMonthRow[];
}

/**
 * A federal budget line in force against its base (1 = base): the line the
 * budget in force carries over the line it would carry without the bills
 * that changed it. The benefit engines that pay from a federal line scale
 * what their own laws work out by it.
 */
export function federalLineLevel(api: CoreAPI, line: string): number {
  const federal = governments(api).find((g) => g.level === "federal");
  const budget = federal && budgetInForce(api, federal.id);
  if (!federal || !budget) return 1;
  const base = lineWithoutBills(
    api,
    federal,
    Number(budget.startsOn.slice(0, 4)),
    line,
  );
  const now = budget.spendingMinor[line];
  return base && now !== undefined ? now / base : 1;
}

/** The federal Social Security line in force against its base (1 = base). */
export function socialSecurityLevel(api: CoreAPI): number {
  return federalLineLevel(api, "socialSecurity");
}

const CAUSE_ROW = "cause:socialSecurity";

/**
 * Social Security paid in town reads the federal line: each award claimed in
 * play is its base amount times the line against its base, from the next
 * payment on. Each recipient whose award a measure changed hears of it: the
 * change lands on them as an event their drives and views read, about the
 * law that did it.
 */
export function applySocialSecurityLevel(
  api: CoreAPI,
  cause?: { readonly measureId: string },
): void {
  const core = api.state as CoreState;
  const level = socialSecurityLevel(api);
  const bases = table(api, "awardBase");
  if (cause)
    bases.put({ id: CAUSE_ROW, measureId: cause.measureId } as ModuleRow);
  const measureId = (
    bases.get(CAUSE_ROW) as unknown as { measureId: string } | undefined
  )?.measureId;
  const baseOf = (id: string, amount: number) => {
    const row = bases.get(id) as unknown as { baseMinor: number } | undefined;
    if (row) return row.baseMinor;
    bases.put({ id, baseMinor: amount } as unknown as ModuleRow);
    return amount;
  };
  const target = (id: string, amount: number) =>
    Math.round(baseOf(id, amount) * level);
  // The law that set the line reaches each recipient as the award engine
  // pays it: on the day the line changes their award (named, no money yet)
  // and at each close, the month's award above its base (the law's money).
  const lawId = measureId?.split("#")[0] ?? "";
  const month = cause === undefined;
  const reached = new Set<string>();
  const reach = (
    targetId: string,
    target: "person" | "group",
    baseMinor: number,
    nowMinor: number,
    count = 1,
  ) => {
    if (!lawId || reached.has(targetId)) return;
    reached.add(targetId);
    if (level === 1) {
      lawNoLongerApplies(api, SOCIAL_SECURITY_KEY, targetId);
      return;
    }
    lawApplied(api, {
      key: SOCIAL_SECURITY_KEY,
      lawId,
      targetId,
      target,
      count,
      engine: BUDGETS_MODULE_ID,
      what: SOCIAL_SECURITY_WHAT,
      amountMinor: month ? nowMinor - baseMinor : 0,
    });
  };
  const accounts = api.accounts();
  for (const [personId, claim] of retirementClaims(core)) {
    // A counted claimant's award is a pooled flow, rerated below with the
    // other counted awards.
    if (claim.counted) continue;
    const obligation = accounts.obligation(claim.obligationId);
    if (!obligation || obligation.endedAt) continue;
    const want = target(claim.obligationId, claim.monthlyMinor);
    reach(personId, "person", baseOf(claim.obligationId, 0), want);
    if (want === obligation.amountMinor) continue;
    const from = obligation.amountMinor;
    accounts.setObligationAmount(claim.obligationId, want, {
      tag: "SOURCED",
      citation: "Federal Social Security line in force against its base",
      asOf: api.state.date,
    });
    landOn(api, personId, claim.obligationId, from, want, measureId);
  }
  // The awards the opening wrote for full people are recipient income
  // contracts: each takes its new amount from its next due date, and the
  // funding that pays its payer moves by the same dollars.
  for (const contract of [...core.finance.contracts.values()].sort((a, b) =>
    a.id.localeCompare(b.id),
  )) {
    if (
      contract.kind !== "income.retirement" ||
      contract.endedAt !== undefined ||
      !contract.recipientIncome
    )
      continue;
    const want = target(`income:${contract.id}`, contract.amountMinor);
    const personId = contract.recipientIncome.personId;
    reach(personId, "person", baseOf(`income:${contract.id}`, 0), want);
    if (want === contract.amountMinor) continue;
    const changed = setRecipientIncomeAmount(core, api, contract.id, want, {
      measureId: measureId ?? "budget:socialSecurity",
    });
    landOn(
      api,
      personId,
      contract.id,
      changed.fromMinor,
      changed.toMinor,
      measureId,
    );
  }
  // Counted recipients' awards, pooled in the residents' flows, follow the
  // same line (OPUS-CORE, one model, two tiers), and the law reaches each
  // pool's retirees by their count.
  rerateCountedRetirement(core, level);
  if (lawId)
    for (const award of countedRetirementAwards(core)) {
      const named = core.people.has(award.payeeId);
      reach(
        named ? award.payeeId : award.flowId,
        named ? "person" : "group",
        Math.round(award.amountMinor / award.level),
        award.amountMinor,
        named ? 1 : award.retirees,
      );
    }
}

/** The law reach's key for the federal Social Security line, the bill card's and the law page's. */
const SOCIAL_SECURITY_KEY = "budget-line:socialSecurity";
/** What the line changed for a recipient: their award (the English engine words the key). */
const SOCIAL_SECURITY_WHAT = "social-security-award-changed";

// Re-exported so other engine families read the paycheck rule through this entry, not the file (families guard).
export { withholdingFor } from "./tax-withholding";

/** A state's stake in a federal budget line, and the revenue a change to a tax gives up, for the readers outside the budgets family (the country tier, the legislature). */
export { carriesRevenue, revenueGivenUp, stateStake } from "./budget-stakes";
