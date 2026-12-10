/**
 * What kinds of households a town has: the shapes its own people, as this
 * world's century left them (town-century.ts), live in. The children need
 * families, the old live alone more than the middle-aged, the young share a
 * house, and the rest are couples. Never shown to the player.
 */
import { corePlaceByJurisdictionId } from "./place-lookup";
import type { EntityId } from "./kernel/brands";
import type { HouseholdShape } from "./household-shape";
import {
  TOWN_CENTURY_SOURCE,
  TOWN_HOUSEHOLD_SHAPES,
  townCentury,
} from "./town-century";

/** Where the shares come from. */
export const HOUSEHOLD_MIX_META = { source: TOWN_CENTURY_SOURCE.citation };

export type { HouseholdShape };

/** In the order the shares list them. */
export const HOUSEHOLD_SHAPE_ORDER: readonly HouseholdShape[] =
  TOWN_HOUSEHOLD_SHAPES;

/** Which record the shares came from: the town's own century, or a couple's household where no town is named. */
export type HouseholdMixBasis = "place" | "none";

export interface HouseholdMix {
  /** Share of households of each shape, in `HOUSEHOLD_SHAPE_ORDER`, summing to 1. */
  readonly shares: readonly (readonly [HouseholdShape, number])[];
  readonly basis: HouseholdMixBasis;
}

/** The town's household shapes in this world. A jurisdiction that is no town on the map reads the shapes of a town of no particular kind: every shape alike. */
export function householdMixForJurisdiction(
  jurisdictionId: EntityId | null,
  seed: string,
): HouseholdMix {
  const geoid = jurisdictionId
    ? (corePlaceByJurisdictionId(jurisdictionId)?.sourceGeoid ?? null)
    : null;
  if (geoid && geoid.length === 7) {
    const shares = townCentury(geoid, seed).householdShares;
    return {
      shares: HOUSEHOLD_SHAPE_ORDER.map(
        (shape, i) => [shape, shares[i]!] as const,
      ),
      basis: "place",
    };
  }
  return {
    shares: HOUSEHOLD_SHAPE_ORDER.map(
      (shape) => [shape, 1 / HOUSEHOLD_SHAPE_ORDER.length] as const,
    ),
    basis: "none",
  };
}
