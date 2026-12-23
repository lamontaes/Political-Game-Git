/**
 * Housing, first cut: every household owns or rents its home, owners by the
 * town's own households' ages and pay; renters pay rent to a landlord through a monthly bill
 * that records arrears. An eviction starts only from rent owed past the
 * grace period and follows the place's own steps: notice, cure, filing,
 * hearing, judgment and removal, each a dated step on the module calendar.
 */
import { putOutputNumber } from "../output-numbers";
import { housingPast, housingPastLater } from "../housing-past";
/** Day one's rentals and the leases they came from, read through this entry (the dev view). */
export { openingRentals } from "../housing-past";
import type { PreStartModule } from "../past-module";
import { townOutsideOf } from "../opening-outside-market";
import { lawApplied } from "../law-reach/applied";
import { payRentAssistance } from "../housing-assistance";
import { governmentUnitsForState } from "../reference/government-units";
import { placeCounty, placeStateKey } from "../place-map";
import { householdDailyCostMinor } from "../household-cost";
import { hudRentRowFor } from "../hud-rents";
import { fullRelativesOf } from "../residents-reads";
import {
  corePlaceByKey,
  corePlaceByJurisdictionId,
  coreStateName,
} from "../place-lookup";
import {
  addDays,
  ageOnDate,
  daysBetweenText,
  makeIsoDate,
} from "../kernel/dates";
import { stableHash } from "../kernel/ids";
import { decisionLean } from "../trait-decisions";
import evictionSteps from "../../../data/research/housing/eviction-steps-2026.json" with { type: "json" };
import housingData from "../data/housing/housing.json" with { type: "json" };
import housingParameters from "../data/housing/parameters.json" with { type: "json" };
import type { Parameter } from "../parameters";
import { stopgap } from "../stopgaps";
import { bookkeeping } from "../bookkeeping";
import { depositsHeld, withdrawSavings } from "./budgets";
import { transferCash } from "../budgets-treasury";
import {
  isPlayerHomeBill,
  playerHomeCovers,
  playerHomeId,
} from "../player-home";
import { countedHousingInArrears, countedPayment } from "../counted-money";
import { realPlaceOf, type CountedHousehold } from "../counted-groups";
import type { FinanceContractInput } from "../finance-types";
import { awardYearMinor, DAYS_PER_YEAR } from "../household-income";
import { unplacedPoolOf, type ResidentFlowInput } from "../residents";
import { MACRO_PARAMETERS } from "../macro-reads";
import { latestMacroMonth, macroMonthAt } from "../macro-reads";
import { formerHome } from "../housing-former-home";
import type { ModuleRow } from "../module-data";
import type { EntityId } from "../kernel/brands";
import { bankYes, lendMortgage, monthlyIncome, mortgageRoom } from "./business";
import { BUY_PULL, buyMarket, weighHome } from "../housing-buy";
import {
  buyCountedHomes,
  type CountedBuyWorld,
  settleCountedNewcomers,
} from "../housing-counted-buy";
import { CREDIT_PARAMETERS } from "./business";
import { DEFAULT_DATA } from "../data";
import {
  downPaymentSavedPerYear,
  MORTGAGE_PREFIX,
  MORTGAGE_TERMS_KEY,
  openingMortgages,
  type MortgageTerms,
} from "../housing-mortgages";
import { endFlowPart } from "../resident-flows";
import { withoutOutsideShelter } from "../housing-shelter";
import { billPropertyTax, stateEffectiveRate } from "../housing-property-tax";
import {
  buildMonth,
  openStock,
  setZoning,
  type ProjectRow,
  type Zoning,
} from "../housing-construction";
import { countUnmetBuyer, takeHomes } from "../housing-listings";
import { type PriceLevel } from "../housing-prices";
import { economyMonthBefore } from "../housing-price-path";
import {
  countBuyer,
  homeValueToday,
  openPriceLevel,
  placePriceLevel,
  stepPriceLevel,
} from "../housing-price-level";
import { closeSales, HOME_VALUE_MEASURE } from "../housing-sale";
import {
  occupyCompletedRentals,
  houseUnassignedHouseholds,
  releaseVacatedRentals,
  completedRentalOffer,
  occupyRehousedRental,
  openCountedRent,
  type CompletedRentalOffer,
  renewRentalLeases,
} from "../housing-occupancy";
import { openingUnplaced, regroupHousehold } from "../resident-households";
import { residentCounts, residentsRuntime } from "../residents-reads";
import { LAWS_MODULE_ID, lawChain, lawInForce, webReach } from "./laws";
import { BUDGETS_MODULE_ID, governments } from "./budgets";
import lawParameters from "../data/laws/reach-group-a-parameters.json" with { type: "json" };
import { DEFAULT_HEALTH_DATA, severityImpulse } from "./health";
import {
  countedOwnersBehind,
  foreclosureRemoval,
  foreclosureSale,
  startForeclosures,
} from "../housing-foreclosure";
import {
  countedFacts,
  countedLate,
  countedOwed,
  nextDue,
  placeRemovedHousehold,
  removeCountedHousehold,
  reviewHomeless,
  reviewShelterBeds,
} from "../housing-homeless";
import type {
  CoreAPI,
  CoreInput,
  CoreState,
  GroupQuartersType,
  PersonState,
  JobInput,
  Source,
} from "../types";
import { DWELLINGS_KEY } from "../housing-reads";
import {
  HOUSING_MODULE_ID,
  collectRents,
  core,
  countedHousehold,
  median,
  ownedHomes,
  townFiguresByPlace,
  townPayByPlace,
} from "../housing-reads";
export {
  HOUSING_MODULE_ID,
  dwellingKind,
  dwellingMovedIn,
  homePaidDailyMinor,
  ownedHomes,
  townFiguresByPlace,
} from "../housing-reads";
export { openingTenureOf } from "../housing-reads";

function store(api: CoreAPI) {
  return api.moduleState(HOUSING_MODULE_ID);
}

/** The record a household is served notice by: pay what is owed or leave. */
export const NOTICE_SERVED_EVENT = "housing.notice-served";
export const HOUSING_PARAMETERS = housingParameters as unknown as Readonly<
  Record<string, Parameter>
>;
/** A place's eviction steps, as the engine reads them. */
export interface Steps {
  readonly noticeDays: number;
  readonly cureAllowed: boolean;
  readonly gracePeriodDays: number;
  readonly hearingDays: number;
  readonly stayDays: number;
  readonly statute: string;
  readonly confidence: string;
  readonly estimatedFields: readonly string[];
}
/**
 * Each place's eviction steps by its two-letter code, from the one research
 * record of them (data/research/housing/eviction-steps-2026.json, reconciled
 * with the statute reads; CTO, Nov 26, 9:14 p.m.: one source, no hand copy).
 */
export const EVICTION_STEPS: Readonly<Record<string, Steps>> =
  Object.fromEntries(
    Object.entries(
      evictionSteps.places as unknown as Record<string, Steps>,
    ).map(([key, place]) => [
      key.replace(/^US-/, ""),
      {
        noticeDays: place.noticeDays,
        cureAllowed: place.cureAllowed,
        gracePeriodDays: place.gracePeriodDays,
        hearingDays: place.hearingDays,
        stayDays: place.stayDays,
        statute: place.statute,
        confidence: place.confidence,
        estimatedFields: place.estimatedFields,
      },
    ]),
  );
const LEASE_KIND = "household-purchase";
const NATION = "nation";

/** The year each owner bought its home (from its own pay, housing-mortgages.ts), read by the housing history. */
const HOME_BOUGHT_KEY = "housingHomeBought";
/** Housing's numbers with the economy's and credit's beside them (the price path and the mortgages read both). */
export const housingMacroParameter = (key: string): number => {
  const row =
    HOUSING_PARAMETERS[key] ??
    MACRO_PARAMETERS[key] ??
    CREDIT_PARAMETERS[key] ??
    DEFAULT_DATA.parameters[key];
  if (!row) throw new Error(`Untagged numeric parameter: ${key}`);
  return row.value;
};

function pv(key: string) {
  return HOUSING_PARAMETERS[key]!.value;
}

interface Town {
  geoid: string;
  county: string;
  usps: string;
  placeId: string;
}

/** The five-digit county area of a place, from the one place map. */
function mapCountyGeoid(placeKey: string): string | undefined {
  return placeCounty(placeKey)?.id.slice("county:".length);
}

function housingTownOf(input: CoreInput): Town | undefined {
  const place = input.placeMetadata?.placeKey
    ? corePlaceByKey(input.placeMetadata.placeKey)
    : null;
  const geoid = place?.sourceGeoid ?? "";
  // The one place map says which county area the place sits in.
  const county = place ? mapCountyGeoid(place.key) : undefined;
  const counts = new Map<string, number>();
  for (const row of input.households)
    counts.set(row.placeId, (counts.get(row.placeId) ?? 0) + 1);
  // The played town itself; a county the opening also generates can hold more households.
  const own = place?.context.jurisdiction.id;
  const placeId =
    own && counts.has(own)
      ? own
      : [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const usps = placeStateKey(place?.key)?.slice("US-".length);
  if (!placeId || !usps) return undefined;
  // A place the map gives no county reads its state's counties as a whole
  // (the state's FIPS code with county 000: no county has that code); a
  // place in a state whose government units list no counties is read by its
  // own code under the nation.
  const state = geoid.slice(0, 2);
  const wholeState =
    geoid.length >= 2 &&
    governmentUnitsForState(usps).some((row) => row.countyGeoid)
      ? `${state}000`
      : undefined;
  return {
    geoid,
    county: county || wholeState || `${NATION}:${usps}`,
    usps,
    placeId,
  };
}

/** The parameters that set how a town's size moves each kind against a house, by tenure: a base and a pull per log step of its household count. */
const KIND_SIZE_COEFFICIENTS = {
  own: [
    ["housingKindOwnRowhouseBase", "housingKindOwnRowhousePerLogHouseholds"],
    ["housingKindOwnApartmentBase", "housingKindOwnApartmentPerLogHouseholds"],
    [
      "housingKindOwnMobileHomeBase",
      "housingKindOwnMobileHomePerLogHouseholds",
    ],
  ],
  rent: [
    ["housingKindRentRowhouseBase", "housingKindRentRowhousePerLogHouseholds"],
    [
      "housingKindRentApartmentBase",
      "housingKindRentApartmentPerLogHouseholds",
    ],
    [
      "housingKindRentMobileHomeBase",
      "housingKindRentMobileHomePerLogHouseholds",
    ],
  ],
} as const;

/**
 * The shares of houses, rowhouses, apartments and mobile homes among a
 * town's owners or renters, from the town's own household count: each kind's
 * odds against a house rise or fall with the log of the town's size, so a
 * small town is mostly houses and mobile homes and a big one mostly
 * apartments and rowhouses.
 */
export function homeKindShares(
  townHouseholds: number,
  tenure: "own" | "rent",
): [house: number, rowhouse: number, apartment: number, mobile: number] {
  stopgap("SG-WORLD-housing-kinds-by-size");
  const size = Math.log(Math.max(townHouseholds, 1));
  const [row, apartment, mobile] = KIND_SIZE_COEFFICIENTS[tenure].map(
    ([base, perLog]) => Math.exp(pv(base) + pv(perLog) * size),
  ) as [number, number, number];
  const total = 1 + row + apartment + mobile;
  return [1 / total, row / total, apartment / total, mobile / total];
}

/**
 * What kind of home each household lives in: the town's mix of houses,
 * rowhouses, apartments and mobile homes for owners and for renters, from its
 * own size (`homeKindShares`). Within each, the lowest incomes live in mobile
 * homes, then apartments, then rowhouses, the rest in houses; an owned house
 * where someone works on a farm is a farmhouse.
 */
function withKinds(
  input: CoreInput,
  townHouseholds: number,
  households: readonly {
    id: string;
    income: number;
    memberIds: readonly string[];
  }[],
  dwellings: readonly [string, "own" | "rent", number][],
): [string, "own" | "rent", number, string][] {
  const income = new Map(households.map((row) => [row.id, row.income]));
  const farms = new Set(
    (input.finance?.businesses ?? [])
      .filter((row) => row.kindId === "farm")
      .map((row) => row.organizationId),
  );
  const farmers = new Set(
    [
      ...input.jobs,
      ...(input.residents?.households ?? []).flatMap((row) => row.jobs),
    ]
      .filter((job) => farms.has(job.organizationId))
      .map((job) => job.personId),
  );
  const farmHomes = new Set(
    households
      .filter((row) => row.memberIds.some((id) => farmers.has(id)))
      .map((row) => row.id),
  );
  const out: [string, "own" | "rent", number, string][] = [];
  for (const tenure of ["own", "rent"] as const) {
    const rows = dwellings
      .filter((row) => row[1] === tenure)
      .sort(
        (a, b) =>
          (income.get(a[0]) ?? 0) - (income.get(b[0]) ?? 0) ||
          a[0].localeCompare(b[0]),
      );
    const [house, row, apartment, mobile] = homeKindShares(
      townHouseholds,
      tenure,
    );
    const total = house! + row! + apartment! + mobile! || 1;
    // Lowest incomes first: mobile homes, apartments, rowhouses, then houses.
    const bounds = [
      mobile!,
      mobile! + apartment!,
      mobile! + apartment! + row!,
    ].map((n) => (n / total) * rows.length);
    rows.forEach((dwelling, i) => {
      const kind =
        i < bounds[0]!
          ? "mobile-home"
          : i < bounds[1]!
            ? "apartment"
            : i < bounds[2]!
              ? "rowhouse"
              : tenure === "own" && farmHomes.has(dwelling[0])
                ? "farmhouse"
                : "house";
      out.push([...dwelling, kind]);
    });
  }
  return out;
}

/**
 * Each group-quarters room's home, full or counted: tenure `group`, its type
 * as the kind, no rent or value, and the institution that houses it where
 * the town records one (its college's directory record, its nursing home).
 * The one row keeps the room out of re-renting after a fill-in.
 */
function groupDwellings(
  input: CoreInput,
  placeId: string,
): [string, "group", number, string, string?][] {
  const rooms = [
    ...input.households,
    ...(input.residents?.households ?? []).map((row) => row.household),
  ].filter(
    (row) => row.placeId === placeId && row.memberIds.length && row.quarters,
  );
  if (!rooms.length) return [];
  const first = (ids: string[]) => ids.sort()[0];
  const institution: Partial<Record<GroupQuartersType, string>> = {
    college: first(
      (input.publicOrganizations ?? [])
        .filter(
          (row) =>
            row.placeId === placeId && row.facts?.sourceKind === "college",
        )
        .map((row) => row.id),
    ),
    nursing: first(
      input.organizations
        .filter(
          (row) =>
            row.placeId === placeId &&
            row.classification === "service:nursing-home",
        )
        .map((row) => row.id),
    ),
  };
  return rooms.map((row): [string, "group", number, string, string?] => {
    const owner = institution[row.quarters!];
    // Prisons, bases and other institutions have no record in town yet.
    if (!owner) stopgap("SG-GQ-institution-owner");
    return owner
      ? [row.id, "group", 0, row.quarters!, owner]
      : [row.id, "group", 0, row.quarters!];
  });
}

/**
 * What a household has coming in a day on the opening's records: its members'
 * recorded current jobs plus the income awards paid to it (retirement,
 * survivors; `household-income.ts`). The award is the part a household living
 * on retirement has, so it is ranked and priced by what it is paid and not as
 * one that earns nothing.
 */
function householdIncome(
  jobs: readonly JobInput[],
  memberIds: readonly string[],
  awardsDaily: number,
): number {
  const members = new Set(memberIds);
  return (
    jobs
      .filter((job) => members.has(job.personId) && job.endsAt === undefined)
      .reduce((sum, job) => sum + job.wageDailyMinor, 0) + awardsDaily
  );
}

/** The daily pay of the income awards among `contracts`, by the household each is paid to. */
function awardsDailyByHousehold(
  contracts: readonly FinanceContractInput[],
): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  for (const row of contracts) {
    const home = row.recipientIncome?.householdId;
    if (home)
      out.set(home, (out.get(home) ?? 0) + awardYearMinor(row) / DAYS_PER_YEAR);
  }
  return out;
}

