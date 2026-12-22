/**
 * Two-level population (AGENTS.md, "Keep it simple"). Full people exist only
 * where they matter: the player's circle and household, public workers and
 * other named people. Everyone else is the modeled wider population: compact
 * household records that the counts are read from, and one residents account
 * per place that receives their wages and income and pays their purchases.
 *
 * `collapseToTwoLevels` turns a fully generated opening into that shape with
 * every total unchanged: people, cash, wages, retirement income and household
 * purchases. The residents engine then moves that money through the one
 * balanced journal on recorded dates.
 */
import { addDays, makeIsoDate, lastDayOfMonth } from "./kernel/dates";
import { stopgap } from "./stopgaps";
import {
  OUTSIDE_MARKET_KIND,
  outsideMarketAccount,
} from "./opening-outside-market";
import type { FinanceContractInput } from "./modules/finance";
import { FinanceReadGuard } from "./finance-plan";
import {
  nextWorkPayrollPeriod,
  workPayPeriodAtIndex,
  type WorkPayrollCalendarInput,
} from "./work-pay-period";
import type {
  CoreInput,
  HouseholdInput,
  HuskInput,
  IsoDate,
  JobInput,
  OrganizationInput,
  PersonId,
  PersonInput,
  PlaceId,
  Source,
  WorkCommitmentInput,
} from "./types";
import { dollarsOfPayHours } from "./world-opening-scale";
import { parameter } from "./parameters";
import {
  outsideLaborForce,
  placeNoninstitutionalQuartersShare,
} from "./gov-rules/place-population";
import { OPENING_KIN } from "./opening-kin";
import { huskOf } from "./person-husk";
import { DAYS_PER_YEAR } from "./household-income";
import { corePlaceByKey } from "./place-lookup";
import { RESIDENTS_KIND } from "./residents-constants";
export { RESIDENTS_KIND };

export const RESIDENTS_STOPGAP = "SG-CORE-residents-cadence";

export type ResidentFlowKind =
  "wages" | "retirement" | "purchase" | "outside-sales" | "outside-costs";

export type ResidentCadence =
  | { kind: "days"; every: number }
  | { kind: "months"; every: number; day: number };

/** One standing money flow between the wider population and a recorded owner. */
export interface ResidentFlowInput {
  id: string;
  kind: ResidentFlowKind;
  /** Finance kind for totals, e.g. household.food or income.retirement. */
  financeKind: string;
  payerId: string;
  payeeId: string;
  /** Residents account on the wider-population side of this flow. */
  residentsId: string;
  placeId: PlaceId;
  amountMinor: number;
  firstAt: IsoDate;
  cadence: ResidentCadence;
  endsAt?: IsoDate;
  salesReceipt: boolean;
  marketAdjusted: boolean;
  /**
   * Pay from jobs the game doesn't model: follows the place's pay level since
   * the opening (its finance conditions' wage factor), as modeled jobs'
   * pay does through their yearly raises.
   */
  payIndexed?: boolean;
  /** The employer whose count workers this pays (wages only). */
  organizationId?: string;
  /** Workers this wage flow pays, by job id; shrinks as people are filled in. */
  jobIds?: readonly string[];
  /** Each counted job's pay per day; amount = round(sum × periodFactor). */
  perDayMinorByJob?: Readonly<Record<string, number>>;
  periodFactor?: number;
  /**
   * A payroll paid twice a month is two flows, one per payday, each carrying
   * half the month: this lists the other payday's flow, which pays the same jobs.
   */
  partnerFlowIds?: readonly string[];
  /** Unplaced-worker pay: how many counted workers it pays (the opening's employment target less recorded jobs). */
  unplacedWorkers?: number;
  /**
   * Unplaced-worker pay for the civilian residents of the place's
   * group-quarters rooms, a pool apart from its households' at its own rate.
   */
  quarters?: true;
  outsideId?: string;
  /** Purchase and retirement flows: each merged household contract's amount (fill-in takes it back). */
  amountByContract?: Readonly<Record<string, number>>;
  source: Source;
}

/**
 * The pool a place's unplaced workers are paid from: its households', or its
 * group-quarters rooms' (their civilian residents earn the place's own
 * median earnings, apart from the households').
 */
export function unplacedPoolOf(placeId: PlaceId, quarters: boolean): string {
  return quarters ? `${placeId}:quarters` : placeId;
}

/** A collapsed household: the records the counts come from and fill-in draws on. */
export interface ResidentHouseholdRecord {
  household: HouseholdInput;
  people: readonly PersonInput[];
  jobs: readonly JobInput[];
  workCommitments: readonly WorkCommitmentInput[];
  contracts: readonly FinanceContractInput[];
}

export interface ResidentsInput {
  version: "core2-residents-v1";
  accounts: readonly { placeId: PlaceId; accountId: string }[];
  households: readonly ResidentHouseholdRecord[];
  flows: readonly ResidentFlowInput[];
  /** Employer payday calendars the counted workers were on (fill-in reuses their cadence). */
  calendars?: readonly WorkPayrollCalendarInput[];
  /**
   * Real households each counted household of a place stands for, where the
   * place opens at its Census count from a sample of its households (omit a
   * place for one each). Every reader of a count multiplies by it.
   */
  weights?: Readonly<Record<PlaceId, number>>;
  source: Source;
}

const sum = (values: Iterable<number>) => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

function dayOf(date: string): number {
  return Number(date.slice(8, 10));
}

