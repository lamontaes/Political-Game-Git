/**
 * The counted population moves from causes (one model, two tiers; owner,
 * Oct 14, 2026: "if California repealed its state income tax, people would
 * flood in"). Every state and territory holds its people at a coarse grain
 * (age bands, from its BEA population); the town and its neighbors hold
 * theirs as counted groups. Once a month every group weighs every other
 * place: the country tier's share of its age that leaves its state this
 * month, times what holds it (a home owned, children at home) and pushes it
 * (an eviction), its region's unemployment against its state's, and the
 * outcome web; the rest of its own state is one more destination, weighed
 * with the other states by size, draw and pull (the after-tax income each
 * offers in real terms, its unemployment against home's), so how many stay
 * in their state comes from the weighing, never a published share. Nothing
 * is rolled and nothing is scaled back to a published rate: the expected
 * movers accrue month by month and a whole household moves when one is
 * due, toward the place that pulled hardest. People arrive in the town the
 * same way from every other place, and from abroad as the tier's month
 * brings them, settling where work is open. The regional engine reads each
 * state's counts.
 */
import { taxIndexOf } from "../tax-index";
import { householdStatusRow } from "../housing-reads";
import { placeStateKey } from "../place-map";
import { createStableId, stableHash } from "../kernel/ids";
import moveRows from "../data/moves/parameters.json" with { type: "json" };
import regions from "../data/regional/regions.json" with { type: "json" };
import rppHousing from "../data/regional/rpp-housing.json" with { type: "json" };
import { withholdingFor } from "../budgets-treasury";
import { startingLawReader } from "../country-law";
import {
  COUNTRY_AGE_BANDS,
  countryAbroadArrivals,
  countryFlowsIn,
  countryStateMonth,
} from "./macro";
import { latestMacroMonthId } from "../macro-reads";
import { regionalLevel, regionalRegistered } from "./regional";
import type { LawInForceAnswer } from "../laws-in-force";
import { ageOn, type CountedHousehold } from "../counted-groups";
import { openingTemperaments } from "../opening-personality";
import { coreStateKeyOfPlaceholderId } from "../place-lookup";
import { groupQuartersStayOf } from "../gov-rules/place-population";
import { returnedMembersLeave } from "../returned-members-move";
import { isDemoted } from "../counted-groups";
import { LAWS_MODULE_ID, lawInForce, stateLawInForce } from "./laws";
import { webFactorFor, type Subject } from "../outcome-web-reach";
import {
  admitCountedHousehold,
  countedParameter,
  bringUnplacedPay,
  departCountedHousehold,
  householdIncome,
  residentsRuntime,
  townPlaceOf,
  type ResidentsRuntime,
} from "./residents";
import type { ResidentHouseholdRecord } from "../residents";
import type { ModuleRow } from "../module-data";
import { registerWorldMapPart } from "../snapshot";
import { coreAPI } from "../state";
import type { HistoryRow, HistorySource } from "../past";
import type {
  CoreAPI,
  CoreModule,
  CoreState,
  IsoDate,
  PersonId,
  PersonInput,
  PersonState,
  PlaceId,
  Source,
} from "../types";
import {
  COUNTED_MOVES_MODULE_ID,
  TABLE,
  countedMoves,
} from "../counted-moves-reads";
export { COUNTED_MOVES_MODULE_ID, countedMoves } from "../counted-moves-reads";
import { allCountryStates } from "../macro-reads";

/** The living members of a counted household who keep their own records: people returned to the counts earlier. */
function returnedMembersOf(
  core: CoreState,
  h: CountedHousehold,
): PersonState[] {
  const residents = residentsRuntime(core);
  if (!residents) return [];
  const out: PersonState[] = [];
  for (const m of residents.store.countedMembers(h)) {
    const person = core.people.get(residents.store.ids[m]! as PersonId);
    if (person?.alive && isDemoted(person)) out.push(person);
  }
  return out;
}

const PULLS_TABLE = "pulls";

/** Where newcomers from outside the country are from, in an arrival's key. */
const ABROAD = "abroad";
const COARSE = [
  ["under-18", "countedPeopleShareUnder18", ["30-34", "35-39", "40-44"]],
  ["18-29", "countedPeopleShare18to29", ["18-19", "20-24", "25-29"]],
  ["30-44", "countedPeopleShare30to44", ["30-34", "35-39", "40-44"]],
  ["45-64", "countedPeopleShare45to64", ["45-49", "50-54", "55-59", "60-64"]],
  ["65-plus", "countedPeopleShare65plus", ["65-69", "70-74", "75+"]],
] as const;

const STATES = (
  regions as unknown as {
    states: Record<
      string,
      {
        usps: string;
        perCapitaIncome: number | null;
        population: number;
      }
    >;
    nation: { perCapitaIncome: number };
  }
).states;
const MOVES = moveRows as unknown as Record<string, { value: number }>;
/** Each state's FIPS code by its USPS code, from the regional data. */
const FIPS_OF = new Map(
  Object.entries(STATES).map(([fips, row]) => [row.usps, fips] as const),
);

/** One state's or territory's people at the coarse grain. */
export interface CoarsePlace {
  readonly usps: string;
  readonly fips: string;
  /** People by coarse age band (fractional: counts at this grain are expected values). */
  people: number[];
}

/** A household that moved, with the pull that moved it. */
export interface MoveRecord {
  readonly id: string;
  readonly date: string;
  /** "discharged" is an institution letting a resident go on its own calendar (admitToRooms), not a household moving. */
  readonly direction: "out" | "in" | "discharged";
  readonly householdId: string;
  readonly groupId: string;
  readonly fromPlace: string;
  readonly toPlace: string;
  readonly people: number;
  /** What weighed toward the move, by cause: the yearly rate of leaving at the movers' age (lifeStage, or for a household of minors alone its group's yearly rate, groupRate); the web's factor, each hold (negative), the place's conditions (place) and the pull toward another state, in log units; from abroad, the tier's arrivals this month (fromAbroad). */
  readonly reasons: Readonly<Record<string, number>>;
  /** The records each reason read, by reason (dev mode's Trace opens them): the tier's state row for the rate, the region's and the state's month for the place, the states weighed highest for where. */
  readonly reads?: Readonly<Record<string, readonly string[]>>;
}

export interface Runtime {
  /** Each state's people this month, read from the country tier (the one holder), by coarse band. */
  states: Map<string, CoarsePlace>;
  /** Each state's movers this month by the tier's own rule: the share of each coarse band leaving for another state, and the share of its leavers each state takes. */
  flows: Map<string, { leaving: number[]; toShare: Map<string, number> }>;
  /** Each state's size times its draw (the tier's place constant, fitted once at the opening): its weight as a destination. */
  draw: Map<string, number>;
  /** The share of the town's state living outside its counted places, fixed when the engine opens: none where the counted places are the whole jurisdiction (Washington, D.C.). */
  restShare: number;
  townState: string;
  /** People due to leave, by group and destination state. */
  leave: Map<string, number>;
  /** People due to arrive this month, by origin state and coarse band, before they are shared among places. */
  arrive: Map<string, number>;
  /**
   * People due to arrive in each place, by origin and band (`origin|band`):
   * each place's share of every month's due, kept until households arrive.
   * A balance may go below zero, owed from then on, as departures' are.
   */
  arriveAt: Map<PlaceId, Map<string, number>>;
  /** The people each institution's rooms hold (place and type), seen the first month: its beds. */
  roomCapacity: Map<string, number>;
  /** Next in line on each institution type's waiting list (admitToRooms). */
  roomQueue: Map<string, number>;
  /** People each institution type owes a discharge to, carried month to month (admitToRooms). */
  roomOwed: Map<string, number>;
  /** Next room to be discharged in each institution type's turn (admitToRooms). */
  roomRelease: Map<string, number>;
  serial: number;
  /** After-tax real income by state and wage, for this month (cleared each month). */
  netCache: Map<string, number>;
  /** Each state's price level this month (nation = 100), read once from the country tier. */
  priceCache: Map<string, number>;
}
const runtimes = new WeakMap<CoreState, Runtime>();
registerWorldMapPart("core2-counted-moves", runtimes);
/** Each household's place in its group's order of leaving (a hash of the seed and its id), kept per world outside the saved runtime. */
const orderHashes = new WeakMap<
  CoreState,
  { seed: string; byId: Map<string, string> }
>();

/**
 * A state's price level (nation = 100) in this world now: the country tier's
 * own prices for the state (its opening level times how far its prices have
 * moved since) against the people-weighted mean of the states'. A world
 * without the national economy has no state prices of its own: the nation's.
 */
function priceLevel(api: CoreAPI, rt: Runtime, fips: string): number {
  if (!rt.priceCache.size) {
    const states = allCountryStates(api);
    const of = (state: (typeof states)[number]) =>
      state.priceLevel * state.prices;
    let people = 0,
      weighted = 0;
    for (const state of states) {
      const adults = state.cells.reduce((sum, cell) => sum + cell.people, 0);
      people += adults;
      weighted += of(state) * adults;
    }
    if (weighted > 0)
      for (const state of states)
        rt.priceCache.set(state.fips, (100 * of(state) * people) / weighted);
  }
  return rt.priceCache.get(fips) ?? 100;
}

/**
 * A state's price level for a renting household: the all-items level tilted
 * toward housing by what a renter spends on it over what every household does
 * (BEA's housing component of the regional price parities).
 */
function renterPriceLevel(api: CoreAPI, rt: Runtime, fips: string): number {
  const row = (
    rppHousing as unknown as {
      byFips: Record<string, { allItems: number; housing: number }>;
    }
  ).byFips[fips];
  const all = priceLevel(api, rt, fips);
  if (!row) return all;
  const tilt =
    countedParameter("countedMovesRenterHousingWeight") -
    (rppHousing as unknown as { housingWeight: number }).housingWeight;
  return all * Math.pow(row.housing / row.allItems, tilt);
}

/**
 * Yearly state income tax on wages in dollars: every state's law in force
 * (the laws module's answer for the town's state and for any other), taken as
 * the paycheck takes it (`withholdingFor`, as the country tier does in
 * country-law.ts): one rule for every place. A world without the laws module
 * reads the research's starting law through the same rule.
 */
