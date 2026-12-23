/**
 * The housing market's front door for reads: a household's tenure and its
 * housing-status row, a place's rental stock and its latest homeless count,
 * and the eviction cases. Each function answers one question; none returns a
 * table. The ids are written here (the engines' own files name the same
 * strings) so a door reads its table without loading the engine, and a reader
 * outside the homes family does not import the engine's ring.
 */
import type { HousingStatusRow } from "./housing-homeless";
import type { CoreAPI, CoreState } from "./types";
import { residentsRuntime } from "./residents-reads";
import type { TownHousingFigures } from "./modules/housing";
import { homeValueToday } from "./housing-price-level";
import { MORTGAGE_PREFIX } from "./housing-mortgages";
import type { HousingStatus } from "./housing-homeless";
import { addDays, makeIsoDate } from "./kernel/dates";
import type { PropertyTaxTerms } from "./housing-property-tax";
import { fieldsOf } from "./module-fields";

const HOUSING_ID = "housing";
const HOMELESS_COUNT_ID = "core2-homeless-count-v1";

const housing = (api: CoreAPI) => api.moduleState(HOUSING_ID);
const kept = (api: CoreAPI, id: string) =>
  (api.state as CoreState).modules.has(id);

/**
 * Whether a household owns or rents its home, from its dwelling record, and
 * for a renter the rent it pays (the dwelling's, else its lease's); undefined
 * with no dwelling.
 */
export function dwellingTenure(
  api: CoreAPI,
  householdId: string,
):
  { tenure: "own" | "rent"; recordId: string; rentMinor?: number } | undefined {
  if (!kept(api, HOUSING_ID)) return undefined;
  const recordId = `dwelling:${householdId}`;
  const row = housing(api).table("dwellings").get(recordId) as
    { tenure?: string; rentMinor?: number } | undefined;
  if (row?.tenure === "own") return { tenure: "own", recordId };
  if (row?.tenure !== "rent") return undefined;
  const rentMinor =
    row.rentMinor ??
    (api.state as CoreState).finance.contracts.get(`lease:${householdId}`)
      ?.amountMinor;
  return { tenure: "rent", recordId, ...(rentMinor ? { rentMinor } : {}) };
}

/** A household's housing-status row (it is housed when there is none), where the housing engine keeps one. */
export function householdStatusRow(
  api: CoreAPI,
  householdId: string,
): HousingStatusRow | undefined {
  if (!kept(api, HOUSING_ID)) return undefined;
  return housing(api).table("statuses").get(householdId) as unknown as
    HousingStatusRow | undefined;
}

/** One household's mortgage as the housing engine keeps it. */
export interface MortgageRow {
  readonly id: string;
  readonly holderId: string;
  readonly householdId: string;
  readonly balanceMinor: number;
  readonly monthsLeft: number;
  readonly foreclosedAt?: string;
}

/** Every mortgage the housing engine keeps, named and counted households alike; none before the engine has opened its table. */
export function allMortgageRows(api: CoreAPI): readonly MortgageRow[] {
  if (!kept(api, HOUSING_ID)) return [];
  return housing(api).table("mortgages").rows() as unknown as MortgageRow[];
}

/** A place's rental stock as the housing engine keeps it (units, and how many of them are vacant). */
export interface HousingStockRow {
  readonly id: string;
  readonly placeId: string;
  readonly rentalUnits: number;
  readonly vacantRental: number;
}

/** One place's housing stock, if the engine keeps it. */
export function housingStockOf(
  api: CoreAPI,
  placeId: string,
): HousingStockRow | undefined {
  if (!kept(api, HOUSING_ID)) return undefined;
  return housing(api).table("stock").get(`stock:${placeId}`) as unknown as
    HousingStockRow | undefined;
}

/** An eviction case with each dated step and the law it followed (the housing engine's case record). */
export interface EvictionCaseRow {
  readonly id: string;
  readonly householdId: string;
  readonly judgmentAt?: string;
  readonly removedAt?: string;
  readonly [field: string]: unknown;
}

/** Every eviction case the housing engine keeps, open and closed. */
export function evictionCases(api: CoreAPI): readonly EvictionCaseRow[] {
  if (!kept(api, HOUSING_ID)) return [];
  return housing(api).table("cases").rows() as unknown as EvictionCaseRow[];
}