/** First date on or after `from` that falls on `day` (clamped to the month's end). */
export function nextMonthDay(from: IsoDate, day: number, months = 1): IsoDate {
  const at = new Date(`${from}T00:00:00.000Z`);
  const candidate = (year: number, month: number) => {
    const last = lastDayOfMonth(year, month + 1);
    return new Date(Date.UTC(year, month, Math.min(day, last)))
      .toISOString()
      .slice(0, 10);
  };
  const same = candidate(at.getUTCFullYear(), at.getUTCMonth());
  if (same >= from) return makeIsoDate(same);
  return makeIsoDate(candidate(at.getUTCFullYear(), at.getUTCMonth() + months));
}

export function advanceCadence(at: IsoDate, cadence: ResidentCadence): IsoDate {
  if (cadence.kind === "days")
    return makeIsoDate(addDays(makeIsoDate(at), cadence.every));
  const date = new Date(`${at}T00:00:00.000Z`);
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + cadence.every, 1),
  );
  return nextMonthDay(
    makeIsoDate(target.toISOString().slice(0, 10)),
    cadence.day,
  );
}

function perDayWageMinor(row: WorkCommitmentInput): number {
  const minutes = sum(row.slots.map((slot) => slot.minutes));
  return (minutes * row.hourlyMinor) / 60 / row.periodDays;
}

const MONTHS_PER_YEAR = 12;

/** A household's monthly living costs paid outside the town, due on the 1st. */
export function householdOutsideFlow(
  key: string,
  payerId: string,
  placeId: PlaceId,
  amountMinor: number,
  start: IsoDate,
  outsideId: string,
  residentsId: string,
  source: Source,
): ResidentFlowInput {
  return {
    id: `residents:outside-living:${key}`,
    kind: "purchase",
    financeKind: "household.outside-living-costs",
    payerId,
    payeeId: outsideId,
    residentsId,
    placeId,
    amountMinor,
    firstAt: nextMonthDay(makeIsoDate(addDays(makeIsoDate(start), 1)), 1),
    cadence: { kind: "months", every: 1, day: 1 },
    salesReceipt: false,
    marketAdjusted: false,
    source,
  };
}

/**
 * A public employer's rank-and-file workers (a school district's teachers, a
 * police department's officers, a post office's carriers) are counted workers
 * like any employer's: the owner of the employer's pay authority pays their
 * wages through the counts' payroll, as it pays its full workers' due pay, so
 * there is no reason to keep them, and their households, as full people. Full
 * people are the player and their circle, officials and other named people
 * (owner, Oct 11, "Two-level population"; OWNER-DECISIONS.md, Oct 14,
 * "Generated versus simulated people": "everyone else is counted until the
 * player meets or clicks them"). Keeping a dense town's public workers full
 * grew the year 36 s when #5044 kept teachers, and doubled M1-02 once the
 * town's own jobs hired to the employment the world has.
 */
export function isPublicPayEmployer(org: {
  publicPayAuthority?: unknown;
}): boolean {
  return !!org.publicPayAuthority;
}

/**
 * Who stays a full person: the circle, people whose job is at an organization
 * that is not an employer, a public organization's named staff (a clerk, an
 * organizer), and whole households. Officeholders stay full through their
 * serving terms (counted-demotion.ts); a public employer's other workers are
 * counted (isPublicPayEmployer).
 */
export function fullPeople(input: CoreInput): Set<PersonId> {
  // The circle: the player, family and the people they know (coworkers they
  // haven't met are filled in when met). Without a player, the supplied focus.
  const player = input.people.find((row) => row.id === input.playerId);
  const keep = new Set<PersonId>(
    player
      ? [player.id, ...player.familyIds, ...player.knownIds]
      : input.focusPersonIds,
  );
  const organizations = new Map(input.organizations.map((o) => [o.id, o]));
  for (const job of input.jobs) {
    const employer = organizations.get(job.organizationId);
    if (employer && employer.kind !== "employer") keep.add(job.personId);
  }
  for (const org of input.publicOrganizations ?? [])
    for (const staff of org.staff ?? []) keep.add(staff.personId);
  // Households are never split: their contracts and cash are shared.
  for (const home of input.households)
    if (home.memberIds.some((id) => keep.has(id)))
      for (const id of home.memberIds) keep.add(id);
  return keep;
}

/**
 * A relative living outside the town who keeps a record of their own is kept
 * lightly: they work and retire by monthly pulls that move no money
 * (jobs-elsewhere.ts), so they are given no cost of living and no cash, and
 * with those no rent, no mortgage and no bills. Someone who moves away leaves
 * the same way (modules/moves.ts `leave`). Relatives in the counts keep both:
 * the place's work pays them there.
 */
export function withRelativesKeptLightly(
  input: CoreInput,
  keep?: ReadonlySet<PersonId>,
): CoreInput {
  return {
    ...input,
    people: input.people.map((row) =>
      row.tier === OPENING_KIN.kinTier && (!keep || keep.has(row.id))
        ? { ...row, liquidMinor: 0, livingCostDailyMinor: 0 }
        : row,
    ),
  };
}

/**
 * Collapse everyone outside `fullPeople` into the wider population. Every
 * total is unchanged: people (full plus counted), cash (people plus residents
 * accounts), wages, retirement income and household purchases.
 */
