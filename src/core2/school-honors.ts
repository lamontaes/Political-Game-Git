/**
 * School honors (the town paper's side stories): a place's spelling bee, its
 * champion's win at the regional bee, a senior signing to play at a Division I
 * school. Each honor is a data row (src/core2/data/school/honors.json) with
 * the real calendar day it is decided on and the grades it is open to. The
 * rank is always the student's own standing (attendance and study traits)
 * plus the honor's own traits; there is no roll.
 *
 * A bee crowns winners whatever its entrants number. A place's own bee (the
 * local spelling bee) crowns its highest-ranked student of the grades, and a
 * counted winner is one winner, never named. A region's bee draws the local
 * champions of every place of its county the world counts and crowns the
 * highest-ranked of them, so how many of a town's students go on is decided
 * by the world's own competitors, not a national rate.
 *
 * A pull honor (the Division I signing) is won by each student on their own:
 * their pull is the honor's strength (a parameter row fitted on the world's
 * own seniors) times the exponential of their honor score, and a full senior
 * signs when that pull reaches their own seeded line. A counted senior stands
 * for their household's weight, of whom the share 1 - exp(-pull) sign; that
 * expected count accumulates in the place's carry and the highest-ranked
 * counted seniors clear in order once it covers them (the school engine's
 * `clearsInOrder`), as a counted graduate does. How many sign is the world's
 * own seniors and their traits, never a national rate.
 *
 * An honor is kept as a row in the school module's `honors` table and
 * recorded as a public `school.honor` event (the press wire takes every
 * public record), naming the full students among those honored; counted
 * students are only counted ("three players"), never named.
 */
import data from "./data/school/honors.json" with { type: "json" };
import schoolDays from "./data/school-days.json" with { type: "json" };
import outcomes from "./data/school/outcomes.json" with { type: "json" };
import { ageOn } from "./counted-groups";
import { countedHouseholdsByPlace } from "./residents-reads";
import { schoolName, schoolOfPlace } from "./past-module";
import { SCHOOL_MODULE_ID } from "./school-measures";
import {
  clearsInOrder,
  schoolStartYear,
  studentsByPlace,
  type Student,
} from "./school-outcomes";
import type { CoreAPI, CoreState, PersonId } from "./types";
import { weekdayOf } from "./kernel/dates";
import { stableHash } from "./kernel/ids";
import { placeCounty } from "./place-map";

export const SCHOOL_HONOR_EVENT = data.event;

/** When an honor is decided: a fixed day of a month, or the nth weekday of a month. */
interface HonorDay {
  readonly month: string;
  readonly date?: string;
  readonly weekday?: number;
  readonly nth?: number;
}

/** What the numbers of an honor rest on: its tag, where they come from and how they were reached. */
interface HonorBasis {
  readonly tag: "SOURCED" | "ESTIMATED";
  readonly source: string;
  readonly derivation: string;
}

/**
 * A pull honor: each student's pull is the strength (a parameter row, by
 * name) times the exponential of their honor score, so the honor's own
 * traits and the school standing move it on the log scale.
 */
interface HonorPull extends HonorBasis {
  readonly strengthParameter: string;
}

/**
 * A fixed number of winners a bee crowns (a bee always crowns its winner):
 * in every place with students of the honor's grades (`perPlace`), or in
 * every region from a field of another honor's champions (`perRegion` and
 * `field`), so how many of a place's students go on is decided by the
 * world's own competitors.
 */
interface HonorWinners extends HonorBasis {
  readonly perPlace?: number;
  readonly perRegion?: number;
  /** The honor whose champions this school year are the field, by key. */
  readonly field?: string;
}

/**
 * One honor, as the data file holds it: either a `pull` each student wins on
 * their own line, or `winners` a bee crowns (a count that needs no pull).
 */
export interface HonorDefinition {
  readonly key: string;
  readonly tier: string;
  readonly grades: readonly number[];
  readonly day: HonorDay;
  /** The honor a winner of this one goes on toward (a local bee's regional), by key. */
  readonly followedBy?: string;
  readonly pull?: HonorPull;
  readonly winners?: HonorWinners;
  /** The traits (besides the school standing) that rank students for it. */
  readonly traits: readonly string[];
  readonly stopgaps: readonly string[];
}

