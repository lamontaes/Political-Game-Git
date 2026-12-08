/**
 * Victimization records. Once a month, for each place the outcome web covers,
 * the crimes the web keeps (burglary, other property crime, vandalism,
 * robbery, assault) happen to households, as records. How many comes from the
 * place's own people: every person 12 or older is an offending unit weighted
 * by the arrest strength of their age and the hardship of their household's
 * income fifth, both tiers alike (a counted household stands for as many real
 * ones as its weight says, the same rule as a full one), and each kind's
 * strength per 1,000 units (data/crime/victimization.json) times the web's
 * factor for the place (police, unemployment and the laws in force) makes the
 * month's count, with the fractional remainder carried to the next month. No
 * published rate is read: a younger or poorer place offends more, an older or
 * richer one less, as its own history made it. Which household is victimized
 * is not rolled: each household is owed its share of the count by its
 * exposure (income, tenure and household kind for property crime; age and
 * income of each member for violent crime), and the households most owed are
 * victimized first, so equal exposure takes turns.
 *
 * A full household's victimization is a log record (`crime.victimized`) that
 * its members hold. A counted group's are a tally row per place, month and
 * group. A place-month row holds the counts, how many were reported to
 * police, and the index the web and the voters read.
 *
 * Offending is the place's pool, not one person's decision, and no police or
 * court is modeled here: see the stopgaps SG-CORE-crime-offenders and
 * SG-CORE-crime-arrests.
 */
import { ageInYears } from "../kernel/dates";
import data from "../data/crime/victimization.json" with { type: "json" };
import safety from "../data/public-safety/parameters.json" with { type: "json" };
import { registerModule } from "../state";
import { residentsRuntime, incomeBandOn } from "./residents";
import { fullHouseholdIncomes } from "../counted-income-fifth";
import { webReach, type WebPart } from "../outcome-web-reach";
import { OUTCOME_WEB_MODULE_ID } from "./outcome-web";
import { allWebMonths } from "./outcome-web-reads";
import { liveCountedCrimeTally } from "./views";
import { patrolMonth, patrolToday } from "./police-patrol";
import { clearedShare, fundedPolice } from "../police-clearance";
import type { ModuleRow } from "../module-data";
import type { CoreAPI, CoreModule, CoreState, PersonState } from "../types";

export const CRIME_MODULE_ID = "core2-crime-v1";
export const CRIME_EVENT = "crime.victimized";
const SCHEDULE_DAY = "04";

type CrimeType = keyof typeof data.types;
export const CRIME_TYPES = Object.keys(data.types) as CrimeType[];
const TYPES = data.types as Record<
  CrimeType,
  {
    unit: "household" | "person";
    /** Victimizations of this kind a year per 1,000 offending units: a strength, not a level. */
    offendingStrengthPer1000Units: number;
    /** How strongly the harm of this kind moves a victim to tell the police; null where every counted one is known to police. */
    reportStrength: number | null;
    /** The offense whose clearance the victim weighs (public safety's offense key). */
    clearedAs: string | null;
    webMeasures: string[];
  }
>;
const PER_THOUSAND = 1000;
/** The crimes that are violent (a person's), as opposed to a household's. */
/** The offenses the violent index counts. */
export const VIOLENT: readonly CrimeType[] = ["robbery", "assault"];
const PROPERTY: readonly CrimeType[] = ["burglary", "other-property"];

export interface TypeMonth {
  /** The expected count before rounding: the place's offending x strength x web factor, summed by weight. */
  expected: number;
  /**
   * The fraction of a crime the place carried into the month from the months
   * before; with `expected` it is how many happened (their sum, rounded down).
   * Kept so dev mode's trace shows why a month had the count it had.
   */
  carriedIn: number;
  /** Victimizations that happened (full households and counted groups). */
  count: number;
  fullCount: number;
  countedCount: number;
  /** Of those, how many were reported to police (each victim's weighing of harm and police action, carried). */
  reported: number;
  /** The fraction of a report carried in from the months before, as `carriedIn` for reports. */
  reportedCarriedIn: number;
  /** The share of this kind's victims who told the police, and the share of reports they expected the police to clear. */
  reportedShare: number;
  clearedExpected: number;
  /** The web's factor on the national rate for this place and kind. */
  factor: number;
  /** The web links behind the factor. */
  links: string[];
}

