/** Small word rules shared by the journal, conversations and scenes. */
import { governmentProperName } from "../core2/government-proper-name";
import { addMonths } from "../core2/kernel/dates";
import { P } from "../core2/parameters";
import { OUTSIDE_MARKET_KIND } from "../core2/modules/jobs";
import type { OrganizationInput } from "../core2/types";
import { employerSaidAs } from "../english/said-as";
import SPOKEN_WHEN from "./data/spoken-when.json" with { type: "json" };

/**
 * A broadcast call sign with its band suffix: four letters starting with K or
 * W, then -TV, -FM, -AM, -DT, -LP or -CD (47 CFR 73.3550). It stays in capitals.
 */
const CALL_SIGN = /^[KW][A-Z]{2,3}-(?:TV|FM|AM|DT|LP|CD)$/;

/**
 * A record's proper name as people write it: some federal files hold names in
 * capitals only ("CENTRAL HIGH"), which are written word by word.
 */
export function properName(text: string): string {
  if (CALL_SIGN.test(text)) return text;
  const titled = (run: string) =>
    run
      .toLowerCase()
      .replace(
        /(^|[\s\-/(])([a-z])/g,
        (_all, lead: string, letter: string) =>
          `${lead}${letter.toUpperCase()}`,
      );
  // "of", "the", "and" stay small inside a name ("County of Carbon").
  const small = (run: string) =>
    run.replace(/(?<=\s)(Of|The|And|For|In|On)(?=\s)/g, (word) =>
      word.toLowerCase(),
    );
  if (text === text.toUpperCase()) return small(titled(text));
  // A record name shouted inside a longer one ("COUNTY OF WASHINGTON
  // treasury"): a run of two or more capitalized words reads as a name.
  return text.replace(/\b[A-Z][A-Z'&.]*(?:\s+[A-Z][A-Z'&.]*)+\b/g, (run) =>
    small(titled(run)),
  );
}

/** How a resident says a town aloud: without the state it sits in. */
export function spoken(place: {
  displayName: string;
  withinName: string | null;
}): string {
  const suffix = place.withinName ? `, ${place.withinName}` : "";
  return suffix && place.displayName.endsWith(suffix)
    ? place.displayName.slice(P.zero, -suffix.length)
    : place.displayName;
}

/**
 * A state's or territory's name as a sentence says it: a plural name or a
 * district takes its article ("the U.S. Virgin Islands", "the District of
 * Columbia"); every other name stands alone ("Ohio", "Guam").
 */
export function stateInSentence(name: string): string {
  return /Islands$|^District of /.test(name) ? `the ${name}` : name;
}

/** The possessive of a name: "Chen's", "Chandler Builders'". */
export function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

/** Whether the bare day is enough: one this year, or less than a year ahead. */
const bareDay = (iso: string, today: string): boolean =>
  yearOf(iso) === yearOf(today) ||
  (iso >= today && iso < addMonths(today, P.monthsPerYear));
const yearOf = (date: string): number =>
  Number(date.slice(P.zero, date.indexOf("-")));

/** A date as something written keeps it (the Journal): with its year, unless the bare day is enough. */
export function writtenDate(iso: string, today: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(bareDay(iso, today) ? {} : { year: "numeric" as const }),
    timeZone: "UTC",
  });
}

/**
 * A date as people say it aloud, never with the year's number: the bare day
 * where that is enough, "next year" or "last year" for the years either side,
 * and past those the time that really passes ("November 7, about four years
 * from now"). The day of the month stays in every form because the lines say
 * "on {day}" as well as "by", "before" and "until". The words are in
 * `./data/spoken-when.json`.
 */
export function spokenDate(iso: string, today: string): string {
  const day = new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  if (bareDay(iso, today)) return day;
  const words = SPOKEN_WHEN.otherYear;
  const years = yearOf(iso) - yearOf(today);
  const form =
    years === P.one
      ? words.next
      : years === -P.one
        ? words.last
        : years > P.zero
          ? words.ahead
          : words.ago;
  const [from, to] = iso < today ? [iso, today] : [today, iso];
  return form
    .replace("{day}", day)
    .replace("{span}", yearsApartSaid(monthsApart(from, to)));
}

