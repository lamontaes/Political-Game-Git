/**
 * What happens in the rest of the country, as results (Nation, Nov 8, 2026).
 * Every disaster is the world's own, at every date: no real declaration is
 * replayed (owner, Dec 7, 2026: "simulated disasters replace the real FEMA
 * ones"). Each county keeps its exposure to each hazard, the disasters its
 * hazard record gives month by month (the effect map's `hazardRate`: how
 * often the hazard has struck it by season, its geography, moved only by the
 * warming, which moves only with the carbon laws). A world opens with each
 * state and hazard's counties a fraction of a disaster along, its own (the
 * generation of the world's start, from its seed). A disaster begins in a
 * state the month one of its counties has built up a whole one more than has
 * struck it, on the day it crossed; it reaches every county of the state whose
 * own exposure then holds at least `countyReachExposure` of one, and each
 * county it reaches has had one more. Nothing is drawn and nothing is typed;
 * the same laws give the same disasters, and a world with other laws differs
 * by its exposures. The homes it damaged are the struck counties' people (the
 * world's regions) times the hazard's homes damaged per resident, each county's
 * times how hard it hits there (`hazardIntensity`, its hazard record for the
 * month), moved by the warming (src/core2/data/disasters/damage.json). Each disaster is one result
 * row on its day and a public `national.disaster` record for
 * national:<state>. The town's own disaster stays the disasters engine's
 * (`hazard.disaster`). Its aid is built on open from the world's own homes and
 * the federal cost share in force.
 */
import { NATIONAL_DISASTER } from "../national-disaster-event";
import { addDays, makeIsoDate } from "../kernel/dates";
import { seededUnit } from "../seeded";
import {
  countiesWithHazards,
  hazardFactor,
  hazardIntensity,
  recordedHazardRate,
} from "./climate";
import { lawInForce, LAWS_MODULE_ID } from "./laws-reads";
import { ownedHomes } from "../housing-reads";
import { COUNTY_REGION, REGIONS } from "../regional-model";
import { stateKeysWithTowns } from "../town-century";
import type { CoreAPI, CoreModule, CoreState } from "../types";

import {
  COUNTY_REACH_EXPOSURE,
  crossingDay,
  DISASTER_HAZARDS,
  NATIONAL_EVENTS_MODULE_ID,
  disasterJobsLossShare,
  federalPublicShare,
  hazardDamage,
  incidentTypeOf,
  type NationalEventRow,
} from "../national-disaster-record";
export { NATIONAL_DISASTER, NATIONAL_EVENTS_MODULE_ID, disasterJobsLossShare };
export type { NationalEventRow };
const RUN_KIND = "national-events";
const DUE_KIND = "national-event-due";
const STATES_SHARE_DISASTER_COSTS =
  "us-federal-positions:emergencies.states-share-disaster-costs";
const COUNTY_PEOPLE_STOPGAP = "SG-NATION-county-people-from-region";
const HOME_VALUE_STOPGAP = "SG-NATION-disaster-home-value-from-town";
const INTENSITY_STOPGAP = "SG-NATION-disaster-intensity";
const monthOf = (date: string) => date.slice(0, "YYYY-MM".length);
/** The month after the one a date falls in. */
const monthAfter = (date: string) =>
  addDays(makeIsoDate(`${monthOf(date)}-01`), 32).slice(0, "YYYY-MM".length);
/** What a national disaster did, built from the world when someone opens it (never kept). */
export interface NationalDisasterDetail {
  readonly disasterNumber: number;
  readonly title: string;
  readonly incidentType: string;
  /** The county codes it reached in the state. */
  readonly counties: readonly string[];
  /** Federal aid for the public repair cost, to the counties' governments and towns, cents. */
  readonly publicAssistanceMinor: number;
  /** Aid to the households whose homes it damaged, cents. */
  readonly householdAssistanceMinor: number;
  /** Homes it damaged. */
  readonly homesDamaged: number;
}

/**
 * What a home is worth in the world: the mean value of the owned homes the
 * housing engine holds in the played town today (other states' homes are not
 * kept; stopgap SG-NATION-disaster-home-value-from-town). Zero where the
 * world keeps no owned home.
 */