/**
 * Whether a household owns on day one, from its own money: what its own pay
 * set aside over its years as an adult covers the down payment a first-time
 * buyer puts on the home its income stands for (the town's typical home,
 * scaled by the household's income as every opening home is). The pace of
 * setting aside is the buying engine's own relationship: a household on the
 * town's median pay covers the down payment at the first-time buyer's median
 * age. What it saved bought its home in the past; the cash it holds today is
 * what it has now, so a renter holding enough to buy weighs buying like any
 * other (housing-buy.ts) rather than owning from day one. The home's price
 * and the pay are the world's own, so no published homeownership rate sets
 * how many own (owner, Dec 7, 2026: "No real figures in my game").
 */
function ownsAtOpening(
  valueMinor: number,
  household: { income: number; adultYears: number },
): boolean {
  const setAside =
    downPaymentSavedPerYear(household.income, housingMacroParameter) *
    Math.max(0, household.adultYears);
  return (
    valueMinor > 0 &&
    setAside >= valueMinor * housingData.mortgage.downPayment.firstTime
  );
}

/**
 * Day one's typical rent, in cents a month: the town's own renters' median
 * pay (cents a day) times the share of income the nation's renters spend on
 * rent, a relationship, never a published rent (owner, Dec 7, 2026: "No real
 * figures in my game").
 */
export function typicalRentMinor(renterMedianDailyMinor: number): number {
  return Math.round(
    (renterMedianDailyMinor *
      DAYS_PER_YEAR *
      pv("housingRenterRentShareOfIncome")) /
      housingMacroParameter("macroMonthsPerYear"),
  );
}

/**
 * The daily pay (cents) whose renter burden share is `rentMinor` a month: the
 * inverse of `typicalRentMinor`, for a town with no recorded income yet.
 */
function impliedDailyPay(rentMinor: number): number {
  return (
    (rentMinor * housingMacroParameter("macroMonthsPerYear")) /
    (DAYS_PER_YEAR * pv("housingRenterRentShareOfIncome"))
  );
}

/**
 * Day one's typical home, in cents: the town's own households' median pay
 * (cents a day) times what the nation's typical home costs in years of a
 * typical household's income, a relationship, never a published value.
 */
export function typicalHomeValueMinor(medianDailyMinor: number): number {
  return Math.round(
    medianDailyMinor * DAYS_PER_YEAR * pv("housingHomeValuePerIncome"),
  );
}

/**
 * The renter households the place's housing records opened among `homes`
 * (household ids of the town's dwellings): those the opening housed as
 * renters, as `withHousing` seeds them. A group-quarters room is neither
 * owned nor rented.
 */
export function expectedRenterHouseholds(
  c: CoreState,
  homes: readonly string[],
): number {
  const opened = new Map(
    (
      JSON.parse(c.placeMetadata?.[DWELLINGS_KEY] ?? "[]") as [string, string][]
    ).map(([id, tenure]) => [id, tenure]),
  );
  return homes.filter((id) => opened.get(id) === "rent").length;
}

export function withHousing(input: CoreInput): CoreInput {
  const town = housingTownOf(input);
  if (!town) return input;
  return withHousingAt(input, town);
}

function withHousingAt(input: CoreInput, town: Town): CoreInput {
  const people = new Map(input.people.map((row) => [row.id, row]));
  const fullAwards = awardsDailyByHousehold(input.finance?.contracts ?? []);
  const oldestOf = (births: readonly string[]) =>
    Math.min(...births.map((date) => Number(date.slice(0, 4))));
  const unplaced = input.residents
    ? openingUnplaced(input.residents, input.startedAt)
    : undefined;
  // Full households and the wider population's, ranked together for owning.
  // Group-quarters rooms are outside the housing market: the institution
  // houses them, so they never own, rent or borrow (CTO, Nov 1).
  const households = [
    ...input.households
      .filter(
        (row) =>
          row.placeId === town.placeId && row.memberIds.length && !row.quarters,
      )
      .map((row) => ({
        id: row.id,
        counted: false,
        weight: 1,
        memberIds: row.memberIds,
        income: householdIncome(
          input.jobs,
          row.memberIds,
          fullAwards.get(row.id) ?? 0,
        ),
        oldest: oldestOf(
          row.memberIds.map((id) => people.get(id)?.birthDate ?? "9999"),
        ),
        liquidMinor: row.memberIds.reduce(
          (n, id) => n + (people.get(id)?.liquidMinor ?? 0),
          0,
        ),
      })),
    ...(input.residents?.households ?? [])
      .filter(
        (row) =>
          row.household.placeId === town.placeId &&
          row.people.length &&
          !row.household.quarters,
      )
      .map((row) => ({
        id: row.household.id,
        counted: true,
        // The homes the record stands for (`ResidentsInput.weights`).
        weight:
          row.household.weight ??
          input.residents?.weights?.[row.household.placeId] ??
          1,
        memberIds: row.household.memberIds,
        // What the household will be paid, as the residents' opening counts it:
        // its recorded jobs and its share of the place's unplaced workers.
        income:
          householdIncome(
            row.jobs,
            row.household.memberIds,
            awardsDailyByHousehold(row.contracts).get(row.household.id) ?? 0,
          ) +
          ((unplaced?.workers.get(row.household.id) ?? 0) *
            (unplaced?.payByPool.get(
              unplacedPoolOf(row.household.placeId, false),
            ) ?? 0)) /
            DAYS_PER_YEAR,
        oldest: oldestOf(row.people.map((person) => person.birthDate)),
        liquidMinor: row.people.reduce(
          (n, person) => n + person.liquidMinor,
          0,
        ),
      })),
  ];
  // The median among households with recorded income; the others pay no modeled rent.
  const medianOf = (rows: readonly { income: number }[]) => {
    const incomes = rows
      .map((row) => row.income)
      .filter((income) => income > 0)
      .sort((a, b) => a - b);
    return incomes[Math.floor(incomes.length / 2)] ?? 0;
  };
  // With no recorded income in town, the pay that the world's own fair rent
  // for a two-bedroom home stands for (`impliedDailyPay`).
  const medianIncome =
    medianOf(households) ||
    impliedDailyPay(
      hudRentRowFor(town.placeId as EntityId, input.seed, input.startedAt)
        .rents[2]! * 100,
    );
  const medianValueMinor = typicalHomeValueMinor(medianIncome);
  const offset = medianIncome * pv("housingIncomeOffsetShare");
  // A home's value and rent scale with its household's income; with no recorded income in town, the median.
  const incomeScale = (income: number) =>
    medianIncome > 0
      ? ((income + offset) / (medianIncome + offset)) **
        pv("housingRentIncomeElasticity")
      : 1;
  // Who owns: each household whose own saving bought the home its pay stands for. They
  // rank first, so the first `owners` in the rank are exactly those households.
  const holds = new Set(
    households
      .filter((row) =>
        ownsAtOpening(Math.round(medianValueMinor * incomeScale(row.income)), {
          income: row.income,
          adultYears:
            Number(input.startedAt.slice(0, 4)) -
            row.oldest -
            pv("housingOwnerMinimumAge"),
        }),
      )
      .map((row) => row.id),
  );
  const owners = holds.size;
  const rank = new Map(
    [...households]
      .sort(
        (a, b) =>
          Number(holds.has(b.id)) - Number(holds.has(a.id)) ||
          a.oldest - b.oldest ||
          b.income - a.income ||
          a.id.localeCompare(b.id),
      )
      .map((row, i) => [row.id, i]),
  );
  const medianRentMinor = typicalRentMinor(
    medianOf(households.filter((row) => rank.get(row.id)! >= owners)) ||
      medianIncome,
  );
  // A landlord until businesses growing (M1-08) gives rentals real owners.
  stopgap("SG-WORLD-housing-landlord");
  const landlordId = `organization:landlord:${town.placeId}`;
  const source: Source = {
    tag: "ESTIMATED",
    asOf: input.startedAt,
    citation: housingData.source.citation,
    estimatedFrom: `The town's own households: ${owners} of ${households.length} saved the down payment on their own home over their years as adults and own it, renters' median rent ${medianRentMinor} cents a month and the typical home ${medianValueMinor} cents from the town's median pay, each scaled by the household's income.`,
  };
  const dueAt =
    addDays(
      makeIsoDate(`${input.startedAt.slice(0, "YYYY-MM".length)}-01`),
      32,
    ).slice(0, "YYYY-MM".length) + "-01";
  const account = input.residents?.accounts.find(
    (row) => row.placeId === town.placeId,
  );
  const leases: FinanceContractInput[] = [];
  const flows: ResidentFlowInput[] = [];
  // Owners who still owe pay the town bank monthly.
  const bank = input.organizations.find(
    (row) => row.kind === "bank" && row.placeId === town.placeId,
  );
  const outside = townOutsideOf(input.organizations, town.placeId);
  // Each household's home: owners with today's value, renters with their rent.
  const dwellings: [string, "own" | "rent", number][] = [];
  const owning = households.filter((row) => rank.get(row.id)! < owners);
  // The typical home is the owners' median, so each home scales by its
  // household's income relative to the owners' own median scale.
  const ownerScales = owning
    .map((row) => incomeScale(row.income))
    .sort((a, b) => a - b);
  const ownerMedianScale = ownerScales[Math.floor(ownerScales.length / 2)] || 1;
  const ownerRows = owning.map((row) => ({
    id: row.id,
    counted: row.counted,
    memberIds: row.memberIds,
    payerIds: row.memberIds.filter((id) => people.has(id)),
    oldest: row.oldest,
    liquidMinor: row.liquidMinor,
    incomeMinor: row.income,
    valueMinor: Math.round(
      // The town's typical home on day one; this world's price level walks
      // the past back from it.
      medianValueMinor * (incomeScale(row.income) / ownerMedianScale),
    ),
  }));
  for (const row of ownerRows) dwellings.push([row.id, "own", row.valueMinor]);
  const mortgages =
    bank && medianValueMinor > 0
      ? openingMortgages({
          owners: ownerRows,
          startedAt: makeIsoDate(input.startedAt),
          dueAt: makeIsoDate(dueAt),
          bankId: bank.id,
          usps: town.usps,
          seed: input.seed,
          // Loans the bank's capital carries, of the residential-mortgage share of community bank loans.
          bankRoomMinor:
            bank.liquidMinor *
            housingMacroParameter("creditMaxLimitsPerEquity") *
            pv("housingBankMortgageShareOfLoans"),
          ...(outside ? { outsideId: outside.id } : {}),
          ...(account ? { account } : {}),
          placeId: town.placeId,
          p: housingMacroParameter,
          source,
        })
      : { contracts: [], flows: [], terms: [], boughtYears: {} };
  leases.push(...mortgages.contracts);
  flows.push(...mortgages.flows);
  // The typical rent is the renters' median, so each rent scales by its
  // household's income relative to the renters' own median scale, as each
  // home's value does for owners above.
  const renterScales = households
    .filter((row) => rank.get(row.id)! >= owners)
    .map((row) => incomeScale(row.income))
    .sort((a, b) => a - b);
  const renterMedianScale =
    renterScales[Math.floor(renterScales.length / 2)] || 1;
  const latestDueDay = housingMacroParameter("kinBirthdayLatestDayOfMonth");
  const leaseDueDay = (householdId: string): number =>
    (parseInt(
      stableHash(`${input.seed}:lease-due:${householdId}`).slice(0, 8),
      16,
    ) %
      latestDueDay) +
    1;
  const dueMonth = dueAt.slice(0, "YYYY-MM".length);
  for (const row of households) {
    if (rank.get(row.id)! < owners) continue;
    // Every renter owes rent, with or without income of its own (owner, Oct 14): a household its group's money or its own cash can't carry falls behind like any other.
    const scale = incomeScale(row.income) / renterMedianScale;
    const amountMinor = Math.round(medianRentMinor * scale);
    const dueDay = leaseDueDay(row.id);
    const leaseDueAt = makeIsoDate(
      `${dueMonth}-${String(dueDay).padStart(2, "0")}`,
    );
    dwellings.push([row.id, "rent", amountMinor]);
    if (!row.counted)
      leases.push({
        id: `lease:${row.id}`,
        householdId: row.id,
        payerIds: [...row.memberIds].filter((id) => people.has(id)),
        payeeId: landlordId,
        kind: LEASE_KIND,
        amountMinor,
        dueAt: leaseDueAt,
        periodMonths: 1,
        accruesArrears: true,
        source,
      });
    else if (account) {
      // The wider population's cash is pooled by place: its rent is paid from the pool, with no per-household arrears (stopgap).
      stopgap("SG-WORLD-housing-counted-rent");
      flows.push({
        id: `rent:${row.id}`,
        kind: "purchase",
        financeKind: "household.rent",
        payerId: account.accountId,
        payeeId: landlordId,
        residentsId: account.accountId,
        placeId: town.placeId,
        amountMinor,
        firstAt: leaseDueAt,
        cadence: { kind: "months", every: 1, day: dueDay },
        salesReceipt: false,
        marketAdjusted: false,
        source,
      });
    }
  }
  // What each household now pays for its home here: leases and full owners' mortgages are standing bills; counted rent and mortgages are flows.
  const paid = new Map<string, number>();
  const add = (id: string, amount: number) =>
    paid.set(id, (paid.get(id) ?? 0) + amount);
  for (const row of leases)
    if (row.householdId) add(row.householdId, row.amountMinor);
  for (const flow of flows)
    if (flow.id.startsWith("rent:"))
      add(flow.id.slice("rent:".length), flow.amountMinor);
  // Owners' property tax is billed by the housing engine, so it comes out of the outside living cost too.
  for (const row of ownerRows)
    add(
      row.id,
      Math.round(
        (row.valueMinor * stateEffectiveRate(input.seed, town.usps)) /
          housingMacroParameter("macroMonthsPerYear"),
      ),
    );
  const billed = new Set(mortgages.contracts.map((row) => row.householdId));
  for (const row of mortgages.terms)
    if (!billed.has(row.householdId)) add(row.householdId, row.paymentMinor);
  return withoutOutsideShelter(
    {
      ...input,
      organizations: [
        ...input.organizations,
        {
          id: landlordId,
          placeId: town.placeId,
          name: housingData.landlordNamePattern.replace(
            "{place}",
            input.placeMetadata?.placeName?.split(",")[0] ?? town.placeId,
          ),
          kind: "employer",
          liquidMinor: 0,
          source,
        },
      ],
      finance: input.finance
        ? {
            ...input.finance,
            contracts: [...input.finance.contracts, ...leases],
          }
        : { contracts: leases, facilities: [], businesses: [], gaps: [] },
      ...(input.residents && flows.length
        ? {
            residents: {
              ...input.residents,
              flows: [...input.residents.flows, ...flows],
            },
          }
        : {}),
      placeMetadata: {
        ...input.placeMetadata,
        housingState: town.usps,
        housingTown: town.placeId,
        housingCounty: town.county,
        [DWELLINGS_KEY]: JSON.stringify([
          ...withKinds(
            input,
            households.reduce((n, row) => n + row.weight, 0),
            households,
            dwellings,
          ),
          ...groupDwellings(input, town.placeId),
        ]),
        ...(mortgages.terms.length
          ? { [MORTGAGE_TERMS_KEY]: JSON.stringify(mortgages.terms) }
          : {}),
        [HOME_BOUGHT_KEY]: JSON.stringify(mortgages.boughtYears),
      },
    },
    paid,
  );
}