/** A household's open eviction case, if its landlord has served one and it is not yet closed. */
export function openEvictionCaseOf(
  api: CoreAPI,
  householdId: string,
): EvictionCaseRow | undefined {
  if (!kept(api, HOUSING_ID)) return undefined;
  return (
    housing(api)
      .table("cases")
      .query("byHousehold", [householdId]) as unknown as EvictionCaseRow[]
  ).find((row) => row.open === true);
}

/** The rent a household owes next, from its open lease: the day, the month's rent, and what is still owed from before. */
export interface RentAhead {
  readonly leaseId: string;
  readonly dueAt: string;
  readonly rentMinor: number;
  /** What earlier due dates left unpaid, asked for again with the next rent, and the day the first of it went unpaid. */
  readonly behind?: { readonly owedMinor: number; readonly since: string };
}

/** The next rent of each open lease a household holds; none for an owner or a household with no home. */
export function rentAheadOf(
  api: CoreAPI,
  householdId: string,
): readonly RentAhead[] {
  const { contracts, obligationsByHousehold } = (api.state as CoreState)
    .finance;
  return [...(obligationsByHousehold.get(householdId) ?? [])]
    .filter((id) => id.startsWith("lease:"))
    .map((id) => contracts.get(id)!)
    .filter((row) => !row.endedAt)
    .map((row) => {
      const next = {
        leaseId: row.id,
        dueAt: row.dueAt,
        rentMinor: row.amountMinor,
      };
      if (row.arrearsMinor <= 0) return next;
      if (!row.firstUnpaidAt)
        throw new Error(
          `Rent is owed on ${row.id} with no day it went unpaid.`,
        );
      return {
        ...next,
        behind: { owedMinor: row.arrearsMinor, since: row.firstUnpaidAt },
      };
    });
}

/** The next dated step of a household's eviction case. */
export interface EvictionStepAhead {
  readonly caseId: string;
  /**
   * `pay-by`: the notice's last day, and paying stops the case; `notice-ends`: its last day where
   * the law gives no right to pay and stay; `hearing`; `move-out`: the day the home is lost;
   * `plan-payment`: an installment of the plan agreed at the hearing.
   */
  readonly step:
    "pay-by" | "notice-ends" | "hearing" | "move-out" | "plan-payment";
  readonly date: string;
  /** The rent still owed, or for a plan the installment due. */
  readonly amountMinor: number;
}

/**
 * What a household's open eviction case does next and when, from the date the housing engine set for
 * it. None with no case, or once the rent is paid before a judgment: the engine closes that case
 * when its day comes, so the day asks nothing.
 */
export function evictionStepAheadOf(
  api: CoreAPI,
  householdId: string,
): EvictionStepAhead | undefined {
  const row = openEvictionCaseOf(api, householdId) as
    | (EvictionCaseRow & {
        readonly leaseId: string;
        readonly stage: string;
        readonly cureBy?: string;
        readonly hearingAt?: string;
        readonly removalAt?: string;
        readonly planInstallmentMinor?: number;
        readonly planPaymentsMade?: number;
        readonly law: { readonly cureAllowed: boolean };
      })
    | undefined;
  if (!row) return undefined;
  const lease = (api.state as CoreState).finance.contracts.get(row.leaseId);
  // The household left this lease another way; the engine closes the case on its next day.
  if (!lease || lease.endedAt) return undefined;
  const owed = lease.arrearsMinor;
  const at = (
    step: EvictionStepAhead["step"],
    date: string | undefined,
    amountMinor = owed,
  ): EvictionStepAhead => {
    if (!date)
      throw new Error(`${row.id} is at ${row.stage} with no date set.`);
    return { caseId: row.id, step, date, amountMinor };
  };
  if (row.stage === "judgment") return at("move-out", row.removalAt);
  if (owed <= 0) return undefined;
  if (row.stage === "notice")
    return at(row.law.cureAllowed ? "pay-by" : "notice-ends", row.cureBy);
  if (row.stage === "filed") return at("hearing", row.hearingAt);
  if (row.stage === "settled")
    return at(
      "plan-payment",
      api
        .moduleCalendar(HOUSING_ID)
        .get(`plan:${row.id}:${Number(row.planPaymentsMade) + 1}`)?.date,
      Math.min(owed, Number(row.planInstallmentMinor)),
    );
  throw new Error(
    `${row.id} is open at a stage with no next day: ${row.stage}.`,
  );
}

