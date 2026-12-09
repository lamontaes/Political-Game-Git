/**
 * The cause of a death follows the person's own record and the fitted age
 * shapes, and the shares land near the published deaths by cause and age.
 * The published table lives here only, as the band check: the game reads the
 * fitted strengths in src/core2/data/health/death-causes.json.
 */
import { describe, expect, it } from "vitest";
import {
  baseCauseShares,
  OTHER_CAUSE,
  OVERDOSE_CAUSE,
  ownCauseShares,
} from "../../../src/core2/death-cause";
import { ssa2023AnnualProbability } from "../../../src/core2/health-mortality-table";
import published from "./death-causes-published.json" with { type: "json" };

interface Band {
  readonly min: number;
  readonly max: number;
  readonly deaths?: number;
  readonly ratePer100000?: number;
}
const LAST_AGE = 110;
const q = (age: number) =>
  (Number(ssa2023AnnualProbability(age, "male")) +
    Number(ssa2023AnnualProbability(age, "female"))) /
  2;
// Survivorship weights the ages inside a band, as the fit did.
const alive: number[] = [1];
for (let age = 1; age < LAST_AGE; age += 1)
  alive.push(alive[age - 1]! * (1 - q(age - 1)));
const allBands = published.allDeaths.bands as readonly Band[];
function deathsIn(min: number, max: number): number {
  let total = 0;
  for (const band of allBands) {
    const overlap = Math.min(max, band.max) - Math.max(min, band.min);
    if (overlap > 0)
      total += (band.deaths ?? 0) * (overlap / (band.max - band.min));
  }
  return total;
}
/** A cause's band share of deaths in the model: survivor-weighted deaths of the cause over all deaths. */
function modelShare(cause: string, min: number, max: number): number {
  let own = 0;
  let all = 0;
  for (let age = min; age < Math.min(max, LAST_AGE); age += 1) {
    own += alive[age]! * q(age) * baseCauseShares(age)[cause]!;
    all += alive[age]! * q(age);
  }
  return own / all;
}
function modelRate(cause: string, min: number, max: number): number {
  let own = 0;
  let people = 0;
  for (let age = min; age < Math.min(max, LAST_AGE); age += 1) {
    own += alive[age]! * q(age) * baseCauseShares(age)[cause]!;
    people += alive[age]!;
  }
  return own / people;
}
const WITHIN = 0.3;

describe("death causes from the person's record and fitted shapes", () => {
  it("lands each cause's age bands within 30% of the published deaths", () => {
    for (const cause of published.causes) {
      const bands = cause.bands as readonly Band[];
      const total = bands.reduce((n, band) => n + (band.deaths ?? 0), 0);
      const scale =
        "scaleToTotal" in cause && cause.scaleToTotal
          ? cause.scaleToTotal / total
          : 1;
      for (const band of bands) {
        if (cause.method === "rate") {
          const target = band.ratePer100000! / 100_000;
          const got = modelRate(cause.id, band.min, band.max);
          expect(
            Math.abs(got / target - 1),
            `${cause.id} ${band.min}`,
          ).toBeLessThan(WITHIN);
        } else if (band.deaths) {
          const target = (band.deaths * scale) / deathsIn(band.min, band.max);
          const got = modelShare(cause.id, band.min, band.max);
          expect(
            Math.abs(got / target - 1),
            `${cause.id} ${band.min}`,
          ).toBeLessThan(WITHIN);
        } else {
          expect(modelShare(cause.id, band.min, band.max)).toBeLessThan(0.01);
        }
      }
    }
  });

  it("gives an overdose only to a person whose record holds the condition", () => {
    for (const age of [20, 35, 50]) {
      const none = ownCauseShares(age, false);
      const holds = ownCauseShares(age, true);
      expect(none[OVERDOSE_CAUSE]).toBe(0);
      expect(holds[OVERDOSE_CAUSE]!).toBeGreaterThan(
        baseCauseShares(age)[OVERDOSE_CAUSE]!,
      );
      // The other causes keep their hazards, squeezed only where the holder's overdose crowds them; the rest is other.
      expect(holds["motor-vehicle"]!).toBeLessThanOrEqual(
        none["motor-vehicle"]! + 1e-12,
      );
      expect(holds["motor-vehicle"]!).toBeGreaterThan(0);
      for (const shares of [none, holds])
        expect(
          Object.values(shares).reduce((n, share) => n + share, 0),
        ).toBeCloseTo(1, 12);
      expect(none[OTHER_CAUSE]!).toBeGreaterThan(holds[OTHER_CAUSE]!);
    }
  });

  it("moves smoothly with age, no cliff at a band edge", () => {
    for (const cause of published.causes)
      for (let age = 11; age < 100; age += 1) {
        const before = baseCauseShares(age - 1)[cause.id]!;
        const now = baseCauseShares(age)[cause.id]!;
        expect(Math.abs(now - before)).toBeLessThan(0.05);
      }
  });
});
