/**
 * Budgets and taxes (M1-07, the government half, first slice): every
 * government covering the town has a treasury and a budget adopted on its
 * fiscal calendar, and every paycheck pays the taxes the law in force says.
 *
 * - Governments: federal, the state (or district or territory), the county,
 *   the city or township, each an organization with a cash account.
 * - Budgets: each government's opening revenue by source and spending by
 *   function, from the world's own tax base (`budget-world-base.ts`): the taxes
 *   in force on the world's wage bill for its residents, every other line a
 *   share of that wage bill. Each new fiscal year's
 *   budget is adopted on its start date by its council's or legislature's vote;
 *   where no body votes it, the year's amounts carry forward. A budget bill the legislature passes adds
 *   its line changes to the government's enacted lines, which every later
 *   year's budget starts from.
 * - Withholding: each paycheck's income, Social Security and Medicare taxes,
 *   by the law in force (`tax-withholding.ts`), move from the worker's cash to
 *   each government's account through the journal on payday.
 */
import { taxIndexOf } from "../tax-index";
import type { GovernmentLevel } from "../government-level";
import { corePlaceByKey } from "../place-lookup";
import { placeLocalGovernmentUnits } from "./executive";
import budgetBases from "../../../data/research/money/public-budget-bases.json" with { type: "json" };
import federalLines from "../data/country/federal-lines.json" with { type: "json" };
import openingCash from "../../../data/research/money/treasury-opening-cash.json" with { type: "json" };
import localYears from "../data/budgets/local-fiscal-years.json" with { type: "json" };
import { addDays, makeIsoDate } from "../kernel/dates";
import { roundExactProduct } from "../kernel/fixed-point";
import { headsExecutive } from "../offices-executives";
import { coreAPI, registerModule } from "../state";
import { keepsWhy } from "../why-kept";
import {
  officeSeats,
  officesInJurisdiction,
  servingTermsOnSeat,
} from "./offices";
import { lawApplied, TREASURY_ORGANIZATION_PREFIX } from "../law-reach/applied";
import type {
  HistoryWriter,
  PreStartModule,
  PreStartWindow,
} from "../pre-start";
import type { CoreAPI, CoreState, Source } from "../types";
import type { ModuleRow } from "../module-data";
import type { ModuleCalendarWork } from "../module-calendar";
import type { CashJournalSourceSlot } from "../journal-state";
import type { WorkPayrollJournalReceipt } from "../work-payroll-cash";
import {
  countyGovernmentUnit,
  governmentUnitJurisdictionId,
  islandMunicipalityResidents,
  type GovernmentUnitType,
} from "../reference/government-units";
import {
  LAWS_MODULE_ID,
  lawChain,
  lawInForce,
  lawInForceToday,
  yesLevels,
} from "./laws";
import { worldOffsetUnit } from "../world-draw";
import lawParameters from "../data/laws/reach-group-b-parameters.json" with { type: "json" };
import salesTaxBase from "../data/laws/sales-tax-base.json" with { type: "json" };
import propertyTaxCaps from "../data/laws/property-tax-caps.json" with { type: "json" };
import { stateEffectiveRate } from "../housing-property-tax";
import { placeStateKey } from "../place-map";
import {
  lawChainForPlace,
  startingLawRows,
  type LawChain,
  type LawRowInput,
} from "../laws-in-force";
import { resolveLawInForce, type LawInForceAnswer } from "../laws-in-force";
import { corePlaceByJurisdictionId } from "../place-lookup";
import { outsideGovernment } from "./executive";
import { withholdingFor, type WithholdingLine } from "../tax-withholding";
import { recordIncomeTaxApplied } from "../tax-applied";
import {
  ADOPT_INCOME_TAX_QUESTION,
  GRADUATED_INCOME_TAX_QUESTION,
  notifyTaxWithheld,
} from "../tax-listeners";
import {
  type BudgetDrivers,
  aidRevenueLines,
  budgetDrivers,
  applySocialSecurityLevel,
  closeTreasuries,
  treasuryMonthsOf,
  treasuryMonthsPerYear,
  paidAtPlanMinor,
  payerShareOfLine,
  notePublicPay,
  openOutsideAccountOf,
  sameGovernment,
  landTaxChange,
  grantPassThrough,
} from "../budgets-treasury";
import {
  federalJurisdictionId,
  stateJurisdictionId,
} from "../government-jurisdictions";
import { syncServiceCharges } from "../budgets-service-charges";
export { chargedServicesOf } from "../budgets-service-charges";
import { isFeeLevelSeries } from "../fee-levels";
import { carriersOf, fieldsOf } from "../module-fields";
import {
  calibrationRows,
  lawRowById,
  stateLawInForce,
  storedLawRowsOfSeries,
} from "./laws-reads";
import {
  worldHourlyEarningsBefore,
  worldOpeningScale,
} from "../world-opening-scale";
import {
  WORLD_BUDGET_SOURCE,
  WORLD_BUDGET_STOPGAPS,
  worldBudgetLines,
  type WorldBaseName,
  type WorldBudgetLaws,
  type WorldWages,
} from "../budget-world-base";

export {
  budgetInForce,
  outsideAccountOf,
  townShareOf,
} from "../budgets-treasury";

export const BUDGETS_MODULE_ID = "core2-budgets-v1";

/** The law series each payroll withholding line is read from (income tax is read elsewhere). */
export const PAYROLL_TAX_SERIES: Readonly<Record<string, string | undefined>> =
  { "social-security": "social-security-tax", medicare: "medicare-tax" };
const WITHHOLDING_KIND = "budgets:withholding";

/**
 * The sitting elected executive (mayor, county executive or governor) of a
 * government's jurisdiction, if anyone serves; null for none. A cut to a line
 * names them so the department it pays for can come to them.
 */
function sittingExecutiveOf(
  api: CoreAPI,
  gov: Pick<GovernmentRow, "id" | "organizationId" | "jurisdictionId">,
): string | null {
  // The offices name a local government by its unit (the treasury's
  // government key), a state by its key and the nation as "US".
  const keys = [
    api.state.organizations.get(gov.organizationId)?.governmentFacts
      ?.governmentKey,
    gov.id,
    gov.jurisdictionId,
  ];
  // A world without the offices module has no one to name: the doors read none.
  let office: { id: string; kind: string } | undefined;
  for (const key of keys) {
    if (!key) continue;
    office = officesInJurisdiction(api, key).find((o) =>
      headsExecutive(o.kind),
    );
    if (office) break;
  }
  if (!office) return null;
  for (const seat of officeSeats(api, office.id)) {
    const term = servingTermsOnSeat(api, seat.id)[0];
    if (term?.personId) return term.personId;
  }
  return null;
}

/** The sitting executive, for a lowering change only (a raise names no one). */
function executiveOfCut(
  api: CoreAPI,
  gov: Pick<GovernmentRow, "id" | "organizationId" | "jurisdictionId">,
  delta: number,
): string[] {
  if (!(delta < 0)) return [];
  const id = sittingExecutiveOf(api, gov);
  return id ? [id] : [];
}

function executiveFact(
  api: CoreAPI,
  gov: Pick<GovernmentRow, "id" | "organizationId" | "jurisdictionId">,
  delta: number,
): { executiveId?: string } {
  const [id] = executiveOfCut(api, gov, delta);
  return id ? { executiveId: id } : {};
}

export interface GovernmentRow {
  readonly id: string;
  readonly level: GovernmentLevel;
  readonly name: string;
  readonly organizationId: string;
  /**
   * The one canonical jurisdiction record this government is: the nation's, a state's, the
   * town's own (the id its offices, laws and appointments are filed under) for the government
   * that runs the town, or the local unit's own for a county beside a city.
   */
  readonly jurisdictionId: string;
  readonly fiscalYearStart: string;
  readonly residents: number;
  /**
   * The government's base row (`budget-world-base.ts`): `county-whole` is a county-level
   * government of a town with no city or township government of its own, which
   * carries the whole local share of every function.
   */
  readonly base: BaseRowName;
  /** Read at opening to prevent a second deposit when budgets reopen. */
  readonly openingCash?: {
    readonly minor: number;
    readonly journalSequence?: number;
  };
}

/**
 * How a year's budget came to stand, as a record the screens word. A budget a
 * body voted carries the body, each chamber's tally, the bill and what the
 * negotiation changed; one carried forward says why; the rest say which base
 * they are.
 */
export interface BudgetAdoption {
  readonly kind:
    "base" | "opening" | "requests" | "enacted" | "vote" | "rule" | "carried";
  readonly body?: string;
  readonly tallies?: readonly {
    chamber: string;
    /** The chamber's own name from its body record (House, Senate, Assembly...). */
    title: string;
    yes: number;
    no: number;
  }[];
  readonly bill?: { readonly id: string; readonly number: string };
  /** What the negotiation did to a line: cut it in half `times` times, or dropped it. */
  readonly amendments?: readonly {
    line: string;
    how: "halved" | "dropped";
    times: number;
  }[];
  /** The measures that changed the adopted budget afterward. */
  readonly amendedBy?: readonly string[];
  /** Why last year's lines carried: the executive's veto or the body's rejection. */
  readonly carried?: "vetoed" | "rejected";
}

export interface BudgetRow {
  readonly id: string;
  readonly governmentId: string;
  readonly fiscalYear: number;
  readonly startsOn: string;
  readonly adoptedOn: string;
  readonly adoptedBy: BudgetAdoption;
  readonly revenueMinor: Readonly<Record<string, number>>;
  readonly spendingMinor: Readonly<Record<string, number>>;
  readonly source: string;
  /** Another state's budget: the country tier's row whose ledger it is a view of (outside-budgets). */
  readonly ledgerId?: string;
  /**
   * Every spending line as it stands with no budget bill and no act: last year's line carried forward at this year's
   * cost, receipts or people. The one zero a bill's raise is read against (`lineExtra`); the next year starts from it.
   * The opening row's is the published file's, the one place the file is read.
   */
  readonly baseSpendingMinor?: Readonly<Record<string, number>>;
  /** The world's people, prices, debt and yield this row's carried lines were written at; next year's lines move by the ratio. */
  readonly drivers?: BudgetDrivers;
  /** The budget this row's lines were carried forward from, and the treasury months whose collections set its revenue plan: the records the Trace box opens behind it. */
  readonly carriedFrom?: string;
  readonly collectedMonths?: readonly string[];
  /** The month ("2026-04") the revenue plan stands for: the opening's, or the middle of the year whose collections set it. */
  readonly revenuePlanMonth?: string;
  /**
   * What other governments' bills added to these lines (a federal grant line a bill raised, spent by the state,
   * county or town that receives it), already in `spendingMinor` and not in `baseSpendingMinor`, so it reads as a
   * raise. Kept so a later change is applied as the difference.
   */
  readonly passThroughMinor?: Readonly<Record<string, number>>;
}

interface WithholdingRecord {
  readonly id: string;
  readonly date: string;
  readonly personId: string;
  readonly payrollReceiptId: string;
  readonly paidMinor: number;
  readonly periodDays: number;
  readonly yearToDateMinor: number;
  readonly lines: readonly WithholdingLine[];
  readonly postings: readonly {
    id: string;
    accountId: string;
    deltaMinor: number;
  }[];
  readonly source: Source;
}

const slots = new WeakMap<object, Map<string, CashJournalSourceSlot>>();
function holdWithholdingSlot(api: CoreAPI, row: WithholdingRecord): void {
  const map = slots.get(api.state) ?? new Map<string, CashJournalSourceSlot>();
  slots.set(api.state, map);
  map.set(row.id, slotOf(row));
}
/** The accounts of outside governments a withholding pays: the tax owed them is the due record. */
const OUTSIDE_GOVERNMENT_ACCOUNT = /^cash:organization:outside-government:/;
const WITHHOLDING_DUE_KIND = "budgets:withholding-due";
const SALES_TAX_RESYNC = "budgets:sales-tax-resync";
function slotOf(row: WithholdingRecord): CashJournalSourceSlot {
  const outside = [
    ...new Set(
      row.postings
        .map((p) => p.accountId)
        .filter((id) => OUTSIDE_GOVERNMENT_ACCOUNT.test(id)),
    ),
  ];
  const due = outside.map((accountId) => ({
    kind: WITHHOLDING_DUE_KIND,
    id: `${row.id}:due:${accountId}`,
  }));
  const resolved = {
    kind: WITHHOLDING_KIND,
    id: row.id,
    date: row.date,
    source: row.source,
    expectedPostings: row.postings.map((p) => ({ ...p })),
    requiredRelatedRefs: due,
    relatedRecords: due.map((ref) => ({
      ...ref,
      date: row.date,
      source: row.source,
    })),
    ...(outside.length
      ? {
          externalFlowAuthorizations: outside.map((accountId, index) => ({
            accountId,
            obligation: due[index]!,
          })),
        }
      : {}),
  };
  return {
    resolved,
    marker: resolved,
    retainFull: false,
    metadata: [],
  } as unknown as CashJournalSourceSlot;
}
function withholdingSlot(
  api: CoreAPI,
  id: string,
): CashJournalSourceSlot | undefined {
  const map = slots.get(api.state) ?? new Map<string, CashJournalSourceSlot>();
  slots.set(api.state, map);
  if (map.has(id)) return map.get(id);
  const row = table(api, "withholding").get(id) as unknown as
    WithholdingRecord | undefined;
  if (!row) return undefined;
  const slot = slotOf(row);
  map.set(id, slot);
  return slot;
}

/** Prior fiscal years the history shows before the opening budget. */
const PRIOR_BUDGET_YEARS = 2;

