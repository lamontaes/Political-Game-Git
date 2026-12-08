/**
 * P15 closeness: how close two people are follows the time they have spent
 * together. Hours together build toward full closeness without reaching it
 * (closeness = hours / (hours + the hours at half closeness), Hall 2019), and
 * fade without contact by a half-life that is longer between relatives.
 *
 * A relationship row keeps closeness as of its last contact; the current
 * value is that closeness faded by the days since. Nothing here rolls a die:
 * closeness changes only when people spend time together or time passes.
 */
import data from "./data/closeness.json" with { type: "json" };
import { daysBetweenText } from "./kernel/dates";
import { currentWeeklyWorkMinutes, sleepHoursFor } from "./work-reads";
import { actHours } from "./day-hours";
import { tripHours } from "./home-distance";
import { parameter } from "./parameters";
import { stopgap } from "./stopgaps";
import { decisionLean, decisionTraitWeight } from "./trait-decisions";
import { fieldsOf } from "./module-fields";
import type {
  CoreModule,
  CoreState,
  IsoDate,
  PersonId,
  PersonState,
  Relationship,
} from "./types";

export const CLOSENESS = data;

type Lookup = (key: string) => number;
type TieRow = { extended: boolean; sharedChildhood?: string };

const lookup =
  (core: Pick<CoreState, "data">): Lookup =>
  (key) =>
    parameter(key, core.data.parameters);

export function halfLifeDays(p: Lookup, kind: string): number {
  return kind === data.familyKind
    ? p("closenessKinHalfLifeDays")
    : p("closenessOtherHalfLifeDays");
}

/** Hours of time together that a closeness level stands for. */
export function hoursFromLevel(p: Lookup, level: number): number {
  const bounded = Math.min(
    Math.max(level, p("zero")),
    p("one") - Number.EPSILON,
  );
  return (p("closenessHoursAtHalf") * bounded) / (p("one") - bounded);
}

export function levelFromHours(p: Lookup, hours: number): number {
  const bounded = Math.max(hours, p("zero"));
  return bounded / (bounded + p("closenessHoursAtHalf"));
}

function faded(p: Lookup, hours: number, days: number, kind: string): number {
  return hours * Math.pow(p("two"), -days / halfLifeDays(p, kind));
}

function elapsed(p: Lookup, from: IsoDate, to: IsoDate): number {
  return Math.max(daysBetweenText(from, to), p("zero"));
}

/**
 * The day one tie row last had its two people together, or null when it never
 * did: a change made apart (a veto, an answer to the whip) moves the tie
 * without being time together. The row's own fact, for the writer that keeps
 * it (state.ts) and for readers that follow one row's changes (the director's
 * threads, a tie moment); when two people were last together by every record,
 * sittings included, is `lastTogether`.
 */
export function lastMetOnRow(
  row: Pick<Relationship, "lastContactDate" | "lastMetDate">,
): IsoDate | null {
  return row.lastMetDate === undefined ? row.lastContactDate : row.lastMetDate;
}

/** Closeness today: the closeness at the last contact, faded since. */
export function currentCloseness(
  core: Pick<CoreState, "data" | "date">,
  row: Pick<Relationship, "level" | "lastContactDate" | "kind">,
  date: IsoDate = core.date,
): number {
  const p = lookup(core);
  return levelFromHours(
    p,
    faded(
      p,
      hoursFromLevel(p, row.level),
      elapsed(p, row.lastContactDate, date),
      row.kind,
    ),
  );
}

/**
 * How close two people are today: the one closeness read every engine uses
 * (stress audit defect 21). The stored level is closeness as of the last
 * contact; this fades it to today. Zero for people with no tie.
 */
export function closenessBetween(
  core: Pick<CoreState, "data" | "date" | "relationships">,
  a: PersonId,
  b: PersonId,
): number {
  return closenessBetweenAfter(
    core,
    a,
    b,
    parameter("zero", core.data.parameters),
  );
}

/**
 * How strong a grudge the holder carries against another person (0 to 1),
 * read from the holder's drives. A grudge's id names its target (the drives
 * engine's `kind:topic`). Zero with none.
 */
export function grudgeBetween(
  core: Pick<CoreState, "people">,
  holderId: PersonId,
  targetId: PersonId,
): number {
  const drive = core.people
    .get(holderId)
    ?.drives.get(`grudge:grudge:${targetId}`);
  return drive ? Math.min(Math.max(drive.strength, 0), 1) : 0;
}