/** Opening kin and officials can arrive after the town's housing input was built. */
function openMissingHomes(api: CoreAPI): void {
  const c = core(api);
  const homes = store(api).table("dwellings");
  const missing = new Map<string, CoreInput["households"][number][]>();
  for (const household of c.households.values()) {
    if (!household.memberIds.length || homes.get(`dwelling:${household.id}`))
      continue;
    const rows = missing.get(household.placeId) ?? [];
    rows.push(household);
    missing.set(household.placeId, rows);
  }
  const jobs = [...c.jobs.values()].filter((row) => !row.endsAt);
  const leases = new Map<string, FinanceContractInput>();
  // A household already paying for its home, or one whose money no engine
  // runs, is given no lease or mortgage here.
  const contracted = new Set<string>();
  for (const row of c.finance.contracts.values()) {
    if (!row.householdId || row.endedAt) continue;
    if (row.id.startsWith("lease:")) leases.set(row.householdId, row);
    if (row.id.startsWith("lease:") || row.id.startsWith(MORTGAGE_PREFIX))
      contracted.add(row.householdId);
  }
  // Someone filled in far from the town with no pay and no cost of living
  // (a passed-over nominee, a reserve bank's president) has a home on
  // record, but no money moves for them (SG-WORLD-coarse-place-no-payroll,
  // kept as the game's answer, owner, Nov 10), so no rent or mortgage is
  // owed that nothing could pay.
  const paid = new Set(
    jobs.filter((row) => row.wageDailyMinor > 0).map((row) => row.personId),
  );
  for (const households of missing.values())
    for (const household of households)
      if (
        !household.memberIds.some((id) => {
          const person = c.people.get(id);
          return (
            person?.alive &&
            (person.livingCostDailyMinor > 0 || paid.has(person.id))
          );
        })
      )
        contracted.add(household.id);
  // Each place's own size in homes: its full households and the homes its
  // counted records stand for.
  const placeHomes = new Map(
    residentCounts(c).map((row) => [row.placeId as string, row.households]),
  );
  for (const household of c.households.values())
    if (household.memberIds.length && !household.quarters)
      placeHomes.set(
        household.placeId,
        (placeHomes.get(household.placeId) ?? 0) + 1,
      );
  for (const [placeId, households] of missing) {
    const place = corePlaceByJurisdictionId(placeId as EntityId);
    const stateKey = placeStateKey(placeId) ?? undefined;
    const usps =
      stateKey?.slice(3) ??
      (!c.placeMetadata?.housingTown || c.placeMetadata.housingTown === placeId
        ? (c.placeMetadata?.housingState ?? "")
        : "");
    const geoid = place?.sourceGeoid ?? "";
    const stateCounty = stateKey
      ? governmentUnitsForState(usps).find((row) => row.countyGeoid)
          ?.countyGeoid
      : undefined;
    const county =
      (place ? mapCountyGeoid(place.key) : undefined) ??
      (stateCounty ? `${stateCounty.slice(0, 2)}000` : `${NATION}:${usps}`);
    const memberIds = new Set(households.flatMap((row) => row.memberIds));
    const homeIds = new Set(households.map((row) => row.id));
    const liveAwards = [...c.finance.contracts.values()].filter(
      (row) =>
        !row.endedAt &&
        row.recipientIncome &&
        homeIds.has(row.recipientIncome.householdId),
    ) as unknown as FinanceContractInput[];
    const fullAwards = awardsDailyByHousehold(liveAwards);
    const input: CoreInput = {
      seed: c.seed,
      startedAt: makeIsoDate(c.date),
      households,
      people: [...memberIds].flatMap((id) => {
        const person = c.people.get(id);
        return person
          ? [
              {
                ...person,
                familyIds: [...person.familyIds],
                knownIds: [...person.knownIds],
              },
            ]
          : [];
      }),
      jobs: jobs.filter((row) => memberIds.has(row.personId)),
      organizations: [...c.organizations.values()],
      finance: {
        // The income awards its households are paid, so a retired household
        // is ranked and priced by them (`householdIncome`); only newly made
        // leases and mortgages are added to the world from what comes back.
        contracts: liveAwards,
        facilities: [],
        businesses: [...c.finance.businesses.values()],
        gaps: [],
      },
      focusPersonIds: [],
      focusPlaceIds: [],
      calendarDates: [],
      gaps: [],
      placeMetadata: {
        placeName:
          place?.displayName ??
          coreStateName(usps) ??
          [...c.organizations.values()].find((row) => row.placeId === placeId)
            ?.name ??
          placeId,
      },
    };
    const housed = withHousingAt(input, { placeId, geoid, county, usps });
    store(api)
      .table("state")
      .put({ id: `housing-place:${placeId}`, usps, county });
    for (const organization of housed.organizations)
      if (!c.organizations.has(organization.id))
        api.addOrganization(organization);
    for (const contract of housed.finance?.contracts ?? [])
      if (
        !c.finance.contracts.has(contract.id) &&
        !contracted.has(contract.householdId ?? "")
      )
        api.addFinanceContract(contract);
    const terms: MortgageTerms[] = JSON.parse(
      housed.placeMetadata?.[MORTGAGE_TERMS_KEY] ?? "[]",
    );
    const loans = new Map(terms.map((row) => [row.householdId, row.holderId]));
    for (const row of terms)
      if (!contracted.has(row.householdId))
        store(api)
          .table("mortgages")
          .put({ id: `${MORTGAGE_PREFIX}${row.householdId}`, ...row });
    const dwellings = (
      JSON.parse(housed.placeMetadata?.[DWELLINGS_KEY] ?? "[]") as [
        string,
        "own" | "rent",
        number,
        string,
      ][]
    ).map(([id, tenure, amount]): [string, "own" | "rent", number] => {
      const lease = leases.get(id);
      return lease ? [id, "rent", lease.amountMinor] : [id, tenure, amount];
    });
    for (const [householdId, tenure, amount, kind] of withKinds(
      input,
      placeHomes.get(placeId) ?? households.length,
      households.map((row) => ({
        ...row,
        income: householdIncome(
          input.jobs,
          row.memberIds,
          fullAwards.get(row.id) ?? 0,
        ),
      })),
      dwellings,
    ))
      homes.put({
        id: `dwelling:${householdId}`,
        householdId,
        tenure,
        kind,
        usps,
        ...(tenure === "own"
          ? { valueMinor: amount, loanHolderId: loans.get(householdId) ?? "" }
          : { rentMinor: amount }),
        since: c.date,
        basis: "opening",
      });
  }
}

function housingPlace(
  api: CoreAPI,
  placeId: string,
): { usps: string; county: string } {
  const row = store(api).table("state").get(`housing-place:${placeId}`);
  return {
    usps: String(row?.usps ?? api.state.placeMetadata?.housingState ?? ""),
    county: String(row?.county ?? api.state.placeMetadata?.housingCounty ?? ""),
  };
}

function steps(
  api: CoreAPI,
  usps = api.state.placeMetadata?.housingState ?? "",
): Steps & { usps: string } {
  const row = EVICTION_STEPS[usps];
  if (!row) throw new Error("No recorded eviction steps for this place.");
  // Steps below "high" confidence are recalled, not read from the statute text yet.
  if (row.confidence !== "high") stopgap("SG-WORLD-housing-eviction-steps");
  // The steps count calendar days; where a statute counts business days,
  // court days or days without Sundays and holidays, the period runs shorter
  // than the statute gives.
  // stopgapId: SG-WORLD-housing-eviction-day-counting
  stopgap("SG-WORLD-housing-eviction-day-counting");
  return { ...row, usps };
}

function householdSteps(
  api: CoreAPI,
  householdId: string,
): (Steps & { usps: string }) | undefined {
  const home = store(api).table("dwellings").get(`dwelling:${householdId}`);
  const usps = String(
    home?.usps ?? api.state.placeMetadata?.housingState ?? "",
  );
  // A national-only address has no recorded state eviction law.
  return EVICTION_STEPS[usps] ? steps(api, usps) : undefined;
}

function schedule(
  api: CoreAPI,
  key: string,
  date: string,
  kind: string,
  caseId: string,
) {
  api.moduleCalendar(HOUSING_MODULE_ID).schedule({
    key,
    date,
    kind,
    source: {
      tag: "SOURCED",
      asOf: api.state.date,
      citation: housingData.source.citation,
    },
    sourceRecordIds: [caseId],
  });
}

function scheduleReview(api: CoreAPI): void {
  const month = addDays(
    makeIsoDate(`${api.state.date.slice(0, "YYYY-MM".length)}-01`),
    32,
  ).slice(0, "YYYY-MM".length);
  const date = `${month}-${String(api.parameter("housingReviewDay")).padStart(2, "0")}`;
  schedule(api, `review:${date}`, date, "housing-review", "housing:state");
}

/**
 * A household without a home rents again at the town's typical rent once its
 * pay reaches the landlord's multiple of the rent and its cash covers the
 * first month: a new lease from the town's landlord, due next month.
 */
function rehouse(api: CoreAPI): void {
  const c = core(api);
  // The month's beds first, so a household placed this month meets them.
  reviewShelterBeds(api);
  const offers = new Map<string, CompletedRentalOffer>();
  // Each town's typical rent, read once until the review writes anything (a
  // lease, a status, a move): only a write can change the dwellings, leases
  // and households the rent is read from.
  const rents = new Map<string, number>();
  const typicalRent = (placeId: string) => {
    let rent = rents.get(placeId);
    if (rent === undefined) {
      rent = townRentMinor(api, placeId);
      rents.set(placeId, rent);
    }
    if (bookkeeping() && rent !== townFigures(api, placeId).rentMinor)
      throw new Error(
        `The kept typical rent for ${placeId} differs from the town's.`,
      );
    return rent;
  };
  reviewHomeless(
    api,
    (householdId, placeId, incomeMinor) => {
      const offer = placeId
        ? completedRentalOffer(api, placeId, incomeMinor)
        : undefined;
      if (offer) {
        offers.set(householdId, offer);
        return offer.rentMinor;
      }
      // The town's typical rent; its own last rent where the town has no other renters.
      const typical = placeId ? typicalRent(placeId) : 0;
      return typical > 0
        ? typical
        : (c.finance.contracts.get(`lease:${householdId}`)?.amountMinor ??
            residentsRuntime(c)?.flows.get(`rent:${householdId}`)
              ?.amountMinor ??
            0);
    },
    (householdId, rentMinor) =>
      leaseHousehold(api, householdId, rentMinor, offers.get(householdId)),
    () => rents.clear(),
  );
}

/**
 * A household without a home signs a lease at a rent: from the town's landlord
 * (or the landlord of the offered unit, which it then consumes), due next month,
 * paid by its living members. Returns the lease id, or none when the town has
 * no landlord.
 */
