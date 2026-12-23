/**
 * Siblings are born months apart, never days, unless marked as twins, and
 * never before the day their parents could have had a child together
 * (parent-ages.ts). Each household member's birthday is drawn on its own, so
 * two can land a week apart; this places them `siblingBirthGapDays` apart or
 * more. A sibling drawn too close to one already placed, or too early for
 * their parents, moves to the nearest day that fits: within the year that
 * keeps their age on the opening day where it has room, else anywhere that
 * keeps a minor a minor and a grown child grown. Where the days left between
 * those already placed are too short, the family's births are laid out again
 * together.
 */
import type { IsoDate } from "./kernel/brands";
import { addDays, ageOnDate, daysBetween, makeIsoDate } from "./kernel/dates";
import { parameter as p } from "./parameters";
import { canBeParentsOn, earliestChildBirth, yearsBefore } from "./parent-ages";
import type { CoreState, PersonState } from "./types";

/** The day nearest the drawn one, in this range and a gap or more from every placed birth; the earlier of two as near. */
function clearDayNear(
  drawn: number,
  low: number,
  high: number,
  placed: readonly number[],
): number | undefined {
  const gap = p("siblingBirthGapDays");
  return [
    drawn,
    low,
    high,
    ...placed.flatMap((other) => [other - gap, other + gap]),
  ]
    .filter(
      (day) =>
        Number.isFinite(day) &&
        day >= low &&
        day <= high &&
        placed.every((other) => Math.abs(day - other) >= gap),
    )
    .sort((a, b) => Math.abs(a - drawn) - Math.abs(b - drawn) || a - b)[0];
}

/** How many births fit between these days, each a gap or more from the others and from those placed. */
export function birthsWithRoom(
  low: number,
  high: number,
  placed: readonly number[],
): number {
  const gap = p("siblingBirthGapDays");
  let count = p("zero");
  let day = low;
  for (const other of [...placed].sort((a, b) => a - b).concat(high + gap)) {
    // Those that fit before this one, then the first day after it.
    const last = Math.min(other - gap, high);
    if (last >= day) count += Math.floor((last - day) / gap) + p("one");
    day = Math.max(day, other + gap);
  }
  return count;
}

/**
 * How many births fit in this many days with any one of them on any day: a
 * grown child can be the player, who chooses their birthday, and the rest
 * still have room around it.
 */
export function birthsAroundAnyOne(days: number): number {
  if (days < p("zero")) return p("zero");
  return Math.max(p("one"), Math.floor(days / p("siblingBirthGapDays")));
}

interface Slot {
  readonly index: number;
  readonly drawn: number;
  readonly low: number;
  readonly high: number;
}

/**
 * Births laid out together, oldest first: each on its drawn day, or as near it
 * as leaves room for those before and after it. Undefined where they can't
 * all fit.
 */
function laidOut(
  slots: readonly Slot[],
  fixed: readonly number[],
): number[] | undefined {
  const gap = p("siblingBirthGapDays");
  // The latest day each can have, from the youngest back.
  const latest: number[] = [];
  let next = Number.POSITIVE_INFINITY;
  for (const slot of [...slots].reverse()) {
    let day = Math.min(slot.high, next - gap);
    for (const other of [...fixed].sort((a, b) => b - a))
      if (Math.abs(day - other) < gap) day = other - gap;
    latest.unshift(day);
    next = day;
  }
  const out: number[] = [];
  for (const [i, slot] of slots.entries()) {
    const low = Math.max(
      slot.low,
      out.length ? out.at(-p("one"))! + gap : slot.low,
    );
    const day = clearDayNear(slot.drawn, low, latest[i]!, fixed);
    if (day === undefined) return undefined;
    out.push(day);
  }
  return out;
}

/**
 * New birth dates for one set of siblings, in the order given. `on` is the
 * day ages are read on (the opening day); `earliest` the first day each one's
 * parents could have had them (`earliestChildBirth`), none where no parent is
 * on record; `fixed` are births that
 * stay put (the player's own chosen birthday). Siblings are placed oldest
 * first, and one that already fits keeps the day it drew.
 */
