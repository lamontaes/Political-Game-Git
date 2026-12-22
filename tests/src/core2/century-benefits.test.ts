/**
 * The payroll taxes and benefits a world opens with are its own (owner, Dec 7, 2026: "No real
 * figures in my game"; "It's all simulated by the game"): the Social Security, Medicare and
 * unemployment tax rates and the SSI federal benefit rate are what its century of sessions set,
 * with wage bases in its own pay; the Medicaid match follows each state's own pay per resident
 * against the nation's; the SNAP maximum follows the world's own food prices. A drawn place
 * (skill drawn-place-tests); each assertion names the place and seed.
 */
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import { centuryAmount } from "../../../src/core2/electorate-century";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  lawChainForPlace,
  openingAmountRows,
  startingLawRows,
} from "../../../src/core2/laws-starting";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import centuryAmounts from "../../../src/core2/data/laws/century-amounts.json" with { type: "json" };
import "../../../src/core2/modules/laws";

const RUN = `century-benefits:${Date.now()}`;
const SHAPES = (
  centuryAmounts as unknown as {
    payrollAndBenefitShapes: {
      medicaidMatch: Record<"floor" | "ceiling", { value: number }>;
      snapMaximum: { notCovered: { places: string[] } };
    };
  }
).payrollAndBenefitShapes;

describe("a world's payroll taxes and benefits are its own", () => {
  it("opens each from the century or from the world's first day, at a drawn place", () => {
    const start = gameStartDate();
    const place = drawPlace(RUN, "century-benefits");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    setCenturyOpening(place.seed, start);
    const chain = lawChainForPlace(place.key);
    const rows = startingLawRows(chain, place.seed, start);
    const of = (series: string) => rows.filter((r) => r.series === series);
    // The nation's rates and the SSI rate: one row each, naming the century's record.
    for (const [series, amount] of [
      ["social-security-tax", "social-security-tax-rate"],
      ["medicare-tax", "medicare-tax-rate"],
      ["federal-unemployment-tax", "federal-unemployment-tax-rate"],
      ["ssi-federal-benefit-rate", "ssi-federal-benefit-rate"],
    ] as const) {
      const set = centuryAmount(place.seed, "US", amount);
      const found = of(series);
      if (!set || set.share === 0) {
        expect(found, `${where}: ${series}`).toHaveLength(0);
        continue;
      }
      expect(found, `${where}: ${series}`).toHaveLength(1);
      expect(found[0]!.level).toBe("federal");
      expect(found[0]!.terms?.centuryRecordIds, `${where}: ${series}`).toEqual([
        set.id,
      ]);
      expect(found[0]!.effectiveDate <= start).toBe(true);
    }
    const social = of("social-security-tax")[0];
    if (social)
      expect(social.terms?.indexed, where).toMatchObject({
        dollarYear: Number(start.slice(0, 4)),
        wageBase: "wages",
      });
    const futa = of("federal-unemployment-tax")[0];
    if (futa)
      expect(futa.value, where).toBeCloseTo(
        Number(futa.terms?.grossRate) - Number(futa.terms?.stateCredit),
        2,
      );
    // The state's unemployment tax stands only beside an unemployment program its century left.
    const state = chain.stateKey;
    const program = of("unemployment-insurance").some(
      (r) => r.jurisdiction === state,
    );
    const stateTax = of("state-unemployment-tax");
    if (!program) expect(stateTax, where).toHaveLength(0);
    for (const row of stateTax) {
      expect(row.jurisdiction).toBe(state);
      expect(row.terms?.wageBase, where).toBe(futa?.terms?.wageBase);
    }
    // SNAP: every size is the same world's food plan, larger households get more.
    const snap = of("snap-maximum");
    if (SHAPES.snapMaximum.notCovered.places.includes(state))
      expect(snap, where).toHaveLength(0);
    else {
      expect(snap, where).toHaveLength(1);
      const sizes = snap[0]!.terms?.byHouseholdSize as Record<string, number>;
      expect(snap[0]!.value).toBe(sizes["1"]);
      for (let n = 2; n <= 8; n += 1)
        expect(sizes[String(n)]!, where).toBeGreaterThan(sizes[String(n - 1)]!);
    }
  });

  it("opens every state and territory with its own Medicaid match, between the floor and the ceiling, in a drawn world", () => {
    const start = gameStartDate();
    const place = drawPlace(`${RUN}:match`, "century-benefits");
    setCenturyOpening(place.seed, start);
    const { floor, ceiling } = SHAPES.medicaidMatch;
    const matches = corePlaceStateIdentities().map((s) => {
      const row = openingAmountRows(place.seed, s.jurisdictionKey, start).find(
        (r) => r.series === "medicaid-match",
      );
      return { key: s.jurisdictionKey, value: row?.value ?? null };
    });
    const where = `seed ${place.seed}`;
    for (const m of matches) {
      expect(m.value, `${where}: ${m.key}`).not.toBeNull();
      expect(m.value!, `${where}: ${m.key}`).toBeGreaterThanOrEqual(
        floor.value * 100,
      );
      expect(m.value!, `${where}: ${m.key}`).toBeLessThanOrEqual(
        ceiling.value * 100,
      );
    }
    // The world's own pay decides who is poorer, so the matches differ from place to place.
    expect(new Set(matches.map((m) => m.value)).size, where).toBeGreaterThan(5);
  });
});
