/**
 * School outcomes (each school year, every place). In the testing month every
 * enrolled student of a tested grade gets a math and a reading record, and on
 * the last day of the school year every senior a graduation record. Both
 * tiers follow one rule: the place's expected share is its base (the web's
 * 2024 state base) times the web's factor for the student's income fifth,
 * spread over the fifths by the researched gradient; within a fifth the
 * count is filled from the top by each student's own standing (attendance
 * and study traits), a counted student standing for as many real students as
 * their household's weight, and the fraction left over carries to next year.
 * A math student whose household moved into the town after the school year
 * began switched schools, and the school-move link (carried here, not run by
 * the web) lowers that student's own share by its researched size.
 * There is no roll. A full student keeps a result record; counted students
 * are kept as group counts, and their results are read the same way by every
 * engine that reads the place's measures (schoolMeasure).
 *
 * The college step (owner, Oct 29, 2026: a background simulation, never a
 * step the player takes) is decided on the same day for the seniors who
 * graduate, by the same standing: each is ranked within their income fifth
 * for whether they enroll (the immediate enrollment share) and, of those who
 * enroll, whether they complete a bachelor's (the six-year completion share
 * times the web's factor for the college completion outcome, which is how
 * the state's higher education line reaches a named graduate). Each share is
 * the NCES figure moved by the world's own factor for that table
 * (worldRateFactor), so no two worlds open on the same college-going rate. A
 * completer holds a bachelor's, and an enrolled graduate who does not holds
 * some college, from the day normal time ends (collegeOf), which the jobs
 * engine reads when it prices a hire.
 */
import data from "./data/school/outcomes.json" with { type: "json" };
import { ageOn } from "./counted-groups";
import { countedJobHeads, countedJobsOf } from "./counted-job-heads";
import { fullHouseholdIncomes } from "./counted-income-fifth";
import {
  countedHouseholdsByPlace,
  groupKeyOf,
  residentsRuntime,
} from "./residents-reads";
import { incomeBandOn } from "./counted-income-reads";
import { BUDGETS_MODULE_ID, budgetsOf, governments } from "./modules/budgets";
import type { MoveRecord } from "./modules/counted-moves";
import { COUNTED_MOVES_MODULE_ID, countedMoves } from "./counted-moves-reads";
import { placeOutcome } from "./modules/outcome-web-reads";
import { baseOf, carriedLink } from "./outcome-web-model";
import { webReach } from "./outcome-web-reach";
import { putOutputNumber } from "./output-numbers";
import { SCHOOL_MODULE_ID, type SchoolMeasureRow } from "./school-measures";
import type { CoreAPI, CoreState } from "./types";
import { worldRateFactor } from "./world-base-rates";
import {
  openingPupilsPerTeacher,
  publicShareOfChildren,
} from "./private-tuition-reenroll";

export type SchoolKind = "math" | "reading" | "graduation";

/** The outcomes the engine decides (and, for spending, records), by name. */
export const SCHOOL_MEASURE = {
  math: "school.math-proficient-pct",
  reading: "school.reading-proficient-pct",
  graduation: "school.graduation-pct",
  spending: "school.spending-per-student",
  /** Of a graduating class, the share who enroll in college; the engine's own record, not an outcome the web keeps. */
  enrollment: "school.college-enrollment-pct",
  /** The web's college completion outcome: the engine multiplies each enrolled graduate's completion rate by its factor. */
  college: "school.college-completion-pct",
} as const;

export interface Student {
  readonly id: string;
  readonly weight: number;
  readonly fifth: number;
  readonly standing: number;
  readonly full: boolean;
  /**
   * The counted-moves record of the move that put the student's household in
   * this town after the school year began, if it did: the student switched
   * schools this year (school-move-to-scores).
   */
  readonly movedIn?: string;
}

/** A student's result record: every result of a full student, and a counted senior's graduation. */
export interface SchoolResultRow {
  readonly id: string;
  readonly personId: string;
  readonly placeId: string;
  readonly measure: string;
  readonly startYear: number;
  readonly date: string;
  /** Proficient (a test) or graduated (a senior's year). */
  readonly passed: boolean;
  readonly incomeFifth: number;
  readonly factor: number;
  readonly webRecordId: string | null;
  readonly measureId: string;
  /** A counted student's household weight: the students the record stands for. */
  readonly weight?: number;
  /** A math record of a student who switched schools this year: the counted-moves record it stands on, and the link's size applied to the student's own rate. */
  readonly movedIn?: string;
  readonly switchSize?: number;
}