export const HONORS = data.honors as unknown as readonly HonorDefinition[];

/** The month the honor after this one is decided, as "03", when the honor has one. */
export function followingMonth(key: string): string | undefined {
  const next = HONORS.find(
    (h) => h.key === HONORS.find((x) => x.key === key)?.followedBy,
  );
  return next?.day.month;
}

/** The grade a student is in for the school year starting in `startYear`, by their age that September 1. */
export function gradeIn(birthDate: string, startYear: number): number {
  return (
    ageOn(birthDate, `${startYear}-${schoolDays.schoolYear.firstDay}`) -
    outcomes.gradeAgeFirst
  );
}

/** One honor kept for one place on one day: who was honored and what the place was owed. */
export interface SchoolHonorRow {
  readonly id: string;
  readonly honor: string;
  readonly tier: string;
  readonly placeId: string;
  readonly schoolId: string;
  readonly date: string;
  readonly startYear: number;
  /** Real students honored: the full students plus the counted students' household weights (a bee's winner is one). */
  readonly count: number;
  /** The full students among them; counted students are only counted. */
  readonly personIds: readonly string[];
  /** Every student crowned, full or counted, by id: the field of the honor this one leads to. */
  readonly crownedIds: readonly string[];
  /** Real students of the honor's grades in the place that day; for a region's bee, the champions in its field. */
  readonly students: number;
  /** The place's expected count today: its students' integrated shares 1 - exp(-pull) for a pull honor, or the winners a place or region always crowns. */
  readonly expected: number;
  /** A pull honor: what the place's counted students were owed (the remainder carried in, plus today's counted expected) and what is still owed after. */
  readonly owedBefore?: number;
  readonly owedAfter?: number;
  readonly eventId: string;
}

const stateOf = (api: CoreAPI) => api.moduleState(SCHOOL_MODULE_ID);

/**
 * The region a place's champions meet in: the county the one place map seats
 * it under, or the place itself where the map seats it under none.
 */
// stopgapId: SG-SCHOOL-honors-region-is-county
export function regionOf(placeId: string): string {
  return placeCounty(placeId)?.id ?? placeId;
}

/**
 * A regional bee's winners: the field's entrants grouped by region, and in
 * each region the highest-ranked `winners` of them, whatever the region's
 * entrants number. Pure.
 */
export function crownRegions(
  entrants: ReadonlyMap<string, readonly Student[]>,
  score: (student: Student) => number,
  winners: number,
): Map<
  string,
  { readonly crowned: readonly Student[]; readonly field: number }
> {
  const byRegion = new Map<string, Student[]>();
  for (const [placeId, students] of entrants) {
    const region = regionOf(placeId);
    byRegion.set(region, [...(byRegion.get(region) ?? []), ...students]);
  }
  const out = new Map<
    string,
    { readonly crowned: readonly Student[]; readonly field: number }
  >();
  for (const [region, students] of byRegion)
    out.set(region, {
      crowned: rankStudents(students, score).slice(0, winners),
      field: students.length,
    });
  return out;
}

/** One place's decision for one honor on one day, before its row is kept. */
interface Decided {
  readonly cleared: readonly Student[];
  readonly count: number;
  readonly total: number;
  readonly expected: number;
  readonly owing?: { readonly owedBefore: number; readonly owedAfter: number };
}

/** What an honor's numbers rest on, for the record's source. */
function basisOf(honor: HonorDefinition): HonorBasis {
  const basis = honor.pull ?? honor.winners;
  if (!basis) throw new Error(`${honor.key} has neither a pull nor winners`);
  return basis;
}