export function leaseHousehold(
  api: CoreAPI,
  householdId: string,
  rentMinor: number,
  offer?: CompletedRentalOffer,
): string | undefined {
  const c = core(api);
  const counted = residentsRuntime(c)?.store.liveHousehold(householdId);
  if (counted) return leaseCounted(api, counted, rentMinor, offer);
  const household = c.households.get(householdId)!;
  const landlordId =
    offer?.project.payerId ?? `organization:landlord:${household.placeId}`;
  if (!c.organizations.has(landlordId)) return undefined;
  const id = `lease:${householdId}:${c.date}`;
  api.addFinanceContract({
    id,
    householdId,
    payerIds: household.memberIds.filter((m) => c.people.get(m)?.alive),
    payeeId: landlordId,
    kind: LEASE_KIND,
    amountMinor: rentMinor,
    dueAt: makeIsoDate(nextDue(c.date)),
    periodMonths: 1,
    accruesArrears: true,
    source: {
      tag: "ESTIMATED",
      asOf: c.date,
      citation: housingData.source.citation,
      estimatedFrom: `Rents again at the offered rent once pay reached ${api.parameter("housingRehouseIncomeMultiple")} times it.`,
    },
  });
  rehousedDwelling(api, householdId, rentMinor);
  if (offer) occupyRehousedRental(api, offer, householdId, id);
  return id;
}

/** The home a household rents again, on the dwellings record. */
function rehousedDwelling(
  api: CoreAPI,
  householdId: string,
  rentMinor: number,
): void {
  const prior = store(api).table("dwellings").get(`dwelling:${householdId}`) as
    { kind?: string; usps?: string } | undefined;
  store(api)
    .table("dwellings")
    .put({
      id: `dwelling:${householdId}`,
      householdId,
      tenure: "rent",
      kind: prior?.kind ?? "apartment",
      // The household still lives in the same state: its eviction law stays its own.
      ...(prior?.usps ? { usps: prior.usps } : {}),
      rentMinor,
      since: api.state.date,
      basis: "rehoused",
    });
}

/**
 * A counted household without a home rents again by the same rule: its rent
 * flow (`rent:<household>`, ended at its removal) begins again to the town's
 * landlord or the offered unit's, paid from its group's money as any counted
 * renter's is, due next month; it rents again (tenure "rent") and joins the
 * renters' group, its share of its money going with it.
 */
function leaseCounted(
  api: CoreAPI,
  h: CountedHousehold,
  rentMinor: number,
  offer?: CompletedRentalOffer,
): string | undefined {
  const c = core(api);
  const landlordId =
    offer?.project.payerId ?? `organization:landlord:${h.placeId}`;
  if (!c.organizations.has(landlordId)) return undefined;
  const id = openCountedRent(api, h, landlordId, rentMinor, {
    tag: "ESTIMATED",
    asOf: c.date,
    citation: housingData.source.citation,
    estimatedFrom: `Rents again at the offered rent once pay reached ${api.parameter("housingRehouseIncomeMultiple")} times it.`,
  });
  if (!id) return undefined;
  rehousedDwelling(api, h.id, rentMinor);
  // The offered unit's occupancy sets its tenure and group; the town's
  // landlord's lease sets them here.
  if (offer) occupyRehousedRental(api, offer, h.id, id);
  else {
    h.tenure = "rent";
    regroupHousehold(residentsRuntime(c)!, h, c.date);
  }
  return id;
}

/** Rent owed past the grace period starts a case: the landlord serves the notice the law requires. */
function terms0(api: CoreAPI): MortgageTerms[] | undefined {
  const raw = api.state.placeMetadata?.[MORTGAGE_TERMS_KEY];
  return raw ? (JSON.parse(raw) as MortgageTerms[]) : undefined;
}

/** Each month a mortgage's payment pays its interest and then its principal; the last payment ends it. */
function amortize(api: CoreAPI): void {
  const c = core(api),
    months = api.parameter("macroMonthsPerYear");
  const residents = residentsRuntime(c);
  const ownPayments = new Map<
    string,
    { month?: string; asked: number; paid: number }
  >();
  for (const flow of residents?.flows.values() ?? []) {
    if (
      flow.endedAt ||
      flow.financeKind !== "household.mortgage" ||
      flow.amountByContract
    )
      continue;
    const payer = c.people.get(flow.payerId);
    if (payer)
      ownPayments.set(payer.householdId, {
        month: flow.lastPaidMonth,
        asked: flow.lastRequestedMinor ?? 0,
        paid: flow.lastPaidMinor ?? 0,
      });
  }
  // Counted owners behind: their group's housing arrears, least income first.
  const behind = countedOwnersBehind(api);
  for (const row of store(api)
    .table("mortgages")
    .rows() as unknown as (MortgageTerms & {
    id: string;
    missedMonths?: number;
    foreclosedAt?: string;
    listedAt?: string;
  })[]) {
    // A home for sale's mortgage is paid off from the sale, not month by month.
    if (row.monthsLeft <= 0 || row.foreclosedAt || row.listedAt) continue;
    // A full household's bill in arrears paid no principal this month; it counts toward the lender's patience.
    const bill = c.finance.contracts.get(row.id);
    const late = bill
      ? !bill.endedAt && bill.arrearsMinor > 0
      : behind.has(row.householdId) &&
        countedHousingInArrears(c, row.householdId);
    if (late) {
      store(api)
        .table("mortgages")
        .put({ ...row, missedMonths: (row.missedMonths ?? 0) + 1 });
      continue;
    }
    // A household's payment belongs to its own group. Other groups' unpaid
    // bills must not reduce the principal this group actually paid.
    const householdIndex = residents?.store.householdOf.get(row.householdId);
    const household =
      householdIndex === undefined
        ? undefined
        : residents!.store.households[householdIndex];
    const payment =
      ownPayments.get(row.householdId) ??
      (household && !household.gone
        ? residents!.housingMonth.get(household.group)
        : undefined);
    // What the player's home couldn't cover this month isn't owed: the balance
    // falls only by what was paid, and the month is still to be paid.
    const receipt = bill && c.finance.latestReceiptsByContract.get(row.id);
    const letGo = receipt?.letGoMinor ?? 0;
    const paidShare = bill
      ? 1
      : payment?.month === c.date.slice(0, 7) && payment.asked > 0
        ? Math.max(0, Math.min(1, payment.paid / payment.asked))
        : 0;
    const interest = Math.round((row.balanceMinor * row.rate) / months);
    // Interest accrues in full; the balance falls only by what was paid past it (an unpaid part adds to it).
    const paidMinor = c.finance.contracts.has(row.id)
      ? letGo > 0
        ? Math.max(interest, receipt!.paidMinor)
        : row.paymentMinor
      : Math.round(row.paymentMinor * paidShare);
    const balance = Math.max(0, row.balanceMinor - (paidMinor - interest));
    const monthsLeft =
      balance > 0
        ? letGo > 0 || (paidShare < 1 && !c.finance.contracts.has(row.id))
          ? row.monthsLeft
          : row.monthsLeft - 1
        : 0;
    store(api)
      .table("mortgages")
      .put({ ...row, balanceMinor: balance, monthsLeft, missedMonths: 0 });
    if (monthsLeft > 0) continue;
    // A household that left town ended its standing payment already.
    if (c.finance.contracts.has(row.id)) {
      if (!c.finance.contracts.get(row.id)!.endedAt)
        api.endStandingContract(row.id);
    } else {
      const placeId = c.households.get(row.householdId)?.placeId;
      const merged = [...(residentsRuntime(c)?.flows.values() ?? [])].find(
        (flow) =>
          flow.amountByContract?.[row.id] !== undefined &&
          (!placeId || flow.placeId === placeId),
      );
      if (merged) endFlowPart(c, merged.id, row.id);
    }
  }
}

/**
 * The landlord keeps a month of rent against costs and pays the rest out of
 * the town: to rentals' owners, who mostly live elsewhere, and to suppliers.
 */
function landlordPayout(api: CoreAPI): void {
  const c = core(api);
  // One ownerless landlord until rentals have owners (businesses growing); see the stopgap.
  stopgap("SG-WORLD-housing-landlord");
  for (const landlord of c.organizations.values()) {
    if (!landlord.id.startsWith("organization:landlord:")) continue;
    const outside = townOutsideOf(c.organizations.values(), landlord.placeId);
    if (!outside) continue;
    let monthly = 0;
    for (const row of c.finance.contracts.values())
      if (row.payeeId === landlord.id && !row.endedAt)
        monthly += row.amountMinor;
    for (const flow of residentsRuntime(c)?.flows.values() ?? [])
      if (flow.payeeId === landlord.id && !flow.endedAt)
        monthly += flow.amountMinor;
    const excess = landlord.liquidMinor - monthly;
    if (excess > 0)
      transferCash(
        api,
        `landlord-payout:${landlord.id}:${c.date}`,
        landlord.id,
        outside.id,
        excess,
        {
          tag: "ESTIMATED",
          asOf: c.date,
          citation: housingData.source.citation,
          estimatedFrom:
            "Rent above a month's receipts goes to rentals' owners and suppliers outside the town.",
        },
      );
  }
}

/** The economy's consumer price level by month (history and simulated), for prices past the published data. */
function macroPrices(api: CoreAPI): PriceLevel | undefined {
  if (!(api.state as CoreState).modules.has("macro")) return undefined;
  return (date) =>
    macroMonthAt(api, date.slice(0, "YYYY-MM".length))?.priceIndex;
}

/** Members under 18, from their birth dates. */
function childrenAt(
  api: CoreAPI,
  members: readonly (PersonState | undefined)[],
): number {
  const date = makeIsoDate(api.state.date);
  return members.filter(
    (row) =>
      row &&
      ageOnDate(makeIsoDate(row.birthDate), date) <
        api.parameter("housingOwnerMinimumAge"),
  ).length;
}

/** Each town's typical rent, read once per review. */
function typicalRentReader(api: CoreAPI): (placeId: string) => number {
  const rents = new Map<string, number>();
  return (placeId) => {
    let rent = rents.get(placeId);
    if (rent === undefined) {
      rent = townRentMinor(api, placeId);
      rents.set(placeId, rent);
    }
    return rent;
  };
}

/**
 * The home a renter's rent stands for: the town's typical home (its price
 * level, the web's factor on home values in it) times its rent over the
 * town's typical rent, as rent scales with income. Where the place keeps no
 * price level, its typical home and rent today. Undefined where the town has
 * no owned home or rent to read.
 */
export function rentHomeValue(
  api: CoreAPI,
  placeId: string,
  rentMinor: number,
  typicalRent: (placeId: string) => number = typicalRentReader(api),
): number | undefined {
  const rentHere = typicalRent(placeId);
  const level = placePriceLevel(api, placeId);
  if (level)
    return rentHere > 0 ? level.now * (rentMinor / rentHere) : undefined;
  const town = townFigures(api, placeId);
  return town.homeValueMinor > 0 && town.rentMinor > 0
    ? town.homeValueMinor * (rentMinor / town.rentMinor)
    : undefined;
}

/**
 * A full renter household weighs buying a home each month: what owning would
 * cost against its rent, and the down payment against its cash. A buyer gets
 * as much home as the town bank will finance on its income (the bank's yes
 * falls smoothly past the federal 43 percent reference), from a seller
 * outside the town until people move (M1-09). The lease ends; the loan is
 * serviced like any of the bank's loans.
 */