function stateIncomeTax(
  api: CoreAPI,
  rt: Runtime,
  usps: string,
  wages: number,
): number {
  const core = api.state as CoreState;
  let answer: LawInForceAnswer;
  if (core.modules.has(LAWS_MODULE_ID))
    answer =
      usps === rt.townState
        ? lawInForce(api, "income-tax")
        : stateLawInForce(api, `US-${usps}`, "income-tax");
  // A world without the laws module reads the law it opened with by the
  // same rule, on today's date (never a table of its own).
  else
    answer = startingLawReader(
      core.seed,
      core.date,
      core.startedAt,
    )(`US-${usps}`, "income-tax");
  const lines = withholdingFor({
    paidMinor: Math.round(wages * 100),
    periodDays: 365,
    yearToDateMinor: 0,
    incomeTax: answer,
    // Only the income tax is weighed here: no payroll lines.
    socialSecurity: { ...answer, governing: null },
    medicare: { ...answer, governing: null },
    index: taxIndexOf(api),
  });
  let minor = 0;
  for (const line of lines)
    if (line.level === "state" && line.tax === "income") minor += line.minor;
  return minor / 100;
}

/** Each state's unemployment rate this month by USPS code, from the country tier's kept month (also read by the working lives elsewhere, src/core2/jobs-elsewhere.ts). */
export function stateUnemployment(api: CoreAPI): Map<string, number> {
  const out = new Map<string, number>();
  if (!api.state.modules.has("macro")) return out;
  const latest = latestMacroMonthId(api);
  if (!latest) return out;
  for (const state of allCountryStates(api)) {
    const row = countryStateMonth(api, state.fips, latest);
    if (row) out.set(state.usps, row.unemploymentPct);
  }
  return out;
}

/** After-tax real income at these wages in a state, kept for the month. */
function netIncome(
  api: CoreAPI,
  rt: Runtime,
  usps: string,
  wages: number,
  renter = false,
): number {
  const key = `${usps}|${wages}|${renter ? "rent" : "own"}`;
  let value = rt.netCache.get(key);
  if (value === undefined) {
    value =
      Math.max(1, wages - stateIncomeTax(api, rt, usps, wages)) /
      ((renter ? renterPriceLevel : priceLevel)(
        api,
        rt,
        FIPS_OF.get(usps) ?? "",
      ) /
        100);
    rt.netCache.set(key, value);
  }
  return value;
}

/** What draws a person with these wages from one state to another, by cause, in log units. */
export function pullBetween(
  api: CoreAPI,
  rt: Runtime,
  from: string,
  to: string,
  wages: number,
  jobless: ReadonlyMap<string, number>,
  renter = false,
): Record<string, number> {
  const income =
    countedParameter("countedMovesIncomeElasticity") *
    Math.log(
      netIncome(api, rt, to, wages, renter) /
        netIncome(api, rt, from, wages, renter),
    );
  const here = jobless.get(from),
    there = jobless.get(to);
  const jobs =
    here !== undefined && there !== undefined
      ? countedParameter("countedMovesUnemploymentPull") * (here - there)
      : 0;
  return { income, jobs };
}

const sum = (row: Record<string, number>) =>
  Object.values(row).reduce((n, v) => n + v, 0);

/**
 * The share of the town's state outside its counted places at the opening:
 * the state's people by the regional data less the counted people, none where
 * the counted places are the whole jurisdiction (Washington, D.C.).
 */
function openingRestShare(core: CoreState, townState: string): number {
  const residents = residentsRuntime(core);
  const row = Object.values(STATES).find((st) => st.usps === townState);
  if (!residents || !row?.population) return 1;
  const counted = countedPeople(residents);
  return Math.max(0, row.population - counted) / row.population;
}

/**
 * Each state's people and movers this month, read from the country tier
 * (country-tier design: the tier is the one holder of every state's
 * people). Nothing here is a count
 * of its own: the view is rebuilt from the tier each month, and a move of the
 * town's own households is part of the tier's own flows from its state. A
 * world whose economy does not run has no tier and so no moves.
 */
function viewStates(api: CoreAPI, rt: Runtime): void {
  const { states, flows } = countryFlowsIn(api);
  rt.states.clear();
  rt.flows.clear();
  rt.draw.clear();
  const adults = states.map((st) => st.cells.reduce((n, c) => n + c.people, 0));
  const total = adults.reduce((n, v) => n + v, 0) || 1;
  states.forEach((st, index) => {
    const people = COARSE.map(() => 0);
    people[0] = st.children;
    for (const cell of st.cells) people[cell.band + 1]! += cell.people;
    rt.states.set(st.usps, { usps: st.usps, fips: st.fips, people });
    const flow = flows[index];
    if (flow) {
      // A child moves with the household: the band's share is its adults' mean.
      const adultShare =
        flow.leavingByBand.reduce((n, v) => n + v, 0) /
        Math.max(1, COUNTRY_AGE_BANDS.length);
      rt.flows.set(st.usps, {
        leaving: [adultShare, ...flow.leavingByBand],
        toShare: new Map(
          states.map((to, d) => [to.usps, flow.toShare[d] ?? 0] as const),
        ),
      });
    }
    rt.draw.set(st.usps, (adults[index]! / total) * st.draw);
  });
}

export function runtimeOf(api: CoreAPI): Runtime | undefined {
  const core = api.state as CoreState;
  let rt = runtimes.get(core);
  if (rt) return rt;
  const town = townPlaceOf(core);
  const key = town ? placeStateKey(town) : undefined;
  if (!key) return undefined;
  rt = {
    states: new Map(),
    flows: new Map(),
    draw: new Map(),
    restShare: 1,
    townState: key.slice("US-".length),
    leave: new Map(),
    arrive: new Map(),
    arriveAt: new Map(),
    roomCapacity: new Map(),
    roomQueue: new Map(),
    roomOwed: new Map(),
    roomRelease: new Map(),
    serial: 0,
    netCache: new Map(),
    priceCache: new Map(),
  };
  viewStates(api, rt);
  rt.restShare = openingRestShare(core, rt.townState);
  runtimes.set(core, rt);
  return rt;
}

/** A household's counted members' ages on a date, in member order. */
function agesOf(
  residents: ResidentsRuntime,
  h: CountedHousehold,
  date: string,
): number[] {
  const store = residents.store;
  return store.countedMembers(h).map((m) => ageOn(store.born[m]!, date));
}

/** What holds a household in place (log units): a home owned, children at home. */
function holdOf(
  residents: ResidentsRuntime,
  h: CountedHousehold,
  date: string,
  adultAge: number,
  /** Its members' ages on the date, when the caller has them (`agesOf`). */
  ages?: readonly number[],
): number {
  return sum(holdsOf(residents, h, date, adultAge, ages));
}

/** What holds a counted household where it lives, by cause: a home it owns, children at home. */
function holdsOf(
  residents: ResidentsRuntime,
  h: CountedHousehold,
  date: string,
  adultAge: number,
  ages: readonly number[] = agesOf(residents, h, date),
): Record<string, number> {
  const holds: Record<string, number> = {};
  // A household without a home (removed by an eviction or a foreclosure) has
  // no owned home to hold it, as a renter has none.
  if (h.tenure === "mortgage" || h.tenure === "other")
    holds.owner = MOVES.movesOwnerHold!.value;
  const children = ages.some((age) => age < adultAge);
  if (children) holds.children = MOVES.movesChildrenHold!.value;
  return holds;
}

/** The housing engine's module id (kept here so the moves engine does not import housing). */
/** How the housing engine's eviction case ids begin (`eviction:<lease>:<date>`). */
const EVICTION_CASE_PREFIX = "eviction:";

/**
 * What pushes a counted household toward leaving, by cause (log units): an
 * eviction's push while the eviction leaves it without a home (the housing
 * engine's status row names the case), the same parameter a full person's
 * pull takes once on the day from a housing.eviction (moves.ts EVENT_PULLS).
 * A foreclosure records no eviction, so a household it removed takes no
 * push, as a full owner takes none. Here the push raises the household's
 * rate of leaving for as long as it is without a home.
 */
function pushesOf(api: CoreAPI, h: CountedHousehold): Record<string, number> {
  if (h.tenure !== "none") return {};
  const status = householdStatusRow(api, h.id);
  if (!status?.caseId?.startsWith(EVICTION_CASE_PREFIX)) return {};
  // stopgapId: SG-WORLD-counted-evicted-push-rate
  return { evicted: MOVES.movesEvictedPull!.value };
}

/**
 * A move's causes on the same keys a full person's departure records: the
 * yearly rate of leaving at the movers' age (lifeStage; for a household of
 * minors alone, its group's yearly rate, groupRate), the outcome web's
 * factor on leaving (web, in log units), each hold against it (hold:...),
 * and the pull toward another state (income, jobs).
 */
function causesOf(
  rate: number,
  web: number,
  holds: Readonly<Record<string, number>>,
  pull: Readonly<Record<string, number>>,
  /** The group's yearly rate, for a household that had no adult to weigh. */
  groupRate?: number,
): Record<string, number> {
  return {
    ...(groupRate === undefined ? { lifeStage: rate } : { groupRate }),
    ...(web !== 1 ? { web: Math.log(web) } : {}),
    ...Object.fromEntries(
      Object.entries(holds).map(([key, value]) => [`hold:${key}`, -value]),
    ),
    ...pull,
  };
}

/** A counted household's head's age and wages per adult (the pull is read for them). */
function headOf(
  residents: ResidentsRuntime,
  h: CountedHousehold,
  date: string,
  adultAge: number,
  ages: readonly number[] = agesOf(residents, h, date),
): { age: number; wages: number; adults: number } {
  let age = 0,
    adults = 0;
  for (const a of ages) {
    age = Math.max(age, a);
    if (a >= adultAge) adults++;
  }
  return {
    age,
    adults,
    wages: householdIncome(residents, h) / 100 / Math.max(1, adults),
  };
}

/** The state a counted place lies in: a town's or county's record names it, and a state-level place's id is the state's own. */
export const stateOfCountedPlace = (placeId: string) =>
  (placeStateKey(placeId) ?? coreStateKeyOfPlaceholderId(placeId))?.slice(
    "US-".length,
  );
/**
 * The state a counted household lives in. The town's counted households keep
 * the place id of their governing unit, which the place lookup may not know
 * (a consolidated town, a balance); they are the town's people, in its state.
 */
const homeStateOf = (rt: Pick<Runtime, "townState">, placeId: string) =>
  stateOfCountedPlace(placeId) ?? rt.townState;

