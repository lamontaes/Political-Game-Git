/**
 * P15 opening kin: the relatives every generated resident has outside their
 * household, consistent with each person's age. Parents survive by the SSA
 * 2023 life table, siblings come from the size-biased completed fertility of
 * the mother's cohort, children from children ever born by age, and
 * grandchildren from the adult children's own fertility. Relatives who live
 * elsewhere are light husk-tier people in households of their own. Where they
 * live follows the family: an adult who never left the county they grew up in
 * has parents nearby, siblings stay near the parents unless they moved away,
 * and grown children stay near the household unless they moved away. Whether
 * someone moved away is their state's ACS rate of leaving the county at each
 * adult age, read against their own seeded line, as survival is.
 *
 * Opening generation decides who exists; no draw here decides what anyone does.
 */
import kinJson from "./data/opening-kin.json" with { type: "json" };
import cohortJson from "./data/ssa-cohort-life-tables.json" with { type: "json" };
import {
  addDays,
  ageOnDate,
  daysBetween,
  isoDateFromParts,
  makeIsoDate,
} from "./kernel/dates";
import { createStableId } from "./kernel/ids";
import { generatePersonIdentity } from "./gov-rules/person-identity";
import { SeededRng } from "./kernel/rng";
import partnershipJson from "./data/opening-partnership.json" with { type: "json" };
import { parameter as p } from "./parameters";
import {
  birthdayNearParent,
  openingFirstBirth,
  parentChildGapYears,
  yearsBefore,
} from "./parent-ages";
import {
  birthsAroundAnyOne,
  birthsWithRoom,
  spacedSiblingBirths,
} from "./sibling-births";
import pastParameters from "./data/past/parameters.json" with { type: "json" };
import { stopgap } from "./stopgaps";
import type { IsoDate, PersonId } from "./types";

export const OPENING_KIN = kinJson;
// The NSFG marriage-survival points live with the partnership chain.
const OPENING_PARTNERSHIP = partnershipJson;
export type KinRelation =
  (typeof OPENING_KIN.relations)[keyof typeof OPENING_KIN.relations];

export interface KinHouseholdMember {
  id: PersonId;
  role: "adult" | "child";
  birthDate: IsoDate;
  gender?: string;
  givenName?: string;
  familyName: string;
}

export interface KinHouseholdInput {
  id: string;
  stableKey: string;
  couple: boolean;
  /** The household's own county, for relatives who live near. */
  countyId?: string;
  members: readonly KinHouseholdMember[];
}

/** A person's full name as one comparable key. */
const fullNameKey = (given: string, family: string) =>
  `${given.toLowerCase()}|${family.toLowerCase()}`;
// Engineering bound on drawing a name again; each draw removes one given name from the pool.
const MAX_NAME_REDRAWS = 50;

export type KinNamer = (input: {
  stableKey: string;
  gender: string;
  birthDate: IsoDate;
  familyName: string | null;
  takenGivenNames?: readonly string[];
}) => { givenName: string; familyName: string };

export interface OpeningKinOptions {
  seed: string;
  worldId: string;
  startedAt: IsoDate;
  /** The day the ages a player chooses from are read on (`cohortsOn` in population.ts). */
  agesOn: IsoDate;
  townId: string;
  countyId?: string;
  stateId?: string;
  /** The state's yearly rate of leaving the county, by ACS age band ("18-19" ... "75+"). */
  departurePerYearByAge: Readonly<Record<string, number>>;
  name: KinNamer;
  /**
   * Where a grown resident was born when it is outside their state (a state's
   * record or abroad, src/core2/person-birthplace.ts); undefined when they
   * were born in it. Someone born outside did not grow up in the county.
   */
  bornOutside?: (adultId: PersonId) => string | undefined;
  /**
   * The share of grown residents born in the state (person-birthplace.ts
   * `bornInStateShare`). Staying in the county since childhood is the
   * departure rates' chance for everyone; among those born in the state it is
   * that chance over this share, so a birth outside is not counted twice.
   */
  bornInStateShare?: number;
}

export interface KinPerson {
  id: PersonId;
  stableKey: string;
  givenName: string;
  familyName: string;
  birthDate: IsoDate;
  gender: string;
  placeId: string;
  countyId?: string;
  householdId: string;
}

export interface KinRelationFact {
  personId: PersonId;
  otherId: PersonId;
  /** What `otherId` is to `personId`. */
  relation: KinRelation;
  /** The later of the two birth dates: the first day the tie existed for both. */
  date: IsoDate;
}

export interface OpeningKin {
  people: KinPerson[];
  households: { id: string; placeId: string; memberIds: PersonId[] }[];
  parentChildLinks: { id: string; parentId: PersonId; childId: PersonId }[];
  /** A resident's two living parents whose marriage is intact share a home as partners. */
  partnerLinks: { id: string; personIds: readonly [PersonId, PersonId] }[];
  relations: KinRelationFact[];
  /** Biological parents the generator knows, for inherited temperament. */
  parentsOf: Map<PersonId, PersonId[]>;
  /**
   * Parents who died in the year before day one, from the same life-table
   * line that decides whether a parent is alive: the relative who survives
   * them, and who they were. They are in the world as dead people: a record
   * with a date of death, in no household, place count or tier.
   */
  deaths: KinDeath[];
  /**
   * Each grown resident's birthplace: outside the state where they were born
   * there, else the town when they grew up in its county, else where their
   * parents live in the state.
   */
  birthplaces: Map<PersonId, string>;
}