/** The counted (and full) students of one income fifth in one place, as counts. */
export interface SchoolGroupRow {
  readonly id: string;
  readonly placeId: string;
  readonly measure: string;
  readonly startYear: number;
  readonly incomeFifth: number;
  readonly students: number;
  readonly passed: number;
  readonly expected: number;
  readonly factor: number;
  /** A math group: the students who switched schools this year (their households' weight) and the link's size applied to each one's rate. */
  readonly switched?: number;
  readonly switchSize?: number;
  /** A math or reading group: the district's pupil-teacher ratio read for the year, and the shift in standard deviations it put on the cohort's scores (class-size-to-scores). */
  readonly classSize?: {
    readonly ratio: number;
    readonly teachers: number;
    readonly shiftSd: number;
  };
}

/**
 * A graduate's college record, one for each senior who graduated: whether they
 * enrolled and, if so, whether they complete a bachelor's and the day they
 * hold the result from. The completion rate is the graduate's income fifth's
 * researched share, moved by the world's factor for it, times the web's factor
 * for the college completion outcome, read from the web month row
 * `webRecordId` the day it was decided.
 */
export interface CollegeRow {
  readonly id: string;
  readonly personId: string;
  readonly placeId: string;
  readonly startYear: number;
  readonly date: string;
  readonly incomeFifth: number;
  readonly enrolled: boolean;
  /** The enrollment share of the graduate's income fifth (0 to 1) that the ranking filled. */
  readonly enrollmentRate: number;
  /** Enrolled: whether they complete. */
  readonly completes: boolean;
  /** Enrolled: the share of the graduate's income fifth who complete (0 to 1), the research's share times the web's factor. */
  readonly completionRate?: number;
  /** Enrolled: the same share before the web's factor. */
  readonly completionBaseRate?: number;
  /** Enrolled: the web's factor for the college completion outcome on the graduate's income fifth. */
  readonly factor?: number;
  /** Enrolled: the web month row the factor stood on. */
  readonly webRecordId?: string | null;
  /** Enrolled: the day normal time ends, from which a completer holds the bachelor's and one who does not holds some college. */
  readonly endsOn?: string;
  /** A counted graduate's household weight: the students the record stands for. */
  readonly weight?: number;
  readonly measureId: string;
}

const table = (api: CoreAPI, name: string) =>
  api.moduleState(SCHOOL_MODULE_ID).table(name);

/** The year the school year began in (its first day is September 1). */
export function schoolStartYear(date: string, firstDay: string): number {
  const year = Number(date.slice(0, 4));
  return date.slice(5) >= firstDay ? year : year - 1;
}

/**
 * The households that moved into the town after the school year began (its
 * first day, September 1, is not after it), by household id, with the
 * counted-moves record of the move: every student of one switched schools
 * this year. A household that moved twice stands on its latest move.
 */
export function movedInSince(
  api: CoreAPI,
  startYear: number,
): ReadonlyMap<string, MoveRecord> {
  const first = `${startYear}-09-01`;
  const today = api.state.date;
  const moved = new Map<string, MoveRecord>();
  // A world opened without the counted-moves engine records no move, so no
  // student switched schools in it.
  if (!api.state.modules.has(COUNTED_MOVES_MODULE_ID)) return moved;
  for (const row of countedMoves(api))
    if (row.direction === "in" && row.date > first && row.date <= today)
      moved.set(row.householdId, row);
  return moved;
}