export interface CollapseOptions {
  keep?: ReadonlySet<PersonId>;
  /** The part of a counted household's living cost not bought locally (a labeled CEX and HUD estimate) leaves the town. Off when an outside-spending engine is installed. */
  outsideLivingCosts?: boolean;
  /** Pay for counted workers the opening couldn't place (a labeled ACS median-earnings estimate). Off when a jobs engine places them. */
  unplacedWorkerIncome?: boolean;
  /** Real households each counted household of a place stands for (see `ResidentsInput.weights`). */
  weights?: Readonly<Record<PlaceId, number>>;
}

/**
 * This world's median earnings for a place's workers, dollars a year: the hours of the nation's
 * average pay a worker with earnings takes home in a year (the relationship ACS B20002 gives,
 * calibration only) at this world's own opening pay (owner, Dec 7, 2026: "no real figures in my
 * game"). Every place reads the nation's relationship until the world's regional economy sets a
 * place's own.
 */
export function placeEarningsOf(
  placeKey: string,
  seed: string,
  startedAt: string,
): number {
  void placeKey;
  // stopgapId: SG-LABOR-place-earnings-national
  stopgap("SG-LABOR-place-earnings-national");
  return dollarsOfPayHours(parameter("placeEarningsPayHours"), seed, startedAt);
}
function collapseToTwoLevelsSetup(
  input: CoreInput,
  options: CollapseOptions = {},
) {
  stopgap(RESIDENTS_STOPGAP);
  const keep = new Set(options.keep ?? fullPeople(input));
  const start = makeIsoDate(input.startedAt);
  const peopleById = new Map(input.people.map((row) => [row.id, row]));
  const collapsedHomes = input.households.filter(
    (home) => !home.memberIds.some((id) => keep.has(id)),
  );
  const collapsedHomeIds = new Set(collapsedHomes.map((home) => home.id));
  const collapsed = new Set<PersonId>();
  for (const home of collapsedHomes)
    for (const id of home.memberIds) collapsed.add(id);
  for (const row of input.people)
    if (!keep.has(row.id) && !collapsed.has(row.id))
      throw new Error(`Person outside every household: ${row.id}`);

  const source: Source = {
    tag: "ESTIMATED",
    asOf: start,
    citation:
      "Wider population: the generated households of this place, kept as records and counts rather than individually simulated people (two-level population).",
    estimatedFrom:
      "Totals equal the full generated opening: people, cash, wages, retirement income and household purchases.",
  };
  // A public employer holds no cash: its counted workers are paid by the owner
  // of its pay authority (its government's), as its full ones are.
  const organizationsById = new Map(input.organizations.map((o) => [o.id, o]));
  const payerOf = (organizationId: string) => {
    const org = organizationsById.get(organizationId);
    const owner =
      org && isPublicPayEmployer(org)
        ? org.publicPayAuthority?.ownerId
        : undefined;
    return owner && organizationsById.has(owner) ? owner : organizationId;
  };
  const accountByPlace = new Map<PlaceId, string>();
  const residentCash = new Map<string, number>();
  const accountFor = (placeId: PlaceId) => {
    let id = accountByPlace.get(placeId);
    if (!id) {
      id = `residents:${placeId}`;
      accountByPlace.set(placeId, id);
      residentCash.set(id, 0);
    }
    return id;
  };
  const homeOf = new Map<PersonId, HouseholdInput>();
  for (const home of collapsedHomes) {
    const account = accountFor(home.placeId);
    for (const id of home.memberIds) {
      homeOf.set(id, home);
      // A sampled household stands for as many as its place's weight says.
      residentCash.set(
        account,
        residentCash.get(account)! +
          (peopleById.get(id)?.liquidMinor ?? 0) *
            (home.weight ?? options.weights?.[home.placeId] ?? 1),
      );
    }
  }
  return {
    keep,
    start,
    peopleById,
    collapsedHomes,
    collapsedHomeIds,
    collapsed,
    source,
    payerOf,
    accountByPlace,
    residentCash,
    accountFor,
    homeOf,
  };
}