/** The same month and day `years` earlier (February 29 falls back to the 28th). */
function yearsEarlier(date: string, years: number): string {
  const day = date.slice(5) === "02-29" ? "02-28" : date.slice(5);
  return `${Number(date.slice(0, 4)) - years}-${day}`;
}

/**
 * Pre-start government pass (M1-14): a budget adopted between the window's
 * start and day one is entered in the history, from the budget's own record,
 * and so are its prior years' budgets, each the opening budget's lines taken
 * back by the world's own pay that year against its pay at the opening (the
 * record names the ratio).
 */
function budgetHistory(
  api: CoreAPI,
  window: PreStartWindow,
  history: HistoryWriter,
): void {
  const governmentsById = new Map(
    governments(api).map((gov) => [gov.id, gov] as const),
  );
  for (const row of table(api, "budgets").rows()) {
    const budget = row as unknown as BudgetRow;
    if (budget.adoptedOn < window.from || budget.adoptedOn > window.through)
      continue;
    history.record({
      id: `budget-adopted:${budget.id}`,
      date: makeIsoDate(budget.adoptedOn),
      kind: "budget.adopted",
      facts: {
        budgetId: budget.id,
        governmentId: budget.governmentId,
        fiscalYear: budget.fiscalYear,
        adoptedBy: budget.adoptedBy.kind,
      },
      publicRecord: true,
      source: {
        tag: "ESTIMATED",
        asOf: api.state.date,
        citation: `Budget record ${budget.id}: ${budget.source}`,
        estimatedFrom:
          "The opening's carried budget and its adoption date, as the world recorded them.",
      },
    });
    const gov = governmentsById.get(budget.governmentId);
    if (!gov) continue;
    for (let back = 1; back <= PRIOR_BUDGET_YEARS; back += 1) {
      const adoptedOn = yearsEarlier(budget.adoptedOn, back);
      if (adoptedOn < window.from) break;
      // A year earlier the world paid less (or more): its budgets were that much smaller.
      const pay = worldHourlyEarningsBefore(
        api.state.seed,
        api.state.startedAt,
        back,
      );
      const divisor =
        worldHourlyEarningsBefore(api.state.seed, api.state.startedAt, 0) / pay;
      // Each line as a fact of its own (`spending.schools`), taken back.
      const scale = (
        kind: "spending" | "revenue",
        lines: Readonly<Record<string, number>>,
      ) =>
        Object.fromEntries(
          Object.entries(lines).map(([line, minor]) => [
            `${kind}.${line}`,
            Math.round(minor / divisor),
          ]),
        );
      const fiscalYear = budget.fiscalYear - back;
      history.record({
        id: `budget-adopted:budget:${budget.governmentId}:${fiscalYear}`,
        date: makeIsoDate(adoptedOn),
        kind: "budget.adopted",
        facts: {
          budgetId: `budget:${budget.governmentId}:${fiscalYear}`,
          governmentId: budget.governmentId,
          fiscalYear,
          adoptedBy: budget.adoptedBy.kind,
          openingBudgetId: budget.id,
          yearsBack: back,
          payRatio: divisor,
          ...scale("spending", budget.spendingMinor),
          ...scale("revenue", budget.revenueMinor),
        },
        publicRecord: true,
        source: {
          tag: "ESTIMATED",
          asOf: api.state.date,
          citation: WORLD_BUDGET_SOURCE,
          estimatedFrom: `The opening budget ${budget.id} taken back ${back} year${back === 1 ? "" : "s"} by this world's own pay then against its pay at the opening.`,
        },
      });
    }
  }
}

const BUDGETS_MODULE: PreStartModule = {
  id: BUDGETS_MODULE_ID,
  // The property tax terms in force, from the law, for the housing engine's bills.
  propertyTax: (api, placeId) => propertyTaxTerms(api, placeId),
  preStart: { phase: "government", run: budgetHistory },
  // What a bill that moved a federal grant line adds to the line a state, county or town spends that grant on.
  budgetPassThrough: grantPassThrough,
  state: {
    schemaVersion: 1,
    tables: {
      governments: {},
      budgets: { indexes: { byGovernment: { fields: ["governmentId"] } } },
      withholding: { indexes: { byPerson: { fields: ["personId"] } } },
      priorities: {},
      /** Each government's spending changes from every budget bill it enacted. */
      enacted: {},
      /** The measure that last changed each government's spending line (a bill, an ordinance, an adoption), for the engines that serve from the line. */
      lineChanges: {},
      yearToDate: {},
      outsideRevenue: {
        indexes: { byGovernment: { fields: ["governmentId"] } },
      },
      /** What a treasury held above its reserve and invested outside the town at a close (SG-GOV-reserve-sweep). */
      reserveSweeps: {},
      /** The part of each spending line that left the town, by the group it paid. */
      spendingPayments: {
        indexes: { byGovernment: { fields: ["governmentId"] } },
      },
      /** Each tax paid by a named group of payers on its due date. */
      taxPayments: {
        indexes: { byGovernment: { fields: ["governmentId"] } },
      },
      /** What the country tier's workers had withheld in the month a line first read it, the base its later months are measured against. */
      tierBases: {},
      /** Each treasury's monthly close: every line's money, where it went. */
      treasuryMonths: {
        indexes: { byGovernment: { fields: ["governmentId"] } },
      },
      /** Pay each treasury paid on paydays since its last close, by line. */
      sinceClose: {},
      /** The cash journal's credits to each treasury at its last close, so the next close reads the month's receipts. */
      creditMarks: {},
      /** What the town's own payers paid a treasury on a line with named outside payers since the last installment. */
      townRevenue: {},
      /** What each treasury's lines fell short at its last close, owed at the next. */
      arrears: {},
      /** Each change to an award that landed on a person, and what told them why. */
      landed: {},
      /** Each Social Security award's amount at the base federal line. */
      awardBase: {},
      /** What the federal treasury owes each group of lenders, and what it has borrowed and paid them. */
      federalDebt: {},
      /** Each government's charges as a part of the town's living cost, for the next month. */
      serviceCharges: {},
      /** What households paid each government's charges in a month, by service. */
      serviceChargeMonths: {
        indexes: { byGovernment: { fields: ["governmentId"] } },
      },
    },
  },
  journalSourceProviders: {
    [WITHHOLDING_KIND]: (api, reference) => withholdingSlot(api, reference.id),
  },
  onCalendarWork: (api, work) => {
    adoptBudget(api, work);
    holdBudgetHearing(api, work);
    closeMonth(api, work);
    if (work.kind === "outside-revenue" || work.kind === "budget-adoption")
      syncServiceCharges(api);
    if (work.kind === SALES_TAX_RESYNC) syncSalesTax(api);
  },
  onWorkPayroll: withhold,
  eventKinds: ["law-took-effect", "budget-line-changed"],
  onEvent: (api, event) => {
    const series = event.facts?.series;
    if (series === "sales-tax" || series === GROCERY_EXEMPTION)
      syncSalesTax(api);
    if (typeof series === "string" && isFeeLevelSeries(series))
      syncServiceCharges(api);
    if (event.kind === "budget-line-changed") {
      syncServiceCharges(api);
      const f = event.facts ?? {};
      if (f.governmentId && f.line)
        table(api, "lineChanges").put({
          id: `${f.governmentId}:${f.line}`,
          governmentId: f.governmentId,
          line: f.line,
          measureId: f.measureId ?? event.id,
          date: event.date,
        } as unknown as ModuleRow);
    }
    // A change to the federal Social Security line reaches the next payment.
    if (
      event.kind === "budget-line-changed" &&
      event.facts?.level === "federal" &&
      event.facts?.line === "socialSecurity"
    )
      applySocialSecurityLevel(api, {
        measureId: event.facts.measureId ?? event.id,
      });
  },
};

/**
 * The measure that changed a budget, by its own id (a bill number): a law row names its measure in
 * `enactedBy`; a law in force since before the game has no measure, so it names none (null).
 */
function lawMeasureOf(api: CoreAPI, id: string): string | null {
  if (!id.startsWith("law:")) return id;
  const row = (lawRowById(api, id) ??
    lawRowById(api, id.split("#")[0]!)) as unknown as
    { terms?: { enactedBy?: unknown } } | undefined;
  const measure = row?.terms?.enactedBy;
  return measure ? String(measure) : null;
}

function table(api: CoreAPI, name: string) {
  return api.moduleState(BUDGETS_MODULE_ID).table(name);
}

interface PlaceBases {
  name: string;
  fiscalYearStart: string;
  population2024?: number;
  /** An island area's 2020 Census Island Areas count (Guam, the Virgin Islands, American Samoa, the Northern Marianas). */
  islandAreaPopulation2020?: number;
  /** Puerto Rico's Census population estimate. */
  puertoRicoPopulation2025?: number;
}
type BaseRowName = WorldBaseName;
const bases = budgetBases as unknown as {
  places: Record<string, PlaceBases>;
  countyPopulation2024: Record<string, number>;
};

/** A place's residents: the states' and D.C.'s Census estimate, else an island area's count. */
function residentsOfPlace(place: PlaceBases | undefined): number {
  return (
    place?.population2024 ??
    place?.puertoRicoPopulation2025 ??
    place?.islandAreaPopulation2020 ??
    0
  );
}

function government(
  api: CoreAPI,
  row: Omit<GovernmentRow, "organizationId" | "jurisdictionId">,
  unitId?: string,
  unitType?: GovernmentUnitType,
  /** A local government's jurisdiction when it is not the one that runs the town. */
  unitJurisdictionId?: string,
): GovernmentRow {
  // Each government's treasury is its own account. The opening's public
  // employers are outside payers with no cash; their pay should draw from
  // this treasury once the core links them (needs OPUS-CORE).
  const organizationId = `${TREASURY_ORGANIZATION_PREFIX}${row.id}`;
  const jurisdictionId =
    row.level === "federal"
      ? federalJurisdictionId()
      : row.level === "state"
        ? stateJurisdictionId(row.id)
        : undefined;
  if (!api.state.organizations.has(organizationId))
    api.addOrganization({
      id: organizationId,
      placeId: lawChain(api).townPlaceId,
      name: `${row.name} treasury`,
      kind: "government-treasury",
      // stopgapId: SG-WORLD-government-opening-fund-balance
      liquidMinor: 0,
      source: {
        tag: "SOURCED",
        citation: "U.S. Census Bureau, 2025 government units listing",
        asOf: api.state.date,
      },
      governmentFacts: {
        governmentKey: unitId ?? row.id,
        // A state's and the nation's offices name their government by jurisdiction.
        ...(jurisdictionId ? { governmentJurisdictionId: jurisdictionId } : {}),
      },
    });
  const previous = table(api, "governments").get(row.id) as unknown as
    GovernmentRow | undefined;
  const identity = {
    ...row,
    organizationId,
    jurisdictionId:
      jurisdictionId ??
      unitJurisdictionId ??
      (row.level === "federal" || row.level === "state"
        ? row.id
        : lawChain(api).townPlaceId),
  };
  const full: GovernmentRow = {
    ...identity,
    openingCash:
      previous?.openingCash ??
      fundOpeningTreasury(api, identity, unitType ?? row.level),
  };
  table(api, "governments").put(full as unknown as ModuleRow);
  return full;
}

/** Opening stock uses the same balanced transfer writer as later payments. */
function fundOpeningTreasury(
  api: CoreAPI,
  government: GovernmentRow,
  profile: string,
): GovernmentRow["openingCash"] {
  const calibration = (
    openingCash.profiles as Record<
      string,
      (typeof openingCash.profiles)["federal"] | undefined
    >
  )[profile];
  if (!calibration)
    throw new Error(`No opening cash calibration for ${profile}`);
  const { id: governmentId, organizationId } = government;
  const outside = openOutsideAccountOf(api);
  api.stopgap(calibration.stopgapId);
  const offset = worldOffsetUnit(
    api.state.seed,
    `opening-cash:${governmentId}`,
  );
  const estimate =
    calibration.value +
    offset *
      (offset < 0
        ? calibration.value - calibration.spread.low
        : calibration.spread.high - calibration.value);
  const budget = baseBudget(
    api,
    government,
    fiscalYearOf(api.state.date, government.fiscalYearStart),
  );
  const basis: Record<string, number> = {
    dollars: 100,
    annualRevenue: Object.values(budget.revenueMinor).reduce(
      (sum, n) => sum + n,
      0,
    ),
    annualSpending: Object.values(budget.spendingMinor).reduce(
      (sum, n) => sum + n,
      0,
    ),
  };
  // Net reserves can be negative; a deficit is not spendable cash.
  const amountMinor = Math.round(
    Math.max(0, estimate) * basis[calibration.basis]!,
  );
  const accounts = api.accounts();
  const receipt = accounts.transfer({
    id: `opening-treasury:${governmentId}`,
    from: accounts.main(outside),
    to: accounts.main(organizationId),
    amountMinor,
    reasonKey: "opening-treasury-balance",
    source: {
      tag: "ESTIMATED",
      citation: calibration.citation,
      asOf: api.state.date,
      estimatedFrom: calibration.estimatedFrom,
    },
  });
  return {
    minor: receipt.paidMinor,
    ...(receipt.journalSequence !== undefined
      ? { journalSequence: receipt.journalSequence }
      : {}),
  };
}

/**
 * This world's factor on a published figure (owner, Oct 27: realistic, not
 * real): one plus the world's own offset for that figure, drawn once from the
 * world's seed, its size between the floor share of the spread and the whole
 * spread named by `spreadKey`. The same factor every year, so a base year and
 * its successors agree. Budget lines, the federal debt and its holders, the
 * payees of a line, the service charges' mix and the states' federal stakes
 * all move by it.
 */