export interface CrimeMonth {
  id: string;
  placeId: string;
  month: string;
  date: string;
  /** The web month the factors stand on. */
  webRecordId: string | null;
  households: number;
  persons: number;
  persons12: number;
  types: Record<CrimeType, TypeMonth>;
  /** 100 is where the place's first month stood: violent crime per person 12 and older. */
  violentIndex: number;
  propertyIndex: number;
  /** Victimizations per household this month, and expected, for the voters' reading. */
  perHousehold: number;
  expectedPerHousehold: number;
  /** Reported to police a year, per resident (the measure the web's migration link waits on). */
  reportedPerResident: number;
  victims: { type: CrimeType; householdId: string; eventId: string }[];
}

const table = (api: CoreAPI, name: string) =>
  api.moduleState(CRIME_MODULE_ID).table(name);
const core = (api: CoreAPI) => api.state as CoreState;

const ageOn = (birthDate: string, date: string) => ageInYears(birthDate, date);

const HOUSEHOLD = data.householdExposure;
const PERSON = data.personExposure;
const ageRelative = (age: number): number =>
  (PERSON.ageRatePer1000.find((band) => age >= band.min && age < band.max)
    ?.rate ?? PERSON.meanRatePer1000) / PERSON.meanRatePer1000;

/** Relative burglary exposure of a household: income, tenure and kind against the national mean. */
export function householdExposure(
  incomeFifth: number,
  tenure: "own" | "rent" | undefined,
  kind: "one-adult" | "adults" | "with-children",
): number {
  return (
    (HOUSEHOLD.incomeFifth[incomeFifth] ?? 1) *
    (tenure ? HOUSEHOLD.tenure[tenure] : 1) *
    HOUSEHOLD.kind[kind]
  );
}

/** The arrest strength of each age band (one table with public safety's arrests). */
const OFFENDING_AGES = safety.ageProfile.bands;
/** The middle of the five income fifths. */
const MIDDLE_FIFTH = 2;
const FIFTHS = [0, 1, 2, 3, 4];
/**
 * Each income fifth's hardship: offending moves by the hardship strength per
 * fifth below the middle, scaled so the nation's five equal fifths average 1
 * (data/crime/victimization.json `offending`).
 */
const HARDSHIP = (() => {
  const pull = FIFTHS.map((fifth) =>
    Math.exp(-data.offending.hardshipLogPerFifth * (fifth - MIDDLE_FIFTH)),
  );
  const mean = pull.reduce((a, b) => a + b, 0) / pull.length;
  return pull.map((value) => value / mean);
})();

/**
 * One person's offending weight: their age band's arrest strength times their
 * household's hardship by income fifth (0 under the youngest band).
 */
export function offendingWeight(age: number, incomeFifth: number): number {
  const band = OFFENDING_AGES.find((b) => age >= b.from && age < b.below);
  return band ? band.ratio * (HARDSHIP[incomeFifth] ?? 1) : 0;
}

/** A household's violent exposure from one member's age: their age against the mean, times the income fifth. */
export function personExposure(age: number, incomeFifth: number): number {
  return ageRelative(age) * (PERSON.incomeFifth[incomeFifth] ?? 1);
}

/** What one household (or one counted group) brings to a place's month. */
interface Unit {
  /** A full household's id, or a counted group's id. */
  id: string;
  full: boolean;
  /** Households it stands for (weighted). */
  households: number;
  persons: number;
  persons12: number;
  /** Relative exposure per household, and summed over its persons 12 and older. */
  propertyExposure: number;
  violentExposure: number;
  /** Its people's offending weight, summed over its persons (weighted). */
  offending: number;
  /** A full household's members, for the log record. */
  memberIds?: readonly string[];
  /** The member with the most violent exposure, who the violent record names. */
  victimId?: string;
}