/** Students of one grade today, by place; full people with their attendance, counted people with their household's weight. */
export function studentsByPlace(
  api: CoreAPI,
  grade: number,
  startYear: number,
  attendance: (personId: string) => number | undefined,
): Map<string, Student[]> {
  const core = api.state as CoreState;
  const date = core.date;
  const sept = `${startYear}-09-01`;
  const age = data.gradeAgeFirst + grade;
  const wAttend = api.parameter(data.standing.attendanceWeightParameter);
  const wTrait = api.parameter(data.standing.traitWeightParameter);
  const traitMean = (traits: Readonly<Record<string, number>>) => {
    let sum = 0;
    for (const key of data.standing.traits) sum += traits[key] ?? 0;
    return sum / data.standing.traits.length;
  };
  const byPlace = new Map<string, Student[]>();
  const add = (placeId: string, student: Student) => {
    const list = byPlace.get(placeId);
    if (list) list.push(student);
    else byPlace.set(placeId, [student]);
  };
  const inactive = new Set(
    core.data.tiers
      .filter((tier) => tier.cadence === "inactive")
      .map((tier) => tier.id),
  );
  // Full students use the same wages, awards, and public benefits as the
  // counted students.
  const incomes = fullHouseholdIncomes(core);
  /** Full students' recorded attendance shares, by place. */
  const fullShares = new Map<string, number[]>();
  const moved = movedInSince(api, startYear);
  const fullStudents: {
    placeId: string;
    id: string;
    fifth: number;
    trait: number;
    attended: number | undefined;
    movedIn: string | undefined;
  }[] = [];
  for (const person of core.people.values()) {
    if (!person.alive || inactive.has(person.tier)) continue;
    if (ageOn(person.birthDate, sept) !== age) continue;
    const attended = attendance(person.id);
    if (attended !== undefined)
      fullShares.set(person.placeId, [
        ...(fullShares.get(person.placeId) ?? []),
        attended,
      ]);
    fullStudents.push({
      placeId: person.placeId,
      id: person.id,
      fifth: incomeBandOn(api, incomes.get(person.householdId) ?? 0),
      trait: traitMean(person.traits),
      attended,
      movedIn: moved.get(person.householdId)?.id,
    });
  }
  // stopgapId: SG-SCHOOL-counted-attendance (a counted student, and a full
  // one with no attendance record yet, attends as the same place's full
  // students do on average; every day where none is recorded)
  api.stopgap("SG-SCHOOL-counted-attendance");
  const meanAttendance = (placeId: string) => {
    const shares = fullShares.get(placeId);
    return shares?.length
      ? shares.reduce((n, v) => n + v, 0) / shares.length
      : api.parameter("one");
  };
  for (const s of fullStudents)
    add(s.placeId, {
      id: s.id,
      weight: 1,
      fifth: s.fifth,
      standing:
        wAttend * (s.attended ?? meanAttendance(s.placeId)) + wTrait * s.trait,
      full: true,
      ...(s.movedIn ? { movedIn: s.movedIn } : {}),
    });
  const rt = residentsRuntime(core);
  if (rt)
    for (const [placeId, records] of countedHouseholdsByPlace(core)) {
      for (const record of records) {
        const kids = record.people.filter(
          (person) => ageOn(person.birthDate, sept) === age,
        );
        if (!kids.length) continue;
        const at = rt.store.householdOf.get(record.household.id);
        if (at === undefined) continue;
        const h = rt.store.households[at]!;
        const weight = rt.store.weightOf(h);
        // A juvenile facility's residents count as the town's students.
        // stopgapId: SG-GQ-juvenile-school
        const fifth = groupKeyOf(rt, h, date).incomeBand;
        const movedIn = moved.get(record.household.id)?.id;
        for (const kid of kids)
          add(placeId, {
            id: kid.id,
            weight,
            fifth,
            standing:
              wAttend * meanAttendance(placeId) +
              wTrait * traitMean(kid.traits),
            full: false,
            ...(movedIn ? { movedIn } : {}),
          });
      }
    }
  return byPlace;
}

/** How much more likely a student of this income fifth is to clear the line, before scaling to the place. */
function gradientOf(kind: SchoolKind, fifth: number): number {
  const rows = data.gradient[kind];
  const share = data.gradient.eligibleShareByIncomeFifth[fifth] ?? 0;
  return share * rows.eligible + (1 - share) * rows.notEligible;
}

/** A place's base for a measure: the latest web month's own base (its state's 2024 level), else the median of the places the research reports. */
function baseFor(
  api: CoreAPI,
  placeId: string,
  measure: string,
): { base: number; recordId: string | null } {
  const record = placeOutcome(api, placeId, measure);
  return record?.base !== undefined
    ? { base: record.base, recordId: record.recordId }
    : { base: baseOf(measure, "", api.state.seed).value, recordId: null };
}

/** The standard normal density at x. */
const normalDensity = (x: number) =>
  Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

/** The z-score with this share of the normal curve below it (Acklam's rational approximation, relative error under 1.2e-9). */
function normalQuantile(p: number): number {
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269,
    -30.66479806614716, 2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866,
    66.80131188771972, -13.28068155288572,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    0.007784695709041462, 0.3224671290700398, 2.445134137142996,
    3.754408661907416,
  ];
  const q = Math.min(1 - 1e-9, Math.max(1e-9, p));
  if (q < 0.02425) {
    const r = Math.sqrt(-2 * Math.log(q));
    return (
      (((((c[0]! * r + c[1]!) * r + c[2]!) * r + c[3]!) * r + c[4]!) * r +
        c[5]!) /
      ((((d[0]! * r + d[1]!) * r + d[2]!) * r + d[3]!) * r + 1)
    );
  }
  if (q > 1 - 0.02425) return -normalQuantile(1 - q);
  const r = q - 0.5;
  const t = r * r;
  return (
    ((((((a[0]! * t + a[1]!) * t + a[2]!) * t + a[3]!) * t + a[4]!) * t +
      a[5]!) *
      r) /
    (((((b[0]! * t + b[1]!) * t + b[2]!) * t + b[3]!) * t + b[4]!) * t + 1)
  );
}

