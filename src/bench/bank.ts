/** The Money screen reads the bank's published books and the household's claim. */
import { bankDeposit, personOutflowsForMonth } from "../core2/budgets-treasury";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import { parameter } from "../core2/parameters";
import { HOUSING_MODULE_ID } from "../core2/modules/housing";
import {
  bankBookRows,
  householdCreditMonths,
  townBankRecord,
} from "../core2/credit-reads";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";

/** How many of the credit engine's monthly rows the sheet lists. */
// stopgapId: SG-BENCH-money-recent-months
const RECENT_MONTHS = 6;
const MONTH_LENGTH = "YYYY-MM".length;
/** Transfers that move the household's own money (savings) or are listed under their own heading (loan payments), not spending. */
const NOT_SPENDING = new Set([
  "bank-deposit",
  "bank-withdrawal",
  "credit.personal-loan",
  "credit.personal-repayment",
  "loan-payment",
]);

interface SpendingLine {
  reasonKey: string;
  requestedMinor: number;
  paidMinor: number;
  ids: string[];
}

/** Focused receipts only. A balance difference alone is not a transaction. */
export function cashReceipts(core: CoreState, personId: string) {
  const journal = core.cashJournal;
  const ids = journal.detailedByOwner.get(personId);
  if (!ids) return [];
  const rows = [];
  for (const id of ids) {
    const entry = journal.detailedReceipts.get(id);
    const change = entry?.owners.get(personId);
    if (!entry || !change)
      throw new Error(
        `Cash receipt ${id} is listed for ${personId} and missing.`,
      );
    if (change.beforeMinor === change.afterMinor) continue;
    const { kind, id: sourceId } = entry.sourceRef;
    const reason =
      kind === "accounts.transfer" ? sourceId.split(":")[0]! : kind;
    rows.push({
      id,
      date: entry.date,
      sequence: entry.sequence,
      reason,
      sourceId,
      beforeMinor: change.beforeMinor,
      afterMinor: change.afterMinor,
      deltaMinor: change.afterMinor - change.beforeMinor,
    });
  }
  return rows
    .sort((a, b) => b.sequence - a.sequence)
    .slice(0, parameter("cashReceiptsShown", core.data.parameters));
}