/**
 * How the holder feels toward another person, -1 to 1: closeness less the
 * holder's grudge. The one read every decision that weighs a person uses
 * (votes, endorsements, leadership, recalls, the press's regard); closeness
 * alone cannot go below zero, so a grudge could never turn anyone against
 * someone they knew. Direction matters: it is the holder's feeling.
 */
export function feelingBetween(
  core: Pick<CoreState, "data" | "date" | "relationships" | "people">,
  holderId: PersonId,
  otherId: PersonId,
): number {
  return Math.min(
    Math.max(
      closenessBetween(core, holderId, otherId) -
        grudgeBetween(core, holderId, otherId),
      -1,
    ),
    1,
  );
}

/**
 * Hours two people have spent together that no relationship row keeps,
 * read from another engine's record when asked (the sittings two members of
 * one body have shared, `sitting-closeness.ts`), already faded to today.
 * Every engine that keeps such a record registers its reader; the hours add.
 */
type SharedHours = NonNullable<CoreModule["sharedHours"]>;

/** What every engine that carries a `sharedHours` field says; none for a bare core fixture with no modules. */
function sharedFields(core: object): readonly SharedHours[] {
  const state = core as CoreState;
  return state.modules ? fieldsOf(state, "sharedHours") : [];
}

/**
 * Who a reader's record says a person knows, and when two of them shared
 * time: a reader of shared hours answers from the set it already keeps (the
 * colleagues one knows through a body's sittings), so "who does this person
 * know" and "have these two met" have one answer for every engine and scene.
 */
export interface KnownThrough {
  /** The kind of tie the reader's hours fade as. */
  readonly kind: string;
  /** Everyone the record says this person knows, nearest first by the record's own order. */
  readonly knownTo: (core: object, id: PersonId) => readonly PersonId[];
  /** The first and the last day the two shared time in the record, and the record; null when they have not. */
  readonly together: (
    core: object,
    a: PersonId,
    b: PersonId,
  ) => { first: IsoDate; last: IsoDate; sourceId: string } | null;
}
/** The readers of who a record says a person knows, from every engine that carries one. */
function knownReaders(core: object): readonly KnownThrough[] {
  return sharedFields(core).flatMap((shared) =>
    shared.known ? [shared.known] : [],
  );
}

/**
 * Everyone a person knows: those they have a tie row with, and those a
 * registered reader's record says they know (colleagues they sit with).
 */
export function knownPeople(
  core: Pick<CoreState, "relationships" | "relationshipsByPerson">,
  id: PersonId,
): ReadonlySet<PersonId> {
  const out = new Set<PersonId>(knownThroughRecords(core, id));
  for (const key of core.relationshipsByPerson.get(id) ?? []) {
    const row = core.relationships.get(key);
    if (row) out.add(row.actorId === id ? row.otherId : row.actorId);
  }
  return out;
}

/** The half of `knownPeople` no tie row holds: those a registered reader's record says a person knows, in its order. */
export function knownThroughRecords(
  core: object,
  id: PersonId,
): ReadonlySet<PersonId> {
  const out = new Set<PersonId>();
  for (const known of knownReaders(core))
    for (const other of known.knownTo(core, id)) out.add(other);
  out.delete(id);
  return out;
}

/**
 * Whether, and since when, two people have met: their tie row (its last
 * contact and id), or else the first day a registered reader's record says
 * they shared time (the first sitting of a body both sit on) and that record.
 * Null when neither says so: an act on record with no time together is not a
 * meeting.
 */
export function metThrough(
  core: Pick<CoreState, "relationships">,
  a: PersonId,
  b: PersonId,
): { date: IsoDate; sourceId: string } | null {
  if (a === b) return null;
  const key = a < b ? `${a}:${b}` : `${b}:${a}`;
  const row = core.relationships.get(key);
  if (row) return { date: row.lastContactDate, sourceId: row.id };
  return firstTogetherInRecords(core, a, b);
}

/**
 * The first day a registered reader's record says two people shared time (the
 * first sitting of a body both sit on) and that record; null when none does.
 */
