import { historyOf } from "../core2/past";
import {
  acceptedPartyCalendarItems,
  scheduledCommunityCalendarItems,
} from "./events-calendar-records";
import type { PersonId } from "../core2/types";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import { CLOSENESS, familyFactsOf } from "../core2/modules/people";
import { bodyOf, nextSittingOf } from "../core2/modules/legislature";
import {
  federalHolidayName,
  federalHolidays,
  meetingToAttend,
  OFFICE_DAY_MODULE_ID,
  nextMeetingDate,
  officeHost,
} from "../core2/modules/office-day";
import { officeById, townSeats } from "../core2/modules/offices";
import { executiveRow } from "../core2/offices-executives";
import { officeDutyItems } from "./office-duties";
import { outletOf } from "./outlets";
import { snapshotExplicitControlV1 } from "../core2/player-control-state-v1";
import { coreAPI } from "../core2/state";
import {
  allContests,
  checkEligibility,
  filingPartyFor,
  atLargeGroup,
  filingOf,
  filingOfficeFor,
  LOCAL_LEVELS,
  playerFilingBar,
  playerRaceReachable,
  standing,
  type ContestRow,
  type FilingRow,
} from "../core2/modules/elections";
import controls from "./data/controls.json" with { type: "json" };
import { resultOf } from "../core2/modules/voting";
import { VOTING_MODULE_ID } from "../core2/voting-module-id";
import type { CoreState, LogRecord } from "../core2/types";
import { freshSince, storiesHeard } from "../core2/modules/news";

const ELECTIONS = "core2-elections-v1";
// Engineering window for the calendar screen, not a model value.
export const CALENDAR_WINDOW_DAYS = 400;

export interface CalendarItem {
  date: string;
  /** What the day's icon draws: a birthday, a filing date or an election. */
  kind: string;
  /** What the day holds: a plain label and a name. */
  line: string;
  /** The same line in its two parts, for a screen that sets them apart. */
  label: string;
  name: string;
  /** A duty's people and where it is done, from the record the duty comes from. */
  with?: readonly string[];
  at?: "office" | "chamber";
  /** A date in a race the player has filed in: theirs, so it comes first. */
  own: boolean;
  recordIds: string[];
  /** A duty that comes round again: a list of what is next names each series once. */
  series?: string;
  /**
   * A posted meeting the person may come to as a resident (the office-day
   * engine's `meetingToAttend`), and whether they have marked it.
   */
  attend?: {
    officeId: string;
    date: string;
    marked: boolean;
    /** Once marked: the hour it starts. */
    starts: string | null;
  };
  /**
   * A race the player may file for today, on its filing deadline's line: the contest and the office
   * that takes the filing, from the elections engine's one bar (`playerFilingBar`). The screen's
   * File for it opens that counter.
   */
  file?: { contestId: string; filedWith: string };
  eventAttend?: { invitationId: string; marked: boolean; date: string };
}

