/**
 * The counted population drifts (PW-8). Once a month each place's counted
 * residents (the records the counts are read from) gain births and lose
 * deaths. How many comes from the counted people's own circumstances: each
 * woman's standing toward a child at the birth strength (no published birth
 * rate is read), and the life table's age curve moved by each person's own
 * records. Moving in and out is the counted-moves engine's. Fractions carry to
 * the next month. Which record changes follows that
 * record's own circumstances (age, work, children, means), never a roll; who
 * a newborn is comes from the world's seed, as all generation does. One row
 * per place per month records what happened; nothing is kept per counted
 * person per day.
 */
import { addDays, makeIsoDate } from "./kernel/dates";
import {
  bookCountedIllness,
  countedCourseDays,
  endCountedIllness,
  illInPlace,
} from "./counted-illness";
import { createStableId } from "./kernel/ids";
import { SeededRng } from "./kernel/rng";
import { drawCanonicalNamedIdentity } from "./person-names";
import { generatePersonIdentity } from "./gov-rules/person-identity";
import { parameter } from "./parameters";
import { bedroomsForHousehold, hudRentRowFor } from "./hud-rents";
import type { EntityId } from "./kernel/brands";
import {
  SSA_2023_MAX_AGE,
  ssa2023AnnualProbability,
} from "./health-mortality-table";
import { bookkeeping } from "./bookkeeping";
import { renewalParameter } from "./births-parameters";
import { weighUnplanned } from "./births-unplanned";
import {
  countedGroupIdOf,
  countedHouseholdCash,
  countedPayment,
} from "./counted-money";
import {
  DEFAULT_HEALTH_DATA,
  severityImpulse,
  youthCannabisShare,
} from "./modules/health";
import { inheritedTemperament } from "./opening-personality";
import {
  addCountedPerson,
  countedEstateOf,
  countedHouseholdsByPlace,
  countedPartDeath,
  householdIncome,
  incomeBandOn,
  removeCountedPerson,
  residentsRuntime,
} from "./modules/residents";
import {
  assignDeathCause,
  SERIOUS_EPISODE_REMAINING_DAYS,
} from "./death-cause";
import { settleCountedEstate } from "./estates";
import { deathWebFactor } from "./laws-in-force";
import type { ResidentHouseholdRecord } from "./residents";
import { webFactorFor } from "./outcome-web-reach";
import { housingHealthFactor } from "./housing-reads";
import { OUTCOME_WEB_MODULE_ID } from "./outcome-web-model";
import { outcomeWebFactor, placeOutcome } from "./modules/outcome-web-reads";
import { lawApplied } from "./law-reach/applied";
import { LAWS_MODULE_ID, lawChain, lawInForce } from "./modules/laws";
import type { ModuleRow } from "./module-data";
import type { CoreAPI, PersonId, PersonInput, PlaceId, Source } from "./types";
import { fullRelativesOf } from "./residents-reads";
export { fullRelativesOf } from "./residents-reads";

/** Housing statuses in a fixed order, for the counted death chance's cache key. */
const HOUSING_STATUSES = [
  "housed",
  "doubled-up",
  "sheltered",
  "unsheltered",
] as const;
/** A household housing does not weigh on: factor one, the chance's own cache slot. */
const UNSTRAINED = Object.freeze({ factor: 1, key: 0 });

/** Unit conversions only: HUD figures are dollars. */
const CENTS_PER_DOLLAR = 100,
  MS_PER_DAY = 86_400_000,
  /** The month the first run steps back by to find the illnesses already under way. */
  DAYS_PER_COUNT_MONTH = 30;
const RENEWAL_ID = "core2-renewal-v1";
/** The youngest age at which anybody becomes a parent. */
const YOUNGEST_PARENT_AGE = parameter("minimumParentAgeAtBirth");

const source = (date: string): Source => ({
  tag: "SOURCED",
  asOf: date,
  citation:
    "Counted population flows: births from each counted woman's own standing toward a child (age, children, partner, income, work, room) at the birth strength; deaths on the SSA period life table's age curve moved by each person's own conditions, care, coverage and housing. Records chosen by their circumstances.",
});

/** The monthly death record reaches the full people who already know its subject. */
export function notifyCountedDeaths(
  api: CoreAPI,
  row: { id: string; placeId: PlaceId; deaths: readonly string[] },
): void {
  for (const deceasedId of row.deaths) {
    // Unmet residents remain counted identities; a notification never fills
    // somebody in or gives them an invented past or medical cause.
    const deceased = api.state.husks.get(deceasedId);
    if (!deceased) continue;
    const witnessIds = fullRelativesOf(api, deceasedId);
    if (!witnessIds.length) continue;
    const kind = DEFAULT_HEALTH_DATA.deathEventKind;
    const id = `${kind}:${deceasedId}:${api.state.date}`;
    api.emit({
      id,
      kind,
      date: api.state.date,
      placeId: row.placeId,
      personIds: [deceasedId],
      witnessIds,
      publicRecord: true,
      news: true,
      ...severityImpulse(api, DEFAULT_HEALTH_DATA.deathSeverity),
      source: source(api.state.date),
      facts: { [`event:${id}:countsId`]: row.id },
    });
  }
}

/**
 * The chance of dying within the year at this age, by sex: the one hazard
 * function a full person's strain is built on (the SSA 2023 period table),
 * so a counted person and a full person of the same age and sex start from
 * the same curve. What differs between worlds is the people's own
 * conditions, care, coverage and housing, which scale it below.
 */
export function periodDeathChance(gender: string | undefined, age: number) {
  const key = gender === "male" ? "m" : "f";
  const at = `${key}:${age}`;
  let chance = deathChances.get(at);
  if (chance === undefined) {
    chance = Number(
      ssa2023AnnualProbability(
        Math.min(age, SSA_2023_MAX_AGE),
        gender === "male" ? "male" : "female",
      ),
    );
    deathChances.set(at, chance);
  }
  return chance;
}

const deathChances = new Map<string, number>();

/** Plain code-unit order: stable across machines, unlike locale order. */
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const monthlyShare = (perYear: number, months: number) =>
  1 - Math.pow(1 - Math.min(perYear, 1), 1 / months);

interface Carry {
  births: number;
  /** Real people born and dead in the place's counted tier since the opening (kept in play: the vital statistics read them). */
  born: number;
  died: number;
  /** Each cohort's expected deaths not yet realized, by `deathCohort` key. */
  deaths: Record<string, number>;
  /**
   * The month's counted teens and their past-month cannabis users, in real
   * people: the share a full teen is decided from (modules/health.ts) times
   * each member's count, and the web month record its factor stands on.
   */
  youthCannabis?: YouthCannabisCount;
}

/** Counted teens' past-month cannabis use in a place for one month. */
export interface YouthCannabisCount {
  month: string;
  teens: number;
  users: number;
  webRecordId: string | null;
}

/** The row of the death carry for debts that belong to no one living. */
const DEATH_POOL = "pool";

