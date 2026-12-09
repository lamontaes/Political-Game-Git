/**
 * The town's own disasters (BOARD: the core owns disasters and hazards). Every
 * disaster is the world's own, at every date: no real declaration is replayed
 * (owner, Dec 7, 2026: "simulated disasters replace the real FEMA ones").
 *
 * When: on the first of each month the county's exposure to each hazard
 * (flood, storm, wildfire) grows by the climate's rate for the month
 * (`hazardRate`: the county's hazard record by season, its geography, moved
 * by the warming); a disaster begins on the day the exposure crosses one more
 * whole disaster than have struck. A world opens with each hazard a fraction
 * of a disaster along, its own (from its seed). Nothing is rolled.
 *
 * What it does: on the day it begins it is a public, newsworthy event in
 * town. The homes it damaged are the town's residents times the hazard's
 * homes damaged per resident, times how hard it hits (`hazardIntensity`: the
 * county's hazard record for the season it began in and against the other
 * counties'), moved by the warming; the owners' homes marked
 * damaged are the weakest kinds and then the cheapest. Each damaged home's
 * repairs are a share of the home's own value, its household's aid a share of
 * the repairs, and the public repair cost a share of the town's home damage
 * (src/core2/data/disasters/damage.json). On the declaration day (the
 * hazard's lag after it begins) the federal share of the public cost under
 * the law in force is paid to the county's and the town's governments from
 * the U.S. Treasury account, the aid to the households, and the households
 * pay their repairs to the town's builders.
 */
import severityData from "../data/disasters/severity.json" with { type: "json" };
import fundingData from "../data/opening-income-funding.json" with { type: "json" };
import lookup from "../data/places/place-lookup.json" with { type: "json" };
import { placeStateKey } from "../place-map";
import { lawApplied } from "../law-reach/applied";
import { lawInForce, LAWS_MODULE_ID } from "./laws";
import type {
  CoreAPI,
  CoreModule,
  CoreState,
  PersonId,
  PlaceId,
  Source,
} from "../types";
import { OFFICES_MODULE_ID, townSeats } from "../offices-reads";
import { addDays, makeIsoDate } from "../kernel/dates";
import { seededUnit } from "../seeded";
import {
  hazardFactor,
  hazardIntensity,
  hazardRate,
  type Hazard,
} from "./climate";
import type { ModuleRow } from "../module-data";
import { dwellingKind, ownedHomes } from "../housing-reads";
import {
  countedMovesRunning,
  moveCountedHouseholdAway,
  outsideMarketFor,
  residentCounts,
  residentsAccountFor,
  residentsRuntime,
} from "./residents";
import { executiveRow } from "../offices-executives";
import {
  crossingDay,
  DISASTER_HAZARDS,
  federalPublicShare,
  hazardDamage,
  incidentTypeOf,
} from "../national-disaster-record";

export const DISASTERS_MODULE_ID = "core2-disasters-v1";
const STOPGAP = "SG-CORE-disasters-from-records";
const VULNERABILITY_STOPGAP = "SG-NATION-vulnerability-proxy";
const INTENSITY_STOPGAP = "SG-NATION-disaster-intensity";
/** The record a damaged home's household gets on the declaration date (the story director reads it). */
export const HOME_DAMAGED_EVENT = "disaster.home-damaged";
const STATES_SHARE_DISASTER_COSTS =
  "us-federal-positions:emergencies.states-share-disaster-costs";
const BUILDER_CLASSIFICATION = "enterprise:construction";

