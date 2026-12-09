import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { drawPlace } from "../../../scripts/core2-year/place";
import {
  householdMixForJurisdiction,
  HOUSEHOLD_SHAPE_ORDER,
} from "../../../src/core2/household-mix";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { townCentury } from "../../../src/core2/town-century";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/** A drawn town of all 56 that the map holds by its Census place id. */
function drawnTown(purpose: string) {
  const place = drawPlace(seed, purpose, (key) =>
    /^\d{7}$/.test(corePlaceByKey(key)?.sourceGeoid ?? ""),
  );
  const row = corePlaceByKey(place.key)!;
  return { place, row, where: `${place.name} (${place.key}), seed ${seed}` };
}

describe("what kinds of households a town has", () => {
  it("reads a town's own century, and its shares sum to one", () => {
    const { row, where } = drawnTown("household-mix:a");
    const mix = householdMixForJurisdiction(row.context.jurisdiction.id, seed);
    expect(mix.basis, where).toBe("place");
    expect(mix.shares.map(([shape]) => shape)).toEqual(HOUSEHOLD_SHAPE_ORDER);
    expect(
      mix.shares.reduce((sum, [, share]) => sum + share, 0),
      where,
    ).toBeCloseTo(1);
    // The shares are the ones the town's century left (town-century.ts).
    expect(
      mix.shares.map(([, share]) => share),
      where,
    ).toEqual(townCentury(row.sourceGeoid!, seed).householdShares);
    // Two towns are not the same town: the mix is not one number for all.
    const other = drawnTown("household-mix:b");
    if (other.row.key !== row.key)
      expect(
        householdMixForJurisdiction(other.row.context.jurisdiction.id, seed)
          .shares,
        `${where} against ${other.where}`,
      ).not.toEqual(mix.shares);
    // Another world grows the same town's households its own way.
    expect(
      householdMixForJurisdiction(row.context.jurisdiction.id, `${seed}:other`)
        .shares,
      where,
    ).not.toEqual(mix.shares);
  });

  it("reads every shape alike where there is no town, and says so", () => {
    const mix = householdMixForJurisdiction(null, seed);
    expect(mix.basis).toBe("none");
    for (const [, share] of mix.shares)
      expect(share).toBeCloseTo(1 / HOUSEHOLD_SHAPE_ORDER.length, 12);
  });
});