function fullUnits(
  api: CoreAPI,
  wanted: ReadonlySet<string>,
): Map<string, Unit[]> {
  const c = core(api);
  const adultAge = api.parameter("votingAge");
  const incomes = fullHouseholdIncomes(c);
  const dwellings = api.moduleState("housing");
  const hasHousing = c.modules.has("housing");
  const out = new Map<string, Unit[]>();
  for (const home of c.households.values()) {
    if (!wanted.has(home.placeId)) continue;
    const people: PersonState[] = [];
    for (const id of home.memberIds) {
      const person = c.people.get(id);
      if (person?.alive) people.push(person);
    }
    if (!people.length) continue;
    const fifth = incomeBandOn(api, incomes.get(home.id) ?? 0);
    const ages = people.map((p) => ageOn(p.birthDate, c.date));
    const children = ages.filter((a) => a < adultAge).length;
    const kind =
      children > 0
        ? "with-children"
        : ages.length - children <= 1
          ? "one-adult"
          : "adults";
    const dwelling = hasHousing
      ? (dwellings.table("dwellings").get(`dwelling:${home.id}`) as
          { tenure?: string } | undefined)
      : undefined;
    const tenure =
      dwelling?.tenure === "rent"
        ? "rent"
        : dwelling?.tenure === "own"
          ? "own"
          : undefined;
    let violent = 0,
      persons12 = 0,
      offending = 0,
      victimId: string | undefined,
      top = -1;
    people.forEach((person, i) => {
      offending += offendingWeight(ages[i]!, fifth);
      if (ages[i]! < 12) return;
      persons12 += 1;
      const exposure = personExposure(ages[i]!, fifth);
      violent += exposure;
      if (exposure > top || (exposure === top && person.id < victimId!)) {
        top = exposure;
        victimId = person.id;
      }
    });
    const list = out.get(home.placeId) ?? [];
    list.push({
      id: home.id,
      full: true,
      households: 1,
      persons: people.length,
      persons12,
      propertyExposure: householdExposure(fifth, tenure, kind),
      violentExposure: violent,
      offending,
      memberIds: people.map((p) => p.id),
      victimId,
    });
    out.set(home.placeId, list);
  }
  return out;
}

/** Counted groups of a place, each as one unit weighted by its households (one pass over the households). */
function countedUnits(api: CoreAPI, placeId: string): Unit[] {
  const store = residentsRuntime(core(api))?.store;
  if (!store) return [];
  const date = api.state.date;
  const units: Unit[] = [];
  for (const group of store.groups) {
    if (group.placeId !== placeId || !group.households.size) continue;
    let households = 0,
      persons = 0,
      persons12 = 0,
      offending = 0,
      violent = 0;
    for (const index of group.households) {
      const household = store.households[index]!;
      if (household.gone) continue;
      const weight = store.weightOf(household);
      households += weight;
      for (const member of store.countedMembers(household)) {
        const age = ageOn(store.born[member]!, date);
        persons += weight;
        offending += weight * offendingWeight(age, group.incomeBand);
        if (age < 12) continue;
        persons12 += weight;
        violent += weight * personExposure(age, group.incomeBand);
      }
    }
    if (!households) continue;
    units.push({
      id: group.id,
      full: false,
      households,
      persons,
      persons12,
      // A group-quarters room's tenure reads as an owner's here.
      // stopgapId: SG-GQ-crime-exposure
      propertyExposure:
        households *
        householdExposure(
          group.incomeBand,
          // Without a home, neither renter's nor owner's exposure (as a full
          // household's removed dwelling reads).
          group.tenure === "rent"
            ? "rent"
            : group.tenure === "none"
              ? undefined
              : "own",
          group.kind,
        ),
      violentExposure: violent,
      offending,
    });
  }
  return units;
}