/**
 * A district's pupil-teacher ratio, read from records the world keeps: the
 * tested cohort's pupils stand for each of the grades, a public share of them
 * attend the district, over the district's teacher jobs (a named teacher is
 * one, a counted teacher the heads its employer's staffing sets). Null where
 * the place has no teacher.
 * stopgapId: SG-SCHOOL-class-size-cohort
 */
export function pupilTeacherRatio(
  api: CoreAPI,
  placeId: string,
  cohortPupils: number,
): number | null {
  const teachers = districtTeachers(api, placeId);
  if (!(teachers > 0)) return null;
  return (
    (cohortPupils *
      data.classSize.gradesPerDistrict.value *
      publicShareOfChildren(api, placeId)) /
    teachers
  );
}

/** The teachers of the place's school districts: a named teacher is one, a counted teacher the heads its employer's staffing sets. */
export function districtTeachers(api: CoreAPI, placeId: string): number {
  const core = api.state as CoreState;
  const districts = [...core.organizations.values()].filter(
    (org) =>
      org.placeId === placeId &&
      (org.classification ?? "").startsWith("service:school"),
  );
  const ids = new Set(districts.map((org) => org.id));
  let teachers = 0;
  for (const job of core.jobs.values())
    if (
      ids.has(job.organizationId) &&
      job.occupationClassification === "profession:teacher"
    )
      teachers += 1;
  for (const org of districts)
    for (const job of countedJobsOf(core, org.id))
      if (job.occupationClassification === "profession:teacher")
        teachers += countedJobHeads(core, job);
  return teachers;
}

/**
 * The shift, in standard deviations, a district's class size puts on its
 * eighth graders' scores: pupils fewer per teacher than the ratio the world
 * opened on, as a share of the gap between small and regular classes in the
 * Tennessee experiment, times the first-grade-3 advantage in standard
 * deviations (percentile points over the percentile standard deviation),
 * of which grade 8 keeps the researched share (class-size-to-scores).
 */
export function classSizeShiftSd(api: CoreAPI, ratio: number): number {
  const cs = data.classSize;
  const fewer = openingPupilsPerTeacher(api, ratio) - ratio;
  return (
    (fewer / cs.contrastPupils.value) *
    (cs.firstGradePercentilePoints.value / cs.percentileSd.value) *
    cs.gradeEightRetained.value
  );
}

/** The change in the share clearing a line a standard-deviation shift makes, at the place's base share (normal density at the base share's z-score times the shift). */
export function passShareChange(baseShare: number, shiftSd: number): number {
  const share = Math.min(0.999, Math.max(0.001, baseShare));
  return normalDensity(normalQuantile(1 - share)) * shiftSd;
}

/**
 * Decide one outcome for every student of its grade in every place, and keep
 * the records. Returns the measure rows written.
 */