/**
 * The state a household of the world's places lives in, by the same rule as
 * homeStateOf: its place's state, else the town's (the place id of the
 * town's governing unit, which the lookup may not know).
 */
export function householdStateOf(
  core: CoreState,
  placeId: string,
): string | undefined {
  const town = townPlaceOf(core);
  return (
    stateOfCountedPlace(placeId) ??
    (town ? stateOfCountedPlace(town) : undefined)
  );
}

/**
 * Where movers from a home state go: each other state's share of those who
 * leave the state and its pull (in the list's order, none for home), the
 * rest of the home state as one more destination (`near`: movers within it
 * for each one leaving it), and the three weighed highest (`top`, the rest
 * of the home state among them by its own key).
 */
interface DestinationWeighing {
  rows: ({
    share: number;
    exp: number;
    causes: [string, number][];
  } | null)[];
  near: number;
  top: string[];
}

/**
 * The one destination weighing: each other state by its size times its draw
 * (`attractOf`, the tier's place constant fitted once at the opening) times
 * its pull, and the rest of the home state by its own size and draw (none
 * where the counted places are the whole jurisdiction: `remainder`) times
 * the near-home strength. In-state moves come out of this weighing, never a
 * published share.
 */
function weighDestinations(
  states: readonly string[],
  home: string,
  pullTo: (to: string) => Record<string, number>,
  attractOf: (usps: string) => number,
  remainder: number,
): DestinationWeighing {
  const parts = new Map(
    states.filter((to) => to !== home).map((to) => [to, pullTo(to)] as const),
  );
  let norm = 0;
  for (const [to, row] of parts) norm += attractOf(to) * Math.exp(sum(row));
  const rows = states.map((to) => {
    const row = parts.get(to);
    if (!row) return null;
    return {
      share: norm > 0 ? attractOf(to) / norm : 0,
      exp: Math.exp(sum(row)),
      causes: Object.entries(row),
    };
  });
  const near =
    norm > 0
      ? (attractOf(home) * remainder * Math.exp(nearHomePull())) / norm
      : 0;
  const top = [
    [home, near] as const,
    ...states.flatMap((to, i) =>
      rows[i] ? [[to, rows[i]!.share * rows[i]!.exp] as const] : [],
    ),
  ]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, 3)
    .map(([usps]) => usps);
  return { rows, near, top };
}

/** Each world's weighings for full people this month (`destinationWeights`), by home, wage step and tenure. */
const weighings = new WeakMap<
  CoreState,
  { date: string; byKey: Map<string, DestinationWeighing> }
>();

function weighingFor(
  api: CoreAPI,
  rt: Runtime,
  home: string,
  wages: number,
  renter: boolean,
): DestinationWeighing {
  const core = api.state as CoreState;
  const month = core.date.slice(0, 7);
  let held = weighings.get(core);
  if (!held || held.date !== month) {
    held = { date: month, byKey: new Map() };
    weighings.set(core, held);
  }
  const step = Math.round(wages / 1000) * 1000;
  const key = `${home}|${step}|${renter ? "rent" : "own"}`;
  let row = held.byKey.get(key);
  if (!row) {
    const jobless = stateUnemployment(api);
    row = weighDestinations(
      [...rt.states.keys()],
      home,
      (to) => pullBetween(api, rt, home, to, step, jobless, renter),
      (usps) => rt.draw.get(usps) ?? 0,
      home === rt.townState ? rt.restShare : 1,
    );
    held.byKey.set(key, row);
  }
  return row;
}

/**
 * A full person's yearly rate of leaving their county by the counted tier's
 * own rule (one leaving rule for both tiers): their home state's rate at
 * their age from the country tier, for another state and, on top, for the
 * rest of their state by the destination weighing at their wages and tenure.
 * Their own scale, holds, pushes, place and web are the caller's (moves.ts). None where no
 * tier runs (a world without the economy).
 */
export function countedLeavingRate(
  api: CoreAPI,
  placeId: string,
  age: number,
  wages: number,
  renter: boolean,
): { rate: number; reads: string[] } | undefined {
  const core = api.state as CoreState;
  if (!core.modules.has(COUNTED_MOVES_MODULE_ID)) return undefined;
  const rt = runtimeOf(api);
  if (!rt || !rt.flows.size) return undefined;
  const home = homeStateOf(rt, placeId);
  if (!rt.flows.has(home)) return undefined;
  const band = coarseIndex(age, api.parameter("votingAge"));
  const near = weighingFor(api, rt, home, wages, renter).near;
  return {
    rate: yearlyRate(rt, home, band) * (1 + near),
    reads: [tierStateId(home)],
  };
}

/**
 * Where a full person leaving their county would go by the same weighing as
 * a counted household at their wages and tenure: every state, the rest of
 * their own among them, with its weight and its causes, highest first.
 * Empty where no tier runs.
 */
export function destinationWeights(
  api: CoreAPI,
  placeId: string,
  wages: number,
  renter: boolean,
): { usps: string; weight: number; causes: Record<string, number> }[] {
  const core = api.state as CoreState;
  if (!core.modules.has(COUNTED_MOVES_MODULE_ID)) return [];
  const rt = runtimeOf(api);
  if (!rt || !rt.states.size) return [];
  const home = homeStateOf(rt, placeId);
  if (!rt.states.has(home)) return [];
  const states = [...rt.states.keys()];
  const weighing = weighingFor(api, rt, home, wages, renter);
  return [
    {
      usps: home,
      weight: weighing.near,
      causes: { nearHome: nearHomePull() },
    },
    ...states.flatMap((usps, i) => {
      const row = weighing.rows[i];
      return row
        ? [
            {
              usps,
              weight: row.share * row.exp,
              causes: Object.fromEntries(row.causes),
            },
          ]
        : [];
    }),
  ].sort((a, b) => b.weight - a.weight || (a.usps < b.usps ? -1 : 1));
}

/** A state's tier row id (the macro engine's countryStates table), as a move's reads name it. */
const tierStateId = (usps: string) => `country-state:US-${usps}`;

/**
 * A place's own conditions on leaving: its region's unemployment against its
 * state's this month (the regional engine's month against the country
 * tier's), in points, and what that does to the rate of leaving on its log
 * scale (movesUnemploymentGapWeight). A region worse off than its state
 * speeds its people's leaving, sliding; one better off slows it. One rule
 * for both tiers (moves.ts reads it for full people). Neutral where either
 * month is missing (a world without the economy).
 */
export function placeLeavingConditions(
  api: CoreAPI,
  placeId: string,
): { factor: number; gap: number; reads: string[] } {
  const core = api.state as CoreState;
  const none = { factor: 1, gap: 0, reads: [] };
  if (!core.modules.has("macro") || !regionalRegistered(api)) return none;
  const region = regionalLevel(api, placeId);
  const state = region
    ? countryStateMonth(api, region.stateFips, region.month)
    : null;
  if (!region || !state) return none;
  const gap = region.unemploymentPct - state.unemploymentPct;
  return {
    factor: Math.exp(MOVES.movesUnemploymentGapWeight!.value * gap),
    gap,
    reads: [region.id, state.id],
  };
}

/**
 * What draws a newcomer to a place where work is open: its region's
 * unemployment against its state's, by the same strength as a state's pull
 * on a mover (countedMovesUnemploymentPull), in log units.
 */
const workPullOf = (gap: number) =>
  -countedParameter("countedMovesUnemploymentPull") * gap;

/**
 * How strongly the rest of a mover's own state draws against another state
 * of the same size and pull (log units): the one strength, fitted once
 * nationally, by which in-state moves come out of the destination weighing.
 */
const nearHomePull = () => countedParameter("countedMovesNearHomePull");