/** The cohort a counted person dies with: sex and birth year, the life table's own columns. */
const deathCohort = (person: PersonInput) =>
  `${person.looks?.gender === "male" ? "m" : "f"}:${person.birthDate.slice(0, 4)}`;

/** Whole years from birth to `date` (ISO strings; the same rule as ageOnDate). */
const ageOf = (person: Pick<PersonInput, "birthDate">, date: string) =>
  Number(date.slice(0, 4)) -
  Number(person.birthDate.slice(0, 4)) -
  (date.slice(5) < person.birthDate.slice(5) ? 1 : 0);

const fractionOf = (value: number) => value - Math.floor(value);

/** Whether a relative in a woman's counted household is her partner: an adult within one generation of her age. */
export function partnerByAge(
  woman: Pick<PersonInput, "birthDate">,
  other: Pick<PersonInput, "birthDate">,
  date: string,
): boolean {
  const age = ageOf(woman, date);
  return (
    ageOf(other, date) >= YOUNGEST_PARENT_AGE &&
    Math.abs(ageOf(other, date) - age) < YOUNGEST_PARENT_AGE
  );
}

/** A woman's partner in her counted household: a relative within one generation. */
function partnerOf(
  record: ResidentHouseholdRecord,
  woman: PersonInput,
  date: string,
): PersonInput | undefined {
  return record.people.find(
    (row) =>
      row.id !== woman.id &&
      woman.familyIds.includes(row.id) &&
      partnerByAge(woman, row, date),
  );
}

/** The numbers a birth standing reads every time, read once per place in the order it reads them. */
interface StandingParameters {
  readonly ageCenter: number;
  readonly ageSpread: number;
  readonly daysPerMeanYear: number;
  readonly ageWeight: number;
  readonly childWeight: number;
  readonly noChildPull: number;
  readonly perChildPull: number;
  readonly incomeWeight: number;
  readonly jobWeight: number;
  readonly roomWeight: number;
}

function standingParameters(api: CoreAPI): StandingParameters {
  return {
    ageCenter: renewalParameter(api, "renewalAgeCenter"),
    ageSpread: renewalParameter(api, "renewalAgeSpread"),
    daysPerMeanYear: renewalParameter(api, "daysPerMeanYear"),
    ageWeight: renewalParameter(api, "renewalAgeWeight"),
    childWeight: renewalParameter(api, "renewalChildWeight"),
    noChildPull: renewalParameter(api, "renewalNoChildPull"),
    perChildPull: renewalParameter(api, "renewalPerChildPull"),
    incomeWeight: renewalParameter(api, "renewalIncomeWeight"),
    jobWeight: renewalParameter(api, "renewalJobWeight"),
    roomWeight: renewalParameter(api, "renewalRoomWeight"),
  };
}

/** The parts of a counted household's standing toward a child, each from its record. */
interface BirthTerms {
  /** Where her age sits on the age curve, from -1 (far off) to 1 (its center). */
  readonly age: number;
  /** Her children in the household. */
  readonly children: number;
  /** Whether a partner lives with her. */
  readonly partner: boolean;
  /** Income against the place's median, work and the cost of one more room, weighted together. */
  readonly money: number;
}

function birthTerms(
  record: ResidentHouseholdRecord,
  woman: PersonInput,
  date: string,
  median: number,
  roomCost: number,
  p: StandingParameters,
): BirthTerms {
  const age = ageOf(woman, date);
  const distance = (age - p.ageCenter) / p.ageSpread;
  const children = record.people.filter(
    (row) =>
      woman.familyIds.includes(row.id) &&
      age - ageOf(row, date) >= YOUNGEST_PARENT_AGE,
  ).length;
  const wages = record.jobs.reduce((n, job) => n + job.wageDailyMinor, 0);
  const ratio = (wages * p.daysPerMeanYear) / median;
  const partner = partnerOf(record, woman, date);
  const employed = [woman, partner].filter(
    (row) => row && record.jobs.some((job) => job.personId === row.id),
  ).length;
  return {
    age: 2 * Math.exp(-distance * distance) - 1,
    children,
    partner: partner !== undefined,
    money:
      (p.incomeWeight * (ratio - 1)) / (ratio + 1) +
      p.jobWeight * (employed - 1) -
      (p.roomWeight * roomCost) / (wages * p.daysPerMeanYear + roomCost + 1),
  };
}

/**
 * How a counted household stands toward a child now, from its record: the
 * same reasons full couples weigh (age, children, partner, income against
 * the place's median, work, room), without a full person's memory.
 */
function birthStanding(
  api: CoreAPI,
  terms: BirthTerms,
  p: StandingParameters,
): number {
  return (
    p.ageWeight * terms.age +
    p.childWeight * (p.noChildPull - p.perChildPull * terms.children) +
    terms.money +
    // Read only without a partner, as it always was.
    (terms.partner ? 1 : -renewalParameter(api, "renewalWaitPull"))
  );
}

/** The strengths a counted woman's yearly birth pull reads, each term on its own. */
interface PullParameters {
  readonly strength: number;
  readonly agePeak: number;
  readonly ageSpread: number;
  readonly perAge: number;
  readonly partner: number;
}

function pullParameters(api: CoreAPI): PullParameters {
  return {
    strength: renewalParameter(api, "renewalCountedBirthStrength"),
    agePeak: renewalParameter(api, "renewalCountedBirthAgePeak"),
    ageSpread: renewalParameter(api, "renewalAgeSpread"),
    perAge: renewalParameter(api, "renewalCountedBirthLogPerAge"),
    partner: renewalParameter(api, "renewalCountedBirthLogPartner"),
  };
}

/**
 * A counted woman's yearly birth pull: the birth strength, falling away on
 * the log scale with the square of her distance from the age where births
 * peak, and raised when a partner lives with her. Her household's children,
 * money, work and room do not change how many births are owed (fitted over
 * many drawn places, they moved the total next to nothing); they decide
 * which households have them (`birthStanding`).
 */
function birthPull(age: number, partner: boolean, p: PullParameters): number {
  const distance = (age - p.agePeak) / p.ageSpread;
  return (
    p.strength *
    Math.exp(-p.perAge * distance * distance + (partner ? p.partner : 0))
  );
}

/** The numbers a counted woman's exposure reads, read once per place in the order it reads them. */
interface ExposureParameters {
  readonly ageCenter: number;
  readonly ageSpread: number;
  readonly moneyBufferDays: number;
  readonly one: number;
  readonly unplannedExposure: number;
}

function exposureParameters(api: CoreAPI): ExposureParameters {
  return {
    ageCenter: renewalParameter(api, "renewalAgeCenter"),
    ageSpread: renewalParameter(api, "renewalAgeSpread"),
    moneyBufferDays: renewalParameter(api, "moneyBufferDays"),
    one: renewalParameter(api, "one"),
    unplannedExposure: renewalParameter(api, "renewalUnplannedExposure"),
  };
}

/**
 * Exposure a counted partnered woman adds at a review: her age curve times
 * how little cushion her household has (cash against its costs), the same
 * terms a full couple's exposure reads.
 */
