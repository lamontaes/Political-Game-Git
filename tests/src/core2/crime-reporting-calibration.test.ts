/**
 * Who tells the police is each victim's weighing (src/core2/modules/crime.ts,
 * reportShareAt): the harm of the kind against whether the place's police
 * would act. The published shares are checks here, never values the game
 * reads: at the national clearance (FBI, Crime in the United States 2019,
 * table 25) the shares land near BJS Criminal Victimization 2024, table 4,
 * and more police action means more reports.
 */
import { describe, expect, it } from "vitest";
import { reportShareAt } from "../../../src/core2/modules/crime";

const BANDS = [
  { type: "burglary", cleared: 0.141, published: 0.407 },
  { type: "other-property", cleared: 0.184, published: 0.2955 },
  { type: "robbery", cleared: 0.305, published: 0.734 },
  { type: "assault", cleared: 0.523, published: 0.474 },
] as const;

describe("victims report from the police they expect", () => {
  for (const row of BANDS)
    it(`${row.type}: at the national clearance the share told is near the published one`, () => {
      expect(
        Math.abs(reportShareAt(row.type, row.cleared) - row.published),
      ).toBeLessThan(0.02);
    });

  it("a police that clears more is told more, one that clears nothing less", () => {
    for (const row of BANDS) {
      expect(reportShareAt(row.type, 0)).toBeLessThan(
        reportShareAt(row.type, row.cleared),
      );
      expect(reportShareAt(row.type, 1)).toBeGreaterThan(
        reportShareAt(row.type, row.cleared),
      );
    }
  });

  it("a kind counted only from police records is all known to police", () => {
    expect(reportShareAt("vandalism", 0)).toBe(1);
  });
});