/** A unit's exposure to a kind of crime: its household's, or its persons' summed. */
const exposureOf = (type: CrimeType, unit: Unit): number =>
  TYPES[type].unit === "household"
    ? unit.propertyExposure
    : unit.violentExposure;

/** A value kept in a table and carried to the next month. */
function carried(api: CoreAPI, id: string): number {
  return (
    (table(api, "carry").get(id) as unknown as { value: number } | undefined)
      ?.value ?? 0
  );
}
const keep = (api: CoreAPI, id: string, value: number) =>
  table(api, "carry").put({ id, value } as unknown as ModuleRow);

function typeFactor(
  api: CoreAPI,
  placeId: string,
  type: CrimeType,
): { factor: number; links: string[]; recordId: string | null } {
  let factor = 1,
    recordId: string | null = null;
  const links = new Set<string>();
  for (const measure of TYPES[type].webMeasures) {
    const reach = webReach(api, placeId, measure);
    factor *= reach.factor;
    recordId = reach.recordId ?? recordId;
    reach.parts.forEach((part: WebPart) => links.add(part.link));
  }
  return { factor, links: [...links].sort(), recordId };
}

/** The month before a YYYY-MM month. */
function monthBefore(month: string): string {
  const total = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 2;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/**
 * The share of each kind's victims who tell the police, from the place's own
 * police and its own victims: a victim reports at 1 - exp(-harm x (1 +
 * weight x cleared)), where cleared is the share of a report the police hours
 * the place's lines bought last month (the patrol engine's row) clear when
 * spread over every report this month's victims make. Reports and clearance
 * are settled together (a few rounds to a fixed point): more police time
 * makes victims expect action and report more, and more reports stretch each
 * hour thinner. A kind counted only from police records is all reported.
 */
function reportShares(
  api: CoreAPI,
  placeId: string,
  month: string,
  types: Record<CrimeType, TypeMonth>,
): { share: Record<CrimeType, number>; cleared: Record<CrimeType, number> } {
  const patrol =
    patrolMonth(api, placeId, monthBefore(month)) ?? patrolToday(api, placeId);
  const hours = fundedPolice(api, patrol).hours;
  const share = {} as Record<CrimeType, number>;
  const cleared = {} as Record<CrimeType, number>;
  for (const type of CRIME_TYPES) {
    share[type] = TYPES[type].reportStrength === null ? 1 : 0;
    cleared[type] = 0;
  }
  for (let round = 0; round < REPORT_ROUNDS; round += 1) {
    const reports = CRIME_TYPES.reduce(
      (n, type) => n + types[type].count * share[type],
      0,
    );
    const perReport = hours / Math.max(1, reports);
    for (const type of CRIME_TYPES) {
      const row = TYPES[type];
      if (row.reportStrength === null || !row.clearedAs) continue;
      cleared[type] = clearedShare(row.clearedAs, perReport);
      share[type] = reportShareAt(type, cleared[type]);
    }
  }
  return { share, cleared };
}
const REPORT_ROUNDS = 6;

/** The share of a kind's victims who tell the police when they expect this share of reports cleared. */
export function reportShareAt(type: CrimeType, cleared: number): number {
  const strength = TYPES[type].reportStrength;
  if (strength === null) return 1;
  return (
    1 -
    Math.exp(-strength * (1 + data.reportPoliceActionWeight.value * cleared))
  );
}

function runPlace(
  api: CoreAPI,
  placeId: string,
  month: string,
  fullHere: readonly Unit[],
): void {
  const monthsPerYear = api.parameter("macroMonthsPerYear");
  const counted = countedUnits(api, placeId);
  const everyone = [...fullHere, ...counted];
  const households = everyone.reduce((n, u) => n + u.households, 0);
  const persons12 = everyone.reduce((n, u) => n + u.persons12, 0);
  const persons = everyone.reduce((n, u) => n + u.persons, 0);
  // The place's own offending: its people by age and money, both tiers.
  const offending = everyone.reduce((n, u) => n + u.offending, 0);
  if (!households) return;
  const types = {} as Record<CrimeType, TypeMonth>;
  const victims: CrimeMonth["victims"] = [];
  let webRecordId: string | null = null;
  const source = {
    tag: "ESTIMATED" as const,
    asOf: api.state.date,
    citation: `Victimization records: the place's own offending (its people's ages and income fifths, times each kind's strength in data/crime/victimization.json) times the outcome web's factor for the place, shared out by each household's exposure.`,
    estimatedFrom: `Offending strengths and exposure by income, tenure, household kind and age fitted from BJS tables; the level is this world's own.`,
  };
  for (const type of CRIME_TYPES) {
    const { factor, links, recordId } = typeFactor(api, placeId, type);
    webRecordId = recordId ?? webRecordId;
    // The month's count: the place's offending at this kind's strength, moved
    // by the web's factor, owed to the households by their exposure.
    const owedThisMonth =
      (offending * TYPES[type].offendingStrengthPer1000Units * factor) /
      PER_THOUSAND /
      monthsPerYear;
    const exposed = everyone.reduce((n, u) => n + exposureOf(type, u), 0);
    let expectedFull = 0,
      expectedCounted = 0;
    // Every household and counted group is owed its own expected count; the
    // place's expected count with its remainder is how many happen, and the
    // units owed the most are the ones victimized, one at a time.
    const owed = new Map<string, number>();
    for (const unit of everyone) {
      const e = exposed
        ? (owedThisMonth * exposureOf(type, unit)) / exposed
        : 0;
      if (unit.full) expectedFull += e;
      else expectedCounted += e;
      const key = `${type}:${unit.id}`;
      const before =
        (
          table(api, "pressure").get(key) as unknown as
            { value: number } | undefined
        )?.value ?? 0;
      owed.set(unit.id, before + e);
    }
    const carryKey = `${placeId}:${type}`;
    const carriedIn = carried(api, carryKey);
    const total = carriedIn + expectedFull + expectedCounted;
    const happen = Math.floor(total);
    keep(api, carryKey, total - happen);
    const hits = new Map<string, number>();
    for (let k = 0; k < happen; k += 1) {
      let best: string | undefined;
      for (const [id, pressure] of owed)
        if (
          best === undefined ||
          pressure > owed.get(best)! ||
          (pressure === owed.get(best) && id < best)
        )
          best = id;
      if (best === undefined) break;
      owed.set(best, owed.get(best)! - 1);
      hits.set(best, (hits.get(best) ?? 0) + 1);
    }
    for (const [id, pressure] of owed)
      table(api, "pressure").put({
        id: `${type}:${id}`,
        value: pressure,
      } as unknown as ModuleRow);
    let fullCount = 0,
      countedCount = 0;
    for (const unit of everyone) {
      const n = hits.get(unit.id) ?? 0;
      if (!n) continue;
      if (!unit.full) {
        countedCount += n;
        const id = `${placeId}:${month}:${unit.id}`;
        const row = table(api, "tallies").get(id) as unknown as
          { counts: Record<string, number> } | undefined;
        table(api, "tallies").put({
          id,
          placeId,
          month,
          groupId: unit.id,
          counts: { ...row?.counts, [type]: n },
        } as unknown as ModuleRow);
        // The group lives it as a full victim does: its view on the question
        // the crime ties to moves by the share of its adults it happened to.
        liveCountedCrimeTally(api, CRIME_EVENT, {
          tallyId: id,
          groupId: unit.id,
          type,
          count: n,
          againstPerson: TYPES[type].unit === "person",
          households: unit.households,
        });
        continue;
      }
      fullCount += n;
      const violent = TYPES[type].unit === "person";
      for (let j = 0; j < n; j += 1) {
        const eventId = `${CRIME_EVENT}:${type}:${unit.id}:${api.state.date}${j ? `:${j}` : ""}`;
        api.emit({
          id: eventId,
          kind: CRIME_EVENT,
          date: api.state.date,
          placeId,
          personIds:
            violent && unit.victimId ? [unit.victimId] : (unit.memberIds ?? []),
          source,
          facts: {
            type,
            householdId: unit.id,
            webRecordId: recordId ?? "",
            links: links.join(","),
          },
        });
        victims.push({ type, householdId: unit.id, eventId });
      }
    }
    const count = fullCount + countedCount;
    types[type] = {
      expected: expectedFull + expectedCounted,
      carriedIn,
      count,
      fullCount,
      countedCount,
      reported: 0,
      reportedCarriedIn: 0,
      reportedShare: 0,
      clearedExpected: 0,
      factor,
      links,
    };
  }
  // Who tells the police: each victim weighs the harm of the kind against
  // whether the police would do anything, the share of reports the place's
  // police hours clear when spread over every report made this month.
  const told = reportShares(api, placeId, month, types);
  for (const type of CRIME_TYPES) {
    const reportKey = `${placeId}:${type}:reported`;
    const reportedCarriedIn = carried(api, reportKey);
    const reportedTotal =
      reportedCarriedIn + types[type].count * told.share[type];
    const reported = Math.floor(reportedTotal);
    keep(api, reportKey, reportedTotal - reported);
    types[type] = {
      ...types[type],
      reported,
      reportedCarriedIn,
      reportedShare: told.share[type],
      clearedExpected: told.cleared[type],
    };
  }
  // The place's first month is where its index starts.
  const opening = table(api, "openings").get(placeId) as unknown as
    { violent: number; property: number; perHousehold: number } | undefined;
  const sum = (kinds: readonly CrimeType[]) =>
    kinds.reduce((n, type) => n + types[type].expected, 0);
  const violentRate = persons12 ? sum(VIOLENT) / persons12 : 0;
  const propertyRate = sum(PROPERTY) / households;
  const expectedAll = sum(CRIME_TYPES);
  const start = opening ?? {
    violent: violentRate,
    property: propertyRate,
    perHousehold: expectedAll / households,
  };
  if (!opening)
    table(api, "openings").put({
      id: placeId,
      ...start,
    } as unknown as ModuleRow);
  const countAll = CRIME_TYPES.reduce((n, type) => n + types[type].count, 0);
  const reportedAll = CRIME_TYPES.reduce(
    (n, type) => n + types[type].reported,
    0,
  );
  const row: CrimeMonth = {
    id: `${placeId}:${month}`,
    placeId,
    month,
    date: api.state.date,
    webRecordId,
    households,
    persons,
    persons12,
    types,
    violentIndex: start.violent ? (100 * violentRate) / start.violent : 100,
    propertyIndex: start.property ? (100 * propertyRate) / start.property : 100,
    perHousehold: countAll / households,
    expectedPerHousehold: expectedAll / households,
    reportedPerResident: persons ? (reportedAll * monthsPerYear) / persons : 0,
    victims,
  };
  table(api, "months").put(row as unknown as ModuleRow);
}

function run(api: CoreAPI): void {
  const c = core(api);
  if (!c.modules.has(OUTCOME_WEB_MODULE_ID)) return;
  const month = api.state.date.slice(0, "YYYY-MM".length);
  // stopgapId: SG-CORE-crime-exposure-marginals
  api.stopgap("SG-CORE-crime-exposure-marginals");
  // stopgapId: SG-CORE-crime-offenders
  api.stopgap("SG-CORE-crime-offenders");
  // stopgapId: SG-CORE-crime-arrests
  api.stopgap("SG-CORE-crime-arrests");
  // stopgapId: SG-WEB-crime-justice-links-unread
  api.stopgap("SG-WEB-crime-justice-links-unread");
  // The places the web has a month for; the rest have no factor to read.
  const places = new Set<string>();
  for (const row of allWebMonths(api)) places.add(row.placeId);
  const todo = [...places]
    .filter((placeId) => !table(api, "months").get(`${placeId}:${month}`))
    .sort();
  if (!todo.length) return;
  // One pass over the households for every place due.
  const full = fullUnits(api, new Set(todo));
  for (const placeId of todo)
    runPlace(api, placeId, month, full.get(placeId) ?? []);
}

export const CRIME_MODULE: CoreModule = {
  id: CRIME_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      months: { indexes: { byPlace: { fields: ["placeId"] } } },
      tallies: { indexes: { byPlace: { fields: ["placeId"] } } },
      pressure: {},
      carry: {},
      openings: {},
    },
  },
  onDay(api) {
    // The web writes its month on the 3rd; victimizations stand on that row.
    if (api.state.date.slice(-2) === SCHEDULE_DAY) run(api);
    return undefined;
  },
};

