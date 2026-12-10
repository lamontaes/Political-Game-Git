/** Opening mortgages come from each household's own money: when it bought, whether it still owes, the rate then. */
import { describe, expect, it } from "vitest";
import { DEFAULT_DATA } from "../../../src/core2/data";
import {
  boughtYearOf,
  openingMortgages,
} from "../../../src/core2/housing-mortgages";
import { HOUSING_PARAMETERS } from "../../../src/core2/modules/housing";
import { MACRO_PARAMETERS } from "../../../src/core2/modules/macro";
import { makeIsoDate } from "../../../src/core2/kernel/dates";

const p = (key: string) =>
  (HOUSING_PARAMETERS[key] ??
    MACRO_PARAMETERS[key] ??
    DEFAULT_DATA.parameters[key])!.value;
const source = {
  tag: "ESTIMATED" as const,
  asOf: "2026-01-01",
  citation: "Fixture.",
  estimatedFrom: "Fixture.",
};

describe("opening mortgages", () => {
  it("younger owners owe more often than the oldest; balances are below the price and payments fit a 30-year loan", () => {
    const owners = Array.from({ length: 200 }, (_, i) => ({
      id: `household:${String(i).padStart(3, "0")}`,
      counted: i % 2 === 0,
      memberIds: [`person:${i}`],
      payerIds: i % 2 === 0 ? [] : [`person:${i}`],
      oldest: 1940 + Math.floor(i / 4),
      liquidMinor: i * 1_000,
      incomeMinor: 20_000,
      valueMinor: 30_000_000,
    }));
    const out = openingMortgages({
      owners,
      startedAt: makeIsoDate("2026-01-01"),
      dueAt: makeIsoDate("2026-02-01"),
      bankId: "organization:bank:fixture",
      bankRoomMinor: Number.POSITIVE_INFINITY,
      usps: "NJ",
      seed: "fixture-seed",
      account: { accountId: "residents:fixture", placeId: "place:fixture" },
      placeId: "place:fixture",
      p,
      source,
    });
    const owes = new Set(out.terms.map((row) => row.householdId));
    const share = (from: number, to: number) => {
      const band = owners.filter(
        (row) => row.oldest >= from && row.oldest < to,
      );
      return band.filter((row) => owes.has(row.id)).length / band.length;
    };
    // Born 1980-1989 (36-45) owe far more often than born 1940-1950 (75+).
    expect(share(1980, 1990)).toBeGreaterThan(share(1940, 1951) + 0.3);
    for (const row of out.terms) {
      expect(row.balanceMinor).toBeLessThanOrEqual(row.originalMinor);
      expect(row.monthsLeft).toBeGreaterThan(0);
      expect(row.monthsLeft).toBeLessThanOrEqual(360);
      expect(row.rate).toBeGreaterThan(0.02);
      expect(row.rate).toBeLessThan(0.2);
    }
    // Full households get a standing bill; counted ones share one flow per place.
    expect(out.contracts.length).toBeGreaterThan(0);
    expect(out.flows).toHaveLength(1);
    expect(out.flows[0]!.amountMinor).toBe(
      out.terms
        .filter((row) => Number(row.householdId.slice(-3)) % 2 === 0)
        .reduce((n, row) => n + row.paymentMinor, 0),
    );
  });

  it("dates each purchase by the household's own pay and lets an owner whose cash covers the balance owe nothing", () => {
    const owner = { oldest: 1980, valueMinor: 30_000_000, incomeMinor: 20_000 };
    const adult = owner.oldest + p("housingOwnerMinimumAge");
    const bought = boughtYearOf(owner, 2026, p);
    expect(bought).toBeGreaterThanOrEqual(adult);
    expect(bought).toBeLessThanOrEqual(2025);
    // More pay covers the down payment sooner; less pay later (never past the year before the opening).
    expect(
      boughtYearOf({ ...owner, incomeMinor: 40_000 }, 2026, p),
    ).toBeLessThan(bought);
    expect(
      boughtYearOf({ ...owner, incomeMinor: 10_000 }, 2026, p),
    ).toBeGreaterThan(bought);
    expect(boughtYearOf({ ...owner, incomeMinor: 0 }, 2026, p)).toBe(2025);
    const run = (liquidMinor: number) =>
      openingMortgages({
        owners: [
          {
            id: "household:one",
            counted: false,
            memberIds: ["person:one"],
            payerIds: ["person:one"],
            liquidMinor,
            ...owner,
          },
        ],
        startedAt: makeIsoDate("2026-01-01"),
        dueAt: makeIsoDate("2026-02-01"),
        bankId: "organization:bank:fixture",
        bankRoomMinor: Number.POSITIVE_INFINITY,
        usps: "NJ",
        seed: "fixture-seed",
        placeId: "place:fixture",
        p,
        source,
      });
    const owing = run(0);
    expect(owing.boughtYears["household:one"]).toBe(bought);
    expect(owing.terms).toHaveLength(1);
    // The same owner holding cash past the balance has paid it off.
    expect(run(owing.terms[0]!.balanceMinor).terms).toHaveLength(0);
  });
});
