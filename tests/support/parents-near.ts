/**
 * Who a child's parents were on the day of the birth, for the tests of it: two people can be a
 * child's parents only if each was an adult that day, or the two were near in age: where either was
 * under 18, no more than two years apart (the CTO, Dec 22). The ages are worked out from the
 * birthdays alone, never by the game's own rule (src/core2/parent-ages.ts).
 */
import {
  ageOnDate,
  daysBetween,
  makeIsoDate,
} from "../../src/core2/kernel/dates";
import { countedPersonOf } from "../../src/core2/counted-actor";
import type { CoreState, PersonId } from "../../src/core2/types";

export const ADULT = 18;
const YOUNGEST = 15;
const YEARS_APART = 2;

export interface Family {
  child: string;
  born: string;
  parents: { id: string; birthDate: string }[];
}

const FAMILY_PARENTS = ["family:parent", "family:other-parent"];
type Recorded = {
  id: string;
  birthDate: string;
  pastFacts?: readonly {
    kind: string;
    facts?: Readonly<Record<string, unknown>>;
  }[];
};

/** Each child with both parents on record. */
export function familiesOf(
  people: Iterable<Recorded>,
  birthDateOf: (id: string) => string | undefined,
): Family[] {
  const out: Family[] = [];
  for (const child of people) {
    const ids = new Set(
      (child.pastFacts ?? []).flatMap((fact) =>
        FAMILY_PARENTS.includes(fact.kind)
          ? [String(fact.facts?.otherPersonId)]
          : [],
      ),
    );
    if (ids.size < 2) continue;
    out.push({
      child: child.id,
      born: child.birthDate,
      parents: [...ids].map((id) => {
        const birthDate = birthDateOf(id);
        if (!birthDate) throw new Error(`${id}: a parent with no birthday`);
        return { id, birthDate };
      }),
    });
  }
  return out;
}

/** The couples among these families, and the families whose parents can't have been. */
export function judged(families: readonly Family[]) {
  const couples = new Set<string>();
  const teens = new Set<string>();
  const wrong: string[] = [];
  const wrongCouples = new Set<string>();
  for (const { child, born, parents } of families) {
    const [older, younger] = [...parents].sort((a, b) =>
      a.birthDate.localeCompare(b.birthDate),
    ) as [Family["parents"][0], Family["parents"][0]];
    const couple = `${older.id}|${younger.id}`;
    couples.add(couple);
    const ages = [older, younger].map((row) => ageOnDate(row.birthDate, born));
    if (ages[1]! < ADULT) teens.add(couple);
    const [year, ...rest] = older.birthDate.split("-");
    const twoLater = [Number(year) + YEARS_APART, ...rest].join("-");
    const near =
      younger.birthDate <= twoLater ||
      // A February 29 birthday comes on March 1.
      daysBetween(
        makeIsoDate(older.birthDate),
        makeIsoDate(younger.birthDate),
      ) <=
        YEARS_APART * 365;
    if (ages[1]! < YOUNGEST || (ages[1]! < ADULT && !near)) {
      wrongCouples.add(couple);
      wrong.push(
        `${child}, born ${born}: ${older.id} was ${ages[0]} and ${younger.id} was ${ages[1]}`,
      );
    }
  }
  return { couples: couples.size, teens: teens.size, wrong, wrongCouples };
}

/** A birthday on record: a full person's, a relative's or a counted resident's. */
export const birthDateIn = (core: CoreState) => (id: string) =>
  core.people.get(id)?.birthDate ??
  core.husks.get(id)?.birthDate ??
  countedPersonOf(core, id as PersonId)?.birthDate;