export function bankView(core: CoreState, personId: string) {
  const person = core.people.get(personId);
  if (!person || !core.modules.has("credit")) return null;
  const api = coreAPI(core);
  const store = api.moduleState("credit");
  const bank = townBankRecord(api);
  const bankId = String(bank?.organizationId ?? "");
  const organization = core.organizations.get(bankId);
  if (!organization) return null;
  const latest = [...bankBookRows(api)].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)),
  )[0];
  const deposit = bankDeposit(core, bankId, person.householdId);
  const books = latest
    ? {
        id: latest.id,
        date: String(latest.date),
        cashMinor: Number(latest.cash),
        businessLoansMinor: Number(latest.principal),
        householdLoansMinor: Number(latest.loans),
        mortgagesMinor: Number(latest.mortgagesMinor),
        depositsMinor: Number(latest.deposits),
        mortgageFundingMinor: Number(latest.openingMortgageFundingMinor),
        equityMinor: Number(latest.equity),
      }
    : null;
  // The household's last month as the credit engine kept it, and the latest
  // payments on the loans it owes: why the cash fell short.
  const months = householdCreditMonths(api, person.householdId);
  const month = [...months].sort((a, b) =>
    String(b.date).localeCompare(String(a.date)),
  )[0];
  const payments = (
    store
      .table("loans")
      .query("byHousehold", [person.householdId]) as unknown as {
      id: string;
    }[]
  )
    .flatMap(
      (loan) =>
        store.table("payments").query("byLoan", [loan.id]) as unknown as Record<
          string,
          unknown
        >[],
    )
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 3);
  const household = core.households.get(person.householdId);
  const members = (household?.memberIds ?? [])
    .map((id) => core.people.get(id))
    .filter((member) => member?.alive);
  // Cash: what the household's members hold now, and what the credit engine
  // kept of it at each of its monthly reviews.
  const cash = {
    nowMinor: members.reduce((n, member) => n + member!.liquidMinor, 0),
    memberIds: members.map((member) => member!.id),
    months: [...months]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, RECENT_MONTHS)
      .map((row) => ({
        id: String(row.id),
        date: String(row.date),
        cashMinor: Number(row.cashMinor),
      })),
  };
  // Where last month's money went, by the ledger's reason: every transfer the
  // household's members paid in the month just closed, as the accounts engine
  // kept them. A member's month that began mid-watch is left out, never shown
  // as the whole month.
  const spending = new Map<string, SpendingLine>();
  const closedMonth = addDays(
    makeIsoDate(
      `${String(month?.date ?? core.date).slice(0, MONTH_LENGTH)}-01`,
    ),
    -1,
  ).slice(0, MONTH_LENGTH);
  for (const member of members)
    for (const out of personOutflowsForMonth(core, member!.id, closedMonth)) {
      if (NOT_SPENDING.has(out.reasonKey)) continue;
      const line = spending.get(out.reasonKey) ?? {
        reasonKey: out.reasonKey,
        requestedMinor: 0,
        paidMinor: 0,
        ids: [],
      };
      line.requestedMinor += out.requestedMinor;
      line.paidMinor += out.paidMinor;
      line.ids.push(out.lastTransferId);
      spending.set(out.reasonKey, line);
    }
  // Assets: the deposit at the bank, and a home the household owns.
  const housing = core.modules.has(HOUSING_MODULE_ID)
    ? coreAPI(core).moduleState(HOUSING_MODULE_ID)
    : undefined;
  const dwelling = housing
    ?.table("dwellings")
    .get(`dwelling:${person.householdId}`) as unknown as
    { id: string; tenure: string; valueMinor?: number } | undefined;
  const assets = [
    ...(deposit && deposit.balanceMinor > 0
      ? [
          {
            kind: "savings",
            id: deposit.id,
            valueMinor: deposit.balanceMinor,
          },
        ]
      : []),
    ...(dwelling?.tenure === "own" && dwelling.valueMinor !== undefined
      ? [{ kind: "home", id: dwelling.id, valueMinor: dwelling.valueMinor }]
      : []),
  ];
  // Debts: the household's open loans in the credit engine, and the opening
  // mortgages the housing engine keeps, each with what is still owed.
  const loans = store
    .table("loans")
    .query("byHousehold", [person.householdId]) as unknown as {
    id: string;
    open: boolean;
    kind: string;
    balanceMinor: number;
    pastDueMinor: number;
  }[];
  const mortgages = (housing?.table("mortgages").rows() ?? []) as unknown as {
    id: string;
    householdId: string;
    balanceMinor: number;
    monthsLeft: number;
    foreclosedAt?: string;
  }[];
  const debts = [
    ...loans
      .filter((loan) => loan.open && loan.balanceMinor > 0)
      .map((loan) => ({
        kind: loan.kind,
        id: loan.id,
        owedMinor: loan.balanceMinor,
        pastDueMinor: loan.pastDueMinor,
      })),
    ...mortgages
      .filter(
        (row) =>
          row.householdId === person.householdId &&
          row.monthsLeft > 0 &&
          !row.foreclosedAt,
      )
      .map((row) => ({
        kind: "mortgage",
        id: row.id,
        owedMinor: row.balanceMinor,
        pastDueMinor: 0,
      })),
  ];
  return {
    id: bankId,
    name: organization.name,
    cash,
    receipts: cashReceipts(core, personId),
    closedMonth,
    spending: [...spending.values()],
    assets,
    debts,
    month: month && {
      id: String(month.id),
      date: String(month.date),
      housingMinor: Number(month.housingMinor),
      everydayMinor: Number(month.everydayMinor),
      paidMinor: Number(month.paidMinor),
      unpaidMinor: Number(month.unpaidMinor),
      letGoMinor: Number(month.letGoMinor ?? 0),
    },
    loanPayments: payments.map((row) => ({
      id: String(row.id),
      date: String(row.date),
      dueMinor: Number(row.dueMinor),
      paidMinor: Number(row.paidMinor),
    })),
    householdId: person.householdId,
    depositId: deposit?.id,
    savingsMinor: deposit?.balanceMinor ?? 0,
    savingsDate: core.date,
    books: books && {
      ...books,
      assetsMinor:
        books.cashMinor +
        books.businessLoansMinor +
        books.householdLoansMinor +
        books.mortgagesMinor,
      liabilitiesAndEquityMinor:
        books.depositsMinor + books.mortgageFundingMinor + books.equityMinor,
    },
  };
}
