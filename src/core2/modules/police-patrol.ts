/**
 * Patrol hours. Once a month, for each place with a police department, one
 * row (`patrol:<place>:<month>`) holds the hours the police are paid for:
 * the paid hours of every open job whose post resolves to the police line
 * (`lineForPost`, the post-line table in src/core2/data/budgets/treasury-spending.json),
 * full people's jobs and counted people's jobs alike, a counted job for as
 * many heads as it stands for. The police lines in force are the limit, each
 * government's at the town's share of its people (`townShareOf`: a state's
 * line pays police across the state, the town's own city all of its line):
 * where that wage money for the month is less than the staff's pay, the hours
 * it pays fall in the same proportion (a cut is felt the next month, before
 * anyone is let go), and where it is more, the hours are the staff's own.
 *
 * The same month, each department hires toward what its line pays: the wage
 * money its government's line sends the town over its staff's pay is the
 * people it can pay, and it posts openings for that gap less the openings it
 * already has, at the jobs engine's pace for closing a staffing gap
 * (`jobsStaffGapActedPerMonth`), through the jobs engine's funded openings
 * (`postFundedOpenings`), which the week's matching fills from named and
 * counted seekers alike. Where the line pays less than its staff and its
 * openings, the openings it posted are withdrawn first; letting people go is
 * the law reach's when a measure cuts the line (law-reach/group-a-staffing.ts).
 * A raise is felt once officers are hired on it. Counted groups carry no
 * police of their own, so the row stands for the whole place.
 *
 * The table keeps the last twelve months of each place; older rows are
 * dropped as each month is written.
 *
 * Nothing here is rolled: hours follow the department's recorded staff and
 * budget. Every paid police-line hour counts as patrol (see the stopgap
 * SG-WORLD-patrol-all-police-hours).
 */
import { moduleCalendar } from "../module-calendar";
import { addDays, makeIsoDate } from "../kernel/dates";
import {
  budgetInForce,
  employerGovernment,
  lineForPost,
  lineWageShare,
  townShareOf,
  treasuryParameter,
} from "../budgets-treasury";
import { BUDGETS_MODULE_ID, type GovernmentRow } from "./budgets";
import {
  lineInForceKey,
  openingsAt,
  postFundedOpenings,
  withdrawOpening,
} from "./jobs";
import { countedJobHeads, countedJobsOf, residentsRuntime } from "./residents";
import type { ModuleRow } from "../module-data";
import type { CoreAPI, CoreModule, CoreState } from "../types";

const PATROL_MODULE_ID = "core2-patrol-v1";
/** The line police pay draws on (src/core2/data/budgets/treasury-spending.json postLines). */
const POLICE_LINE = "police";
/** After the budgets' month has closed on the 1st and the crime engine's on the 4th. */
const SCHEDULE_DAY = "05";
const RUN_KIND = "patrol-month";
const monthOf = (date: string) => date.slice(0, "YYYY-MM".length);

export interface PatrolMonth {
  /** patrol:<place>:<month> */
  id: string;
  placeId: string;
  month: string;
  date: string;
  /** The governments whose police line pays the place's police. */
  governmentIds: string[];
  /** People on the police line (a counted job for its heads). */
  staff: number;
  /** Hours the staff's jobs are paid for this month. */
  staffHours: number;
  /** What the staff are paid this month, in minor units. */
  staffPayMinor: number;
  /** The month's wage money the police lines in force send the town (each at the town's share of its government's people), in minor units (null where no budget is in force). */
  lineWagesMinor: number | null;
  /** Patrol hours: the staff's hours, limited by what the line's wages pay. */
  hours: number;
}

const table = (api: CoreAPI) =>
  api.moduleState(PATROL_MODULE_ID).table("months");
const core = (api: CoreAPI) => api.state as CoreState;