export function budgetWorldFactor(
  api: CoreAPI,
  key: string,
  spreadKey = "budgetWorldLineSpreadShare",
): number {
  // The one world draw (world-draw.ts), times this table's spread row.
  return (
    api.parameter("one") +
    worldOffsetUnit(api.state.seed, key) * api.parameter(spreadKey)
  );
}

/** A published mix of shares, each moved by the world's factor and summed back to the published total. */
export function budgetWorldShares(
  api: CoreAPI,
  key: string,
  shares: Readonly<Record<string, number>>,
): Record<string, number> {
  const moved = Object.entries(shares).map(
    ([k, v]) =>
      [
        k,
        v *
          budgetWorldFactor(api, `${key}:${k}`, "budgetWorldShareSpreadShare"),
      ] as const,
  );
  const total = Object.values(shares).reduce((a, b) => a + b, 0);
  const sum = moved.reduce((a, [, v]) => a + v, 0);
  return Object.fromEntries(
    moved.map(([k, v]) => [k, sum > 0 ? (v * total) / sum : v]),
  );
}

/** This world's line: the published line moved by the world's factor for that government and line. */
function worldLine(
  api: CoreAPI,
  gov: GovernmentRow,
  line: string,
  minorUnits: number,
): number {
  return Math.round(
    minorUnits * budgetWorldFactor(api, `budget-world:${gov.id}:${line}`),
  );
}

function budgetFor(
  api: CoreAPI,
  gov: GovernmentRow,
  stateKey: string,
  fiscalYear: number,
  date: string,
  adoptedBy: BudgetAdoption,
): BudgetRow {
  const published = worldBaseBudgetFor(
    api,
    gov,
    stateKey,
    fiscalYear,
    date,
    adoptedBy,
  );
  const moved = (lines: Record<string, number>) =>
    Object.fromEntries(
      Object.entries(lines).map(([line, v]) => [
        line,
        worldLine(api, gov, line, v),
      ]),
    );
  return {
    ...published,
    revenueMinor: moved(published.revenueMinor),
    spendingMinor: moved(published.spendingMinor),
    source: `${published.source}; this world's lines, drawn around it (budgetWorldLineSpreadShare)`,
  };
}

/** Every resident of the nation's places, the count the world's payroll jobs are spread over. */
const NATION_RESIDENTS = Object.values(bases.places).reduce(
  (sum, place) => sum + residentsOfPlace(place),
  0,
);

/** The world's pay in its opening month: every opening budget is written in its dollars. */
function worldWagesOf(api: CoreAPI): WorldWages {
  const scale = worldOpeningScale(api.state.seed, api.state.startedAt);
  return {
    annualPayPerWorker: scale.hourlyEarnings * scale.hoursPerYear,
    workersPerResident: (scale.payrollJobsThousands * 1000) / NATION_RESIDENTS,
  };
}

/** The taxes in force where a government collects, on a date: the state's and the nation's, and the town's own local levels. */
function worldBudgetLawsOf(
  api: CoreAPI,
  stateKey: string,
  date: string,
): WorldBudgetLaws {
  const read = (series: string) => stateLawInForce(api, stateKey, series, date);
  const property = read("property-tax");
  return {
    incomeTax: read("income-tax"),
    socialSecurity: read("social-security-tax"),
    medicare: read("medicare-tax"),
    salesTax: read("sales-tax"),
    corporateIncomeTax: read("corporate-income-tax"),
    propertyTaxPercent: property.value,
    index: taxIndexOf(api),
  };
}

/** The nation's opening revenue at the world's base, in minor units: what the world's federal debt is measured against. */
export function worldFederalRevenueMinor(api: CoreAPI): number {
  const lines = worldBudgetLines(
    "federal",
    NATION_RESIDENTS,
    worldWagesOf(api),
    worldBudgetLawsOf(api, lawChain(api).stateKey, api.state.startedAt),
  );
  return Object.values(lines.revenueMinor).reduce((n, v) => n + v, 0);
}

/** A level's year for one resident of a state at the world's base, in minor units: what a line costs a resident. */
export function worldBaseLinesPerResident(
  api: CoreAPI,
  base: BaseRowName,
  stateKey: string,
): ReturnType<typeof worldBudgetLines> {
  return worldBudgetLines(
    base,
    1,
    worldWagesOf(api),
    worldBudgetLawsOf(api, stateKey, api.state.startedAt),
  );
}

/**
 * A government's year at the world's own base (owner, Dec 7, 2026: "No real figures in my game";
 * Nov 8: budgets move "from each state's own simulated economy and its own laws"): the taxes in
 * force on the world's wage bill, and the level's other revenue and spending as shares of it
 * (`budget-world-base.ts`). The nation's government is written for every resident of the nation.
 */
export function worldBaseBudgetFor(
  api: CoreAPI,
  gov: GovernmentRow,
  stateKey: string,
  fiscalYear: number,
  date: string,
  adoptedBy: BudgetAdoption,
): BudgetRow {
  // stopgapId: SG-GOV-budget-world-spending-mix
  api.stopgap(WORLD_BUDGET_STOPGAPS.spendingMix);
  if (gov.base === "federal")
    // stopgapId: SG-GOV-budget-world-federal-deficit
    api.stopgap(WORLD_BUDGET_STOPGAPS.federalDeficit);
  const lines = worldBudgetLines(
    gov.base,
    gov.base === "federal" ? NATION_RESIDENTS : gov.residents,
    worldWagesOf(api),
    // The taxes the world opened with: a fiscal year that began before the world did is
    // written under the law it opened on (the law tables hold no row before the start).
    worldBudgetLawsOf(api, stateKey, api.state.startedAt),
  );
  return {
    id: `budget:${gov.id}:${fiscalYear}`,
    governmentId: gov.id,
    fiscalYear,
    startsOn: `${fiscalYear}-${gov.fiscalYearStart}`,
    adoptedOn: date,
    adoptedBy,
    revenueMinor: lines.revenueMinor,
    spendingMinor: lines.spendingMinor,
    source: WORLD_BUDGET_SOURCE,
  };
}

/** The fiscal year a date falls in, named by the year it starts. */
export function fiscalYearOf(date: string, start: string): number {
  const year = Number(date.slice(0, 4));
  return date.slice(5) >= start ? year : year - 1;
}

const LOCAL_YEARS = localYears as unknown as {
  states: Record<string, Record<string, { population: number; end: string }[]>>;
  national: Record<string, string>;
};

/**
 * A local government's fiscal year start (MM-DD): its state's sampled unit of
 * the same type nearest it in population (Census 2024 unit files), else the
 * national most common year end for the type.
 */
export function localFiscalYearStart(
  stateKey: string,
  type: "county" | "municipal",
  population: number,
): string {
  const units = LOCAL_YEARS.states[stateKey]?.[type] ?? [];
  const nearest = [...units].sort(
    (a, b) =>
      Math.abs(a.population - population) -
        Math.abs(b.population - population) || a.end.localeCompare(b.end),
  )[0];
  const end = nearest?.end ?? LOCAL_YEARS.national[type]!;
  const date = new Date(
    Date.UTC(2023, Number(end.slice(0, 2)) - 1, Number(end.slice(2, 4)) + 1),
  );
  return date.toISOString().slice(5, 10);
}

/** Register the module, open each government's treasury and the budget in force. */
export function openBudgets(core: CoreState): readonly GovernmentRow[] {
  if (!core.modules.has(BUDGETS_MODULE_ID))
    registerModule(core, BUDGETS_MODULE);
  const api = coreAPI(core);
  const chain = lawChain(api);
  const place = bases.places[chain.stateKey];
  const stateStart = place?.fiscalYearStart ?? "07-01";
  const townResidents =
    Number(api.state.placeMetadata.referencePopulation) || core.people.size;
  const govs: GovernmentRow[] = [
    government(api, {
      id: "US",
      level: "federal",
      base: "federal",
      name: "United States",
      fiscalYearStart: "10-01",
      residents: 0,
    }),
    government(api, {
      id: chain.stateKey,
      level: "state",
      base: "state",
      name: place?.name ?? chain.stateKey,
      fiscalYearStart: stateStart,
      residents: residentsOfPlace(place),
    }),
  ];
  const geoid = chain.levels[chain.levels.length - 1]!.jurisdiction.slice(
    "place:".length,
  );
  // The town's own government: its city or village, or where the place has
  // none, the township that governs it.
  // (the same units the town's offices are seated for).
  // The town's own record names its units (a territory's key is not its Census
  // code); a county-scope place stays looked up by the code its chain ends on.
  const own = corePlaceByKey(chain.placeKey);
  const local = placeLocalGovernmentUnits(
    own?.scope === "locality" ? own : corePlaceByKey(geoid),
  );
  const city = local.municipal[0] ?? local.townships[0];
  const county = chain.countyGeoids[0];
  const countyUnit = county ? countyGovernmentUnit(county) : null;
  if (countyUnit)
    govs.push(
      government(
        api,
        {
          id: `county:${county}`,
          level: "county",
          name: countyUnit.name,
          fiscalYearStart: localFiscalYearStart(
            chain.stateKey,
            "county",
            bases.countyPopulation2024[county!] ?? townResidents,
          ),
          residents: bases.countyPopulation2024[county!] ?? townResidents,
          base: city ? "county" : "county-whole",
        },
        countyUnit.id,
        undefined,
        city ? governmentUnitJurisdictionId(countyUnit) : undefined,
      ),
    );

  // A municipio (Puerto Rico) is its own government and the employer of the
  // town's police, schools and offices, though the law chain holds no county
  // for it: its treasury is the county-level government of the town.
  const municipio = countyUnit ? undefined : local.counties[0];
  if (municipio)
    govs.push(
      government(
        api,
        {
          id: `county:${municipio.id.slice("municipio:".length)}`,
          level: "county",
          name: municipio.name,
          fiscalYearStart: localFiscalYearStart(
            chain.stateKey,
            "county",
            townResidents,
          ),
          residents: townResidents,
          base: city ? "county" : "county-whole",
        },
        municipio.id,
        undefined,
        city ? governmentUnitJurisdictionId(municipio) : undefined,
      ),
    );
  if (city)
    govs.push(
      government(
        api,
        {
          id: `place:${geoid}`,
          level: "city",
          base: "city",
          name: city.name,
          fiscalYearStart: localFiscalYearStart(
            chain.stateKey,
            "municipal",
            townResidents,
          ),
          // An island municipality governs every village it covers; the town
          // opened is one of them.
          residents: islandMunicipalityResidents(city.id) ?? townResidents,
        },
        city.id,
        city.unitType,
      ),
    );
  // The opening's public employers (the county's offices, schools, police)
  // draw their wages from their own government's treasury; what it can't
  // cover is a record the month's close reads (public-pay shortfall).
  for (const employer of core.organizations.values()) {
    const authority = employer.publicPayAuthority;
    if (!authority) continue;
    const treasury = govs.find((g) =>
      sameGovernment(employer, core.organizations.get(g.organizationId)!),
    );
    if (treasury)
      api.fundPublicPay(authority.id, treasury.organizationId, employer.source);
  }
  const calendar = api.moduleCalendar(BUDGETS_MODULE_ID);
  for (const gov of govs) {
    const fy = fiscalYearOf(core.date, gov.fiscalYearStart);
    const opening = budgetFor(
      api,
      gov,
      chain.stateKey,
      fy,
      `${fy}-${gov.fiscalYearStart}`,
      { kind: "opening" },
    );
    table(api, "budgets").put({
      ...opening,
      baseSpendingMinor: opening.spendingMinor,
      ...(gov.level === "federal" && budgetDrivers(api)
        ? { drivers: budgetDrivers(api) }
        : {}),
      revenuePlanMonth: opening.startsOn.slice(0, 7),
    } as unknown as ModuleRow);
    calendar.schedule({
      key: `adopt:${gov.id}:${fy + 1}`,
      date: `${fy + 1}-${gov.fiscalYearStart}`,
      kind: "budget-adoption",
      source: {
        tag: "ESTIMATED",
        citation:
          "Fiscal year start (data/research/money/public-budget-bases.json)",
        asOf: core.date,
        estimatedFrom:
          "Fiscal year start of the state's sampled unit of the same type.",
      },
      sourceRecordIds: [gov.id],
    });
    scheduleBudgetHearing(api, gov, fy + 1, core.date);
  }
  syncSalesTax(api);
  syncServiceCharges(api);
  scheduleOutsideRevenue(api, core.date);
  scheduleLocalSalesTaxResync(api, core.date);
  return govs;
}

/**
 * A local sales-tax average is a calibration row, not an enacted law, so no
 * law-took-effect fires when its next year's row starts; sellers re-read the
 * sales tax on each such date all the same.
 */
function scheduleLocalSalesTaxResync(api: CoreAPI, after: string): void {
  const calendar = api.moduleCalendar(BUDGETS_MODULE_ID);
  for (const row of calibrationRows(api, "local-sales-tax-average")) {
    if (row.effectiveDate <= after) continue;
    calendar.schedule({
      key: `sales-tax-resync:${row.id}`,
      date: row.effectiveDate,
      kind: SALES_TAX_RESYNC,
      source: {
        tag: "ESTIMATED",
        citation: row.id,
        asOf: after,
        estimatedFrom: "The local sales-tax average row taking effect.",
      },
      sourceRecordIds: [row.id],
    });
  }
}

