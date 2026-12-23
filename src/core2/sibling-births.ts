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
 * The birthdays someone's parents have once they are born on this day: one it
 * falls too early for is older by whole years, and so on up the family.
 */
function parentBirthsBefore(
  core: CoreState,
  person: Pick<PersonState, "pastFacts">,
  birthDate: string,
): (readonly [{ birthDate?: string }, IsoDate])[] {
  const parents = parentsOf(core, person);
  const births = parents.map((row) => makeIsoDate(row.birthDate!));
  while (parents.length && !canBeParentsOn(births, birthDate)) {
    const younger = births.indexOf([...births].sort().at(-p("one"))!);
    births[younger] = yearsBefore(births[younger]!, p("one"));
  }
  return parents.flatMap((row, i) => {
    const full = core.people.get(row.id);
    return [
      [row, births[i]!] as const,
      ...(full && births[i] !== row.birthDate
        ? parentBirthsBefore(core, full, births[i]!)
        : []),
    ];
  });
}

/**
 * The birthdays of someone's family once they are born on a chosen day: their
 * parents could have had them then, and could have had each brother and sister,
 * born months apart; and they could have had their own children. The rest move
 * as little as fits, keeping their age where their year allows.
 */
export function familyBirthsAround(
  core: CoreState,
  person: Readonly<PersonState>,
  birthDate: string,
) {
  const full = (id: PersonState["id"]) => {
    const row = core.people.get(id);
    return row ? [row] : [];
  };
  const elders = parentBirthsBefore(core, person, birthDate);
  const parents = new Set<object>(parentsOf(core, person));
  const parentBirths = elders.flatMap(([row, date]) =>
    parents.has(row) ? [date] : [],
  );
  const siblings = kinIds(person, ["family:sibling"]).flatMap(full);
  const siblingBirths = spacedSiblingBirths(
    core.startedAt,
    siblings.map((row) => row.birthDate),
    siblings.map(() =>
      parentBirths.length ? earliestChildBirth(parentBirths) : undefined,
    ),
    [birthDate],
  );
  const children = kinIds(person, ["family:child"]).flatMap(full);
  const childBirths = spacedSiblingBirths(
    core.startedAt,
    children.map((row) => row.birthDate),
    children.map((row) =>
      earliestChildBirth(parentsOf(core, row).map((one) => one.birthDate!)),
    ),
  );
  const births = [
    ...elders,
    ...siblings.map((row, i) => [row, siblingBirths[i]!] as const),
    ...children.map((row, i) => [row, childBirths[i]!] as const),
  ];
  return { siblings, births };
}