function buyHomes(api: CoreAPI): void {
  const c = core(api);
  const market = buyMarket(api);
  if (!market) return;
  const rate = market.rate,
    term = market.term;
  // Each town's typical rent, read once this review: a renter weighs the home
  // its rent stands for, at the town's price level.
  const typicalRent = typicalRentReader(api);
  for (const [id, lease] of [...c.finance.contracts].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    if (!id.startsWith("lease:") || lease.endedAt || !lease.householdId)
      continue;
    if (lease.arrearsMinor > 0) continue;
    const household = c.households.get(lease.householdId);
    const members = (household?.memberIds ?? [])
      .map((pid) => c.people.get(pid))
      .filter((row) => row?.alive);
    const head = [...members].sort(
      (a, b) =>
        a!.birthDate.localeCompare(b!.birthDate) || a!.id.localeCompare(b!.id),
    )[0];
    if (!household || !head) continue;
    const outside = townOutsideOf(c.organizations.values(), household.placeId);
    const value = rentHomeValue(
      api,
      household.placeId,
      lease.amountMinor,
      typicalRent,
    );
    if (!value || !outside) continue;
    const income = monthlyIncome(api, household.memberIds);
    if (income <= 0) continue;
    const cash = members.reduce((n, row) => n + row!.liquidMinor, 0);
    const level = placePriceLevel(api, household.placeId);
    // What it can put down: cash, and the savings the bank holds for it.
    const savings = depositsHeld(c, household.id);
    const means = cash + savings;
    const weighed = weighHome(
      api,
      market,
      (payment, income) => bankYes(api, payment, income),
      {
        headId: head!.id,
        householdId: household.id,
        valueMinor: value,
        rentMinor: lease.amountMinor,
        incomeMinor: income,
        meansMinor: means,
        children: childrenAt(api, members),
        headAge: ageOnDate(head!.birthDate, c.date),
        leaseYears:
          daysBetweenText(lease.firstDueAt, c.date) /
          api.parameter("daysPerMeanYear"),
      },
    );
    if (!weighed.buy) continue;
    // Only a home for sale that it can afford: a finished new house from its builder, else one a household put on the market, worth no more today than the home it weighed. None, it keeps renting this month; the price level still weighs it as a buyer.
    const taken = takeHomes(api, household.placeId, 1, true, value);
    if (!taken) {
      countUnmetBuyer(api, household.placeId, 1, household.id);
      continue;
    }
    const part = taken[0]!;
    const seller = part.sellerId;
    // It pays what that home is worth today: the down payment and the loan scale to its price.
    const scale = (part.priceMinor ?? value) / value;
    const { reasons } = weighed,
      principal = Math.floor(weighed.principalMinor * scale),
      down = weighed.downMinor * scale;
    const source = {
      tag: "ESTIMATED" as const,
      asOf: c.date,
      citation: housingData.mortgage.source,
      estimatedFrom: `A home bought for ${Math.round((principal + down) / 100)} dollars with ${Math.round(down / 100)} down at ${(rate * 100).toFixed(2)}%.`,
    };
    // The down payment comes from the members' cash, largest balance first,
    // after drawing the savings it needs into the head's account.
    if (cash < down)
      withdrawSavings(c, api, {
        id: `down-payment-savings:${household.id}:${c.date}`,
        holderId: household.id,
        customerAccountId: api.accounts().main(head!.id),
        amountMinor: Math.min(savings, Math.ceil(down - cash)),
        source: {
          tag: "ESTIMATED",
          asOf: c.date,
          citation: housingData.mortgage.source,
          estimatedFrom: `Savings drawn for the down payment on a home bought by ${household.id}.`,
        },
      });
    let owed = Math.round(down);
    for (const member of [...members].sort(
      (a, b) => b!.liquidMinor - a!.liquidMinor,
    )) {
      if (owed <= 0) break;
      owed -= transferCash(
        api,
        `down-payment:${household.id}:${member!.id}:${c.date}`,
        member!.id,
        seller,
        owed,
        source,
      );
    }
    // The loan never exceeds what the down payment actually paid supports at the lender's loan-to-value rule.
    const share = housingData.mortgage.downPayment.firstTime;
    const supported = Math.floor(
      (Math.max(0, Math.round(down) - owed) * (1 - share)) / share,
    );
    const lent = lendMortgage(api, {
      householdId: household.id,
      borrowerId: head!.id,
      sellerId: seller,
      principalMinor: Math.min(principal, supported),
      annualRate: rate,
      termMonths: term,
    });
    api.endStandingContract(id);
    store(api)
      .table("purchases")
      .put({
        id: `purchase:${household.id}:${c.date}`,
        householdId: household.id,
        buyerId: head!.id,
        date: c.date,
        priceMinor: Math.round(down) - owed + lent,
        downMinor: Math.round(down) - owed,
        loanMinor: lent,
        rate,
        rentBeforeMinor: lease.amountMinor,
        monthlyIncomeMinor: Math.round(income),
        // What decided it: each reason's contribution to the buy option.
        reasons,
        // The household's sale whose home it bought.
        sellerIds: [seller],
        ...(part.saleId ? { saleIds: [part.saleId] } : {}),
      });
    // The seller was paid the down payment and the loan: its sale pays its lender and closes.
    closeSales(
      api,
      [{ ...part, paidMinor: Math.round(down) - owed + lent }],
      `purchase:${household.id}:${c.date}`,
    );
    store(api)
      .table("dwellings")
      .put({
        id: `dwelling:${household.id}`,
        householdId: household.id,
        tenure: "own",
        // A first home bought here is a house (the seller's unit kind isn't recorded yet).
        kind: "house",
        valueMinor: Math.round(down) - owed + lent,
        // The place's price level the price stands at, so the home's value moves with it (the one value rule).
        ...(level ? { priceLevel: level.now } : {}),
        loanHolderId:
          lent > 0
            ? ([...c.organizations.values()].find(
                (row) =>
                  row.kind === "bank" && row.placeId === household.placeId,
              )?.id ?? "")
            : "",
        since: c.date,
        basis: "purchase",
      });
    countBuyer(api, household.placeId);
    api.emit({
      id: `event:housing.purchase:${household.id}:${c.date}`,
      date: c.date,
      kind: "housing.purchase",
      personIds: members.map((row) => row!.id),
      placeId: household.placeId,
      source,
      publicRecord: true,
      topic: household.id,
    });
  }
}

/** The counted renters whose lease turns a year older this month weigh buying the home their rent stands for, by the full renters' rule. */
export function weighCountedBuyers(api: CoreAPI): void {
  const world = countedBuyWorld(api);
  buyCountedHomes(api, world);
  settleCountedNewcomers(api, world);
}

/** What counted buying reads from the other engines, handed in so housing-counted-buy.ts imports none of them. */
function countedBuyWorld(api: CoreAPI): CountedBuyWorld {
  const typicalRent = typicalRentReader(api);
  const c = core(api);
  return {
    valueOf: (placeId, rentMinor) =>
      rentHomeValue(api, placeId, rentMinor, typicalRent),
    bankYes: (payment, income) => bankYes(api, payment, income),
    mortgageRoom: () => mortgageRoom(api),
    outsideOf: (placeId) =>
      townOutsideOf(c.organizations.values(), placeId)?.id,
    transferCash: (id, from, to, amount, source) =>
      transferCash(api, id, from, to, amount, source),
    homeLike: (householdId) => {
      const row = store(api)
        .table("dwellings")
        .get(`dwelling:${householdId}`) as
        | {
            tenure: string;
            kind?: string;
            usps?: string;
            rentMinor?: number;
            valueMinor?: number;
            priceLevel?: number;
          }
        | undefined;
      const placeId = countedHousehold(c, householdId)?.placeId;
      if (!row || !placeId) return undefined;
      const landlordId = `organization:landlord:${placeId}`;
      const kind = row.kind ? { kind: row.kind } : {};
      const usps = row.usps ? { usps: row.usps } : {};
      if (row.tenure === "rent") {
        const flow = residentsRuntime(c)?.flows.get(`rent:${householdId}`);
        const live = flow && !flow.endedAt ? flow : undefined;
        return {
          rentMinor: live?.amountMinor ?? row.rentMinor ?? 0,
          landlordId: live?.payeeId ?? landlordId,
          ...kind,
          ...usps,
        };
      }
      // An owned home stands for the rent a home of its value would ask: the town's typical rent times its value over the town's typical value today.
      const level = placePriceLevel(api, placeId);
      if (!row.valueMinor || !level || level.now <= 0) return undefined;
      const value = homeValueToday(
        api,
        placeId,
        row.valueMinor,
        row.priceLevel,
      );
      const owed =
        (
          store(api)
            .table("mortgages")
            .get(`${MORTGAGE_PREFIX}${householdId}`) as
            { balanceMinor?: number } | undefined
        )?.balanceMinor ?? 0;
      return {
        rentMinor: Math.round(typicalRent(placeId) * (value / level.now)),
        landlordId,
        equityMinor: Math.max(0, value - owed),
        ...kind,
        ...usps,
      };
    },
    closeSales: (parts, purchaseId) => closeSales(api, parts, purchaseId),
    openRent: (h, landlordId, rentMinor, source) =>
      openCountedRent(api, h, landlordId, rentMinor, source),
  };
}

function review(api: CoreAPI): void {
  const law = steps(api);
  releaseVacatedRentals(api);
  rehouse(api);
  renewRentalLeases(api);
  payRentAssistance(
    api,
    () => townFigures(api, lawChain(api).townPlaceId).monthlyPayMinor,
  );
  amortize(api);
  // Mortgages behind past the federal period go to the state's foreclosure.
  for (const { caseId, saleAt } of startForeclosures(api, law.usps))
    schedule(api, `sale:${caseId}`, saleAt, "housing-foreclosure-sale", caseId);
  stepPriceLevels(api);
  // An owner with a mortgage pays property tax through the lender's escrow, a
  // twelfth a month; the rest pay on their place's own due dates.
  const escrowed = new Set(
    (
      store(api).table("mortgages").rows() as unknown as {
        householdId: string;
        monthsLeft: number;
        foreclosedAt?: string;
      }[]
    )
      .filter((row) => row.monthsLeft > 0 && !row.foreclosedAt)
      .map((row) => row.householdId),
  );
  billPropertyTax(
    api,
    store(api).table("assessments"),
    ownedHomes(api),
    (householdId) => escrowed.has(householdId),
    store(api).table("taxArrears"),
  );
  build(api);
  houseUnassignedHouseholds(api);
  occupyCompletedRentals(api);
  landlordPayout(api);
  buyHomes(api);
  weighCountedBuyers(api);
  // Late rent is weighed on each state's own day: the day after its grace
  // period ends (CTO, Nov 26, 7:15 p.m.), scheduled a month ahead.
  scheduleArrearsReviews(api, nextMonthFirst(api));
}

/** The 1st of next month. */
function nextMonthFirst(api: CoreAPI): ReturnType<typeof makeIsoDate> {
  return makeIsoDate(
    `${addDays(makeIsoDate(`${api.state.date.slice(0, "YYYY-MM".length)}-01`), 32).slice(0, "YYYY-MM".length)}-01`,
  );
}

/** The calendar work that weighs one grace period's late rent. */
const ARREARS_REVIEW = "housing-arrears-review";

/**
 * Each grace period the housing engine's households live under, once: the
 * town's state's, and the state of every home on record (an official's
 * household elsewhere is under its own state's law).
 */
function gracePeriods(api: CoreAPI): ReadonlySet<number> {
  const states = new Set<string>([
    String(api.state.placeMetadata?.housingState ?? ""),
  ]);
  for (const row of store(api).table("dwellings").rows())
    if (row.usps) states.add(String(row.usps));
  const graces = new Set<number>();
  for (const usps of states)
    if (EVICTION_STEPS[usps]) graces.add(steps(api, usps).gracePeriodDays);
  return graces;
}

/** Distinct due days of the month (1..28) held by open leases and counted rent flows. */
function leaseDueDays(api: CoreAPI): ReadonlySet<number> {
  const c = core(api);
  const latest = housingMacroParameter("kinBirthdayLatestDayOfMonth");
  const days = new Set<number>([1]);
  for (const [id, row] of c.finance.contracts) {
    if (!id.startsWith("lease:") || row.endedAt) continue;
    const day = Number(row.dueAt.slice(8, 10));
    if (day >= 1 && day <= latest) days.add(day);
  }
  const rt = residentsRuntime(c);
  if (rt)
    for (const flow of rt.flows.values()) {
      if (!flow.id.startsWith("rent:") || flow.endedAt) continue;
      const day = flow.cadence.kind === "months" ? flow.cadence.day : 1;
      if (day >= 1 && day <= latest) days.add(day);
    }
  return days;
}

/**
 * Schedules a month's late-rent reviews: each lease falls due on its own day
 * of the month, so each grace period's leases are weighed the day after their
 * grace period ends.
 */
function scheduleArrearsReviews(
  api: CoreAPI,
  monthFirst: ReturnType<typeof makeIsoDate>,
): void {
  const calendar = api.moduleCalendar(HOUSING_MODULE_ID);
  const monthPrefix = monthFirst.slice(0, "YYYY-MM".length);
  const days = leaseDueDays(api);
  for (const grace of gracePeriods(api))
    for (const day of days) {
      const dueDate = makeIsoDate(
        `${monthPrefix}-${String(day).padStart(2, "0")}`,
      );
      const date = addDays(dueDate, grace + 1);
      const key = `arrears:${grace}:${date}`;
      if (date <= api.state.date || calendar.get(key)) continue;
      schedule(api, key, date, ARREARS_REVIEW, "housing:state");
    }
}

