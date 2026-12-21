/**
 * The coming duties of the office the player holds, each on its day before it
 * happens. A duty's day is worked out from the records it comes from (the last
 * time it was done and its interval, the season of the yearly address, the
 * budget's lead time, the bill or post that is waiting), one local duty a
 * working day, so the calendar, the stop that offers it and the character's
 * own day all read the one plan and nothing is stored twice. A duty the
 * character lets go by on its day is put off a week (`putOffToday`); one with
 * a last day, or a post that stands open, is taken up again the next working day.
 */
import type { CoreAPI, CoreState } from "./types";
import type { ModuleRow } from "./module-data";
import { OFFICE_DAY_MODULE_ID } from "./modules/office-day";
import { addDays, makeIsoDate, weekdayOf } from "./kernel/dates";
import { allBills } from "./modules/bodies-reads";
import type { BillRow } from "./modules/legislature";
import { memberKey, members } from "./modules/legislature";
import { appointmentsIn, postsToFill } from "./modules/executive";
import { servingTermsOf } from "./modules/offices";
import { lawChain } from "./modules/laws";
import { ribbonsToCut } from "./budgets-treasury";
import { federalHoliday } from "./office-day-federal-calendar";
import { officeDayParameter } from "./office-day-calendar";
import { playerClockFrontierV1 } from "./player-stops-v1";
import {
  addressSeason,
  budgetSeason,
  dutyInterval,
  interviewOutlet,
  type OfficeActHost,
} from "./office-day-acts";

/** The acts of a local office, in the order two due the same day are put on the calendar. */
export const DUTY_ORDER = [
  "propose-budget",
  "name-department-head",
  "state-of-the-city",
  "town-hall",
  "office-hours",
  "cut-ribbon",
  "interview",
  "meet-department-head",
  "talk-to-colleague",
] as const;
export type DutyKind = (typeof DUTY_ORDER)[number];

/** One duty of the player's office on its day. */
export interface Duty {
  /** The same duty keeps its id when its day moves. */
  readonly id: string;
  readonly personId: string;
  readonly kind: DutyKind;
  /** Who or what it is with: a department head, a post, a finished project, a colleague; the office itself otherwise. */
  readonly targetId: string;
  readonly date: string;
}

interface Due {
  readonly kind: DutyKind;
  readonly targetId: string;
  /** The day it comes due. */
  readonly due: string;
  /** The last day it can be done, where it has one. */
  readonly by?: string;
}

const day = (date: string, days: number): string =>
  addDays(makeIsoDate(date), days);

const workingDay = (date: string): boolean => {
  const weekday = weekdayOf(date);
  return weekday >= 1 && weekday <= 5 && !federalHoliday(date);
};