export function firstTogetherInRecords(
  core: object,
  a: PersonId,
  b: PersonId,
): { date: IsoDate; sourceId: string } | null {
  let first: { date: IsoDate; sourceId: string } | null = null;
  for (const known of knownReaders(core)) {
    const met = known.together(core, a, b);
    if (met && (!first || met.first < first.date))
      first = { date: met.first, sourceId: met.sourceId };
  }
  return first;
}

/**
 * The last day two people were together: the last day their row had them
 * together (`lastMetOnRow`), or the last sitting of a body both sit on,
 * whichever is later; null when neither says they ever were. The one answer to "when did these two last see each
 * other", for the hours a tie has lost and for whether the player has seen
 * someone lately (calendar.ts).
 */
export function lastTogether(
  core: Pick<CoreState, "relationships">,
  a: PersonId,
  b: PersonId,
): IsoDate | null {
  if (a === b) return null;
  return timeTogether(core, a, b, false).last;
}

function timeTogether(
  core: Pick<CoreState, "relationships">,
  a: PersonId,
  b: PersonId,
  withHours: boolean,
): {
  row: Relationship | undefined;
  last: IsoDate | null;
  shared: { now: number; kind: string }[];
} {
  const row = core.relationships.get(a < b ? `${a}:${b}` : `${b}:${a}`);
  const shared: { now: number; kind: string }[] = [];
  let last: IsoDate | null = row ? lastMetOnRow(row) : null;
  for (const { hours, known } of sharedFields(core)) {
    if (!known) continue;
    const met = known.together(core, a, b);
    if (!met) continue;
    if (withHours) shared.push({ now: hours(core, a, b), kind: known.kind });
    if (!last || met.last > last) last = met.last as IsoDate;
  }
  return { row, last, shared };
}

/**
 * The hours a tie has lost since the two were last together, over all its
 * time: the row's own and each reader's shared hours, each at its half-life,
 * since the last day any of them had the two together (`lastTogether`). Two colleagues who sat together
 * yesterday have lost a day, however long ago their row's last contact was.
 * What a person misses about someone they have not seen.
 */
export function tieHoursLost(
  core: Pick<
    CoreState,
    "data" | "date" | "relationships" | "relationshipsByPerson"
  >,
  a: PersonId,
  b: PersonId,
): number {
  const p = lookup(core);
  const { row, last, shared } = timeTogether(core, a, b, true);
  if (!last) return p("zero");
  let lost = p("zero");
  if (row) {
    const hours = hoursFromLevel(p, row.level);
    lost +=
      faded(p, hours, elapsed(p, row.lastContactDate, last), row.kind) -
      faded(p, hours, elapsed(p, row.lastContactDate, core.date), row.kind);
  }
  // The readers' hours are already faded to today; on the last day together
  // they were that much more.
  for (const { now, kind } of shared)
    lost +=
      now *
      (Math.pow(p("two"), elapsed(p, last, core.date) / halfLifeDays(p, kind)) -
        p("one"));
  return lost;
}

/** The hours every registered reader says two people shared, faded to today. */
export function sharedHoursBetween(
  core: object,
  a: PersonId,
  b: PersonId,
): number {
  if (a === b) return 0;
  let hours = 0;
  for (const shared of sharedFields(core)) hours += shared.hours(core, a, b);
  return hours;
}

/**
 * Strain on a row the row's own hours did not cover (`owedHours`, kept as of
 * its last contact), faded as the tie fades, so it is taken off the shared
 * hours too and wears away as they do.
 */
function owedToday(
  p: Lookup,
  row: Pick<Relationship, "owedHours" | "lastContactDate" | "kind">,
  date: IsoDate,
): number {
  return row.owedHours
    ? faded(p, row.owedHours, elapsed(p, row.lastContactDate, date), row.kind)
    : p("zero");
}

/**
 * How close two people would be after `hours` more together today (negative
 * takes time away): their tie's hours faded to today, less any strain the
 * row owes, plus the hours another engine's record says they shared
 * (the `sharedHours` module field). Never below zero. With no tie and nothing shared
 * it is zero; with `hours` zero it is today's closeness.
 */
export function closenessBetweenAfter(
  core: Pick<CoreState, "data" | "date" | "relationships">,
  a: PersonId,
  b: PersonId,
  hours: number,
): number {
  const row = core.relationships.get(a < b ? `${a}:${b}` : `${b}:${a}`);
  const shared = sharedHoursBetween(core, a, b);
  // Nothing shared and nothing added: the tie as it stands (the common read).
  if (!shared && !hours)
    return row
      ? currentCloseness(core, row)
      : parameter("zero", core.data.parameters);
  const p = lookup(core);
  return levelFromHours(p, rowHours(core, p, row) + shared + hours);
}