function worldHomeValueMinor(api: CoreAPI): number {
  const homes = ownedHomes(api);
  if (!homes.length) return 0;
  api.stopgap(HOME_VALUE_STOPGAP);
  return homes.reduce((n, home) => n + home.valueMinor, 0) / homes.length;
}

/**
 * The detail of a national disaster, built on open from the world: the
 * counties it reached and the homes it damaged (on its row), each home's
 * repairs a share of what a home is worth in the world, the households' aid
 * and the public repair cost per dollar of that damage, and the federal share
 * of the public cost under the law in force. Nothing here is kept, and
 * nothing is paid here (the outside budgets engine books the aid).
 */
export function nationalDisasterDetail(
  api: CoreAPI,
  eventId: string,
): NationalDisasterDetail | undefined {
  if (!(api.state as CoreState).modules.has(NATIONAL_EVENTS_MODULE_ID))
    return undefined;
  const row = api
    .moduleState(NATIONAL_EVENTS_MODULE_ID)
    .table("events")
    .get(eventId) as unknown as NationalEventRow | undefined;
  if (!row) return undefined;
  const damage = hazardDamage(row.hazard);
  const repairs = damage
    ? row.damagedHomes *
      (row.homeValueMinor ?? worldHomeValueMinor(api)) *
      damage.repairShareOfValue.value
    : 0;
  const statesShare =
    api.state.modules.has(LAWS_MODULE_ID) &&
    lawInForce(api, STATES_SHARE_DISASTER_COSTS).value === 1;
  return {
    disasterNumber: row.disasterNumber,
    title: row.incidentType,
    incidentType: row.incidentType,
    counties: row.countyCodes,
    publicAssistanceMinor: Math.round(
      repairs *
        (damage?.publicCostPerRepairDollar.value ?? 0) *
        federalPublicShare(api, statesShare),
    ),
    householdAssistanceMinor: Math.round(
      repairs * (damage?.householdAidPerRepairDollar.value ?? 0),
    ),
    homesDamaged: row.damagedHomes,
  };
}

const table = (api: CoreAPI, name: string) =>
  api.moduleState(NATIONAL_EVENTS_MODULE_ID).table(name);