function scheduleOutsideRevenue(api: CoreAPI, after: string): void {
  const d = new Date(`${after.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const date = d.toISOString().slice(0, 10);
  api.moduleCalendar(BUDGETS_MODULE_ID).schedule({
    key: `outside-revenue:${date}`,
    date,
    kind: "outside-revenue",
    source: {
      tag: "ESTIMATED",
      citation: "This world's opening budgets (src/core2/budget-world-base.ts)",
      asOf: api.state.date,
      estimatedFrom: "SG-GOV-outside-revenue-monthly",
    },
    sourceRecordIds: ["budgets:outside-revenue"],
  });
}

/**
 * Laws that set a budget line's level (a dedicated levy, a share of one line
 * moved to another) are read by the treasury each month it closes and each
 * year a budget is adopted, so the line it pays is the line the law in force
 * sets. The law reach's module carries what runs them (`standingLineLaws`).
 */
function runStandingLineLaws(api: CoreAPI): void {
  for (const run of fieldsOf(api.state, "standingLineLaws")) run(api);
}

/**
 * Each month: the tax collector passes property tax on, then every treasury
 * receives its revenue from outside the town's flows and pays a twelfth of
 * each budget line (`budgets-treasury.ts`). Counted workers' taxes are
 * withheld on each payday from each group's pay (`counted-money.ts`).
 */
function closeMonth(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  if (work.kind !== "outside-revenue") return;
  remitPropertyTax(api, work.source);
  runStandingLineLaws(api);
  // stopgapId: SG-GOV-outside-revenue-monthly
  api.stopgap("SG-GOV-outside-revenue-monthly");
  closeTreasuries(api, work.source);
  // Standing programs a law has a treasury pay each month (a state's
  // redistricting commission), carried (`monthlyProgram`) by the modules of the engines that apply them.
  for (const pay of fieldsOf(api.state, "monthlyProgram"))
    pay(api, work.source);
  scheduleOutsideRevenue(api, api.state.date);
}

const GROCERY_EXEMPTION =
  "us-policy-positions:fiscal.exempt-groceries-from-sales-tax";
/** Retail sellers' classification: where households buy food at home. */
const GROCERY_SELLERS = "enterprise:retail";

/**
 * What the sales tax reaches by seller kind (data/laws/sales-tax-base.json):
 * medical care, tuition, insurance and most services are outside the base in
 * most states, and a state that taxes them says so in its own share. These
 * are the tax's own exemptions, no law's, so they name no law.
 */
function baseExemptions(
  stateKey: string | null,
): { classificationPrefix: string; share: number }[] {
  return salesTaxBase.rows
    .map((row) => ({
      classificationPrefix: row.classificationPrefix,
      share:
        (stateKey
          ? (row as { states?: Record<string, number> }).states?.[stateKey]
          : undefined) ?? row.exemptShare.value,
    }))
    .filter((row) => row.share > 0);
}

/**
 * The sales tax in force collected on every purchase in town (core2-api-v21):
 * each level's rate to its own treasury (a local rate without a city
 * government goes to the county, else the state), set so the levels' shares
 * sum to the combined tax inside the price; what each kind of seller sells
 * is taxed by the state's base (data/laws/sales-tax-base.json), and groceries
 * are exempt where a grocery exemption is law. Re-run when a sales-tax law takes effect.
 */
export function syncSalesTax(api: CoreAPI): void {
  taxCollector(api);
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return;
  const answer = lawInForce(api, "sales-tax");
  const town = lawChain(api).townPlaceId;
  const govs = governments(api);
  const payee = (level: string) =>
    (level === "city" || level === "township"
      ? (govs.find((g) => g.level === "city") ??
        govs.find((g) => g.level === "county"))
      : level === "county"
        ? govs.find((g) => g.level === "county")
        : undefined) ?? govs.find((g) => g.level === "state");
  const rates = new Map<string, number>();
  const rows = new Map<
    string,
    { key: string; lawId: string; beside?: string }[]
  >();
  const taxing = answer.levels.filter(
    (l) =>
      l.row &&
      !l.setAside &&
      l.level !== "federal" &&
      payee(l.level) &&
      (l.row.value ?? 0) > 0,
  );
  // The most local level's law is each buyer's and seller's own row; the levels above it are
  // kept beside it, so a state's and a county's sales tax each name whom they reached.
  const own = taxing.at(-1)?.level;
  for (const l of taxing) {
    const gov = payee(l.level)!;
    rates.set(gov.id, (rates.get(gov.id) ?? 0) + l.row!.value!);
    rows.set(gov.id, [
      ...(rows.get(gov.id) ?? []),
      {
        key: l.row!.series,
        lawId: l.row!.id,
        ...(l.level === own ? {} : { beside: l.level }),
      },
    ]);
  }
  const total = [...rates.values()].reduce((a, b) => a + b, 0);
  const exempting = yesLevels(api, GROCERY_EXEMPTION);
  // A state's exemption spares groceries from every level's tax, as the
  // state sets the base local sales taxes follow; a county's or city's spares
  // only its own tax, which is all a local vote can change.
  api.stopgap("SG-LAWS-grocery-exemption-local-base");
  // stopgapId: SG-LAWS-grocery-exemption-local-base
  const exemptionFor = (level: string): LawRowInput | null =>
    (
      exempting.find((l) => l.level === "state") ??
      exempting.find(
        (l) =>
          l.level === level || (level === "city" && l.level === "township"),
      )
    )?.row ?? null;
  const base = baseExemptions(placeStateKey(town));
  for (const gov of govs) {
    const exemption = exemptionFor(gov.level);
    const id = `sales-tax:${gov.id}`;
    const rate = rates.get(gov.id) ?? 0;
    const account = accountFor(api, gov.id);
    if (!account) continue;
    // The share of a tax-inclusive price that is this level's: rate / (100 + total).
    const effective = rate > 0 ? (100 * rate) / (100 + total - rate) : 0;
    api.setPurchaseTax({
      id,
      placeId: town,
      ratePercent: effective,
      payeeAccountId: account,
      exemptions: [
        ...base,
        ...(exemption
          ? [
              {
                classificationPrefix: GROCERY_SELLERS,
                share: lawParameters.parameters.groceryShareOfRetailSales.value,
                lawKey: GROCERY_EXEMPTION,
                lawId: exemption.id,
              },
            ]
          : []),
      ],
      ...(rows.get(gov.id) ? { laws: rows.get(gov.id)! } : {}),
      from: api.state.date,
      source: {
        tag: answer.estimate ? "ESTIMATED" : "SOURCED",
        citation: `Sales tax in force (${gov.name})`,
        asOf: api.state.date,
        ...(answer.estimate ? { estimatedFrom: "starting-law" } : {}),
      },
    });
  }
}

/**
 * Property tax for WORLD's billing: the county's rate in force (a share of
 * the home's value), paid to the treasury that collects it: the county,
 * else the city, else the state.
 */
export function propertyTaxTerms(api: CoreAPI, placeId?: string) {
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return undefined;
  // A home outside the played town is billed by its own place's terms, not
  // the played town's rate and collector (owner, Nov 5: "It should be
  // everywhere").
  const town = api.state.placeMetadata?.housingTown;
  if (placeId && town && placeId !== town)
    return otherPlacePropertyTax(api, placeId);
  const answer = lawInForce(api, "property-tax");
  const row = answer.governing;
  if (!row || answer.value === null || !(answer.value >= 0)) return undefined;
  const collector = taxCollector(api);
  if (!collector) return undefined;
  const citation = Array.isArray(row.source)
    ? row.source.join(" ; ")
    : (row.source as string);
  const cap = lawInForce(
    api,
    "us-policy-positions:fiscal.cap-property-tax-growth",
  );
  const capped = cap.value === 1 && cap.governing;
  // The state's own cap statute where its row is read; the game's estimate
  // (propertyTaxGrowthCapShare, ESTIMATED with its source and spread) for a
  // state without one.
  const statute = capped
    ? (
        propertyTaxCaps.states as Record<
          string,
          { capShare: number; scope: string; source: string }
        >
      )[lawChain(api).stateKey.slice(3)]
    : undefined;
  const capShare = statute
    ? statute.capShare
    : lawParameters.parameters.propertyTaxGrowthCapShare.value;
  const capSource = statute
    ? `${statute.source} (${statute.scope} property)`
    : lawParameters.parameters.propertyTaxGrowthCapShare.source;
  return {
    rate: answer.value / 100,
    lawRowId: row.id,
    ...(capped
      ? {
          assessmentCapShare: capShare,
          assessmentLawRowId: capped.id,
        }
      : {}),
    payeeId: collector,
    source: {
      tag: "ESTIMATED" as const,
      citation: `${row.id}: ${citation}${capped ? `; ${capped.id}: ${String(capped.source)}; ${capSource}` : ""}`,
      asOf: api.state.date,
      estimatedFrom:
        "Property tax in force, to the county's tax collector; a yes/no growth cap uses the registered assessment-cap estimate.",
    },
  };
}

/**
 * Property tax for a home in a place whose law rows are not kept: the world's
 * opening rate for its state, paid to its place's outside account (the payee
 * is left to `billPropertyTax`), marked as an estimate. Never the played
 * town's rate or collector.
 */
function otherPlacePropertyTax(api: CoreAPI, placeId: string) {
  const usps = placeStateKey(placeId)?.slice(3) ?? "";
  return {
    rate: stateEffectiveRate(api.state.seed, usps),
    source: {
      tag: "ESTIMATED" as const,
      citation:
        "The world's opening tax on a home, drawn at game start (century-amounts.json openingLocalTaxes)",
      asOf: api.state.date,
      estimatedFrom: `the world's opening property tax for ${usps || "the nation"}; no law row is kept for this place`,
    },
  };
}

/**
 * The county's tax collector (the city's, else the state's, where there's no
 * county government): owners pay it, and it passes each levying
 * government's share on each month.
 */
function taxCollector(api: CoreAPI): string | null {
  const govs = governments(api);
  const county =
    govs.find((g) => g.level === "county") ??
    govs.find((g) => g.level === "city") ??
    govs.find((g) => g.level === "state");
  if (!county) return null;
  const id = `organization:tax-collector:${county.id}`;
  if (!api.state.organizations.has(id))
    api.addOrganization({
      id,
      placeId: lawChain(api).townPlaceId,
      name: `${county.name} tax collector`,
      kind: "government-treasury",
      liquidMinor: 0,
      source: {
        tag: "SOURCED",
        citation: "U.S. Census Bureau, 2025 government units listing",
        asOf: api.state.date,
      },
      governmentFacts: { governmentKey: county.id },
    });
  return id;
}

/**
 * The tax collector passes on what it collected: each government that
 * levies property tax (state, county, city) gets its share, by what it
 * levies per resident (Census property-tax revenue over residents).
 */
function remitPropertyTax(api: CoreAPI, source: Source): void {
  const id = taxCollector(api);
  const collected = id
    ? (api.state.organizations.get(id)?.liquidMinor ?? 0)
    : 0;
  if (!id || collected <= 0) return;
  const levies = governments(api)
    .filter((g) => g.level !== "federal" && g.residents > 0)
    .map((g) => {
      const budget = budgetsOf(api, g.id)
        .filter((b) => b.startsOn <= api.state.date)
        .at(-1);
      // What each government levies relative to the others is the published levy (the base row, per resident),
      // not its re-set plan: a plan follows what the payers sent, so splitting the pot by the plan would shrink a
      // government's share with each plan that fell short, and the shortfall would feed itself year on year.
      return {
        gov: g,
        perResident: budget
          ? (baseBudget(api, g, budget.fiscalYear).revenueMinor.propertyTax ??
              0) / g.residents
          : 0,
      };
    })
    .filter((l) => l.perResident > 0);
  // Where no government in the game levies it (the place's local levels have
  // no government of their own), the collector's own government keeps it.
  if (!levies.length) {
    const own = governments(api).find(
      (g) =>
        g.id ===
        api.state.organizations.get(id)?.governmentFacts?.governmentKey,
    );
    if (own) levies.push({ gov: own, perResident: 1 });
  }
  const total = levies.reduce((sum, l) => sum + l.perResident, 0);
  if (!(total > 0)) return;
  const accounts = api.accounts();
  let left = collected;
  levies.forEach((l, i) => {
    const amount =
      i === levies.length - 1
        ? left
        : Math.floor((collected * l.perResident) / total);
    left -= amount;
    if (amount > 0)
      accounts.transfer({
        id: `property-tax-remit:${l.gov.id}:${api.state.date}`,
        from: accounts.main(id),
        to: accounts.main(l.gov.organizationId),
        amountMinor: amount,
        reasonKey: "property-tax-remit",
        source,
      });
  });
}

/** The grocery exemption law row in force for the town (the latest yes at any level), or null. */
/** The executive's budget priorities for the next fiscal year: changes to lines, by government. */
export function setBudgetPriorities(
  api: CoreAPI,
  input: {
    readonly governmentId: string;
    readonly setBy: string;
    readonly changes: Readonly<Record<string, number>>;
  },
): void {
  table(api, "priorities").put({
    id: input.governmentId,
    ...input,
  } as unknown as ModuleRow);
}

/** The year's priorities are spent once its budget bill is voted. */
export function clearBudgetPriorities(
  api: CoreAPI,
  governmentId: string,
): void {
  table(api, "priorities").remove(governmentId);
}

export function budgetPriorities(
  api: CoreAPI,
  governmentId: string,
): {
  readonly setBy: string;
  readonly changes: Readonly<Record<string, number>>;
} | null {
  return (
    (table(api, "priorities").get(governmentId) as unknown as
      { setBy: string; changes: Record<string, number> } | undefined) ?? null
  );
}

/** The measure that last carried a change into a government's spending line (an ordinance or act that amended it), if one did. */
export function carriedMeasureOf(
  api: CoreAPI,
  governmentId: string,
  line: string,
): string | null {
  return (
    (
      table(api, "enacted").get(governmentId) as unknown as
        { measures?: Record<string, string> } | undefined
    )?.measures?.[line] ?? null
  );
}