export interface KinDeath {
  /** The dead parent's own person record, a dead person from day one. */
  personId: PersonId;
  /** The resident whose parent died. */
  survivorId: PersonId;
  relation: "father" | "mother";
  stableKey: string;
  givenName: string;
  familyName: string;
  birthDate: IsoDate;
  gender: string;
  date: IsoDate;
}

interface Dated {
  id: PersonId;
  birthDate: IsoDate;
  gender?: string;
  familyName: string;
}

interface Home {
  row: OpeningKin["households"][number];
  countyId?: string;
}

const COHORT_TABLES = cohortJson;
const R = OPENING_KIN.relations;
const FEMALE = OPENING_KIN.genders.female;
const MALE = OPENING_KIN.genders.male;

const hazardTables = new Map<string, number[]>();

/**
 * Cumulative age-year hazards for one birth year, by sex: SSA cohort life
 * tables (Actuarial Study No. 120), interpolated between birth decades and
 * held at the first and last decade outside them.
 */
function cumulativeHazard(sex: string, birthYear: number): number[] {
  // People outside the two SSA categories use the female table (registered gap).
  const key = sex === MALE ? "male" : "female";
  const cohorts = COHORT_TABLES.cohorts;
  const first = cohorts[p("zero")]!;
  const last = cohorts[cohorts.length - p("one")]!;
  const year = Math.min(last, Math.max(first, Math.round(birthYear)));
  const cacheKey = `${key}:${year}`;
  const cached = hazardTables.get(cacheKey);
  if (cached) return cached;
  const below = [...cohorts].reverse().find((cohort) => cohort <= year)!;
  const above = cohorts.find((cohort) => cohort >= year)!;
  const share = above === below ? p("zero") : (year - below) / (above - below);
  const table = COHORT_TABLES[key] as Record<string, readonly number[]>;
  const low = table[String(below)]!;
  const high = table[String(above)]!;
  const rows = [p("zero")];
  low.forEach((q, age) => {
    const blended = q + (high[age]! - q) * share;
    rows.push(rows[age]! - Math.log(p("one") - Math.min(blended, p("one"))));
  });
  hazardTables.set(cacheKey, rows);
  return rows;
}

function hazardBetween(
  sex: string,
  birthYear: number,
  fromAge: number,
  toAge: number,
): number {
  const rows = cumulativeHazard(sex, birthYear);
  const last = rows.length - p("one");
  const at = (age: number) =>
    rows[Math.max(p("zero"), Math.min(last, Math.floor(age)))]!;
  return at(toAge) - at(fromAge);
}

/** A person's own exponential line: they are alive while their cohort's hazard stays below it. */
function survivesAt(
  draw: number,
  sex: string,
  birthYear: number,
  fromAge: number,
  toAge: number,
) {
  return (
    hazardBetween(sex, birthYear, fromAge, toAge) < -Math.log(p("one") - draw)
  );
}

function survives(
  rng: SeededRng,
  sex: string,
  birthYear: number,
  fromAge: number,
  toAge: number,
) {
  return survivesAt(rng.next(), sex, birthYear, fromAge, toAge);
}

/**
 * The day a person who did not live to `toAge` died, when it fell within the
 * last `windowYears` of that span: the hazard they had left on entering the
 * window, spread evenly over it. Null when they died before the window.
 */
function diedInWindow(
  draw: number,
  sex: string,
  birthYear: number,
  fromAge: number,
  toAge: number,
  windowYears: number,
): number | null {
  const line = -Math.log(p("one") - draw);
  const before = hazardBetween(sex, birthYear, fromAge, toAge - windowYears);
  const through = hazardBetween(sex, birthYear, fromAge, toAge);
  if (before >= line || through <= before) return null;
  return (line - before) / (through - before);
}

/** Cumulative hazard of moving away between two ages, from the yearly leaving rates by band. */
function moveHazard(
  rates: Readonly<Record<string, number>>,
  fromAge: number,
  toAge: number,
): number {
  const bands = Object.entries(rates).map(([band, rate]) => {
    const [low, high] = band.split(/[-+]/);
    return {
      low: Number(low),
      high: high ? Number(high) + p("one") : Number.POSITIVE_INFINITY,
      hazard: -Math.log(p("one") - rate) * p("kinMoveAwayShare"),
    };
  });
  let total = p("zero");
  for (let age = Math.floor(fromAge); age < Math.floor(toAge); age += p("one"))
    total +=
      bands.find((row) => age >= row.low && age < row.high)?.hazard ??
      p("zero");
  return total;
}

/** Chance the parents' marriage is still intact this many years after it began (NSFG). */
function marriageIntact(years: number): number {
  const points = OPENING_PARTNERSHIP.marriageIntact.points;
  if (years >= points[points.length - p("one")]!.years)
    return points[points.length - p("one")]!.intact;
  for (let i = p("one"); i < points.length; i += p("one")) {
    const a = points[i - p("one")]!,
      b = points[i]!;
    if (years <= b.years)
      return (
        a.intact +
        ((b.intact - a.intact) * (years - a.years)) / (b.years - a.years)
      );
  }
  return points[p("zero")]!.intact;
}

function normal(rng: SeededRng): number {
  const u = p("one") - rng.next();
  return (
    Math.sqrt(-p("two") * Math.log(u)) *
    Math.cos(p("two") * Math.PI * rng.next())
  );
}

function firstBirthAge(year: number): number {
  const points = OPENING_KIN.firstBirthAge.points;
  if (year <= points[p("zero")]!.year) return points[p("zero")]!.age;
  for (let i = p("one"); i < points.length; i += p("one")) {
    const a = points[i - p("one")]!;
    const b = points[i]!;
    if (year <= b.year)
      return a.age + ((b.age - a.age) * (year - a.year)) / (b.year - a.year);
  }
  return points[points.length - p("one")]!.age;
}