export function decideSchoolOutcome(
  api: CoreAPI,
  kind: SchoolKind,
  startYear: number,
  attendance: (personId: string) => number | undefined,
): SchoolMeasureRow[] {
  const measure = SCHOOL_MEASURE[kind];
  const date = api.state.date;
  // stopgapId: SG-SCHOOL-hispanic-enrollment (no enrollment by ethnicity; that measure stays the web's ledger)
  api.stopgap("SG-SCHOOL-hispanic-enrollment");
  // stopgapId: SG-SCHOOL-links-not-running (seven links into school outcomes lack a recorded cause or a per-student exposure record)
  api.stopgap("SG-SCHOOL-links-not-running");
  // stopgapId: SG-SCHOOL-switch-window (a switch is a household that moved into the town after the school year began; the move's cost to classmates is not applied)
  if (kind === "math") api.stopgap(data.stopgaps.switchWindow);
  // A student who switched schools this year takes the school-move link's
  // size on their own rate; the web does not run it (carriedBy), the
  // student's own move record is its cause.
  const switchSize =
    kind === "math" ? carriedLink(data.links.schoolMove).size! : 0;
  const written: SchoolMeasureRow[] = [];
  const carry = table(api, "carry");
  for (const [placeId, students] of studentsByPlace(
    api,
    data.tested[kind],
    startYear,
    attendance,
  )) {
    // Only a place the web follows is decided here; the coarser places
    // around it have no conditions recorded to read.
    if (!placeOutcome(api, placeId, measure)) continue;
    const { base, recordId } = baseFor(api, placeId, measure);
    const total = students.reduce((n, s) => n + s.weight, 0);
    const byFifth = new Map<number, Student[]>();
    for (const s of students) {
      const list = byFifth.get(s.fifth);
      if (list) list.push(s);
      else byFifth.set(s.fifth, [s]);
    }
    // The district's class size: pupils per teacher against the ratio it
    // opened on moves the eighth graders' scores (class-size-to-scores).
    let classSize:
      { ratio: number; teachers: number; shiftSd: number } | undefined;
    let classChange = 0;
    if (kind !== "graduation") {
      const ratio = pupilTeacherRatio(api, placeId, total);
      if (ratio !== null) {
        const shiftSd = classSizeShiftSd(api, ratio);
        classChange = passShareChange(base / 100, shiftSd);
        classSize = {
          ratio,
          teachers: districtTeachers(api, placeId),
          shiftSd,
        };
        api.stopgap(data.stopgaps.classSize);
      }
    }
    // Scale the researched gradient so the place's mean is its own level.
    let norm = 0;
    for (const [fifth, list] of byFifth)
      norm +=
        (list.reduce((n, s) => n + s.weight, 0) / total) *
        gradientOf(kind, fifth);
    const measureId = `${placeId}:${measure}:${startYear}`;
    let passedAll = 0,
      expectedAll = 0;
    /** The seniors who graduate, who go on to the college step. */
    const graduates: Student[] = [];
    for (const fifth of [...byFifth.keys()].sort((a, b) => a - b)) {
      const list = byFifth.get(fifth)!;
      const weight = list.reduce((n, s) => n + s.weight, 0);
      const factor = webReach(api, placeId, measure, {
        incomeFifth: fifth,
      }).factor;
      const share = Math.min(
        1,
        Math.max(
          0,
          ((base / 100) * factor + classChange) *
            (gradientOf(kind, fifth) / norm),
        ),
      );
      const switched = list.reduce((n, s) => n + (s.movedIn ? s.weight : 0), 0);
      const expected = share * (weight + switchSize * switched);
      const carryId = `${placeId}:${measure}:${fifth}`;
      let owed =
        ((carry.get(carryId) as unknown as { owed: number } | undefined)
          ?.owed ?? 0) + expected;
      list.sort((a, b) => b.standing - a.standing || (a.id < b.id ? -1 : 1));
      let passed = 0;
      const cleared = clearsInOrder(
        list.map((s) => s.weight),
        owed,
      );
      for (const [at, s] of list.entries()) {
        const clears = cleared[at]!;
        if (clears) {
          owed -= s.weight;
          passed += s.weight;
          if (kind === "graduation") graduates.push(s);
        }
        // A full student keeps every result; a counted senior keeps their
        // graduation, which the jobs engine reads when it prices their hire,
        // standing for as many students as their household's weight.
        if (s.full || kind === "graduation")
          table(api, "results").put({
            id: `${measure}:${s.id}:${startYear}`,
            personId: s.id,
            placeId,
            measure,
            startYear,
            date,
            passed: clears,
            incomeFifth: fifth,
            factor,
            webRecordId: recordId,
            measureId,
            ...(s.full ? {} : { weight: s.weight }),
            ...(s.movedIn && kind === "math"
              ? { movedIn: s.movedIn, switchSize }
              : {}),
          } satisfies SchoolResultRow as never);
      }
      carry.put({ id: carryId, owed } as never);
      table(api, "groups").put({
        id: `${measureId}:${fifth}`,
        placeId,
        measure,
        startYear,
        incomeFifth: fifth,
        students: weight,
        passed,
        expected,
        factor,
        ...(kind === "math" ? { switched, switchSize } : {}),
        ...(classSize ? { classSize } : {}),
      } satisfies SchoolGroupRow as never);
      passedAll += passed;
      expectedAll += expected;
    }
    const row: SchoolMeasureRow = {
      id: measureId,
      placeId,
      startYear,
      date,
      measure,
      // A cohort too small to measure reads the place's expected rate (its
      // base times the web's factors), never a count of none passing.
      value: total
        ? ((total < api.parameter("schoolMeasureMinimumStudents")
            ? expectedAll
            : passedAll) /
            total) *
          100
        : base,
      students: total,
      passed: passedAll,
      expected: expectedAll,
      webRecordId: recordId,
    };
    table(api, "measures").put(row as never);
    written.push(row);
    if (kind === "graduation")
      decideCollege(api, placeId, graduates, startYear);
  }
  return written;
}

