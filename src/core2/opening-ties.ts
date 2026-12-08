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
 * same ties every time.
 */
import { ageOn } from "./counted-groups";
import { placeLandSquareMiles } from "./home-distance";
import { stableHash } from "./kernel/ids";
import { placeJurisdictionId } from "./place-map";
import { residentsRuntime } from "./residents-reads";
import { parameter } from "./parameters";
import { stopgap } from "./stopgaps";
import { decisionLean, decisionTraitWeight } from "./trait-decisions";
import type { CoreState, HouseholdInput, PersonId, PersonInput } from "./types";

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
  person: PersonInput,
  home: HouseholdInput,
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