/** A row's hours faded to today, less the strain it owes; zero with no row. */
function rowHours(
  core: Pick<CoreState, "date">,
  p: Lookup,
  row: Relationship | undefined,
): number {
  return row
    ? faded(
        p,
        hoursFromLevel(p, row.level),
        elapsed(p, row.lastContactDate, core.date),
        row.kind,
      ) - owedToday(p, row, core.date)
    : p("zero");
}

/**
 * The hours a tie stands on today: its row's hours faded to today, less any
 * strain the row owes, plus the hours another engine's record says the two
 * shared (the `sharedHours` module field). What a share of the tie is taken from (a
 * lie found out, scene-talk-rules endingStrain trust-lost).
 */
export function tieHoursBetween(
  core: Pick<CoreState, "data" | "date" | "relationships">,
  a: PersonId,
  b: PersonId,
): number {
  const row = core.relationships.get(a < b ? `${a}:${b}` : `${b}:${a}`);
  return rowHours(core, lookup(core), row) + sharedHoursBetween(core, a, b);
}

/**
 * The hours trust lost takes off a tie today (a lie found out, a promise
 * broken): a share of the hours it stands on (`closenessTrustLostShare`), so
 * it costs a close tie more than a slight one. The one row both the director's
 * endings and the promises engine read.
 */
export function trustLostHours(
  core: Pick<CoreState, "data" | "date" | "relationships">,
  a: PersonId,
  b: PersonId,
): number {
  return (
    parameter("closenessTrustLostShare", core.data.parameters) *
    tieHoursBetween(core, a, b)
  );
}

/**
 * A tie after `hours` more together today (negative is a strain): its level,
 * and the strain its own hours did not cover. The strain beyond the row's
 * own hours is kept only up to the hours the two shared elsewhere
 * (`shared`, read only when the row runs out), so a strain takes off at most
 * the whole tie and closeness never goes below zero; with nothing shared it
 * stops at zero as it always has.
 */
export function tieAfter(
  core: Pick<CoreState, "data" | "date">,
  row:
    | Pick<Relationship, "level" | "lastContactDate" | "kind" | "owedHours">
    | undefined,
  kind: string,
  hours: number,
  shared: () => number,
): { readonly level: number; readonly owedHours: number } {
  stopgap(data.stopgapId);
  const p = lookup(core);
  const net =
    (row
      ? faded(
          p,
          hoursFromLevel(p, row.level),
          elapsed(p, row.lastContactDate, core.date),
          row.kind,
        ) - owedToday(p, row, core.date)
      : p("zero")) + hours;
  if (net >= p("zero"))
    return { level: levelFromHours(p, net), owedHours: p("zero") };
  return {
    level: p("zero"),
    owedHours: Math.min(-net, Math.max(shared(), p("zero"))),
  };
}

/** Hours of time together the tie has lost since its last contact. */
export function hoursLost(
  core: Pick<CoreState, "data" | "date">,
  row: Pick<Relationship, "level" | "lastContactDate" | "kind">,
): number {
  const p = lookup(core);
  const hours = hoursFromLevel(p, row.level);
  return (
    hours -
    faded(p, hours, elapsed(p, row.lastContactDate, core.date), row.kind)
  );
}

/** Closeness after spending `hours` together today (negative hours take time away). */
export function closenessAfter(
  core: Pick<CoreState, "data" | "date">,
  row: Pick<Relationship, "level" | "lastContactDate" | "kind"> | undefined,
  kind: string,
  hours: number,
): number {
  stopgap(data.stopgapId);
  const p = lookup(core);
  const before = row
    ? faded(
        p,
        hoursFromLevel(p, row.level),
        elapsed(p, row.lastContactDate, core.date),
        row.kind,
      )
    : p("zero");
  return levelFromHours(p, before + hours);
}

/** Hours together that settle in when people meet at a steady rate (hours per day). */
function steadyHours(p: Lookup, hoursPerDay: number, kind: string): number {
  return (hoursPerDay * halfLifeDays(p, kind)) / Math.LN2;
}