/** The spending changes every budget bill a government enacted has made, by line. */
export function enactedBudgetChanges(
  api: CoreAPI,
  governmentId: string,
): Readonly<Record<string, number>> {
  return (
    (
      table(api, "enacted").get(governmentId) as unknown as
        { changes: Record<string, number> } | undefined
    )?.changes ?? {}
  );
}

/**
 * A year's budget as the legislature has written it: the base amounts with
 * every enacted budget bill's line changes, plus the given changes. Acts and
 * laws that amend a year's budget (`amendBudget`) apply on top each year, so
 * they never pile up by being carried forward.
 */
/** A year's budget at its Census base: no enacted or proposed changes. */
export function baseBudget(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): BudgetRow {
  return budgetFor(api, gov, lawChain(api).stateKey, fy, api.state.date, {
    kind: "base",
  });
}

/**
 * What a government collected over the fiscal year before `fy` (its own
 * receipts, borrowing left out), over the Census base's revenue for that
 * year: 1 until a whole year of its treasury's months is recorded. The nation,
 * every state, every county and every town re-budget their revenue from it
 * each year, so the plan follows what the law in force actually brought in
 * (owner, Nov 12: budgeted revenue must move; `outside-budgets.ts` does the
 * same for the other states from the country tier's ledgers). One rule at
 * every level (owner, Oct 27): a town's property tax raise reaches its next
 * plan the way a county's does.
 */
function collectedLastYear(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): number | undefined {
  const from = `${fy - 1}-${gov.fiscalYearStart}`;
  const to = `${fy}-${gov.fiscalYearStart}`;
  let collected = 0;
  let months = 0;
  for (const m of treasuryMonthsOf(api, gov.id))
    if (m.date >= from && m.date < to) {
      // Its own receipts: what other governments' budgets paid it, and what it borrowed, are not its collections.
      collected += m.collectedMinor - m.borrowedMinor - m.aidReceivedMinor;
      months += 1;
    }
  return months === treasuryMonthsPerYear() ? collected : undefined;
}

/** A budget's revenue lines the government raises itself: every line but the aid other governments pay it. */
function ownRevenueMinor(revenue: Readonly<Record<string, number>>): number {
  const aid = aidRevenueLines();
  return Object.entries(revenue).reduce(
    (sum, [line, v]) => (aid.has(line) ? sum : sum + v),
    0,
  );
}

/** The treasury months of the fiscal year before `fy`, by id: the records a re-budgeted plan was set from. */
function collectedMonthIds(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): string[] {
  const from = `${fy - 1}-${gov.fiscalYearStart}`;
  const to = `${fy}-${gov.fiscalYearStart}`;
  return treasuryMonthsOf(api, gov.id)
    .filter((m) => m.date >= from && m.date < to)
    .map((m) => m.id);
}

function collectionsOverBase(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): number | undefined {
  const collected = collectedLastYear(api, gov, fy);
  const expected = ownRevenueMinor(baseBudget(api, gov, fy - 1).revenueMinor);
  return collected !== undefined && expected > 0
    ? collected / expected
    : undefined;
}

/**
 * What each class of a government's own revenue brought in over the fiscal year before `fy`, over what its
 * published lines expected of that class. A treasury is paid some lines at plan (the outside stand-in, the
 * named installments, the tier, and the outside's part of a property, sales, income or payroll line), so those
 * follow the plan they were paid against; the rest is what its own payers sent. Scaling every line by the one
 * ratio of collections to the base would scale the lines paid at plan too, so a government whose payers send
 * less than the published level would see its plan fall each year with them, not with its payers. Each class is
 * set from its own receipts, so the own plan still totals last year's collections.
 */
function replanFactors(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): { readonly atPlan: number; readonly payers: number } | undefined {
  const collected = collectedLastYear(api, gov, fy);
  if (collected === undefined) return undefined;
  const aid = aidRevenueLines();
  let atPlanBase = 0;
  let payersBase = 0;
  for (const [line, v] of Object.entries(
    baseBudget(api, gov, fy - 1).revenueMinor,
  )) {
    if (aid.has(line)) continue;
    const share = payerShareOfLine(api, gov, line);
    atPlanBase += v * (1 - share);
    payersBase += v * share;
  }
  if (!(atPlanBase + payersBase > 0)) return undefined;
  const atPlan = paidAtPlanMinor(
    api,
    gov,
    `${fy - 1}-${gov.fiscalYearStart}`,
    `${fy}-${gov.fiscalYearStart}`,
  );
  const whole = collected / (atPlanBase + payersBase);
  const sent = collected - atPlan;
  // A class with no published line, or receipts that cannot be told apart (what was paid at plan more than the
  // treasury took in), leaves the whole ratio for both.
  if (!(atPlanBase > 0) || !(payersBase > 0) || sent < 0)
    return { atPlan: whole, payers: whole };
  return { atPlan: atPlan / atPlanBase, payers: sent / payersBase };
}

/** Where each federal spending line's dollars go: to households (benefits), or elsewhere (interest to bondholders, purchases). */
const FEDERAL_DESTINATION = federalLines.lines as Readonly<
  Record<string, string>
>;

/**
 * How far a line's cost has moved since the budget it carries forward from was written. A federal line paid to
 * households moves with the people the country's households hold and the world's prices; net interest with the
 * debt owed and the yield on it; every other line with prices. A state's, county's or town's lines move with what it
 * collected last year over what its plan expected (a sliding scale, no threshold). Nothing here reads a
 * published level: every ratio is between two moments of this world.
 */
function lineGrowth(
  gov: GovernmentRow,
  line: string,
  prior: BudgetRow,
  now: BudgetDrivers | undefined,
  receipts: { over: number; under: number } | undefined,
): { over: number[]; under: number[] } {
  if (gov.level !== "federal")
    return receipts
      ? { over: [receipts.over], under: [receipts.under] }
      : { over: [], under: [] };
  const then = prior.drivers;
  if (!then || !now) return { over: [], under: [] };
  if (line === "netInterest")
    return { over: [now.debt, now.yield], under: [then.debt, then.yield] };
  return FEDERAL_DESTINATION[line] === "households"
    ? { over: [now.people, now.prices], under: [then.people, then.prices] }
    : { over: [now.prices], under: [then.prices] };
}

/**
 * The year's lines before any bill: last year's adopted lines carried forward at this year's cost (`lineGrowth`).
 * The published file is read only where there is no earlier budget, for the opening year.
 */
function carriedLines(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  published: BudgetRow,
  own: BudgetRow | undefined,
): {
  spending: Record<string, number>;
  drivers?: BudgetDrivers;
  collected: number | undefined;
  prior?: BudgetRow;
} {
  let prior: BudgetRow | undefined;
  for (const b of budgetsOf(api, gov.id))
    if (
      b.fiscalYear < fy &&
      b.baseSpendingMinor &&
      (!prior || b.fiscalYear > prior.fiscalYear)
    )
      prior = b;
  const collected = collectionsOverBase(api, gov, fy);
  if (!prior) return { spending: { ...published.spendingMinor }, collected };
  const drivers =
    gov.level === "federal" ? (own?.drivers ?? budgetDrivers(api)) : undefined;
  // A state's, county's or town's lines follow what it collected over the plan it spent against.
  const planned = ownRevenueMinor(prior.revenueMinor);
  const took = collectedLastYear(api, gov, fy);
  const receipts =
    gov.level !== "federal" &&
    prior.fiscalYear === fy - 1 &&
    took !== undefined &&
    planned > 0
      ? { over: took, under: planned }
      : undefined;
  if (gov.level !== "federal") api.stopgap("SG-GOV-spending-vote-state-county");
  const spending: Record<string, number> = {};
  // Each line is last year's times its ratios, rounded once to the cent from
  // the exact product (CTO, #9747 6991875920).
  for (const [line, v] of Object.entries(prior.baseSpendingMinor!)) {
    const growth = lineGrowth(gov, line, prior, drivers, receipts);
    spending[line] = roundExactProduct(v, growth.over, growth.under);
  }
  for (const [line, v] of Object.entries(published.spendingMinor))
    if (!(line in spending)) spending[line] = v;
  return { spending, drivers, collected, prior };
}

/** The sum of what every registered pass-through adds to each line of a government's budget (`budgetPassThroughs`). */
function passThroughOf(
  api: CoreAPI,
  gov: GovernmentRow,
  revenueMinor: Readonly<Record<string, number>>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const through of fieldsOf(api.state, "budgetPassThrough"))
    for (const [line, delta] of Object.entries(through(api, gov, revenueMinor)))
      if (delta !== 0) out[line] = (out[line] ?? 0) + delta;
  return out;
}

/**
 * A federal bill moved a grant line: each state, county and town's budget in
 * force takes the difference in what it spends that grant on, the same day,
 * so the line it pays from changes when the extra aid starts to arrive.
 */
function refreshPassThroughs(api: CoreAPI): void {
  for (const gov of governments(api)) {
    if (gov.level === "federal") continue;
    const budget = budgetsOf(api, gov.id)
      .filter((b) => b.startsOn <= api.state.date)
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
    if (!budget) continue;
    const next = passThroughOf(api, gov, budget.revenueMinor);
    const was = budget.passThroughMinor ?? {};
    const spending = { ...budget.spendingMinor };
    let changed = false;
    for (const line of new Set([...Object.keys(next), ...Object.keys(was)])) {
      const delta = (next[line] ?? 0) - (was[line] ?? 0);
      if (!delta) continue;
      spending[line] = Math.max(0, (spending[line] ?? 0) + delta);
      changed = true;
    }
    if (!changed) continue;
    const row: Record<string, unknown> = { ...budget, spendingMinor: spending };
    if (Object.keys(next).length) row["passThroughMinor"] = next;
    else delete row["passThroughMinor"];
    table(api, "budgets").put(row as unknown as ModuleRow);
  }
}

function legislatedBudget(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  adoptedBy: BudgetAdoption,
  changes: Readonly<Record<string, number>>,
): BudgetRow {
  const base = budgetFor(
    api,
    gov,
    lawChain(api).stateKey,
    fy,
    api.state.date,
    adoptedBy,
  );
  const own = budgetsOf(api, gov.id).find((b) => b.fiscalYear === fy);
  const {
    spending: carried,
    drivers,
    collected,
    prior,
  } = carriedLines(api, gov, fy, base, own);
  // Revenue is re-budgeted every year from what the government collected under
  // the law in force, in the published mix of lines.
  // Aid other governments pay stays as its payer's budget and any law set it: it does not follow this
  // government's own collections, which would carry last year's aid (a law's included) into this year twice.
  const aid = aidRevenueLines();
  const factors = replanFactors(api, gov, fy);
  const revenue: Record<string, number> = Object.fromEntries(
    Object.entries(base.revenueMinor).map(([line, v]) => {
      if (aid.has(line) || !factors) return [line, v];
      const share = payerShareOfLine(api, gov, line);
      return [
        line,
        Math.round(v * ((1 - share) * factors.atPlan + share * factors.payers)),
      ];
    }),
  );
  // The own lines still total what the government collected (`collected` over the base, each line rounded
  // once): the cents the class split rounds off land on the largest line, so only the mix moves.
  if (factors && collected !== undefined) {
    const own = Object.keys(revenue).filter((line) => !aid.has(line));
    const target = own.reduce(
      (sum, line) => sum + Math.round(base.revenueMinor[line]! * collected),
      0,
    );
    const largest = own.reduce((a, b) => (revenue[b]! > revenue[a]! ? b : a));
    revenue[largest] =
      revenue[largest]! +
      target -
      own.reduce((sum, line) => sum + revenue[line]!, 0);
  }
  const spending = { ...carried };
  for (const set of [enactedBudgetChanges(api, gov.id), changes])
    for (const [line, delta] of Object.entries(set))
      spending[line] = Math.max(0, (spending[line] ?? 0) + delta);
  const through = passThroughOf(api, gov, revenue);
  for (const [line, delta] of Object.entries(through))
    spending[line] = Math.max(0, (spending[line] ?? 0) + delta);
  // A plan set from a year's collections stands at that year's middle; a plan that was not re-budgeted keeps its month.
  const planMonth =
    collected !== undefined
      ? monthsBefore(base.startsOn, treasuryMonthsPerYear() / 2)
      : (own?.revenuePlanMonth ??
        prior?.revenuePlanMonth ??
        base.startsOn.slice(0, 7));
  return {
    ...base,
    revenueMinor: revenue,
    spendingMinor: spending,
    baseSpendingMinor: carried,
    ...(Object.keys(through).length ? { passThroughMinor: through } : {}),
    ...(prior ? { carriedFrom: prior.id } : {}),
    ...(collected !== undefined
      ? { collectedMonths: collectedMonthIds(api, gov, fy) }
      : {}),
    ...(drivers ? { drivers } : {}),
    revenuePlanMonth: planMonth,
  };
}

function monthsBefore(date: string, months: number): string {
  const d = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 7);
}

/**
 * The next year's budget as proposed: the lines the legislature has enacted
 * carried forward, with the priorities set for the year applied. The
 * legislature engine votes it.
 */
export function proposedBudget(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  adoptedBy: BudgetAdoption,
): BudgetRow {
  return legislatedBudget(
    api,
    gov,
    fy,
    adoptedBy,
    budgetPriorities(api, gov.id)?.changes ?? {},
  );
}

/**
 * A budget bill the legislature passed: its line changes join the
 * government's enacted lines and the year's budget is adopted with them.
 */