/** A disaster the world made in the town's county. */
export interface Disaster {
  readonly id: string;
  /** The world's own number for it. */
  readonly number: number;
  readonly hazard: Hazard;
  /** Its kind, in FEMA's incident words ("Severe Storm"), which the words read. */
  readonly type: string;
  readonly title: string;
  readonly begins: string;
  readonly declared: string;
  /** Whether it reached the whole state (the town's own disasters are the county's). */
  readonly statewide: boolean;
  readonly county: string;
  /** How hard it hits against its hazard's mean damage per resident (1 = the mean), from the county's hazard record for the month its exposure crossed. */
  readonly intensity?: number;
  /** Filled on the day it begins: the town's residents, the homes it damaged, their damage and the public repair cost, cents. */
  readonly residents?: number;
  readonly damagedHomes?: number;
  readonly homeDamageMinor?: number;
  readonly publicCostMinor?: number;
  /** The federal share of the public cost under the law in force that day, and whether a law had the states share. */
  readonly federalShare?: number;
  readonly statesShare?: boolean;
}

interface Runtime {
  /** The town the world opened in: set at the first run, wherever the player lives later. */
  town?: PlaceId;
  county?: string;
  countyOrgId?: string;
  townOrgId?: string;
  treasuryId?: string;
  /** Assistance paid so far: disaster, receiving government, cents. */
  paid: { disaster: number; orgId: string; cents: number }[];
  /** Repairs households paid: disaster, receiving account, cents. */
  repairs: { disaster: number; to: string; cents: number }[];
}
const runtimes = new WeakMap<CoreState, Runtime>();

/** The town's county code, from its recorded county name and state. */
export function countyCode(core: CoreState): string | undefined {
  return countyCodeOf(
    core.placeMetadata.placeKey ?? "",
    core.placeMetadata.countyNames,
  );
}

/** A place's county code, from its place key and recorded county names (the first county named). */
export function countyCodeOf(
  placeKey: string,
  countyNames: string | undefined,
): string | undefined {
  const state = placeStateKey(placeKey);
  const named = countyNames?.split(", ")[0]?.toLowerCase();
  if (!state || !named) return undefined;
  const usps = state.replace(/^US-/, "");
  for (const [geoid, name, rowState] of lookup.counties.rows as [
    string,
    string,
    string,
  ][])
    if (rowState === usps && name.toLowerCase() === named) return geoid;
  return undefined;
}

function runtime(api: CoreAPI): Runtime {
  const core = api.state;
  const known = runtimes.get(core);
  if (known) return known;
  const county = countyCode(core);
  const town = (core.placeMetadata?.housingTown ??
    core.people.get(core.playerId ?? "")?.placeId) as PlaceId | undefined;
  let countyOrgId: string | undefined, townOrgId: string | undefined;
  let treasuryId: string | undefined;
  for (const org of core.organizations.values()) {
    if (org.classification === "service:county-government" && !countyOrgId)
      countyOrgId = org.id;
    if (
      org.classification === "service:municipal-government" &&
      org.placeId === town
    )
      townOrgId = org.id;
    if (org.classification === fundingData.contributorClassification)
      treasuryId = org.id;
  }
  const rt: Runtime = {
    ...(town ? { town } : {}),
    ...(county ? { county } : {}),
    ...(countyOrgId ? { countyOrgId } : {}),
    ...(townOrgId ? { townOrgId } : {}),
    ...(treasuryId ? { treasuryId } : {}),
    paid: [],
    repairs: [],
  };
  runtimes.set(core, rt);
  return rt;
}

const moduleTable = (api: CoreAPI, name: string) =>
  api.moduleState(DISASTERS_MODULE_ID).table(name);

interface Exposure {
  readonly id: string;
  readonly hazard: Hazard;
  /** Disasters expected so far, summed month by month from the climate's rates. */
  readonly expected: number;
  /** Disasters that have begun of them. */
  readonly fired: number;
}

const lastDayOf = (month: string) =>
  Number(
    addDays(
      addDays(makeIsoDate(`${month}-01`), 32),
      -Number(addDays(makeIsoDate(`${month}-01`), 32).slice(8, 10)),
    ).slice(8, 10),
  );

/** The world's next number for a disaster in the town (those made so far, plus one). */
function nextNumber(api: CoreAPI): number {
  const state = moduleTable(api, "state");
  const row = state.get("disasters:numbers") as
    { id: string; made: number } | undefined;
  const made = (row?.made ?? 0) + 1;
  state.put({ id: "disasters:numbers", made } as unknown as ModuleRow);
  return made;
}