/** One police department in the place: its government, its staff in heads, their month's pay and a job to copy for an opening. */
interface Department {
  organizationId: string;
  gov: GovernmentRow;
  heads: number;
  pay: number;
  templateJobId?: string;
  /** Its counted workers: their records and the jobs they stand for. */
  countedRecords: number;
  countedHeads: number;
}

interface Tally {
  govs: Map<string, GovernmentRow>;
  staff: number;
  hours: number;
  pay: number;
  departments: Department[];
}

/** Each place's police today: the open jobs on the police line, both tiers, with their hours and pay for a month. */
function tallies(api: CoreAPI): Map<string, Tally> {
  const c = core(api);
  const monthDays =
    treasuryParameter("daysPerYear") / treasuryParameter("monthsPerYear");
  const byPlace = new Map<string, Tally>();
  for (const org of c.organizations.values()) {
    if (!org.placeId) continue;
    const gov = employerGovernment(api, org.id);
    if (!gov || gov.level === "federal") continue;
    // A police department (its class draws on the police line) has a row
    // even on a month its staff have all left.
    const department =
      lineForPost(gov.level, "", org.classification) === POLICE_LINE;
    const tally = byPlace.get(org.placeId) ?? {
      govs: new Map<string, GovernmentRow>(),
      staff: 0,
      hours: 0,
      pay: 0,
      departments: [],
    };
    const here: Department = {
      organizationId: org.id,
      gov,
      heads: 0,
      pay: 0,
      countedRecords: 0,
      countedHeads: 0,
    };
    let found = department;
    const add = (
      jobId: string,
      wageDailyMinor: number,
      hoursDaily: number,
      heads: number,
    ) => {
      tally.staff += heads;
      tally.hours += hoursDaily * monthDays * heads;
      tally.pay += wageDailyMinor * monthDays * heads;
      here.heads += heads;
      here.pay += wageDailyMinor * monthDays * heads;
      here.templateJobId ??= jobId;
      found = true;
    };
    for (const jobId of c.finance.jobsByOrganization.get(org.id) ?? []) {
      const job = c.jobs.get(jobId);
      if (
        job &&
        job.endsAt === undefined &&
        lineForPost(gov.level, job.id, org.classification) === POLICE_LINE
      )
        add(job.id, job.wageDailyMinor, job.hoursDaily, 1);
    }
    for (const job of countedJobsOf(c, org.id))
      if (lineForPost(gov.level, job.id, org.classification) === POLICE_LINE) {
        const heads = countedJobHeads(c, job);
        add(job.id, job.wageDailyMinor, job.hoursDaily, heads);
        here.countedRecords += 1;
        here.countedHeads += heads;
      }
    if (!found) continue;
    tally.govs.set(gov.id, gov);
    tally.departments.push(here);
    byPlace.set(org.placeId, tally);
  }
  return byPlace;
}

/**
 * The month's wage money a government's police line in force sends the town:
 * the line's wage share over a month, at the town's share of the
 * government's people. Null where no budget is in force.
 */
function townLineWages(api: CoreAPI, gov: GovernmentRow): number | null {
  const budget = budgetInForce(api, gov.id);
  if (!budget) return null;
  return (
    ((budget.spendingMinor[POLICE_LINE] ?? 0) *
      lineWageShare(api, POLICE_LINE) *
      townShareOf(api, gov)) /
    treasuryParameter("monthsPerYear")
  );
}

/**
 * Each department hires toward what its line pays. A government's wage money
 * for the town is shared among its departments here by their staff's pay
 * (evenly where none is paid yet); a department's share over its pay per
 * head is the staff it can pay. The gap to that, less the openings it has, is
 * closed at the jobs engine's pace a month, in openings that each stand for
 * as many jobs as a counted record of the department (or of the place) does
 * and never for more than the room; the part of an opening left over is
 * carried to the next month on the department's hiring row, so a small gap is
 * still posted in time. Where the line pays for less than the staff and
 * openings held, the openings no measure funded are withdrawn, newest first.
 * A department with no one on it has no pay or job to copy and posts nothing.
 */