export function enactBudget(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  adoptedBy: BudgetAdoption,
  changes: Readonly<Record<string, number>>,
): BudgetRow {
  const prior = table(api, "enacted").get(gov.id) as unknown as
    | {
        changes: Record<string, number>;
        byYear?: Record<string, Record<string, number>>;
        measures?: Record<string, string>;
      }
    | undefined;
  const enacted = { ...(prior?.changes ?? {}) };
  const year = { ...(prior?.byYear?.[String(fy)] ?? {}) };
  for (const [line, delta] of Object.entries(changes)) {
    enacted[line] = (enacted[line] ?? 0) + delta;
    year[line] = (year[line] ?? 0) + delta;
  }
  table(api, "enacted").put({
    id: gov.id,
    changes: enacted,
    byYear: { ...(prior?.byYear ?? {}), [String(fy)]: year },
    ...(prior?.measures ? { measures: prior.measures } : {}),
  } as unknown as ModuleRow);
  const budget = legislatedBudget(api, gov, fy, adoptedBy, {});
  putBudget(api, budget);
  return budget;
}

/**
 * What the departments ask for next year, line by line: each line as the
 * body last enacted it. A budget bill with no executive to propose it
 * carries these lines (the legislature engine writes the bill).
 */
export function departmentRequests(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): Readonly<Record<string, number>> {
  return legislatedBudget(api, gov, fy, { kind: "requests" }, {}).spendingMinor;
}

/**
 * A line as the government adopted it for a fiscal year: its Census estimate
 * with every budget bill the body enacted, before any act amends it during
 * the year. Measures that change a line count their change from this.
 */
export function adoptedLine(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  line: string,
): number {
  return (
    legislatedBudget(api, gov, fy, { kind: "enacted" }, {}).spendingMinor[
      line
    ] ?? 0
  );
}

/**
 * A line as it stood before the year's own budget bill: the adopted line less
 * what that bill changed in it. What a service is measured against, so a
 * change the body adopts this year reaches the people the line serves, and
 * becomes the base the next year.
 */
export function lineBeforeBill(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  line: string,
): number {
  const year =
    (
      table(api, "enacted").get(gov.id) as unknown as
        { byYear?: Record<string, Record<string, number>> } | undefined
    )?.byYear?.[String(fy)]?.[line] ?? 0;
  return Math.max(0, adoptedLine(api, gov, fy, line) - year);
}

/**
 * A line as it would stand with no budget bill ever passed: the adopted line
 * less every change the government's bills carried into its enacted lines,
 * this year's and earlier years'. What a service is measured against, so a
 * raise a bill carries keeps moving the service in every later year it stays
 * in the line, and putting the old amount back ends it.
 */
export function lineWithoutBills(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  line: string,
): number {
  // The row for the year keeps its own lines as they stood with no bill, so the zero is read from the row.
  const row = budgetsOf(api, gov.id).find((b) => b.fiscalYear === fy);
  if (row?.baseSpendingMinor) return row.baseSpendingMinor[line] ?? 0;
  return Math.max(
    0,
    adoptedLine(api, gov, fy, line) -
      (enactedBudgetChanges(api, gov.id)[line] ?? 0),
  );
}

/**
 * A line's spending above what it would be with no budget bill and no act: the budget row's line less
 * the row's own no-bill line, so every bill the body enacted and every act that amended the line counts. The one reading of
 * "how far a line stands above its base" (owner rule: one engine per mechanic). Subtracting `baseBudget`
 * from a line is wrong for every government, whose lines carry forward from last year's, which
 * `baseBudget` leaves out: a line no bill raised read as raised (Whitney, Nevada: 475,182,513 of a county's
 * housing line), and a factor below one hid a real raise (Fort Carson, Colorado). A guard
 * (tests/guards/line-extra.test.ts) fails when a reader subtracts it again.
 */
export function lineExtra(
  api: CoreAPI,
  gov: GovernmentRow,
  budget: BudgetRow,
  line: string,
): number {
  return (
    (budget.spendingMinor[line] ?? 0) -
    lineWithoutBills(api, gov, budget.fiscalYear, line)
  );
}

/** A year's budget when its bill fails: the enacted lines carried forward. */
export function carriedBudget(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  adoptedBy: BudgetAdoption,
): BudgetRow {
  const budget = legislatedBudget(api, gov, fy, adoptedBy, {});
  putBudget(api, budget);
  return budget;
}

export function putBudget(api: CoreAPI, budget: BudgetRow): void {
  table(api, "budgets").put(budget as unknown as ModuleRow);
}

/** How a council votes its budget: the legislature's module carries it (`budgetVote`), the first carrier answers. */
function councilBudgetVote(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
): BudgetRow | null {
  const voted = carriersOf(api.state, "budgetVote")[0]?.budgetVote?.(
    api,
    gov,
    fy,
  );
  return (voted as BudgetRow | null | undefined) ?? null;
}

/** The day a government's public hearing on its next budget falls: the hearing lead before the year starts. */
function scheduleBudgetHearing(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  after: string,
): void {
  const date = addDays(
    makeIsoDate(`${fy}-${gov.fiscalYearStart}`),
    -api.parameter("budgetHearingLeadDays"),
  );
  // A year already inside its hearing lead at the opening has no hearing to hold.
  if (date <= after) return;
  api.moduleCalendar(BUDGETS_MODULE_ID).schedule({
    key: `hearing:${gov.id}:${fy}`,
    date,
    kind: "budget-hearing",
    source: {
      tag: "ESTIMATED",
      citation:
        "The body's public hearing on the executive's budget, before its vote (budgetHearingLeadDays)",
      asOf: api.state.date,
      estimatedFrom: "budgetHearingLeadDays",
    },
    sourceRecordIds: [gov.id],
  });
}

function holdBudgetHearing(
  api: CoreAPI,
  work: Readonly<ModuleCalendarWork>,
): void {
  if (work.kind !== "budget-hearing") return;
  const gov = table(api, "governments").get(
    work.sourceRecordIds[0]!,
  ) as unknown as GovernmentRow;
  // The legislature's module carries how a council holds its public hearing on the budget it will vote (`budgetHearing`).
  carriersOf(api.state, "budgetHearing")[0]?.budgetHearing?.(
    api,
    gov,
    fiscalYearOf(api.state.date, gov.fiscalYearStart) + 1,
  );
}

function adoptBudget(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  if (work.kind !== "budget-adoption") return;
  const gov = table(api, "governments").get(
    work.sourceRecordIds[0]!,
  ) as unknown as GovernmentRow;
  const fy = fiscalYearOf(api.state.date, gov.fiscalYearStart);
  // A body that meets votes its budget at its meeting that day (or already has).
  // The legislature's module says when a body's meeting votes the year's budget instead of the calendar (`budgetVoteWaits`).
  if (
    carriersOf(api.state, "budgetVoteWaits")[0]?.budgetVoteWaits?.(api, gov, fy)
  )
    return;
  adoptYear(api, gov, fy, work.source);
}

/**
 * The year's budget is voted at its body's meeting on the year's first day:
 * the same adoption the calendar runs, from the same calendar record.
 */
export function adoptBudgetAtMeeting(api: CoreAPI, governmentId: string): void {
  const gov = table(api, "governments").get(governmentId) as unknown as
    GovernmentRow | undefined;
  if (!gov) return;
  const fy = fiscalYearOf(api.state.date, gov.fiscalYearStart);
  const work = api
    .moduleCalendar(BUDGETS_MODULE_ID)
    .get(`adopt:${gov.id}:${fy}`);
  if (!work || work.date !== api.state.date) return;
  adoptYear(api, gov, fy, work.source);
}

function adoptYear(
  api: CoreAPI,
  gov: GovernmentRow,
  fy: number,
  source: ModuleCalendarWork["source"],
): void {
  // The town's council votes its own budget where the legislature engine runs.
  const enactedBefore = { ...enactedBudgetChanges(api, gov.id) };
  const voted = councilBudgetVote(api, gov, fy);
  let budget: BudgetRow;
  if (voted) budget = voted;
  else {
    // No body votes it (no seated members, or nothing to vote on): the
    // enacted lines carry, as a charter's carry-forward does.
    budget = carriedBudget(api, gov, fy, { kind: "rule" });
  }
  // The year's budget carries what the laws that set a line's level say.
  runStandingLineLaws(api);
  // The notice names who adopted it: the body's vote, or the carry-forward rule.
  api.emit({
    id: `budget-adopted:${budget.id}`,
    date: api.state.date,
    kind: "budget-adopted",
    personIds: [],
    placeId: lawChain(api).townPlaceId,
    source: voted
      ? {
          tag: "SOURCED",
          citation: `Budget adopted (${budget.adoptedBy.kind})`,
          asOf: api.state.date,
        }
      : source,
    publicRecord: true,
    news: true,
    facts: {
      governmentId: gov.id,
      fiscalYear: String(fy),
      adoptedBy: budget.adoptedBy.kind,
    },
  });
  // The line changes the body enacted this year reach whatever each line
  // pays for, as an amendment's change does (law-effects handlers).
  if (voted) {
    const after = enactedBudgetChanges(api, gov.id);
    for (const line of [
      ...new Set([...Object.keys(after), ...Object.keys(enactedBefore)]),
    ].sort()) {
      const delta = (after[line] ?? 0) - (enactedBefore[line] ?? 0);
      if (delta === 0) continue;
      api.emit({
        id: `budget-line-changed:${budget.id}:${line}:adopted`,
        date: api.state.date,
        kind: "budget-line-changed",
        personIds: executiveOfCut(api, gov, delta),
        placeId: lawChain(api).townPlaceId,
        source: {
          tag: "SOURCED",
          citation: `Budget adopted (${budget.adoptedBy.kind})`,
          asOf: api.state.date,
        },
        publicRecord: true,
        news: false,
        facts: {
          governmentId: gov.id,
          level: gov.level,
          line,
          deltaMinor: String(delta),
          // The cut's share of the line it came from, which the director weighs the department head's visit by.
          ...cutShareFact(budget.spendingMinor[line], delta),
          ...executiveFact(api, gov, delta),
          measureId: `budget:${gov.id}:${fy}`,
        },
      });
    }
  }
  api.moduleCalendar(BUDGETS_MODULE_ID).schedule({
    key: `adopt:${gov.id}:${fy + 1}`,
    date: `${fy + 1}-${gov.fiscalYearStart}`,
    kind: "budget-adoption",
    source: source,
    sourceRecordIds: [gov.id],
  });
  scheduleBudgetHearing(api, gov, fy + 1, api.state.date);
}

/** The share of a line a cut took, 0 to 1 (the line as adopted, after the cut, and the cut): none for a raise. */
function cutShareFact(
  adoptedMinor: number | undefined,
  delta: number,
): { share?: string } {
  if (delta >= 0 || adoptedMinor === undefined) return {};
  const cut = -delta;
  const before = adoptedMinor + cut;
  if (before <= 0) return {};
  return { share: String(Math.min(1, cut / before)) };
}

/**
 * The government account a law row's jurisdiction pays into: a township's law is filed under
 * its unit, the government key its treasury carries (`governmentOfJurisdiction`).
 */
function accountFor(api: CoreAPI, jurisdiction: string): string | null {
  const gov = governmentOfJurisdiction(api, jurisdiction);
  return gov ? `cash:${gov.organizationId}:residual` : null;
}

/** Residence law chains and their opening rows, by world and the residence's place id. */
const residenceLaw = new Map<
  string,
  { chain: LawChain; rows: readonly LawRowInput[] } | null
>();
function residenceLawFor(seed: string, startedAt: string, placeId: string) {
  const key = `${seed}|${startedAt}|${placeId}`;
  if (residenceLaw.has(key)) return residenceLaw.get(key)!;
  let found: { chain: LawChain; rows: readonly LawRowInput[] } | null = null;
  const place = corePlaceByJurisdictionId(placeId as never);
  if (place) {
    let chain: LawChain | null = null;
    try {
      chain = lawChainForPlace(place.key);
    } catch {
      chain = null;
    }
    if (chain) found = { chain, rows: startingLawRows(chain, seed, startedAt) };
  }
  residenceLaw.set(key, found);
  return found;
}

/**
 * The income and payroll tax law in force where a worker lives (audit 12). The
 * town's own residents read the town's law. Anyone else reads their own
 * residence's chain (federal, their state, county and place): the town's
 * recorded rows where the jurisdiction is shared with the town (so enacted
 * acts count), the starting rows for the rest.
 */
function residentLaw(
  api: CoreAPI,
  placeId: string,
): (series: string) => LawInForceAnswer {
  if (placeId === lawChain(api).townPlaceId)
    return (series) => lawInForceToday(api, series);
  const own = residenceLawFor(api.state.seed, api.state.startedAt, placeId);
  const town = lawChain(api);
  const shared = new Set(town.levels.map((l) => l.jurisdiction));
  return (series) => {
    if (!own) {
      // stopgapId: SG-WORLD-withholding-residence-law
      api.stopgap("SG-WORLD-withholding-residence-law");
      const answer = lawInForceToday(api, series);
      return {
        ...answer,
        levels: answer.levels.map((l) =>
          l.level === "federal" ? l : { ...l, row: null },
        ),
      };
    }
    // stopgapId: SG-WORLD-withholding-residence-law
    api.stopgap("SG-WORLD-withholding-residence-law");
    const rowsOf = (of: string) => {
      const recorded = storedLawRowsOfSeries(api, of);
      const seen = new Set(recorded.map((r) => r.id));
      return [
        ...recorded,
        ...own.rows.filter(
          (r) =>
            r.series === of && !shared.has(r.jurisdiction) && !seen.has(r.id),
        ),
      ];
    };
    const resolve = (of: string): LawInForceAnswer =>
      resolveLawInForce({
        series: of,
        chain: own.chain,
        date: api.state.date,
        rows: rowsOf(of),
        // A town's income tax stands only while its state grants the power,
        // for a resident of another place in it as for the town's own
        // (`readLawInForce`): Dennis, Massachusetts, seed f090a903…: a
        // federal official living in the township kept paying its tax after
        // the state took the power away.
        ...(of === "income-tax"
          ? {
              localTaxGrant:
                resolve("local-income-tax-authority").levels.find(
                  (l) => l.level === "state",
                )?.row ?? null,
            }
          : {}),
      });
    return resolve(series);
  };
}

