/**
 * The roles a person holds in their place's life, as generation of who exists
 * (Coordinator, Nov 8: county people need the roles and ties that make real
 * people run, read the same way for named people and counted ones): how active
 * they are in a party and the employer they own. They sit on `looks`
 * (`partyActivity`, `ownedEmployerId`), so a counted member keeps them in the
 * store and a filled-in person has them. The civic roles a person holds (a
 * party's chair, a seat at its committee meetings) are read from the parties
 * engine's own records (`civicRolesOf` in modules/candidacy.ts), never stored
 * here.
 */
import { parameter as p } from "./parameters";
import type { CoreInput, PersonInput } from "./types";

/**
 * The traits that make a person work for a party or candidate: a cause they
 * care about intensely, effort no one requires of them, and ease among
 * people, who are the ones asked to help (Verba, Schlozman and Brady 1995,
 * Voice and Equality: interest, resources and recruitment through networks).
 */
const PARTY_TRAITS = [
  "personality-v1:facet-zealous",
  "personality-v1:voluntary-effort",
  "people-mind-v1:sociability",
] as const;

/**
 * Everyone of voting age gets a party activity from their own traits: the
 * product of how far each of the party traits stands above the middle, each
 * as a part of the strongest a trait stands. It is nothing for anyone with one
 * of them at or below the middle, and slides up to 1 for one who holds all
 * three at the strongest, so activity slides and no one flips at a line, and
 * how many are active is how many the world made with all three.
 */
export function partyActivityOf(
  traits: Readonly<Record<string, number>> | undefined,
): number {
  const top = p("partyActivityTraitTop");
  let activity = 1;
  for (const key of PARTY_TRAITS)
    activity *= Math.min(1, Math.max(0, traits?.[key] ?? 0) / top);
  return activity;
}

export function withRoles(input: CoreInput): CoreInput {
  const adult = p("votingAge");
  const start = Date.parse(`${input.startedAt}T00:00:00Z`);
  const meanYear = p("daysPerMeanYear") * 86_400_000;
  const people = input.people.map((person): PersonInput => {
    const age =
      (start - Date.parse(`${person.birthDate}T00:00:00Z`)) / meanYear;
    if (age < adult) return person;
    const activity = partyActivityOf(person.traits);
    if (activity <= 0) return person;
    return {
      ...person,
      looks: {
        ...(person.looks ?? {}),
        partyActivity: activity.toFixed(4),
      },
    };
  });
  return { ...input, people };
}