function hireToLines(api: CoreAPI, placeId: string, tally: Tally): void {
  const pace = api.parameter("jobsStaffGapActedPerMonth");
  const hiring = api.moduleState(PATROL_MODULE_ID).table("hiring");
  const placeWeight = countedWeightOf(core(api), placeId);
  for (const gov of tally.govs.values()) {
    const wages = townLineWages(api, gov);
    if (wages === null) continue;
    const ours = tally.departments.filter((d) => d.gov.id === gov.id);
    const paid = ours.reduce((n, d) => n + d.pay, 0);
    for (const d of ours) {
      if (!(d.heads > 0) || !(d.pay > 0) || !d.templateJobId) continue;
      const share = paid > 0 ? (wages * d.pay) / paid : wages / ours.length;
      const payable = share / (d.pay / d.heads);
      const open = openingsAt(api, d.organizationId);
      const unfunded = open.filter((p) => !p.fundedBy && !p.offeredTo);
      const posted = open.reduce((n, p) => n + (p.heads ?? 1), 0);
      const room = payable - d.heads - posted;
      const held = hiring.get(d.organizationId) as
        { carry?: number } | undefined;
      if (room < 0) {
        // The line pays for fewer than are held and posted: what no measure
        // funded is withdrawn, newest first.
        let over = -room;
        for (const position of [...unfunded].sort((a, b) =>
          b.id.localeCompare(a.id),
        )) {
          if (over < (position.heads ?? 1)) break;
          withdrawOpening(api, position);
          over -= position.heads ?? 1;
        }
        hiring.put({ id: d.organizationId, carry: 0 } as unknown as ModuleRow);
        continue;
      }
      // An opening stands for as many jobs as the department's counted
      // workers' records do, or the place's counted households' where it has
      // none: the counted tier's own resolution, as the jobs engine's
      // replacements are posted.
      const heads = Math.max(
        1,
        d.countedRecords > 0 ? d.countedHeads / d.countedRecords : placeWeight,
      );
      // A department the engine meets for the first time has hired toward its
      // line through the years before the game opened, and at this pace a
      // gap is all but closed within a few years ((1 - pace) to the months
      // run): the room it opens with is opening stock still to fill, posted
      // at once. After that the gap closes at the pace.
      const carry = held ? (held.carry ?? 0) + pace * room : room;
      // Never more openings than the line has room for: where the room is
      // smaller than a counted record, the opening stands for the room.
      const size = Math.min(heads, Math.max(1, room));
      const count = Math.floor(Math.min(carry, room) / size);
      if (count > 0)
        postFundedOpenings(api, {
          organizationId: d.organizationId,
          templateJobId: d.templateJobId,
          count,
          key: lineInForceKey(POLICE_LINE),
          heads: size,
        });
      hiring.put({
        id: d.organizationId,
        carry: carry - count * size,
      } as unknown as ModuleRow);
    }
  }
}

/** The jobs a counted household record of a place stands for on average: its households' weights over their records (one with none). */
function countedWeightOf(c: CoreState, placeId: string): number {
  const store = residentsRuntime(c)?.store;
  if (!store) return 1;
  let records = 0,
    weight = 0;
  for (const h of store.liveHouseholds())
    if (h.placeId === placeId) {
      records += 1;
      weight += store.weightOf(h);
    }
  return records > 0 ? weight / records : 1;
}