/** Every open eviction case on a counted household, oldest notice first. */
export function openCountedEvictionCases(
  api: CoreAPI,
): readonly EvictionCaseRow[] {
  if (!kept(api, HOUSING_ID)) return [];
  return (
    housing(api)
      .table("cases")
      .query("byOpen", [true]) as unknown as EvictionCaseRow[]
  )
    .filter((row) => row.counted === true)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The latest count of people without a home at a place, if the homeless count has counted it. */
export function homelessCountOf(
  api: CoreAPI,
  placeId: string,
): number | undefined {
  if (!kept(api, HOMELESS_COUNT_ID)) return undefined;
  return (
    api.moduleState(HOMELESS_COUNT_ID).table("counts").get(placeId) as
      { homeless: number } | undefined
  )?.homeless;
}

export const DWELLINGS_KEY = "housingDwellings";

/** Each town home's tenure as the opening wrote it (`withHousing`), by household id; empty before it. */
export function openingTenureOf(world: {
  readonly placeMetadata?: Readonly<Record<string, string>>;
}): ReadonlyMap<string, "own" | "rent"> {
  const rows = JSON.parse(world.placeMetadata?.[DWELLINGS_KEY] ?? "[]") as [
    string,
    string,
  ][];
  const tenure = new Map<string, "own" | "rent">();
  for (const [id, kind] of rows)
    if (kind === "own" || kind === "rent") tenure.set(id, kind);
  return tenure;
}

export const HOUSING_MODULE_ID = "housing";

export const core = (api: CoreAPI) => api.state as CoreState;

/** A counted household's record in the groups' store, by household id (never built as a person record). */
export function countedHousehold(c: CoreState, householdId: string) {
  const store = residentsRuntime(c)?.store;
  const at = store?.householdOf.get(householdId);
  const h = at === undefined ? undefined : store!.households[at];
  return h && !h.gone ? h : undefined;
}

export const median = (values: number[]) => {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)]! : 0;
};

/**
 * Each requested place's rents (a renting household's lease while it runs,
 * else the rent on its dwelling) and the renting households they stand for:
 * a counted household counts as many as its weight says.
 */
export function collectRents(
  api: CoreAPI,
  places: ReadonlyMap<string, { rents: number[]; renters: number }>,
): void {
  const c = core(api),
    residents = residentsRuntime(c);
  for (const row of housing(api).table("dwellings").rows() as unknown as {
    householdId: string;
    tenure: string;
    rentMinor?: number;
  }[]) {
    if (row.tenure !== "rent") continue;
    const at =
      c.households.get(row.householdId)?.placeId ??
      countedHousehold(c, row.householdId)?.placeId;
    const place = at === undefined ? undefined : places.get(at);
    if (!place) continue;
    const lease = c.finance.contracts.get(`lease:${row.householdId}`);
    place.rents.push(
      lease && !lease.endedAt ? lease.amountMinor : (row.rentMinor ?? 0),
    );
    const counted = residents?.store.householdOf.get(row.householdId);
    place.renters +=
      counted === undefined
        ? 1
        : residents!.store.weightOf(residents!.store.households[counted]!);
  }
}

/** Read the requested places together without rescanning every dwelling for each place. */
export function townFiguresByPlace(
  api: CoreAPI,
  placeIds: ReadonlySet<string>,
): Map<string, TownHousingFigures> {
  const grouped = new Map(
    [...placeIds].map((id) => [
      id,
      {
        values: [] as number[],
        rents: [] as number[],
        // The renting households these rents stand for: a counted household
        // counts as many as its weight says.
        renters: 0,
      },
    ]),
  );
  if (!grouped.size) return new Map();
  const homes = ownedHomes(
    api,
    placeIds.size === 1 ? placeIds.values().next().value : undefined,
  );
  for (const row of homes)
    grouped.get(row.placeId)?.values.push(row.valueMinor);
  collectRents(api, grouped);
  const pay = townPayByPlace(api, placeIds);
  return new Map(
    [...grouped].map(([id, row]) => [
      id,
      {
        homeValueMinor: median(row.values),
        rentMinor: median(row.rents),
        monthlyPayMinor: pay.get(id) ?? 0,
        renters: row.renters,
      },
    ]),
  );
}