/** A meeting's hour as people say it: "7 p.m.", "6:30 p.m.", from its record's start minute. */
const spokenHour = (minuteOfDay: number) => {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${hour < 12 ? "a.m." : "p.m."}`;
};

const ICON_KINDS = [
  "filing-opens",
  "filing-deadline",
  "primary",
  "election",
] as const;

/** One calendar line: the kind's label, the name it is about, and how many seats where more than one. */
function lineFor(kind: string, name: string, seats = 1): string {
  const parts = partsFor(kind, name, seats);
  return [parts.label, parts.name].filter(Boolean).join(" · ");
}

function partsFor(kind: string, name: string, seats = 1) {
  const words = controls.calendar.lines as Readonly<Record<string, string>>;
  const label = words[kind];
  if (!label) throw new Error(`No calendar label for ${kind}.`);
  return {
    label,
    name: [
      name,
      seats > 1 ? controls.calendar.seats.replace("{n}", String(seats)) : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

/** A race the player announced for whose filing window is open: a notice that stays until they file. */
export interface FilingNotice {
  contestId: string;
  /** The office that takes the filing (the counter File for it opens). */
  filedWith: string;
  /** Open since the window opened; closing in the window's last week; missed once it closed on a race announced and never filed for (until its election day). */
  stage: "open" | "closing" | "missed";
  /** The Calendar's own line for that filing date. */
  line: string;
}

/**
 * The notices the player must not miss, derived from the records each time they are asked for (so
 * a game loaded onto an open window shows one too): for each race the player announced for and has
 * not filed in, once its window is open, "you can start filing" (the Calendar's filing-opens
 * line); in the window's last week, "filing closes" (its filing-deadline line). A week is the
 * world's own `daysPerWeek`; the lead is a choice the CTO is asked about on the PR.
 */
export function filingNotices(
  core: CoreState,
  personId: string,
): FilingNotice[] {
  if (!core.modules.has(ELECTIONS)) return [];
  const api = coreAPI(core);
  const week = api.parameter("daysPerWeek");
  const out: FilingNotice[] = [];
  const seen = new Set<string>();
  for (const contest of allContests(api) as unknown as ContestRow[]) {
    if (
      filingOf(api, `filing:${contest.id}:${personId}`)?.status !== "announced"
    )
      continue;
    // The window closed on an announcement never filed (`raceAhead` drops it): the race goes by
    // without the player, until its election day (S44: "the sim passed Aug 6 without a word").
    const missed =
      contest.filingDeadline < core.date && contest.electionDate >= core.date;
    // The engine's one bar: open window, the player may file, nobody has filed for them yet.
    if (
      !missed &&
      (playerFilingBar(api, contest.id) !== null ||
        !checkEligibility(
          api,
          personId,
          contest.id,
          filingPartyFor(api, personId),
        ).every((check) => check.met))
    )
      continue;
    const filedWith = filingOfficeFor(api, contest.id)?.filedWith;
    if (!filedWith) continue;
    const group = atLargeGroup(api, contest);
    const first = group[0]!.id;
    if (seen.has(first)) continue;
    seen.add(first);
    const closing =
      contest.filingDeadline <= addDays(makeIsoDate(core.date), week);
    const line = lineFor(
      missed ? "filing-missed" : closing ? "filing-deadline" : "filing-opens",
      contest.title,
      group.length,
    );
    out.push({
      contestId: first,
      filedWith,
      stage: missed ? "missed" : closing ? "closing" : "open",
      line,
    });
  }
  return out;
}

/**
 * The dated things ahead of a person that they act on or feel: the filing dates and
 * elections of the races here, and their family's birthdays. Seats of one office that
 * share a date are one line; a race the person has filed in is theirs.
 */
export function calendarItems(
  core: CoreState,
  personId: string,
  /** The first day listed; the week's page starts on its Sunday. */
  since: string = core.date,
): CalendarItem[] {
  const api = coreAPI(core);
  const from = since,
    through = addDays(makeIsoDate(core.date), CALENDAR_WINDOW_DAYS);
  const inWindow = (date: string | null | undefined): date is string =>
    !!date && date >= from && date <= through;
  const items: CalendarItem[] = [];
  if (core.modules.has(ELECTIONS)) {
    const elections = api.moduleState(ELECTIONS);
    const filed = new Set(
      (elections.table("filings").rows() as unknown as FilingRow[])
        .filter((f) => f.personId === personId && standing(f))
        .map((f) => f.contestId),
    );
    const groups = new Map<
      string,
      {
        date: string;
        kind: string;
        office: string;
        ids: string[];
        own: boolean;
      }
    >();
    for (const contest of allContests(api) as unknown as ContestRow[])
      for (const kind of ICON_KINDS) {
        const date = {
          "filing-opens": contest.filingOpens,
          "filing-deadline": contest.filingDeadline,
          primary: contest.primaryDate,
          election: contest.electionDate,
        }[kind];
        if (!inWindow(date)) continue;
        // The player's own calendar tells them "you can start filing" only for a race the
        // elections engine says they could run in (one who-can-run rule); an election day is public.
        if (
          (kind === "filing-opens" || kind === "filing-deadline") &&
          personId === core.playerId &&
          !playerRaceReachable(api, contest.id)
        )
          continue;
        const own = filed.has(contest.id);
        // The player's own race stands alone; other seats of one office share a line.
        const key = own
          ? `${date}|${kind}|${contest.id}`
          : `${date}|${kind}|${contest.title}`;
        const group = groups.get(key) ?? {
          date,
          kind,
          office: contest.title,
          ids: [],
          own,
        };
        group.ids.push(contest.id);
        groups.set(key, group);
      }
    for (const group of groups.values()) {
      const kind = group.own ? `own-${group.kind}` : group.kind;
      const line = lineFor(kind, group.office, group.ids.length);
      const parts = partsFor(kind, group.office, group.ids.length);
      // The player's own calendar only: the engine answers the filing bar for the player alone.
      const fileable =
        group.kind === "filing-deadline" && personId === core.playerId
          ? group.ids.find(
              (id) =>
                playerFilingBar(api, id) === null &&
                checkEligibility(
                  api,
                  personId,
                  id,
                  filingPartyFor(api, personId),
                ).every((check) => check.met),
            )
          : undefined;
      const filedWith = fileable
        ? filingOfficeFor(api, fileable)?.filedWith
        : undefined;
      items.push({
        date: group.date,
        kind: group.kind,
        line,
        ...parts,
        own: group.own,
        recordIds: group.ids,
        ...(fileable && filedWith
          ? { file: { contestId: fileable, filedWith } }
          : {}),
      });
    }
  }
  // The day an office the person has won begins, from the count's own record:
  // the office's name on its date. A state's popular vote for President seats
  // nobody (the electoral college does), so it dates no term.
  if (core.modules.has(VOTING_MODULE_ID) && core.modules.has(ELECTIONS))
    for (const contest of allContests(api) as unknown as ContestRow[]) {
      if (contest.officeId === "office:US:president") continue;
      const result = resultOf(api, contest.id);
      if (result?.winnerId !== personId || !inWindow(result.takesOffice))
        continue;
      items.push({
        date: result.takesOffice,
        kind: "takes-office",
        line: contest.title,
        label: "",
        name: contest.title,
        own: true,
        recordIds: [result.id],
      });
    }
  const person = core.people.get(personId);
  // The person's own birthday, beside the family's, first among the day's lines.
  // Only the next one: two of your own birthdays would both sort first.
  const nextBirthday = person
    ? [Number(from.slice(0, 4)), Number(from.slice(0, 4)) + 1]
        .map((year) => `${year}${person.birthDate.slice(4)}`)
        .find(inWindow)
    : undefined;
  if (person && nextBirthday)
    items.push({
      date: nextBirthday,
      kind: "your-birthday",
      line: lineFor("your-birthday", ""),
      ...partsFor("your-birthday", ""),
      own: true,
      recordIds: [person.id],
    });
  // Birthdays only for the household and close kin (owner, Nov 1: "it's just
  // people's birthdays"): the people who live with the person, and parents,
  // children, siblings and a partner by the closeness table's own marking of
  // which relations are extended.
  const close = new Set<string>([
    ...(core.households.get(person?.householdId ?? "")?.memberIds ?? []),
    ...[...familyFactsOf(person)]
      .filter(
        ([, fact]) =>
          fact.relation === "partner" ||
          (CLOSENESS.tieRows as Record<string, { extended: boolean }>)[
            fact.relation
          ]?.extended === false,
      )
      .map(([id]) => id),
  ]);
  close.delete(personId);
  const seen = new Set<string>();
  for (const otherId of close) {
    const other = core.people.get(otherId);
    if (!other?.alive) continue;
    if (seen.has(other.id)) continue;
    seen.add(other.id);
    for (const year of [
      Number(from.slice(0, 4)),
      Number(from.slice(0, 4)) + 1,
    ]) {
      const date = `${year}${other.birthDate.slice(4)}`;
      const full = `${other.givenName} ${other.familyName}`;
      const line = lineFor("birthday", full);
      if (inWindow(date))
        items.push({
          date,
          kind: "birthday",
          line,
          ...partsFor("birthday", full),
          own: false,
          recordIds: [other.id],
        });
    }
  }
  // The town's public dates: each body's next meeting (the bodies' calendar
  // engine) and the federal holidays (5 U.S.C. 6103, the office-day calendar).
  const bodies = new Map<string, { title: string; date: string }>();
  for (const { office } of townSeats(api)) {
    // The town's and county's own councils and boards, not the state's offices
    // that happen to cover the town.
    if (bodies.has(office.id) || !LOCAL_LEVELS.has(office.level)) continue;
    // A seat belongs to a body that meets when the legislature's records name one
    // (a council, a township board, a county board: the kind names differ by place).
    const body = bodyOf(api, office.id);
    const sitting = body ? nextSittingOf(api, office.id) : null;
    // A meeting set sooner than the rule's next (the one that votes the
    // budget on the fiscal year's first day) is the body's next meeting.
    const sooner =
      body && core.modules.has(OFFICE_DAY_MODULE_ID)
        ? nextMeetingDate(api, office.id)
        : null;
    const date =
      sooner && (!sitting || sooner < sitting.date) ? sooner : sitting?.date;
    if (body && date && inWindow(date))
      bodies.set(office.id, {
        title: body.bodyName ?? body.kind,
        date,
      });
  }
  // The coming duties of the office the person holds, each before it happens.
  const duties = officeDutyItems(core, personId, through);
  for (const duty of duties)
    items.push({
      date: duty.date,
      kind: "duty",
      line: duty.line,
      label: "",
      name: duty.line,
      ...(duty.with?.length ? { with: duty.with } : {}),
      ...(duty.at ? { at: duty.at } : {}),
      own: true,
      recordIds: [duty.recordId],
      series: duty.series,
    });
  // The bodies the person sits on, at any level (a legislature, Congress): the next day each sits.
  // An executive's office is no body that meets.
  for (const officeId of officeHost.officesOf(api, personId)) {
    const kind = officeById(api, officeId)?.kind ?? "";
    if (bodies.has(officeId) || executiveRow(kind)) continue;
    const body = bodyOf(api, officeId);
    const sitting = nextSittingOf(api, officeId);
    // The body the person sits on is shown whenever it next sits: a legislature that meets every other year is a date more than a year off.
    if (body && sitting && sitting.date >= from)
      bodies.set(officeId, {
        title: body.bodyName ?? body.kind,
        date: sitting.date,
      });
  }
  for (const [officeId, body] of bodies) {
    const line = lineFor("meeting", body.title);
    // Only the person the clock is held for can mark a meeting (the engine
    // answers for the player alone).
    const open =
      core.modules.has(OFFICE_DAY_MODULE_ID) &&
      snapshotExplicitControlV1(core).personId === personId
        ? meetingToAttend(api, officeId, body.date)
        : null;
    items.push({
      date: body.date,
      kind: "meeting",
      line,
      ...partsFor("meeting", body.title),
      own: false,
      recordIds: [officeId],
      ...(open
        ? {
            attend: {
              officeId,
              date: body.date,
              marked: open.marked,
              starts: open.marked ? spokenHour(open.startMinute) : null,
            },
          }
        : {}),
    });
  }
  for (const year of [Number(from.slice(0, 4)), Number(from.slice(0, 4)) + 1])
    for (const [date, id] of federalHolidays(year)) {
      // The holiday's name is the federal calendar's record.
      const line = federalHolidayName(id);
      if (inWindow(date) && line)
        items.push({
          date,
          kind: "holiday",
          line,
          label: controls.calendar.lines.holiday,
          name: line,
          own: false,
          recordIds: [`federal-holiday:${id}:${date}`],
        });
    }
  items.push(...scheduledCommunityCalendarItems(core, from, through));
  items.push(
    ...acceptedPartyCalendarItems(core, personId as PersonId).filter((item) =>
      inWindow(item.date),
    ),
  );
  return items.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      Number(b.own) - Number(a.own) ||
      a.line.localeCompare(b.line),
  );
}

/** Public employer data for the news surface, never a private benefit claim. */
function staffingNews(
  core: CoreState,
  facts: Readonly<Record<string, unknown>>,
) {
  const organization = core.organizations.get(
    String(facts.organizationId ?? ""),
  );
  if (!organization || facts.jobsLost === undefined) return undefined;
  const number = (key: string) =>
    facts[key] === undefined ? undefined : Number(facts[key]);
  const jobsLost = number("jobsLost");
  const salesMinor = number("salesMinor");
  const costsMinor = number("costsMinor");
  if (
    !Number.isFinite(jobsLost) ||
    (salesMinor !== undefined && !Number.isFinite(salesMinor)) ||
    (costsMinor !== undefined && !Number.isFinite(costsMinor))
  )
    return undefined;
  return { employer: organization.name, jobsLost, salesMinor, costsMinor };
}

/**
 * The visibility a kept record has as news. A record that names the player or
 * their circle is kept as "circle"; when it is a public record or a news
 * event (their own race's result, in town or for a statewide seat), it is
 * news to them and shows with the town's public record.
 */
function newsVisibility(core: CoreState, row: LogRecord) {
  if (row.visibility !== "circle") return row.visibility;
  return row.publicRecord || row.news ? "public" : undefined;
}

/** Public records and news the player can know, newest first. */
export function newsItems(core: CoreState) {
  // The nation's history of play (everything public), as recorded.
  return historyOf(core, { nation: true }, { from: "played" })
    .map((event) => core.durableLog.get(event.id as never)!)
    .filter(Boolean)
    .map((row) => ({ row, visibility: newsVisibility(core, row) }))
    .filter(
      ({ visibility }) => visibility === "public" || visibility === "news",
    )
    .reverse()
    .map(({ row, visibility }) => ({
      id: row.id,
      date: row.date,
      kind: row.kind,
      visibility,
      facts: (row as { facts?: Record<string, unknown> }).facts ?? {},
      staffing: staffingNews(
        core,
        (row as { facts?: Record<string, unknown> }).facts ?? {},
      ),
    }));
}

/** The stories the person has heard (OPUS-PEOPLE's news), newest first. */
export function heardItems(core: CoreState, personId: string) {
  if (!core.modules.has("news")) return [];
  // Still news on today's date, by the news engine's own window: the paper
  // prints only these; older ones stay in the archive (agreements/3-4.md).
  const since = freshSince(coreAPI(core));
  return storiesHeard(coreAPI(core), personId)
    .slice(0, 30)
    .map((story) => {
      const outlet = story.outletId && outletOf(core, story.outletId);
      return {
        id: story.id,
        date: story.date,
        kind: story.kind,
        fresh: story.date >= since,
        facts: story.facts,
        staffing: staffingNews(core, story.facts),
        ...(outlet ? { outlet } : {}),
      };
    });
}