/** A place's month row from its police today and the police lines in force. */
function rowOf(
  api: CoreAPI,
  placeId: string,
  month: string,
  tally: Tally,
): PatrolMonth {
  let lineWages: number | null = null;
  for (const gov of tally.govs.values()) {
    const wages = townLineWages(api, gov);
    if (wages !== null) lineWages = (lineWages ?? 0) + wages;
  }
  const paid =
    lineWages === null || tally.pay <= 0
      ? 1
      : Math.min(1, lineWages / tally.pay);
  return {
    id: `patrol:${placeId}:${month}`,
    placeId,
    month,
    date: api.state.date,
    governmentIds: [...tally.govs.keys()].sort(),
    staff: tally.staff,
    staffHours: tally.hours,
    staffPayMinor: Math.round(tally.pay),
    lineWagesMinor: lineWages === null ? null : Math.round(lineWages),
    hours: tally.hours * paid,
  };
}

/**
 * A place's police as a month row would hold them today, without writing
 * it: for a reader on a day no row stands yet, as when the world opens.
 */
export function patrolToday(
  api: CoreAPI,
  placeId: string,
): PatrolMonth | undefined {
  if (!core(api).modules.has(BUDGETS_MODULE_ID)) return undefined;
  const tally = tallies(api).get(placeId);
  return tally
    ? rowOf(api, placeId, api.state.date.slice(0, "YYYY-MM".length), tally)
    : undefined;
}

function run(api: CoreAPI): void {
  const c = core(api);
  if (!c.modules.has(BUDGETS_MODULE_ID)) return;
  const month = api.state.date.slice(0, "YYYY-MM".length);
  // stopgapId: SG-WORLD-patrol-all-police-hours
  api.stopgap("SG-WORLD-patrol-all-police-hours");
  const byPlace = tallies(api);
  for (const [placeId, tally] of [...byPlace].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    const id = `patrol:${placeId}:${month}`;
    if (table(api).get(id)) continue;
    const row = rowOf(api, placeId, month, tally);
    table(api).put(row as unknown as ModuleRow);
    hireToLines(api, placeId, tally);
    // The table keeps a year: the row a year back goes (no engine reads older).
    table(api).remove(`patrol:${placeId}:${monthsBefore(month, 12)}`);
  }
}

export const PATROL_MODULE: CoreModule = {
  id: PATROL_MODULE_ID,
  // The month's row is written on the 5th: this month's if it is still ahead.
  worldOpen: (state) => {
    const today = state.date;
    scheduleOn(
      state,
      today.slice(-2) <= SCHEDULE_DAY
        ? `${monthOf(today)}-${SCHEDULE_DAY}`
        : nextRunAfter(today),
    );
  },
  state: {
    schemaVersion: 1,
    tables: { months: {}, hiring: {} },
  },
  onCalendarWork(api, work) {
    if (work.kind !== RUN_KIND) return;
    run(api);
    schedule(api, nextRunAfter(api.state.date));
  },
};

/** A month (YYYY-MM) some months before another. */
function monthsBefore(month: string, back: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) - back;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The first 5th of a month after a date. */
function nextRunAfter(date: string): string {
  const next = monthOf(addDays(makeIsoDate(`${monthOf(date)}-01`), 32));
  return `${next}-${SCHEDULE_DAY}`;
}

function schedule(api: CoreAPI, date: string): void {
  scheduleOn(core(api), date);
}

function scheduleOn(state: CoreState, date: string): void {
  moduleCalendar(state, PATROL_MODULE_ID).schedule({
    key: `${RUN_KIND}:${date}`,
    date,
    kind: RUN_KIND,
    source: {
      tag: "ESTIMATED",
      estimatedFrom: "The budgets and crime engines' own month-close days.",
      asOf: state.date,
      citation:
        "The budgets' month closes on the 1st, the crime engine's on the 4th.",
    },
    sourceRecordIds: ["patrol:months"],
  });
}

/** A place's patrol-hours row for a month (YYYY-MM), by its id. */
export function patrolMonth(
  api: CoreAPI,
  placeId: string,
  month: string,
): PatrolMonth | undefined {
  if (!core(api).modules.has(PATROL_MODULE_ID)) return undefined;
  return table(api).get(`patrol:${placeId}:${month}`) as unknown as
    PatrolMonth | undefined;
}