/**
 * The town's weather: on the first run of each month the county's exposure to
 * each hazard grows by the climate's rate for the month (`hazardRate`); a
 * disaster begins on the day the exposure crosses one more whole disaster
 * than have begun, and is declared the hazard's lag after.
 */
function makeWeather(api: CoreAPI, rt: Runtime): void {
  const core = api.state;
  const month = core.date.slice(0, "YYYY-MM".length);
  const state = moduleTable(api, "state");
  const done = state.get("weather:state") as
    { generatedMonth: string } | undefined;
  if (!rt.county || done?.generatedMonth === month) return;
  state.put({
    id: "weather:state",
    generatedMonth: month,
  } as unknown as ModuleRow);
  const exposures = moduleTable(api, "exposure");
  const monthNumber = Number(month.slice(5, 7));
  const lastDay = lastDayOf(month);
  const tomorrow = addDays(makeIsoDate(core.date), 1);
  for (const hazard of DISASTER_HAZARDS) {
    const rate = hazardRate(api, rt.county, hazard, monthNumber);
    const id = `exposure:${rt.county}:${hazard}`;
    const known = exposures.get(id) as unknown as Exposure | undefined;
    if (!known && rate <= 0) continue;
    // A world opens a fraction of a disaster along, its own (the generation
    // of the world's start, from its seed); it then grows only with the rate.
    const row = known ?? {
      id,
      hazard,
      expected: seededUnit(
        core.seed,
        `town-exposure-start:${rt.county}:${hazard}`,
      ),
      fired: 0,
    };
    const expected = row.expected + rate;
    const due = Math.max(0, Math.floor(expected) - row.fired);
    const damage = hazardDamage(hazard);
    for (let i = 0; i < due; i++) {
      const day = crossingDay(row.expected, rate, row.fired + i + 1, lastDay);
      const onDay = `${month}-${String(day).padStart(2, "0")}`;
      // A disaster that would have begun before today begins tomorrow.
      const begins = onDay > core.date ? onDay : tomorrow;
      const number = nextNumber(api);
      const disaster: Disaster = {
        id: `town-disaster:${number}`,
        number,
        hazard,
        type: incidentTypeOf(hazard),
        title: incidentTypeOf(hazard),
        begins,
        declared: addDays(
          makeIsoDate(begins),
          Math.round(damage?.declarationLagDays.value ?? 0),
        ),
        statewide: false,
        county: rt.county,
        intensity: hazardIntensity(rt.county, hazard, monthNumber),
      };
      moduleTable(api, "disasters").put(disaster as unknown as ModuleRow);
    }
    exposures.put({
      ...row,
      expected,
      fired: row.fired + due,
    } as unknown as ModuleRow);
  }
}

const source = (api: CoreAPI, detail: string): Source => ({
  tag: "ESTIMATED",
  asOf: api.state.date,
  citation:
    "The world's own disaster: the county's hazard exposure and the climate's level, damage from the town's homes (src/core2/data/disasters/damage.json).",
  estimatedFrom: detail,
});

/** The people living in the town: full people and counted residents. */
function townResidents(core: CoreState, town: PlaceId): number {
  let people = 0;
  for (const person of core.people.values())
    if (person.placeId === town && person.alive) people += 1;
  for (const row of residentCounts(core))
    if (row.placeId === town) people += row.people;
  return people;
}

/**
 * How severe the disaster was in this town, 0 to 1: the homes it damaged per
 * resident, on a straight ramp from the damage below which
 * research finds the longer-run price and population response slightly
 * positive to the damage above which it finds the most severe disasters
 * (src/core2/data/disasters/severity.json). The ramp has no step: a disaster
 * between the two ends is severe by the share of the way it reaches.
 */
export function severityOf(damagedHomesPerResident: number): number {
  const low = severityData.lowCutoff.value,
    high = severityData.highCutoff.value;
  return Math.min(
    1,
    Math.max(0, (damagedHomesPerResident - low) / (high - low)),
  );
}