function countedExposure(
  record: ResidentHouseholdRecord,
  woman: PersonInput,
  /** One household's cash, from `countedHouseholdCash`. */
  cash: number,
  date: string,
  p: ExposureParameters,
): number {
  const distance = (ageOf(woman, date) - p.ageCenter) / p.ageSpread;
  const costs = record.people.reduce(
    (n, row) => n + row.livingCostDailyMinor,
    0,
  );
  const cushion = cash / (cash + costs * p.moneyBufferDays + p.one);
  return (
    p.unplannedExposure * Math.exp(-distance * distance) * (p.one - cushion)
  );
}
function applyCountedPlaceSetup(
  api: CoreAPI,
  carryTable: string,
  placeId: string,
) {
  const core = api.state,
    date = core.date,
    month = date.slice(0, 7);
  const p = (key: string) => renewalParameter(api, key);
  const months = p("monthsPerYear");
  const store = api.moduleState(RENEWAL_ID);
  // Counted women's pull is moved, as full ones' is, by how far the
  // place's own conditions (unemployment, home prices) have moved it.
  const webOn = core.modules.has(OUTCOME_WEB_MODULE_ID);
  const webBirths = webOn
    ? placeOutcome(api, placeId, "births.rate")
    : undefined;
  const webBirthsFactor = webOn
    ? outcomeWebFactor(api, placeId, "births.rate")
    : 1;
  const carryRow = store.table(carryTable).get(placeId);
  // Stored rows are read-only; work on a copy.
  const carry: Carry = {
    births: Number(carryRow?.births ?? 0),
    born: Number(carryRow?.born ?? 0),
    died: Number(carryRow?.died ?? 0),
    deaths: { ...((carryRow?.deaths as Record<string, number>) ?? {}) },
  };
  // Every counted person here, household by household (filled in below).
  const people: PersonInput[] = [];
  // A counted household stands for as many real ones as its weight says
  // (one model, two tiers): every expected count is in real people, and an
  // event in its record consumes that many.
  const weightOf = new Map<string, number>();
  /** Whether each counted household rents or owns, for the links that split on it. */
  const tenureOf = new Map<string, "rent" | "own">();
  const runtime = residentsRuntime(core);
  const counted = runtime?.store;
  // The household's income fifth, for the outcome web's factor on a death.
  const fifthOf = new Map<string, number>();
  return {
    core,
    date,
    month,
    p,
    months,
    store,
    webOn,
    webBirths,
    webBirthsFactor,
    carryRow,
    carry,
    people,
    weightOf,
    tenureOf,
    runtime,
    counted,
    fifthOf,
  };
}

function applyCountedPlacePeople(
  api: CoreAPI,
  placeId: string,
  households: CountedHouseholds,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
) {
  const { counted, tenureOf, runtime, people, weightOf, fifthOf, date } =
    fromSetup;
  for (const record of households) {
    const householdId = record.household.id;
    const members = record.people;
    const at = counted?.householdOf.get(householdId);
    const weight =
      at === undefined ? 1 : counted!.weightOf(counted!.households[at]!);
    const tenure =
      at === undefined ? undefined : counted!.households[at]!.tenure;
    // A household without a home is neither (as a removed dwelling reads).
    if (tenure !== undefined && tenure !== "none")
      tenureOf.set(householdId, tenure === "rent" ? "rent" : "own");
    // A group-quarters room's income is no household's: no fifth (a
    // zero-income room would read as the poorest).
    const fifth =
      at === undefined || counted!.households[at]!.quarters
        ? undefined
        : incomeBandOn(
            api,
            householdIncome(runtime!, counted!.households[at]!),
          );
    for (const person of members) {
      people.push(person);
      weightOf.set(person.id, weight);
      if (fifth !== undefined) fifthOf.set(person.id, fifth);
    }
  }
  // Each person's death cohort, worked out once this month.
  const cohortOf = new Map<PersonInput, string>();
  const cohortKey = (person: PersonInput) => {
    let key = cohortOf.get(person);
    if (key === undefined) cohortOf.set(person, (key = deathCohort(person)));
    return key;
  };
  // The renewal numbers, read at their first use here.
  const numbers: {
    standing?: StandingParameters;
    pull?: PullParameters;
    exposure?: ExposureParameters;
  } = {};
  // The web's factor on each member's chance of a serious illness, by age and fifth.
  const webDeath: { recordId: string | null } = { recordId: null };
  const webDeaths = (person: PersonInput, on: string) => {
    const found = deathWebFactor(
      api,
      placeId,
      ageOf(person, on),
      fifthOf.get(person.id),
    );
    webDeath.recordId ??= found.recordId;
    return found.factor;
  };
  const weightOfPerson = (person: PersonInput) => weightOf.get(person.id) ?? 1;
  // What housing weighs on each household's health this month (homelessness
  // item 5: a household without a home, and one evicted in the last years,
  // falls ill sooner), by the same factors a full person's strain takes.
  const housingOf = new Map<string, { factor: number; key: number }>();
  const housingStrain = (person: PersonInput, on: string) => {
    if (on !== date) return UNSTRAINED;
    let found = housingOf.get(person.householdId);
    if (!found) {
      const read = housingHealthFactor(api, person.householdId);
      found =
        read.status === "housed" && !read.evictedOn
          ? UNSTRAINED
          : {
              factor: read.factor,
              key:
                1 +
                HOUSING_STATUSES.indexOf(read.status) * 2 +
                (read.evictedOn ? 1 : 0),
            };
      housingOf.set(person.householdId, found);
    }
    return found;
  };
  return {
    cohortKey,
    numbers,
    webDeath,
    webDeaths,
    weightOfPerson,
    housingStrain,
  };
}

function applyCountedPlaceRecord(
  api: CoreAPI,
  placeId: string,
  households: CountedHouseholds,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
  fromPeople: ReturnType<typeof applyCountedPlacePeople>,
) {
  const { people, date, month, webBirthsFactor, webBirths, carry } = fromSetup;
  const { weightOfPerson } = fromPeople;
  const start = { people: people.length, households: households.length };
  const row = {
    id: `${placeId}:${month}`,
    placeId,
    month,
    date,
    startPeople: start.people,
    startHouseholds: start.households,
    births: [] as string[],
    deaths: [] as string[],
    /** The cause of each death this month, in real people, and by the dead person's id. */
    deathCauses: {} as Record<string, number>,
    causeOf: {} as Record<string, string>,
    /** Counted people who fell seriously ill this month, and who is ill at its end. */
    fellIll: [] as string[],
    /** At a place's first month: those already ill, their illness begun before the opening. */
    openingIll: [] as string[],
    /** The real people those illnesses stand for: a record's weight, or its share where fewer were ill. */
    openingIllPeople: 0,
    ill: 0,
    /** What each death left to the household that outlived it, by heir. */
    estates: [] as {
      deceasedId: string;
      heirId: string;
      amountMinor: number;
    }[],
    expected: { births: 0, deaths: 0 },
    /** The real women of childbearing age the counted women stood for. */
    women: 0,
    // The outcome web's factor on the place's birth rate this month, and
    // the web month record it was read from (null where the web is off).
    webBirths: webBirthsFactor,
    webRecordId: webBirths?.recordId ?? null,
    /** The web month record the deaths' factor was read from (null where it is off or moved nothing). */
    webDeathRecordId: null as string | null,
    endPeople: 0,
    endHouseholds: 0,
  };
  // Counted teens carry the share a full teen is decided from, times their count.
  const youth: YouthCannabisCount = {
    month,
    teens: 0,
    users: 0,
    webRecordId: null,
  };
  for (const person of people) {
    const found = youthCannabisShare(api, placeId, ageOf(person, date));
    if (!found) continue;
    const weight = weightOfPerson(person);
    youth.teens += weight;
    youth.users += weight * found.share;
    youth.webRecordId ??= found.recordId;
  }
  carry.youthCannabis = youth;
  return { row };
}