/** Weighs the late rent of the leases under one grace period whose due day falls (grace + 1) days before today: each household settles what it can, then the landlord weighs the leases past their grace. */
function reviewArrears(api: CoreAPI, grace: number): void {
  const c = core(api);
  const latest = housingMacroParameter("kinBirthdayLatestDayOfMonth");
  const reviewDueDay = Number(
    addDays(makeIsoDate(c.date), -(grace + 1)).slice(8, 10),
  );
  const matchesDueDay = (day: number) =>
    day === reviewDueDay || (reviewDueDay === 1 && day > latest);
  // A household behind on rent weighs settling part of it from its spare cash before the landlord weighs the lease.
  for (const [id, row] of [...c.finance.contracts].sort((a, b) =>
    a[0].localeCompare(b[0]),
  ))
    if (
      id.startsWith("lease:") &&
      !row.endedAt &&
      row.arrearsMinor > 0 &&
      row.householdId &&
      matchesDueDay(Number(row.dueAt.slice(8, 10))) &&
      householdSteps(api, row.householdId)?.gracePeriodDays === grace
    ) {
      const settled = settleArrears(api, id, "arrears-settled");
      // What the household owed, held and was willing to settle this month (paid 0 when it holds nothing beyond a month's living); a payment's ledger entries are `arrears-settled:<lease>:<date>:<payer>`.
      store(api)
        .table("settlements")
        .put({
          id: `settlement:${id}:${c.date}`,
          leaseId: id,
          householdId: row.householdId,
          date: c.date,
          paidMinor: settled.paidMinor,
          ...settled.read,
        });
    }
  // The landlord weighs each late lease past the grace period: how many months of rent are owed and how long.
  const late: {
    id: string;
    placeId: string;
    score: number;
    months: number;
    daysLate: number;
  }[] = [];
  for (const [id, row] of c.finance.contracts) {
    if (
      !id.startsWith("lease:") ||
      row.endedAt ||
      row.arrearsMinor <= 0 ||
      !row.firstUnpaidAt ||
      !matchesDueDay(Number(row.dueAt.slice(8, 10)))
    )
      continue;
    if (store(api).table("cases").query("openByLease", [id, true]).length)
      continue;
    const days = daysBetweenText(row.firstUnpaidAt, c.date);
    const leaseLaw = row.householdId
      ? householdSteps(api, row.householdId)
      : undefined;
    if (
      !leaseLaw ||
      leaseLaw.gracePeriodDays !== grace ||
      days <= leaseLaw.gracePeriodDays
    )
      continue;
    const placeId = c.households.get(row.householdId!)?.placeId;
    if (!placeId) continue;
    const owed = row.amountMinor > 0 ? row.arrearsMinor / row.amountMinor : 0;
    const months = days / daysPerMonth(api);
    late.push({
      id,
      placeId,
      months: owed,
      daysLate: days,
      score:
        api.parameter("housingNoticeBaseline") +
        api.parameter("housingNoticeArrearsWeight") * owed +
        api.parameter("housingNoticeLateWeight") * months,
    });
  }
  // Counted households behind on rent, by their group's arrears, weighed by the same reasons.
  // Counted households live in the town, under its state's law.
  const town =
    steps(api).gracePeriodDays === grace
      ? c.placeMetadata?.housingTown
      : undefined;
  const rt = town ? residentsRuntime(c) : undefined;
  const counted = new Map(
    (town
      ? countedLate(
          api,
          town,
          (leaseId) =>
            store(api).table("cases").query("openByLease", [leaseId, true])
              .length > 0,
        ).filter((row) => {
          const flow = rt?.flows.get(row.leaseId);
          const day = flow?.cadence.kind === "months" ? flow.cadence.day : 1;
          return matchesDueDay(day);
        })
      : []
    ).map((row) => [row.leaseId, row]),
  );
  for (const row of counted.values())
    late.push({
      id: row.leaseId,
      placeId: town!,
      months: row.months,
      daysLate: row.months * daysPerMonth(api),
      score:
        api.parameter("housingNoticeBaseline") +
        api.parameter("housingNoticeArrearsWeight") * row.months +
        api.parameter("housingNoticeLateWeight") * row.months,
    });
  // One ownerless landlord serves notice; its patience is its reasons, not an owner's yet (see the stopgap).
  stopgap("SG-WORLD-housing-landlord");
  if (!late.length) return;
  // Each place's landlords weigh that place's own late leases: the town's
  // renters and the households elsewhere each draw from their own pull, by
  // the same rule (one model, two tiers).
  const byPlace = new Map<string, typeof late>();
  for (const row of late) {
    const rows = byPlace.get(row.placeId);
    if (rows) rows.push(row);
    else byPlace.set(row.placeId, [row]);
  }
  const served = [...byPlace]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .flatMap(([placeId, rows]) => {
      const { pick, pull } = landlordPulls(api, placeId, rows);
      return pick.map((row) => ({ ...row, pull, weighed: rows.length }));
    });
  for (const { id, score, months, daysLate, pull, weighed } of served) {
    const lease = c.finance.contracts.get(id);
    const late = counted.get(id);
    const householdId = lease?.householdId ?? late?.householdId;
    if (!householdId) continue;
    const law = householdSteps(api, householdId);
    if (!law) continue;
    if (playerHomeCovers(c, householdId, "lease"))
      throw new Error(
        `A notice was about to be served on the player's home: ${id}.`,
      );
    const caseId = `eviction:${id}:${c.date}`;
    const cureBy = addDays(makeIsoDate(c.date), Math.max(1, law.noticeDays));
    store(api)
      .table("cases")
      .put({
        id: caseId,
        leaseId: id,
        householdId,
        landlordId: lease?.payeeId ?? late!.landlordId,
        counted: !lease,
        open: true,
        stage: "notice",
        owedAtNoticeMinor: lease?.arrearsMinor ?? late!.owedMinor,
        noticeAt: c.date,
        cureBy,
        law: { ...law, estimatedFields: [...law.estimatedFields] },
        reasonKey: housingData.reasons.notice,
        // Why this lease drew a notice: its months owed and days late, its
        // score, and the month's pull of the place's late leases it stood among.
        noticeReasons: {
          monthsOwed: months,
          daysLate,
          score,
          placePull: pull,
          lateLeasesWeighed: weighed,
        },
      });
    schedule(api, `cure:${caseId}`, cureBy, "housing-cure-deadline", caseId);
    // The notice reaches the people it is served on: a record of their own
    // that the story director reads (the household talks it over that day).
    const household = c.households.get(householdId);
    // The town's count of notices served this year, kept on the day it
    // happens (the registry of output numbers), for both tiers of household.
    const servedIn =
      household?.placeId ??
      residentsRuntime(c)?.store.liveHousehold(householdId)?.placeId;
    if (servedIn)
      putOutputNumber(api, "housing.eviction-notices", servedIn, 1, {
        lastRecordId: caseId,
      });
    const servedOn = (household?.memberIds ?? []).filter(
      (member) => c.people.get(member)?.alive,
    );
    if (servedOn.length)
      api.emit({
        id: `event:${NOTICE_SERVED_EVENT}:${caseId}`,
        date: c.date,
        kind: NOTICE_SERVED_EVENT,
        personIds: servedOn,
        placeId: household?.placeId ?? "",
        topic: lease?.payeeId ?? late!.landlordId,
        facts: {
          caseId,
          owedMinor: String(lease?.arrearsMinor ?? late!.owedMinor),
          cureBy,
          // What the notice is for, so a line can say it: the rent the lease
          // asks each month and the day the first of it went unpaid.
          ...(lease && lease.amountMinor > 0
            ? { rentMinor: String(lease.amountMinor) }
            : {}),
          ...(lease?.firstUnpaidAt ? { unpaidSince: lease.firstUnpaidAt } : {}),
        },
        source: {
          tag: "ESTIMATED",
          asOf: c.date,
          citation: String(law.statute ?? housingData.source.citation),
          estimatedFrom: `A notice to pay or leave by ${cureBy}, after ${id}'s rent went unpaid.`,
        },
      });
  }
}

/**
 * Which of a place's late leases its landlords serve notice on this month:
 * as many as the summed pull of that place's late leases (each its logistic
 * of its reasons), carried month to month in the place's own carry,
 * strongest first. The month's pull comes back with them.
 */
function landlordPulls<T extends { id: string; score: number }>(
  api: CoreAPI,
  placeId: string,
  rows: readonly T[],
): { pick: T[]; pull: number } {
  const state = store(api).table("state");
  const key = `pulls:landlord-notice:${placeId}`;
  const carry = (state.get(key) as { carry: number } | undefined)?.carry ?? 0;
  let total = rows.length ? carry : 0;
  for (const row of rows) total += 1 / (1 + Math.exp(-row.score));
  const count = Math.floor(total);
  state.put({ id: key, carry: total - count });
  return {
    pick: [...rows]
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, count),
    pull: total,
  };
}

/** The household's members pay toward the lease's arrears from their cash, largest balance first. */
function payArrears(
  api: CoreAPI,
  leaseId: string,
  owed: number,
  entry = "arrears",
): number {
  const c = core(api),
    lease = c.finance.contracts.get(leaseId)!;
  let paid = 0;
  for (const id of [...lease.payerIds].sort(
    (a, b) =>
      (c.people.get(b)?.liquidMinor ?? 0) - (c.people.get(a)?.liquidMinor ?? 0),
  )) {
    if (paid >= owed) break;
    paid += transferCash(
      api,
      `${entry}:${leaseId}:${c.date}:${id}`,
      id,
      lease.payeeId,
      owed - paid,
      {
        tag: "ESTIMATED",
        asOf: c.date,
        citation: housingData.source.citation,
        estimatedFrom: `Rent owed on ${leaseId}, paid within the notice period.`,
      },
    );
  }
  if (paid > 0) api.reduceStandingArrears(leaseId, paid);
  return paid;
}

/**
 * Whatever the home was behind on before the player lived there is let go
 * (player-home.ts): its debt, an open eviction case and a foreclosure not yet
 * sold. What was let go is on the settlements record. Looks up one household.
 */
function clearPlayerHome(api: CoreAPI): void {
  const c = core(api);
  const householdId = playerHomeId(c);
  if (!householdId) return;
  const db = store(api);
  for (const id of c.finance.obligationsByHousehold.get(householdId) ?? []) {
    const bill = c.finance.contracts.get(id);
    if (!bill || !isPlayerHomeBill(c, bill)) continue;
    const letGoMinor = bill.arrearsMinor;
    if (letGoMinor > 0) {
      api.reduceStandingArrears(id, letGoMinor);
      db.table("settlements").put({
        id: `let-go:${id}:${c.date}`,
        leaseId: id,
        householdId,
        date: c.date,
        paidMinor: 0,
        letGoMinor,
      });
    }
    const closed = {
      open: false,
      stage: "let-go",
      closedAt: c.date,
      reasonKey: housingData.reasons.letGo,
      owedAtCloseMinor: letGoMinor,
    };
    for (const row of db.table("cases").query("openByLease", [id, true]))
      db.table("cases").put({ ...row, ...closed });
    const mortgage = db.table("mortgages").get(id);
    if (!mortgage) continue;
    if (mortgage.missedMonths)
      db.table("mortgages").put({ ...mortgage, missedMonths: 0 });
    for (const row of db
      .table("foreclosures")
      .query("openByMortgage", [id, true]))
      if (row.stage === "filed")
        db.table("foreclosures").put({ ...row, ...closed });
  }
}

function step(api: CoreAPI, caseId: string, kind: string): void {
  const c = core(api);
  const row = store(api).table("cases").get(caseId) as unknown as {
    id: string;
    leaseId: string;
    householdId: string;
    landlordId: string;
    law: Steps;
    open: boolean;
    [key: string]: unknown;
  };
  if (!row?.open) return;
  const put = (changes: Record<string, unknown>) =>
    store(api)
      .table("cases")
      .put({ ...row, ...changes });
  // A tenancy that ended another way (the household moved, bought a home or
  // joined the counts) leaves the court nothing to take back: the case closes,
  // and the rent still owed stays on the lease's record.
  const lease = row.counted ? undefined : c.finance.contracts.get(row.leaseId);
  if (!row.counted && (!lease || lease.endedAt))
    return put({
      open: false,
      stage: "vacated",
      closedAt: c.date,
      reasonKey: housingData.reasons.vacated,
      owedAtCloseMinor: lease?.arrearsMinor ?? 0,
    });
  const owed = row.counted
    ? countedOwed(api, row.householdId, Number(row.owedAtNoticeMinor))
    : lease!.arrearsMinor;
  const payCaseArrears = (amount: number) => {
    if (!row.counted) return payArrears(api, row.leaseId, amount);
    const rt = residentsRuntime(c);
    const ix = rt?.store.householdOf.get(row.householdId);
    const household = ix === undefined ? undefined : rt!.store.households[ix];
    if (!rt || !household || household.gone) return 0;
    const paid = countedPayment(api, {
      id: `arrears:${caseId}:${c.date}`,
      householdId: row.householdId,
      placeId: household.placeId,
      otherOwnerId: row.landlordId,
      amountMinor: amount,
      reasonKey: "household.rent",
      source: { tag: "SOURCED", asOf: c.date, citation: caseId },
    });
    rt.arrears.set(
      household.group,
      Math.max(0, (rt.arrears.get(household.group) ?? 0) - paid),
    );
    return paid;
  };
  if (kind === "housing-cure-deadline") {
    // The household pays what it can of what it owes before the deadline (after its payday), through the ledger.
    // A counted household pays through its group's account, which takes the arrears with each rent payment.
    const paid =
      row.law.cureAllowed && !row.counted
        ? payArrears(api, row.leaseId, owed)
        : 0;
    const remaining = owed - paid;
    if (remaining <= 0 && row.law.cureAllowed)
      return put({
        open: false,
        stage: "cured",
        closedAt: c.date,
        reasonKey: housingData.reasons.cured,
      });
    const hearingAt = addDays(
      makeIsoDate(c.date),
      Math.max(1, row.law.hearingDays),
    );
    put({
      stage: "filed",
      filedAt: c.date,
      hearingAt,
      owedAtFilingMinor: owed,
      reasonKey: housingData.reasons.filed,
    });
    schedule(api, `hearing:${caseId}`, hearingAt, "housing-hearing", caseId);
  } else if (kind === "housing-hearing") {
    // Evictions without courts (owner, Oct 14, OWNER-DECISIONS.md): the hearing is a dated step of the statute that follows its conditions (rent owed, notice given); there is no judge or court scene until courts come.
    if (owed <= 0)
      return put({
        open: false,
        stage: "dismissed",
        closedAt: c.date,
        reasonKey: housingData.reasons.cured,
      });
    const placeId =
      c.households.get(row.householdId)?.placeId ??
      countedHousehold(c, row.householdId)?.placeId;
    const counsel = placeId ? payCounsel(api, caseId, placeId) : undefined;
    put(counsel ?? {});
    if (counsel && counsel.counselOwedMinor > 0)
      store(api).table("counselOwed").put({
        id: counsel.counselPaymentId,
        caseId,
        householdId: row.householdId,
        payerId: counsel.counselPayerId,
        providerId: counsel.counselProviderId,
        owedMinor: counsel.counselOwedMinor,
        lawId: counsel.counselLawId,
        since: c.date,
      });
    const plan =
      counsel?.counselPaidMinor ===
      api.parameter("housingCounselCostPerCaseMinor")
        ? counselPlan(api, row.householdId, owed)
        : undefined;
    if (counsel?.counselLawId) {
      // The statute reached this household at its hearing (full or counted, times the households it stands for), and the government that paid for the lawyer.
      const weight = row.counted ? countedCaseWeight(api, row.householdId) : 1;
      const what = plan ? "hearing-settled" : "hearing-with-lawyer";
      lawApplied(api, {
        key: RIGHT_TO_COUNSEL,
        lawId: counsel.counselLawId,
        targetId: row.householdId,
        target: row.counted ? "group" : "household",
        count: weight,
        engine: "housing",
        what,
        amountMinor: counsel.counselCostMinor,
      });
      lawApplied(api, {
        key: RIGHT_TO_COUNSEL,
        lawId: counsel.counselLawId,
        targetId: counsel.counselPayerId!,
        target: "government",
        engine: "housing",
        what: "counsel-funded",
        amountMinor: -counsel.counselCostMinor,
      });
    }
    if (!plan) return judge(api, caseId, owed);
    put({
      ...counsel,
      stage: "settled",
      settledAt: c.date,
      owedAtSettlementMinor: owed,
      planInstallmentMinor: plan.installmentMinor,
      planMonths: plan.months,
      planPaymentsMade: 0,
      reasonKey: housingData.reasons.settled,
    });
    schedule(
      api,
      `plan:${caseId}:1`,
      addDays(makeIsoDate(c.date), daysPerMonth(api)),
      "housing-plan-payment",
      caseId,
    );
  } else if (kind === "housing-plan-payment") {
    const due = Math.min(owed, Number(row.planInstallmentMinor));
    const paid = due > 0 ? payCaseArrears(due) : 0;
    const left = row.counted
      ? countedOwed(api, row.householdId, Number(row.owedAtNoticeMinor))
      : c.finance.contracts.get(row.leaseId)!.arrearsMinor;
    if (left <= 0)
      return put({
        open: false,
        stage: "plan-paid",
        closedAt: c.date,
        reasonKey: housingData.reasons.planPaid,
      });
    // A missed installment sends the case back to the court for judgment.
    if (paid < due)
      return judge(api, caseId, left, housingData.reasons.planMissed);
    const made = Number(row.planPaymentsMade ?? 0) + 1;
    put({ planPaymentsMade: made });
    schedule(
      api,
      `plan:${caseId}:${made + 1}`,
      addDays(makeIsoDate(c.date), daysPerMonth(api)),
      "housing-plan-payment",
      caseId,
    );
  } else if (kind === "housing-removal") remove(api, caseId, owed);
}