function collapseToTwoLevelsWages(
  input: CoreInput,
  fromSetup: ReturnType<typeof collapseToTwoLevelsSetup>,
) {
  const { collapsed, start, homeOf, accountFor, payerOf } = fromSetup;

  // Jobs and commitments of collapsed workers become count wage flows.
  const jobsByPerson = new Map<PersonId, JobInput[]>();
  for (const job of input.jobs)
    if (collapsed.has(job.personId))
      jobsByPerson.set(job.personId, [
        ...(jobsByPerson.get(job.personId) ?? []),
        job,
      ]);
  const commitmentsByPerson = new Map<PersonId, WorkCommitmentInput[]>();
  for (const row of input.workCommitments ?? [])
    if (collapsed.has(row.personId))
      commitmentsByPerson.set(row.personId, [
        ...(commitmentsByPerson.get(row.personId) ?? []),
        row,
      ]);
  const calendars = new Map(
    (input.workPayrollCalendars ?? []).map((row) => [row.id, row]),
  );
  const flows: ResidentFlowInput[] = [];
  const wageGroups = new Map<
    string,
    {
      calendar: WorkPayrollCalendarInput;
      residentsId: string;
      placeId: PlaceId;
      perDay: number;
      jobIds: string[];
      perDayByJob: Record<string, number>;
      source: Source;
    }
  >();
  for (const [personId, rows] of commitmentsByPerson)
    for (const row of rows) {
      if (row.endsAt !== undefined && row.endsAt <= start) continue;
      const calendar = row.payrollCalendarId
        ? calendars.get(row.payrollCalendarId)
        : undefined;
      if (!calendar)
        throw new Error(`Collapsed worker has no payroll calendar: ${row.id}`);
      const home = homeOf.get(personId)!;
      const residentsId = accountFor(home.placeId);
      const key = `${calendar.id}|${residentsId}`;
      const group = wageGroups.get(key) ?? {
        calendar,
        residentsId,
        placeId: home.placeId,
        perDay: 0,
        jobIds: [],
        perDayByJob: {},
        source: row.paySource,
      };
      group.perDay += perDayWageMinor(row);
      group.jobIds.push(row.jobId);
      group.perDayByJob[row.jobId] =
        (group.perDayByJob[row.jobId] ?? 0) + perDayWageMinor(row);
      wageGroups.set(key, group);
    }
  for (const [key, group] of wageGroups) {
    const calendar = group.calendar;
    const base = {
      kind: "wages" as const,
      financeKind: "work.count-payroll",
      payerId: payerOf(calendar.organizationId),
      payeeId: group.residentsId,
      residentsId: group.residentsId,
      placeId: group.placeId,
      salesReceipt: false,
      marketAdjusted: false,
      organizationId: calendar.organizationId,
      jobIds: group.jobIds,
      perDayMinorByJob: group.perDayByJob,
      source: group.source,
    };
    // Paydays from the opening on, each paying its whole period: a period
    // begun before the opening was worked before it, and its payday pays it
    // (a payday on the opening day was paid before it, in the opening cash).
    const reads = new FinanceReadGuard(),
      units = { zero: 0, one: 1, monthsPerYear: MONTHS_PER_YEAR };
    const period = nextWorkPayrollPeriod(reads, calendar, start, start, units);
    const firstDue = makeIsoDate(period.dueAt);
    const firstIndex = period.index;
    const first = firstDue;
    if (calendar.periodDays) {
      flows.push({
        ...base,
        id: `residents:wages:${key}`,
        amountMinor: Math.round(group.perDay * calendar.periodDays),
        periodFactor: calendar.periodDays,
        firstAt: first,
        cadence: { kind: "days", every: calendar.periodDays },
      });
    } else {
      const months = calendar.periodMonths ?? 1;
      const monthly = (group.perDay * DAYS_PER_YEAR) / MONTHS_PER_YEAR;
      const twice =
        calendar.rule === "twice-calendar-month-after-inclusive-period-end";
      // A payroll paid twice a month pays on the calendar's own two dates (the
      // first due date and the one after it), never on a day worked out from them.
      const days = twice
        ? [
            dayOf(first),
            dayOf(
              makeIsoDate(
                workPayPeriodAtIndex(
                  reads,
                  calendar,
                  firstIndex + 1,
                  start,
                  units,
                ).dueAt,
              ),
            ),
          ]
        : [dayOf(first)];
      const ids = days.map((_, index) => `residents:wages:${key}:${index}`);
      days.forEach((day, index) =>
        flows.push({
          ...base,
          id: ids[index]!,
          ...(ids.length > 1
            ? { partnerFlowIds: ids.filter((_, other) => other !== index) }
            : {}),
          amountMinor: Math.round((monthly * months) / days.length),
          periodFactor:
            (DAYS_PER_YEAR / MONTHS_PER_YEAR) * (months / days.length),
          firstAt: nextMonthDay(first, day),
          cadence: { kind: "months", every: months, day },
        }),
      );
    }
  }
  return { jobsByPerson, commitmentsByPerson, calendars, flows };
}

function collapseToTwoLevelsPurchases(
  input: CoreInput,
  fromSetup: ReturnType<typeof collapseToTwoLevelsSetup>,
  fromWages: ReturnType<typeof collapseToTwoLevelsWages>,
) {
  const { collapsed, homeOf, accountFor } = fromSetup;
  const { flows } = fromWages;

  // Contracts: household purchases merge; retirement income goes to residents.
  const contracts: FinanceContractInput[] = [];
  const purchaseGroups = new Map<
    string,
    { rows: FinanceContractInput[]; residentsId: string; placeId: PlaceId }
  >();
  const removedIncome: FinanceContractInput[] = [];
  const contractsByHome = new Map<string, FinanceContractInput[]>();
  for (const row of input.finance?.contracts ?? []) {
    const collapsedPayers = row.payerIds.filter((id) => collapsed.has(id));
    const payeeCollapsed = collapsed.has(row.payeeId);
    if (!collapsedPayers.length && !payeeCollapsed) {
      contracts.push(row);
      continue;
    }
    if (collapsedPayers.length) {
      const home = homeOf.get(collapsedPayers[0]!)!;
      if (
        collapsedPayers.length !== row.payerIds.length ||
        (row.householdId !== undefined && row.householdId !== home.id) ||
        payeeCollapsed ||
        row.accruesArrears ||
        row.creditFacilityId ||
        row.interestFacilityId ||
        row.recipientIncome ||
        row.externalInflow
      )
        throw new Error(`Unsupported collapsed purchase terms: ${row.id}`);
      contractsByHome.set(home.id, [
        ...(contractsByHome.get(home.id) ?? []),
        row,
      ]);
      const residentsId = accountFor(home.placeId);
      const bucket = Math.floor((dayOf(row.dueAt) - 1) / 7);
      const key = [
        row.payeeId,
        row.kind,
        row.periodMonths,
        !!row.salesReceipt,
        !!row.marketAdjusted,
        row.endsAt ?? "",
        bucket,
        residentsId,
      ].join("|");
      const group = purchaseGroups.get(key) ?? {
        rows: [],
        residentsId,
        placeId: home.placeId,
      };
      group.rows.push(row);
      purchaseGroups.set(key, group);
      continue;
    }
    if (!row.recipientIncome || row.kind !== "income.retirement")
      throw new Error(`Unsupported collapsed income terms: ${row.id}`);
    const home = homeOf.get(row.payeeId)!;
    contractsByHome.set(home.id, [
      ...(contractsByHome.get(home.id) ?? []),
      row,
    ]);
    removedIncome.push(row);
  }
  for (const [key, group] of purchaseGroups) {
    const first = group.rows[0]!;
    const amount = sum(group.rows.map((row) => row.amountMinor));
    if (amount <= 0) continue;
    const day = Math.round(
      sum(group.rows.map((row) => dayOf(row.dueAt) * row.amountMinor)) / amount,
    );
    const firstDue = group.rows.map((row) => row.dueAt).sort()[0]!;
    flows.push({
      id: `residents:purchase:${key}`,
      kind: "purchase",
      financeKind: first.kind,
      payerId: group.residentsId,
      payeeId: first.payeeId,
      residentsId: group.residentsId,
      placeId: group.placeId,
      amountMinor: amount,
      firstAt: nextMonthDay(makeIsoDate(firstDue), Math.max(1, day)),
      cadence: {
        kind: "months",
        every: first.periodMonths,
        day: Math.max(1, day),
      },
      ...(first.endsAt ? { endsAt: first.endsAt } : {}),
      salesReceipt: !!first.salesReceipt,
      marketAdjusted: !!first.marketAdjusted,
      amountByContract: Object.fromEntries(
        group.rows.map((row) => [row.id, row.amountMinor]),
      ),
      source: first.source,
    });
  }
  return { contracts, removedIncome, contractsByHome };
}

