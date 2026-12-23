/**
 * Who can be a child's parents together, by the ages they were on the day of
 * the birth. Every place that gives a child two parents asks here: the
 * opening's households (opening-partnership.ts, sibling-births.ts), their kin
 * living elsewhere (opening-kin.ts), a player's chosen birthday (state.ts) and
 * births in play (births-counted.ts).
 *
 * A parent was at least the youngest parent's age. Where one parent was under
 * the adult age, the other was no more than `minorParentAgeGapYears` older or
 * younger. For two given birthdays both say one thing: a day before which they
 * had no child together.
 */
import type { SeededRng } from "./kernel/rng";
import {
  addDays,
  ageOnDate,
  dateAtAge,
  daysBetween,
  isoDateFromParts,
  makeIsoDate,
} from "./kernel/dates";
import { parameter as p } from "./parameters";
import type { IsoDate } from "./kernel/brands";

/** The day someone turns this many years old (a February 29 birthday comes on March 1). */
export function turnsOn(birthDate: string, years: number): IsoDate {
  const born = makeIsoDate(birthDate);
  const day = dateAtAge(born, years);
  return ageOnDate(born, day) < years ? addDays(day, p("one")) : day;
}

/** The same day of the year, this many years before (a February 29 falls to the 28th). */
export function yearsBefore(date: string, years: number): IsoDate {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const leapDay = month === 2 && day === 29;
  return isoDateFromParts(year - years, month, leapDay ? day - p("one") : day);
}

/** The day all of these people were adults: the first day a record may have them married. */
export function allAdultOn(birthDates: readonly string[]): IsoDate {
  return birthDates
    .map((born) => turnsOn(born, p("votingAge")))
    .sort()
    .at(-p("one"))!;
}

/** The earliest day a child of these parents (one, or two together) can have been born. */
export function earliestChildBirth(birthDates: readonly string[]): IsoDate {
  const sorted = [...birthDates].sort();
  const youngest = sorted.at(-p("one"))!;
  const near =
    youngest <= turnsOn(sorted[p("zero")]!, p("minorParentAgeGapYears"));
  return near
    ? turnsOn(youngest, p("minimumParentAgeAtBirth"))
    : allAdultOn(birthDates);
}

/** Whether these people can be the parents of a child born on this day. */
export function canBeParentsOn(
  birthDates: readonly string[],
  childBirth: string,
): boolean {
  return childBirth >= earliestChildBirth(birthDates);
}

/**
 * The same rule for ages in whole years, before anyone has a birthday: the
 * fewest years between the youngest of these parents and their child that
 * holds wherever each birthday falls in its year. Two ages a year apart are
 * birthdays less than two years apart; ages further apart may not be near.
 */
export function parentChildGapYears(ages: readonly number[]): number {
  const apart = Math.max(...ages) - Math.min(...ages);
  return (
    (apart < p("minorParentAgeGapYears")
      ? p("minimumParentAgeAtBirth")
      : p("votingAge")) + p("one")
  );
}

/**
 * The first day the opening lets these parents have had a child: from it on,
 * the child is `parentChildGapYears` or more years younger, whatever birthday
 * any one of them has in the year that gives their age that day. Someone who
 * chooses another birthday of their age (state.ts) keeps every parent and
 * child they were drawn with.
 */
export function openingFirstBirth(
  on: string,
  birthDates: readonly string[],
): IsoDate {
  const ages = birthDates.map((born) => ageOnDate(makeIsoDate(born), on));
  const oldestChild = Math.min(...ages) - parentChildGapYears(ages);
  return addDays(yearsBefore(on, oldestChild + p("one")), p("one"));
}

/**
 * A birthday for a child's other parent, drawn among those near this parent's
 * where the one drawn first can't be theirs: up to a year of age older, or up
 * to a year of age younger and still old enough at the birth.
 */
export function birthdayNearParent(
  rng: SeededRng,
  on: string,
  parentBirth: string,
  older: boolean,
  firstChildBirth: string,
): IsoDate {
  const born = makeIsoDate(parentBirth);
  const age = ageOnDate(born, on);
  const from = older
    ? addDays(yearsBefore(on, age + p("minorParentAgeGapYears")), p("one"))
    : born;
  const latest = older
    ? born
    : [age - p("one"), age]
        .map((years) => yearsBefore(on, years))
        .find((day) => firstChildBirth >= openingFirstBirth(on, [born, day]));
  if (!latest)
    throw new Error(
      `No birthday near ${parentBirth} is old enough for a child born ${firstChildBirth}.`,
    );
  return addDays(
    from,
    rng.integer(p("zero"), daysBetween(from, latest) + p("one")),
  );
}