/** The severity fact of a disaster's news event: its damaged homes per resident on the ramp. */
function severityFact(disaster: Disaster): { severity?: string } {
  if (!disaster.residents || disaster.residents <= 0) return {};
  return {
    severity: String(
      severityOf((disaster.damagedHomes ?? 0) / disaster.residents),
    ),
  };
}

/** A home a disaster damaged, and what its household was paid and paid out. */
export interface DamagedHome {
  readonly id: string;
  readonly disasterNumber: number;
  readonly householdId: string;
  readonly placeId: string;
  /** The person whose account takes the aid and pays the repairs; none for a counted household. */
  readonly headId: string | null;
  readonly kind: string;
  readonly valueMinor: number;
  readonly aidMinor: number;
  readonly repairsPaidMinor: number;
  readonly repairsOwedMinor: number;
  readonly moved: boolean;
}

const damagedTable = (api: CoreAPI) =>
  api.moduleState(DISASTERS_MODULE_ID).table("damaged");

/** Weakest first: the kinds of home that fail soonest, then the cheaper home. */
const KIND_ORDER = [
  "mobile-home",
  "farmhouse",
  "house",
  "rowhouse",
  "apartment",
];

/**
 * Which owners' homes were the damaged ones. The disaster's damage is a count
 * of homes for the town, not whose; the homes that fail first are the weakest
 * kinds and then the lowest valued. stopgapId: SG-NATION-vulnerability-proxy
 */
function markDamaged(
  api: CoreAPI,
  disaster: Disaster,
  town: PlaceId,
  homes: number,
): void {
  if (homes <= 0) return;
  const core = api.state;
  const weak = (id: string) => {
    const at = KIND_ORDER.indexOf(dwellingKind(api, id) ?? "house");
    return at < 0 ? KIND_ORDER.length : at;
  };
  const ranked = ownedHomes(api, town)
    .map((home) => ({ ...home, weak: weak(home.householdId) }))
    .sort(
      (a, b) =>
        a.weak - b.weak ||
        a.valueMinor - b.valueMinor ||
        a.householdId.localeCompare(b.householdId),
    )
    .slice(0, homes);
  if (!ranked.length) return;
  api.stopgap(VULNERABILITY_STOPGAP);
  for (const home of ranked) {
    const head = core.households
      .get(home.householdId)
      ?.memberIds.find((id) => core.people.get(id)?.alive);
    const row: DamagedHome = {
      id: `damaged:${disaster.number}:${home.householdId}`,
      disasterNumber: disaster.number,
      householdId: home.householdId,
      placeId: town,
      headId: head ?? null,
      kind: dwellingKind(api, home.householdId) ?? "house",
      valueMinor: home.valueMinor,
      aidMinor: 0,
      repairsPaidMinor: 0,
      repairsOwedMinor: 0,
      moved: false,
    };
    damagedTable(api).put(row as unknown as ModuleRow);
  }
}

/** The homes a disaster damaged in this world's town, most vulnerable first. */
export function damagedHomesOf(
  api: CoreAPI,
  disasterNumber: number,
): readonly DamagedHome[] {
  return (damagedTable(api).rows() as unknown as DamagedHome[]).filter(
    (row) => row.disasterNumber === disasterNumber,
  );
}

/** Whether an office's holder is the executive of a government the disaster touches: the town's mayor, the county's executive and the state's governor (executives.json). */
function touchedExecutive(kind: string): boolean {
  const row = executiveRow(kind);
  return row?.heads === true && row.level !== "federal";
}

/**
 * Whoever sits in the executive offices over the town on the day, as full
 * people: the record names them so a first-hours scene can find its executive.
 */
function executivesOf(api: CoreAPI): readonly PersonId[] {
  const ids = new Set<PersonId>();
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return [];
  for (const { office, holder } of townSeats(api)) {
    const id = holder?.personId as PersonId | undefined;
    if (touchedExecutive(office.kind) && id && api.state.people.has(id))
      ids.add(id);
  }
  return [...ids].sort();
}