function completedRow(motherBirthYear: number): readonly number[] {
  const survey =
    motherBirthYear + OPENING_KIN.completedFertility.cohortOffsetYears;
  const rows = OPENING_KIN.completedFertility.rows;
  let chosen = rows[p("zero")]!;
  for (const row of rows) if (row.surveyYear <= survey) chosen = row;
  return chosen.percent;
}

function fertilityRowForAge(age: number, birthYear: number): readonly number[] {
  const byAge = OPENING_KIN.fertilityByAge;
  if (age >= byAge.completedFromAge) return completedRow(birthYear);
  let chosen: readonly number[] | undefined;
  for (const row of byAge.rows) if (age >= row.minAge) chosen = row.percent;
  return chosen ?? [p("percent")];
}

/** A count from a children-ever-born row, between `minimum` and `maximum`, optionally size-biased. */
function drawCount(
  rng: SeededRng,
  percent: readonly number[],
  minimum: number,
  sizeBiased: boolean,
  maximum = Number.POSITIVE_INFINITY,
): number {
  const bins = OPENING_KIN.parityBins;
  const upper = (index: number) =>
    index === bins.splitBinIndex
      ? bins.splitBinUpperCount
      : (bins.counts[index] ?? p("zero"));
  const weights = percent.map((share, index) =>
    upper(index) < minimum || (bins.counts[index] ?? p("zero")) > maximum
      ? p("zero")
      : share * (sizeBiased ? (bins.counts[index] ?? p("zero")) : p("one")),
  );
  const total = weights.reduce((sum, value) => sum + value, p("zero"));
  if (total <= p("zero")) return minimum;
  let point = rng.next() * total;
  for (let index = p("zero"); index < weights.length; index += p("one")) {
    const weight = weights[index]!;
    if (point < weight) {
      // In the five-and-six bin, the position within the bin picks the count.
      const count =
        index === bins.splitBinIndex && point / weight >= p("one") / p("two")
          ? bins.splitBinUpperCount
          : bins.counts[index]!;
      return Math.min(maximum, Math.max(minimum, count));
    }
    point -= weight;
  }
  return minimum;
}

function yearOfDate(date: IsoDate): number {
  return Number(date.slice(p("zero"), p("isoYearCharacters")));
}

function dateInYear(rng: SeededRng, year: number): IsoDate {
  return isoDateFromParts(
    year,
    rng.integer(p("one"), p("monthsPerYear") + p("one")),
    rng.integer(p("one"), p("kinBirthdayLatestDayOfMonth") + p("one")),
  );
}

/** A family of this many children, all born within this many years of the first. */
interface FamilyYears {
  readonly children: number;
  readonly years: number;
}

/** What every household's kin are drawn against: the options, the output and the date arithmetic the whole build shares. */
interface KinContext {
  readonly options: OpeningKinOptions;
  readonly out: OpeningKin;
  readonly startedAt: ReturnType<typeof makeIsoDate>;
  readonly agesOn: IsoDate;
  readonly adultAge: number;
  readonly archiveDays: number;
  readonly interval: number;
  /** The least years between two births in one family. */
  readonly leastGapYears: number;
  readonly minParentAge: number;
  readonly maxMotherAge: number;
  readonly yearsBetween: (
    r: SeededRng,
    from: number,
    to: number,
    within?: FamilyYears,
  ) => number;
  readonly afterYears: (date: string, years: number) => IsoDate;
  readonly ageAt: (date: string) => number;
  readonly ageOf: (row: Dated) => number;
  /** Whether these parents can have had this child, whichever birthday one of them or the child has in their year. */
  readonly couldHave: (
    parents: readonly IsoDate[],
    childBirth: IsoDate,
  ) => boolean;
  readonly parentBornBefore: (
    birthDate: IsoDate,
    childBirth: IsoDate,
  ) => IsoDate;
  readonly relate: (
    a: Dated,
    b: Dated,
    aToB: KinRelation,
    bToA: KinRelation,
  ) => void;
  readonly addParents: (childId: PersonId, parents: readonly Dated[]) => void;
  readonly parentOf: (
    parent: Dated,
    child: Dated,
    relation: KinRelation,
  ) => void;
}

/** One household's kin: the shared context, the household, its own draws and the steps that make its relatives. */
interface KinHousehold extends KinContext {
  readonly household: KinHouseholdInput;
  readonly rng: SeededRng;
  readonly adults: KinHouseholdInput["members"];
  readonly children: KinHouseholdInput["members"];
  readonly nameKin: KinNamer;
  readonly stayed: (
    key: string,
    age: number,
    fromAge?: number,
    given?: number,
  ) => boolean;
  readonly newHome: (key: string, local: boolean) => Home;
  readonly homeOf: (person: KinPerson) => Home;
  readonly makePerson: (
    key: string,
    gender: string,
    birthDate: IsoDate,
    familyName: string | null,
    home: Home,
    takenGivenNames?: readonly string[],
  ) => KinPerson;
  readonly drawnGender: (r: SeededRng) => string;
}