/** One income fifth's students spent down in order of standing against an owed share, the fraction left over carried to next year. */
function clearByStanding(
  api: CoreAPI,
  carryId: string,
  list: Student[],
  expected: number,
): { cleared: boolean[]; passed: number } {
  const carry = table(api, "carry");
  let owed =
    ((carry.get(carryId) as unknown as { owed: number } | undefined)?.owed ??
      0) + expected;
  list.sort((a, b) => b.standing - a.standing || (a.id < b.id ? -1 : 1));
  const cleared = clearsInOrder(
    list.map((s) => s.weight),
    owed,
  );
  let passed = 0;
  for (const [at, s] of list.entries())
    if (cleared[at]) {
      owed -= s.weight;
      passed += s.weight;
    }
  carry.put({ id: carryId, owed } as never);
  return { cleared, passed };
}

const groupByFifth = (students: readonly Student[]) => {
  const groups = new Map<number, Student[]>();
  for (const s of students) {
    const list = groups.get(s.fifth);
    if (list) list.push(s);
    else groups.set(s.fifth, [s]);
  }
  return groups;
};

const weightOf = (list: readonly Student[]) =>
  list.reduce((n, s) => n + s.weight, 0);

/** How likely a graduate of this income fifth is to enroll in college, before scaling to the class. */
function enrollmentGradient(fifth: number): number {
  const values = data.college.enrollment.gradientByIncomeFifth.values;
  return values[fifth] ?? values[Math.floor(values.length / 2)]!;
}

/** How likely an enrolled graduate of this income fifth is to complete, before scaling to the enrolled: the Pell-eligible and not-eligible rates, mixed by the fifth's eligible share. */
function completionGradient(fifth: number): number {
  const rows = data.college.completion.gradient;
  const share = data.gradient.eligibleShareByIncomeFifth[fifth] ?? 0;
  return share * rows.eligible + (1 - share) * rows.notEligible;
}

/**
 * The college step of one place's graduating class, on the day graduation is
 * decided. Enrollment first: the national immediate enrollment share, spread
 * over the income fifths by the researched gradient so the class's mean is
 * that share, filled from the top of each fifth by standing. Then, among those
 * who enrolled, completion: the six-year completion share spread the same way
 * and multiplied by the web's factor for the college completion outcome on the
 * fifth, so a larger higher education line raises each enrolled graduate's
 * rate (higher-education-spending-to-college-completion). A counted graduate
 * stands for their household's weight in both. There is no roll.
 */