/**
 * The day a disaster begins: its damage is sized from the town (its residents
 * times the hazard's homes damaged per resident, times how hard it hits from
 * the county's hazard record, moved by the warming; the
 * town's home values; the public cost per dollar of home damage; the federal
 * share under the law in force), kept on its record, and the event goes out.
 */
function begin(api: CoreAPI, rt: Runtime, disaster: Disaster): void {
  const core = api.state;
  const town = rt.town;
  if (!town) return;
  api.stopgap(STOPGAP);
  api.stopgap(INTENSITY_STOPGAP);
  const damage = hazardDamage(disaster.hazard);
  const residents = Math.round(townResidents(core, town));
  const intensity =
    disaster.intensity ??
    hazardIntensity(
      disaster.county,
      disaster.hazard,
      Number(disaster.begins.slice(5, 7)),
    );
  // The homes the hazard is expected to damage, a sliding scale: a town too
  // small to lose a whole home still has public repairs (roads, culverts,
  // buildings) in proportion, so the public cost reads the expected count and
  // only the homes marked damaged are whole.
  const expectedHomes =
    residents *
    (damage?.damagedHomesPerResident.value ?? 0) *
    intensity *
    hazardFactor(api, disaster.hazard);
  const homes = Math.round(expectedHomes);
  const owned = ownedHomes(api, town);
  const meanValue = owned.length
    ? owned.reduce((n, home) => n + home.valueMinor, 0) / owned.length
    : 0;
  const homeDamageMinor = Math.round(
    homes * meanValue * (damage?.repairShareOfValue.value ?? 0),
  );
  const sharingLaw = core.modules.has(LAWS_MODULE_ID)
    ? lawInForce(api, STATES_SHARE_DISASTER_COSTS)
    : null;
  const statesShare = sharingLaw?.value === 1;
  if (statesShare) api.stopgap("SG-LAWS-disaster-share-size");
  const filled: Disaster = {
    ...disaster,
    residents,
    intensity,
    damagedHomes: homes,
    homeDamageMinor,
    publicCostMinor: Math.round(
      expectedHomes *
        meanValue *
        (damage?.repairShareOfValue.value ?? 0) *
        (damage?.publicCostPerRepairDollar.value ?? 0),
    ),
    federalShare: federalPublicShare(api, statesShare),
    statesShare,
  };
  moduleTable(api, "disasters").put(filled as unknown as ModuleRow);
  api.emit({
    id: `disaster:${disaster.number}:${town}`,
    date: core.date,
    kind: "hazard.disaster",
    personIds: executivesOf(api),
    placeId: town,
    publicRecord: true,
    news: true,
    facts: {
      disasterNumber: String(disaster.number),
      title: disaster.title,
      incidentType: disaster.type,
      hazard: disaster.hazard,
      countyCode: disaster.county,
      statewide: String(disaster.statewide),
      ...(homes > 0 ? { damagedHomes: String(homes) } : {}),
      ...severityFact(filled),
    },
    source: source(
      api,
      `Disaster ${disaster.number} (${disaster.type}) in county ${disaster.county}, beginning ${disaster.begins}, declared ${disaster.declared}: ${homes} homes damaged of ${residents} residents, at ${intensity.toFixed(3)} times the hazard's mean from the county's hazard record.`,
    ),
  });
  markDamaged(api, filled, town, homes);
}