/** Each adult's family of origin: living parents and siblings. */
function kinOfOrigins(house: KinHousehold) {
  const {
    addParents,
    adultAge,
    adults,
    afterYears,
    ageAt,
    ageOf,
    archiveDays,
    children,
    drawnGender,
    homeOf,
    household,
    interval,
    leastGapYears,
    makePerson,
    maxMotherAge,
    minParentAge,
    nameKin,
    newHome,
    options,
    out,
    couldHave,
    parentBornBefore,
    parentOf,
    relate,
    rng,
    startedAt,
    agesOn,
    stayed,
    yearsBetween,
  } = house;
  adults.forEach((adult, index) => {
    const r = rng.fork(`origin:${index}`);
    const birthYear = yearOfDate(adult.birthDate);
    const age = ageOf(adult);
    const drawnFirstAge = Math.max(
      minParentAge,
      firstBirthAge(birthYear) + normal(r) * p("kinFirstBirthAgeSdYears"),
    );
    const motherCohort = Math.round(birthYear - drawnFirstAge - interval);
    const sibship = drawCount(r, completedRow(motherCohort), p("one"), true);
    // A mother has all her children by the end of her childbearing years:
    // she begins early enough for this many, and a large family's are closer
    // together where the gaps drawn would run past those years.
    const firstAge = Math.min(
      drawnFirstAge,
      maxMotherAge - (sibship - p("one")) * leastGapYears,
    );
    const family = { children: sibship, years: maxMotherAge - firstAge };
    const order = r.integer(p("one"), sibship + p("one"));
    const sr0 = r.fork("spacing");
    const oldestBirth =
      order === p("one")
        ? adult.birthDate
        : afterYears(
            adult.birthDate,
            yearsBetween(sr0, order, p("one"), family),
          );
    // Early enough, too, for every grown one of them to have room around
    // whichever birthday this one has.
    const lastGrown = yearsBefore(startedAt, adultAge);
    let grown = order;
    while (
      grown < sibship &&
      afterYears(
        adult.birthDate,
        yearsBetween(sr0, order, grown + p("one"), family),
      ) <= lastGrown
    )
      grown += p("one");
    const firstNeeded = [
      oldestBirth,
      addDays(lastGrown, -grown * p("siblingBirthGapDays")),
    ].sort()[p("zero")]!;
    const motherAge = firstAge + yearsBetween(sr0, p("one"), order, family);
    // A partner who joined the household brought their own birth surname.
    let lineName: string | null =
      household.couple && index === p("one") ? null : adult.familyName;
    const outside = options.bornOutside?.(adult.id);
    const parentsNear =
      !outside &&
      stayed(
        `origin:${index}`,
        age,
        adultAge,
        options.bornOutside ? (options.bornInStateShare ?? p("one")) : p("one"),
      );
    const parentsHome = newHome(`origin:${index}:parents`, parentsNear);
    out.birthplaces.set(
      adult.id,
      outside ?? (parentsNear ? options.townId : parentsHome.row.placeId),
    );
    // A marriage that ended leaves the father in a home of his own.
    const married = age + yearsBetween(sr0, p("one"), order, family);
    const apart = r.fork("marriage").next() >= marriageIntact(married);
    const parents: KinPerson[] = [];
    const drawnParent = (role: "father" | "mother", parentAge: number) => {
      const pr = r.fork(role);
      return {
        role,
        parentAge,
        draw: pr.next(),
        birthDate: parentBornBefore(
          dateInYear(pr, birthYear - Math.round(parentAge)),
          firstNeeded,
        ),
      };
    };
    const mother = drawnParent("mother", motherAge);
    const father = drawnParent(
      "father",
      motherAge + p("kinPaternalAgeGapYears"),
    );
    // A father who can't have had the oldest child with her at her age then
    // is drawn again among those near her age.
    if (!couldHave([mother.birthDate, father.birthDate], firstNeeded)) {
      father.birthDate = birthdayNearParent(
        r.fork("father:near-in-age"),
        agesOn,
        mother.birthDate,
        true,
        firstNeeded,
      );
      father.parentAge = birthYear - yearOfDate(father.birthDate);
    }
    for (const { role, parentAge, draw, birthDate: parentBirth } of [
      father,
      mother,
    ]) {
      const gender = role === "father" ? MALE : FEMALE;
      const ageAtBirth = ageOnDate(parentBirth, adult.birthDate);
      const currentAge = ageAt(parentBirth);
      if (
        !survivesAt(
          draw,
          gender,
          yearOfDate(parentBirth),
          ageAtBirth,
          currentAge,
        )
      ) {
        const through = diedInWindow(
          draw,
          gender,
          yearOfDate(parentBirth),
          ageAtBirth,
          currentAge,
          archiveDays / p("daysPerMeanYear"),
        );
        if (through !== null) {
          const stableKey = `${household.stableKey}:kin:origin:${index}:${role}`;
          const birthDate = parentBirth;
          const named = nameKin({
            stableKey,
            gender,
            birthDate,
            familyName: lineName,
          });
          out.deaths.push({
            personId: createStableId(
              "person",
              `${options.worldId}:${stableKey}`,
            ),
            survivorId: adult.id,
            relation: role,
            stableKey,
            givenName: named.givenName,
            familyName: named.familyName,
            birthDate,
            gender,
            date: addDays(
              addDays(startedAt, -archiveDays),
              Math.round(through * archiveDays),
            ),
          });
        }
        continue;
      }
      const sinceGrown = parentAge + Math.max(age - adultAge, p("zero"));
      const parent = makePerson(
        `origin:${index}:${role}`,
        gender,
        parentBirth,
        lineName,
        apart && role === "father"
          ? newHome(
              `origin:${index}:${role}`,
              parentsNear &&
                stayed(`origin:${index}:${role}`, parentAge + age, sinceGrown),
            )
          : parentsHome,
      );
      lineName = parent.familyName;
      parents.push(parent);
      parentOf(parent, adult, R.parent);
      for (const child of children)
        relate(parent, child, R.grandparent, R.grandchild);
    }
    addParents(adult.id, parents);
    // Parents still married live together as partners, so the engines
    // that read couples (moves, births) see them as one (every life is
    // simulated, owner, Nov 1).
    if (!apart && parents.length === p("two")) {
      const [a, b] = [...parents].sort((x, y) => x.id.localeCompare(y.id));
      out.partnerLinks.push({
        id: createStableId(
          "kinship",
          `${options.worldId}:opening-kin:partner:${a!.id}:${b!.id}`,
        ),
        personIds: [a!.id, b!.id],
      });
    }
    const minorParentHome = parents.some(
      (row) => row.householdId === parentsHome.row.id,
    )
      ? parentsHome
      : parents[0]
        ? homeOf(parents[0])
        : undefined;
    let adultSiblingHome: Home | undefined;
    let guardian: KinPerson | undefined;
    const siblingNames = adult.givenName ? [adult.givenName] : [];
    for (let j = p("one"); j <= sibship; j += p("one")) {
      if (j === order) continue;
      const sr = r.fork(`sibling:${j}`);
      const birthDate = afterYears(
        adult.birthDate,
        yearsBetween(sr0, order, j, family),
      );
      if (birthDate > startedAt) continue;
      const gender = drawnGender(sr.fork("identity"));
      if (
        !survives(
          sr,
          gender,
          yearOfDate(birthDate),
          p("zero"),
          ageAt(birthDate),
        )
      )
        continue;
      // A minor sibling lives with a living parent or an older adult sibling.
      // If neither survived, they live with a living adult aunt or uncle in
      // parentsHome rather than alone or being dropped.
      const siblingAge = ageAt(birthDate);
      let minorHome =
        minorParentHome ??
        adultSiblingHome ??
        (guardian ? parentsHome : undefined);
      if (siblingAge < adultAge && !minorHome) {
        const gr = r.fork("guardian");
        const guardianGender = drawnGender(gr.fork("identity"));
        const guardianBirth = parentBornBefore(
          dateInYear(gr, birthYear - Math.round(motherAge)),
          oldestBirth,
        );
        guardian = makePerson(
          `origin:${index}:guardian`,
          guardianGender,
          guardianBirth,
          lineName,
          parentsHome,
        );
        relate(guardian, adult, R.auntUncle, R.nieceNephew);
        minorHome = parentsHome;
      }
      const sibling = makePerson(
        `origin:${index}:sibling:${j}`,
        gender,
        birthDate,
        lineName,
        siblingAge < adultAge && minorHome
          ? minorHome
          : newHome(
              `origin:${index}:sibling:${j}`,
              stayed(`origin:${index}:sibling:${j}`, siblingAge)
                ? parentsNear
                : false,
            ),
        siblingNames,
      );
      if (siblingAge >= adultAge && !adultSiblingHome)
        adultSiblingHome = homeOf(sibling);
      if (guardian && siblingAge < adultAge && minorHome === parentsHome)
        relate(guardian, sibling, R.auntUncle, R.nieceNephew);
      siblingNames.push(sibling.givenName);
      relate(sibling, adult, R.sibling, R.sibling);
      for (const child of children)
        relate(sibling, child, R.auntUncle, R.nieceNephew);
      addParents(sibling.id, parents);
      for (const parent of parents) parentOf(parent, sibling, R.parent);
    }
  });
}