function applyCountedPlaceDeaths(
  api: CoreAPI,
  placeId: string,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
  fromPeople: ReturnType<typeof applyCountedPlacePeople>,
  fromRecord: ReturnType<typeof applyCountedPlaceRecord>,
) {
  const { counted, people, weightOf, fifthOf, date, carry, core } = fromSetup;
  const { weightOfPerson, cohortKey } = fromPeople;
  const { row } = fromRecord;

  // Deaths follow a serious illness, as a full person's do. The ill whose
  // course has run die now. Each cohort's life-table chance, times its
  // healthy members, is the share of an onset it is owed this month; an
  // illness goes to the cohort owed the most (largest remainder), so
  // illnesses fall on cohorts in proportion to their hazard and not only
  // on the oldest, and the fraction owed is carried forward. No dice.
  const lead = (person: PersonInput, on: string) =>
    countedCourseDays(ageOf(person, on));
  const byId = new Map(people.map((person) => [person.id, person]));
  // Each household's counted people in the same order, and the month's
  // dead so far, so a death reads its own household, not the whole town.
  const byHousehold = new Map<string, PersonInput[]>();
  for (const person of people) {
    const members = byHousehold.get(person.householdId);
    if (members) members.push(person);
    else byHousehold.set(person.householdId, [person]);
  }
  const dead = new Set<string>();
  const ill = new Map(
    illInPlace(api, placeId).map((found) => [found.id, found]),
  );
  for (const found of [...ill.values()].sort(
    (a, b) => compare(a.dueDate, b.dueDate) || compare(a.id, b.id),
  )) {
    const person = byId.get(found.id);
    if (!person) {
      // Filled in or moved away: the group no longer holds them.
      ill.delete(found.id);
      endCountedIllness(api, found.id);
      continue;
    }
    if (found.dueDate > date) continue;
    ill.delete(found.id);
    endCountedIllness(api, found.id);
    // An illness in part of the households a record stands for: that many
    // of its people die, by cause in real people, and the record stands
    // for that many fewer households (the people who lived with them stay
    // in the counts, in the group's other households).
    const whole = weightOfPerson(person);
    const inPart = found.share !== undefined && whole - found.share >= 1;
    // Another death in the household since this illness began left too few
    // households to spare its share: the whole record dies, and its cohort
    // pays for the people that adds.
    if (found.share !== undefined && !inPart) {
      const key = cohortKey(person);
      carry.deaths[key] = (carry.deaths[key] ?? 0) - (whole - found.share);
    }
    if (found.share !== undefined && inPart) {
      const died = assignDeathCause(api, {
        placeId,
        age: ageOf(person, date),
        incomeFifth: fifthOf.get(person.id),
        weight: found.share,
      });
      row.deathCauses[died.cause] =
        (row.deathCauses[died.cause] ?? 0) + found.share;
      carry.died += found.share;
      const part = countedPartDeath(core, person.id, found.share);
      if (part) {
        // The estate passes as a whole death's does, for the households
        // that share stands for, and the survivors hear of the death.
        settleCountedEstate(api, {
          deceasedId: person.id,
          placeId,
          estate: { ...part.estate, households: found.share },
        });
        if (part.survivors.length)
          api.emit({
            id: `event:${DEFAULT_HEALTH_DATA.countedDeathEventKind}:${person.id}:${date}`,
            date,
            kind: DEFAULT_HEALTH_DATA.countedDeathEventKind,
            personIds: [],
            placeId,
            topic: `${DEFAULT_HEALTH_DATA.topicPrefix}:${died.cause}`,
            desiredChange: `${DEFAULT_HEALTH_DATA.desiredChangePrefix}:${died.cause}`,
            ...severityImpulse(api, DEFAULT_HEALTH_DATA.deathSeverity),
            publicRecord: false,
            source: { ...DEFAULT_HEALTH_DATA.source, asOf: date },
            facts: {
              "counted-subject": person.id,
              "counted-household": person.householdId,
              "counted-perceivers": JSON.stringify(part.survivors),
            },
          });
        const kept = counted?.liveHousehold(person.householdId);
        if (kept)
          for (const member of byHousehold.get(person.householdId) ?? [])
            weightOf.set(member.id, counted!.weightOf(kept));
      }
      continue;
    }
    // The cause the town's age band is owed the most; the counts row keeps
    // it by cause (in real people) and by the person's id.
    const died = assignDeathCause(api, {
      placeId,
      age: ageOf(person, date),
      incomeFifth: fifthOf.get(person.id),
      weight: weightOfPerson(person),
    });
    row.deathCauses[died.cause] =
      (row.deathCauses[died.cause] ?? 0) + weightOfPerson(person);
    row.causeOf[person.id] = died.cause;
    carry.died += weightOfPerson(person);
    // Who lived with them and outlives them, still in the counts.
    const survivors = (byHousehold.get(person.householdId) ?? [])
      .filter((other) => other.id !== person.id && !dead.has(other.id))
      .map((other) => other.id);
    const estate = countedEstateOf(core, person.id);
    for (const heir of removeCountedPerson(core, person.id, row.id))
      row.estates.push({ deceasedId: person.id, ...heir });
    // The death taxes in force read the estate that passed to them.
    if (estate)
      settleCountedEstate(api, { deceasedId: person.id, placeId, estate });
    row.deaths.push(person.id);
    dead.add(person.id);
    // The death, for the household that outlives them: a private record
    // the people engines read (a counted death is no public notice).
    if (survivors.length)
      api.emit({
        id: `event:${DEFAULT_HEALTH_DATA.countedDeathEventKind}:${person.id}:${date}`,
        date,
        kind: DEFAULT_HEALTH_DATA.countedDeathEventKind,
        personIds: [],
        placeId,
        topic: `${DEFAULT_HEALTH_DATA.topicPrefix}:${died.cause}`,
        desiredChange: `${DEFAULT_HEALTH_DATA.desiredChangePrefix}:${died.cause}`,
        ...severityImpulse(api, DEFAULT_HEALTH_DATA.deathSeverity),
        publicRecord: false,
        source: { ...DEFAULT_HEALTH_DATA.source, asOf: date },
        facts: {
          "counted-subject": person.id,
          "counted-household": person.householdId,
          "counted-perceivers": JSON.stringify(survivors),
        },
      });
  }
  return { lead, byHousehold, dead, ill };
}