function declare(api: CoreAPI, rt: Runtime, disaster: Disaster): void {
  if (!rt.county || !rt.treasuryId) return;
  if (disaster.publicCostMinor === undefined) return;
  payHouseholds(api, rt, disaster);
  const accounts = api.accounts();
  const share = disaster.federalShare ?? 0;
  const statutory = api.parameter("disasterStatutoryFederalShare");
  const countyPart =
    hazardDamage(disaster.hazard)?.countyShareOfPublicCost.value ?? 0;
  const sharingLaw =
    disaster.statesShare && api.state.modules.has(LAWS_MODULE_ID)
      ? lawInForce(api, STATES_SHARE_DISASTER_COSTS)
      : null;
  const pay = (orgId: string | undefined, cost: number, who: string) => {
    const cents = Math.round(cost * share);
    if (!orgId || cents <= 0) return;
    // A government kept outside the town (its money is not simulated here)
    // receives nothing the world can see; the treasury is outside too.
    if (api.state.cashJournal.accounts.get(accounts.main(orgId))?.outsideFlow)
      return;
    api.stopgap(STOPGAP);
    // The law reached this government: the federal share it was paid fell.
    const statutoryCents = Math.round(cost * statutory);
    if (sharingLaw?.governing && cents !== statutoryCents)
      lawApplied(api, {
        key: STATES_SHARE_DISASTER_COSTS,
        lawId: sharingLaw.governing.id,
        targetId: orgId,
        target: "organization",
        engine: DISASTERS_MODULE_ID,
        what: "disaster-federal-share-lowered",
        amountMinor: cents - statutoryCents,
      });
    rt.paid.push({ disaster: disaster.number, orgId, cents });
    accounts.transfer({
      id: `disaster-assistance:${disaster.number}:${orgId}`,
      from: accounts.main(rt.treasuryId!),
      to: accounts.main(orgId),
      amountMinor: cents,
      reasonKey: "federal.disaster-public-assistance",
      source: source(
        api,
        `The federal share (${share}) of ${who}'s part of the public repair cost of disaster ${disaster.number} (${disaster.title}), paid on the declaration date.`,
      ),
    });
  };
  const cost = disaster.publicCostMinor;
  pay(rt.countyOrgId, cost * countyPart, "the county's government");
  pay(rt.townOrgId, cost * (1 - countyPart), "the town's government");
}

/**
 * The town's damaged homes on the declaration date: each home's repairs are
 * its own value times the hazard's repair share, and its household's aid the
 * repairs times the hazard's aid per repair dollar, paid from the Treasury to
 * the household (a counted one through the town's pool, the same rule times
 * its count). The households pay their repairs to the town's builders by
 * their size (or to builders outside the town when it has none open).
 */