/** The actor's own bills drafted and waiting for a vote. */
export function pendingBillsOf(api: CoreAPI, personId: string): BillRow[] {
  return (allBills(api) as unknown as BillRow[])
    .filter((b) => b.sponsorId === personId && b.status === "drafted")
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The first day the player's clock has not closed yet: today while they are living it, else tomorrow. */
export function firstOpenDay(api: CoreAPI, personId: string): string {
  const frontier = playerClockFrontierV1(api.state as CoreState, personId);
  return frontier?.date === api.state.date
    ? api.state.date
    : day(api.state.date, 1);
}

/** A duty its holder let go by on its day. */
export interface PutOffRow {
  readonly id: string;
  readonly personId: string;
  readonly kind: DutyKind;
  readonly targetId: string;
  readonly date: string;
}

const putOffs = (api: CoreAPI, personId: string): readonly PutOffRow[] =>
  api
    .moduleState(OFFICE_DAY_MODULE_ID)
    .table("putOff")
    .query("byPerson", [personId]) as unknown as PutOffRow[];

/** The duties that wait for no one: a day let go by brings them back the next working day. */
const PRESSING: ReadonlySet<DutyKind> = new Set([
  "propose-budget",
  "state-of-the-city",
  "name-department-head",
  "cut-ribbon",
]);

/** At the day's close, whatever was on the day's plan and was not done is put off, on the record. */
export function putOffToday(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): void {
  for (const { kind, targetId, date } of dutiesToday(api, host, personId))
    api
      .moduleState(OFFICE_DAY_MODULE_ID)
      .table("putOff")
      .put({
        id: `put-off:${personId}:${kind}:${targetId}`,
        personId,
        kind,
        targetId,
        date,
      } satisfies PutOffRow as unknown as ModuleRow);
}

/** What comes due for the holder, each with the day it comes due, from the records. */
function comingDue(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string,
): Due[] {
  const offices = host.officesOf(api, personId);
  const office = offices[0];
  if (!office) return [];
  const notice = officeDayParameter("agendaNoticeDays");
  const served = servingTermsOf(api, personId)
    .map((term) => term.serviceStart ?? term.startDate)
    .sort()[0]!;
  const out: Due[] = [];
  // Round again an interval after the last time; the first time, once they have settled in.
  const every = (kind: DutyKind, targetId: string, recordId?: string) => {
    const last = host.lastGiven(api, personId, kind, recordId);
    return last ? day(last, dutyInterval(api, kind)) : day(served, notice);
  };
  for (const kind of ["office-hours", "town-hall"] as const)
    out.push({ kind, targetId: office, due: every(kind, office) });
  // An interview waits on an outlet that has not had them on.
  if (interviewOutlet(api, personId))
    out.push({
      kind: "interview",
      targetId: office,
      due: every("interview", office),
    });
  const address = addressSeason(api, host, personId, from);
  if (address)
    out.push({ kind: "state-of-the-city", targetId: office, ...address });
  const budget = budgetSeason(api, host, personId, from);
  if (budget)
    out.push({
      kind: "propose-budget",
      targetId: office,
      due: budget.opens,
      by: budget.closes,
    });
  // Each department head in turn: the first round is spread over the interval, one after another.
  const heads = appointmentsIn(api, lawChain(api).townPlaceId).filter(
    (row) =>
      row.holderId !== personId && api.state.people.get(row.holderId)?.alive,
  );
  heads.forEach((row, at) => {
    const kind = "meet-department-head";
    const interval = dutyInterval(api, kind);
    const last = host.lastGiven(api, personId, kind, row.holderId);
    const since = row.since > served ? row.since : served;
    out.push({
      kind,
      targetId: row.holderId,
      due: last
        ? day(last, interval)
        : day(since, notice + Math.floor((at * interval) / heads.length)),
    });
  });
  // What is waiting now: an open post, a finished project's ribbon.
  for (const post of postsToFill(api, personId))
    out.push({ kind: "name-department-head", targetId: post.key, due: from });
  for (const project of ribbonsToCut(api))
    out.push({
      kind: "cut-ribbon",
      targetId: project.id,
      due: day(project.finishedOn, notice),
    });
  return out;
}

/** The colleagues the holder has yet to talk to about a bill of theirs that waits for a vote. */
function colleaguesToSee(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): string[] {
  const out = new Set<string>();
  // Someone they set a deal for is seen again, even after a first talk.
  const deals = host.prepared(api, personId, "talk-to-colleague")?.deals ?? {};
  for (const bill of pendingBillsOf(api, personId))
    for (const term of members(api, bill.bodyOfficeId)) {
      const key = memberKey(term);
      if (
        key !== personId &&
        (deals[key] ||
          !host.lastGiven(
            api,
            personId,
            "talk-to-colleague",
            `${bill.id}|${key}`,
          ))
      )
        out.add(key);
    }
  return [...out].sort();
}

/**
 * The holder's coming local duties in date order, from the first day their
 * clock has open (`from`): each the next of its kind, on its day or the next
 * free working day, one a day. Talks with colleagues about a bill take the
 * days of the coming week the rest leave free.
 */
export function dutiesAhead(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string = firstOpenDay(api, personId),
): readonly Duty[] {
  if (host.officesOf(api, personId).length === 0) return [];
  // A day that already held one of them holds no second.
  const start = DUTY_ORDER.some(
    (kind) => host.lastGiven(api, personId, kind) === from,
  )
    ? day(from, 1)
    : from;
  const out: Duty[] = [];
  const taken = new Set<string>();
  const book = (row: Due, first: string, last?: string): void => {
    let date = first;
    while (!workingDay(date) || taken.has(date)) date = day(date, 1);
    if (last !== undefined && date > last) return;
    taken.add(date);
    out.push({
      id: `duty:${personId}:${row.kind}:${row.targetId}`,
      personId,
      kind: row.kind,
      targetId: row.targetId,
      date,
    });
  };
  const daysPerWeek = api.parameter("daysPerWeek");
  const passed = new Map(
    putOffs(api, personId).map((row) => [
      `${row.kind}|${row.targetId}`,
      row.date,
    ]),
  );
  /** The day a duty comes due, a week on from the day it was let go by. */
  const dueOn = (row: Due): string => {
    const last = passed.get(`${row.kind}|${row.targetId}`);
    const again = last && day(last, PRESSING.has(row.kind) ? 1 : daysPerWeek);
    return again && again > row.due ? again : row.due;
  };
  // In the order they come due, so a day gone by never reorders the days ahead.
  const rows = comingDue(api, host, personId, start)
    .map((row) => ({ ...row, due: dueOn(row) }))
    .sort(
      (a, b) =>
        a.due.localeCompare(b.due) ||
        DUTY_ORDER.indexOf(a.kind) - DUTY_ORDER.indexOf(b.kind) ||
        a.targetId.localeCompare(b.targetId),
    );
  for (const row of rows) book(row, row.due > start ? row.due : start, row.by);
  const week = day(start, daysPerWeek - 1);
  for (const targetId of colleaguesToSee(api, host, personId)) {
    const row: Due = { kind: "talk-to-colleague", targetId, due: start };
    book(row, dueOn(row), week);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The holder's local duties on the day they are living. */
export function dutiesToday(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): readonly Duty[] {
  return dutiesAhead(api, host, personId, api.state.date).filter(
    (duty) => duty.date === api.state.date,
  );
}
