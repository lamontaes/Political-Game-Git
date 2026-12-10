/**
 * When a local body meets (office play, OFFICE-LOCAL): a town council, a
 * township board or a county board sits on its own regular rule. How often it
 * meets rises with the people it serves, on one sliding curve for every body
 * (meetingsPerYearAtTenThousand, meetingsPopulationElasticity): the more
 * people, the more business reaches the body and the more often it sits, up
 * to once a week. The people are this world's own. Nothing is drawn: the same
 * body meets on the same days in every world with the same people.
 *
 * A body whose meetings fall a week or less apart meets every week; one
 * meeting two weeks or less apart meets on the first and third such weekday;
 * every other body on the first.
 *
 * The world-legislating engine schedules the meetings where members file
 * their own ordinances from this same rule, so a body has one set of meeting
 * dates.
 */
import bases from "../../data/research/money/public-budget-bases.json" with { type: "json" };
import rows from "./data/office-day/parameters.json" with { type: "json" };
import { addDays, makeIsoDate, weekdayOf } from "./kernel/dates";
import type { CoreAPI, Source } from "./types";

const PARAMETERS = (
  rows as unknown as { parameters: Record<string, { value: number }> }
).parameters;
export function officeDayParameter(key: string): number {
  const row = PARAMETERS[key];
  if (!row) throw new Error(`Unknown office-day parameter: ${key}`);
  return row.value;
}

const COUNTY_PEOPLE = (
  bases as unknown as { countyPopulation2024: Record<string, number> }
).countyPopulation2024;

/** The local office kinds that meet as a body. */
const BODY_KINDS: ReadonlySet<string> = new Set([
  "council",
  "township-board",
  "county-board",
]);

/**
 * Days between a body's regular meetings for the people it serves: meetings
 * a year rise with population to the elasticity's power from the count at
 * ten thousand people, at least one a month and at most one a week.
 */
export function meetingIntervalDays(people: number): number {
  const perYear = Math.min(
    52,
    Math.max(
      12,
      officeDayParameter("meetingsPerYearAtTenThousand") *
        (Math.max(1, people) / 10_000) **
          officeDayParameter("meetingsPopulationElasticity"),
    ),
  );
  return Math.round(365 / perYear);
}

export interface MeetingRule {
  readonly officeId: string;
  readonly intervalDays: number;
  /** 0 Sunday to 6 Saturday. */
  readonly weekday: number;
  /** Which of the month's such weekdays it meets on (1-based); empty means every one. */
  readonly weeksOfMonth: readonly number[];
  readonly startMinute: number;
  readonly minutes: number;
  readonly source: Source;
}

/** The population a seat's size band reads: the county's for a county office, the town's otherwise. */
export function bodyPopulation(
  api: CoreAPI,
  kind: string,
  countyGeoid: string | undefined,
): number {
  const town = Number(api.state.placeMetadata.referencePopulation);
  if (kind.startsWith("county-")) {
    const people = countyGeoid ? COUNTY_PEOPLE[countyGeoid] : undefined;
    if (people) return people;
  }
  return Number.isFinite(town) && town > 0 ? town : api.state.people.size;
}

/** The office row a meeting rule is read from: the offices engine's (this file loads before the engines, so it is given the row). */
export interface MeetingOffice {
  readonly id: string;
  readonly kind: string;
  readonly seats: number;
}

/** A local body's meeting rule, or null for an office that does not meet as a body. */
export function meetingRuleOf(
  api: CoreAPI,
  office: MeetingOffice | undefined,
  countyGeoid?: string,
): MeetingRule | null {
  if (!office || !BODY_KINDS.has(office.kind) || office.seats < 2) return null;
  const people = bodyPopulation(api, office.kind, countyGeoid);
  const intervalDays = meetingIntervalDays(people);
  const county = office.kind === "county-board";
  return {
    officeId: office.id,
    intervalDays,
    weekday: officeDayParameter("meetingWeekday"),
    weeksOfMonth: intervalDays <= 7 ? [] : intervalDays <= 14 ? [1, 3] : [1],
    startMinute: officeDayParameter(
      county ? "daytimeMeetingMinute" : "eveningMeetingMinute",
    ),
    minutes: officeDayParameter("meetingMinutes"),
    source: {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation: `A body serving ${people} people meets about every ${intervalDays} days: its meetings rise with the people it serves (meetingsPerYearAtTenThousand, meetingsPopulationElasticity)`,
      estimatedFrom:
        "office-day parameters meetingsPerYearAtTenThousand and meetingsPopulationElasticity",
    },
  };
}

const weekOfMonth = (date: string) =>
  Math.floor((Number(date.slice(8, 10)) - 1) / 7) + 1;

/** Whether the body's rule puts a regular meeting on this date. */
export function meetsOn(rule: MeetingRule, date: string): boolean {
  return (
    weekdayOf(date) === rule.weekday &&
    (rule.weeksOfMonth.length === 0 ||
      rule.weeksOfMonth.includes(weekOfMonth(date)))
  );
}

/** The body's next regular meeting after `after` (exclusive), or null for a body without a rule. */
export function nextMeetingOf(
  api: CoreAPI,
  office: MeetingOffice | undefined,
  after: string,
  countyGeoid?: string,
): { date: string; rule: MeetingRule } | null {
  const rule = meetingRuleOf(api, office, countyGeoid);
  if (!rule) return null;
  let date: string = makeIsoDate(after);
  // A monthly rule's next meeting is at most five weeks out.
  for (let i = 0; i < 40; i++) {
    date = addDays(makeIsoDate(date), 1);
    if (meetsOn(rule, date)) return { date, rule };
  }
  throw new Error(`No regular meeting of ${office!.id} after ${after}.`);
}