function payHouseholds(api: CoreAPI, rt: Runtime, disaster: Disaster): void {
  const core = api.state;
  const town = rt.town;
  const pool = town ? residentsAccountFor(core, town) : undefined;
  const homes = damagedHomesOf(api, disaster.number);
  if (!town || !pool || !homes.length) return;
  const damage = hazardDamage(disaster.hazard);
  const accounts = api.accounts();
  const repairOf = (home: DamagedHome) =>
    Math.round(home.valueMinor * (damage?.repairShareOfValue.value ?? 0));
  const aidOf = (home: DamagedHome) =>
    Math.round(
      repairOf(home) * (damage?.householdAidPerRepairDollar.value ?? 0),
    );
  const accountOf = (home: DamagedHome) =>
    home.headId ? accounts.main(home.headId) : pool;
  const billOf = new Map<string, number>();
  for (const home of homes)
    billOf.set(
      accountOf(home),
      (billOf.get(accountOf(home)) ?? 0) + repairOf(home),
    );
  // Aid for the named households each in their own account, the counted ones
  // together through the town's pool.
  for (const home of homes) {
    const cents = aidOf(home);
    if (cents <= 0 || !home.headId) continue;
    api.stopgap(STOPGAP);
    rt.paid.push({
      disaster: disaster.number,
      orgId: accounts.main(home.headId),
      cents,
    });
    accounts.transfer({
      id: `disaster-households:${disaster.number}:${home.householdId}`,
      from: accounts.main(rt.treasuryId!),
      to: accounts.main(home.headId),
      amountMinor: cents,
      reasonKey: "federal.disaster-household-assistance",
      source: source(
        api,
        `Aid to this household for its damaged home in disaster ${disaster.number} (${disaster.title}), paid on the declaration date.`,
      ),
    });
  }
  const countedAid = homes.reduce(
    (n, home) => n + (home.headId ? 0 : aidOf(home)),
    0,
  );
  if (countedAid > 0) {
    api.stopgap(STOPGAP);
    rt.paid.push({ disaster: disaster.number, orgId: pool, cents: countedAid });
    accounts.transfer({
      id: `disaster-households:${disaster.number}:${pool}`,
      from: accounts.main(rt.treasuryId!),
      to: pool,
      amountMinor: countedAid,
      reasonKey: "federal.disaster-household-assistance",
      source: source(
        api,
        `Aid to the town's counted households for their damaged homes in disaster ${disaster.number} (${disaster.title}), paid on the declaration date.`,
      ),
    });
  }
  const damageTotal = [...billOf.values()].reduce((n, v) => n + v, 0);
  if (damageTotal <= 0) return;
  api.stopgap(STOPGAP);
  const staff = new Map<string, number>();
  for (const job of core.jobs.values())
    staff.set(job.organizationId, (staff.get(job.organizationId) ?? 0) + 1);
  const builders = [...core.organizations.values()]
    .filter(
      (org) =>
        org.classification === BUILDER_CLASSIFICATION &&
        org.placeId === town &&
        !core.finance.closures.has(org.id),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const size = (id: string) => Math.max(1, staff.get(id) ?? 0);
  const total = builders.reduce((n, org) => n + size(org.id), 0);
  // With no open builder in town the repairs go to builders outside it; a
  // world that records no outside market for the town has nobody to pay, so
  // the households pay nothing for repairs there (they would otherwise stop
  // the game on the declaration day).
  let outside: string | undefined;
  if (!builders.length)
    try {
      outside = outsideMarketFor(core, residentsRuntime(core)!, town);
    } catch {
      return;
    }
  /** One payer's repair bill, paid to the builders by their staff; returns what was paid. */
  const payBill = (from: string, bill: number): number => {
    const toBuilders: [string, number][] = builders.length
      ? builders.map((org) => [
          accounts.main(org.id),
          Math.floor((bill * size(org.id)) / total),
        ])
      : [[accounts.main(outside!), bill]];
    toBuilders[0]![1] += bill - toBuilders.reduce((n, [, v]) => n + v, 0);
    let paid = 0;
    for (const [to, cents] of toBuilders) {
      if (cents <= 0) continue;
      // Households repair what they can pay for now.
      const receipt = accounts.transfer({
        id: `disaster-repairs:${disaster.number}:${from}:${to}`,
        from,
        to,
        amountMinor: cents,
        partial: true,
        reasonKey: "household.disaster-repairs",
        source: source(
          api,
          `Repairs to the owners' homes damaged in this town in disaster ${disaster.number} (${disaster.title}), paid to ${builders.length ? "the town's builders by their staff" : "builders outside the town (none open here)"}.`,
        ),
      });
      rt.repairs.push({
        disaster: disaster.number,
        to,
        cents: receipt.paidMinor,
      });
      paid += receipt.paidMinor;
    }
    return paid;
  };
  const paidBy = new Map<string, number>();
  for (const [from, bill] of billOf) paidBy.set(from, payBill(from, bill));
  // What each home's household paid of its part, and the counted ones that
  // could not pay for the repairs (the pool's shortfall, least valued home
  // first) leaving the town. A named household's shortfall is recorded.
  const poolBill = billOf.get(pool) ?? 0;
  const poolShort = poolBill ? 1 - (paidBy.get(pool) ?? 0) / poolBill : 0;
  const counted = homes.filter((home) => !home.headId);
  const leaving = new Set(
    counted.slice(0, Math.round(counted.length * poolShort)).map((h) => h.id),
  );
  homes.forEach((home) => {
    const owed = repairOf(home);
    const paid = home.headId
      ? Math.min(owed, paidBy.get(accounts.main(home.headId)) ?? 0)
      : Math.round(owed * (1 - poolShort));
    let moved = false;
    if (leaving.has(home.id) && countedMovesRunning(api))
      moved = moveCountedHouseholdAway(api, home.householdId, town, {
        disasterRepairShortfall: poolShort,
      });
    const filled: DamagedHome = {
      ...home,
      aidMinor: aidOf(home),
      repairsPaidMinor: paid,
      repairsOwedMinor: owed,
      moved,
    };
    damagedTable(api).put(filled as unknown as ModuleRow);
    // The household learns what the aid came to and what the repairs cost:
    // a record of its own that the story director reads (the household talks
    // it over at home). Counted households have no one to tell.
    const living = (
      core.households.get(home.householdId)?.memberIds ?? []
    ).filter((member) => core.people.get(member)?.alive);
    if (home.headId && living.length)
      api.emit({
        id: `event:${HOME_DAMAGED_EVENT}:${home.id}`,
        date: core.date,
        kind: HOME_DAMAGED_EVENT,
        personIds: living,
        placeId: town,
        facts: {
          damagedId: home.id,
          disasterNumber: String(disaster.number),
          title: disaster.title,
          incidentType: disaster.type,
          homeKind: home.kind,
          headId: home.headId,
          valueMinor: String(home.valueMinor),
          aidMinor: String(filled.aidMinor),
          repairsPaidMinor: String(filled.repairsPaidMinor),
          repairsOwedMinor: String(filled.repairsOwedMinor),
        },
        source: source(
          api,
          `The damaged home's record for disaster ${disaster.number} (${disaster.title}): the aid its household was paid and the repairs it paid for, on the declaration date.`,
        ),
      });
  });
}

export const DISASTERS_MODULE: CoreModule = {
  id: DISASTERS_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      damaged: { indexes: { byHousehold: { fields: ["householdId"] } } },
      disasters: {
        indexes: {
          byBegins: { fields: ["begins"] },
          byDeclared: { fields: ["declared"] },
        },
      },
      exposure: {},
      state: {},
    },
  },
  onDay(api) {
    const rt = runtime(api);
    const date = api.state.date;
    makeWeather(api, rt);
    const disasters = moduleTable(api, "disasters");
    for (const disaster of disasters.query("byBegins", [
      date,
    ]) as unknown as Disaster[])
      begin(api, rt, disaster);
    for (const disaster of disasters.query("byDeclared", [
      date,
    ]) as unknown as Disaster[])
      declare(api, rt, disaster);
    return undefined;
  },
};