function decideCollege(
  api: CoreAPI,
  placeId: string,
  graduates: readonly Student[],
  startYear: number,
): void {
  if (!graduates.length) return;
  // stopgapId: SG-SCHOOL-college-decided-at-graduation (enrollment and completion are both decided on the senior year's last day at the NCES national shares, not year by year in college; every completer holds the degree at normal time)
  api.stopgap(data.stopgaps.collegeDecidedAtGraduation);
  // stopgapId: SG-SCHOOL-college-stock-ledger (the share of adults with a degree stays the outcome web's ledger; the degrees decided here are its yearly flow and are not yet summed into it)
  api.stopgap(data.stopgaps.collegeStockLedger);
  const date = api.state.date;
  const { enrollment, completion } = data.college;
  const classMeasureId = `${placeId}:${SCHOOL_MEASURE.college}:${startYear}`;
  // The NCES shares are the center; this world's own factor moves each once.
  const worldEnrollment = worldRateFactor(api.state.seed, "collegeEnrollment");
  const worldCompletion = worldRateFactor(api.state.seed, "collegeCompletion");
  // Enrollment, from the whole graduating class.
  const classWeight = weightOf(graduates);
  const classFifths = groupByFifth(graduates);
  let enrollNorm = 0;
  for (const [fifth, list] of classFifths)
    enrollNorm += (weightOf(list) / classWeight) * enrollmentGradient(fifth);
  const enrolled: Student[] = [];
  const enrollRate = new Map<number, number>();
  for (const fifth of [...classFifths.keys()].sort((a, b) => a - b)) {
    const list = classFifths.get(fifth)!;
    const weight = weightOf(list);
    const share = Math.min(
      1,
      (enrollment.share.value / 100) *
        worldEnrollment *
        (enrollmentGradient(fifth) / enrollNorm),
    );
    enrollRate.set(fifth, share);
    const { cleared, passed } = clearByStanding(
      api,
      `${placeId}:${SCHOOL_MEASURE.enrollment}:${fifth}`,
      list,
      share * weight,
    );
    for (const [at, s] of list.entries()) if (cleared[at]) enrolled.push(s);
    table(api, "groups").put({
      id: `${placeId}:${SCHOOL_MEASURE.enrollment}:${startYear}:${fifth}`,
      placeId,
      measure: SCHOOL_MEASURE.enrollment,
      startYear,
      incomeFifth: fifth,
      students: weight,
      passed,
      expected: share * weight,
      factor: 1,
    } satisfies SchoolGroupRow as never);
  }
  // Completion, from those who enrolled: the web's factor is read here, for
  // each fifth, the moment the engine decides it.
  const enrolledWeight = weightOf(enrolled);
  const enrolledFifths = groupByFifth(enrolled);
  let completeNorm = 0;
  for (const [fifth, list] of enrolledFifths)
    completeNorm +=
      (weightOf(list) / enrolledWeight) * completionGradient(fifth);
  const decided = new Map<
    string,
    {
      completes: boolean;
      baseRate: number;
      rate: number;
      factor: number;
      webRecordId: string | null;
    }
  >();
  for (const fifth of [...enrolledFifths.keys()].sort((a, b) => a - b)) {
    const list = enrolledFifths.get(fifth)!;
    const weight = weightOf(list);
    const reach = webReach(api, placeId, SCHOOL_MEASURE.college, {
      incomeFifth: fifth,
    });
    const baseRate = Math.min(
      1,
      (completion.share.value / 100) *
        worldCompletion *
        (completionGradient(fifth) / completeNorm),
    );
    const rate = Math.min(1, baseRate * reach.factor);
    const { cleared, passed } = clearByStanding(
      api,
      `${placeId}:${SCHOOL_MEASURE.college}:${fifth}`,
      list,
      rate * weight,
    );
    for (const [at, s] of list.entries())
      decided.set(s.id, {
        completes: cleared[at]!,
        baseRate,
        rate,
        factor: reach.factor,
        webRecordId: reach.recordId,
      });
    table(api, "groups").put({
      id: `${classMeasureId}:${fifth}`,
      placeId,
      measure: SCHOOL_MEASURE.college,
      startYear,
      incomeFifth: fifth,
      students: weight,
      passed,
      expected: rate * weight,
      factor: reach.factor,
    } satisfies SchoolGroupRow as never);
  }
  // Every graduate keeps their college record: the enrollment they were ranked
  // for and, if they enrolled, the completion decided for them.
  const endsOn = `${startYear + 1 + data.college.yearsToDegree.value}-${data.college.awardDay.value}`;
  for (const s of graduates) {
    const done = decided.get(s.id);
    table(api, "college").put({
      id: `${SCHOOL_MEASURE.college}:${s.id}:${startYear}`,
      personId: s.id,
      placeId,
      startYear,
      date,
      incomeFifth: s.fifth,
      enrolled: !!done,
      enrollmentRate: enrollRate.get(s.fifth) ?? 0,
      completes: done?.completes ?? false,
      ...(done
        ? {
            completionRate: done.rate,
            completionBaseRate: done.baseRate,
            factor: done.factor,
            webRecordId: done.webRecordId,
          }
        : {}),
      ...(done ? { endsOn } : {}),
      ...(s.full ? {} : { weight: s.weight }),
      measureId: classMeasureId,
    } satisfies CollegeRow as never);
  }
}

/**
 * Who clears when a fifth's owed share is spent down its students in order of
 * standing: each clears only if the owed share left covers their whole weight,
 * and the walk stops at the first who does not, so a lower-standing student
 * never clears past a higher one. Monotone: more owed share never fails
 * anyone who cleared with less.
 */
export function clearsInOrder(
  weights: readonly number[],
  owed: number,
): boolean[] {
  let left = owed;
  let walking = true;
  return weights.map((weight) => {
    const clears = walking && left + 1e-9 >= weight;
    if (clears) left -= weight;
    else walking = false;
    return clears;
  });
}

/** Real students aged 5 to 17 at the start of the school year, and all residents, by place (full people and counted weights). */
function populationByPlace(
  api: CoreAPI,
  startYear: number,
): Map<string, { students: number; residents: number }> {
  const core = api.state as CoreState;
  const sept = `${startYear}-09-01`;
  const first = api.parameter("openingSchoolAgeFirst");
  const last = api.parameter("openingSchoolAgeLast");
  const inRange = (birthDate: string) => {
    const age = ageOn(birthDate, sept);
    return age >= first && age <= last;
  };
  const count = new Map<string, { students: number; residents: number }>();
  const add = (placeId: string, students: number, residents: number) => {
    const row = count.get(placeId) ?? { students: 0, residents: 0 };
    row.students += students;
    row.residents += residents;
    count.set(placeId, row);
  };
  for (const person of core.people.values())
    if (person.alive) add(person.placeId, inRange(person.birthDate) ? 1 : 0, 1);
  const rt = residentsRuntime(core);
  if (rt)
    for (const [placeId, records] of countedHouseholdsByPlace(core))
      for (const record of records) {
        const at = rt.store.householdOf.get(record.household.id);
        if (at === undefined) continue;
        const weight = rt.store.weightOf(rt.store.households[at]!);
        add(
          placeId,
          record.people.filter((p) => inRange(p.birthDate)).length * weight,
          record.people.length * weight,
        );
      }
  return count;
}