function month(api: CoreAPI): void {
  const core = api.state as CoreState;
  const residents = residentsRuntime(core);
  const rt = runtimeOf(api);
  if (!residents || !rt) return;
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  rt.netCache.clear();
  rt.priceCache.clear();
  // This month's states and movers, from the country tier.
  viewStates(api, rt);
  if (!rt.states.size) return;
  const jobless = stateUnemployment(api);
  const stateList = [...rt.states.values()];
  const store = residents.store;
  const source: Source = {
    tag: "ESTIMATED",
    asOf: date,
    citation:
      "Moves from causes: the country tier's leaving by age band and its arrivals from abroad; each household's holds and pushes; its region's unemployment against its state's; the rest of its state weighed as one more destination with every other state (size, draw, the state income tax in force through the laws engine, BEA regional price parities, unemployment).",
    estimatedFrom:
      "Each counted group's expected movers toward each place accrue monthly from its pull; a whole household moves when one is due.",
  };
  // Each place's conditions this month, read once.
  const conditions = new Map<
    PlaceId,
    ReturnType<typeof placeLeavingConditions>
  >();
  const conditionsAt = (placeId: PlaceId) => {
    let row = conditions.get(placeId);
    if (!row)
      conditions.set(placeId, (row = placeLeavingConditions(api, placeId)));
    return row;
  };
  // The one strength fitted once nationally: an unheld household's rate of
  // leaving over its state's average.
  const scale = countedParameter("countedMovesUnheldScale");

  // Each home state's yearly rate of leaving for another state at an age, by
  // the tier's own rule: the share of its band leaving this month, a year of
  // it. Moves within the state come on top, from the destination weighing.
  const rateAt = (home: string, age: number) =>
    yearlyRate(rt, home, coarseIndex(age, adultAge));
  const homeByPlace = new Map<PlaceId, string>();
  const homeOf = (placeId: PlaceId) => {
    let home = homeByPlace.get(placeId);
    if (home === undefined)
      homeByPlace.set(placeId, (home = homeStateOf(rt, placeId)));
    return home;
  };
  // Each group's keys in `rt.leave` toward every state, in `stateList` order.
  const stateIndex = new Map(stateList.map((s, i) => [s.usps, i]));
  const groupKeys = new Map<number, string[]>();
  const keysOf = (g: number) => {
    let keys = groupKeys.get(g);
    if (!keys) {
      const id = store.groups[g]!.id;
      keys = stateList.map((s) => `${id}|${s.usps}`);
      groupKeys.set(g, keys);
    }
    return keys;
  };
  const leaveKey = (g: number, usps: string) => {
    const i = stateIndex.get(usps);
    return i === undefined ? `${store.groups[g]!.id}|${usps}` : keysOf(g)[i]!;
  };

  // 1. Counted groups weigh every other state, and the rest of their own.
  const pullCache = new Map<string, Record<string, number>>();
  const pullFor = (from: string, to: string, wages: number, renter = false) => {
    const key = `${from}|${to}|${Math.round(wages / 1000)}|${renter ? "rent" : "own"}`;
    let row = pullCache.get(key);
    if (!row) {
      row = pullBetween(
        api,
        rt,
        from,
        to,
        Math.round(wages / 1000) * 1000,
        jobless,
        renter,
      );
      pullCache.set(key, row);
    }
    return row;
  };
  const webCache = new Map<string, number>();
  // What sets a household's leaving: each adult's own age sets their rate of
  // leaving (ACS), and the household goes as one, at its adults' average,
  // with its children. The outcome web's links land on it by its adults'
  // age, tenure, kind and income, as they land on a full person in town
  // (moves.ts): the same factors, once per kind of household this month.
  const leavingOf = (
    h: CountedHousehold,
    home: string,
    ages: readonly number[],
  ) => {
    let rates = 0,
      adultAges = 0,
      adults = 0;
    for (const age of ages)
      if (age >= adultAge) {
        rates += rateAt(home, age);
        adultAges += age;
        adults++;
      }
    const group = store.groups[h.group]!;
    // A household of minors alone has no adult to set a rate: the monthly
    // weighing skips it, and it leaves only as its group's due movers come
    // round to it (see `reasonsFor`).
    const age = adults ? Math.round(adultAges / adults) : 0;
    const webKey = `${h.placeId}|${h.group}|${age}`;
    let web = webCache.get(webKey);
    if (web === undefined) {
      // A household without a home weighs leaving as a renter does.
      const renting = h.tenure === "rent" || h.tenure === "none";
      const subject: Subject = {
        age,
        tenure: renting ? "rent" : "own",
        householdKind: group.kind,
        incomeFifth: group.incomeBand,
        work: group.work,
      };
      web =
        webFactorFor(api, h.placeId, "population.out-migration", subject) *
        (renting
          ? webFactorFor(api, h.placeId, "housing.renter-moves", subject)
          : 1);
      webCache.set(webKey, web);
    }
    return { rate: adults ? rates / adults : 0, web };
  };
  const groupPulls = new Map<
    number,
    {
      total: number;
      byCause: Record<string, number>;
      people: number;
      inState: number;
    }
  >();
  // Each household's people times its age's leaving rate and what holds it,
  // summed by group, home state and wage step: households alike in these
  // weigh the same places the same way.
  const alike = new Map<
    string,
    {
      group: number;
      home: string;
      wages: number;
      renter: boolean;
      weight: number;
      people: number;
    }
  >();
  // Each group's place (a group lives in one place).
  const placeOfGroup = new Map<number, PlaceId>();
  for (const h of store.liveHouseholds()) {
    // An institution admits and discharges its residents on its own calendar
    // (admitToRooms): nobody leaves group quarters by the households' leaving rates.
    if (h.tenure === "group") continue;
    const home = homeOf(h.placeId);
    if (!rt.states.has(home)) continue;
    // Real people: a record stands for as many households as its weight says.
    const people = store.weightedCount(h);
    if (!people) continue;
    const ages = agesOf(residents, h, date);
    const head = headOf(residents, h, date, adultAge, ages);
    if (head.adults === 0) continue;
    const { rate, web } = leavingOf(h, home, ages);
    const pushes = pushesOf(api, h);
    if (pushes.evicted !== undefined)
      api.stopgap("SG-WORLD-counted-evicted-push-rate");
    // Nothing scales a place back to a published rate: what holds and pushes
    // its households, and its own conditions, set how many leave.
    const weight =
      people *
      rate *
      scale *
      web *
      Math.exp(sum(pushes) - holdOf(residents, h, date, adultAge, ages)) *
      conditionsAt(h.placeId).factor;
    placeOfGroup.set(h.group, h.placeId);
    const wages = Math.round(head.wages / 1000) * 1000;
    // A household without a home weighs prices as a renter does.
    const renter = h.tenure === "rent" || h.tenure === "none";
    const key = `${h.group}|${home}|${wages}|${renter ? "rent" : "own"}`;
    const row = alike.get(key) ?? {
      group: h.group,
      home,
      wages,
      renter,
      weight: 0,
      people: 0,
    };
    row.weight += weight;
    row.people += people;
    alike.set(key, row);
  }
  // The share of a home state living outside the counted places: where the
  // counted places are the whole jurisdiction (Washington, D.C.) there is no
  // remainder to move to, and a leaver within the state lands in one of the
  // counted places again, so it is no departure. Where the remainder is the
  // whole state, the share is one and nothing changes.
  // Where people go: each state's size times its draw, the tier's place
  // constant fitted once at the opening, times the pull below.
  const attractOf = (usps: string) => rt.draw.get(usps) ?? 0;
  const remainderShare = (home: string) =>
    home === rt.townState ? rt.restShare : 1;
  // Each state's share of the movers out of a home state and its pull at a
  // wage step, in `stateList` order (none for home), and the rest of the home
  // state as one more destination (`near`, against the same other states),
  // worked out once.
  const destRows = new Map<string, DestinationWeighing>();
  const destRowsOf = (home: string, wages: number, renter: boolean) => {
    const key = `${home}|${wages}|${renter ? "rent" : "own"}`;
    let rows = destRows.get(key);
    if (!rows) {
      rows = weighDestinations(
        stateList.map((st) => st.usps),
        home,
        (to) => pullFor(home, to, wages, renter),
        attractOf,
        remainderShare(home),
      );
      destRows.set(key, rows);
    }
    return rows;
  };
  for (const row of alike.values()) {
    const keys = keysOf(row.group);
    const summary = groupPulls.get(row.group) ?? {
      total: 0,
      byCause: {},
      people: 0,
      inState: 0,
    };
    summary.people += row.people;
    // Out of state: each state by its people and its pull.
    const weighing = destRowsOf(row.home, row.wages, row.renter);
    const dests = weighing.rows;
    for (let i = 0; i < dests.length; i++) {
      const d = dests[i];
      if (!d) continue;
      const due = (row.weight * d.share * d.exp) / 12;
      const key = keys[i]!;
      rt.leave.set(key, (rt.leave.get(key) ?? 0) + due);
      summary.total += due;
      for (const [cause, value] of d.causes)
        summary.byCause[cause] = (summary.byCause[cause] ?? 0) + due * value;
    }
    // Within the state (same taxes and prices): the rest of the state
    // weighed against the other states, on top of the leaving for them.
    const due = (row.weight * weighing.near) / 12;
    const key = leaveKey(row.group, row.home);
    rt.leave.set(key, (rt.leave.get(key) ?? 0) + due);
    summary.total += due;
    summary.inState += due;
    summary.byCause.nearHome =
      (summary.byCause.nearHome ?? 0) + due * nearHomePull();
    groupPulls.set(row.group, summary);
  }
  for (const [g, summary] of groupPulls) {
    const cause = summary.total > 0 ? summary.byCause : {};
    const placeId = placeOfGroup.get(g);
    const place = placeId ? conditionsAt(placeId) : undefined;
    api
      .moduleState(COUNTED_MOVES_MODULE_ID)
      .table(PULLS_TABLE)
      .put({
        id: store.groups[g]!.id,
        date,
        people: summary.people,
        moversPerMonth: summary.total,
        // Of them, those moving within their own state.
        inStatePerMonth: summary.inState,
        // The place's conditions as they scaled the group's leaving, and the
        // region's and state's months they read.
        ...(place
          ? { place: place.factor, reads: { place: place.reads } }
          : {}),
        byCause: Object.fromEntries(
          Object.entries(cause).map(([k, v]) => [
            k,
            summary.total ? v / summary.total : 0,
          ]),
        ),
      } as unknown as ModuleRow);
  }
  // A whole household leaves as its place's movers come due, rounded to the
  // nearest household (the balance carries): from the group whose movers
  // are most due, toward the place that drew most; within a group,
  // households go in a fixed order.
  const dueOf = (g: number) => {
    const keys = keysOf(g);
    const rows: (readonly [string, number])[] = [];
    let total = 0;
    for (let i = 0; i < stateList.length; i++) {
      const v = rt.leave.get(keys[i]!) ?? 0;
      if (v === 0) continue;
      rows.push([stateList[i]!.usps, v]);
      total += v;
    }
    return { rows, total };
  };
  const byPlace = new Map<PlaceId, number[]>();
  for (const g of groupPulls.keys()) {
    const first = store.households[[...store.groups[g]!.households][0]!];
    if (!first) continue;
    const list = byPlace.get(first.placeId) ?? [];
    list.push(g);
    byPlace.set(first.placeId, list);
  }
  const orders = new Map<number, CountedHousehold[]>();
  let hashes = orderHashes.get(core);
  if (!hashes || hashes.seed !== core.seed) {
    hashes = { seed: core.seed, byId: new Map() };
    orderHashes.set(core, hashes);
  }
  const byId = hashes.byId;
  const orderHash = (h: CountedHousehold) => {
    let hash = byId.get(h.id);
    if (hash === undefined)
      byId.set(h.id, (hash = stableHash(`${core.seed}:moves:${h.id}`)));
    return hash;
  };
  const orderOf = (g: number) => {
    let order = orders.get(g);
    if (!order) {
      order = [...store.groups[g]!.households]
        .map((i) => store.households[i]!)
        .filter((h) => !h.gone && store.countedCount(h) > 0)
        .map((h) => [orderHash(h), h] as const)
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([, h]) => h);
      orders.set(g, order);
    }
    return order;
  };
  for (const groupsHere of byPlace.values()) {
    const dues = new Map(groupsHere.map((g) => [g, dueOf(g)]));
    for (;;) {
      let placeDue = 0;
      let g: number | undefined;
      for (const [k, d] of dues) {
        placeDue += d.total;
        if (
          orderOf(k).length &&
          (g === undefined ||
            d.total > dues.get(g)!.total ||
            (d.total === dues.get(g)!.total &&
              store.groups[k]!.id < store.groups[g]!.id))
        )
          g = k;
      }
      if (g === undefined) break;
      const next = orderOf(g)[0]!;
      const size = store.weightedCount(next);
      if (placeDue < size / 2) break;
      orderOf(g).shift();
      const group = store.groups[g]!;
      const home = homeOf(next.placeId);
      // Where it goes: the destination with the largest remaining due among
      // the place's movers (every group's balance toward it summed, the rest
      // of the home state among them), and the household's people come off
      // its group's due there and nowhere else (below zero, owed from then
      // on). Each household draws the due down, so the next weighs what is
      // left and the households sent each way follow the dues. (Taking a
      // household's people from other destinations when its own fell short
      // labeled nearly every move as within the state: Pins family 29.)
      const remaining = new Map<string, number>();
      for (const d of dues.values())
        for (const [usps, v] of d.rows)
          remaining.set(usps, (remaining.get(usps) ?? 0) + v);
      const to =
        [...remaining]
          .filter(([, v]) => v > 0)
          .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ??
        home;
      // stopgapId: SG-WORLD-counted-record-moves-whole (a record moves as every household it stands for, to one place)
      if (store.weightOf(next) > 1)
        api.stopgap("SG-WORLD-counted-record-moves-whole");
      const k = leaveKey(g, to);
      rt.leave.set(k, (rt.leave.get(k) ?? 0) - size);
      dues.set(g, dueOf(g));
      const ages = agesOf(residents, next, date);
      // What weighed toward its going, read before it leaves the counts: its
      // age's rate and the web against what held it, and toward another
      // state its pull (within the state taxes and prices are the same).
      const head = headOf(residents, next, date, adultAge, ages);
      const leaving = leavingOf(next, home, ages);
      const pulled = groupPulls.get(g);
      // A household with adults weighed its own adults' rate. One of minors
      // alone was never weighed: its group's movers came due and the group's
      // order reached it, so what weighed is the group's yearly rate of
      // leaving across the households it did weigh.
      const renting = next.tenure === "rent" || next.tenure === "none";
      const place = conditionsAt(next.placeId);
      const reasons = {
        ...causesOf(
          leaving.rate,
          // The web's links land on a household by its adults; none, none.
          head.adults ? leaving.web : 1,
          holdsOf(residents, next, date, adultAge, ages),
          to === home
            ? { nearHome: nearHomePull() }
            : pullFor(home, to, head.wages, renting),
          !head.adults && pulled?.people
            ? (pulled.total * 12) / pulled.people
            : undefined,
        ),
        ...(head.adults ? pushesOf(api, next) : {}),
        ...(place.factor !== 1 ? { place: Math.log(place.factor) } : {}),
      };
      // The records the reasons read: the tier's row for the home state's
      // rate, the region's and state's months for the place, and the states
      // the weighing ranked highest for a household like this one.
      const ranked = destRowsOf(
        home,
        Math.round(head.wages / 1000) * 1000,
        renting,
      ).top;
      const reads = {
        lifeStage: [tierStateId(home)],
        ...(place.reads.length ? { place: place.reads } : {}),
        destination: ranked.map(tierStateId),
      };
      const returned = returnedMembersOf(core, next);
      departCountedHousehold(core, next.id);
      returnedMembersLeave(api, returned, next.placeId, to);
      record(api, {
        id: `move:out:${next.id}:${date}`,
        date,
        direction: "out",
        householdId: next.id,
        groupId: group.id,
        fromPlace: next.placeId,
        toPlace: to === home ? `${to}:rest-of-state` : to,
        people: size,
        reasons,
        reads,
      });
    }
  }

  // 2. Who comes to the town's state this month, by the tier's own flows:
  // each other state's leavers that the town's state takes, by band.
  const home = rt.states.get(rt.townState);
  const placePeople = new Map<PlaceId, number>();
  // Newcomers come to households, not to group quarters.
  for (const h of store.liveHouseholds())
    if (h.tenure !== "group")
      placePeople.set(
        h.placeId,
        (placePeople.get(h.placeId) ?? 0) + store.weightedCount(h),
      );
  // The full people living in those places are residents too: newcomers
  // arrive in proportion to everyone who lives there at the arriving age, not
  // only to the part held as counted households, so a place's full people
  // are replaced as surely as its counted ones.
  const agedHere = new Map<PlaceId, number[]>();
  const addResident = (placeId: PlaceId, age: number, n: number) => {
    const row = agedHere.get(placeId) ?? COARSE.map(() => 0);
    row[coarseIndex(age, adultAge)]! += n;
    agedHere.set(placeId, row);
  };
  for (const h of store.liveHouseholds())
    if (h.tenure !== "group")
      for (const m of store.countedMembers(h))
        addResident(h.placeId, ageOn(store.born[m]!, date), store.weightOf(h));
  for (const person of core.people.values())
    if (
      person.alive &&
      placePeople.has(person.placeId) &&
      !core.households.get(person.householdId)?.quarters
    )
      addResident(person.placeId, ageOn(person.birthDate, date), 1);
  const living = [...agedHere.values()].reduce(
    (n, row) => n + row.reduce((a, c) => a + c, 0),
    0,
  );
  if (home) {
    const stateTotal = home.people.reduce((a, b) => a + b, 0);
    const toCounted = (people: number) =>
      stateTotal > 0 ? (people * living) / stateTotal : 0;
    const due = (origin: string, band: number, people: number) => {
      const key = `${origin}|${band}`;
      rt.arrive.set(key, (rt.arrive.get(key) ?? 0) + toCounted(people));
    };
    for (const from of stateList) {
      if (from === home) continue;
      const flow = rt.flows.get(from.usps);
      const share = flow?.toShare.get(home.usps) ?? 0;
      if (!flow || !share) continue;
      COARSE.forEach((_, band) =>
        due(from.usps, band, from.people[band]! * flow.leaving[band]! * share),
      );
    }
    // In-state movers from the rest of the state into its counted places:
    // the state's own leavers, for each one leaving it the rest of the state
    // as the destination weighing draws it (against the other states as
    // the tier's own flows weigh them, before any one wage's pull).
    const own = rt.flows.get(home.usps);
    if (own) {
      const near = weighDestinations(
        stateList.map((st) => st.usps),
        home.usps,
        () => ({}),
        attractOf,
        // The destination is the counted places: the state's people less the
        // rest of the state's (the leavers' own side is restShare, above).
        1 - rt.restShare,
      ).near;
      COARSE.forEach((_, band) =>
        due(
          home.usps,
          band,
          home.people[band]! * rt.restShare * own.leaving[band]! * near,
        ),
      );
    }
    // People from abroad: the tier's own month brought them to the state
    // (its arrivals from abroad, by its age mix); the counted places take
    // their part by the people living there, drawn toward where work is
    // open (each place's region against its state), and settle as
    // households where work is open (`arrivals`).
    const abroad = countryAbroadArrivals(api, home.usps);
    if (abroad && stateTotal > 0) {
      let drawn = 0;
      let here = 0;
      for (const [placeId, row] of agedHere) {
        const people = row.reduce((n, v) => n + v, 0);
        here += people;
        drawn += people * Math.exp(workPullOf(conditionsAt(placeId).gap));
      }
      // The counted places' part of the state's arrivals: their people
      // weighed by where work is open, against the whole state's (the rest
      // of the state at no pull of its own), so the parts never pass the
      // whole the tier brought.
      const weighed = drawn + Math.max(0, stateTotal - here);
      abroad.byBand.forEach((people, band) => {
        const key = `${ABROAD}|${band}`;
        rt.arrive.set(
          key,
          (rt.arrive.get(key) ?? 0) +
            (weighed > 0 ? (people * drawn) / weighed : 0),
        );
      });
    }
  }
  // 3. Whole households arrive as their people come due.
  arrivals(
    api,
    rt,
    residents,
    placePeople,
    agedHere,
    source,
    jobless,
    conditionsAt,
  );
  // Institutions fill the rooms their residents left (deaths, fill-ins).
  admitToRooms(api, rt, residents, source);
}

