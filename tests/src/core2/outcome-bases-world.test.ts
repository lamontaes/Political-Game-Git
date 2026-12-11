/**
 * Each kept outcome opens at what the world makes it (owner, Dec 7: "no real
 * figures in my game. Every number comes from the world's own simulation"):
 * an engine's own record where one is kept, an index of 100 at the place's
 * own opening where none is, zero for a level that counts only what its
 * causes add, the school engine's own cohort share, or the death-cause
 * engine's own hazard. No published level is a value the world plays.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import local from "../../../src/core2/data/outcome-web/outcome-web.json" with { type: "json" };
import { deathCauseRate } from "../../../src/core2/death-cause";
import {
  KEPT_OUTCOMES,
  keptDeathCauses,
  openingOf,
  scaleOf,
} from "../../../src/core2/outcome-web-model";

const OPENINGS = new Set([
  "engine",
  "own-record",
  "homeless-per-10k",
  "renter-share",
  "labor-group",
  "median-hourly",
  "index",
  "zero",
  "school",
  "death-cause",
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
      if (opening === "zero") expect(scaleOf(measure), measure).toBe("level");
    }
  });
  it("keeps no table of published levels", () => {
    expect(
      existsSync(
        new URL(
          "../../../data/research/outcome-web/place-outcome-bases-2024.json",
          import.meta.url,
        ),
      ),
    ).toBe(false);
  });
  it("opens the youth firearm rates at the death-cause engine's own hazard, firearm deaths above firearm suicides", () => {
    const deaths = "health.youth-firearm-deaths";
    const suicides = "health.youth-firearm-suicide";
    for (const measure of [deaths, suicides]) {
      expect(openingOf(measure), measure).toBe("death-cause");
      expect(keptDeathCauses(measure), measure).not.toBeNull();
      expect(deathCauseRate(measure), measure).toBeGreaterThan(0);
      expect(Number.isFinite(deathCauseRate(measure)), measure).toBe(true);
    }
    expect(deathCauseRate(deaths)).toBeGreaterThan(deathCauseRate(suicides));
    expect(deathCauseRate("school.math-proficient-pct")).toBe(0);
  });
});