function applyCountedPlaceFall(
  api: CoreAPI,
  placeId: string,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
  fromPeople: ReturnType<typeof applyCountedPlacePeople>,
  fromRecord: ReturnType<typeof applyCountedPlaceRecord>,
  fromDeaths: ReturnType<typeof applyCountedPlaceDeaths>,
) {
  const { people, fifthOf, date, carry, months, carryRow } = fromSetup;
  const { weightOfPerson, cohortKey, housingStrain, webDeaths, webDeath } =
    fromPeople;
  const { row } = fromRecord;
  const { ill, dead, lead, byHousehold } = fromDeaths;
  // A record ill in part of its households is well in the rest.
  const well = people.filter(
    (person) =>
      (!ill.has(person.id) || ill.get(person.id)!.share !== undefined) &&
      !dead.has(person.id),
  );
  const owed: Record<string, number> = { ...carry.deaths };
  // The cohorts the latest `fall` weighed.
  let lastCohorts = new Map<string, PersonInput[]>();
  const fall = (
    healthy: PersonInput[],
    on: string,
    debts: Record<string, number>,
  ) => {
    const cohorts = new Map<string, PersonInput[]>();
    for (const person of healthy) {
      // Looking back before the opening, someone born since was not yet there to fall ill.
      if (person.birthDate > on) continue;
      const key = cohortKey(person);
      const cohort = cohorts.get(key);
      if (cohort) cohort.push(person);
      else cohorts.set(key, [person]);
    }
    let expected = 0;
    for (const [key, members] of cohorts) {
      // Each member's own chance at their own age, summed over the real
      // people the member stands for. A cohort shares sex and birth year,
      // so a member's chance depends only on their age and income fifth:
      // it is worked out once for each pair and summed in the same order.
      const chances = new Map<number, number>();
      const share = members.reduce((n, member) => {
        const age = ageOf(member, on),
          fifth = fifthOf.get(member.id),
          housing = housingStrain(member, on),
          slot = (age * 8 + (fifth ?? 7)) * 16 + housing.key;
        let chance = chances.get(slot);
        if (chance === undefined) {
          chance = monthlyShare(
            Math.min(
              1,
              periodDeathChance(member.looks?.gender, age) *
                webDeaths(member, on) *
                housing.factor,
            ),
            months,
          );
          chances.set(slot, chance);
        }
        return (
          n +
          chance * (weightOfPerson(member) - (ill.get(member.id)?.share ?? 0))
        );
      }, 0);
      expected += share;
      debts[key] = (debts[key] ?? 0) + share;
    }
    lastCohorts = cohorts;
    const sorted = new Set<string>();
    // The illnesses owed (the sum of every cohort's debt) begin, each in
    // the cohort owed the most, while the debt covers the real people the
    // next person stands for; a cohort that pays goes below zero and waits
    // its turn again. A cohort with nobody left owes nothing.
    for (;;) {
      let pick: string | undefined;
      for (const [key, debt] of Object.entries(debts))
        if (
          cohorts.get(key)?.length &&
          (pick === undefined ||
            debt > debts[pick]! ||
            (debt === debts[pick] && compare(key, pick) < 0))
        )
          pick = key;
      if (pick === undefined) break;
      // Sorted once, the first time it is picked: picks only take from it.
      // Those whose housing raised their chance (a household without a
      // home, or evicted lately) fall ill first, so the strain lands on
      // the household it weighs on, not on whoever in the cohort is next.
      const members = cohorts.get(pick)!;
      if (!sorted.has(pick)) {
        members.sort(
          (a, b) =>
            housingStrain(b, on).factor - housingStrain(a, on).factor ||
            compare(a.id, b.id),
        );
        sorted.add(pick);
      }
      // A record already ill in part waits for that illness to run its course.
      if (ill.has(members[0]!.id)) {
        members.shift();
        continue;
      }
      const owedNow = Object.values(debts).reduce((n, debt) => n + debt, 0);
      const whole = weightOfPerson(members[0]!);
      // A record that stands for more households than the deaths owed: the
      // whole people owed fall ill in that many of them (one model, two
      // tiers: a record dies by a person's rule, times its weight).
      // The cohort pays what it owes, rounded up to a person: never the
      // whole month's pool in one record, which put every death on the
      // oldest cohort and left the younger ones owed for a year.
      // A record that would be left standing for less than one household
      // falls ill whole, and its cohort pays for all of it: nobody in town
      // is a part of a person. Only when no whole person is owed does the
      // month stop.
      const payable = Math.min(
        Math.ceil(debts[pick]! - 1e-9),
        Math.floor(owedNow + 1e-9),
      );
      if (payable < 1) break;
      const take = Math.min(whole, payable);
      let share: number | undefined;
      if (whole - take >= 1) share = take;
      const person = members.shift()!;
      debts[pick]! -= share ?? whole;
      const due = addDays(makeIsoDate(on), lead(person, on));
      // An illness whose course ended before the first day played is a
      // death that happened before the opening: nobody here is booked.
      if (due <= date) continue;
      const illness = {
        id: person.id,
        placeId,
        onsetDate: makeIsoDate(on),
        dueDate: due,
        countsId: row.id,
        ...(share !== undefined ? { share } : {}),
      };
      bookCountedIllness(api, illness);
      ill.set(person.id, illness);
      (on === date ? row.fellIll : row.openingIll).push(person.id);
      if (on !== date) row.openingIllPeople += share ?? whole;
      // An illness begun today, for the person and the household they live
      // with: a private record the people engines read.
      if (on === date)
        api.emit({
          id: `event:${DEFAULT_HEALTH_DATA.countedOnsetEventKind}:${person.id}:${date}`,
          date,
          kind: DEFAULT_HEALTH_DATA.countedOnsetEventKind,
          personIds: [],
          placeId,
          topic: `${DEFAULT_HEALTH_DATA.topicPrefix}:${DEFAULT_HEALTH_DATA.unconditionedTopic}`,
          desiredChange: `${DEFAULT_HEALTH_DATA.desiredChangePrefix}:${DEFAULT_HEALTH_DATA.unconditionedTopic}`,
          ...severityImpulse(api, DEFAULT_HEALTH_DATA.onsetSeverity),
          publicRecord: false,
          source: { ...DEFAULT_HEALTH_DATA.source, asOf: date },
          facts: {
            "counted-subject": person.id,
            "counted-household": person.householdId,
            "counted-perceivers": JSON.stringify(
              (byHousehold.get(person.householdId) ?? [])
                .filter(
                  (other) => other.id !== person.id && !dead.has(other.id),
                )
                .map((other) => other.id),
            ),
          },
        });
    }
    return expected;
  };
  // The fraction of a person each cohort owes at the end of one looked-back
  // month is owed in the next, as it is in every month played; each month
  // starting from nothing dropped it and seeded about a fifth to a half too
  // few running illnesses at a small place. What is left after the last
  // looked-back month is not the year's: the first month starts from nothing.
  const lookedBack: Record<string, number> = {};
  // The first month of a place has people already ill: the illnesses that
  // began in the months before the opening and have not yet run out.
  // They are found by the same rule, month by month back from today.
  if (!carryRow)
    for (
      let back = Math.ceil(
        SERIOUS_EPISODE_REMAINING_DAYS.longest / DAYS_PER_COUNT_MONTH,
      );
      back > 0;
      back -= 1
    ) {
      const before = addDays(makeIsoDate(date), -back * DAYS_PER_COUNT_MONTH);
      fall(
        people.filter(
          (person) =>
            !ill.has(person.id) || ill.get(person.id)!.share !== undefined,
        ),
        before,
        lookedBack,
      );
    }
  row.expected.deaths = fall(
    well.filter(
      (person) =>
        !ill.has(person.id) || ill.get(person.id)!.share !== undefined,
    ),
    date,
    owed,
  );
  carry.deaths = owed;
  // A cohort with nobody left keeps no row, but what it owed or overpaid
  // stays in the town's pool, so the year's total still matches the tables.
  // The last fall weighed every well person not ill and born by today; the
  // rest of the well are added by hand.
  const present = new Set(lastCohorts.keys());
  for (const person of well)
    if (ill.has(person.id) || person.birthDate > date)
      present.add(cohortKey(person));
  for (const key of Object.keys(owed))
    if (key !== DEATH_POOL && !present.has(key)) {
      owed[DEATH_POOL] = (owed[DEATH_POOL] ?? 0) + owed[key]!;
      delete owed[key];
    }
  row.ill = ill.size;
  row.webDeathRecordId = webDeath.recordId;
}