/** Children born to each parent unit who live elsewhere, and their children. */
function kinElsewhere(house: KinHousehold) {
  const {
    agesOn,
    startedAt,
    adultAge,
    minParentAge,
    maxMotherAge,
    yearsBetween,
    afterYears,
    ageAt,
    ageOf,
    couldHave,
    parentBornBefore,
    relate,
    addParents,
    parentOf,
    household,
    rng,
    adults,
    children,
    nameKin,
    stayed,
    newHome,
    homeOf,
    makePerson,
    drawnGender,
  } = house;
  const units = household.couple
    ? [{ key: "couple", parents: adults, here: children }]
    : adults.map((adult, index) => ({
        key: `adult:${index}`,
        parents: [adult],
        here: index === p("zero") ? children : [],
      }));
  for (const unit of units) {
    if (!unit.parents.length) continue;
    const dr = rng.fork(`descendants:${unit.key}`);
    const reference =
      unit.parents.find((row) => row.gender === FEMALE) ??
      unit.parents[p("zero")]!;
    const refYear = yearOfDate(reference.birthDate);
    const shift =
      reference.gender === FEMALE
        ? p("zero")
        : p("kinMaleFertilityAgeShiftYears");
    const familyName = unit.parents[p("zero")]!.familyName;
    let otherParent: KinPerson | undefined;
    let otherParentDrawn = false;
    const other = (firstBirth: IsoDate) => {
      if (household.couple || otherParentDrawn) return otherParent;
      otherParentDrawn = true;
      const or = dr.fork("other-parent");
      const gender = reference.gender === MALE ? FEMALE : MALE;
      const gap = p("kinPaternalAgeGapYears");
      let birthDate = dateInYear(
        or,
        refYear + Math.round(gender === MALE ? -gap : gap),
      );
      for (const child of unit.here)
        birthDate = parentBornBefore(birthDate, child.birthDate);
      // Someone who can't have had their first child with this parent is
      // drawn again among those near their age.
      if (!couldHave([reference.birthDate, birthDate], firstBirth))
        birthDate = birthdayNearParent(
          or.fork("near-in-age"),
          agesOn,
          reference.birthDate,
          gender === MALE,
          firstBirth,
        );
      if (
        !survives(
          or,
          gender,
          yearOfDate(birthDate),
          p("zero"),
          ageAt(birthDate),
        )
      )
        return undefined;
      const home = newHome(
        `${unit.key}:other-parent`,
        stayed(`${unit.key}:other-parent`, ageAt(birthDate)),
      );
      otherParent = makePerson(
        `${unit.key}:other-parent`,
        gender,
        birthDate,
        null,
        home,
      );
      // A teen co-parent keeps their drawn age and lives with their own adult parent.
      if (ageAt(birthDate) < adultAge) {
        const otherYear = yearOfDate(birthDate);
        const parentBirth = parentBornBefore(
          dateInYear(
            or.fork("parent"),
            otherYear - Math.round(firstBirthAge(otherYear)),
          ),
          birthDate,
        );
        const guardian = makePerson(
          `${unit.key}:other-parent:parent`,
          drawnGender(or.fork("parent-identity")),
          parentBirth,
          otherParent.familyName,
          home,
        );
        parentOf(guardian, otherParent, R.parent);
        addParents(otherParent.id, [guardian]);
        for (const child of unit.here)
          relate(guardian, child, R.grandparent, R.grandchild);
      }
      return otherParent;
    };
    const oldestRow = unit.here.length
      ? unit.here.reduce((a, b) => (a.birthDate <= b.birthDate ? a : b))
      : undefined;
    for (const child of unit.here) {
      const second = other(oldestRow!.birthDate);
      addParents(child.id, second ? [...unit.parents, second] : unit.parents);
      if (second) parentOf(second, child, R.otherParent);
    }
    // The days a child living elsewhere can have been born: from the first
    // these parents could have had one to the last of the mother's years. A
    // couple's minor children live with them, and when parents part the mother
    // keeps the minor children (the data's custody note), so only a single
    // father's minor children can live elsewhere, with their mother.
    const minorsElsewhere = !household.couple && reference.gender !== FEMALE;
    const dayOf = (date: string) => daysBetween(startedAt, makeIsoDate(date));
    const firstBirthOf = (second: KinPerson | undefined) =>
      openingFirstBirth(
        agesOn,
        [...unit.parents, ...(second ? [second] : [])].map(
          (parent) => parent.birthDate,
        ),
      );
    const earliest = () => firstBirthOf(otherParent);
    const lastGrownDay = dayOf(yearsBefore(startedAt, adultAge));
    const lastDay = Math.min(
      minorsElsewhere ? p("zero") : lastGrownDay,
      dayOf(isoDateFromParts(refYear + shift + maxMotherAge, 12, 31)),
    );
    const hereDays = unit.here.map((child) => dayOf(child.birthDate));
    // They had no more children than they had years for.
    const total = drawCount(
      dr,
      fertilityRowForAge(ageOf(reference) - shift, refYear + shift),
      unit.here.length,
      false,
      unit.here.length + birthsWithRoom(dayOf(earliest()), lastDay, hereDays),
    );
    const oldest = oldestRow ? yearOfDate(oldestRow.birthDate) : undefined;
    const firstYear =
      oldest ?? refYear + Math.round(firstBirthAge(refYear) + shift);
    const spacing = dr.fork("spacing");
    // The first child of a family with no one here yet is placed in a year;
    // every other child is a drawn gap before or after a child already placed.
    const anchorDate: IsoDate =
      oldestRow?.birthDate ?? dateInYear(dr.fork("anchor"), firstYear);
    const childNames = unit.here.flatMap((child) => child.givenName ?? []);
    const born: { i: number; date: IsoDate; other: KinPerson | undefined }[] =
      [];
    for (let i = p("one"); i <= total - unit.here.length; i += p("one")) {
      let date =
        oldest === undefined
          ? afterYears(anchorDate, yearsBetween(spacing, p("one"), i))
          : afterYears(anchorDate, yearsBetween(spacing, i, p("zero")));
      const parentAge = yearOfDate(date) - refYear - shift;
      if (parentAge < minParentAge || parentAge > maxMotherAge) continue;
      if (date > startedAt) continue;
      if (born.length >= birthsWithRoom(dayOf(earliest()), lastDay, hereDays))
        continue;
      // Too early for these parents to have had together: drawn again among
      // the days they could have.
      if (date < earliest())
        date = addDays(
          startedAt,
          dr
            .fork(`child:${i}:birth-again`)
            .integer(dayOf(earliest()), lastDay + p("one")),
        );
      if (ageAt(date) < adultAge && (!minorsElsewhere || !other(date)))
        continue;
      // Every grown one of them has room around whichever birthday one of
      // them at home chooses.
      const grown = [...unit.here.map((child) => child.birthDate)]
        .concat(born.map((row) => row.date))
        .filter((birth) => ageAt(birth) >= adultAge).length;
      if (
        ageAt(date) >= adultAge &&
        grown >= birthsAroundAnyOne(lastGrownDay - dayOf(earliest()))
      )
        continue;
      born.push({ i, date, other: otherParent });
    }
    const birthDates = spacedSiblingBirths(
      startedAt,
      born.map((row) => row.date),
      born.map((row) => firstBirthOf(row.other)),
      unit.here.map((child) => child.birthDate),
    );
    for (const [n, { i, other: second }] of born.entries()) {
      const cr = dr.fork(`child:${i}`);
      const birthDate = birthDates[n]!;
      const year = yearOfDate(birthDate);
      const childAge = ageAt(birthDate);
      const gender = drawnGender(cr.fork("identity"));
      if (!survives(cr, gender, year, p("zero"), childAge)) continue;
      const child = makePerson(
        `${unit.key}:child:${i}`,
        gender,
        birthDate,
        familyName,
        childAge < adultAge
          ? homeOf(second!)
          : newHome(
              `${unit.key}:child:${i}`,
              stayed(`${unit.key}:child:${i}`, childAge),
            ),
        childNames,
      );
      childNames.push(child.givenName);
      for (const parent of unit.parents) parentOf(parent, child, R.parent);
      if (second) parentOf(second, child, R.otherParent);
      addParents(child.id, second ? [...unit.parents, second] : unit.parents);
      for (const sibling of unit.here)
        relate(child, sibling, R.sibling, R.sibling);
      if (childAge < adultAge) continue;
      const gshift =
        gender === FEMALE ? p("zero") : p("kinMaleFertilityAgeShiftYears");
      const grandchildren = drawCount(
        cr,
        fertilityRowForAge(childAge - gshift, year + gshift),
        p("zero"),
        false,
      );
      const gfirst = year + Math.round(firstBirthAge(year) + gshift);
      // A daughter's children share their father's surname, drawn once.
      const gfamily =
        gender === MALE || grandchildren === p("zero")
          ? child.familyName
          : nameKin({
              stableKey: `${child.stableKey}:children-father`,
              gender: MALE,
              birthDate: child.birthDate,
              familyName: null,
            }).familyName;
      const grandchildNames: string[] = [];
      for (let g = p("one"); g <= grandchildren; g += p("one")) {
        const gr = cr.fork(`grandchild:${g}`);
        const gspacing = cr.fork("grandchild-spacing");
        const gdate =
          g === p("one")
            ? dateInYear(gr, gfirst)
            : afterYears(
                dateInYear(cr.fork(`grandchild:${p("one")}`), gfirst),
                yearsBetween(gspacing, p("one"), g),
              );
        const gyear = yearOfDate(gdate);
        if (gdate > startedAt || gyear - year - gshift > maxMotherAge) continue;
        const ggender = drawnGender(gr.fork("identity"));
        if (!survives(gr, ggender, gyear, p("zero"), ageAt(gdate))) continue;
        const grandchild = makePerson(
          `${unit.key}:child:${i}:grandchild:${g}`,
          ggender,
          gdate,
          gfamily,
          homeOf(child),
          grandchildNames,
        );
        grandchildNames.push(grandchild.givenName);
        parentOf(child, grandchild, R.parent);
        addParents(grandchild.id, [child]);
        for (const parent of unit.parents)
          relate(parent, grandchild, R.grandparent, R.grandchild);
      }
    }
  }
}

