/**
 * Each kept outcome opens at what the world makes it (owner, Dec 7: "no real
 * figures in my game. Every number comes from the world's own simulation"):
 * an engine's own record where one is kept, an index of 100 at the place's
 * own opening where none is, or zero for a level that counts only what its
 * causes add. No published level is a value the world plays, except the few
 * rates an engine still starts from (SG-WEB-absolute-rates-await-engines),
 * which every one of the 56 places has.
 */
import { describe, expect, it } from "vitest";
import awaited from "../../../data/research/outcome-web/place-outcome-bases-2024.json" with { type: "json" };
import local from "../../../src/core2/data/outcome-web/outcome-web.json" with { type: "json" };
import {
  KEPT_OUTCOMES,
  awaitedRateOf,
  openingOf,
  scaleOf,
  standsIn,
} from "../../../src/core2/outcome-web-model";
import { placeStateKeys } from "../../../src/core2/places";

const OPENINGS = new Set([
  "engine",
  "own-record",
  "homeless-per-10k",
  "renter-share",
  "labor-group",
  "median-hourly",
  "index",
  "zero",
  "awaited",
]);

describe("each kept outcome's opening level", () => {
  it("names how the world makes it, and carries no number of its own", () => {
    expect(KEPT_OUTCOMES.length).toBeGreaterThan(0);
    for (const measure of KEPT_OUTCOMES) {
      const opening = openingOf(measure);
      expect(OPENINGS.has(String(opening)), measure).toBe(true);
      const row = (local.keptOutcomes as Record<string, object>)[measure]!;
      for (const key of ["national", "places", "value", "source"])
        expect(key in row, `${measure} ${key}`).toBe(false);
      if (opening === "index") expect(scaleOf(measure), measure).toBe("index");
      // A stand-in names the published measure it stands for, as words only.
      if (standsIn(measure)) expect(opening, measure).not.toBe("awaited");
      if (opening === "zero") expect(scaleOf(measure), measure).toBe("level");
    }
  });
  it("keeps a published rate only for the outcomes an engine still starts from, in all 56 places", () => {
    const keys = placeStateKeys();
    expect(keys).toHaveLength(56);
    const kept = KEPT_OUTCOMES.filter((m) => openingOf(m) === "awaited");
    expect(kept.sort()).toEqual(Object.keys(awaited.measures).sort());
    for (const measure of kept)
      for (const key of keys) {
        const rate = awaitedRateOf(measure, key);
        expect(rate.value, `${measure} ${key}`).toBeGreaterThan(0);
        expect(Number.isFinite(rate.value), `${measure} ${key}`).toBe(true);
      }
    for (const measure of KEPT_OUTCOMES.filter(
      (m) => openingOf(m) !== "awaited",
    ))
      expect(() => awaitedRateOf(measure, keys[0]!), measure).toThrow();
  });
});