/** Whether `date` is the day the honor is decided (the month is checked first, so most days are one comparison). */
export function isHonorDay(date: string, day: HonorDay): boolean {
  if (date.slice(5, 7) !== day.month) return false;
  if (day.date !== undefined) return date.slice(8) === day.date;
  const weekday = weekdayOf(date);
  const nth =
    Math.floor((Number(date.slice(8)) - 1) / data.calendar.daysPerWeek) + 1;
  return weekday === day.weekday && nth === day.nth;
}

/** The honors decided on this date, if any. */
export function honorsOn(date: string): readonly HonorDefinition[] {
  return HONORS.filter((honor) => isHonorDay(date, honor.day));
}

/** The students ranked by score, highest first; a tie goes to the lower id, so the same world always ranks the same. */
function rankStudents(
  students: readonly Student[],
  score: (student: Student) => number,
): Student[] {
  return [...students].sort(
    (a, b) => score(b) - score(a) || (a.id < b.id ? -1 : 1),
  );
}

/**
 * A bee's winners in one place: the highest-ranked students, `winners` of
 * them, whatever the place's students number. A counted student who wins is
 * one winner, not their household's weight. Pure.
 */
export function crownWinners(
  students: readonly Student[],
  score: (student: Student) => number,
  winners: number,
): {
  readonly ranked: readonly Student[];
  readonly crowned: readonly Student[];
  readonly total: number;
} {
  const ranked = rankStudents(students, score);
  return {
    ranked,
    crowned: ranked.slice(0, winners),
    total: ranked.reduce((n, s) => n + s.weight, 0),
  };
}

/** A student's own seeded line for an honor: the pull that must build before they win it (a unit exponential read at their stable key). */
function seniorLine(seed: string, key: string): number {
  const hex = stableHash(`${seed}:honor:${key}`).slice(0, 12);
  return -Math.log(1 - Number.parseInt(hex, 16) / 16 ** 12);
}

/** A student's pull toward a pull honor: the strength times the exponential of their honor score. Pure. */
export function honorPull(strength: number, score: number): number {
  return strength * Math.exp(score);
}

/**
 * One place's pull honor for one day. A full student wins when their pull
 * reaches their own seeded line (`lineOf`). A counted student stands for
 * their household's weight, of whom the integrated share 1 - exp(-pull) win:
 * the place's counted students' shares add to what was carried in, and the
 * counted students clear in order of rank while it covers their whole
 * weight, the fraction left carried to next year. Pure: the caller keeps the
 * carry and the records.
 */
export function pullHonor(
  students: readonly Student[],
  score: (student: Student) => number,
  strength: number,
  lineOf: (student: Student) => number,
  carried: number,
): {
  readonly ranked: readonly Student[];
  readonly cleared: readonly Student[];
  readonly total: number;
  readonly expected: number;
  readonly owedBefore: number;
  readonly owedAfter: number;
} {
  const ranked = rankStudents(students, score);
  let total = 0;
  let expected = 0;
  let countedExpected = 0;
  const won = new Set<string>();
  const counted: Student[] = [];
  for (const student of ranked) {
    const pull = honorPull(strength, score(student));
    const share = 1 - Math.exp(-pull);
    total += student.weight;
    expected += student.weight * share;
    if (student.full) {
      if (lineOf(student) <= pull) won.add(student.id);
    } else {
      countedExpected += student.weight * share;
      counted.push(student);
    }
  }
  const owedBefore = carried + countedExpected;
  const clears = clearsInOrder(
    counted.map((s) => s.weight),
    owedBefore,
  );
  for (const [at, s] of counted.entries()) if (clears[at]) won.add(s.id);
  const cleared = ranked.filter((s) => won.has(s.id));
  const owedAfter = counted.reduce(
    (owed, s, at) => (clears[at] ? owed - s.weight : owed),
    owedBefore,
  );
  return { ranked, cleared, total, expected, owedBefore, owedAfter };
}

/** The mean of the listed traits (a trait not recorded counts as none), as the school standing reads its own. */
function traitMean(
  traits: Readonly<Record<string, number>> | undefined,
  keys: readonly string[],
): number {
  if (!keys.length || !traits) return 0;
  return keys.reduce((n, key) => n + (traits[key] ?? 0), 0) / keys.length;
}