function daysPerMonth(api: CoreAPI): number {
  return Math.round(
    api.parameter("jobsDaysPerYear") / api.parameter("macroMonthsPerYear"),
  );
}

/** A town's typical monthly rent alone: `townFigures`' rent, without reading home values and pay. */
function townRentMinor(api: CoreAPI, placeId: string): number {
  const place = { rents: [] as number[], renters: 0 };
  collectRents(api, new Map([[placeId, place]]));
  return median(place.rents);
}

export interface TownHousingFigures {
  homeValueMinor: number;
  rentMinor: number;
  monthlyPayMinor: number;
  renters: number;
}

/**
 * Steps each place's home price level once a month (housing-price-level.ts):
 * the town's pay, the macro month's 30-year rate, the month's buyers against
 * homes offered over the homes owned, and the web's factor on home values.
 */
function stepPriceLevels(api: CoreAPI): void {
  const c = core(api);
  const places = new Set(
    (
      store(api).table("stock").rows() as unknown as {
        placeId: string;
        priceScaleMinor?: number;
      }[]
    )
      .filter((row) => row.priceScaleMinor !== undefined)
      .map((row) => row.placeId),
  );
  if (!places.size) return;
  const pay = townPayByPlace(api, places);
  // Homes owned in each place, a counted household by its weight.
  const owned = new Map<string, number>();
  const residents = residentsRuntime(c);
  for (const row of store(api).table("dwellings").rows() as unknown as {
    householdId: string;
    tenure: string;
  }[]) {
    if (row.tenure !== "own") continue;
    const full = c.households.get(row.householdId);
    const counted = full ? undefined : countedHousehold(c, row.householdId);
    const placeId = full?.placeId ?? counted?.placeId;
    if (!placeId || !places.has(placeId)) continue;
    owned.set(
      placeId,
      (owned.get(placeId) ?? 0) +
        (counted ? residents!.store.weightOf(counted) : 1),
    );
  }
  const month = c.date.slice(0, "YYYY-MM".length);
  const macroMonth = latestMacroMonth(api);
  const p = (key: string) => api.parameter(key);
  const opened =
    (
      store(api).table("state").get("housing:state") as
        { openedAt: string } | undefined
    )?.openedAt ?? c.date;
  const before = economyMonthBefore(
    month,
    { startedAt: opened, seed: c.seed },
    p,
  );
  for (const placeId of places) {
    const web = webReach(api, placeId, HOME_VALUE_MEASURE);
    stepPriceLevel(api, placeId, {
      month,
      townPayMinor: pay.get(placeId) ?? 0,
      economyPay: macroMonth?.hourlyEarnings ?? before.pay,
      ratePct: macroMonth?.mortgage30Pct ?? before.ratePct,
      rateRecordId: macroMonth?.id ?? null,
      owned: owned.get(placeId) ?? 0,
      webFactor: web.factor,
      webRecordId: web.recordId,
    });
  }
}

/** A town's typical home value, monthly rent and monthly pay today, and its renters. */
export function townFigures(api: CoreAPI, placeId: string): TownHousingFigures {
  return townFiguresByPlace(api, new Set([placeId])).get(placeId)!;
}

/** What the law allows builders here (OPUS-GOV's handlers): apartments' land share, inclusionary set-aside, all-electric code, farmland protection. */
export function setHousingZoning(
  api: CoreAPI,
  placeId: string,
  change: Partial<Zoning>,
): void {
  setZoning(store(api).table("stock"), placeId, change);
}

/** Each town's builders for the month, and what's finished. */
function build(api: CoreAPI): void {
  const c = core(api);
  for (const landlord of c.organizations.values()) {
    if (!landlord.id.startsWith("organization:landlord:")) continue;
    if (
      c.modules.has(LAWS_MODULE_ID) &&
      landlord.placeId === lawChain(api).townPlaceId
    ) {
      // By-right multifamily zoning reaches the builders through the outcome web's factor on large buildings (housing-construction.ts); its row is the one the decision is recorded under.
      const multifamily = lawInForce(
        api,
        "us-policy-positions:housing-land-use.allow-multifamily-in-single-family-zones",
      );
      const inclusionary = lawInForce(
        api,
        "us-policy-positions:housing-land-use.inclusionary-requirement",
      );
      const electric = lawInForce(
        api,
        "us-policy-positions:environment-energy.ban-new-gas-hookups",
      );
      const farmland = lawInForce(
        api,
        "us-policy-positions:agriculture-natural-resources.protect-farmland-from-development",
      );
      // The set-aside allocation for counted households stays registered.
      if (inclusionary.value === 1)
        api.stopgap("SG-GOV-REACH-A-affordable-units");
      // The builders' decision records whom each law governed (housing-construction.ts).
      const governing = (law: typeof multifamily) =>
        law.value === 1 && law.governing ? law.governing.id : undefined;
      const lawIds = {
        ...(governing(multifamily)
          ? { multifamily: governing(multifamily) }
          : {}),
        ...(governing(inclusionary)
          ? { inclusionary: governing(inclusionary) }
          : {}),
        ...(governing(electric) ? { allElectric: governing(electric) } : {}),
        ...(governing(farmland) ? { farmland: governing(farmland) } : {}),
      };
      setZoning(store(api).table("stock"), landlord.placeId, {
        inclusionaryShare:
          inclusionary.value === 1
            ? lawParameters.parameters.inclusionaryAffordableShare.value
            : 0,
        allElectric: electric.value === 1,
        farmlandProtected: farmland.value === 1,
        lawIds,
      });
    }
    const town = townFigures(api, landlord.placeId);
    if (!town.homeValueMinor || !town.rentMinor) continue;
    // Builders weigh cost against the economy's price level; with the
    // economy running and no month kept yet, they wait for its first.
    const prices = macroPrices(api);
    const priceLevel = prices ? prices(c.date) : 1;
    if (priceLevel === undefined) continue;
    buildMonth(
      api,
      {
        stock: store(api).table("stock"),
        projects: store(api).table("projects"),
      },
      {
        placeId: landlord.placeId,
        usps: housingPlace(api, landlord.placeId).usps,
        landlordId: landlord.id,
        backfill: !(
          store(api).table("stock").get(`stock:${landlord.placeId}`) as
            { backfilled?: boolean } | undefined
        )?.backfilled,
        homeValueMinor: town.homeValueMinor,
        rentMinor: town.rentMinor,
        priceLevel,
        medianMonthlyPayMinor: town.monthlyPayMinor,
        source: {
          tag: "ESTIMATED",
          asOf: c.date,
          citation: housingData.source.citation,
          estimatedFrom:
            "A month's share of a new home's construction cost, from Census and NAHB 2024 cost figures.",
        },
      },
      (project) => finish(api, project),
    );
  }
}

/** A finished project publishes its units; household matching assigns occupancy afterward. */
function finish(api: CoreAPI, project: ProjectRow): void {
  const c = core(api);
  api.emit({
    id: `event:housing.completed:${project.id}`,
    date: c.date,
    kind: "housing.completed",
    personIds: [],
    placeId: project.placeId,
    source: {
      tag: "ESTIMATED",
      asOf: c.date,
      citation: housingData.source.citation,
      estimatedFrom: `${project.units} new ${project.kind === "multi" ? "apartments" : "house"} finished, started ${project.startedAt}${project.affordableUnits ? `, ${project.affordableUnits} set aside below market` : ""}.`,
    },
    publicRecord: true,
    topic: project.builderId,
    facts: {
      kind: project.kind,
      units: String(project.units),
      affordableUnits: String(project.affordableUnits),
    },
  });
}

/** Right to counsel in eviction where the law gives it, by place; OPUS-GOV's policy handler sets it from the law in force. */
export function setRightToCounsel(
  api: CoreAPI,
  placeId: string,
  inForce: boolean,
  /** The government that pays the tenants' lawyers (the city's treasury). */
  fundedById?: string,
): void {
  store(api)
    .table("counsel")
    .put({ id: placeId, inForce, ...(fundedById ? { fundedById } : {}) });
}

const RIGHT_TO_COUNSEL =
  "us-policy-positions:housing-land-use.right-to-counsel-in-eviction";

/** The households a counted household stands for. */
function countedCaseWeight(api: CoreAPI, householdId: string): number {
  const rt = residentsRuntime(core(api));
  const ix = rt?.store.householdOf.get(householdId);
  return rt && ix !== undefined
    ? rt.store.weightOf(rt.store.households[ix]!)
    : 1;
}

/** The funding government pays the legal services provider for the case, through the ledger. */
function payCounsel(api: CoreAPI, caseId: string, caseSite: string) {
  const c = core(api);
  // A counted household's place is the town's counted tier (`counted:<town>`); its case is the town's like a full household's.
  const placeId = realPlaceOf(caseSite);
  const row = store(api).table("counsel").get(placeId) as
    { inForce?: boolean; fundedById?: string } | undefined;
  const statute =
    c.modules.has(LAWS_MODULE_ID) && placeId === lawChain(api).townPlaceId
      ? lawInForce(api, RIGHT_TO_COUNSEL)
      : undefined;
  const inForce = statute ? statute.value === 1 : row?.inForce;
  const payer =
    statute?.governing && c.modules.has(BUDGETS_MODULE_ID)
      ? governments(api).find((g) => g.id === statute.governing!.jurisdiction)
          ?.organizationId
      : row?.fundedById;
  if (!inForce || !payer) return;
  // stopgapId: SG-GOV-REACH-A-eviction-cases — the existing outside
  // provider still stands in for named legal services and a delivered notice.
  api.stopgap("SG-GOV-REACH-A-eviction-cases");
  const provider = townOutsideOf(c.organizations.values(), placeId);
  if (!provider) return;
  // The payment names the statute row it pays under, as a paycheck's tax line
  // names the law row it took.
  const paymentId = statute?.governing
    ? `counsel:${caseId}:${statute.governing.id}`
    : `counsel:${caseId}`;
  const paid = transferCash(
    api,
    paymentId,
    payer,
    provider.id,
    api.parameter("housingCounselCostPerCaseMinor"),
    {
      tag: "ESTIMATED",
      asOf: c.date,
      citation: statute?.governing?.id ?? housingData.source.citation,
      estimatedFrom: `A tenant's lawyer for ${caseId}, paid by the city at the program's average cost per case.`,
    },
  );
  const cost = api.parameter("housingCounselCostPerCaseMinor");
  return {
    counselLawId: statute?.governing?.id ?? null,
    counselPaymentId: paymentId,
    counselPaidMinor: paid,
    // What the statute made the paying government liable for, paid now or owed.
    counselCostMinor: cost,
    counselOwedMinor: Math.max(0, cost - paid),
    counselPayerId: payer,
    counselProviderId: provider.id,
  };
}

/**
 * A lawyer the paying treasury could not pay in full at the hearing is owed,
 * not dropped: the shortfall is kept as a debt of the statute's government to
 * the provider and paid, day by day, as cash arrives (even after a repeal: the
 * cost is already incurred). Each payment is a journal entry; the case keeps
 * what has been paid so far.
 */
function payCounselOwed(api: CoreAPI): void {
  const owedTable = store(api).table("counselOwed");
  if (!owedTable.size) return;
  const c = core(api);
  for (const row of owedTable.rows() as unknown as {
    id: string;
    caseId: string;
    payerId: string;
    providerId: string;
    owedMinor: number;
    lawId: string | null;
  }[]) {
    if (row.owedMinor <= 0) continue;
    const paymentId = `${row.id}:${c.date}`;
    const paid = transferCash(
      api,
      paymentId,
      row.payerId,
      row.providerId,
      row.owedMinor,
      {
        tag: "ESTIMATED",
        asOf: c.date,
        citation: row.lawId ?? housingData.source.citation,
        estimatedFrom: `A tenant's lawyer for ${row.caseId}, owed by the city at the program's average cost per case and paid as its cash arrived.`,
      },
    );
    if (paid <= 0) continue;
    const left = row.owedMinor - paid;
    owedTable.put({
      ...row,
      owedMinor: left,
      lastPaymentId: paymentId,
      paidLaterMinor:
        Number((row as { paidLaterMinor?: number }).paidLaterMinor ?? 0) + paid,
    } as never);
    const kept = store(api).table("cases").get(row.caseId) as unknown as
      { counselPaidMinor?: number; counselOwedMinor?: number } | undefined;
    if (kept)
      store(api)
        .table("cases")
        .put({
          ...kept,
          counselPaidMinor: (kept.counselPaidMinor ?? 0) + paid,
          counselOwedMinor: left,
        } as never);
  }
}

/**
 * With a lawyer, a tenant who owes rent settles for monthly installments on
 * the arrears the household's pay can carry, instead of a judgment. Nothing
 * when there's no right to counsel here, or the household's pay can't clear
 * the arrears within the longest plan.
 */
function counselPlan(
  api: CoreAPI,
  householdId: string,
  owed: number,
): { installmentMinor: number; months: number } | undefined {
  const c = core(api);
  const household = c.households.get(householdId);
  const counted = countedHousehold(c, householdId);
  if (!household && !counted) return undefined;
  let daily = 0;
  for (const id of household?.memberIds ?? []) {
    const job = c.jobs.get(c.people.get(id)?.jobId ?? "");
    if (job && job.endsAt === undefined) daily += job.wageDailyMinor;
  }
  for (const job of counted?.jobs ?? []) {
    const current = residentsRuntime(c)?.jobs.get(job.id);
    if (current && current.endsAt === undefined)
      daily += current.wageDailyMinor;
  }
  const affordable =
    daily * daysPerMonth(api) * api.parameter("housingCounselPlanShareOfPay");
  if (!(affordable > 0)) return undefined;
  const months = Math.ceil(owed / affordable);
  if (months > api.parameter("housingCounselPlanMaxMonths")) return undefined;
  return { installmentMinor: Math.ceil(owed / months), months };
}