export function spacedSiblingBirths(
  on: string,
  births: readonly string[],
  earliest: readonly (string | undefined)[],
  fixed: readonly string[] = [],
): IsoDate[] {
  const start = makeIsoDate(on);
  const adultAge = p("votingAge");
  const dayOf = (date: string) => daysBetween(start, makeIsoDate(date));
  const fixedDays = fixed.map(dayOf);
  const slots: Slot[] = births
    .map((date, index) => {
      // A minor stays under 18 and born by the opening day; a grown child
      // stays 18 or older.
      const minor = ageOnDate(date, start) < adultAge;
      return {
        index,
        drawn: dayOf(date),
        low: Math.max(
          earliest[index] === undefined
            ? Number.NEGATIVE_INFINITY
            : dayOf(earliest[index]),
          minor
            ? dayOf(addDays(yearsBefore(start, adultAge), p("one")))
            : Number.NEGATIVE_INFINITY,
        ),
        high: minor ? p("zero") : dayOf(yearsBefore(start, adultAge)),
      };
    })
    .sort((a, b) => a.drawn - b.drawn || a.index - b.index);
  const placed = [...fixedDays];
  let days: number[] | undefined = [];
  for (const slot of slots) {
    const age = ageOnDate(births[slot.index]!, start);
    // The year of birth that keeps their age on the opening day.
    const yearLow = dayOf(
      addDays(yearsBefore(start, age + p("one")), p("one")),
    );
    const yearHigh = dayOf(yearsBefore(start, age));
    const day: number | undefined =
      clearDayNear(
        slot.drawn,
        Math.max(yearLow, slot.low),
        Math.min(yearHigh, slot.high),
        placed,
      ) ?? clearDayNear(slot.drawn, slot.low, slot.high, placed);
    if (day === undefined) {
      days = laidOut(slots, fixedDays);
      break;
    }
    placed.push(day);
    days.push(day);
  }
  if (!days)
    throw new Error(
      `These births can't be spaced on ${on}: ${births.join(", ")}, none before ${earliest.map((day) => day ?? "any day").join(", ")}, around ${fixed.join(", ") || "none"}.`,
    );
  const out = births.map(makeIsoDate);
  slots.forEach((slot, i) => {
    if (days[i] !== slot.drawn) out[slot.index] = addDays(start, days[i]!);
  });
  return out;
}

/** The people on someone's record in these family relations. */
const kinIds = (of: Pick<PersonState, "pastFacts">, relations: string[]) =>
  (of.pastFacts ?? []).flatMap((fact) => {
    const id = fact.facts?.otherPersonId;
    return id && relations.includes(fact.kind) ? [id] : [];
  });

const parentsOf = (core: CoreState, of: Pick<PersonState, "pastFacts">) =>
  kinIds(of, ["family:parent", "family:other-parent"]).flatMap((id) => {
    const row = core.people.get(id) ?? core.husks.get(id);
    return row?.birthDate ? [row] : [];
  });

/**
 * The brothers and sisters of someone born on a chosen day of the year their
 * age gives, with the birthdays they have around it: months apart from it and
 * each other. Their parents and children were drawn to fit any day of that
 * year (`openingFirstBirth`), so none of them moves; a day that doesn't fit
 * one is an error here.
 */
export function siblingBirthsAround(
  core: CoreState,
  person: Readonly<PersonState>,
  birthDate: string,
) {
  const full = (id: PersonState["id"]) => {
    const row = core.people.get(id);
    return row ? [row] : [];
  };
  const parents = parentsOf(core, person).map((row) => row.birthDate!);
  const families = [
    { child: birthDate, parents },
    ...kinIds(person, ["family:child"])
      .flatMap(full)
      .map((child) => ({
        child: child.birthDate as string,
        parents: parentsOf(core, child).map((row) =>
          row.id === person.id ? birthDate : row.birthDate!,
        ),
      })),
  ];
  for (const family of families)
    if (family.parents.length && !canBeParentsOn(family.parents, family.child))
      throw new Error(
        `Born ${birthDate}, ${person.id} would be in a family that can't be: a child born ${family.child} to parents born ${family.parents.join(" and ")}.`,
      );
  const siblings = kinIds(person, ["family:sibling"]).flatMap(full);
  const births = spacedSiblingBirths(
    core.startedAt,
    siblings.map((row) => row.birthDate),
    siblings.map(() =>
      parents.length ? earliestChildBirth(parents) : undefined,
    ),
    [birthDate],
  );
  return siblings.map((row, i) => [row, births[i]!] as const);
}

/** Those birthdays written, and whose they are. The people engine's write, for a player's chosen birthday. */
export function moveSiblingsAround(
  core: CoreState,
  person: Readonly<PersonState>,
  birthDate: string,
): PersonState[] {
  return siblingBirthsAround(core, person, birthDate).map(([row, born]) => {
    row.birthDate = born;
    return row;
  });
}