/**
 * A student's rank for an honor: the school engine's standing (attendance and
 * the study traits) plus the honor's own traits, averaged and weighted as the
 * standing weighs its traits. An honor with no traits ranks on standing alone.
 */
export function honorScore(
  standing: number,
  traits: Readonly<Record<string, number>> | undefined,
  honor: Pick<HonorDefinition, "traits">,
  traitWeight: number,
): number {
  return standing + traitWeight * traitMean(traits, honor.traits);
}

/**
 * The traits of every counted student of the honor's grades, by id: a counted
 * student is not a person of the world, so the household record holds them.
 */
function countedTraits(
  core: CoreState,
  grades: readonly number[],
  startYear: number,
): Map<string, Readonly<Record<string, number>>> {
  const ages = new Set(grades.map((grade) => outcomes.gradeAgeFirst + grade));
  const sept = `${startYear}-${schoolDays.schoolYear.firstDay}`;
  const byId = new Map<string, Readonly<Record<string, number>>>();
  for (const records of countedHouseholdsByPlace(core).values())
    for (const record of records)
      for (const person of record.people)
        if (ages.has(ageOn(person.birthDate, sept)))
          byId.set(person.id, person.traits);
  return byId;
}

/**
 * Decide the honors due today, if any: for every place, the honor's students
 * of the day (a full student with their attendance, a counted one with their
 * household's weight), cleared in order of rank against the place's owed
 * share. Runs only on an honor's calendar day, so it costs nothing on the
 * other days. Returns the rows written.
 */
