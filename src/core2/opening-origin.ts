/**
 * Where a person's family comes from (owner's playtest, Nov 8: "I'm Mexican
 * and my son is white"). One origin per household at the opening, drawn from
 * the town's own people by origin as this world's century left them
 * (town-century.ts: who lived there in 1925, who was born there since and who
 * arrived), else its state's towns together, kept on the person's
 * `looks.origin`; everyone in a household shares it, and kin inherit a
 * resident relative's. A child born in play takes a parent's
 * (`childOrigin`). The faces read it (`bench/whole-figures.ts`), so a family
 * looks related. Nothing else reads it: names decide nothing (Sept 26), and
 * no outcome depends on it.
 */
import { SeededRng } from "./kernel/rng";
import { corePlaceByKey } from "./place-lookup";
import { placeStateKey } from "./place-map";
import {
  ORIGINS,
  stateTownsSummary,
  townCentury,
  type Origin,
} from "./town-century";
import type { CoreInput, PersonInput } from "./types";

export { ORIGINS, type Origin };

/** Which record a set of shares came from: the town's own people, or its state's towns together. */
export type OriginBasis = "place" | "state";

/**
 * A place's origin shares summing to one: the town's own people where the
 * key names a town, else its state's towns together.
 */
export function originSharesWithBasis(
  stateKey: string,
  seed: string,
  placeKey?: string | null,
): { shares: readonly (readonly [Origin, number])[]; basis: OriginBasis } {
  const geoid = placeKey ? corePlaceByKey(placeKey)?.sourceGeoid : undefined;
  if (geoid) {
    const shares = townCentury(geoid, seed).originShares;
    return {
      shares: ORIGINS.map((o, i) => [o, shares[i]!] as const),
      basis: "place",
    };
  }
  const state = stateTownsSummary(stateKey, seed);
  const shares = state?.originShares ?? ORIGINS.map(() => 1 / ORIGINS.length);
  return {
    shares: ORIGINS.map((o, i) => [o, shares[i]!] as const),
    basis: "state",
  };
}

export function originShares(
  stateKey: string,
  seed: string,
  placeKey?: string | null,
): readonly (readonly [Origin, number])[] {
  return originSharesWithBasis(stateKey, seed, placeKey).shares;
}

/** The origin at a quantile of a place's shares. */
export function originAt(
  stateKey: string,
  seed: string,
  u: number,
  placeKey?: string | null,
): Origin {
  let point = u;
  const shares = originShares(stateKey, seed, placeKey);
  for (const [origin, share] of shares) {
    point -= share;
    if (point < 0) return origin;
  }
  return shares.at(-1)![0];
}

/**
 * Everyone in the opening gets an origin: a household shares one, drawn by
 * its id; a person outside the town's households (kin) takes a living
 * relative's, the nearest by id order.
 */
export function withOrigins(input: CoreInput): CoreInput {
  const placeKey = input.placeMetadata?.placeKey ?? "";
  const stateKey = placeStateKey(placeKey) ?? "";
  const root = new SeededRng(input.seed).fork("opening-origin");
  const householdOrigin = new Map<string, Origin>();
  const homeOf = new Map(
    input.households.flatMap((home) =>
      home.memberIds.map((id) => [id, home.id] as const),
    ),
  );
  const byId = new Map(input.people.map((row) => [row.id, row]));
  const own = (person: PersonInput): Origin | undefined => {
    if (person.looks?.origin) return person.looks.origin as Origin;
    return undefined;
  };
  // Pass 1: households of people with no kin link to another household take their own draw.
  const originOf = (person: PersonInput): Origin => {
    const given = own(person);
    if (given) return given;
    const homeId = homeOf.get(person.id) ?? person.householdId;
    const held = householdOrigin.get(homeId);
    if (held) return held;
    const origin = originAt(
      stateKey,
      input.seed,
      root.fork(homeId).next(),
      placeKey,
    );
    householdOrigin.set(homeId, origin);
    return origin;
  };
  // Residents (the opening's own households) first, in id order.
  const kinTier = new Set(
    input.people.filter((p) => p.tier === "husk").map((p) => p.id),
  );
  const resolved = new Map<string, Origin>();
  for (const person of [...input.people].sort((a, b) =>
    a.id.localeCompare(b.id),
  ))
    if (!kinTier.has(person.id)) resolved.set(person.id, originOf(person));
  // Kin: the nearest resident relative's, else their own household's draw.
  for (const person of [...input.people].sort((a, b) =>
    a.id.localeCompare(b.id),
  ))
    if (kinTier.has(person.id)) {
      const relative = [...person.familyIds]
        .sort()
        .find((id) => resolved.has(id) && byId.has(id));
      resolved.set(
        person.id,
        relative ? resolved.get(relative)! : originOf(person),
      );
    }
  return {
    ...input,
    people: input.people.map((person) => ({
      ...person,
      looks: { ...(person.looks ?? {}), origin: resolved.get(person.id)! },
    })),
  };
}

/**
 * One of the parents' values, by the child's own id (generation of who
 * exists): the one rule that says which parent a child takes after.
 */
export function oneOfParents<T extends string>(
  parents: readonly (T | undefined)[],
  childId: string,
  seed: string,
): T | undefined {
  const known = parents.filter((o): o is T => !!o).sort();
  if (!known.length) return undefined;
  const pick = new SeededRng(seed)
    .fork(`origin:${childId}`)
    .integer(0, known.length);
  return known[pick];
}

/** A child's origin: one of the parents', by the child's own id (generation of who exists). */
export function childOrigin(
  parents: readonly (string | undefined)[],
  childId: string,
  seed: string,
): Origin | undefined {
  return oneOfParents(parents, childId, seed) as Origin | undefined;
}
