/** The Money screen reads the bank's published books and the household's claim. */
import { organizationName } from "../director/words";
import { bankDeposit, personOutflowsForMonth } from "../core2/budgets-treasury";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import { HOUSING_MODULE_ID } from "../core2/modules/housing";
import { BUDGETS_MODULE_ID, withholdingOf } from "../core2/modules/budgets";
import { jobTitleSaid, workHeld } from "../core2/person-work";
import { officeById, servingTermsOf } from "../core2/modules/offices";
import { backdropFor, homeOf, workplaceOf } from "./scene";
import {
  bankBookRows,
  householdCreditMonths,
  townBankRecord,
} from "../core2/credit-reads";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";

/** The hour the job's and the home's paintings are shown at: midday. */
const NOON = 12 * 60;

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
/**
 * Money that moves once, not every month: what a founder or a new site is put
 * in with, a move, a trip or repairs that came up. A monthly budget leaves
 * these out. The key is the reason before its record's id.
 */
const ONE_TIME = new Set([
  "founder-equity",
  "location-funding",
  "moves.departure.cash",
  "renewal.unplanned-trip",
  "household.disaster-repairs",
]);

interface SpendingLine {
  reasonKey: string;
  requestedMinor: number;
  paidMinor: number;
  ids: string[];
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
      if (
        NOT_SPENDING.has(out.reasonKey) ||
        ONE_TIME.has(out.reasonKey.split(":")[0]!)
      )
        continue;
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
  const payerName = (organizationId: string) => {
    const payer = core.organizations.get(organizationId as never);
    if (!payer) throw new Error(`No organization on record: ${organizationId}`);
    return organizationName(payer);
  };
  // Everyone in the house who earns, by their paychecks' own records: what
  // they brought home after withholding in the month just closed, the one the
  // spending is read from, or, for someone who has just started, in the month
  // of their first payday. The player's own first.
  const earners = core.modules.has(BUDGETS_MODULE_ID)
    ? [...members]
        .sort((a, b) => Number(b!.id === personId) - Number(a!.id === personId))
        .flatMap((member) => {
          const paid = withholdingOf(api, member!.id);
          const months = paid.map((row) => row.date.slice(0, 7));
          const month = months.includes(closedMonth)
            ? closedMonth
            : months.reduce((a, b) => (b > a ? b : a), "");
          // Nobody who has had no payday since the closed month began.
          if (month < closedMonth) return [];
          // One line for each payer: an employer, or the office an official
          // is paid for.
          const takeHome = new Map<string, number>();
          for (const row of paid.filter((pay) => pay.date.startsWith(month))) {
            const payer = row.post ?? payerName(row.paidById);
            takeHome.set(
              payer,
              (takeHome.get(payer) ?? 0) +
                row.paidMinor -
                row.lines.reduce((tax, line) => tax + line.minor, 0),
            );
          }
          return [...takeHome].map(([payer, takeHomeMinor]) => ({
            personId: member!.id,
            you: member!.id === personId,
            name: member!.givenName,
            payer,
            takeHomeMinor,
          }));
        })
    : [];
  // The job someone holds, here or where they live, is what pays them; with
  // none, the office they serve in is what they do.
  const workOf = (id: string) => {
    const held = workHeld(core, id);
    const job = held?.jobId ? core.jobs.get(held.jobId) : undefined;
    if (job)
      return {
        title: jobTitleSaid(core, job),
        employer: core.organizations.get(job.organizationId)?.name,
      };
    const [term] = servingTermsOf(api, id);
    const office = term && officeById(api, term.officeId);
    const title = office?.title ?? held?.title;
    return title ? { title, employer: undefined } : null;
  };
  const work = workOf(personId);
  const paintingAt = (place: string, viewer?: string) =>
    backdropFor(core, place, NOON, viewer).url;
  // Assets: the deposit at the bank, and a home the household owns.
  const housing = core.modules.has(HOUSING_MODULE_ID)
    ? coreAPI(core).moduleState(HOUSING_MODULE_ID)
    : undefined;
  const dwelling = housing
    ?.table("dwellings")
    .get(`dwelling:${person.householdId}`) as unknown as
    | { id: string; tenure: string; valueMinor?: number; rentMinor?: number }
    | undefined;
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
    earners,
    // The month the earners, spending and loan payments are read from.
    closedMonth,
    // The campaign's room, behind its figures.
    campaignPicture: paintingAt("campaign-office-storefront"),
    // Someone else lives here.
    shared: members.length > 1,
    job: work && {
      ...work,
      picture: paintingAt(workplaceOf(core, person)),
    },
    home: {
      tenure: dwelling?.tenure ?? null,
      valueMinor: dwelling?.valueMinor ?? null,
      rentMinor: dwelling?.rentMinor ?? null,
      picture: paintingAt(homeOf(core, personId, NOON), personId),
    },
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