/** The whole months from one day to a later one. */
function monthsApart(from: string, to: string): number {
  const monthOf = (date: string) =>
    Number(date.slice(date.indexOf("-") + P.one, date.lastIndexOf("-")));
  const months =
    (yearOf(to) - yearOf(from)) * P.monthsPerYear + monthOf(to) - monthOf(from);
  const dayOf = (date: string) => date.slice(date.lastIndexOf("-"));
  return dayOf(to) < dayOf(from) ? months - P.one : months;
}

/** A gap of a year or more, to the nearest half year: "about two and a half years". */
function yearsApartSaid(months: number): string {
  const { spans, years, half } = SPOKEN_WHEN.otherYear;
  const near = spans.find((row) => months < row.underMonths);
  if (near) return near.said;
  const halves = Math.round((months * P.two) / P.monthsPerYear);
  const whole = numberWord(Math.floor(halves / P.two));
  return years.replace(
    "{count}",
    halves % P.two ? half.replace("{count}", whole) : whole,
  );
}

/**
 * How long ago something happened, as people say it in passing ("yesterday",
 * "last week", "a few weeks ago"), never as a calendar date. The wording is
 * the row of `src/director/data/spoken-when.json` that covers the gap.
 */
export function spokenWhen(iso: string, today: string): string {
  return spokenWhenRow(iso, today).said;
}

/** The row of `./data/spoken-when.json` that covers the gap: its words, how long a gap it is, and whether it reads after "since". */
export function spokenWhenRow(
  iso: string,
  today: string,
): { said: string; gap: string; since: boolean } {
  const days = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) /
      (P.hoursPerDay *
        P.minutesPerHour *
        P.secondsPerMinute *
        P.millisecondsPerSecond),
  );
  return (
    SPOKEN_WHEN.rows.find((r) => days <= r.upToDays) ??
    SPOKEN_WHEN.rows[SPOKEN_WHEN.rows.length - P.one]!
  );
}

const NUMBER_WORDS = [
  "no",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
/** A count as people say it in a sentence: "nine" up to ten, the figure above. */
export const numberWord = (count: number): string =>
  NUMBER_WORDS[count] ?? String(count);

/**
 * A business's or an outlet's name as people say it: an outlet's (a newspaper,
 * a station) as its record has it, since call letters are capitals by nature
 * ("KZBY"), and a government whose treasury the world doesn't keep as its
 * record has it ("US"); any other by `properName`. The one place that says it, for every
 * line that names where someone works.
 */
export function businessNameSaid(org: {
  readonly name: string;
  readonly kind?: string;
}): string {
  if (org.kind === "government-outside") return stateInSentence(org.name);
  return org.kind === "media" ? org.name : properName(org.name);
}

/**
 * An organization's name as people say it: a government's by its place
 * record's proper name ("McDowell County", "Town of Smithtown treasury"),
 * since the recorded name keeps the listing's capitals as its identity;
 * an outlet's (a newspaper, a station) as its record has it, since call
 * letters are capitals by nature ("KZBY"); anyone else's by `properName`.
 */
export function organizationName(org: {
  readonly name: string;
  readonly kind?: string;
  readonly governmentFacts?: Readonly<Record<string, unknown>>;
}): string {
  const key = org.governmentFacts?.governmentKey;
  if (typeof key !== "string") return businessNameSaid(org);
  const treasury = /\s+treasury$/i.exec(org.name);
  const government = treasury
    ? org.name.slice(P.zero, treasury.index)
    : org.name;
  return `${governmentProperName(government, key)}${treasury ? " treasury" : ""}`;
}

/**
 * Whether an organization is the outside market, the stand-in for work and
 * buyers out of town: never an employer to name, a place to be found at or a
 * workplace to talk about. It is known by its kind, as the core reads it. A
 * public employer that owns its government's outside pay authority
 * (opening-public-pay.ts) carries `outsideFlow` too, and is a real employer.
 */
export function isOutsideMarket(org: { readonly kind?: string }): boolean {
  return org.kind === OUTSIDE_MARKET_KIND;
}

/**
 * An employer as the one said-as reader says it, from its record: a
 * government's payroll as the government, a business by its name, and never
 * the outside market that stands in for work out of town (null).
 */
export function employerWords(org: Readonly<OrganizationInput>): string | null {
  return employerSaidAs({
    name: businessNameSaid(org),
    kind: org.kind,
    outside: isOutsideMarket(org),
    ...(org.classification ? { classification: org.classification } : {}),
    ...(org.governmentFacts ? { governmentFacts: org.governmentFacts } : {}),
  });
}