function collapseToTwoLevelsRetirees(
  fromSetup: ReturnType<typeof collapseToTwoLevelsSetup>,
  fromWages: ReturnType<typeof collapseToTwoLevelsWages>,
  fromPurchases: ReturnType<typeof collapseToTwoLevelsPurchases>,
) {
  const { homeOf, accountFor } = fromSetup;
  const { flows } = fromWages;
  const { removedIncome, contracts } = fromPurchases;
  // Collapsed retirees: the outside payer pays the residents directly, and
  // their share leaves the per-person funding obligation.
  if (removedIncome.length) {
    const removedIds = new Set(removedIncome.map((row) => row.id));
    const removedAwards = new Set(
      removedIncome.map((row) => row.recipientIncome!.sourceFactId),
    );
    const outsideByPayer = new Map<string, string>();
    for (let index = 0; index < contracts.length; index++) {
      const row = contracts[index]!;
      const inflow = row.externalInflow;
      if (!inflow?.incomeContractIds) continue;
      const removed = inflow.incomeContractIds.filter((id) =>
        removedIds.has(id),
      );
      if (!removed.length) continue;
      const remaining = inflow.incomeContractIds.filter(
        (id) => !removedIds.has(id),
      );
      const awards = (inflow.sourceAwardIds ?? []).filter(
        (id) => !removedAwards.has(id),
      );
      const removedHere = new Set(removed);
      let removedAmount = 0;
      for (const child of removedIncome)
        if (removedHere.has(child.id)) {
          removedAmount += child.amountMinor;
          for (const payer of child.payerIds)
            outsideByPayer.set(payer, row.payerIds[0]!);
        }
      if (!remaining.length) {
        contracts.splice(index, 1);
        index--;
      } else
        contracts[index] = {
          ...row,
          amountMinor: row.amountMinor - removedAmount,
          externalInflow: {
            ...inflow,
            incomeContractIds: remaining,
            sourceAwardIds: awards,
          },
        };
    }
    const retirementGroups = new Map<
      string,
      {
        amount: number;
        row: FinanceContractInput;
        residentsId: string;
        placeId: PlaceId;
        byContract: Record<string, number>;
      }
    >();
    for (const row of removedIncome) {
      const home = homeOf.get(row.payeeId)!;
      const residentsId = accountFor(home.placeId);
      const payer = outsideByPayer.get(row.payerIds[0]!) ?? row.payerIds[0]!;
      const key = `${payer}|${row.dueAt}|${row.periodMonths}|${residentsId}`;
      const group = retirementGroups.get(key) ?? {
        amount: 0,
        row: { ...row, payerIds: [payer] },
        residentsId,
        placeId: home.placeId,
        byContract: {},
      };
      group.amount += row.amountMinor;
      group.byContract[row.id] = row.amountMinor;
      retirementGroups.set(key, group);
    }
    for (const [key, group] of retirementGroups)
      flows.push({
        id: `residents:retirement:${key}`,
        kind: "retirement",
        financeKind: group.row.kind,
        payerId: group.row.payerIds[0]!,
        payeeId: group.residentsId,
        residentsId: group.residentsId,
        placeId: group.placeId,
        amountMinor: group.amount,
        firstAt: makeIsoDate(group.row.dueAt),
        cadence: {
          kind: "months",
          every: group.row.periodMonths,
          day: dayOf(group.row.dueAt),
        },
        salesReceipt: false,
        marketAdjusted: false,
        amountByContract: group.byContract,
        source: group.row.source,
      });
  }
}

