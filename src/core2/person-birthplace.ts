/**
 * Where a person was born: one fact, written once, that every reader of where
 * someone is from takes (the card, a conversation, the Journal, an obituary).
 *
 * A grown resident's birthplace is seeded generation of who exists: their
 * own fixed draw against where their state's people were born as this
 * world's own century from 1925 left them (town-century.ts): born in the state
 * they live in, in another state or territory, or abroad. A noncitizen
 * (citizenship.ts) was born abroad; a citizen is drawn among the rest, with
 * the share born abroad less the noncitizens' (the naturalized). Born in the
 * state, they were born where their family of origin lived (opening-kin.ts:
 * the town when they grew up in its county, else the state their parents
 * live in); born in another state or territory, in one drawn by its people in
 * this world. A child is born where their parent lived that day
 * (src/core2/past-moves.ts `residenceOn`), written once the moves before the
 * start are run.
 *
 * The draw decides nothing anyone does; it says who exists.
 */
import { isNoncitizen } from "./citizenship";
import { citizenShareOf } from "./modules/voting";
import { coreStateJurisdiction } from "./place-lookup";
import { allPlaces } from "./place-map";
import { seededUnit } from "./seeded";
import { stateTownsSummary, TOWN_CENTURY_SOURCE } from "./town-century";
import type { Source } from "./types";

/** The past fact a person's birthplace is kept as (`facts.placeId`). */
export const BIRTHPLACE_FACT = "birthplace";
/** The place id of a birthplace outside the United States and its island areas. */
export const BORN_ABROAD = "abroad";

/** Where a person was born, as the draw says it. */
export type BirthOrigin =
  | { readonly where: "here" }
  | { readonly where: "state"; readonly stateKey: string }
  | { readonly where: "abroad"; readonly foreignBorn: boolean };

/** One of the weighted rows by a unit draw. */
function pick<T>(rows: readonly (readonly [T, number])[], unit: number): T {
  const total = rows.reduce((sum, [, weight]) => sum + weight, 0);
  let at = unit * total;
  for (const [row, weight] of rows) {
    if (weight > 0 && at < weight) return row;
    at -= weight;
  }
  return rows.filter(([, weight]) => weight > 0).at(-1)![0];
}

/** Every state and territory on the map (`US-WI`). */
let stateKeys: readonly string[] | null = null;
function allStateKeys(): readonly string[] {
  stateKeys ??= allPlaces()
    .map((row) => row.id)
    .filter((id) => /^US-[A-Z]{2}$/.test(id));
  return stateKeys;
}

/** Where a person living in a state came from: here, another state or territory, or abroad, as shares of its people. */
function sharesOf(
  usps: string,
  seed: string,
): { here: number; other: number; abroad: number } {
  const summary = stateTownsSummary(`US-${usps}`, seed);
  if (!summary) return { here: 1, other: 0, abroad: 0 };
  const abroad = summary.foreignBornShare;
  const other = summary.bornOtherStateShare;
  return { here: Math.max(0, 1 - abroad - other), other, abroad };
}

/** The state or territory another-state births come from: each by its people in this world, never their own. */
function otherState(usps: string, seed: string, unit: number): string {
  return pick(
    allStateKeys()
      .filter((key) => key !== `US-${usps}`)
      .map(
        (key) => [key, stateTownsSummary(key, seed)?.population ?? 0] as const,
      ),
    unit,
  );
}

/**
 * Where a grown resident was born, from their state's shares, held to their
 * citizenship: a noncitizen was born abroad, and a citizen is drawn among the
 * rest with the foreign-born share less the noncitizens'.
 */
export function birthOrigin(input: {
  readonly seed: string;
  readonly personId: string;
  /** The town they live in (`placeMetadata.placeKey`), for its citizen share. */
  readonly placeKey: string | undefined;
  /** Their state's USPS code (`WI`). */
  readonly usps: string;
}): BirthOrigin {
  // The same share and the same person's line the law reads (citizenship.ts).
  const citizenShare = citizenShareOf(input.placeKey, input.usps, input.seed);
  if (isNoncitizen(input.seed, input.personId, citizenShare))
    return { where: "abroad", foreignBorn: true };
  const { here, other, abroad } = sharesOf(input.usps, input.seed);
  const naturalized = Math.max(0, abroad - (1 - citizenShare));
  const unit = seededUnit(input.seed, `birthplace:${input.personId}`);
  const where = pick(
    [
      ["here", here],
      ["other", other],
      ["naturalized", naturalized],
    ] as const,
    unit,
  );
  const state = seededUnit(input.seed, `birthplace-state:${input.personId}`);
  switch (where) {
    case "here":
      return { where: "here" };
    case "other":
      return {
        where: "state",
        stateKey: otherState(input.usps, input.seed, state),
      };
    case "naturalized":
      return { where: "abroad", foreignBorn: true };
  }
}

/**
 * The share of a town's grown residents born in their own state, by the same
 * shares and citizenship `birthOrigin` draws from: what being born outside
 * the state leaves of the residents who could have grown up nearby
 * (opening-kin.ts reads it so that a birth outside is not counted twice
 * against growing up in the county).
 */
export function bornInStateShare(input: {
  readonly seed: string;
  readonly placeKey: string | undefined;
  readonly usps: string;
}): number {
  const citizenShare = citizenShareOf(input.placeKey, input.usps, input.seed);
  const { here, other, abroad } = sharesOf(input.usps, input.seed);
  const naturalized = Math.max(0, abroad - (1 - citizenShare));
  const total = here + other + naturalized;
  return total > 0 ? (citizenShare * here) / total : 0;
}

/** The place id a birth outside the person's state is kept under: the state's own record, or abroad. */
export function bornOutsideId(origin: BirthOrigin): string | undefined {
  if (origin.where === "here") return undefined;
  if (origin.where === "abroad") return BORN_ABROAD;
  return coreStateJurisdiction(origin.stateKey)?.id ?? undefined;
}

/** A grown resident's birthplace fact's source: the world's own century and what the draw was held to. */
export function birthplaceSource(asOf: string): Source {
  return {
    tag: "ESTIMATED",
    asOf: asOf as Source["asOf"],
    citation: TOWN_CENTURY_SOURCE.citation,
    estimatedFrom:
      "The person's own seeded draw against their state's shares of where its people were born, held to their citizenship and to where their family of origin lives (src/core2/person-birthplace.ts).",
  };
}
