/**
 * What the people of one home are to each other: who is whose partner, parent,
 * child, brother or sister. The opening writes it on every person
 * (`family:<relation>`); the counts keep it as one word a pair, so a household
 * filled in later has the family it began with.
 */
import { CLOSENESS, familyFactsOf } from "./closeness";
import { dateAtAge, makeIsoDate } from "./kernel/dates";
import { pairKey } from "./kernel/ids";
import { parameter } from "./parameters";
import type { ResidentHouseholdRecord } from "./residents";
import type {
  CoreInput,
  CoreState,
  PersonId,
  PersonInput,
  PersonState,
} from "./types";

/** `otherId` is `personId`'s `relation`. */
export interface HomeTie {
  readonly personId: PersonId;
  readonly otherId: PersonId;
  readonly relation: HomeRelation;
}

const INVERSE = {
  partner: "partner",
  parent: "child",
  child: "parent",
  sibling: "sibling",
} as const;
export type HomeRelation = keyof typeof INVERSE;

const isHomeRelation = (relation: string): relation is HomeRelation =>
  relation in INVERSE;

/** The same tie read from the other side. */
export const inverseOf = (relation: HomeRelation): HomeRelation =>
  INVERSE[relation];

/** The ties the people of a home have on record with each other, each pair once. */
export function homeTiesOf(
  people: readonly Pick<PersonInput | PersonState, "id" | "pastFacts">[],
): HomeTie[] {
  const here = new Set(people.map((row) => row.id));
  const ties: HomeTie[] = [];
  for (const person of people)
    for (const [otherId, { relation }] of familyFactsOf(
      person as Pick<PersonState, "pastFacts">,
    ))
      if (
        here.has(otherId) &&
        isHomeRelation(relation) &&
        !ties.some(
          (row) => row.personId === otherId && row.otherId === person.id,
        )
      )
        ties.push({ personId: person.id, otherId, relation });
  return ties;
}

/** The people one member of a home holds as `relation`, in id order. */
export function heldAs(
  ties: readonly HomeTie[],
  personId: PersonId,
  relation: HomeRelation,
): PersonId[] {
  return ties
    .flatMap((row) =>
      row.personId === personId && row.relation === relation
        ? [row.otherId]
        : row.otherId === personId && inverseOf(row.relation) === relation
          ? [row.personId]
          : [],
    )
    .sort();
}

type PastFact = NonNullable<PersonInput["pastFacts"]>[number];
type FamilyLink = NonNullable<CoreInput["familyLinks"]>[number];

const pairName = (row: HomeTie) => [row.personId, row.otherId].sort().join(":");

/** The later of two births: the day two brothers or sisters became that, and a parent a parent. */
const laterBirth = (a: PersonInput, b: PersonInput) =>
  makeIsoDate(a.birthDate > b.birthDate ? a.birthDate : b.birthDate);

/** The day a couple is told from: when both were grown, and no later than their first child here was born. */
function togetherSince(
  ties: readonly HomeTie[],
  people: ReadonlyMap<PersonId, PersonInput>,
  row: HomeTie,
): string {
  const grown = dateAtAge(
    laterBirth(people.get(row.personId)!, people.get(row.otherId)!),
    parameter("votingAge"),
  );
  const theirs = new Set(heldAs(ties, row.otherId, "child"));
  const firstBorn = heldAs(ties, row.personId, "child")
    .filter((id) => theirs.has(id))
    .map((id) => people.get(id)!.birthDate)
    .sort()[0];
  return firstBorn && firstBorn < grown ? firstBorn : grown;
}

/**
 * What the opening writes for a family at home, for one filled in from the
 * counts: a fact on each of the two people, and the link for a couple and for
 * a parent and child.
 */
export function homeFamilyRecords(record: ResidentHouseholdRecord): {
  facts: ReadonlyMap<PersonId, readonly PastFact[]>;
  links: readonly FamilyLink[];
} {
  const { ties } = record;
  const people = new Map(record.people.map((row) => [row.id, row]));
  const facts = new Map<PersonId, PastFact[]>();
  const links: FamilyLink[] = [];
  for (const tie of ties) {
    const date =
      tie.relation === "partner"
        ? togetherSince(ties, people, tie)
        : laterBirth(people.get(tie.personId)!, people.get(tie.otherId)!);
    const id =
      tie.relation === "partner"
        ? `partnership:${pairName(tie)}:${date}`
        : `${tie.relation === "sibling" ? "sibling" : "kinship"}:${pairName(tie)}`;
    const tell = (
      personId: PersonId,
      otherId: PersonId,
      relation: HomeRelation,
    ) => {
      const other = people.get(otherId)!;
      facts.set(personId, [
        ...(facts.get(personId) ?? []),
        {
          id: `${id}:past:${personId}`,
          date,
          kind: `${CLOSENESS.familyFactPrefix}${relation}`,
          summary: `${other.givenName} ${other.familyName} is recorded as this person's ${relation} in their household.`,
          source: record.household.source,
          facts: { otherPersonId: otherId },
        },
      ]);
    };
    tell(tie.personId, tie.otherId, tie.relation);
    tell(tie.otherId, tie.personId, inverseOf(tie.relation));
    if (tie.relation === "partner")
      links.push({
        id,
        kind: "partner",
        personIds: [tie.personId, tie.otherId],
      });
    else if (tie.relation !== "sibling")
      links.push({
        id,
        kind: "parent-child",
        personIds:
          tie.relation === "child"
            ? [tie.personId, tie.otherId]
            : [tie.otherId, tie.personId],
      });
  }
  return { facts, links };
}

/** Tells someone already on file of a relative born at home while they were counted. */
export function joinHomeFamily(
  person: PersonState,
  counted: PersonInput,
  facts: readonly PastFact[],
): void {
  const held = familyFactsOf(person);
  const born = facts.filter(
    (fact) => !held.has(fact.facts!.otherPersonId as PersonId),
  );
  if (born.length) person.pastFacts = [...(person.pastFacts ?? []), ...born];
  for (const id of counted.familyIds) person.familyIds.add(id);
}

/** Puts a home's links on file; a home that was on file before keeps the ones it had. */
export function linkHomeFamily(
  core: CoreState,
  links: readonly FamilyLink[],
  returning: boolean,
): void {
  const linked = new Set(
    returning
      ? [...core.familyLinks.values()].map((row) => pairKey(...row.personIds))
      : [],
  );
  for (const link of links)
    if (!linked.has(pairKey(...link.personIds)))
      core.familyLinks.set(link.id, link);
}