function collapseToTwoLevelsOutsideCosts(
  input: CoreInput,
  options: CollapseOptions = {},
  fromSetup: ReturnType<typeof collapseToTwoLevelsSetup>,
  fromWages: ReturnType<typeof collapseToTwoLevelsWages>,
) {
  const { start, accountFor, peopleById, collapsedHomeIds } = fromSetup;
  const { flows } = fromWages;

  // Living costs not bought from a local seller (rent above all: HUD fair
  // market rent is part of each household's assigned cost) are paid outside
  // the town on the 1st. Counted households share one flow; full ones pay
  // from their own payer.
  const outsideAccounts = new Map(
    input.organizations
      .filter((row) => row.kind === OUTSIDE_MARKET_KIND)
      .map((row) => [row.placeId, row]),
  );
  const addedOutside: OrganizationInput[] = [];
  const outsideFor = (placeId: PlaceId) => {
    let row = outsideAccounts.get(placeId);
    if (!row) {
      row = outsideMarketAccount(placeId, start);
      outsideAccounts.set(placeId, row);
      addedOutside.push(row);
    }
    return row.id;
  };
  const boundMonthlyByHome = new Map<string, number>();
  for (const row of input.finance?.contracts ?? []) {
    const home = row.householdId;
    if (!home || !row.kind.startsWith("household.") || row.periodMonths <= 0)
      continue;
    boundMonthlyByHome.set(
      home,
      (boundMonthlyByHome.get(home) ?? 0) + row.amountMinor / row.periodMonths,
    );
  }
  const livingSource: Source = {
    tag: "ESTIMATED",
    asOf: start,
    citation:
      "Each household's assigned living cost (BLS CEX basket plus HUD Fair Market Rent) less what it buys from recorded local sellers.",
    estimatedFrom:
      "Paid on the 1st to landlords, lenders and sellers outside the town.",
  };
  const countedOutside = new Map<
    PlaceId,
    { amount: number; byHome: Record<string, number> }
  >();
  for (const home of options.outsideLivingCosts === false
    ? []
    : input.households) {
    const members = home.memberIds.map((id) => peopleById.get(id)!);
    const payer = members.find((row) => row.livingCostDailyMinor > 0);
    if (!payer) continue;
    const assigned = Math.round(
      (sum(members.map((row) => row.livingCostDailyMinor)) * DAYS_PER_YEAR) /
        MONTHS_PER_YEAR,
    );
    const unbound = Math.max(
      0,
      Math.round(assigned - (boundMonthlyByHome.get(home.id) ?? 0)),
    );
    if (unbound <= 0) continue;
    if (collapsedHomeIds.has(home.id)) {
      const group = countedOutside.get(home.placeId) ?? {
        amount: 0,
        byHome: {},
      };
      group.amount += unbound;
      group.byHome[`household:${home.id}`] = unbound;
      countedOutside.set(home.placeId, group);
    } else
      flows.push(
        householdOutsideFlow(
          home.id,
          payer.id,
          home.placeId,
          unbound,
          start,
          outsideFor(home.placeId),
          accountFor(home.placeId),
          livingSource,
        ),
      );
  }
  return { addedOutside, outsideFor, livingSource, countedOutside };
}

