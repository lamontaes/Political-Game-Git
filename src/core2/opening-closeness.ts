/**
 * Opening closeness: how close two people already are when the world opens,
 * from the family history the world made and each person's own day (the act
 * length `actHours` reads). Kept apart from closeness.ts so the closeness
 * reads stay free of the day engine's imports.
 */
import {
  CLOSENESS as data,
  homeMinutesPerDay,
  homeTogether,
  levelFromHours,
  halfLifeDays,
  lookup,
  steadyHours,
  towardSteady,
} from "./closeness";
import { actHours } from "./day-hours";
import { tripHours } from "./home-distance";
import { daysBetweenText } from "./kernel/dates";
import { stopgap } from "./stopgaps";
import type { CoreState, IsoDate, PersonId } from "./types";

type TieRow = { extended: boolean; sharedChildhood?: string };

/**
 * Opening closeness, in hours of time together, between two people at the
 * start of the world, from the family history the world made: housemates at
 * the steady state of their shared home time; relatives apart from the
 * childhood they shared at home, then each year since one of them left at
 * the kin contact pace their closeness that year keeps (a visit near, a
 * letter or call far).
 */
export function openingClosenessHours(
  core: Pick<
    CoreState,
    | "data"
    | "date"
    | "people"
    | "husks"
    | "work"
    | "households"
    | "seed"
    | "placeMetadata"
  >,
  actorId: PersonId,
  otherId: PersonId,
): number {
  stopgap(data.stopgapId);
  const p = lookup(core);
  const actor = core.people.get(actorId)!;
  const other = core.people.get(otherId) ?? core.husks.get(otherId)!;
  const family = actor.familyIds.has(otherId);
  const kind = family ? data.familyKind : data.householdKind;
  if ("householdId" in other && actor.householdId === other.householdId)
    return steadyHours(
      p,
      homeTogether(core, actorId, otherId, family).minutesPerDay /
        p("minutesPerHour"),
      kind,
    );

  const fact = actor.pastFacts?.find(
    (row) => row.id === `${actorId}${data.kinFactMarker}${otherId}`,
  );
  const relation = fact?.kind.startsWith(data.familyFactPrefix)
    ? fact.kind.slice(data.familyFactPrefix.length)
    : undefined;
  const tie: TieRow | undefined = relation
    ? (data.tieRows as Record<string, TieRow>)[relation]
    : undefined;
  if (!family || !tie) return p("zero");

  // Living apart, the two meet at the kin contact pace: contacts a year at
  // full closeness (`kinContactsPerYearAtFull`) times how close they still
  // are, the monthly rule of word from relatives (kin-contact.ts). Near, a
  // contact is a visit as long as the person's own (`actHours`), less the
  // share of the outing a trip across town takes; far, a letter or a call
  // (`kinContactHours`).
  const near =
    other.placeId === actor.placeId ||
    (other.countyId !== undefined && other.countyId === actor.countyId);
  const visitAct = core.data.actions.find(
    (row) => row.effect === data.visitEffect,
  );
  const visit = visitAct
    ? actHours({ state: core as CoreState, parameter: p }, actor, visitAct)
    : p("kinContactHours");
  const trip =
    "householdId" in other && core.households.has(other.householdId)
      ? tripHours(core as CoreState, actor.householdId, other.householdId)
      : p("zero");
  // A person whose own week leaves no hours for a visit makes none (no
  // visit and no trip: nothing to divide).
  const contactHours = near
    ? visit > p("zero")
      ? (visit * visit) / (visit + p("two") * trip)
      : p("zero")
    : p("kinContactHours");
  const contactRate = (hours: number) =>
    (p("kinContactsPerYearAtFull") * levelFromHours(p, hours) * contactHours) /
    p("daysPerMeanYear");

  // Childhood at home together, then the years apart since the elder left.
  const adultDays = p("votingAge") * p("daysPerMeanYear");
  const age = (birthDate: IsoDate) => daysBetweenText(birthDate, core.date);
  let together = p("zero"),
    apart = p("zero");
  if (tie.sharedChildhood === "parent" || tie.sharedChildhood === "child") {
    const child = tie.sharedChildhood === "parent" ? actor : other;
    const childAge =
      child.birthDate === undefined ? undefined : age(child.birthDate);
    if (childAge !== undefined && childAge >= adultDays) {
      together = adultDays;
      apart = childAge - adultDays;
    }
  } else if (
    tie.sharedChildhood === "sibling" &&
    other.birthDate !== undefined
  ) {
    const ages = [age(actor.birthDate), age(other.birthDate)].sort(
      (a, b) => b - a,
    );
    const gap = ages[p("zero")]! - ages[p("one")]!;
    if (ages[p("zero")]! >= adultDays && gap < adultDays) {
      together = adultDays - gap;
      apart = ages[p("zero")]! - adultDays;
    }
  }
  // Growing up at home together: the family's share of the hours both were
  // home, each as their own job allows now (a child and a relative kept only
  // by name have the whole waking day).
  const childhoodRate =
    (Math.min(
      homeMinutesPerDay(core, actorId),
      core.people.has(otherId)
        ? homeMinutesPerDay(core, otherId)
        : Number.POSITIVE_INFINITY,
    ) *
      p("homePresenceFamilyShare")) /
    p("minutesPerHour");
  if (!(together > p("zero")))
    // No childhood together on record (a grandparent, an aunt): the tie
    // stands where the contact pace holds it, the fixed point of
    // rate(hours) = hours x ln 2 / half-life, or nothing where the pace
    // cannot hold one.
    return Math.max(
      p("zero"),
      (p("kinContactsPerYearAtFull") * contactHours * halfLifeDays(p, kind)) /
        (p("daysPerMeanYear") * Math.LN2) -
        p("closenessHoursAtHalf"),
    );
  // The years apart since parting, a year at a step, each at the pace the
  // tie's closeness that year keeps.
  let hours = towardSteady(p, p("zero"), childhoodRate, together, kind);
  const year = p("daysPerMeanYear");
  for (let left = apart; left > p("zero"); left -= year) {
    const days = Math.min(year, left);
    hours = towardSteady(p, hours, contactRate(hours), days, kind);
  }
  return hours;
}