/**
 * Whether a counted household can move to another place now
 * (`moveCountedHouseholdAway`): the moves engine is running and knows the
 * town's state.
 */
export function countedMovesRunning(api: CoreAPI): boolean {
  return (
    (api.state as CoreState).modules.has(COUNTED_MOVES_MODULE_ID) &&
    runtimeOf(api) !== undefined
  );
}

/**
 * A counted household moves to another place now, for a cause another engine
 * recorded (an evicted household doubling up with a relative there): it
 * leaves the counts as a departure does, its people join that place's state
 * at the coarse grain (the rest of the state, where it is the town's own),
 * and the move is recorded with the causes given. False when there is no
 * such counted household or the moves engine is not running.
 */
export function moveCountedHouseholdAway(
  api: CoreAPI,
  householdId: string,
  toPlaceId: string,
  reasons: Readonly<Record<string, number>>,
  direction: "out" | "discharged" = "out",
): boolean {
  const core = api.state as CoreState;
  const residents = residentsRuntime(core);
  const rt = core.modules.has(COUNTED_MOVES_MODULE_ID)
    ? runtimeOf(api)
    : undefined;
  const h = residents?.store.liveHousehold(householdId);
  if (!residents || !rt || !h) return false;
  const store = residents.store;
  const date = core.date;
  const home = homeStateOf(rt, h.placeId);
  const found = stateOfCountedPlace(toPlaceId);
  const to = found && rt.states.has(found) ? found : home;
  const group = store.groups[h.group]!;
  const size = store.weightedCount(h);
  const fromPlace = h.placeId;
  const returned = returnedMembersOf(core, h);
  departCountedHousehold(core, h.id);
  returnedMembersLeave(api, returned, fromPlace, to);
  record(api, {
    id: `move:${direction === "out" ? "out" : "discharge"}:${householdId}:${date}`,
    date,
    direction,
    householdId,
    groupId: group.id,
    fromPlace,
    toPlace: to === home ? `${to}:rest-of-state` : to,
    people: size,
    reasons,
  });
  return true;
}

function countedPeople(residents: ResidentsRuntime): number {
  let n = 0;
  for (const h of residents.store.liveHouseholds())
    n += residents.store.weightedCount(h);
  return n;
}

function coarseIndex(age: number, adultAge: number): number {
  return age < adultAge ? 0 : age < 30 ? 1 : age < 45 ? 2 : age < 65 ? 3 : 4;
}

/** A state's yearly rate of leaving for another state at a coarse band, by the tier's rule: its month's share leaving the state, a year of it. */
function yearlyRate(rt: Runtime, usps: string, band: number): number {
  const monthly = rt.flows.get(usps)?.leaving[band] ?? 0;
  return monthly * 12;
}