/**
 * Spending per student: what the town's city and county spend on schools per
 * resident (the schools line of the budget in force over the government's
 * residents), times the town's residents, over the students enrolled. The
 * town is the place the web follows with the most students. Recorded once a
 * year with the tests. This row is the one figure: the outcome web keeps none
 * of its own, and the registry's year row (school.spending-per-student) is
 * written from it with the students and residents behind it. A town with few
 * children shows its money over those few students, never a floor or a county
 * figure.
 */
export function recordSchoolSpending(
  api: CoreAPI,
  startYear: number,
): SchoolMeasureRow | null {
  const core = api.state as CoreState;
  if (!core.modules.has(BUDGETS_MODULE_ID)) return null;
  const measure = SCHOOL_MEASURE.spending;
  const town = [...populationByPlace(api, startYear)]
    .filter(([placeId]) =>
      placeOutcome(api, placeId, SCHOOL_MEASURE.graduation),
    )
    .sort((a, b) => b[1].students - a[1].students || (a[0] < b[0] ? -1 : 1))[0];
  if (!town || town[1].students <= 0) return null;
  const [placeId, { students, residents }] = town;
  let perResident = 0;
  const lines: string[] = [];
  for (const gov of governments(api)) {
    if ((gov.level !== "city" && gov.level !== "county") || !gov.residents)
      continue;
    const budget = [...budgetsOf(api, gov.id)]
      .filter((row) => row.startsOn <= core.date)
      .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
    const line = budget?.spendingMinor["schools"];
    if (!budget || !line) continue;
    perResident += line / gov.residents;
    lines.push(budget.id);
  }
  if (!perResident) return null;
  const row: SchoolMeasureRow = {
    id: `${placeId}:${measure}:${startYear}`,
    placeId,
    startYear,
    date: core.date,
    measure,
    value: (perResident * residents) / 100 / students,
    students,
    passed: 0,
    expected: 0,
    webRecordId: null,
    budgetIds: lines,
  };
  table(api, "measures").put(row as never);
  // The registry's figures, with the money and the people behind them.
  const inputs = {
    students: Math.round(students),
    residents: Math.round(residents),
    schoolsPerResident: Math.round(perResident) / 100,
    measureId: row.id,
    budgetIds: lines.join(","),
  };
  putOutputNumber(
    api,
    "school.spending-per-student",
    placeId,
    row.value,
    inputs,
  );
  putOutputNumber(api, "school.students", placeId, students, inputs);
  return row;
}

/**
 * A person's graduation record, if their senior year was decided in play:
 * the school year that began when they were a senior's age.
 */
export function graduationOf(
  api: CoreAPI,
  personId: string,
  birthDate: string,
): SchoolResultRow | undefined {
  return seniorRow<SchoolResultRow>(
    api,
    "results",
    SCHOOL_MEASURE.graduation,
    personId,
    birthDate,
  );
}

/** A person's college record, if their senior year was decided in play: the jobs engine reads it, from the day normal time ends, when it prices a hire. */
export function collegeOf(
  api: CoreAPI,
  personId: string,
  birthDate: string,
): CollegeRow | undefined {
  return seniorRow<CollegeRow>(
    api,
    "college",
    SCHOOL_MEASURE.college,
    personId,
    birthDate,
  );
}

/** The row a table keeps for a person's senior year: the school year that began when they were a senior's age. */
function seniorRow<T>(
  api: CoreAPI,
  tableName: string,
  measure: string,
  personId: string,
  birthDate: string,
): T | undefined {
  const age = data.gradeAgeFirst + data.tested.graduation;
  const rows = table(api, tableName);
  const born = Number(birthDate.slice(0, 4));
  for (const startYear of [born + age, born + age + 1]) {
    if (ageOn(birthDate, `${startYear}-09-01`) !== age) continue;
    const row = rows.get(`${measure}:${personId}:${startYear}`);
    if (row) return row as unknown as T;
  }
  return undefined;
}