export function buildOpeningKin(
  households: readonly KinHouseholdInput[],
  options: OpeningKinOptions,
): OpeningKin {
  stopgap("SG-P15-kin-generation");
  const out: OpeningKin = {
    people: [],
    households: [],
    parentChildLinks: [],
    partnerLinks: [],
    relations: [],
    parentsOf: new Map(),
    deaths: [],
    birthplaces: new Map(),
  };
  // Each kin household by id, as it is made: a person's home is found by id,
  // not by searching every household made so far.
  const homesById = new Map<string, OpeningKin["households"][number]>();
  const startedAt = makeIsoDate(options.startedAt);
  const adultAge = p("votingAge");
  const archiveDays = pastParameters.pastArchiveDays.value;
  const interval = p("kinInterbirthYears");
  // The years between one child and the next of a family: never less than the
  // fewest days between siblings, and a wait above that drawn per gap, so a
  // family's own spacing differs from its neighbors' and close siblings
  // exist. The mean gap stays `interval`.
  const daysPerYear = p("daysPerMeanYear");
  const leastGapYears = p("siblingBirthGapDays") / daysPerYear;
  const waitYears = (r: SeededRng, k: number) =>
    -Math.log(1 - r.fork(`gap:${k}`).next()) * (interval - leastGapYears);
  /**
   * The years from child `from` to child `to` of one family (positive when
   * `to` is younger). Where the family's births all fall `within` so many
   * years and the waits drawn would run past them, every wait is shorter by
   * the same share.
   */
  const yearsBetween = (
    r: SeededRng,
    from: number,
    to: number,
    within?: FamilyYears,
  ) => {
    let share = 1;
    if (within) {
      let waits = 0;
      for (let k = 1; k < within.children; k += 1) waits += waitYears(r, k);
      const room = within.years - (within.children - 1) * leastGapYears;
      if (waits > room) share = room / waits;
    }
    let years = 0;
    for (let k = Math.min(from, to); k < Math.max(from, to); k += 1)
      years += leastGapYears + share * waitYears(r, k);
    return from <= to ? years : -years;
  };
  /** A date this many years after another, whole days. */
  const afterYears = (date: string, years: number) =>
    addDays(makeIsoDate(date), Math.round(years * daysPerYear)) as IsoDate;
  const minParentAge = OPENING_KIN.fertilityByAge.rows[p("zero")]!.minAge;
  const maxMotherAge = OPENING_KIN.fertilityByAge.completedFromAge;
  const ageAt = (date: string) => ageOnDate(makeIsoDate(date), startedAt);
  const ageOf = (row: Dated) => ageAt(row.birthDate);

  // Generated birthdays use days 1–28. Keep the drawn month and day, but
  // move a generated parent back enough whole years for their oldest child.
  // Ages on the day a player chooses from are compared, so it holds for every birthday of
  // theirs or the child's that keeps their age.
  const { agesOn } = options;
  const parentBornBefore = (birthDate: IsoDate, childBirth: IsoDate) => {
    const age = ageOnDate(birthDate, agesOn);
    const needed = ageOnDate(childBirth, agesOn) + parentChildGapYears([age]);
    return yearsBefore(birthDate, Math.max(needed - age, p("zero")));
  };
  const couldHave = (parents: readonly IsoDate[], childBirth: IsoDate) =>
    childBirth >= openingFirstBirth(agesOn, parents);

  const relate = (a: Dated, b: Dated, aToB: KinRelation, bToA: KinRelation) => {
    const date = a.birthDate > b.birthDate ? a.birthDate : b.birthDate;
    out.relations.push({ personId: b.id, otherId: a.id, relation: aToB, date });
    out.relations.push({ personId: a.id, otherId: b.id, relation: bToA, date });
  };
  const addParents = (childId: PersonId, parents: readonly Dated[]) => {
    const list = out.parentsOf.get(childId) ?? [];
    for (const parent of parents)
      if (!list.includes(parent.id)) list.push(parent.id);
    out.parentsOf.set(childId, list);
  };
  const linkParent = (parent: Dated, child: Dated) =>
    out.parentChildLinks.push({
      id: createStableId(
        "kinship",
        `${options.worldId}:opening-kin:${parent.id}:${child.id}`,
      ),
      parentId: parent.id,
      childId: child.id,
    });
  const parentOf = (parent: Dated, child: Dated, relation: KinRelation) => {
    relate(parent, child, relation, R.child);
    linkParent(parent, child);
  };

  const kin: KinContext = {
    options,
    out,
    startedAt,
    agesOn,
    adultAge,
    archiveDays,
    interval,
    leastGapYears,
    minParentAge,
    maxMotherAge,
    yearsBetween,
    afterYears,
    ageAt,
    ageOf,
    couldHave,
    parentBornBefore,
    relate,
    addParents,
    parentOf,
  };

  for (const household of households) {
    const rng = new SeededRng(options.seed).fork(
      `${OPENING_KIN.version}:${household.stableKey}`,
    );
    const adults = household.members.filter((row) => row.role === "adult");
    const children = household.members.filter((row) => row.role === "child");

    // No two relatives share a full name (owner, Nov 16: partner and sister
    // were both "Ashley Lucas"): a name already carried by someone in this
    // household or its kin is drawn again with that given name taken.
    const usedNames = new Set(
      household.members.flatMap((row) =>
        row.givenName ? [fullNameKey(row.givenName, row.familyName)] : [],
      ),
    );
    const nameKin: KinNamer = (input) => {
      const taken = [...(input.takenGivenNames ?? [])];
      let named = options.name({ ...input, takenGivenNames: taken });
      for (
        let tries = 0;
        usedNames.has(fullNameKey(named.givenName, named.familyName)) &&
        tries < MAX_NAME_REDRAWS;
        tries += 1
      ) {
        taken.push(named.givenName);
        named = options.name({ ...input, takenGivenNames: taken });
      }
      usedNames.add(fullNameKey(named.givenName, named.familyName));
      return named;
    };

    const countyId = household.countyId ?? options.countyId;
    // Whether an adult has stayed where they grew up since turning adult (who
    // lives near whom at the opening). When someone who left came to the
    // county is run by the moves engine's rule before the start
    // (src/core2/past-moves.ts, history-past-moves), not drawn here.
    // `given`: the share of people this one is already known to be among
    // (born in the state), whose chance of staying is the whole chance over it.
    const stayed = (
      key: string,
      age: number,
      fromAge = adultAge,
      given = p("one"),
    ) => {
      const rates = options.departurePerYearByAge;
      const line = -Math.log(p("one") - rng.fork(`${key}:stayed`).next());
      if (moveHazard(rates, fromAge, age) + Math.log(given) < line) return true;
      return false;
    };
    const newHome = (key: string, local: boolean): Home => {
      const row = {
        id: createStableId(
          "household",
          `${options.worldId}:${household.stableKey}:kin:${key}`,
        ),
        // Nearby kin live in the county; where the town has no county record
        // they live elsewhere in the state, never in the town itself, so the
        // town holds only its own drawn households (its Census population).
        placeId: local
          ? (countyId ?? options.stateId ?? options.townId)
          : (options.stateId ?? countyId ?? options.townId),
        memberIds: [] as PersonId[],
      };
      out.households.push(row);
      homesById.set(row.id, row);
      return { row, ...(local && countyId ? { countyId } : {}) };
    };
    const homeOf = (person: KinPerson): Home => ({
      row: homesById.get(person.householdId)!,
      ...(person.countyId ? { countyId: person.countyId } : {}),
    });
    const makePerson = (
      key: string,
      gender: string,
      birthDate: IsoDate,
      familyName: string | null,
      home: Home,
      takenGivenNames: readonly string[] = [],
    ): KinPerson => {
      const stableKey = `${household.stableKey}:kin:${key}`;
      const named = nameKin({
        stableKey,
        gender,
        birthDate,
        familyName,
        takenGivenNames,
      });
      const row: KinPerson = {
        id: createStableId("person", `${options.worldId}:${stableKey}`),
        stableKey,
        givenName: named.givenName,
        familyName: named.familyName,
        birthDate,
        gender,
        placeId: home.row.placeId,
        ...(home.countyId ? { countyId: home.countyId } : {}),
        householdId: home.row.id,
      };
      home.row.memberIds.push(row.id);
      out.people.push(row);
      return row;
    };
    const drawnGender = (r: SeededRng) => generatePersonIdentity(r).gender;

    const house: KinHousehold = {
      ...kin,
      household,
      rng,
      adults,
      children,
      nameKin,
      stayed,
      newHome,
      homeOf,
      makePerson,
      drawnGender,
    };
    kinOfOrigins(house);
    kinElsewhere(house);
  }
  out.households = out.households.filter(
    (row) => row.memberIds.length > p("zero"),
  );
  return out;
}