function record(api: CoreAPI, row: MoveRecord): void {
  api
    .moduleState(COUNTED_MOVES_MODULE_ID)
    .table(TABLE)
    .put(row as unknown as ModuleRow);
}

/**
 * Newcomers, paid out per place as leavers are (pool item
 * world-town-net-moving-negative). Each month every origin's and age band's
 * due is shared among the places a newcomer could settle, by everyone living
 * there at that age (full people too), and kept on that place's own balance.
 * While a place's whole balance reaches half a household, one arrives there:
 * shaped like one of the place's own households that has someone of the age
 * most due (so the under-18 due brings families with children), and each of
 * its people is charged to their own age's balance, from the origin most due
 * first. What a household lacks is owed by the place from then on, as
 * departures' are. Who they are is generated from the world's seed, as all
 * generation is; which of the place's households they resemble is the seeded
 * hash. No draw decides where they settle or how many come.
 */
function arrivals(
  api: CoreAPI,
  rt: Runtime,
  residents: ResidentsRuntime,
  placePeople: ReadonlyMap<PlaceId, number>,
  agedHere: ReadonlyMap<PlaceId, readonly number[]>,
  source: Source,
  jobless: ReadonlyMap<string, number>,
  conditionsAt: (placeId: PlaceId) => ReturnType<typeof placeLeavingConditions>,
): void {
  const core = api.state as CoreState;
  const store = residents.store;
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  // Newcomers from abroad settle where work is open: each place's people at
  // their age, drawn by its region's work against its state's and by its own
  // working-age people without a job against the counted places' (a layoff
  // in a place sends them to its neighbors), in points.
  const withoutWork = withoutWorkPoints(residents, date);
  const drawOf = (origin: string, place: PlaceId) =>
    origin === ABROAD
      ? Math.exp(
          workPullOf(conditionsAt(place).gap) +
            workPullOf(withoutWork.get(place) ?? 0),
        )
      : 1;
  // Each place's households a newcomer could copy, and by age band the ones
  // with someone that age.
  const templates = new Map<
    PlaceId,
    { all: CountedHousehold[]; byBand: CountedHousehold[][] }
  >();
  for (const h of store.liveHouseholds()) {
    // A newcomer copying a room would join group quarters: institutions
    // admit on their own calendar (admitToRooms), never as households do.
    if (h.tenure === "group") continue;
    // A household without a home is no shape a newcomer arrives in.
    if (h.tenure === "none") continue;
    const members = store.countedMembers(h);
    if (!members.length) continue;
    let here = templates.get(h.placeId);
    if (!here)
      templates.set(
        h.placeId,
        (here = { all: [], byBand: COARSE.map(() => []) }),
      );
    here.all.push(h);
    const bands = new Set(
      members.map((m) => coarseIndex(ageOn(store.born[m]!, date), adultAge)),
    );
    for (const band of bands) here.byBand[band]!.push(h);
  }
  if (!placePeople.size) return;
  const places = [...templates.keys()].sort();
  rt.arriveAt ??= new Map();
  // This month's due, shared among places by their people at that age.
  for (const [key, due] of [...rt.arrive].sort((a, b) =>
    a[0] < b[0] ? -1 : 1,
  )) {
    const [from, bandKey] = key.split("|");
    const band = Number(bandKey);
    let weightSum = 0;
    for (const place of places)
      weightSum += (agedHere.get(place)?.[band] ?? 0) * drawOf(from!, place);
    if (weightSum <= 0) continue;
    for (const place of places) {
      const weight = (agedHere.get(place)?.[band] ?? 0) * drawOf(from!, place);
      if (weight <= 0) continue;
      let own = rt.arriveAt.get(place);
      if (!own) rt.arriveAt.set(place, (own = new Map()));
      own.set(key, (own.get(key) ?? 0) + (due * weight) / weightSum);
    }
    rt.arrive.delete(key);
  }
  // A place no newcomer can settle in any longer keeps nothing due.
  for (const place of [...rt.arriveAt.keys()])
    if (!templates.has(place)) rt.arriveAt.delete(place);
  let rates: Map<PlaceId, number> | undefined;
  for (const place of places) {
    const own = rt.arriveAt.get(place);
    if (!own) continue;
    const here = templates.get(place)!;
    for (;;) {
      let total = 0;
      const byBand = COARSE.map(() => 0);
      for (const [key, value] of own) {
        total += value;
        byBand[Number(key.split("|")[1])]! += value;
      }
      // The age most due that one of the place's households holds.
      let band = -1;
      for (let b = 0; b < COARSE.length; b++)
        if (
          here.byBand[b]!.length &&
          byBand[b]! > 0 &&
          (band < 0 || byBand[b]! > byBand[band]!)
        )
          band = b;
      const allShapes = band < 0 ? here.all : here.byBand[band]!;
      // Prefer a household whose members are all in age bands still due, so
      // an arrival does not deepen an already over-drawn age band.
      const fitting = allShapes.filter((h) =>
        store
          .countedMembers(h)
          .every(
            (m) =>
              byBand[coarseIndex(ageOn(store.born[m]!, date), adultAge)]! > 0,
          ),
      );
      const shapes = fitting.length ? fitting : allShapes;
      // The origin most due at that age, else at any age.
      let origin: string | undefined;
      let most = 0;
      for (const [key, value] of own) {
        const [from, b] = key.split("|");
        if ((band < 0 || Number(b) === band) && value > most) {
          most = value;
          origin = from;
        }
      }
      if (!origin) break;
      // Which of the place's own households its shape copies: the seeded hash.
      const unit = Number.parseInt(
        stableHash(
          `${core.seed}:arrival:${place}:${origin}|${band}:${date}:${rt.serial}`,
        ).slice(0, 8),
        16,
      );
      const template = shapes[unit % shapes.length]!;
      const size = store.weightedCount(template);
      if (size <= 0 || total < size / 2) break;
      // Each person is charged to their own age's balance from the origin,
      // then to the origin's other ages; what the origin lacks it owes from
      // then on. Never another origin's due: a household labeled from abroad
      // that drew on the state's own movers made the place take more from
      // abroad than the tier brought (Pins family 29).
      const weight = store.weightOf(template);
      for (const m of store.countedMembers(template)) {
        const b = coarseIndex(ageOn(store.born[m]!, date), adultAge);
        let take = weight;
        const first = `${origin}|${b}`;
        const order = [...own.keys()]
          .filter((key) => key.startsWith(`${origin}|`))
          .sort((x, y) => {
            if (x === first || y === first) return x === first ? -1 : 1;
            return own.get(y)! - own.get(x)! || (x < y ? -1 : 1);
          });
        for (const key of order) {
          const have = own.get(key)!;
          const used = Math.max(0, Math.min(have, take));
          if (used > 0) own.set(key, have - used);
          take -= used;
          if (take <= 0) break;
        }
        if (take > 0) own.set(first, (own.get(first) ?? 0) - take);
      }
      // They settle where the household they resemble lives.
      const placeId = template.placeId;
      const record = newcomers(api, rt, residents, template, origin, source);
      // A newcomer household stands for as many as the one it resembles, and looks for a home like its.
      admitCountedHousehold(core, record, weight, template.id);
      const h = store.households[store.householdOf.get(record.household.id)!]!;
      // Working-age newcomers work at the place's rate: they bring no recorded
      // job, so the place's share at work, in its own jobs or out of town, comes
      // as unplaced workers until a town job hires them.
      rates ??= workingRates(residents, date);
      h.unplacedWorkers = jobShare(residents, h, rates, date);
      // The pay of those workers joins the place's pool, as the leavers' came off it.
      bringUnplacedPay(core, record.household.id);
      rt.serial++;
      api
        .moduleState(COUNTED_MOVES_MODULE_ID)
        .table(TABLE)
        .put({
          id: `move:in:${record.household.id}:${date}`,
          date,
          direction: "in",
          householdId: record.household.id,
          groupId: store.groups[h.group]!.id,
          fromPlace:
            origin === rt.townState ? `${origin}:rest-of-state` : origin,
          toPlace: placeId,
          people: size,
          // From another state, the rate its people's age leaves it and the
          // pull toward this one; from the rest of the state, that rate and
          // the near-home strength; from abroad, the tier's arrivals this
          // month and the work open here.
          ...arrivalWhy(
            api,
            rt,
            origin!,
            band,
            placeId,
            headOf(residents, h, date, adultAge).wages,
            jobless,
            conditionsAt(placeId),
            Math.log(drawOf(origin!, placeId)),
          ),
        } as unknown as ModuleRow);
    }
  }
}

/**
 * Each counted place's working-age people without work (neither an open job
 * row nor a share of the household's unplaced workers), as a share in points,
 * against the counted places' together (working-age people weighted): above
 * zero where work is scarcer than in the places around it.
 */
export function withoutWorkPoints(
  residents: ResidentsRuntime,
  date: string,
): Map<PlaceId, number> {
  const store = residents.store;
  const from = countedParameter("countedWorkingAgeFrom"),
    below = countedParameter("countedWorkingAgeBelow");
  const working = new Map<PlaceId, number>(),
    without = new Map<PlaceId, number>();
  for (const h of store.liveHouseholds()) {
    if (h.quarters) continue;
    const weight = store.weightOf(h);
    const held = new Set(
      h.jobs.filter((j) => j.endsAt === undefined).map((j) => j.personId),
    );
    let n = 0;
    let free = 0;
    for (const m of store.countedMembers(h)) {
      const a = ageOn(store.born[m]!, date);
      if (a >= from && a < below) {
        n++;
        if (!held.has(store.ids[m]!)) free++;
      }
    }
    if (!n) continue;
    const withoutWork = free - (h.unplacedWorkers ?? 0);
    working.set(h.placeId, (working.get(h.placeId) ?? 0) + n * weight);
    without.set(
      h.placeId,
      (without.get(h.placeId) ?? 0) + withoutWork * weight,
    );
  }
  let all = 0,
    allWithout = 0;
  for (const [place, n] of working) {
    all += n;
    allWithout += without.get(place) ?? 0;
  }
  const mean = all > 0 ? allWithout / all : 0;
  return new Map(
    [...working].map(([place, n]) => [
      place,
      100 * ((without.get(place) ?? 0) / n - mean),
    ]),
  );
}