/** Hours after `days` of a steady rate, starting from `start` hours. */
function towardSteady(
  p: Lookup,
  start: number,
  hoursPerDay: number,
  days: number,
  kind: string,
): number {
  const steady = steadyHours(p, hoursPerDay, kind);
  return (
    steady +
    (start - steady) * Math.pow(p("two"), -days / halfLifeDays(p, kind))
  );
}

/**
 * A household's upkeep: its housework and shopping, which grow with the
 * people it keeps (`homeUpkeepHoursPerMember` a day for each) and are shared
 * by its adults. A parent alone with three children carries far more of it
 * than one of two adults with none. Children keep no share.
 */
export function homeUpkeep(
  core: Pick<CoreState, "data" | "date" | "people" | "households">,
  householdId: string,
): { members: number; adults: number; upkeepHoursPerAdult: number } {
  const p = lookup(core);
  let members = p("zero"),
    adults = p("zero");
  for (const id of core.households.get(householdId)?.memberIds ?? []) {
    const person = core.people.get(id);
    if (!person?.alive) continue;
    members += p("one");
    if (
      daysBetweenText(person.birthDate, core.date) / p("daysPerMeanYear") >=
      p("votingAge")
    )
      adults += p("one");
  }
  return {
    members,
    adults,
    upkeepHoursPerAdult: adults
      ? (p("homeUpkeepHoursPerMember") * members) / adults
      : p("zero"),
  };
}

/**
 * The minutes a day one person is home and awake: the day less the sleep
 * their own week allows (`sleepHoursOf`) and the work their current job
 * schedules, averaged over its week. Someone with no job is home the whole
 * waking day.
 */
export function homeMinutesPerDay(
  core: Pick<CoreState, "data" | "date" | "people" | "work">,
  personId: PersonId,
): number {
  const p = lookup(core);
  const weekly = currentWeeklyWorkMinutes(core, personId);
  const sleep = core.data.work
    ? sleepHoursFor(core.data.parameters, weekly)
    : p("zero");
  return Math.max(
    p("zero"),
    (p("hoursPerDay") - sleep) * p("minutesPerHour") -
      weekly / p("daysPerWeek"),
  );
}

/**
 * The minutes a day two housemates spend in each other's company: the
 * waking time both are home (the shorter of their two home days), times the
 * share of shared home time people spend together, by whether they are family
 * (`homePresenceFamilyShare`, `homePresenceOtherShare`, fitted once so ATUS
 * work hours give ATUS's minutes with household family and with others). A
 * pair where one works doubles or both work long weeks spends less; a retired
 * couple more. The inputs are returned with the minutes for the trace.
 */
export function homeTogether(
  core: Pick<CoreState, "data" | "date" | "people" | "work">,
  aId: PersonId,
  bId: PersonId,
  family: boolean,
): { homeA: number; homeB: number; minutesPerDay: number } {
  const p = lookup(core);
  const homeA = homeMinutesPerDay(core, aId),
    homeB = homeMinutesPerDay(core, bId);
  return {
    homeA,
    homeB,
    minutesPerDay:
      Math.min(homeA, homeB) *
      p(family ? "homePresenceFamilyShare" : "homePresenceOtherShare"),
  };
}

/**
 * Opening closeness, in hours of time together, between two people at the
 * start of the world, from the family history the world made: housemates at
 * the steady state of their shared home time; relatives apart from the
 * childhood they shared at home, then each year since one of them left at
 * the kin contact pace their closeness that year keeps (a visit near, a
 * letter or call far).
 */
