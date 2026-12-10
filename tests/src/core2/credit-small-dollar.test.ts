/**
 * The small-dollar lender and the law that opens it: in a drawn world, every
 * place whose own century left no cap on consumer loan rates has a lender at
 * the product's typical rate (an estimate), and every place whose century
 * enacted the cap has none. No real state's law or rate is read.
 */
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import table from "../../../src/core2/data/credit/small-dollar.json";
import {
  CREDIT_PARAMETERS,
  smallDollarTerms,
} from "../../../src/core2/modules/credit";
import { centuryLaw } from "../../../src/core2/modules/elections";
import { placeStateKeys } from "../../../src/core2/places";

describe("the small-dollar lender table", () => {
  it("has a lender exactly where the world's own century left consumer loan rates uncapped", () => {
    const { seed, state: drawn } = drawPlace(
      "credit-small-dollar",
      "small-dollar lender by the century's law",
    );
    expect(placeStateKeys()).toContain(drawn);
    for (const state of placeStateKeys()) {
      const terms = smallDollarTerms(seed, state);
      if (centuryLaw(seed, state, table.question)?.value === 1) {
        expect(terms, `${state} caps the rate (seed ${seed})`).toBeUndefined();
        continue;
      }
      expect(terms, `${state} (seed ${seed})`).toBeDefined();
      expect(terms!.annualRate, state).toBe(
        CREDIT_PARAMETERS.smallDollarFallbackApr!.value,
      );
      expect(terms!.source, state).toBe("fallback");
      expect(terms!.tag, state).toBe("ESTIMATED");
    }
    expect(smallDollarTerms(seed, undefined)).toBeUndefined();
  });

  it("carries a tag, a citation and a spread on every number it reads", () => {
    for (const [key, row] of Object.entries(CREDIT_PARAMETERS)) {
      if (!key.startsWith("smallDollar")) continue;
      expect(row.citation.length, key).toBeGreaterThan(40);
      expect(["SOURCED", "ESTIMATED", "TUNABLE"], key).toContain(row.tag);
      expect(row.spread, key).toBeDefined();
    }
  });
});