/** On payday: the taxes the law in force says come out of this paycheck go to each government. */
function withhold(
  api: CoreAPI,
  receipt: Readonly<WorkPayrollJournalReceipt>,
): void {
  const paid = receipt.paidMinor;
  if (paid <= 0) return;
  // Pay from a treasury is spending on the line the post draws on.
  if (receipt.group)
    for (const part of receipt.components)
      notePublicPay(api, {
        id: part.id,
        organizationId: receipt.organizationId,
        jobId: part.jobId,
        personId: receipt.personId,
        paidMinor: part.paidMinor,
      });
  else
    notePublicPay(api, {
      id: receipt.id,
      organizationId: receipt.organizationId,
      jobId: receipt.jobId,
      personId: receipt.personId,
      paidMinor: paid,
    });
  withholdPay(api, {
    id: receipt.id,
    personId: receipt.personId,
    paidMinor: paid,
    fromAt: receipt.fromAt,
    throughAt: receipt.throughAt,
    workplaceId: api.state.organizations.get(receipt.organizationId)?.placeId,
  });
}

/**
 * The taxes the law in force takes out of one pay (a paycheck, an official's
 * salary) go from the person's cash to each government with a treasury, in one
 * journal entry; the year's pay so far is kept for the Social Security wage base.
 */
export function withholdPay(
  api: CoreAPI,
  pay: {
    readonly id: string;
    readonly personId: string;
    readonly paidMinor: number;
    readonly fromAt: string;
    readonly throughAt: string;
    /** Pay no more than the payer's cash holds: an owner's estimated payment on profit that has not all reached them as cash. */
    readonly limitToCash?: boolean;
    /** The place the pay was earned in, when it is known; a worker who lives elsewhere owes its local jurisdictions their nonresident rates. */
    readonly workplaceId?: string;
  },
): void {
  const paid = pay.paidMinor;
  if (paid <= 0) return;
  const person = api.state.people.get(pay.personId);
  if (!person) return;
  const periodDays = Math.max(
    1,
    Math.round(
      (Date.parse(pay.throughAt) - Date.parse(pay.fromAt)) / 86_400_000,
    ) + 1,
  );
  const due = withholdingDue(api, person, paid, periodDays);
  const { ytdId, ytd } = due;
  let lines = [
    ...due.lines,
    ...nonresidentLocalLines(
      api,
      person.placeId,
      pay.workplaceId,
      paid,
      periodDays,
    ),
  ];
  if (pay.limitToCash) {
    const owed = lines.reduce((n, l) => n + l.minor, 0);
    const held = Math.max(
      0,
      api.accounts().balance(`cash:${pay.personId}:residual`),
    );
    if (owed > held)
      lines = lines.map((l) => ({
        ...l,
        minor: Math.floor((l.minor * held) / owed),
      }));
  }
  if (
    lines.some(
      (l) =>
        l.level === "county" || l.level === "township" || l.level === "city",
    )
  ) {
    // stopgapId: SG-WORLD-withholding-local-base
    api.stopgap("SG-WORLD-withholding-local-base");
  }
  const posted = postWithholding(api, {
    id: `withholding:${pay.id}`,
    payerId: pay.personId,
    payrollReceiptId: pay.id,
    paidMinor: paid,
    periodDays,
    yearToDateMinor: ytd,
    lines,
  });
  // A tax an act enacted that took pay: the person may tie it to its law once
  // they have heard a story about it (the price engine's reader). Only laws
  // the town voted (`enactedBy`) are read, never a starting law or a
  // federal deduction.
  if (posted)
    for (const line of lines) {
      if (line.minor <= 0 || line.tax !== "income" || !line.enactedBy) continue;
      notifyTaxWithheld(api, {
        id: pay.id,
        personId: pay.personId,
        lawId: line.lawId,
        key: line.graduated
          ? GRADUATED_INCOME_TAX_QUESTION
          : ADOPT_INCOME_TAX_QUESTION,
        taxMinor: line.minor,
        monthlyEarningsMinor: Math.round(
          (paid * 365) / periodDays / treasuryMonthsPerYear(),
        ),
      });
    }
  // The year's pay counts once the paycheck is withheld, or had nothing to withhold.
  if (posted || !lines.some((l) => l.minor > 0))
    table(api, "yearToDate").put({
      id: ytdId,
      minor: ytd + paid,
    } as unknown as ModuleRow);
}

/**
 * What a worker who lives outside the town owes the town's county, city and
 * township income taxes for the pay earned in it: each row's nonresident rate
 * (`terms.nonresidentRate`, a share of the base the row names) in place of its
 * resident rate. A resident of the town, or pay earned elsewhere, owes none
 * here; the residence's own law (`withholdingDue`) is read separately.
 */
function nonresidentLocalLines(
  api: CoreAPI,
  residencePlaceId: string,
  workplaceId: string | undefined,
  paidMinor: number,
  periodDays: number,
): readonly WithholdingLine[] {
  const town = lawChain(api).townPlaceId;
  if (workplaceId !== town || residencePlaceId === town) return [];
  const answer = lawInForceToday(api, "income-tax");
  const levels = answer.levels.flatMap((level) => {
    const rate = level.row?.terms?.nonresidentRate;
    if (
      !level.row ||
      level.setAside ||
      typeof rate !== "number" ||
      !(rate > 0) ||
      (level.level !== "county" &&
        level.level !== "city" &&
        level.level !== "township")
    )
      return [];
    return [
      {
        ...level,
        row: {
          ...level.row,
          value: rate,
          unit: "percent-flat",
        },
      },
    ];
  });
  if (!levels.length) return [];
  const none = { ...answer, governing: null, levels: [] };
  return withholdingFor({
    paidMinor,
    periodDays,
    yearToDateMinor: 0,
    incomeTax: { ...answer, levels } as typeof answer,
    socialSecurity: none as typeof answer,
    medicare: none as typeof answer,
    index: taxIndexOf(api),
  });
}

/**
 * The lines the income and payroll tax law in force where a person lives
 * takes out of one pay of `paidMinor` over `periodDays`, against their pay so
 * far this year (the Social Security wage base). Read on payday by
 * `withholdPay` and, posting nothing, by `withholdingOnPay`.
 */
function withholdingDue(
  api: CoreAPI,
  person: Readonly<{ id: string; placeId: string }>,
  paidMinor: number,
  periodDays: number,
): {
  readonly lines: readonly WithholdingLine[];
  readonly ytdId: string;
  readonly ytd: number;
} {
  const law = residentLaw(api, person.placeId);
  const ytdId = `${person.id}:${api.state.date.slice(0, 4)}`;
  const ytd =
    (
      table(api, "yearToDate").get(ytdId) as unknown as
        { minor: number } | undefined
    )?.minor ?? 0;
  const lines = withholdingFor({
    paidMinor,
    periodDays,
    yearToDateMinor: ytd,
    incomeTax: law("income-tax"),
    socialSecurity: law("social-security-tax"),
    medicare: law("medicare-tax"),
    index: taxIndexOf(api),
  });
  return { lines, ytdId, ytd };
}

/**
 * What the law in force would take out of one pay to this person, in minor
 * units, posting nothing: the same lines `withholdPay` posts on payday
 * (income tax at each level, Social Security, Medicare), for a reader of
 * take-home pay (campaigns' `giftBudget`). Zero for no pay or no such person,
 * and in a world whose payroll withholds nothing (no budgets or laws module).
 */
export function withholdingOnPay(
  api: CoreAPI,
  pay: {
    readonly personId: string;
    readonly paidMinor: number;
    readonly periodDays: number;
  },
): number {
  if (
    pay.paidMinor <= 0 ||
    !api.state.modules.has(BUDGETS_MODULE_ID) ||
    !api.state.modules.has(LAWS_MODULE_ID)
  )
    return 0;
  const person = api.state.people.get(pay.personId);
  if (!person) return 0;
  let withheld = 0;
  for (const line of withholdingDue(api, person, pay.paidMinor, pay.periodDays)
    .lines)
    withheld += Math.max(0, line.minor);
  return withheld;
}

/**
 * Post one withholding: the payer's cash to each government with a treasury
 * in the game, in one journal entry. Only lines that reach a treasury are
 * kept on the record, and the record is kept only once the entry posts.
 */
function postWithholding(
  api: CoreAPI,
  input: Omit<
    WithholdingRecord,
    "date" | "personId" | "postings" | "source"
  > & {
    readonly payerId: string;
  },
): WithholdingRecord | null {
  const postings: { id: string; accountId: string; deltaMinor: number }[] = [];
  const kept: WithholdingLine[] = [];
  let total = 0;
  for (const [index, line] of input.lines.entries()) {
    if (line.minor <= 0) continue;
    // A government with no treasury here (another state's, a county or city
    // the world does not model) is paid as an outside government: the tax
    // leaves the paycheck for its outside account, against the due record
    // this withholding itself writes (see `slotOf`).
    const account =
      accountFor(api, line.jurisdiction) ??
      `cash:${outsideGovernment(api, line.jurisdiction)}:residual`;
    kept.push(line);
    // The posting names its tax and the law row it took, so every paycheck's
    // journal entry says what it withheld and under which law; the table keeps
    // the full record only for the player's circle.
    postings.push({
      id: `${input.id}:tax:${index}:${line.level}:${line.tax}:${line.lawId}`,
      accountId: account,
      deltaMinor: line.minor,
    });
    total += line.minor;
  }
  if (!total) return null;
  recordIncomeTaxApplied(api, {
    targetId: input.payerId,
    target: "person",
    count: 1,
    lines: kept,
  });
  postings.unshift({
    id: `${input.id}:tax:out`,
    accountId: `cash:${input.payerId}:residual`,
    deltaMinor: -total,
  });
  const record: WithholdingRecord = {
    id: input.id,
    date: api.state.date,
    personId: input.payerId,
    payrollReceiptId: input.payrollReceiptId,
    paidMinor: input.paidMinor,
    periodDays: input.periodDays,
    yearToDateMinor: input.yearToDateMinor,
    lines: kept,
    postings,
    source: {
      // SOURCED only when every law row read is; a carried-back estimate makes
      // the record an estimate (audit 13).
      tag: kept.some((l) => l.estimate) ? "ESTIMATED" : "SOURCED",
      citation: [...new Set(kept.map((l) => l.lawId))].join(" ; "),
      asOf: api.state.date,
      ...(kept.some((l) => l.estimate)
        ? {
            estimatedFrom: `Law rows read that are estimates: ${kept
              .filter((l) => l.estimate)
              .map((l) => l.lawId)
              .join(" ; ")}`,
          }
        : {}),
    },
  };
  // The payroll taxes the worker paid, on the worker's own reach row.
  for (const line of kept) {
    const series = PAYROLL_TAX_SERIES[line.tax];
    if (series)
      lawApplied(api, {
        key: series,
        lawId: line.lawId,
        targetId: input.payerId,
        target: "person",
        engine: BUDGETS_MODULE_ID,
        what: "withheld",
        amountMinor: line.minor,
      });
  }
  // The journal reads the record from its slot; the table keeps it once posted.
  holdWithholdingSlot(api, record);
  const state = api.state as CoreState;
  api.postJournal({
    id: `journal:${api.state.date}:${state.cashJournal.nextSequence}`,
    date: api.state.date,
    expectedSequence: state.cashJournal.nextSequence,
    sourceRef: { kind: WITHHOLDING_KIND, id: record.id },
    postings,
  });
  if (keepsWhy(api.state as CoreState, input.payerId)) {
    landWithholdingChange(api, record);
    table(api, "withholding").put(record as unknown as ModuleRow);
  }
  // The entry is posted: the held slot (a second copy of every posting) is let go.
  slots.get(api.state)?.delete(record.id);
  return record;
}

/**
 * A law that changes what is withheld from someone's pay lands on them: the
 * lines of this withholding against the last one kept for the person, by the
 * share of pay each takes. Only a change of the law row read (a new rate or a
 * new level taxing) counts, never a bigger or smaller paycheck.
 */
