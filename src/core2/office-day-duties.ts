/**
 * The coming duties of the office the player holds, each on its day before it
 * happens. A duty's day is worked out from the records it comes from (the last
 * time it was done and its interval, the season of the yearly address, the
 * budget's lead time, the bill or post that is waiting), one local duty a
 * working day, so the calendar, the stop that offers it and the character's
 * own day all read the one plan and nothing is stored twice. Each evening
 * settles the next two days (`settleDays`), so a duty that comes up since, or
 * moves up because another fell through, never lands on a day the calendar
 * had not shown it on. A duty the
 * character lets go by on its day is put off a week (`putOffToday`); one with
 * a last day, or a post that stands open, is taken up again the next working day.
 */
import type { CoreAPI, CoreState } from "./types";
import { addDays, addMonths, makeIsoDate, weekdayOf } from "./kernel/dates";
import { allBills } from "./modules/bodies-reads";
import type { BillRow } from "./modules/legislature";
import { memberKey, members } from "./modules/legislature";
import { postsToFill } from "./modules/executive";
import { officeById, servingTermsOf } from "./modules/offices";
import {
  BUDGETS_MODULE_ID,
  budgetPriorities,
  governments,
} from "./modules/budgets";
import { followersOf, interviewsFor, outletsHere } from "./modules/press";
import { executiveRow, headsLocalExecutive } from "./offices-executives";
import { lawChain } from "./modules/laws";
import { ribbonsToCut } from "./budgets-treasury";
import { federalHoliday } from "./office-day-federal-calendar";
import { officeDayParameter } from "./office-day-calendar";
import { workSpansOnDateV1 } from "./work-spans-v1";
import { playerClockFrontierV1 } from "./player-stops-v1";
import type { OfficeActHost } from "./office-day-acts";

/** The acts of a local office, in the order two due the same day are put on the calendar. */
export const DUTY_ORDER = [
  "propose-budget",
  "name-department-head",
  "state-of-the-city",
  "town-hall",
  "office-hours",
  "cut-ribbon",
  "interview",
  "talk-to-colleague",
] as const;
export type DutyKind = (typeof DUTY_ORDER)[number];

/** One duty of the player's office on its day. */
export interface Duty {
  /** The same duty keeps its id when its day moves. */
  readonly id: string;
  readonly personId: string;
  readonly kind: DutyKind;
  /** Who or what it is with: a post, a finished project, a colleague; the office itself otherwise. */
  readonly targetId: string;
  readonly date: string;
}

/** Why a duty that has come due has no day: the holder's own job leaves none, its last day comes first, or the other duties take the week. */
export type NoDayReason = "work" | "late" | "full";

/** A duty that has come due and finds no day, with the day it had to be on. */
export interface NoDay extends Duty {
  readonly why: NoDayReason;
}