function collapseToTwoLevelsUnplaced(
  input: CoreInput,
  options: CollapseOptions = {},
  fromSetup: ReturnType<typeof collapseToTwoLevelsSetup>,
  fromWages: ReturnType<typeof collapseToTwoLevelsWages>,
  fromOutsideCosts: ReturnType<typeof collapseToTwoLevelsOutsideCosts>,
) {
  const { start, accountFor, peopleById, collapsedHomes, accountByPlace } =
    fromSetup;
  const { flows } = fromWages;
  const { outsideFor, countedOutside, livingSource } = fromOutsideCosts;
  // Workers the opening couldn't place in a town firm (other industries or
  // jobs outside the town) still earn: the employment target from the
  // opening's own ACS/CPS receipt, less recorded jobs, at the median recorded
  // wage, paid every two weeks from outside.
  const receipt = input.placeMetadata?.openingEmploymentReceipt;
  const receiptRow = receipt
    ? (JSON.parse(receipt) as {
        employmentTarget?: number;
        residentSourceCohort?: number;
      })
    : undefined;
  const target = receiptRow ? Number(receiptRow.employmentTarget) : NaN;
  // The share of the receipt's resident cohort the opening employs: what any
  // place's adults are held to, since the receipt counts the town's residents
  // but the counted households of the places around it earn alike.
  const employmentRate =
    Number.isFinite(target) && Number(receiptRow?.residentSourceCohort) > 0
      ? target / Number(receiptRow!.residentSourceCohort)
      : NaN;
  const annualWages = input.jobs
    .map((row) => row.wageDailyMinor * DAYS_PER_YEAR)
    .sort((a, b) => a - b);
  // What the town's residents with earnings earn (ACS median earnings, the
  // place's own where its sample is firm enough), else the town's median
  // recorded wage. Many unplaced workers commute, so the town's own firms'
  // pay isn't theirs.
  const placeKey = input.placeMetadata?.placeKey ?? "";
  const placeEarnings = placeEarningsOf(placeKey, input.seed, input.startedAt);
  const recordedMedian = annualWages[Math.floor(annualWages.length / 2)] ?? 0;
  // The place's median earnings (ACS B20002, people with earnings) count its
  // residents of noninstitutional group quarters too, a college town's
  // students above all. The civilian residents of its rooms earn it as it
  // is; its households' unplaced workers earn it blended toward the town's
  // median recorded wage by those residents' share of the place (a place
  // with none, or a town with no recorded wage, reads it as it is).
  const quartersShare =
    placeEarnings && recordedMedian > 0
      ? placeNoninstitutionalQuartersShare(
          corePlaceByKey(placeKey)?.sourceGeoid,
          input.seed,
        )
      : 0;
  if (quartersShare > 0) stopgap("SG-GQ-place-earnings-blend");
  const median = placeEarnings
    ? quartersShare > 0
      ? (1 - quartersShare) * placeEarnings * 100 +
        quartersShare * recordedMedian
      : placeEarnings * 100
    : recordedMedian;
  const roomMedian = placeEarnings ? placeEarnings * 100 : recordedMedian;
  const adults = (ids: Iterable<PersonId>) => {
    let n = 0;
    for (const id of ids) {
      const born = peopleById.get(id)?.birthDate;
      if (
        born &&
        Number(start.slice(0, 4)) - Number(born.slice(0, 4)) >=
          parameter("votingAge")
      )
        n++;
    }
    return n;
  };
  const allAdults = adults(peopleById.keys());
  // Households and the civilian residents of group-quarters rooms are two
  // pools, each paid its own rate; residents of institutions and military
  // quarters are outside the civilian labor force and in neither.
  const poolKey = unplacedPoolOf;
  const countedAdultsByPool = new Map<string, number>();
  const countedEmployedByPool = new Map<string, number>();
  const jobHolders = new Set(input.jobs.map((row) => row.personId));
  // People, not records: a sampled household stands for as many as its own
  // weight says, or its place's (a county's records each carry their own, so a
  // count of records alone gave a county of thousands the jobs of a few
  // hundred people).
  for (const home of collapsedHomes) {
    if (outsideLaborForce(home.quarters)) continue;
    const key = poolKey(home.placeId, !!home.quarters);
    const weight = home.weight ?? options.weights?.[home.placeId] ?? 1;
    countedAdultsByPool.set(
      key,
      (countedAdultsByPool.get(key) ?? 0) + adults(home.memberIds) * weight,
    );
    countedEmployedByPool.set(
      key,
      (countedEmployedByPool.get(key) ?? 0) +
        home.memberIds.filter((id) => jobHolders.has(id)).length * weight,
    );
  }
  // Each place's counted adults work at the receipt's rate: the workers the
  // opening left unplaced are that rate of the place's adults less those it
  // placed, and each place's flow pays its own (Warm Springs, Arkansas: one
  // sum sized from the town alone went to the first place, leaving the
  // places around it with no pay at all).
  if (options.unplacedWorkerIncome !== false && median > 0)
    for (const placeId of accountByPlace.keys())
      for (const quarters of [false, true]) {
        const key = poolKey(placeId, quarters);
        if (quarters && !countedAdultsByPool.has(key)) continue;
        const unplaced =
          Number.isFinite(employmentRate) && allAdults > 0
            ? Math.max(
                0,
                employmentRate * (countedAdultsByPool.get(key) ?? 0) -
                  (countedEmployedByPool.get(key) ?? 0),
              )
            : 0;
        if (unplaced <= 0) continue;
        const pay = quarters ? roomMedian : median;
        const blended = !quarters && quartersShare > 0;
        // The adults above are already people (each household times its
        // weight), so the workers left unplaced and their pay are too.
        flows.push({
          id: quarters
            ? `residents:unplaced-wages:${placeId}:quarters`
            : `residents:unplaced-wages:${placeId}`,
          kind: "wages",
          financeKind: "work.unplaced-residents",
          payerId: outsideFor(placeId),
          payeeId: accountFor(placeId),
          residentsId: accountFor(placeId),
          placeId,
          amountMinor: Math.round((unplaced * pay * 14) / DAYS_PER_YEAR),
          unplacedWorkers: unplaced,
          ...(quarters ? { quarters: true as const } : {}),
          firstAt: makeIsoDate(addDays(makeIsoDate(start), 14)),
          cadence: { kind: "days", every: 14 },
          salesReceipt: false,
          marketAdjusted: false,
          payIndexed: true,
          source: {
            tag: "ESTIMATED",
            asOf: start,
            citation: placeEarnings
              ? `Opening employment target (the nation's employed-by-age pattern at the world's own employment) less recorded jobs, at the place's median earnings in this world${blended ? " blended toward the town's median recorded wage" : ""}.`
              : "Opening employment target (the nation's employed-by-age pattern at the world's own employment) less recorded jobs, at the town's median recorded wage.",
            estimatedFrom: `${Math.round(unplaced)} counted ${quarters ? "residents of group-quarters rooms" : "workers"} in industries or places the opening doesn't model, each earning $${Math.round(pay / 100)} a year${
              !placeEarnings
                ? " (the town's median recorded wage; no firm place estimate)"
                : blended
                  ? ` (the place's median earnings, $${Math.round(placeEarnings)}, weighed ${(1 - quartersShare).toFixed(3)} against the town's median recorded wage, $${Math.round(recordedMedian / 100)}, weighed ${quartersShare.toFixed(3)}, the place's share in noninstitutional group quarters)`
                  : " (the place's median earnings)"
            }; a labeled estimate for the modeled wider population.`,
          },
        });
      }
  for (const [placeId, group] of countedOutside)
    flows.push({
      ...householdOutsideFlow(
        `counted:${placeId}`,
        accountFor(placeId),
        placeId,
        group.amount,
        start,
        outsideFor(placeId),
        accountFor(placeId),
        livingSource,
      ),
      amountByContract: group.byHome,
    });
}

function collapseToTwoLevelsAssemble(
  input: CoreInput,
  options: CollapseOptions = {},
  fromSetup: ReturnType<typeof collapseToTwoLevelsSetup>,
  fromWages: ReturnType<typeof collapseToTwoLevelsWages>,
  fromPurchases: ReturnType<typeof collapseToTwoLevelsPurchases>,
  fromOutsideCosts: ReturnType<typeof collapseToTwoLevelsOutsideCosts>,
): CoreInput {
  const {
    collapsed,
    peopleById,
    collapsedHomeIds,
    collapsedHomes,
    accountByPlace,
    keep,
    residentCash,
    source,
  } = fromSetup;
  const { flows, jobsByPerson, commitmentsByPerson, calendars } = fromWages;
  const { contracts, contractsByHome } = fromPurchases;
  const { addedOutside } = fromOutsideCosts;

  // Full people's ties to collapsed people become husks (met later, filled in then).
  const husks = new Map<PersonId, HuskInput>(
    (input.husks ?? []).map((row) => [row.id, row]),
  );
  for (const row of input.people) {
    if (!keep.has(row.id)) continue;
    for (const id of [...row.familyIds, ...row.knownIds]) {
      if (!collapsed.has(id) || husks.has(id)) continue;
      const other = peopleById.get(id)!;
      husks.set(id, huskOf(other));
    }
  }

  const households: ResidentHouseholdRecord[] = collapsedHomes.map((home) => ({
    household: home,
    // Nobody in the counts has a run past until they're filled in (the
    // engines' pre-start passes write it then); their upbringing is kept.
    // Nor where they learned each name they know: fill-in rebuilds that from
    // their past (MEMORY-FLAT; modules/residents.ts, knownSources).
    people: home.memberIds.map((id) => {
      const { knownIdSources: _sources, ...row } = peopleById.get(id)!;
      void _sources;
      return row;
    }),
    jobs: home.memberIds.flatMap((id) => jobsByPerson.get(id) ?? []),
    workCommitments: home.memberIds.flatMap(
      (id) => commitmentsByPerson.get(id) ?? [],
    ),
    contracts: contractsByHome.get(home.id) ?? [],
  }));
  const accounts: OrganizationInput[] = [...accountByPlace].map(
    ([placeId, id]) => ({
      id,
      placeId,
      name: "Residents not individually followed",
      kind: RESIDENTS_KIND,
      liquidMinor: Math.round(residentCash.get(id)!),
      source,
    }),
  );
  const collapsedCommitments = new Set(
    [...commitmentsByPerson.values()].flat().map((row) => row.id),
  );
  const workPayrollCalendars = (input.workPayrollCalendars ?? [])
    .map((row) => ({
      ...row,
      workCommitmentIds: row.workCommitmentIds.filter(
        (id) => !collapsedCommitments.has(id),
      ),
    }))
    .filter((row) => row.workCommitmentIds.length);
  return {
    ...input,
    people: input.people.filter((row) => keep.has(row.id)),
    households: input.households.filter((row) => !collapsedHomeIds.has(row.id)),
    jobs: input.jobs.filter((row) => !collapsed.has(row.personId)),
    workCommitments: (input.workCommitments ?? []).filter(
      (row) => !collapsed.has(row.personId),
    ),
    workPayrollCalendars,
    organizations: [...input.organizations, ...accounts, ...addedOutside],
    familyLinks: (input.familyLinks ?? []).filter((row) =>
      row.personIds.every((id) => keep.has(id)),
    ),
    focusPersonIds: input.focusPersonIds.filter((id) => keep.has(id)),
    husks: [...husks.values()],
    ...(input.finance ? { finance: { ...input.finance, contracts } } : {}),
    residents: {
      version: "core2-residents-v1",
      accounts: [...accountByPlace].map(([placeId, accountId]) => ({
        placeId,
        accountId,
      })),
      households,
      ...(options.weights && Object.keys(options.weights).length
        ? { weights: options.weights }
        : {}),
      // Flows already recorded (e.g. outside buyers) are kept.
      flows: [...(input.residents?.flows ?? []), ...flows],
      calendars: [
        ...new Set(
          [...commitmentsByPerson.values()]
            .flat()
            .map((row) => row.payrollCalendarId)
            .filter((id): id is string => !!id),
        ),
      ].map((id) => calendars.get(id)!),
      source,
    },
  };
}

export function collapseToTwoLevels(
  input: CoreInput,
  options: CollapseOptions = {},
): CoreInput {
  const fromSetup = collapseToTwoLevelsSetup(input, options);
  const fromWages = collapseToTwoLevelsWages(input, fromSetup);
  const fromPurchases = collapseToTwoLevelsPurchases(
    input,
    fromSetup,
    fromWages,
  );
  collapseToTwoLevelsRetirees(fromSetup, fromWages, fromPurchases);
  const fromOutsideCosts = collapseToTwoLevelsOutsideCosts(
    input,
    options,
    fromSetup,
    fromWages,
  );
  collapseToTwoLevelsUnplaced(
    input,
    options,
    fromSetup,
    fromWages,
    fromOutsideCosts,
  );
  return collapseToTwoLevelsAssemble(
    input,
    options,
    fromSetup,
    fromWages,
    fromPurchases,
    fromOutsideCosts,
  );
}