export function openCrime(state: CoreState): void {
  if (state.modules.has(CRIME_MODULE_ID)) return;
  registerModule(state, CRIME_MODULE);
}

/** A place's records, oldest first. */
export function crimeMonths(api: CoreAPI, placeId: string): CrimeMonth[] {
  if (!core(api).modules.has(CRIME_MODULE_ID)) return [];
  return [
    ...(table(api, "months").query("byPlace", [
      placeId,
    ]) as unknown as CrimeMonth[]),
  ].sort((a, b) => a.month.localeCompare(b.month));
}

/** The latest month's record at or before today. */
export function latestCrimeMonth(
  api: CoreAPI,
  placeId: string,
): CrimeMonth | undefined {
  return crimeMonths(api, placeId)
    .filter((row) => row.date <= api.state.date)
    .pop();
}

/** The months a voter's sense of crime averages over. */
const NOTICE_MONTHS = 3;

/**
 * How much more crime a town's households have met than it began with: the
 * victimizations per household in the last few months against the first
 * month's expected rate, as a share above that start (0 where no record).
 */
export function crimeChange(api: CoreAPI, placeId: string): number {
  const rows = crimeMonths(api, placeId).filter(
    (r) => r.date <= api.state.date,
  );
  if (!rows.length) return 0;
  const recent = rows.slice(-NOTICE_MONTHS);
  const start = rows[0]!.expectedPerHousehold;
  if (!start) return 0;
  const met = recent.reduce((n, r) => n + r.perHousehold, 0);
  return met / (start * recent.length) - 1;
}