/** The kept record of a disaster in the town, by its number. */
function disasterRow(api: CoreAPI, number: number): Disaster | undefined {
  if (!api.state.modules.has(DISASTERS_MODULE_ID)) return undefined;
  return moduleTable(api, "disasters").get(`town-disaster:${number}`) as
    Disaster | undefined;
}

/**
 * The federal aid for a disaster's public repair cost to the town's county
 * and town governments, in cents: the federal share under the law in force
 * that day times the public cost. Zero before the disaster has begun.
 */
export function federalAidFor(api: CoreAPI, disasterNumber: number): number {
  const row = disasterRow(api, disasterNumber);
  return row?.publicCostMinor
    ? Math.round(row.publicCostMinor * (row.federalShare ?? 0))
    : 0;
}

/** The disasters the world has made in this world's town, past and ahead, by their declaration, for screens and speeches. */
export function townDisasters(api: CoreAPI): readonly Disaster[] {
  if (!api.state.modules.has(DISASTERS_MODULE_ID)) return [];
  return (moduleTable(api, "disasters").rows() as unknown as Disaster[])
    .slice()
    .sort(
      (a, b) => a.declared.localeCompare(b.declared) || a.number - b.number,
    );
}

/** Federal assistance this world has paid, for tests and screens. */
export function disasterAssistancePaid(
  api: CoreAPI,
): readonly { disaster: number; orgId: string; cents: number }[] {
  return runtime(api).paid;
}

/** Repairs this world's households have paid, for tests and screens. */
export function disasterRepairsPaid(
  api: CoreAPI,
): readonly { disaster: number; to: string; cents: number }[] {
  return runtime(api).repairs;
}