function landWithholdingChange(api: CoreAPI, record: WithholdingRecord): void {
  // Against the last paycheck of the same kind (a job's payroll, a stipend):
  // a stipend taxed on other lines than a job's pay is not a law's change.
  const kind = (r: WithholdingRecord) => r.payrollReceiptId.split(":")[0];
  const earlierOnes = withholdingOf(api, record.personId)
    .filter(
      (r) =>
        r.id !== record.id && r.date < record.date && kind(r) === kind(record),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const earlier = earlierOnes[0];
  if (!earlier || record.paidMinor <= 0 || earlier.paidMinor <= 0) return;
  // A line is its government's tax: a worker can owe two cities' income taxes
  // on one paycheck (where they live and where they work), so the level alone
  // would read one city's line against the other's as a change of law
  // (Aldora, Georgia, seed 35649d4b…: twelve state workers "felt" the city
  // income tax land every payday).
  const keyOf = (l: WithholdingLine) => `${l.level}|${l.jurisdiction}|${l.tax}`;
  const now = new Set(record.lines.map(keyOf));
  // A line comes and goes with the size of the pay: a short week under the
  // withholding floor takes nothing at that level, and the next full week
  // takes it again. That is no law's change. So a line is read against the
  // last paycheck that carried it, and a line no earlier paycheck carried, or
  // one that drops out, counts only when its law row began after the last
  // paycheck or ended by this one (King William, Virginia, seed
  // c201bbff-d974-43cf-8b16-058cbfc31d36: the federal income tax "landed" on
  // the player 13 times in a year, each with a mood and stress impulse and a
  // Journal line).
  const lastWith = (key: string) => {
    for (const r of earlierOnes) {
      const line = r.lines.find((l) => keyOf(l) === key);
      if (line) return { r, line };
    }
    return undefined;
  };
  const lawOf = (lawId: string) =>
    lawRowById(api, lawId) ?? lawRowById(api, lawId.split("#")[0]!);
  const began = (lawId: string) => {
    const row = lawOf(lawId);
    return !row || row.effectiveDate > earlier.date;
  };
  const ended = (lawId: string) => {
    const row = lawOf(lawId);
    return !row || (row.endDate !== null && row.endDate <= record.date);
  };
  let from: WithholdingRecord = earlier;
  const changed = record.lines.find((l) => {
    const last = lastWith(keyOf(l));
    if (!last) return began(l.lawId);
    if (last.line.lawId === l.lawId) return false;
    from = last.r;
    return true;
  });
  const dropped = changed
    ? undefined
    : earlier.lines.find((l) => !now.has(keyOf(l)) && ended(l.lawId));
  const cause = changed ?? dropped;
  if (!cause) return;
  const take = (r: WithholdingRecord) =>
    1 - r.lines.reduce((n, l) => n + l.minor, 0) / r.paidMinor;
  const was = take(from);
  if (!(was > 0)) return;
  const lineShare = (r: WithholdingRecord, of: WithholdingLine) =>
    (r.lines.find((l) => keyOf(l) === keyOf(of))?.minor ?? 0) / r.paidMinor;
  landTaxChange(api, {
    personId: record.personId,
    obligationId: record.id,
    lawId: cause.lawId,
    series: cause.tax === "income" ? "income-tax" : `${cause.tax}-tax`,
    // The law's own change: what its line took of pay then against now, never
    // a bigger or smaller take from the other lines (a graduated rate, a
    // different pay period).
    share: (lineShare(from, cause) - lineShare(record, cause)) / was,
  });
}

/**
 * The government a jurisdiction names: by its id (a city, a state), by its
 * canonical jurisdiction id (`jurisdictionId`: the town's own, a state's, the
 * nation's), or by the government key its treasury carries (a township under
 * its township's law jurisdiction).
 */
export function governmentOfJurisdiction(
  api: CoreAPI,
  jurisdiction: string,
): GovernmentRow | undefined {
  // A world without the budgets module has no governments.
  const all = api.state.modules.has(BUDGETS_MODULE_ID) ? governments(api) : [];
  return (
    all.find((row) => row.id === jurisdiction) ??
    all.find((row) => row.jurisdictionId === jurisdiction) ??
    all.find(
      (row) =>
        api.state.organizations.get(row.organizationId)?.governmentFacts
          ?.governmentKey === jurisdiction,
    )
  );
}

/**
 * Amend a line of a government's budget in force (an ordinance or act that
 * changes spending), recorded with the measure that did it.
 */
export function amendBudget(
  api: CoreAPI,
  input: {
    readonly governmentId: string;
    readonly line: string;
    readonly deltaMinor: number;
    readonly measureId: string;
    /**
     * Which side of the budget the line is on (default spending). A revenue
     * line is aid a higher treasury pays (budgets-treasury.ts); a revenue
     * change is never carried into later years' budgets and blames no
     * executive.
     */
    readonly side?: "spending" | "revenue";
    /**
     * A passed budget bill's change: it joins the government's enacted lines,
     * which every later year's budget starts from (the carry rule above). A
     * one-time grant or a law that applies its own amount each year leaves
     * this off.
     */
    readonly carry?: boolean;
  },
): BudgetRow | null {
  const gov = governmentOfJurisdiction(api, input.governmentId);
  if (!gov) return null;
  const fy = fiscalYearOf(api.state.date, gov.fiscalYearStart);
  const budget = table(api, "budgets").get(
    `budget:${gov.id}:${fy}`,
  ) as unknown as BudgetRow | undefined;
  if (!budget) return null;
  if (input.carry) {
    const prior = table(api, "enacted").get(gov.id) as unknown as
      | {
          changes: Record<string, number>;
          byYear?: Record<string, Record<string, number>>;
          measures?: Record<string, string>;
        }
      | undefined;
    const changes = { ...(prior?.changes ?? {}) };
    const year = { ...(prior?.byYear?.[String(fy)] ?? {}) };
    changes[input.line] = (changes[input.line] ?? 0) + input.deltaMinor;
    year[input.line] = (year[input.line] ?? 0) + input.deltaMinor;
    table(api, "enacted").put({
      id: gov.id,
      changes,
      byYear: { ...(prior?.byYear ?? {}), [String(fy)]: year },
      // The measure that last carried a change into the line, for the engines that pay from it.
      measures: { ...(prior?.measures ?? {}), [input.line]: input.measureId },
    } as unknown as ModuleRow);
  }
  const measure = lawMeasureOf(api, input.measureId);
  const revenue = input.side === "revenue";
  const sideKey = revenue ? "revenueMinor" : "spendingMinor";
  const amended: BudgetRow = {
    ...budget,
    [sideKey]: {
      ...budget[sideKey],
      [input.line]: Math.max(
        0,
        (budget[sideKey][input.line] ?? 0) + input.deltaMinor,
      ),
    },
    adoptedBy: {
      ...budget.adoptedBy,
      // One kind of id: the measure's own, once; a law in force since before the game is no measure.
      amendedBy: [
        ...new Set([
          ...(budget.adoptedBy.amendedBy ?? []),
          ...(measure ? [measure] : []),
        ]),
      ],
    },
  };
  table(api, "budgets").put(amended as unknown as ModuleRow);
  if (gov.level === "federal" && !revenue) refreshPassThroughs(api);
  // The change reaches whatever that line pays for (law-effects handlers).
  api.emit({
    id: `budget-line-changed:${budget.id}:${input.line}:${input.measureId}`,
    date: api.state.date,
    kind: "budget-line-changed",
    personIds: revenue ? [] : executiveOfCut(api, gov, input.deltaMinor),
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `Budget amended by ${input.measureId}`,
      asOf: api.state.date,
    },
    publicRecord: true,
    news: false,
    facts: {
      governmentId: gov.id,
      level: gov.level,
      line: input.line,
      deltaMinor: String(input.deltaMinor),
      ...(revenue ? {} : executiveFact(api, gov, input.deltaMinor)),
      // The cut's share of the line it came from, which the director weighs the department head's visit by.
      ...(revenue
        ? {}
        : cutShareFact(
            (budget.spendingMinor[input.line] ?? 0) + input.deltaMinor,
            input.deltaMinor,
          )),
      measureId: input.measureId,
      carried: input.carry ? "yes" : "no",
      side: revenue ? "revenue" : "spending",
    },
  });
  return amended;
}

/**
 * The measure that last changed a government's spending line: the bill,
 * ordinance, act or adoption whose amendment the budget now stands on, with
 * the day it changed. Null while the line is as the world opened it.
 */
export function lineChangedBy(
  api: CoreAPI,
  governmentId: string,
  line: string,
): { readonly measureId: string; readonly date: string } | null {
  const row = table(api, "lineChanges").get(
    `${governmentId}:${line}`,
  ) as unknown as { measureId: string; date: string } | undefined;
  return row ? { measureId: row.measureId, date: row.date } : null;
}

/** What a government's treasury has received from outside the town's flows. */
export function outsideRevenueOf(api: CoreAPI, governmentId: string): number {
  return (
    table(api, "outsideRevenue").query("byGovernment", [
      governmentId,
    ]) as unknown as { amountMinor: number }[]
  ).reduce((sum, r) => sum + r.amountMinor, 0);
}

/** A tax installment a named group of payers paid a treasury. */
export interface TaxPayment {
  readonly id: string;
  readonly governmentId: string;
  readonly line: string;
  readonly payerId: string;
  readonly payerName: string;
  readonly dueOn: string;
  readonly date: string;
  /** What the outside group paid. */
  readonly amountMinor: number;
  /** The whole installment due from this line's payers. */
  readonly installmentMinor?: number;
  /** What the town's own payers paid on this line, taken off the installment. */
  readonly townPaidMinor?: number;
}

/** A payment from a treasury to a named group of payees outside the town. */
export interface SpendingPayment {
  readonly id: string;
  readonly governmentId: string;
  readonly line: string;
  readonly payeeId: string;
  readonly payeeName: string;
  readonly kind: string;
  readonly date: string;
  readonly amountMinor: number;
}

/** What a government's treasury has paid to named payees outside the town, by line. */
export function spendingPaymentsOf(
  api: CoreAPI,
  governmentId: string,
): readonly SpendingPayment[] {
  return table(api, "spendingPayments").query("byGovernment", [
    governmentId,
  ]) as unknown as SpendingPayment[];
}

/** What a government's treasury has received from named payers of its taxes. */
export function taxPaymentsOf(
  api: CoreAPI,
  governmentId: string,
): readonly TaxPayment[] {
  return table(api, "taxPayments").query("byGovernment", [
    governmentId,
  ]) as unknown as TaxPayment[];
}

export function governments(api: CoreAPI): readonly GovernmentRow[] {
  return table(api, "governments").rows() as unknown as GovernmentRow[];
}
/** What the laws have added to a government's line in a fiscal year so far, in minor units (negative for a cut). */
export function lineChangedInYear(
  api: CoreAPI,
  governmentId: string,
  fy: number,
  line: string,
): number {
  const row = table(api, "enacted").get(governmentId) as unknown as
    { byYear?: Record<string, Record<string, number>> } | undefined;
  return row?.byYear?.[String(fy)]?.[line] ?? 0;
}
/**
 * What a government's year has brought in against what it was bringing in
 * when its budget was written, net of what its body has already amended in:
 * the room a body has to amend the adopted budget (owner, Nov 15: a council
 * amends for a cause on record, not because members wish a line were
 * different). The cause is the treasury's own months: what it took in a month
 * (collected, borrowing left out, plus aid received) since the fiscal year
 * began, over the months before it, as a share of the year's planned revenue
 * for the months closed. Receipts are compared with the treasury's own earlier
 * pace so the answer holds for a town, a county and a state alike. Positive
 * room is money over plan a body may raise lines by; negative is the shortfall
 * it must cut by; null before a month of the year has closed or with no month
 * before it to compare.
 */
export function amendmentRoom(
  api: CoreAPI,
  governmentId: string,
): {
  readonly roomMinor: number;
  readonly cause: "receipts-over-plan" | "receipts-under-plan";
  readonly months: number;
  /** The arithmetic behind the room, for dev mode: the monthly take now and in the months before the year, the revenue planned for the months closed, and what is already amended in. */
  readonly nowMinor: number;
  readonly paceMinor: number;
  readonly plannedMinor: number;
  readonly amendedMinor: number;
} | null {
  const gov = governmentOfJurisdiction(api, governmentId);
  if (!gov) return null;
  const fy = fiscalYearOf(api.state.date, gov.fiscalYearStart);
  const budget = budgetsOf(api, gov.id).find((b) => b.fiscalYear === fy);
  if (!budget) return null;
  const took = (m: {
    collectedMinor: number;
    borrowedMinor: number;
    aidReceivedMinor: number;
  }) => m.collectedMinor - m.borrowedMinor + m.aidReceivedMinor;
  const all = treasuryMonthsOf(api, gov.id);
  const since = all.filter(
    (m) => m.date >= budget.startsOn && m.date <= api.state.date,
  );
  const before = all
    .filter((m) => m.date < budget.startsOn)
    .slice(-treasuryMonthsPerYear());
  if (!since.length || !before.length) return null;
  const pace = before.reduce((a, m) => a + took(m), 0) / before.length;
  if (!(pace > 0)) return null;
  const now = since.reduce((a, m) => a + took(m), 0) / since.length;
  const planned =
    (Object.values(budget.revenueMinor).reduce((a, v) => a + v, 0) *
      since.length) /
    treasuryMonthsPerYear();
  const enacted = table(api, "enacted").get(gov.id) as unknown as
    { byYear?: Record<string, Record<string, number>> } | undefined;
  const amended = Object.values(enacted?.byYear?.[String(fy)] ?? {}).reduce(
    (a, v) => a + v,
    0,
  );
  const roomMinor = Math.round(planned * (now / pace - 1) - amended);
  return {
    roomMinor,
    cause: roomMinor >= 0 ? "receipts-over-plan" : "receipts-under-plan",
    months: since.length,
    nowMinor: Math.round(now),
    paceMinor: Math.round(pace),
    plannedMinor: Math.round(planned),
    amendedMinor: amended,
  };
}
export function budgetsOf(
  api: CoreAPI,
  governmentId: string,
): readonly BudgetRow[] {
  return table(api, "budgets").query("byGovernment", [
    governmentId,
  ]) as unknown as BudgetRow[];
}
export function withholdingOf(
  api: CoreAPI,
  personId: string,
): readonly WithholdingRecord[] {
  return table(api, "withholding").query("byPerson", [
    personId,
  ]) as unknown as WithholdingRecord[];
}
// Re-exported so the opening county sample reads it through this entry (families guard).
export {
  householdOpeningCash,
  medianTransactionBalance,
} from "../starting-cash";
export { depositsHeld, withdrawSavings } from "../accounts";
/** The employer taxes a business reads, through the budgets family (families guard: business.ts reaches employer taxes only through here). */
export {
  EMPLOYER_TAXES_MODULE_ID,
  employerTaxShareOfWage,
  premisesTaxYearMinor,
} from "./employer-taxes";
// Re-exported so the climate engine reads the states' bases through this entry (families guard).
export { residentsOf, STATES } from "./outside-budgets";
// The director reads the awards a government made (and their bids) through this entry.
export { awardsOn } from "./contracts";