/**
 * The crime a place's households have met since the world opened: each full
 * household's count of victimizations, and each counted group's count (its
 * households together), read from the month rows and the groups' tallies.
 * Read once a day.
 */
export interface CrimeMet {
  readonly households: ReadonlyMap<string, number>;
  readonly groups: ReadonlyMap<string, number>;
}
const metReads = new WeakMap<
  object,
  { date: string; byPlace: Map<string, CrimeMet> }
>();
const NO_CRIME: CrimeMet = { households: new Map(), groups: new Map() };

export function crimeMet(api: CoreAPI, placeId: string): CrimeMet {
  if (!core(api).modules.has(CRIME_MODULE_ID)) return NO_CRIME;
  let read = metReads.get(api.state);
  if (!read || read.date !== api.state.date)
    metReads.set(
      api.state,
      (read = { date: api.state.date, byPlace: new Map() }),
    );
  const held = read.byPlace.get(placeId);
  if (held) return held;
  const households = new Map<string, number>();
  const groups = new Map<string, number>();
  for (const row of crimeMonths(api, placeId))
    for (const victim of row.victims ?? [])
      households.set(
        victim.householdId,
        (households.get(victim.householdId) ?? 0) + 1,
      );
  for (const row of table(api, "tallies").query("byPlace", [
    placeId,
  ]) as unknown as { groupId: string; counts: Record<string, number> }[]) {
    const n = Object.values(row.counts ?? {}).reduce((a, b) => a + b, 0);
    groups.set(row.groupId, (groups.get(row.groupId) ?? 0) + n);
  }
  const met = { households, groups };
  read.byPlace.set(placeId, met);
  return met;
}
