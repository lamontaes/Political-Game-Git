// @vitest-environment node
/**
 * How often a world's people move comes from the world (owner, Dec 7, 2026:
 * "no real figures in my game. Every number comes from the world's own
 * simulation, run from 1925. Real data was only calibration for the math,
 * never a value the game plays."). The moving rule is the world's base
 * propensity times how strongly age weighs (world-base-rates.ts); no state's
 * or place's published rate is read. Where the country tier runs, each
 * state's leaving sits off that base by its own figures in this world: a
 * state whose world opens with more of its people out of work loses more of
 * them from the first month. The world's seed and the state are drawn each
 * run and printed; set COUNTRY_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countryLaw, startingLawReader } from "../../../src/core2/country-law";
import {
  countryFlows,
  countryRules,
  openCountry,
} from "../../../src/core2/country-model";
import {
  countryOpening,
  type StateOpeningFigures,
} from "../../../src/core2/country-opening";
import { gameStartDate } from "../../../src/core2/game-start";
import { historyMonths } from "../../../src/core2/macro-model";
import { macroCoreData } from "../../../src/core2/modules/macro";
import {
  openingRegionMonths,
  REGION_STATES,
  stateFigures,
} from "../../../src/core2/regional-model";
import {
  MOVING_AGE_BANDS,
  movingBandOf,
  movingRateAt,
  movingRateOfBand,
} from "../../../src/core2/world-base-rates";
import moveRows from "../../../src/core2/data/moves/parameters.json" with { type: "json" };

const ROWS = moveRows as unknown as Record<string, { value: number }>;
const seed = process.env.COUNTRY_SEED ?? randomBytes(6).toString("hex");

describe("the world's own moving rule", () => {
  it("is the world's base propensity times the age's weight, with the young moving most", () => {
    for (const kind of ["leaving", "within"] as const) {
      const label = kind === "leaving" ? "Leaving" : "Within";
      const rates = MOVING_AGE_BANDS.map((band) =>
        movingRateOfBand(kind, band),
      );
      const peak = Math.max(...rates);
      // The peak band carries the base itself: its weight is one.
      expect(peak, kind).toBeCloseTo(ROWS[`moves${label}PeakPerYear`]!.value);
      // Age weighs: the youngest adults move far more than the middle-aged and old.
      const at = (age: number) => movingRateAt(kind, age);
      expect(at(22), kind).toBeGreaterThan(at(32));
      expect(at(32), kind).toBeGreaterThan(at(52));
      expect(at(22), kind).toBeGreaterThan(2 * at(62));
    }
    expect(movingBandOf(17)).toBeNull();
    expect(movingRateAt("leaving", 17)).toBe(0);
    expect(movingBandOf(101)).toBe("75+");
  });

  it("reads no published mover table anywhere in play", () => {
    for (const file of [
      "world-base-rates.ts",
      "modules/moves.ts",
      "opening-tenure.ts",
      "population.ts",
      "country-opening.ts",
      "country-law.ts",
      "past-moves.ts",
    ])
      expect(
        readFileSync(
          new URL(`../../../src/core2/${file}`, import.meta.url),
          "utf8",
        ),
        file,
      ).not.toMatch(/data\/research\/migration/);
  });

  describe("where the country tier runs, each state's leaving follows its own figures in this world", () => {
    const rows = macroCoreData().parameters;
    const p = (key: string) => {
      const row = rows[key];
      if (!row) throw new Error(`Untagged numeric parameter: ${key}`);
      return row.value;
    };
    const rules = countryRules(p);
    const start = gameStartDate();
    const national = historyMonths(start, seed, p).at(-1)!;
    const regionMonths = openingRegionMonths(national, start, seed, p);
    const read = startingLawReader(seed, start);
    const own = (fips: string): StateOpeningFigures => {
      const row = stateFigures(regionMonths, fips);
      return {
        unemploymentPct: row.unemploymentPct,
        hourlyPay: row.hourlyEarnings,
        priceLevelPct: row.priceLevelPct,
      };
    };
    const fipsList = Object.keys(REGION_STATES).sort();
    const fips =
      fipsList[Number.parseInt(seed.slice(0, 6), 16) % fipsList.length]!;
    const usps = REGION_STATES[fips]!.usps;
    const where = `seed ${seed}, state ${usps}`;
    /** The drawn state's share of each adult band leaving in the first month, with its figures as given. */
    const leaving = (figures: (fips: string) => StateOpeningFigures) => {
      const opening = countryOpening(
        figures,
        {
          unemploymentPct: national.unemploymentPct,
          policyRatePct: national.policyRatePct,
          expectedInflationPct: national.inflationPct,
          payrollJobsThousands: national.payrollJobsThousands,
        },
        p,
        read,
      );
      const law = countryLaw(read, p, start);
      const tier = openCountry(opening, law, rules);
      const index = tier.states.findIndex((row) => row.usps === usps);
      return countryFlows(tier, law, rules)[index]!.leavingByBand;
    };

    it("a state whose world opens with more of its people out of work loses more of them, and one with fewer loses fewer", () => {
      const base = leaving(own);
      const worse = leaving((f) =>
        f === fips
          ? { ...own(f), unemploymentPct: own(f).unemploymentPct + 3 }
          : own(f),
      );
      const better = leaving((f) =>
        f === fips
          ? {
              ...own(f),
              unemploymentPct: Math.max(0.5, own(f).unemploymentPct - 2),
            }
          : own(f),
      );
      process.stdout.write(
        `world-made leaving: ${where}; first month's share leaving by band ${base.map((v) => v.toFixed(5)).join(", ")}; with 3 more points out of work ${worse.map((v) => v.toFixed(5)).join(", ")}; with fewer ${better.map((v) => v.toFixed(5)).join(", ")}\n`,
      );
      base.forEach((share, band) => {
        expect(share, `${where}: band ${band}`).toBeGreaterThan(0);
        expect(worse[band]!, `${where}: band ${band}`).toBeGreaterThan(share);
        expect(better[band]!, `${where}: band ${band}`).toBeLessThan(share);
      });
    });

    it("a state whose world pays more against its prices loses fewer of its people", () => {
      const base = leaving(own);
      const richer = leaving((f) =>
        f === fips ? { ...own(f), hourlyPay: own(f).hourlyPay * 1.2 } : own(f),
      );
      base.forEach((share, band) =>
        expect(richer[band]!, `${where}: band ${band}`).toBeLessThan(share),
      );
    });
  });
});