function applyCountedPlaceBirths(
  api: CoreAPI,
  birthsTable: string,
  unplannedTable: string,
  placeId: string,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
  fromPeople: ReturnType<typeof applyCountedPlacePeople>,
  fromRecord: ReturnType<typeof applyCountedPlaceRecord>,
) {
  const { counted, tenureOf, date, carry, core, months, p, store, webOn } =
    fromSetup;
  const { weightOfPerson, numbers } = fromPeople;
  const { row } = fromRecord;

  // Births from causes, as a full couple weighs them (no published rate):
  // each counted woman who could carry a child adds her yearly pull, the
  // birth strength moved on the log scale by how her household stands toward
  // a child (age, children, partner, income against the place's median,
  // work, room) and by the outcome web's factor for her age and home; the
  // month's share of it, times the people she stands for, is owed, and the
  // households whose circumstances stand best toward a child have the births.
  const hud = hudRentRowFor(
    placeId as EntityId,
    api.state.seed,
    api.state.startedAt,
  );
  const median =
    hud?.veryLow4 != null
      ? hud.veryLow4 * CENTS_PER_DOLLAR * p("renewalMedianPerVeryLowLimit")
      : p("renewalMedianAnnualIncomeMinor");
  // No baby joins a dormitory, a cell or a nursing-home room.
  const current = (countedHouseholdsByPlace(core).get(placeId) ?? []).filter(
    (record) => !record.household.quarters,
  );
  const spacing = p("renewalCountedBirthSpacingDays");
  const today = Date.parse(date);
  /** The real women of childbearing age the counted women stand for. */
  let bearing = 0;
  const lastAge = p("renewalLastBirthAge");
  /** One more bedroom, a year, at the place's fair market rents. */
  const roomCostOf = (record: ResidentHouseholdRecord) => {
    const size = record.people.length;
    return hud
      ? Math.max(
          0,
          (hud.rents[bedroomsForHousehold(size + 1)]! -
            hud.rents[bedroomsForHousehold(size)]!) *
            CENTS_PER_DOLLAR *
            months,
        )
      : 0;
  };
  // A woman already carrying a counted pregnancy has no other birth until it
  // ends: she carries no pull toward another birth and is not exposed again.
  const already = new Set(
    store
      .table(unplannedTable)
      .rows()
      .filter((r) => r.placeId === placeId && r.status === "pregnant")
      .map((r) => String(r.motherId)),
  );
  // A continued pregnancy ends at term with a counted baby in the same
  // household. The women's pull counts every birth, planned or not, so each
  // delivery is charged to the month's birth carry: unplanned births are
  // part of the pull's total, never added to it.
  for (const pregnancy of store.table(unplannedTable).rows()) {
    if (
      pregnancy.placeId !== placeId ||
      pregnancy.status !== "pregnant" ||
      String(pregnancy.dueDate) > date
    )
      continue;
    // Her household by the store's index: a counted person id has one
    // counted member, and a counted member's household is live.
    const at =
      typeof pregnancy.motherId === "string"
        ? counted?.countedMember(pregnancy.motherId as PersonId)
        : undefined;
    const home =
      at === undefined
        ? undefined
        : counted!.households[counted!.household[at]!];
    const found =
      home && !home.gone && home.placeId === placeId
        ? counted!.householdView(home)
        : undefined;
    if (bookkeeping()) {
      const scanned = (countedHouseholdsByPlace(core).get(placeId) ?? []).find(
        (record) => record.people.some((kid) => kid.id === pregnancy.motherId),
      );
      if (scanned?.household.id !== found?.household.id)
        throw new Error(
          `A counted mother's household by index is not the one found by scanning: ${String(pregnancy.motherId)}`,
        );
    }
    const mother = found?.people.find((kid) => kid.id === pregnancy.motherId);
    if (!found || !mother) {
      // She was filled in as a full person or moved: the pregnancy leaves the group with her.
      store
        .table(unplannedTable)
        .put({ ...pregnancy, status: "left" } as unknown as ModuleRow);
      continue;
    }
    const partner = partnerOf(found, mother, date);
    carry.births -= Number(pregnancy.stands);
    carry.born += Number(pregnancy.stands);
    const baby = countedNewborn(api, found, mother, date);
    addCountedPerson(core, mother.householdId, baby);
    row.births.push(baby.id);
    store.table(birthsTable).put({
      id: `${baby.id}:birth`,
      childId: baby.id,
      counted: true,
      unplannedId: pregnancy.id,
      stands: Number(pregnancy.stands),
      motherId: mother.id,
      otherParentId: partner?.id ?? null,
      date,
      placeId,
      householdId: mother.householdId,
      countsId: row.id,
    });
    store.table(unplannedTable).put({
      ...pregnancy,
      status: "delivered",
      childId: baby.id,
    } as unknown as ModuleRow);
  }

  const mothers: {
    record: ResidentHouseholdRecord;
    woman: PersonInput;
    standing: number;
  }[] = [];
  for (const record of current) {
    const members = record.people;
    for (const woman of members) {
      if (woman.looks?.gender !== "female") continue;
      const age = ageOf(woman, date);
      if (age < YOUNGEST_PARENT_AGE || age >= lastAge) continue;
      bearing += weightOfPerson(woman);
      if (already.has(woman.id)) continue;
      const recent = members.some(
        (row) =>
          woman.familyIds.includes(row.id) &&
          (today - Date.parse(row.birthDate)) / MS_PER_DAY < spacing,
      );
      if (recent) continue;
      // The web's links land on each woman by her own age and home (a
      // recession delays births most among women in their early twenties;
      // dearer homes raise owners' births and lower renters').
      const webFactor = webOn
        ? webFactorFor(api, placeId, "births.rate", {
            age,
            sex: "female",
            tenure: tenureOf.get(woman.householdId),
          })
        : 1;
      const roomCost = roomCostOf(record);
      const terms = birthTerms(
        record,
        woman,
        date,
        median,
        roomCost,
        (numbers.standing ??= standingParameters(api)),
      );
      const standing = birthStanding(api, terms, numbers.standing);
      const pull = birthPull(
        age,
        terms.partner,
        (numbers.pull ??= pullParameters(api)),
      );
      row.expected.births +=
        monthlyShare(pull * webFactor, months) * weightOfPerson(woman);
      mothers.push({ record, woman, standing });
    }
  }
  mothers.sort(
    (a, b) => b.standing - a.standing || compare(a.woman.id, b.woman.id),
  );
  recordAbortionRestriction(api, placeId, bearing);
  row.women = bearing;
  carry.births += row.expected.births;
  const birthMothers = new Set<string>();
  for (const { record, woman } of mothers) {
    // A baby in a record stands for as many babies as the household does.
    const stands = weightOfPerson(woman);
    if (carry.births < stands) continue;
    carry.births -= stands;
    carry.born += stands;
    const baby = countedNewborn(api, record, woman, date);
    addCountedPerson(core, woman.householdId, baby);
    row.births.push(baby.id);
    birthMothers.add(woman.id);
    // The town's birth record: a counted baby has no plan or pregnancy of
    // its own, only the pull that counted it and the household it joined.
    store.table(birthsTable).put({
      id: `${baby.id}:birth`,
      childId: baby.id,
      counted: true,
      stands,
      motherId: woman.id,
      otherParentId: baby.familyIds[1] ?? null,
      date,
      placeId,
      householdId: woman.householdId,
      countsId: row.id,
    });
  }
  return {
    median,
    current,
    spacing,
    today,
    roomCostOf,
    already,
    birthMothers,
  };
}