/** Every national event kept, oldest first. */
export function nationalEvents(api: CoreAPI): readonly NationalEventRow[] {
  if (!(api.state as CoreState).modules.has(NATIONAL_EVENTS_MODULE_ID))
    return [];
  return (table(api, "events").rows() as unknown as NationalEventRow[])
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/**
 * The people of a county in the world: its region's people shared evenly over
 * the region's counties (the world keeps people by region, not by county;
 * stopgap SG-NATION-county-people-from-region).
 */
const REGION_BY_ID = new Map(REGIONS.map((region) => [region.id, region]));
function countyPeople(county: string): number {
  const region = REGION_BY_ID.get(
    (COUNTY_REGION as Record<string, string>)[county] ?? "",
  );
  return region && region.counties.length
    ? region.population / region.counties.length
    : 0;
}

/** The people of a state in the world: its regions' people. */
function statePeople(usps: string): number {
  return REGIONS.filter((region) => region.stateUsps === usps).reduce(
    (n, region) => n + region.population,
    0,
  );
}

interface Exposure {
  readonly id: string;
  readonly stateKey: string;
  readonly hazard: DisasterHazardName;
  /** Each county's disasters expected so far, summed month by month from the climate's rates, and the disasters that have reached it. */
  readonly counties: Readonly<Record<string, readonly [number, number]>>;
  /** Disasters that have begun in the state from this hazard. */
  readonly made: number;
}
type DisasterHazardName = (typeof DISASTER_HAZARDS)[number];

const lastDayOf = (month: string) =>
  Number(
    addDays(
      addDays(makeIsoDate(`${month}-01`), 32),
      -Number(addDays(makeIsoDate(`${month}-01`), 32).slice(8, 10)),
    ).slice(8, 10),
  );

/** One disaster is a result row on its day, and happens (is emitted) that day. */
function putEvent(api: CoreAPI, row: NationalEventRow, citation: string): void {
  table(api, "events").put(row as unknown as { id: string });
  api.moduleCalendar(NATIONAL_EVENTS_MODULE_ID).schedule({
    key: `${DUE_KIND}:${row.id}`,
    date: row.date,
    kind: DUE_KIND,
    source: {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation,
      estimatedFrom:
        "The state's counties' hazard exposure, built month by month from their hazard records and the climate's level.",
    },
    sourceRecordIds: [row.id],
  });
}

/** The world's next disaster number (the disasters it has made so far, plus one). */
function nextNumber(api: CoreAPI): number {
  const state = table(api, "state");
  const row = state.get("national-events:state") as unknown as
    { id: string; openedAt: string; made?: number } | undefined;
  const made = (row?.made ?? 0) + 1;
  state.put({
    ...(row ?? { id: "national-events:state" }),
    made,
  } as unknown as { id: string });
  return made;
}

/**
 * The month's calendar: the disasters the world's own hazard levels give
 * (owner, Nov 16: "disasters come from each world's own risks"). Each
 * county's exposure grows by its `hazardRate` for the month; a disaster begins
 * in the state on the day its first county crossed a whole one more than has
 * reached it, and reaches every county of the state holding at least
 * `countyReachExposure` of one.
 */
function generateMonth(api: CoreAPI, month: string): void {
  const today = api.state.date;
  const last = lastDayOf(month);
  const exposures = table(api, "exposure");
  const monthNumber = Number(month.slice(5, 7));
  const states = [...stateKeysWithTowns()].sort();
  for (const stateKey of states) {
    const usps = stateKey.slice("US-".length);
    const counties = countiesWithHazards(usps);
    if (!counties.length) continue;
    for (const hazard of DISASTER_HAZARDS) {
      const factor = hazardFactor(api, hazard);
      const id = `exposure:${stateKey}:${hazard}`;
      // A world opens with the state's counties a fraction of a disaster
      // along, its own (the generation of the world's start, from its seed);
      // the exposure then grows only with the climate's levels.
      const start = seededUnit(
        api.state.seed,
        `exposure-start:${stateKey}:${hazard}`,
      );
      const row = (exposures.get(id) as unknown as Exposure | undefined) ?? {
        id,
        stateKey,
        hazard,
        counties: {},
        made: 0,
      };
      const next: Record<string, [number, number]> = {};
      let firstDay = Infinity;
      for (const county of counties) {
        // The county's `hazardRate`: its record's rate times the climate's level.
        const rate = recordedHazardRate(county, hazard, monthNumber) * factor;
        const [before, fired] =
          row.counties[county] ?? (rate > 0 ? [start, 0] : [0, 0]);
        if (rate <= 0 && !row.counties[county]) continue;
        const expected = before + rate;
        next[county] = [expected, fired];
        if (expected - fired >= 1)
          firstDay = Math.min(
            firstDay,
            crossingDay(before, rate, fired + 1, last),
          );
      }
      let made = row.made;
      if (firstDay !== Infinity) {
        const reached = Object.keys(next)
          .filter(
            (county) =>
              next[county]![0] - next[county]![1] >= COUNTY_REACH_EXPOSURE,
          )
          .sort();
        for (const county of reached) next[county]![1] += 1;
        made += 1;
        const date = `${month}-${String(firstDay).padStart(2, "0")}`;
        if (date > today)
          putDisaster(api, {
            stateKey,
            usps,
            hazard,
            month,
            date,
            reached,
            k: made,
          });
      }
      exposures.put({
        ...row,
        counties: next,
        made,
      } as unknown as { id: string });
    }
  }
}

/** A disaster's row: the counties it reached, their people, and the homes it damaged. */
function putDisaster(
  api: CoreAPI,
  at: {
    stateKey: string;
    usps: string;
    hazard: DisasterHazardName;
    month: string;
    date: string;
    reached: readonly string[];
    k: number;
  },
): void {
  api.stopgap(COUNTY_PEOPLE_STOPGAP);
  api.stopgap(INTENSITY_STOPGAP);
  const struckPopulation = at.reached.reduce(
    (n, county) => n + countyPeople(county),
    0,
  );
  // Each county it reached takes the hazard's damage per resident times how
  // hard it hits there (its own hazard record for the month), by the warming.
  const perResident =
    (hazardDamage(at.hazard)?.damagedHomesPerResident.value ?? 0) *
    hazardFactor(api, at.hazard);
  const monthNumber = Number(at.month.slice(5, 7));
  const damagedHomes = Math.round(
    at.reached.reduce(
      (n, county) =>
        n +
        countyPeople(county) *
          perResident *
          hazardIntensity(county, at.hazard, monthNumber),
      0,
    ),
  );
  const disasterNumber = nextNumber(api);
  putEvent(
    api,
    {
      id: `national-event:disaster:${at.month}:${at.stateKey}:${at.hazard}:${at.k}`,
      kind: "disaster",
      date: at.date,
      stateKey: at.stateKey,
      counties: at.reached.length,
      incidentType: incidentTypeOf(at.hazard),
      disasterNumber,
      hazard: at.hazard,
      countyCodes: at.reached,
      struckPopulation: Math.round(struckPopulation),
      statePopulation: Math.round(statePeople(at.usps)),
      damagedHomes,
    },
    `The climate's ${at.hazard} level in ${at.stateKey}: ${at.reached.length} counties' exposure built up a whole disaster; ${damagedHomes} homes damaged of ${Math.round(struckPopulation)} people struck.`,
  );
}

function emitDue(api: CoreAPI, id: string): void {
  const row = table(api, "events").get(id) as unknown as
    NationalEventRow | undefined;
  if (!row) return;
  const today = api.state.date;
  // The homes it damaged are valued the day it begins.
  table(api, "events").put({
    ...row,
    homeValueMinor: Math.round(worldHomeValueMinor(api)),
  } as unknown as { id: string });
  api.emit({
    id: row.id,
    date: today,
    kind: NATIONAL_DISASTER,
    personIds: [],
    placeId: `national:${row.stateKey}`,
    publicRecord: true,
    // The national press reports it (the wire reads it at the nation level).
    news: true,
    source: {
      tag: "ESTIMATED",
      asOf: today,
      citation: `The climate's ${row.hazard} level: a ${row.incidentType} disaster in ${row.stateKey}.`,
      estimatedFrom: `${row.counties} counties' exposure to ${row.hazard} crossed a whole disaster; ${row.damagedHomes} homes damaged of ${row.struckPopulation} people there.`,
    },
    facts: {
      stateKey: row.stateKey,
      incidentType: row.incidentType,
      counties: String(row.counties),
      disasterNumber: String(row.disasterNumber),
      hazard: row.hazard,
      damagedHomes: String(row.damagedHomes),
    },
  });
}

function schedule(api: CoreAPI): void {
  const next =
    addDays(makeIsoDate(`${monthOf(api.state.date)}-01`), 32).slice(
      0,
      "YYYY-MM".length,
    ) + "-20";
  api.moduleCalendar(NATIONAL_EVENTS_MODULE_ID).schedule({
    key: `${RUN_KIND}:${next}`,
    date: next,
    kind: RUN_KIND,
    source: {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation: "The climate's hazard levels and each county's hazard record.",
      estimatedFrom: "Next month's run of the counties' hazard exposure.",
    },
    sourceRecordIds: ["national-events:state"],
  });
}

export const NATIONAL_EVENTS_MODULE: CoreModule = {
  id: NATIONAL_EVENTS_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      state: {},
      events: { indexes: { byState: { fields: ["stateKey"] } } },
      exposure: {},
    },
  },
  onCalendarWork(api, work) {
    if (work.kind === DUE_KIND) return emitDue(api, work.sourceRecordIds[0]!);
    if (work.kind !== RUN_KIND) return;
    // On the twentieth, the month after this one is generated (all of it ahead).
    generateMonth(api, monthAfter(api.state.date));
    schedule(api);
  },
  onDay(api) {
    const state = table(api, "state");
    if (!state.get("national-events:state")) {
      state.put({ id: "national-events:state", openedAt: api.state.date });
      generateMonth(api, monthOf(api.state.date));
      generateMonth(api, monthAfter(api.state.date));
      schedule(api);
    }
  },
};