/** Each place's median monthly pay at the jobs its firms hold. */
export function townPayByPlace(
  api: CoreAPI,
  placeIds: ReadonlySet<string>,
): Map<string, number> {
  const c = core(api);
  const pay = new Map<string, number[]>([...placeIds].map((id) => [id, []]));
  const days = api.parameter("jobsDaysPerYear"),
    months = api.parameter("macroMonthsPerYear");
  for (const job of c.jobs.values()) {
    if (job.endsAt !== undefined) continue;
    const at = c.organizations.get(job.organizationId)?.placeId;
    if (at !== undefined)
      pay.get(at)?.push((job.wageDailyMinor * days) / months);
  }
  return new Map([...pay].map(([id, rows]) => [id, median(rows)]));
}

/**
 * How many homes in a place are owned: its owner households' dwellings, a
 * counted household counting as many as its weight says (as `collectRents`).
 */
export function ownedHomeCount(api: CoreAPI, placeId: string): number {
  const c = api.state as CoreState;
  if (!c.modules.has(HOUSING_MODULE_ID)) return 0;
  const residents = residentsRuntime(c);
  let n = 0;
  for (const row of housing(api).table("dwellings").rows() as unknown as {
    householdId: string;
    tenure: string;
  }[]) {
    if (row.tenure !== "own") continue;
    const at =
      c.households.get(row.householdId)?.placeId ??
      countedHousehold(c, row.householdId)?.placeId;
    if (at !== placeId) continue;
    const counted = residents?.store.householdOf.get(row.householdId);
    n +=
      counted === undefined
        ? 1
        : residents!.store.weightOf(residents!.store.households[counted]!);
  }
  return n;
}

/** Owned homes for property tax (OPUS-GOV): each owner household's place and the home's value today. */
export function ownedHomes(
  api: CoreAPI,
  atPlaceId?: string,
): { householdId: string; placeId: string; valueMinor: number }[] {
  const c = api.state as CoreState;
  if (!c.modules.has(HOUSING_MODULE_ID)) return [];
  const out: { householdId: string; placeId: string; valueMinor: number }[] =
    [];
  for (const row of housing(api).table("dwellings").rows() as unknown as {
    householdId: string;
    tenure: string;
    valueMinor?: number;
    priceLevel?: number;
  }[]) {
    if (row.tenure !== "own" || !row.valueMinor) continue;
    const placeId =
      c.households.get(row.householdId)?.placeId ??
      countedHousehold(c, row.householdId)?.placeId;
    if (!placeId || (atPlaceId !== undefined && placeId !== atPlaceId))
      continue;
    // The one value rule: the value when valued times the place's level now
    // over its level then (an opening home, the opening's level).
    out.push({
      householdId: row.householdId,
      placeId,
      valueMinor: homeValueToday(api, placeId, row.valueMinor, row.priceLevel),
    });
  }
  return out;
}

/**
 * The day a household began living in its present home, where it changed
 * homes in play (rented again after an eviction, bought a house): the
 * record's own date. Undefined for the home it opened in, whose date the
 * past moves hold, so a reader (voter registration) takes the address as
 * changed only by a move on record.
 */
export function dwellingMovedIn(
  api: CoreAPI,
  householdId: string,
): string | undefined {
  if (!(api.state as CoreState).modules.has(HOUSING_MODULE_ID))
    return undefined;
  const row = housing(api).table("dwellings").get(`dwelling:${householdId}`) as
    { since?: string; basis?: string } | undefined;
  return row?.basis && row.basis !== "opening" ? row.since : undefined;
}

/** The kind of home a household lives in (house, rowhouse, apartment, mobile-home, farmhouse), for the home picture. */
export function dwellingKind(
  api: CoreAPI,
  householdId: string,
): string | undefined {
  if (!(api.state as CoreState).modules.has(HOUSING_MODULE_ID))
    return undefined;
  return (
    housing(api).table("dwellings").get(`dwelling:${householdId}`) as
      { kind?: string } | undefined
  )?.kind;
}