export function openingClosenessHours(
  core: Pick<
    CoreState,
    | "data"
    | "date"
    | "people"
    | "husks"
    | "work"
    | "households"
    | "seed"
    | "placeMetadata"
  >,
  actorId: PersonId,
  otherId: PersonId,
): number {
  stopgap(data.stopgapId);
  const p = lookup(core);
  const actor = core.people.get(actorId)!;
  const other = core.people.get(otherId) ?? core.husks.get(otherId)!;
  const family = actor.familyIds.has(otherId);
  const kind = family ? data.familyKind : data.householdKind;
  if ("householdId" in other && actor.householdId === other.householdId)
    return steadyHours(
      p,
      homeTogether(core, actorId, otherId, family).minutesPerDay /
        p("minutesPerHour"),
      kind,
    );

  const fact = actor.pastFacts?.find(
    (row) => row.id === `${actorId}${data.kinFactMarker}${otherId}`,
  );
  const relation = fact?.kind.startsWith(data.familyFactPrefix)
    ? fact.kind.slice(data.familyFactPrefix.length)
    : undefined;
  const tie: TieRow | undefined = relation
    ? (data.tieRows as Record<string, TieRow>)[relation]
    : undefined;
  if (!family || !tie) return p("zero");

  // Living apart, the two meet at the kin contact pace: contacts a year at
  // full closeness (`kinContactsPerYearAtFull`) times how close they still
  // are, the monthly rule of word from relatives (kin-contact.ts). Near, a
  // contact is a visit as long as the person's own (`actHours`), less the
  // share of the outing a trip across town takes; far, a letter or a call
  // (`kinContactHours`).
  const near =
    other.placeId === actor.placeId ||
    (other.countyId !== undefined && other.countyId === actor.countyId);
  const visitAct = core.data.actions.find(
    (row) => row.effect === data.visitEffect,
  );
  const visit = visitAct
    ? actHours({ state: core as CoreState, parameter: p }, actor, visitAct)
    : p("kinContactHours");
  const trip =
    "householdId" in other && core.households.has(other.householdId)
      ? tripHours(core as CoreState, actor.householdId, other.householdId)
      : p("zero");
  // A person whose own week leaves no hours for a visit makes none (no
  // visit and no trip: nothing to divide).
  const contactHours = near
    ? visit > p("zero")
      ? (visit * visit) / (visit + p("two") * trip)
      : p("zero")
    : p("kinContactHours");
  const contactRate = (hours: number) =>
    (p("kinContactsPerYearAtFull") * levelFromHours(p, hours) * contactHours) /
    p("daysPerMeanYear");

  // Childhood at home together, then the years apart since the elder left.
  const adultDays = p("votingAge") * p("daysPerMeanYear");
  const age = (birthDate: IsoDate) => daysBetweenText(birthDate, core.date);
  let together = p("zero"),
    apart = p("zero");
  if (tie.sharedChildhood === "parent" || tie.sharedChildhood === "child") {
    const child = tie.sharedChildhood === "parent" ? actor : other;
    const childAge =
      child.birthDate === undefined ? undefined : age(child.birthDate);
    if (childAge !== undefined && childAge >= adultDays) {
      together = adultDays;
      apart = childAge - adultDays;
    }
  } else if (
    tie.sharedChildhood === "sibling" &&
    other.birthDate !== undefined
  ) {
    const ages = [age(actor.birthDate), age(other.birthDate)].sort(
      (a, b) => b - a,
    );
    const gap = ages[p("zero")]! - ages[p("one")]!;
    if (ages[p("zero")]! >= adultDays && gap < adultDays) {
      together = adultDays - gap;
      apart = ages[p("zero")]! - adultDays;
    }
  }
  // Growing up at home together: the family's share of the hours both were
  // home, each as their own job allows now (a child and a relative kept only
  // by name have the whole waking day).
  const childhoodRate =
    (Math.min(
      homeMinutesPerDay(core, actorId),
      core.people.has(otherId)
        ? homeMinutesPerDay(core, otherId)
        : Number.POSITIVE_INFINITY,
    ) *
      p("homePresenceFamilyShare")) /
    p("minutesPerHour");
  if (!(together > p("zero")))
    // No childhood together on record (a grandparent, an aunt): the tie
    // stands where the contact pace holds it, the fixed point of
    // rate(hours) = hours x ln 2 / half-life, or nothing where the pace
    // cannot hold one.
    return Math.max(
      p("zero"),
      (p("kinContactsPerYearAtFull") * contactHours * halfLifeDays(p, kind)) /
        (p("daysPerMeanYear") * Math.LN2) -
        p("closenessHoursAtHalf"),
    );
  // The years apart since parting, a year at a step, each at the pace the
  // tie's closeness that year keeps.
  let hours = towardSteady(p, p("zero"), childhoodRate, together, kind);
  const year = p("daysPerMeanYear");
  for (let left = apart; left > p("zero"); left -= year) {
    const days = Math.min(year, left);
    hours = towardSteady(p, hours, contactRate(hours), days, kind);
  }
  return hours;
}