function applyCountedPlaceExposure(
  api: CoreAPI,
  unplannedTable: string,
  exposureTable: string,
  placeId: string,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
  fromPeople: ReturnType<typeof applyCountedPlacePeople>,
  fromRecord: ReturnType<typeof applyCountedPlaceRecord>,
  fromBirths: ReturnType<typeof applyCountedPlaceBirths>,
) {
  const { date, months, p, store } = fromSetup;
  const { weightOfPerson, numbers } = fromPeople;
  const { row } = fromRecord;
  const { current, already, birthMothers, today, spacing, median, roomCostOf } =
    fromBirths;

  // Unplanned pregnancies: the same rule as a full couple's, times the
  // households each record stands for. Each woman carries her own exposure,
  // as a full couple does; when hers reaches one, each woman her record
  // stands for has an unplanned pregnancy.
  const reviewShare = p("daysPerMeanYear") / months / p("renewalReviewDays");
  const exposed: { record: ResidentHouseholdRecord; woman: PersonInput }[] = [];
  // The same households as `current`: nothing since has added or retired one.
  for (const record of current) {
    const members = record.people;
    for (const woman of members) {
      if (woman.looks?.gender !== "female") continue;
      if (already.has(woman.id) || birthMothers.has(woman.id)) continue;
      const age = ageOf(woman, date);
      if (age < YOUNGEST_PARENT_AGE || age >= p("renewalLastBirthAge"))
        continue;
      if (!partnerOf(record, woman, date)) continue;
      const recent = members.some(
        (kid) =>
          woman.familyIds.includes(kid.id) &&
          (today - Date.parse(kid.birthDate)) / MS_PER_DAY < spacing,
      );
      if (recent) continue;
      const perReview = countedExposure(
        record,
        woman,
        countedHouseholdCash(api, woman.householdId),
        date,
        (numbers.exposure ??= exposureParameters(api)),
      );
      const held = store.table(exposureTable).get(woman.id);
      // First seen, she has carried exposure since she came of age: the
      // part of a whole that years of reviews at today's rate leave.
      const opening = held
        ? Number(held.carry)
        : (api.stopgap("SG-PEOPLE-counted-opening-exposure"),
          fractionOf(
            perReview *
              Math.max(
                0,
                ((ageOf(woman, date) - YOUNGEST_PARENT_AGE) *
                  p("daysPerMeanYear")) /
                  p("renewalReviewDays"),
              ),
          ));
      const carried = opening + perReview * reviewShare;
      const due = carried >= p("one");
      store.table(exposureTable).put({
        id: woman.id,
        placeId,
        carry: due ? carried - p("one") : carried,
        at: date,
      });
      if (due) exposed.push({ record, woman });
    }
  }
  exposed.sort((a, b) => compare(a.woman.id, b.woman.id));
  for (const { record, woman } of exposed) {
    const stands = weightOfPerson(woman);
    // The cash she weighs the trip against is what her household can pay
    // from: its share of its group's account, which pays the trip below.
    const cash = countedHouseholdCash(api, woman.householdId);
    const decision = weighUnplanned(
      api,
      placeId,
      {
        standing: birthStanding(
          api,
          birthTerms(
            record,
            woman,
            date,
            median,
            roomCostOf(record),
            (numbers.standing ??= standingParameters(api)),
          ),
          numbers.standing,
        ),
      },
      cash,
      date,
    );
    const decided = {
      id: `${woman.id}:unplanned:${date}`,
      placeId,
      motherId: woman.id,
      householdId: woman.householdId,
      date,
      stands,
      cashMinor: cash,
      continues: decision.continues,
      restricted: decision.restricted,
      lawId: decision.lawId,
      miles: decision.miles,
      travelMinor: decision.travelMinor,
      lawShare: decision.lawShare,
      scores: decision.scores,
      reasons: decision.reasons,
      status: decision.continues ? "pregnant" : "ended",
      dueDate: decision.continues
        ? addDays(makeIsoDate(date), p("renewalGestationDays"))
        : null,
      countsId: row.id,
      paidMinor: 0,
    };
    store.table(unplannedTable).put(decided as unknown as ModuleRow);
    // Ending it pays the trip from the household's cash to the place's
    // outside account, as a full household does, for each household the
    // record stands for.
    if (!decision.continues) {
      const payee = [...api.state.organizations.values()].find(
        (org) => org.placeId === placeId && org.outsideFlow !== undefined,
      )?.id;
      if (payee) {
        const moved = countedPayment(api, {
          id: `${woman.id}:unplanned:${date}:trip`,
          placeId,
          householdId: woman.householdId,
          otherOwnerId: payee,
          amountMinor: decision.travelMinor,
          reasonKey: "renewal.unplanned-trip",
          source: {
            tag: "ESTIMATED",
            asOf: date,
            citation: `The trip to the nearest provider, ${decision.miles} miles, from the per-place table read by providerMiles.`,
            estimatedFrom: "renewalTravelCostPerMileMinor",
          },
        });
        // The miles a restriction added are money the households paid under
        // it, recorded on their counted group by its own id, times the
        // households the record stands for (a full household's is in renewal.ts).
        // What one household paid, beside the cash it weighed.
        store
          .table(unplannedTable)
          .put({ ...decided, paidMinor: moved } as unknown as ModuleRow);
        const group = countedGroupIdOf(api, woman.householdId);
        const lawPaid = Math.round(moved * stands * decision.lawShare);
        if (decision.lawId && group && lawPaid > 0)
          lawApplied(api, {
            key: ABORTION_KEY,
            lawId: decision.lawId,
            targetId: group,
            target: "group",
            engine: RENEWAL_ID,
            what: "trip-lengthened-by-restriction",
            count: stands,
            amountMinor: -lawPaid,
          });
      }
    }
  }
}

