/**
 * Each world's rents and home values come from the world (owner, Dec 7, 2026:
 * "No real figures in my game"): the typical rent is the renter burden share
 * of the town's own renters' pay, the typical home a multiple of the town's
 * own pay, the fair rents a number of hours of the world's own pay, and who
 * owns follows the town's ages. Real data sets only those relationships.
 */
import { describe, expect, it } from "vitest";
import ownerShareByAge from "../../../src/core2/data/housing/owner-share-by-age.json" with { type: "json" };
import parameters from "../../../src/core2/data/housing/parameters.json" with { type: "json" };
import { DAYS_PER_YEAR } from "../../../src/core2/household-income";
import { hudRentRowFor } from "../../../src/core2/hud-rents";
import {
  ownerShareAtAge,
  typicalHomeValueMinor,
  typicalRentMinor,
} from "../../../src/core2/modules/housing";
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";

const STARTED_AT = "2026-01-01";

/** Two seeds whose worlds open on different pay. */
function twoWorlds(): [string, string] {
  const first = "housing-world-a";
  const pay = worldOpeningScale(first, STARTED_AT).hourlyEarnings;
  for (let i = 0; i < 50; i += 1) {
    const other = `housing-world-b-${i}`;
    if (worldOpeningScale(other, STARTED_AT).hourlyEarnings !== pay)
      return [first, other];
  }
  throw new Error("No two seeds open on different pay");
}

describe("each world's rents and home values", () => {
  it("prices the typical rent and home in proportion to the town's own pay", () => {
    const share = parameters.housingRenterRentShareOfIncome.value;
    const multiple = parameters.housingHomeValuePerIncome.value;
    for (const daily of [5_000, 12_345, 40_000]) {
      expect(typicalRentMinor(daily)).toBe(
        Math.round((daily * DAYS_PER_YEAR * share) / 12),
      );
      expect(typicalHomeValueMinor(daily)).toBe(
        Math.round(daily * DAYS_PER_YEAR * multiple),
      );
    }
    // Twice the pay, twice the rent: no town opens on a fixed rent.
    expect(typicalRentMinor(20_000)).toBeCloseTo(
      2 * typicalRentMinor(10_000),
      -1,
    );
    expect(typicalRentMinor(10_000)).not.toBe(typicalRentMinor(11_000));
  });

  it("opens the fair rents on hours of the world's own pay, so worlds on different pay open on different rents", () => {
    const [a, b] = twoWorlds();
    const rowA = hudRentRowFor("anywhere" as never, a, STARTED_AT);
    const rowB = hudRentRowFor("anywhere" as never, b, STARTED_AT);
    const payA = worldOpeningScale(a, STARTED_AT).hourlyEarnings;
    const payB = worldOpeningScale(b, STARTED_AT).hourlyEarnings;
    expect(rowA.rents[2]).toBe(
      Math.round(parameters.housingFairRentTwoBedroomPayHours.value * payA),
    );
    expect(rowB.rents[2]).toBe(
      Math.round(parameters.housingFairRentTwoBedroomPayHours.value * payB),
    );
    expect(rowA.rents[2]).not.toBe(rowB.rents[2]);
    // More bedrooms cost more, and the low-income limit sits above the very-low one.
    for (const row of [rowA, rowB]) {
      for (let i = 1; i < row.rents.length; i += 1)
        expect(row.rents[i]!).toBeGreaterThan(row.rents[i - 1]!);
      expect(row.low4).toBeGreaterThan(row.veryLow4);
    }
    // The same seed opens on the same row again.
    expect(hudRentRowFor("anywhere" as never, a, STARTED_AT)).toEqual(rowA);
  });

  it("reads owning by age from the nation's relationship, rising with age", () => {
    const points = ownerShareByAge.points as { age: number; share: number }[];
    for (const point of points)
      expect(ownerShareAtAge(point.age)).toBeCloseTo(point.share, 9);
    const first = points[0]!;
    const last = points.at(-1)!;
    expect(ownerShareAtAge(first.age - 10)).toBeCloseTo(first.share, 9);
    expect(ownerShareAtAge(last.age + 10)).toBeCloseTo(last.share, 9);
    for (let age = 18; age < 95; age += 1)
      expect(ownerShareAtAge(age + 1)).toBeGreaterThanOrEqual(
        ownerShareAtAge(age),
      );
  });
});