/** A relative as a person's own records name them: the relation and the fact that records it. */
export interface FamilyFact {
  relation: string;
  factId: string;
}

/**
 * Every relative a person's own past facts name (`family:<relation>` naming
 * the other), each with the latest fact recorded for them, since a
 * partnership that ended is a later fact than the partnership. Former ties
 * stay in, under their own relation (a former partner). The one reader of
 * family facts: the director, the card, the calendar and every scene read
 * relatives through it or `familyRelation`.
 */
export function familyFactsOf(
  person: Pick<PersonState, "pastFacts"> | undefined,
): Map<PersonId, FamilyFact> {
  const out = new Map<PersonId, FamilyFact>();
  for (const fact of person?.pastFacts ?? []) {
    const otherId = fact.facts?.otherPersonId;
    if (!otherId || !fact.kind.startsWith(data.familyFactPrefix)) continue;
    out.set(otherId as PersonId, {
      relation: fact.kind.slice(data.familyFactPrefix.length),
      factId: fact.id,
    });
  }
  return out;
}

/** Whether a relation names a tie that has ended (a former partner). */
export function formerKin(relation: string): boolean {
  return data.formerKinRelations.includes(relation);
}

/** The relation a person's records hold for a relative today; undefined for none or an ended tie. */
function recordedRelation(
  person: Pick<PersonState, "pastFacts"> | undefined,
  otherId: PersonId,
): string | undefined {
  const relation = familyFactsOf(person).get(otherId)?.relation;
  return relation === undefined || formerKin(relation) ? undefined : relation;
}

/**
 * How two people are family today, from the records: the relation either one
 * records for the other (parent, sibling, partner, aunt-or-uncle and the
 * rest of the opening family, and the partners and children that come after),
 * else the household relation for two people who share a home. Null when
 * nothing joins them. A relative still in the wider population is read from
 * the full person's own facts, so a counted relative counts the same.
 */
export function familyRelation(
  core: Pick<CoreState, "people">,
  a: PersonId,
  b: PersonId,
): string | null {
  if (a === b) return null;
  const left = core.people.get(a),
    right = core.people.get(b);
  const recorded = recordedRelation(left, b) ?? recordedRelation(right, a);
  if (recorded) return recorded;
  return left && right && left.householdId === right.householdId
    ? data.householdRelation
    : null;
}

/**
 * Whether two people are blood relatives by the records (a parent, child,
 * sibling, grandparent, grandchild, aunt or uncle, niece or nephew), as
 * opposed to a partner, a former partner or someone who only shares a home.
 */
export function bloodKin(
  core: Pick<CoreState, "people">,
  a: PersonId,
  b: PersonId,
): boolean {
  const relation = familyRelation(core, a, b);
  return (
    relation !== null &&
    (data.bloodKinRelations as readonly string[]).includes(relation)
  );
}

/**
 * The hours a contact counts for, by the two people's temperaments: time
 * together builds closeness faster between warm, outgoing people and slower
 * between reserved ones (relationships.warm-to), and a falling-out (negative
 * hours) costs more between people who hold on to a quarrel than between
 * people who let it go (relationships.fall-out). The pair's mean lean, less
 * the population's, scales the hours by its weight's exponential, so a pair
 * one standard deviation warmer gains the studied ratio and the average pair
 * keeps the closeness model's hours.
 */
export function temperedHours(
  core: Pick<CoreState, "data">,
  actor: { traits?: PersonState["traits"] } | undefined,
  other: { traits?: PersonState["traits"] } | undefined,
  hours: number,
): number {
  const p = lookup(core);
  // A husk (someone not yet filled in) carries no traits: their time counts as recorded.
  const a = actor?.traits,
    b = other?.traits;
  if (!a || !b || hours === p("zero")) return hours;
  const warm = hours > p("zero");
  const id = warm ? "relationships.warm-to" : "relationships.fall-out";
  const toward = warm ? "warm" : "hold-on",
    over = warm ? "cool" : "let-go";
  const lean =
    (decisionLean(core, { traits: a }, id, toward, over) +
      decisionLean(core, { traits: b }, id, toward, over)) /
    p("two");
  const center = p(
    warm ? "relationshipsWarmToLeanCenter" : "relationshipsFallOutLeanCenter",
  );
  return hours * Math.exp(decisionTraitWeight(core, id) * (lean - center));
}