/**
 * What a household pays a day for its home through the housing engine (its
 * lease or its mortgage), each living member's share; zero for a household
 * the housing engine does not charge.
 */
export function homePaidDailyMinor(api: CoreAPI, householdId: string): number {
  const state = api.state as CoreState;
  const members =
    state.households
      .get(householdId)
      ?.memberIds.filter((id) => state.people.get(id)?.alive).length ?? 0;
  if (!members) return 0;
  for (const id of [
    `lease:${householdId}`,
    `${MORTGAGE_PREFIX}${householdId}`,
  ]) {
    const home = state.finance.contracts.get(id);
    if (!home || home.endedAt || home.amountMinor <= 0) continue;
    return (
      (home.amountMinor / Math.max(home.periodMonths, 1)) *
      (api.parameter("monthsPerYear") / api.parameter("daysPerMeanYear")) *
      (1 / members)
    );
  }
  return 0;
}

/**
 * What housing weighs on a household's health today, for the engines that
 * set the chance of a serious illness (health.ts for full people,
 * births-counted.ts for counted ones): the hazard factor of its housing
 * status, times the eviction factor for the days after its last removal
 * (Collinson et al. 2024), with the status and eviction day it read.
 */
export function housingHealthFactor(
  api: CoreAPI,
  householdId: string,
): { factor: number; status: HousingStatus; evictedOn?: string } {
  const one = api.parameter("one");
  if (!core(api).modules.has(HOUSING_ID))
    return { factor: one, status: "housed" };
  const row = housing(api).table("statuses").get(householdId) as
    HousingStatusRow | undefined;
  const status: HousingStatus = row?.status ?? "housed";
  let evictedOn: string | undefined;
  for (const found of housing(api)
    .table("cases")
    .query("byHousehold", [householdId]) as unknown as { removedAt?: string }[])
    if (found.removedAt && (!evictedOn || found.removedAt > evictedOn))
      evictedOn = found.removedAt;
  const date = core(api).date;
  const evicted =
    evictedOn !== undefined &&
    evictedOn <= date &&
    date <
      addDays(
        makeIsoDate(evictedOn),
        api.parameter("healthEvictionEffectDays"),
      );
  return {
    factor:
      api.parameter(HEALTH_STATUS_FACTORS[status]) *
      (evicted ? api.parameter("healthEvictionHazardFactor") : one),
    status,
    ...(evicted ? { evictedOn } : {}),
  };
}

/** The health engine's hazard factor for each housing status (homelessness item 5). */
export const HEALTH_STATUS_FACTORS: Readonly<Record<HousingStatus, string>> = {
  housed: "one",
  "doubled-up": "healthDoubledUpHazardFactor",
  sheltered: "healthShelteredHazardFactor",
  unsheltered: "healthUnshelteredHazardFactor",
};

/** The first of next month, when a household that rents again pays. */
export function nextDue(date: string): string {
  return (
    addDays(makeIsoDate(`${date.slice(0, "YYYY-MM".length)}-01`), 32).slice(
      0,
      "YYYY-MM".length,
    ) + "-01"
  );
}

/**
 * The property tax rate in force where owners are billed, as a share of home
 * value, and the law row it stands on; none until a government's rate is
 * registered.
 */
export function propertyTaxRateInForce(
  api: CoreAPI,
  placeId: string,
): { share: number; recordId: string | null } | null {
  // The rate in force is the town's law; other places are not billed by it.
  if (api.state.placeMetadata?.housingTown !== placeId) return null;
  const registered = terms(api, placeId);
  return registered
    ? { share: registered.rate, recordId: registered.lawRowId ?? null }
    : null;
}

/** The rate, cap and payee in force; none where no law is registered (the budgets engine registers it from the law in force). */
export function terms(
  api: CoreAPI,
  placeId: string,
): PropertyTaxTerms | undefined {
  for (const source of fieldsOf(api.state, "propertyTax")) {
    const found = source(api, placeId);
    if (found) return found;
  }
  return undefined;
}