/** Judgment for possession: removal after the state's stay. */
function judge(
  api: CoreAPI,
  caseId: string,
  owed: number,
  reasonKey: string = housingData.reasons.judgment,
): void {
  const c = core(api);
  const row = store(api).table("cases").get(caseId) as unknown as {
    id: string;
    law: Steps;
    [key: string]: unknown;
  };
  // A step the statute gives no days to falls on the next day: the court acts after today's business.
  const removalAt = addDays(makeIsoDate(c.date), Math.max(1, row.law.stayDays));
  store(api)
    .table("cases")
    .put({
      ...row,
      stage: "judgment",
      judgmentAt: c.date,
      removalAt,
      owedAtJudgmentMinor: owed,
      reasonKey,
    });
  schedule(api, `removal:${caseId}`, removalAt, "housing-removal", caseId);
}

/** The household leaves on the removal date; the lease ends and the eviction is a public record. */
function remove(api: CoreAPI, caseId: string, owed: number): void {
  const c = core(api);
  const row = store(api).table("cases").get(caseId) as unknown as {
    id: string;
    leaseId: string;
    householdId: string;
    landlordId: string;
    law: Steps;
    [key: string]: unknown;
  };
  // A counted household's rent ends and it stays counted without a home; a full household's lease ends.
  if (row.counted) removeCountedHousehold(api, row.householdId, owed);
  else api.endStandingContract(row.leaseId);
  store(api)
    .table("cases")
    .put({
      ...row,
      open: false,
      stage: "removed",
      removedAt: c.date,
      reasonKey: housingData.reasons.removal,
      owedAtRemovalMinor: owed,
    });
  store(api)
    .table("dwellings")
    .put(
      formerHome(
        store(api)
          .table("dwellings")
          .get(`dwelling:${row.householdId}`) as Parameters<
          typeof formerHome
        >[0],
        {
          householdId: row.householdId,
          tenure: "removed",
          basis: "eviction",
          date: c.date,
        },
      ) as unknown as ModuleRow,
    );
  // The household as the housing rules read it: the live counted record
  // where there is one (a household returned to the counts keeps its full
  // record, and its people their husk records), else the full one. Its place
  // is that record's. The event names every member with a record: a person
  // record, or a husk (a relative a full person knows, kept until met), as a
  // counted death names its own (births-counted `notifyCountedDeaths`), so the
  // full people who follow that relative read it. Members still counted are
  // named by its facts too (`countedFacts`), each a subject, as a status
  // change names them (`setStatus`). The full people who list a counted
  // member as family witness it on the day, as they do a counted death.
  const countedStore = residentsRuntime(c)?.store;
  const counted = countedStore?.liveHousehold(row.householdId);
  const household = counted ? undefined : c.households.get(row.householdId);
  const memberIds = counted
    ? countedStore!.memberIdsOf(counted)
    : (household?.memberIds ?? []);
  const evicted = new Set(memberIds);
  const witnessIds = [
    ...new Set(
      memberIds
        .filter((id) => c.husks.has(id))
        .flatMap((id) => fullRelativesOf(api, id)),
    ),
  ].filter((id) => !evicted.has(id));
  api.emit({
    id: `event:housing.eviction:${caseId}`,
    date: c.date,
    kind: "housing.eviction",
    personIds: memberIds.filter((id) => c.people.has(id) || c.husks.has(id)),
    ...(witnessIds.length ? { witnessIds } : {}),
    placeId:
      counted?.placeId ??
      household?.placeId ??
      c.organizations.get(row.landlordId)?.placeId ??
      "",
    // The case is the eviction's record, for the grievance it causes.
    facts: {
      caseId,
      ...(counted
        ? countedFacts(
            counted.id,
            memberIds.filter((id) => !c.people.has(id)),
          )
        : {}),
    },
    source: {
      tag: "ESTIMATED",
      asOf: c.date,
      citation: String(row.law.statute ?? housingData.source.citation),
      estimatedFrom: `Removal after ${row.leaseId}'s rent went unpaid, through notice, filing, hearing and judgment.`,
    },
    publicRecord: true,
    topic: row.landlordId,
    // Losing the home is a life change (Holmes and Rahe, foreclosure, 30
    // units); each member's appraisal scales it by their own traits.
    ...severityImpulse(api, DEFAULT_HEALTH_DATA.evictionSeverity),
  });
  // Where they go: a relative with room, a shelter bed, else the street.
  placeRemovedHousehold(api, {
    householdId: row.householdId,
    caseId,
    counted: Boolean(row.counted),
    usps: householdSteps(api, row.householdId)?.usps ?? "",
  });
}

/**
 * A household behind on rent settles part of what it owes: the cash its
 * members hold beyond a month of what living costs them besides the home
 * (never less than the everyday basket), times how far their traits lean
 * toward settling what is owed over letting it lapse (a sliding scale, no
 * fixed share). It runs each month for every full household with rent owed,
 * and once when a counted household behind is filled in (its group's arrears
 * become the lease's). What it does not settle stays on the lease and goes to
 * the cure deadline as any household's arrears do.
 */
function settleArrears(
  api: CoreAPI,
  leaseId: string,
  entry: string,
): {
  paidMinor: number;
  read: {
    cashMinor: number;
    livingMonthMinor: number;
    keptMinor: number;
    willingness: number;
    owedMinor: number;
  };
} {
  const c = core(api);
  const lease = c.finance.contracts.get(leaseId)!;
  const members = lease.payerIds
    .map((id) => c.people.get(id))
    .filter((row): row is NonNullable<typeof row> => row !== undefined);
  const cashMinor = members.reduce((sum, row) => sum + row.liquidMinor, 0);
  const livingMonthMinor = Math.round(
    (members.reduce((sum, row) => sum + row.livingCostDailyMinor, 0) *
      api.parameter("jobsDaysPerYear")) /
      api.parameter("macroMonthsPerYear"),
  );
  const lean = members.length
    ? members.reduce(
        (sum, row) =>
          sum +
          decisionLean(
            c,
            row,
            "housing.settle-arrears",
            "housing-settle-owed",
            "housing-let-lapse",
          ),
        0,
      ) / members.length
    : api.parameter("zero");
  const willingness = (api.parameter("one") + lean) / 2;
  const owedMinor = lease.arrearsMinor;
  // Shelter is paid once (housing-shelter): what the household keeps back is
  // a month of what living costs beyond the home it owes for, never less
  // than a month of the everyday basket for its size. Keeping back the whole
  // month, rent and all, left a household that held what it owed paying none.
  const basketMonthMinor = Math.round(
    (householdDailyCostMinor({
      seed: c.seed,
      startedAt: c.startedAt,
      size: Math.max(members.length, api.parameter("one")),
      rent: null,
      parameter: (key) => api.parameter(key),
    }) *
      api.parameter("jobsDaysPerYear")) /
      api.parameter("macroMonthsPerYear"),
  );
  const keptMinor = Math.max(
    basketMonthMinor,
    livingMonthMinor -
      Math.round(lease.amountMinor / Math.max(lease.periodMonths, 1)),
  );
  const spare = Math.max(0, cashMinor - keptMinor);
  const paidMinor =
    owedMinor > 0
      ? payArrears(
          api,
          leaseId,
          Math.min(owedMinor, Math.round(spare * willingness)),
          entry,
        )
      : 0;
  return {
    paidMinor,
    read: { cashMinor, livingMonthMinor, keptMinor, willingness, owedMinor },
  };
}

/** The one opening writer, used before the first view and by worlds without history. */
export function openHousing(api: CoreAPI): void {
  if (store(api).table("state").get("housing:state")) return;
  if (!api.state.placeMetadata?.housingState) return;
  store(api)
    .table("state")
    .put({ id: "housing:state", openedAt: api.state.date });
  const homes = api.state.placeMetadata?.[DWELLINGS_KEY];
  const loans = new Map(
    (terms0(api) ?? []).map((row) => [row.householdId, row.holderId]),
  );
  for (const [householdId, tenure, amount, kind, institutionId] of homes
    ? (JSON.parse(homes) as [
        string,
        "own" | "rent" | "group",
        number,
        string?,
        string?,
      ][])
    : [])
    store(api)
      .table("dwellings")
      .put(
        tenure === "group"
          ? // A group-quarters room: the institution houses it, for no
            // rent or value of its own.
            {
              id: `dwelling:${householdId}`,
              householdId,
              tenure,
              kind: kind!,
              ...(institutionId ? { institutionId } : {}),
              since: api.state.date,
              basis: "opening",
            }
          : {
              id: `dwelling:${householdId}`,
              householdId,
              tenure,
              kind: kind ?? "house",
              ...(tenure === "own"
                ? {
                    valueMinor: amount,
                    loanHolderId: loans.get(householdId) ?? "",
                  }
                : { rentMinor: amount }),
              since: api.state.date,
              basis: "opening",
            },
      );
  const terms = api.state.placeMetadata?.[MORTGAGE_TERMS_KEY];
  for (const row of terms ? (JSON.parse(terms) as MortgageTerms[]) : [])
    store(api)
      .table("mortgages")
      .put({ id: `${MORTGAGE_PREFIX}${row.householdId}`, ...row });
  openMissingHomes(api);
  for (const landlord of api.state.organizations.values()) {
    if (!landlord.id.startsWith("organization:landlord:")) continue;
    const town = townFigures(api, landlord.placeId);
    openStock(
      store(api).table("stock"),
      landlord.placeId,
      town.renters,
      town.homeValueMinor,
      town.rentMinor,
      // None yet at the opening: the economy keeps its first month after it.
      macroPrices(api) ? (macroPrices(api)!(api.state.date) ?? 0) : 1,
    );
    // The place's home price level on day one: its own owners' typical home,
    // with this world's path walking the past back from it.
    openPriceLevel(api, landlord.placeId, {
      medianValueMinor: town.homeValueMinor,
      townPayMinor: town.monthlyPayMinor,
    });
  }
  scheduleReview(api);
  // This month's late-rent reviews still to come, and next month's.
  scheduleArrearsReviews(
    api,
    makeIsoDate(`${api.state.date.slice(0, "YYYY-MM".length)}-01`),
  );
  scheduleArrearsReviews(api, nextMonthFirst(api));
}

export const HOUSING_MODULE: PreStartModule = {
  id: HOUSING_MODULE_ID,
  preStart: {
    // Opening households and offices already exist when the history passes
    // run; the housing past runs after them, reading the economy's months and
    // the moves pass's records (src/core2/housing-past.ts).
    phase: "government",
    run(api, window, history) {
      openHousing(api);
      housingPast(
        api,
        window,
        history,
        JSON.parse(
          api.state.placeMetadata?.[HOME_BOUGHT_KEY] ?? "{}",
        ) as Record<string, number>,
      );
    },
    later: housingPastLater,
  },
  state: {
    schemaVersion: 1,
    tables: {
      state: {},
      cases: {
        indexes: {
          openByLease: { fields: ["leaseId", "open"] },
          byHousehold: { fields: ["householdId"] },
          byOpen: { fields: ["open"] },
        },
      },
      renewals: {},
      mortgages: {},
      purchases: {},
      settlements: {},
      dwellings: {},
      counsel: {},
      counselOwed: {},
      assessments: {},
      taxArrears: {},
      stock: {},
      projects: { indexes: { all: { fields: ["isProject"] } } },
      affordable: {},
      occupancy: { indexes: { byProject: { fields: ["projectId"] } } },
      moves: {},
      statuses: { indexes: { byPlace: { fields: ["placeId"] } } },
      shelterBeds: {},
      foreclosures: {
        indexes: { openByMortgage: { fields: ["mortgageId", "open"] } },
      },
      sales: {},
      statusByPerson: {},
    },
  },
  reasonProviders: {
    [BUY_PULL]: (_api, _actor, _offer, binding) => ({
      value: Number(binding.arguments!.value),
    }),
  },
  // A counted household's open eviction case follows its people when they are
  // filled in: the lease becomes the household's own, with the arrears the
  // group had run up, and the case is no longer a counted one.
  onFillIn(api, { householdId }) {
    const countedLease = `rent:${householdId}`;
    const lease = `lease:${householdId}`;
    if (!core(api).finance.contracts.get(lease)?.accruesArrears) return;
    for (const row of store(api)
      .table("cases")
      .query("openByLease", [countedLease, true]) as unknown as {
      id: string;
      noticeAt: string;
      owedAtNoticeMinor: number;
      [key: string]: unknown;
    }[]) {
      api.stopgap("SG-WORLD-housing-fill-in-arrears");
      api.carryStandingArrears(lease, row.owedAtNoticeMinor, row.noticeAt);
      // The household settles part of it now, from its own cash and traits:
      // what its members hold beyond a month's living, times how far their
      // traits lean toward settling what is owed over letting it lapse.
      const settled = settleArrears(api, lease, "arrears-fill-in");
      store(api)
        .table("cases")
        .put({
          ...row,
          leaseId: lease,
          counted: false,
          filledInOn: api.state.date,
          settledAtFillInMinor: settled.paidMinor,
          settledFrom: settled.read,
        });
    }
  },
  onCalendarWork(api, work) {
    clearPlayerHome(api);
    if (work.kind === "housing-review") {
      review(api);
      scheduleReview(api);
    } else if (work.kind === ARREARS_REVIEW) {
      reviewArrears(api, Number(work.key.split(":")[1]));
    } else if (work.kind === "housing-foreclosure-sale") {
      const caseId = work.sourceRecordIds[0]!;
      const removalAt = foreclosureSale(api, caseId);
      if (removalAt)
        schedule(
          api,
          `foreclosure-removal:${caseId}`,
          removalAt,
          "housing-foreclosure-removal",
          caseId,
        );
    } else if (work.kind === "housing-foreclosure-removal") {
      const caseId = work.sourceRecordIds[0]!;
      const row = store(api).table("foreclosures").get(caseId) as
        { householdId: string; counted?: boolean } | undefined;
      if (row && foreclosureRemoval(api, caseId))
        placeRemovedHousehold(api, {
          householdId: row.householdId,
          caseId,
          counted: Boolean(row.counted),
          usps: steps(api).usps,
        });
    } else step(api, work.sourceRecordIds[0]!, work.kind);
  },
  onDay(api) {
    clearPlayerHome(api);
    payCounselOwed(api);
    openHousing(api);
  },
};