export function decideSchoolHonors(
  api: CoreAPI,
  attendanceFor: (
    startYear: number,
  ) => (personId: string) => number | undefined,
): SchoolHonorRow[] {
  const date = api.state.date;
  const due = honorsOn(date);
  const written: SchoolHonorRow[] = [];
  if (!due.length) return written;
  const core = api.state as CoreState;
  const done = stateOf(api).table("done");
  const carry = stateOf(api).table("carry");
  const honors = stateOf(api).table("honors");
  const startYear = schoolStartYear(date, schoolDays.schoolYear.firstDay);
  const attendance = attendanceFor(startYear);
  const traitWeight = api.parameter(data.ranking.traitWeightParameter);
  for (const honor of due) {
    const doneKey = `honors:${honor.key}:${date}`;
    if (done.get(doneKey)) continue;
    done.put({ id: doneKey, date } as never);
    // stopgapId: SG-SCHOOL-honors-no-history (every place opens owing no honors; the school years before the start give none)
    if (honor.pull) api.stopgap(data.stopgaps.noHistory);
    // stopgapId: SG-SCHOOL-honors-athletic-ability (no record gives a student's athletic ability; the honor's traits stand in to rank the seniors)
    // stopgapId: SG-SCHOOL-honors-one-signing-day (every Division I signing of the class is decided on one day, not across the signing periods)
    // stopgapId: SG-SCHOOL-honors-every-district-holds-a-bee (every place's district holds a bee and crowns a winner each year)
    for (const id of honor.stopgaps) api.stopgap(id);
    const byPlace = new Map<string, Student[]>();
    for (const grade of honor.grades)
      for (const [placeId, list] of studentsByPlace(
        api,
        grade,
        startYear,
        attendance,
      ))
        byPlace.set(placeId, [...(byPlace.get(placeId) ?? []), ...list]);
    const counted = honor.traits.length
      ? countedTraits(core, honor.grades, startYear)
      : new Map<string, Readonly<Record<string, number>>>();
    const score = (student: Student) =>
      honorScore(
        student.standing,
        student.full
          ? core.people.get(student.id as PersonId)?.traits
          : counted.get(student.id),
        honor,
        traitWeight,
      );
    const basis = basisOf(honor);
    const decided = new Map<string, Decided>();
    if (honor.winners?.perRegion !== undefined) {
      // A region's bee: the field is the champions the field honor crowned
      // this school year, still students of the grades; each region crowns
      // its highest-ranked, and the row is kept at the winner's place.
      const champions = new Set(
        (honors.rows() as unknown as SchoolHonorRow[])
          .filter(
            (row) =>
              row.honor === honor.winners!.field && row.startYear === startYear,
          )
          .flatMap((row) => row.crownedIds ?? []),
      );
      const entrants = new Map<string, Student[]>();
      const placeOf = new Map<string, string>();
      for (const [placeId, students] of byPlace) {
        const field = students.filter((s) => champions.has(s.id));
        if (!field.length) continue;
        entrants.set(placeId, field);
        for (const s of field) placeOf.set(s.id, placeId);
      }
      for (const { crowned, field } of crownRegions(
        entrants,
        score,
        honor.winners.perRegion,
      ).values())
        for (const winner of crowned) {
          const placeId = placeOf.get(winner.id)!;
          const kept = decided.get(placeId);
          decided.set(placeId, {
            cleared: [...(kept?.cleared ?? []), winner],
            count: (kept?.count ?? 0) + 1,
            total: field,
            expected: honor.winners.perRegion,
          });
        }
    } else
      for (const [placeId, students] of byPlace) {
        if (honor.winners?.perPlace !== undefined) {
          // A bee always crowns its winner: the place's highest-ranked student.
          const result = crownWinners(students, score, honor.winners.perPlace);
          decided.set(placeId, {
            cleared: result.crowned,
            count: result.crowned.length,
            total: result.total,
            expected: honor.winners.perPlace,
          });
          continue;
        }
        const carryId = `honor:${honor.key}:${placeId}`;
        const carried =
          (carry.get(carryId) as unknown as { owed: number } | undefined)
            ?.owed ?? 0;
        const result = pullHonor(
          students,
          score,
          api.parameter(honor.pull!.strengthParameter),
          (s) => seniorLine(core.seed, `${honor.key}:${s.id}:${startYear}`),
          carried,
        );
        carry.put({
          id: carryId,
          owed: result.owedAfter,
          date,
          startYear,
          students: result.total,
          expected: result.expected,
        } as never);
        decided.set(placeId, {
          cleared: result.cleared,
          count: result.cleared.reduce((n, s) => n + s.weight, 0),
          total: result.total,
          expected: result.expected,
          owing: {
            owedBefore: result.owedBefore,
            owedAfter: result.owedAfter,
          },
        });
      }
    for (const [
      placeId,
      { cleared, count, total, expected, owing },
    ] of decided) {
      if (!cleared.length) continue;
      const id = `${honor.key}:${placeId}:${date}`;
      const eventId = `${SCHOOL_HONOR_EVENT}:${id}`;
      const schoolId = schoolOfPlace(core, placeId);
      const name = schoolName(core, schoolId);
      const personIds = cleared.filter((s) => s.full).map((s) => s.id);
      const row: SchoolHonorRow = {
        id,
        honor: honor.key,
        tier: honor.tier,
        placeId,
        schoolId,
        date,
        startYear,
        count,
        personIds,
        crownedIds: cleared.map((s) => s.id),
        students: total,
        expected,
        ...owing,
        eventId,
      };
      honors.put(row as never);
      written.push(row);
      api.emit({
        id: eventId,
        date,
        kind: SCHOOL_HONOR_EVENT,
        personIds: personIds as PersonId[],
        placeId,
        source: {
          tag: basis.tag,
          asOf: date,
          citation: basis.source,
          estimatedFrom: basis.derivation,
        },
        publicRecord: true,
        facts: {
          honor: honor.key,
          tier: honor.tier,
          count: `${count}`,
          record: id,
          ...(name ? { school: name } : {}),
          // What the paper tells of it: the month of the honor a winner goes
          // on toward, and a lone full winner's grade that school year.
          ...(followingMonth(honor.key)
            ? { nextMonth: followingMonth(honor.key)! }
            : {}),
          ...(personIds.length === 1 && count === 1
            ? {
                grade: `${gradeIn(core.people.get(personIds[0] as PersonId)?.birthDate ?? date, startYear)}`,
              }
            : {}),
        },
      });
    }
  }
  return written;
}