/** Why a household arrived from where it came, and the records each reason read. */
function arrivalWhy(
  api: CoreAPI,
  rt: Runtime,
  origin: string,
  band: number,
  placeId: PlaceId,
  wages: number,
  jobless: ReadonlyMap<string, number>,
  place: ReturnType<typeof placeLeavingConditions>,
  /** From abroad: how the work open here drew them, in log units. */
  workDraw: number,
): Pick<MoveRecord, "reasons" | "reads"> {
  const placeReads: Record<string, readonly string[]> = place.reads.length
    ? { place: place.reads }
    : {};
  if (origin === ABROAD) {
    const tier = countryAbroadArrivals(api, rt.townState);
    return {
      reasons: {
        fromAbroad: tier ? tier.byBand.reduce((n, v) => n + v, 0) : 0,
        ...(workDraw !== 0 ? { work: workDraw } : {}),
      },
      reads: {
        fromAbroad: tier ? [tier.id] : [],
        ...placeReads,
      },
    };
  }
  return {
    reasons: causesOf(
      yearlyRate(rt, origin, band),
      1,
      {},
      origin === rt.townState
        ? { nearHome: nearHomePull() }
        : pullBetween(api, rt, origin, rt.townState, wages, jobless),
    ),
    reads: { lifeStage: [tierStateId(origin)], ...placeReads },
  };
}

/**
 * Institutions admit as rooms empty (owner, Nov 8: group quarters turn over).
 * A place's rooms of one type are its beds: the people they held the first
 * month. When a resident dies or is filled in and the room stands empty, the
 * next person on the institution's waiting list moves in, a person drawn
 * like one the type's rooms hold (same ages, new identity, seeded), so a
 * nursing home, a dormitory or a barracks stays occupied the way its beds are.
 * Residents are discharged on the type's own calendar (`groupQuartersStayOf`):
 * a type's beds turn over once in its stay, in the months its calendar names
 * (a college graduates its class in May and admits the next in August), the
 * rooms in turn by id and never by a chance. A nursing home has no stay: its
 * residents leave when they die.
 */
function admitToRooms(
  api: CoreAPI,
  rt: Runtime,
  residents: ResidentsRuntime,
  source: Source,
): void {
  const core = api.state as CoreState;
  const store = residents.store;
  const date = api.state.date;
  const rooms = new Map<string, CountedHousehold[]>();
  for (const h of store.liveHouseholds()) {
    if (!h.quarters) continue;
    const key = `${h.placeId}|${h.quarters}`;
    const list = rooms.get(key);
    if (list) list.push(h);
    else rooms.set(key, [h]);
  }
  for (const key of [...rooms.keys()].sort()) {
    const held = rooms.get(key)!;
    const filled = held.filter((h) => store.countedMembers(h).length > 0);
    let occupied = filled.reduce((n, h) => n + store.weightedCount(h), 0);
    const known = rt.roomCapacity.get(key);
    if (known === undefined) {
      rt.roomCapacity.set(key, occupied);
      continue;
    }
    if (!filled.length) continue;
    const type = held[0]!.quarters!;
    const stay = groupQuartersStayOf(type);
    const month = Number(date.slice(5, 7));
    const left = new Set<string>();
    // Discharge: the beds turn over once in a stay. The year's turn comes due
    // in the months the type's calendar names, else a twelfth each month, and
    // the rooms leave in turn by id until what is owed is paid.
    if (stay) {
      const share = stay.leaveMonths
        ? stay.leaveMonths.includes(month)
          ? 1 / stay.leaveMonths.length
          : 0
        : 1 / 12;
      let owed = (rt.roomOwed.get(key) ?? 0) + (occupied * share) / stay.years;
      const order = [...filled].sort((a, b) => (a.id < b.id ? -1 : 1));
      for (;;) {
        // One room always stays: the institution's intake draws a new
        // resident like the ones its rooms hold.
        if (order.length - left.size <= 1) break;
        const turn = rt.roomRelease.get(key) ?? 0;
        const next = order[turn % order.length]!;
        if (left.has(next.id)) {
          rt.roomRelease.set(key, turn + 1);
          continue;
        }
        const size = store.weightedCount(next);
        if (!(owed >= size) || size <= 0) break;
        rt.roomRelease.set(key, turn + 1);
        if (
          !moveCountedHouseholdAway(
            api,
            next.id,
            next.placeId,
            { "the institution's calendar": 1 },
            "discharged",
          )
        )
          break;
        left.add(next.id);
        owed -= size;
        occupied -= size;
      }
      rt.roomOwed.set(key, owed);
    }
    // Intake waits for the institution's own months.
    if (stay?.intakeMonths && !stay.intakeMonths.includes(month)) continue;
    let vacancy = known - occupied;
    // The waiting list is read in order, never drawn: applicants queue in the
    // order of the type's own households (by id), and the next room goes to
    // the next in line.
    // stopgapId: SG-GQ-waiting-list-order
    const line = [...filled]
      .filter((h) => !left.has(h.id))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    for (;;) {
      const turn = rt.roomQueue.get(key) ?? 0;
      const template = line[turn % line.length]!;
      const size = store.weightedCount(template);
      if (!(vacancy >= size) || size <= 0) break;
      rt.roomQueue.set(key, turn + 1);
      const record = drawHousehold(
        api,
        `${date}:${rt.serial}:room`,
        residents,
        template,
        "the institution's waiting list",
        source,
      );
      const withRoom = {
        ...record,
        household: { ...record.household, quarters: template.quarters! },
      };
      admitCountedHousehold(core, withRoom, store.weightOf(template));
      rt.serial++;
      vacancy -= size;
      api
        .moduleState(COUNTED_MOVES_MODULE_ID)
        .table(TABLE)
        .put({
          id: `move:in:${record.household.id}:${date}`,
          date,
          direction: "in",
          householdId: record.household.id,
          groupId:
            store.groups[
              store.households[store.householdOf.get(record.household.id)!]!
                .group
            ]!.id,
          fromPlace: "waiting-list",
          toPlace: template.placeId,
          people: size,
          reasons: {},
        } as unknown as ModuleRow);
    }
  }
}

/** A newcomer household's unplaced workers: its working-age members without a recorded job, at the place's rate (`workingRates`). */
function jobShare(
  residents: ResidentsRuntime,
  h: CountedHousehold,
  rate: ReadonlyMap<PlaceId, number>,
  date: string,
): number {
  return openWorkers(residents, h, date) * (rate.get(h.placeId) ?? 0);
}

/** Working-age counted members of a household without a recorded job. */
function openWorkers(
  residents: ResidentsRuntime,
  h: CountedHousehold,
  date: string,
): number {
  const store = residents.store;
  const from = countedParameter("countedWorkingAgeFrom"),
    below = countedParameter("countedWorkingAgeBelow");
  let n = 0;
  for (const m of store.countedMembers(h)) {
    const a = ageOn(store.born[m]!, date);
    if (a >= from && a < below) n++;
  }
  return Math.max(0, n - h.jobs.filter((j) => j.endsAt === undefined).length);
}

/**
 * Each place's unplaced workers per open working-age member, today: people
 * over people, so each record counts for as many households as it stands for
 * (a record of one household and a record of ninety are not one vote each).
 */
export function unplacedRates(
  residents: ResidentsRuntime,
  date: string,
): Map<PlaceId, number> {
  const workers = new Map<PlaceId, number>(),
    open = new Map<PlaceId, number>();
  for (const h of residents.store.liveHouseholds()) {
    // Newcomers are households: the rooms' pool is apart from theirs.
    if (h.quarters) continue;
    const weight = residents.store.weightOf(h);
    workers.set(
      h.placeId,
      (workers.get(h.placeId) ?? 0) + h.unplacedWorkers * weight,
    );
    open.set(
      h.placeId,
      (open.get(h.placeId) ?? 0) + openWorkers(residents, h, date) * weight,
    );
  }
  return new Map(
    [...open].map(([placeId, n]) => [
      placeId,
      n > 0 ? (workers.get(placeId) ?? 0) / n : 0,
    ]),
  );
}

/**
 * Each place's working-age counted members at work, in a recorded job or as
 * unplaced workers, per working-age member: people over people, as
 * `unplacedRates`. A newcomer household brings no recorded job, so it is the
 * whole of this share that it works at, not only the share of the place's
 * free members working out of town: where the place's own jobs hold most of
 * its workers, that share is small (New Canaan, Connecticut, 0.08 of its free
 * members against 0.64 before the town's public workers were counted), and
 * newcomers would arrive with next to no pay.
 */
export function workingRates(
  residents: ResidentsRuntime,
  date: string,
): Map<PlaceId, number> {
  const working = new Map<PlaceId, number>(),
    of = new Map<PlaceId, number>();
  const from = countedParameter("countedWorkingAgeFrom"),
    below = countedParameter("countedWorkingAgeBelow");
  const store = residents.store;
  for (const h of store.liveHouseholds()) {
    if (h.quarters) continue;
    const weight = store.weightOf(h);
    let n = 0;
    for (const m of store.countedMembers(h)) {
      const a = ageOn(store.born[m]!, date);
      if (a >= from && a < below) n++;
    }
    const jobs = h.jobs.filter((j) => j.endsAt === undefined).length;
    working.set(
      h.placeId,
      (working.get(h.placeId) ?? 0) +
        Math.min(n, jobs + h.unplacedWorkers) * weight,
    );
    of.set(h.placeId, (of.get(h.placeId) ?? 0) + n * weight);
  }
  return new Map(
    [...of].map(([placeId, n]) => [
      placeId,
      n > 0 ? (working.get(placeId) ?? 0) / n : 0,
    ]),
  );
}

function newcomers(
  api: CoreAPI,
  rt: Runtime,
  residents: ResidentsRuntime,
  template: CountedHousehold,
  origin: string,
  source: Source,
): ResidentHouseholdRecord {
  return drawHousehold(
    api,
    `${api.state.date}:${rt.serial}`,
    residents,
    template,
    origin,
    source,
  );
}

/**
 * New people drawn like a counted household: new identities, names and
 * temperaments seeded from the world's seed and `salt` (the same salt, the
 * same people). Arrivals (`newcomers`) draw whole households; `drawnResident`
 * draws one member.
 */
