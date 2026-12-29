/**
 * Whom a counted person knows when they are filled in (CTO, Nov 8, on #7365):
 * the neighbors their years in one place have given them, and their
 * workgroup at a sampled county employer. Both come from the other counted
 * households of their place; the ones named become husks (met and filled in
 * later) exactly as any tie to a counted person does. Who is chosen is
 * seeded by the pair (generation of who exists); how many is the world's own
 * households within a short walk of the home, the person's own contacts
 * (their warmth toward people) and their years in place (`neighborsKnown`),
 * with no cap: a person in a sparse place knows most of the few homes near
 * them, a person in a dense one a few of many. The same person returns the
 * same ties every time. How close two people already are at the start
 * (`openingClosenessHours`) is read here too, from the family history the
 * world made and each person's own day (`actHours`), so closeness.ts stays
 * free of the day engine's imports.
 */
import { ageOn } from "./counted-groups";
import {
  CLOSENESS,
  halfLifeDays,
  homeMinutesPerDay,
  homeTogether,
  levelFromHours,
  lookup,
  steadyHours,
  towardSteady,
} from "./closeness";
import { actHours } from "./day-hours";
import { placeLandSquareMiles, tripHours } from "./home-distance";
import { daysBetweenText } from "./kernel/dates";
import { stableHash } from "./kernel/ids";
import { placeJurisdictionId } from "./place-map";
import { residentsRuntime } from "./residents-reads";
import { parameter } from "./parameters";
import { stopgap } from "./stopgaps";
import { decisionLean, decisionTraitWeight } from "./trait-decisions";
import type {
  CoreState,
  HouseholdInput,
  IsoDate,
  PersonId,
  PersonInput,
} from "./types";

/**
 * How many households a person knows near their home: of the `nearby`
 * households within a short walk, the share their `contacts` reach when
 * each contact lands on a home at random (nearby x (1 - exp(-contacts /
 * nearby))), which closes on all of them where homes are few and on the
 * contacts where homes are many; times how far their years in place have
 * run toward it (1 - exp(-years / settleYears)). Pure.
 */
export function neighborsKnown(
  years: number,
  nearby: number,
  contacts: number,
  settleYears: number,
): number {
  if (nearby <= 0 || contacts <= 0 || years <= 0) return 0;
  return (
    nearby *
    (1 - Math.exp(-contacts / nearby)) *
    (1 - Math.exp(-years / settleYears))
  );
}

const nearbyKept = new WeakMap<object, { date: string; nearby: number }>();

/**
 * The world's own households within a short walk of a home: the town's
 * households (full ones and the counted weights) over its land, times the
 * disc a walk of `neighborsWalkMiles` covers. Read once a day.
 */
// stopgapId: SG-P8-neighbors-town-density (every place of the world reads the town's own density: the world keeps land only for the town)
export function nearbyHouseholds(core: CoreState): number {
  const held = nearbyKept.get(core);
  if (held?.date === core.date) return held.nearby;
  const p = (key: string) => parameter(key, core.data.parameters);
  const placeKey = core.placeMetadata?.placeKey;
  const town = placeJurisdictionId(placeKey);
  let households = 0;
  for (const home of core.households.values())
    if (home.placeId === town) households += 1;
  const store = residentsRuntime(core)?.store;
  if (store)
    for (const h of store.liveHouseholds())
      if (h.placeId === town) households += store.weightOf(h);
  const land = placeLandSquareMiles(placeKey);
  const walk = p("neighborsWalkMiles");
  const nearby = land > 0 ? (households / land) * Math.PI * walk * walk : 0;
  nearbyKept.set(core, { date: core.date, nearby });
  return nearby;
}

/**
 * A person's contacts among the homes near theirs: the fitted strength
 * times how warmly they take to people (the warm-to lean of their own
 * traits, less the population's, at the decision's trait weight, as
 * closeness tempers time together).
 */
export function neighborContacts(
  core: Pick<CoreState, "data">,
  traits: Readonly<Record<string, number>>,
): number {
  let kept = contactsKept.get(core.data);
  if (!kept) contactsKept.set(core.data, (kept = new WeakMap()));
  const held = kept.get(traits);
  if (held !== undefined) return held;
  const p = (key: string) => parameter(key, core.data.parameters);
  const id = "relationships.warm-to";
  const contacts =
    p("neighborsContactStrength") *
    Math.exp(
      decisionTraitWeight(core, id) *
        (decisionLean(core, { traits }, id, "warm", "cool") -
          p("relationshipsWarmToLeanCenter")),
    );
  kept.set(traits, contacts);
  return contacts;
}

/** Each traits record's contacts under a world's data, worked out once (the counted records hand out a new traits object each day). */
const contactsKept = new WeakMap<object, WeakMap<object, number>>();

/** How many neighbors this person knows from this many years in their home. */
export function neighborsKnownOf(
  core: CoreState,
  traits: Readonly<Record<string, number>>,
  years: number,
): number {
  return neighborsKnown(
    years,
    nearbyHouseholds(core),
    neighborContacts(core, traits),
    parameter("neighborsKnownYears", core.data.parameters),
  );
}

export function openingTiesOf(
  core: CoreState,
  person: Pick<PersonInput, "traits" | "id">,
  home: Pick<HouseholdInput, "id" | "since" | "placeId" | "employment">,
  neighborsOnly = false,
): PersonId[] {
  const store = residentsRuntime(core)?.store;
  if (!store || !home.since) return [];
  stopgap("SG-P8-neighbors-town-density", core);
  const want = Math.round(
    neighborsKnownOf(core, person.traits, ageOn(home.since, core.date)),
  );
  const order = (a: string) =>
    stableHash(`${core.seed}:ties:${person.id}:${a}`);
  const ties = new Set<PersonId>();
  const others = [...store.liveHouseholds()].filter(
    (h) => h.placeId === home.placeId && h.id !== home.id,
  );
  const neighbors = others
    .map((h) => ({ h, key: order(h.id) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, want);
  for (const { h } of neighbors) {
    const head = store.memberIdsOf(h)[0];
    if (head) ties.add(head);
  }
  if (neighborsOnly) return [...ties].sort();
  const mine = home.employment?.find((row) => row.personId === person.id);
  if (mine)
    for (const h of others)
      for (const work of h.employment ?? [])
        if (
          work.employerId === mine.employerId &&
          store.countedMember(work.personId) !== undefined
        )
          ties.add(work.personId);
  return [...ties].sort();
}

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
  stopgap(CLOSENESS.stopgapId);
  const p = lookup(core);
  const actor = core.people.get(actorId)!;
  const other = core.people.get(otherId) ?? core.husks.get(otherId)!;
  const family = actor.familyIds.has(otherId);
  const kind = family ? CLOSENESS.familyKind : CLOSENESS.householdKind;
  if ("householdId" in other && actor.householdId === other.householdId)
    return steadyHours(
      p,
      homeTogether(core, actorId, otherId, family).minutesPerDay /
        p("minutesPerHour"),
      kind,
    );

  const fact = actor.pastFacts?.find(
    (row) => row.id === `${actorId}${CLOSENESS.kinFactMarker}${otherId}`,
  );
  const relation = fact?.kind.startsWith(CLOSENESS.familyFactPrefix)
    ? fact.kind.slice(CLOSENESS.familyFactPrefix.length)
    : undefined;
  const tie: TieRow | undefined = relation
    ? (CLOSENESS.tieRows as Record<string, TieRow>)[relation]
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
    (row) => row.effect === CLOSENESS.visitEffect,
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