function applyCountedPlaceFinish(
  api: CoreAPI,
  carryTable: string,
  rowsTable: string,
  placeId: string,
  fromSetup: ReturnType<typeof applyCountedPlaceSetup>,
  fromRecord: ReturnType<typeof applyCountedPlaceRecord>,
) {
  const { carry, core, store } = fromSetup;
  const { row } = fromRecord;
  // The month's record is bookkeeping: nothing in play reads it, only
  // tests and the bench, which run with bookkeeping on.
  if (bookkeeping()) {
    const end = countedHouseholdsByPlace(core).get(placeId) ?? [];
    row.endHouseholds = end.length;
    row.endPeople = end.reduce((n, record) => n + record.people.length, 0);
    store.table(rowsTable).put(row as unknown as ModuleRow);
  }
  store.table(carryTable).put({ id: placeId, ...carry });
  notifyCountedDeaths(api, row);
}

/** One place's counted households for the month: births, deaths and what follows from them. */
function applyCountedPlace(
  api: CoreAPI,
  carryTable: string,
  rowsTable: string,
  birthsTable: string,
  unplannedTable: string,
  exposureTable: string,
  placeId: string,
  households: CountedHouseholds,
) {
  const fromSetup = applyCountedPlaceSetup(api, carryTable, placeId);
  const fromPeople = applyCountedPlacePeople(
    api,
    placeId,
    households,
    fromSetup,
  );
  const fromRecord = applyCountedPlaceRecord(
    api,
    placeId,
    households,
    fromSetup,
    fromPeople,
  );
  const fromDeaths = applyCountedPlaceDeaths(
    api,
    placeId,
    fromSetup,
    fromPeople,
    fromRecord,
  );
  applyCountedPlaceFall(
    api,
    placeId,
    fromSetup,
    fromPeople,
    fromRecord,
    fromDeaths,
  );
  const fromBirths = applyCountedPlaceBirths(
    api,
    birthsTable,
    unplannedTable,
    placeId,
    fromSetup,
    fromPeople,
    fromRecord,
  );
  applyCountedPlaceExposure(
    api,
    unplannedTable,
    exposureTable,
    placeId,
    fromSetup,
    fromPeople,
    fromRecord,
    fromBirths,
  );
  return applyCountedPlaceFinish(
    api,
    carryTable,
    rowsTable,
    placeId,
    fromSetup,
    fromRecord,
  );
}

type CountedHouseholds =
  ReturnType<typeof countedHouseholdsByPlace> extends ReadonlyMap<
    string,
    infer V
  >
    ? V
    : never;

/** Monthly flows for every place with counted residents. */
export function applyCountedFlows(
  api: CoreAPI,
  carryTable: string,
  rowsTable: string,
  birthsTable: string,
  unplannedTable: string,
  /** Each counted woman's own exposure toward an unplanned pregnancy, by her id. */
  exposureTable: string,
) {
  for (const [placeId, households] of countedHouseholdsByPlace(api.state))
    applyCountedPlace(
      api,
      carryTable,
      rowsTable,
      birthsTable,
      unplannedTable,
      exposureTable,
      placeId,
      households,
    );
}

const ABORTION_KEY =
  "us-policy-positions:civil-family-community.restrict-abortion";

/**
 * Where a restriction on abortion is law, the births the web counts rise by
 * its researched effect (the web's factor on the birth rate carries it, after
 * its lag): record the counted women of childbearing age the month's births
 * were counted for, citing the law row in force.
 */
function recordAbortionRestriction(
  api: CoreAPI,
  placeId: string,
  women: number,
): void {
  if (!api.state.modules.has(LAWS_MODULE_ID) || women <= 0) return;
  // The law in force is the town's; other places are not read against it.
  if (placeId !== lawChain(api).townPlaceId) return;
  const law = lawInForce(api, ABORTION_KEY);
  if (law.value !== 1 || !law.governing) return;
  lawApplied(api, {
    key: ABORTION_KEY,
    lawId: law.governing.id,
    targetId: `women-bearing:${placeId}`,
    target: "group",
    engine: RENEWAL_ID,
    what: "birth-rate-under-restriction",
    count: Math.round(women),
  });
}

/**
 * A counted baby: who they are comes from the world's seed, and their
 * temperament from their parents' kept traits by the family rule every
 * child is drawn by. The mother's partner is the household's relative
 * within one generation (partnerOf). Exported for the births test.
 */
export function countedNewborn(
  api: CoreAPI,
  record: ResidentHouseholdRecord,
  mother: PersonInput,
  date: string,
): PersonInput {
  const partner = partnerOf(record, mother, date);
  const id = createStableId(
    "person",
    `${api.state.seed}:counted-birth:${mother.id}:${date}`,
  );
  const rng = new SeededRng(api.state.seed).fork(id);
  const identity = generatePersonIdentity(rng.fork("identity"));
  const name = drawCanonicalNamedIdentity(rng.fork("name"), identity);
  const parentRows = partner ? [mother, partner] : [mother];
  const parents = parentRows.map((row) => row.id);
  const traits = inheritedTemperament(
    parentRows.map((row) => ({
      id: row.id,
      birthDate: row.birthDate,
      ...(row.looks?.gender ? { gender: row.looks.gender } : {}),
      traits: row.traits,
    })),
    { id, birthDate: makeIsoDate(date), gender: identity.gender },
    { seed: api.state.seed, startedAt: makeIsoDate(date) },
  );
  return {
    id,
    givenName: name.givenName,
    familyName: mother.familyName,
    birthDate: makeIsoDate(date),
    placeId: mother.placeId,
    ...(mother.countyId ? { countyId: mother.countyId } : {}),
    householdId: record.household.id,
    tier: mother.tier,
    discretionaryEligibleV1: false,
    traits,
    liquidMinor: 0,
    livingCostDailyMinor: 0,
    source: source(date),
    familyIds: parents,
    knownIds: [],
    looks: { gender: identity.gender, pronouns: identity.pronouns },
  };
}