/** The coming duties: those with a day, and those that find none. */
export interface DutyPlan {
  readonly booked: readonly Duty[];
  readonly noDay: readonly NoDay[];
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

/** A duty its holder let go by on its day; one that came back and went by again has a row for each day. */
export interface PutOffRow {
  readonly id: string;
  readonly personId: string;
  readonly kind: DutyKind;
  readonly targetId: string;
  readonly date: string;
  /** The player was stopped for it and let it pass, which settles it until its next round; otherwise the day only ran out on it. */
  readonly asked: boolean;
}

/** The duties that wait for no one: a day let go by brings them back the next working day. */
const PRESSING: ReadonlySet<DutyKind> = new Set([
  "propose-budget",
  "state-of-the-city",
  "name-department-head",
  "cut-ribbon",
]);

/** What each of the holder's settled days holds, by date: the ids of its duties. */
export interface SettledRow {
  readonly id: string;
  readonly days: Readonly<Record<string, readonly string[]>>;
}

/**
 * As a day closes, and as the player takes up their character, settle the next
 * two as the plan has them: the morning's calendar then shows a tomorrow that
 * holds what it says.
 */
export function settleDays(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  next: string,
): void {
  const plan = dutiesAhead(api, host, personId, next);
  const days = host.settled(api, personId)?.days ?? {};
  host.keepSettled(api, {
    id: personId,
    days: Object.fromEntries(
      [next, day(next, 1)].map((date) => [
        date,
        days[date] ??
          plan.filter((duty) => duty.date === date).map((duty) => duty.id),
      ]),
    ),
  });
}

/** At the day's close, whatever was on the day's plan and was not done is put off, on the record. */
export function putOffToday(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): void {
  for (const duty of dutiesToday(api, host, personId))
    putOff(api, host, duty, host.held(api, duty));
}

/** One duty is let go by on its day, on the record. */
export function putOff(
  api: CoreAPI,
  host: OfficeActHost,
  { kind, targetId, date, personId }: Duty,
  asked: boolean,
): void {
  host.keepPutOff(api, {
    id: `put-off:${personId}:${kind}:${targetId}:${date}`,
    personId,
    kind,
    targetId,
    date,
    asked,
  });
  // The deal set for a talk goes with it: one set after this day asks for a new talk.
  const deals = host.prepared(api, personId, kind)?.deals;
  if (asked && deals?.[targetId])
    host.prepare(api, personId, kind, {
      deals: Object.fromEntries(
        Object.entries(deals).filter(([id]) => id !== targetId),
      ),
    });
}

// ---- When each comes due -------------------------------------------------

/** The days between acts of each kind that come round on a schedule. */
const DUE_INTERVALS: Readonly<Record<string, string>> = {
  "office-hours": "officeHoursIntervalDays",
  "town-hall": "townHallIntervalDays",
  interview: "interviewIntervalDays",
};

/** The days between two acts of a kind that comes round on a schedule; undefined for one that waits on a record. */
export function dutyInterval(api: CoreAPI, kind: string): number | undefined {
  const interval = DUE_INTERVALS[kind];
  return interval === undefined ? undefined : api.parameter(interval);
}

/** Whether the person holds an office that heads a local government. */
const localExecutiveKind = (
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): string | undefined =>
  host
    .officesOf(api, personId)
    .map((id) => officeById(api, id)?.kind ?? "")
    .find((kind) => headsLocalExecutive(kind));

/**
 * When a mayor or county executive next gives the yearly address: the day of
 * the year they last gave it, inside its season, or the day in the season's
 * middle month (`stateOfCityFirstDay`) for one who has not given one. Null for any other office.
 */
export function addressSeason(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string,
): { due: string; by: string } | null {
  if (!localExecutiveKind(api, host, personId)) return null;
  const season = api.parameter("stateOfCityLastMonth");
  const two = (n: number) => String(n).padStart(2, "0");
  const last = host.lastGiven(api, personId, "state-of-the-city");
  const custom = last
    ? last.slice(5).replace("02-29", "02-28")
    : `${two(Math.ceil(season / 2))}-${two(api.parameter("stateOfCityFirstDay"))}`;
  const firstYear = Number(from.slice(0, 4));
  for (const year of [firstYear, firstYear + 1]) {
    const by = addDays(makeIsoDate(`${year}-${two(season + 1)}-01`), -1);
    if (from > by || host.given(api, personId, "state-of-the-city", `${year}`))
      continue;
    return { due: `${year}-${custom}`, by };
  }
  return null;
}

/**
 * The next season in which a mayor or county executive sends the budget: from
 * the proposal's lead time before the fiscal year starts to the last day the
 * body's hearing can still hear it. A season whose budget they already sent is
 * passed over; lines they set and have not sent leave it open. Null for any other office.
 */
export function budgetSeason(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string,
): {
  governmentId: string;
  fiscalYearStarts: string;
  opens: string;
  closes: string;
} | null {
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return null;
  const kind = localExecutiveKind(api, host, personId);
  if (!kind) return null;
  const level = executiveRow(kind)!.level;
  const gov = governments(api).find((g) => g.level === level);
  if (!gov) return null;
  const last = host.lastGiven(api, personId, "propose-budget");
  const year = Number(from.slice(0, 4));
  for (const y of [year, year + 1, year + 2]) {
    const starts = `${y}-${gov.fiscalYearStart}`;
    if (starts <= from) continue;
    const before = (days: number) => addDays(makeIsoDate(starts), -days);
    const opens = before(api.parameter("budgetProposalLeadDays"));
    const closes = before(api.parameter("budgetHearingLeadDays") + 1);
    if (from > closes || (last && last >= opens)) continue;
    return { governmentId: gov.id, fiscalYearStarts: starts, opens, closes };
  }
  return null;
}

/** The changes by line the person set for a government's next budget, where the ones standing are theirs. */
export function prioritiesSetBy(
  api: CoreAPI,
  governmentId: string,
  personId: string,
): Readonly<Record<string, number>> | undefined {
  const standing = budgetPriorities(api, governmentId);
  return standing?.setBy === personId ? standing.changes : undefined;
}

/** The outlet the holder's next interview is with: the player's pick among those that have not had them on yet, else the one with the widest reach. */
export function interviewOutlet(
  api: CoreAPI,
  personId: string,
  picked?: string,
): ReturnType<typeof outletsHere>[number] | undefined {
  const had = new Set(interviewsFor(api, personId).map((row) => row.outletId));
  const open = outletsHere(api).filter((o) => !had.has(o.id));
  return (
    open.find((o) => o.id === picked) ??
    open
      .map((o) => ({ o, reach: followersOf(api, o.id).length }))
      .sort((a, b) => b.reach - a.reach || a.o.id.localeCompare(b.o.id))[0]?.o
  );
}

/**
 * The last day the player let a duty pass, while that still settles it: none
 * once the duty has been done since (`recordId` names the act's own record,
 * where a kind has one for each of several).
 */
function lastPassed(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  duty: Pick<Duty, "kind" | "targetId"> & { readonly recordId?: string },
): string | undefined {
  const on = host
    .putOffs(api, personId)
    .filter(
      (row) =>
        row.asked && row.kind === duty.kind && row.targetId === duty.targetId,
    )
    .map((row) => row.date)
    .sort()
    .at(-1);
  if (!on) return undefined;
  const done = host.lastGiven(api, personId, duty.kind, duty.recordId);
  return done && done >= on ? undefined : on;
}

/** What comes due for the holder, each with the day it comes due, from the records. */
function comingDue(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string,
): Due[] {
  const offices = host.localOfficesOf(api, personId);
  const office = offices[0];
  if (!office) return [];
  const notice = officeDayParameter("agendaNoticeDays");
  const served = servingTermsOf(api, personId)
    .filter((term) => offices.includes(term.officeId))
    .map((term) => term.serviceStart ?? term.startDate)
    .sort()[0]!;
  const out: Due[] = [];
  const passedOn = (kind: DutyKind, targetId: string, recordId?: string) =>
    lastPassed(api, host, personId, { kind, targetId, recordId });
  // Round again an interval after the last time, held or let pass; the first time, once they have settled in.
  const every = (kind: DutyKind) => {
    const last = passedOn(kind, office) ?? host.lastGiven(api, personId, kind);
    return last ? day(last, dutyInterval(api, kind)!) : day(served, notice);
  };
  for (const kind of ["office-hours", "town-hall"] as const)
    out.push({ kind, targetId: office, due: every(kind) });
  // An interview waits on an outlet that has not had them on.
  if (interviewOutlet(api, personId))
    out.push({
      kind: "interview",
      targetId: office,
      due: every("interview"),
    });
  // A yearly duty let pass in its season is over until the next one.
  let address = addressSeason(api, host, personId, from);
  const noAddress = passedOn("state-of-the-city", office);
  if (address && noAddress?.slice(0, 4) === address.by.slice(0, 4))
    address = addressSeason(api, host, personId, day(address.by, 1));
  if (address)
    out.push({ kind: "state-of-the-city", targetId: office, ...address });
  let budget = budgetSeason(api, host, personId, from);
  const noBudget = passedOn("propose-budget", office);
  if (budget && noBudget && noBudget >= budget.opens)
    budget = budgetSeason(api, host, personId, day(budget.closes, 1));
  if (budget)
    out.push({
      kind: "propose-budget",
      targetId: office,
      due: budget.opens,
      by: budget.closes,
    });
  // What is waiting now: an open post, a finished project's ribbon.
  // A job left open stays on Your office to fill, and is brought up again in a year; a ribbon let pass is not cut.
  const yearAgo = addMonths(makeIsoDate(from), -12);
  for (const post of postsToFill(api, personId))
    if (
      !(
        (passedOn(
          "name-department-head",
          post.key,
          `appointment:${lawChain(api).townPlaceId}:${post.key}`,
        ) ?? "") > yearAgo
      )
    )
      out.push({ kind: "name-department-head", targetId: post.key, due: from });
  for (const project of ribbonsToCut(api))
    if (!passedOn("cut-ribbon", project.id, project.id))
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
): { readonly targetId: string; readonly dealt: boolean }[] {
  const out = new Set<string>();
  // Someone they set a deal for is seen again, even after a first talk.
  const deals = host.prepared(api, personId, "talk-to-colleague")?.deals ?? {};
  for (const bill of pendingBillsOf(api, personId))
    for (const term of members(api, bill.bodyOfficeId)) {
      const key = memberKey(term);
      if (key === personId) continue;
      const talk = `${bill.id}|${key}`;
      const passed = lastPassed(api, host, personId, {
        kind: "talk-to-colleague",
        targetId: key,
        recordId: talk,
      });
      // A talk let pass is over for the bills that were waiting then; a later bill brings it up again.
      if (
        deals[key] ||
        (!host.lastGiven(api, personId, "talk-to-colleague", talk) &&
          !(passed && passed >= bill.introduced))
      )
        out.add(key);
    }
  // Someone a deal is set for comes first: the week may not hold them all.
  return [...out]
    .sort(
      (a, b) =>
        Number(!!deals[b]) - Number(!!deals[a]) || (a < b ? -1 : a > b ? 1 : 0),
    )
    .map((targetId) => ({ targetId, dealt: !!deals[targetId] }));
}

/**
 * Whether a date leaves the holder time for an act of the office: the hours
 * between the end of their own job's last shift that day and midnight, since
 * the clock gives them their own time once the day's work is done.
 */
function roomAfterWork(
  api: CoreAPI,
  personId: string,
): (date: string, kind: DutyKind) => boolean {
  const left = new Map<string, number>();
  const minutesLeft = (date: string): number => {
    let minutes = left.get(date);
    if (minutes === undefined) {
      minutes =
        api.parameter("hoursPerDay") * api.parameter("minutesPerHour") -
        workEndsOn(api, personId, date);
      left.set(date, minutes);
    }
    return minutes;
  };
  return (date, kind) => {
    const act = api.state.data.actions.find((row) => row.id === kind);
    if (!act) throw new Error(`No act of office for the duty ${kind}`);
    return (
      minutesLeft(date) >=
      api.parameter(act.effortParameter) * api.parameter("minutesPerHour")
    );
  };
}

/**
 * The holder's coming local duties in date order, from the first day their
 * clock has open (`from`): each the next of its kind, on its day or the next
 * free working day, one a day. Talks with colleagues about a bill take the
 * days of the coming week the rest leave free. One that finds no day is kept
 * with the reason, for the calendar to tell the player; a colleague they set
 * no deal for was never promised a talk, and is seen in a later week.
 */
export function dutyPlan(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string = firstOpenDay(api, personId),
): DutyPlan {
  if (host.officesOf(api, personId).length === 0)
    return { booked: [], noDay: [] };
  // A day that already held one of them holds no second.
  const start = DUTY_ORDER.some(
    (kind) => host.lastGiven(api, personId, kind) === from,
  )
    ? day(from, 1)
    : from;
  const out: Duty[] = [];
  const noDay: NoDay[] = [];
  const taken = new Set<string>();
  const daysPerWeek = api.parameter("daysPerWeek");
  const roomOn = roomAfterWork(api, personId);
  const settled = host.settled(api, personId)?.days ?? {};
  const book = (
    row: Due,
    first: string,
    last: string | undefined,
    past: NoDayReason,
    promised = true,
  ): void => {
    const duty = (date: string): Duty => ({
      id: `duty:${personId}:${row.kind}:${row.targetId}`,
      personId,
      kind: row.kind,
      targetId: row.targetId,
      date,
    });
    // A day already settled holds what it was settled with, and takes nothing new.
    const { id } = duty(first);
    const free = (on: string): boolean =>
      !taken.has(on) && (!settled[on] || settled[on].includes(id));
    // A weekday their own job leaves time on; in a week whose weekdays it
    // fills to the end, a day off. A week with no time at all has no day.
    let date: string | undefined;
    for (let week = first; date === undefined; week = day(week, daysPerWeek)) {
      const open = Array.from({ length: daysPerWeek }, (_, at) =>
        day(week, at),
      ).filter((on) => roomOn(on, row.kind));
      if (!open.length) {
        if (promised) noDay.push({ ...duty(first), why: "work" });
        return;
      }
      const weekdays = open.filter(workingDay);
      date = (weekdays.length ? weekdays : open).find(free);
    }
    if (last !== undefined && date > last) {
      if (promised) noDay.push({ ...duty(last), why: past });
      return;
    }
    taken.add(date);
    out.push(duty(date));
  };
  const passed = new Map(
    host
      .putOffs(api, personId)
      .filter((row) => !row.asked)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((row) => [`${row.kind}|${row.targetId}`, row.date]),
  );
  /** The day a duty comes due; one its day only ran out on, a week from the day it was let go by. */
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
  for (const row of rows)
    book(row, row.due > start ? row.due : start, row.by, "late");
  const week = day(start, daysPerWeek - 1);
  for (const { targetId, dealt } of colleaguesToSee(api, host, personId)) {
    const row: Due = { kind: "talk-to-colleague", targetId, due: start };
    // One let go by this week is due next week, and has no day to miss before.
    if (dueOn(row) <= week) book(row, dueOn(row), week, "full", dealt);
  }
  return { booked: out.sort((a, b) => a.date.localeCompare(b.date)), noDay };
}

/** The minute the holder's own job lets them go on a date: the end of its last shift, midnight on a day without one. */
export function workEndsOn(
  api: CoreAPI,
  personId: string,
  date: string,
): number {
  const { owners } = workSpansOnDateV1(api, {
    controlledPersonId: personId,
    date,
  });
  return Math.max(0, ...owners.flatMap((o) => o.spans.map((s) => s.endMinute)));
}

/** The coming duties that have a day (`dutyPlan`). */
export const dutiesAhead = (
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from?: string,
): readonly Duty[] => dutyPlan(api, host, personId, from).booked;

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