function drawHousehold(
  api: CoreAPI,
  /** What makes these people this one draw. */
  salt: string,
  residents: ResidentsRuntime,
  template: CountedHousehold,
  origin: string,
  source: Source,
  /** Draw only these members of the template (a lone adult), not the household. */
  only?: readonly number[],
): ResidentHouseholdRecord {
  const core = api.state as CoreState;
  const store = residents.store;
  const members = only ?? store.countedMembers(template);
  const householdId = createStableId(
    "household",
    `${core.seed}:${COUNTED_MOVES_MODULE_ID}:${template.id}:${salt}`,
  );
  const ids = members.map((m) =>
    createStableId(
      "person",
      `${core.seed}:${COUNTED_MOVES_MODULE_ID}:${store.ids[m]}:${salt}`,
    ),
  );
  // Names come from the place's own counted people (generation is seeded).
  const pickName = (key: string, gender: string | undefined) => {
    const n = store.memberCount;
    for (let i = 0; i < 64; i++) {
      const m =
        Number.parseInt(
          stableHash(`${core.seed}:${key}:${i}`).slice(0, 8),
          16,
        ) % n;
      if (!gender || store.text(store.genderIx[m]!) === gender) return m;
    }
    return 0;
  };
  const familySource = pickName(`${householdId}:family`, undefined);
  const traits = openingTemperaments(
    members.map((m, i) => ({
      id: ids[i]!,
      birthDate: store.born[m]! as IsoDate,
      ...(store.text(store.genderIx[m]!)
        ? { gender: store.text(store.genderIx[m]!)! }
        : {}),
      parents: [],
    })),
    { seed: core.seed, startedAt: core.startedAt as IsoDate },
  );
  const people: PersonInput[] = members.map((m, i) => {
    const gender = store.text(store.genderIx[m]!);
    const given = pickName(`${ids[i]}:given`, gender);
    return {
      id: ids[i]!,
      givenName: store.given[given]!,
      familyName: store.family[familySource]!,
      birthDate: store.born[m]! as IsoDate,
      placeId: template.placeId,
      householdId,
      tier: "weekly",
      traits: traits.get(ids[i]!) ?? {},
      liquidMinor: store.liquid[m]!,
      livingCostDailyMinor: store.living[m]!,
      source: {
        ...source,
        estimatedFrom: `Moved in from ${origin}: ${source.estimatedFrom ?? ""}`,
      },
      familyIds: ids.filter((id) => id !== ids[i]),
      knownIds: [],
      looks: gender ? { gender } : ({} as Record<string, string>),
      pastFacts: [],
    };
  });
  return {
    household: {
      id: householdId,
      placeId: template.placeId,
      memberIds: ids,
      source,
    },
    people,
    // The couple of the household they are drawn like is theirs.
    partners: store.partnersOf(template).flatMap(([a, b]) => {
      const [x, y] = [a, b].map((id) =>
        members.findIndex((m) => store.ids[m] === id),
      );
      return ids[x!] && ids[y!] ? [[ids[x!]!, ids[y!]!] as const] : [];
    }),
    jobs: [],
    workCommitments: [],
    contracts: [],
  };
}

/**
 * One person drawn like a counted resident of a place: a lone member of a
 * counted household there, with a new identity, name and temperament seeded
 * from the world's seed and `salt` (the same salt, the same person). Nothing
 * is stored until the record is admitted (`admitCountedHousehold`). Callers
 * that need a person from the wider population, who is not one of the
 * counted records themselves, draw here.
 */
export function drawnResident(
  api: CoreAPI,
  templateHouseholdId: string,
  templateMemberId: string,
  salt: string,
): ResidentHouseholdRecord | null {
  const residents = residentsRuntime(api.state as CoreState);
  if (!residents) return null;
  const store = residents.store;
  const ix = store.householdOf.get(templateHouseholdId);
  if (ix === undefined) return null;
  const template = store.households[ix]!;
  const memberIx = store
    .countedMembers(template)
    .find((m) => store.ids[m] === templateMemberId);
  if (memberIx === undefined) return null;
  const source: Source = {
    tag: "ESTIMATED",
    asOf: api.state.date,
    citation:
      "Drawn from the place's counted people: a member of a household there, with a new identity and a temperament drawn from the opening's temperament model.",
    estimatedFrom: `A seeded draw (${salt}) like the counted household ${templateHouseholdId}.`,
  };
  return drawHousehold(
    api,
    salt,
    residents,
    template,
    "the wider population",
    source,
    [memberIx],
  );
}

/**
 * A room of a building's other residents, drawn like these members of the
 * record that has stood for them, as an institution's intake draws one
 * (`admitToRooms`). They have lived there all along: they bring no money from
 * outside, and nobody moved in. Nothing is stored until it is admitted.
 */
export function drawnRoom(
  api: CoreAPI,
  residents: ResidentsRuntime,
  like: CountedHousehold,
  members: readonly number[],
): ResidentHouseholdRecord {
  const source: Source = {
    tag: "ESTIMATED",
    asOf: api.state.date,
    citation:
      "One of the residents a building's last counted record stood for, with a new identity and a temperament drawn from the opening's temperament model.",
    estimatedFrom: `Like the counted room ${like.id}.`,
  };
  const record = drawHousehold(
    api,
    `${api.state.date}:rest-of-building`,
    residents,
    like,
    "the same building",
    source,
    members,
  );
  return {
    ...record,
    household: { ...record.household, quarters: like.quarters! },
    people: record.people.map((row) => ({ ...row, liquidMinor: 0, source })),
  };
}

/**
 * A person drawn like a counted adult of the town aged between `ages` (inclusive): the first such
 * counted member of the place's counts is the template, and `salt` gives the same person each
 * time. Null when the counts hold no adult of that age (nobody is drawn). Nothing is stored until
 * the record is admitted. `placeId` is where the person is to live: the counts also hold the
 * places around the town, so the template is that place's own where it counts anyone of that
 * age, and otherwise one from around it, who moves into the place (a tiny town whose few people
 * are all its own officials still fills its posts).
 */
export function drawnAdult(
  api: CoreAPI,
  salt: string,
  ages: readonly [number, number],
  placeId?: string,
): ResidentHouseholdRecord | null {
  const store = residentsRuntime(api.state as CoreState)?.store;
  if (!store) return null;
  const template = (only: string | undefined) => {
    for (const household of store.households) {
      if (only !== undefined && household.placeId !== only) continue;
      for (const member of store.countedMembers(household)) {
        const birth = store.born[member];
        if (birth === undefined) continue;
        const age = ageOn(birth, api.state.date);
        if (age < ages[0] || age > ages[1]) continue;
        return { household: household.id, member: store.ids[member]! };
      }
    }
    return null;
  };
  const like =
    (placeId !== undefined && template(placeId)) || template(undefined);
  if (!like) return null;
  const record = drawnResident(api, like.household, like.member, salt);
  if (!record || placeId === undefined || record.household.placeId === placeId)
    return record;
  return {
    ...record,
    household: { ...record.household, placeId: placeId as PlaceId },
    people: record.people.map((p) => ({ ...p, placeId: placeId as PlaceId })),
  };
}

/** Each state's or territory's people as the moves engine last read them from the country tier. */
export function countedStatePeople(
  core: CoreState,
  usps: string,
): number | undefined {
  return runtimes
    .get(core)
    ?.states.get(usps)
    ?.people.reduce((a, b) => a + b, 0);
}

/** The pull toward each place for one counted group, as last weighed. */
export function countedPull(
  api: CoreAPI,
  groupId: string,
): { moversPerMonth: number; byCause: Record<string, number> } | undefined {
  return api
    .moduleState(COUNTED_MOVES_MODULE_ID)
    .table(PULLS_TABLE)
    .get(groupId) as unknown as
    { moversPerMonth: number; byCause: Record<string, number> } | undefined;
}

/** The coarse people of a state or territory by age band (for proof and reach). */
export function coarsePlace(
  core: CoreState,
  usps: string,
): CoarsePlace | undefined {
  return runtimes.get(core)?.states.get(usps);
}

/**
 * A person met by someone living elsewhere comes out of the state's coarse
 * people, one in their age band, so a partnership adds no resident (one
 * model, two tiers). False when the state holds no one in that band.
 */
export function takeCoarsePerson(
  api: CoreAPI,
  placeId: string,
  age: number,
): boolean {
  const core = api.state as CoreState;
  if (!core.modules.has(COUNTED_MOVES_MODULE_ID)) return false;
  const usps = householdStateOf(core, placeId);
  const state = usps ? runtimeOf(api)?.states.get(usps) : undefined;
  if (!state) return false;
  const band = coarseIndex(age, api.parameter("votingAge"));
  if (!(state.people[band]! >= api.parameter("one"))) return false;
  state.people[band] = state.people[band]! - api.parameter("one");
  return true;
}

/** A counted household's move, as the one history reader tells it: at the place it left, or the place it came to. */
function moveHistory(row: MoveRecord): HistoryRow {
  return {
    id: row.id,
    date: row.date as HistoryRow["date"],
    life: "move",
    what: row.direction,
    record: `counted-move:${row.direction}`,
    from: "played",
    personIds: [],
    withIds: [],
    placeId: (row.direction === "in"
      ? row.toPlace
      : row.fromPlace) as HistoryRow["placeId"],
    facts: {
      householdId: row.householdId,
      direction: row.direction,
      fromPlace: row.fromPlace,
      toPlace: row.toPlace,
      people: String(row.people),
    },
  };
}

/**
 * The counted households' moves in and out are a place's history, read by
 * kind (`counted-move:in`, `counted-move:out`).
 */
const MOVES_HISTORY: HistorySource = {
  id: COUNTED_MOVES_MODULE_ID,
  rows(core, scope, ask) {
    if (!("place" in scope || "state" in scope || "nation" in scope)) return [];
    if (!ask.kinds?.some((kind) => kind.startsWith("counted-move:"))) return [];
    return countedMoves(coreAPI(core)).map(moveHistory);
  },
};

export const COUNTED_MOVES_MODULE: CoreModule = {
  id: COUNTED_MOVES_MODULE_ID,
  history: MOVES_HISTORY,
  state: {
    schemaVersion: 1,
    tables: { [TABLE]: {}, [PULLS_TABLE]: {} },
  },
  onDay(api) {
    if (!api.state.date.endsWith("-01")) return;
    if (!residentsRuntime(api.state as CoreState)) return;
    month(api);
  },
};
