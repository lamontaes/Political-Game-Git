/** Prices a law sets for a place: households' spending moves through the ledger to the law's payee or back from outside. */
import { describe, expect, it } from "vitest";
import goods from "../../../src/core2/data/prices/goods.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import {
  PLACE_PRICES_MODULE,
  adjustPrice,
  businessEnergyCostYear,
  energyPriceRule,
  monthlyChange,
  useFactor,
  worldGoods,
  setPlacePrice,
} from "../../../src/core2/modules/place-prices";
import { worldCoreData } from "../../../src/core2/modules/world";
import {
  dollarsOfPriceUnits,
  worldOpeningScale,
} from "../../../src/core2/world-opening-scale";
import { worldMonthlyHouseholdLivingCosts } from "../../../src/core2/reference/living-costs-data";
import { coreAPI } from "../../../src/core2/state";
import { collapseToTwoLevels } from "../../../src/core2/residents";
import type { CoreInput, Source } from "../../../src/core2/types";

const start = "2021-01-01",
  place = "place:prices-fixture",
  utility = "organization:utility",
  outside = "organization:outside";
const src: Source = {
  tag: "ESTIMATED",
  asOf: start,
  citation: "Technical fixture records.",
  estimatedFrom: "Prices fixture only.",
};
function input(): CoreInput {
  const people = ["worker", "retiree"];
  return {
    seed: "prices-fixture",
    startedAt: start,
    people: people.map((id) => ({
      id,
      givenName: id,
      familyName: "Fixture",
      birthDate: "1960-01-01",
      placeId: place,
      householdId: `household:${id}`,
      tier: "monthly",
      traits: {},
      liquidMinor: 5_000_000,
      livingCostDailyMinor: 0,
      source: src,
      familyIds: [],
      knownIds: [],
      ...(id === "worker" ? { jobId: "job:worker" } : {}),
    })),
    households: people.map((id) => ({
      id: `household:${id}`,
      placeId: place,
      memberIds: [id],
      source: src,
    })),
    jobs: [
      {
        id: "job:worker",
        personId: "worker",
        organizationId: utility,
        title: "Lineworker",
        wageDailyMinor: 25_000,
        hoursDaily: 8,
        source: src,
      },
    ],
    organizations: [
      {
        id: utility,
        placeId: place,
        name: "Utility",
        kind: "employer",
        liquidMinor: 0,
        source: src,
      },
      {
        id: outside,
        placeId: place,
        name: "Outside the town",
        kind: "outside",
        liquidMinor: 0,
        outsideFlow: src,
        source: src,
      },
    ],
    focusPersonIds: [],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
  } as CoreInput;
}

describe("prices a law sets", () => {
  it("charges the same consumption total when unequal-income households are counted", () => {
    const base = input();
    const fixture: CoreInput = {
      ...base,
      playerId: "worker",
      focusPersonIds: ["worker"],
      people: [
        ...base.people,
        {
          ...base.people[0]!,
          id: "high-earner",
          householdId: "household:high-earner",
          jobId: "job:high-earner",
        },
      ],
      households: [
        ...base.households,
        {
          ...base.households[0]!,
          id: "household:high-earner",
          memberIds: ["high-earner"],
        },
      ],
      jobs: [
        ...base.jobs,
        {
          ...base.jobs[0]!,
          id: "job:high-earner",
          personId: "high-earner",
          wageDailyMinor: 100_000,
        },
      ],
    };
    const run = (counted: boolean) => {
      const core = createLifeCore(
        counted ? collapseToTwoLevels(fixture) : fixture,
        {
          data: worldCoreData(),
          modules: [PLACE_PRICES_MODULE],
        },
      );
      const api = coreAPI(core);
      advanceCore(core, "2021-01-02");
      adjustPrice(api, {
        placeId: place,
        good: "electricity",
        share: 0.1,
        payeeId: utility,
        cause: "fixture-electricity",
        source: src,
      });
      advanceCore(core, "2021-02-04");
      expect(core.cashJournal.totals.grossDebitMinor).toBe(
        core.cashJournal.totals.grossCreditMinor,
      );
      return core.organizations.get(utility)!.liquidMinor;
    };
    expect(run(true)).toBe(run(false));
  });
  it("a dearer electricity price moves each household's extra spending to the utility; fare-free transit refunds riders' fares from outside", () => {
    const core = createLifeCore(input(), {
        data: worldCoreData(),
        modules: [PLACE_PRICES_MODULE],
      }),
      api = coreAPI(core);
    advanceCore(core, "2021-01-02");
    adjustPrice(api, {
      placeId: place,
      good: "electricity",
      share: 0.1,
      payeeId: utility,
      cause: "clean-electricity-standard",
      source: src,
    });
    setPlacePrice(api, {
      placeId: place,
      good: "transit-fare",
      priceMinor: 0,
      cause: "fare-free-transit",
      source: src,
    });
    const before = core.people.get("retiree")!.liquidMinor;
    advanceCore(core, "2021-02-04");
    // The retiree has no pay: they spend as the lowest income group does.
    const floor = api.parameter("pricesIncomeFloorShare");
    // One retired adult, no worker: the household's own use scales the pay's.
    const alone = { persons: 1, adults: 1, workers: 0 };
    const power = (good: "electricity" | "transit-fare") =>
      floor ** api.parameter(goods.goods[good].elasticityParameter) *
      useFactor(api, good, good === "electricity" ? "share" : "price", alone);
    const electricity = monthlyChange(
      { good: "electricity", kind: "share", value: 0.1 },
      power("electricity"),
      1,
      worldGoods(core.seed, core.startedAt).goods,
    );
    const fare = monthlyChange(
      { good: "transit-fare", kind: "price", value: 0 },
      power("transit-fare"),
      1,
      worldGoods(core.seed, core.startedAt).goods,
    );
    expect(electricity.payMinor).toBeGreaterThan(0);
    expect(fare.refundMinor).toBeGreaterThan(0);
    expect(core.people.get("retiree")!.liquidMinor - before).toBe(
      Math.round(fare.refundMinor) - Math.round(electricity.payMinor),
    );
    // The worker earns more and spends more on electricity than the retiree.
    expect(core.organizations.get(utility)!.liquidMinor).toBeGreaterThan(
      2 * Math.round(electricity.payMinor),
    );
    const flows = core.cashJournal.externalFlowsByOwner.get(outside);
    expect(flows?.netMinor).toBeLessThan(0);
  });
  it("a law that prices energy costs a business its energy share of the price change, and other laws set no energy price", () => {
    const core = createLifeCore(input(), {
        data: worldCoreData(),
        modules: [PLACE_PRICES_MODULE],
      }),
      api = coreAPI(core);
    const q =
      "us-policy-positions:environment-energy.clean-electricity-standard";
    const small = businessEnergyCostYear(api, q, 1_000_000)!;
    const large = businessEnergyCostYear(api, q, 2_000_000)!;
    expect(small).toBeGreaterThan(0);
    expect(large).toBe(2 * small);
    expect(
      businessEnergyCostYear(
        api,
        "us-policy-positions:environment-energy.bottle-deposit",
        1_000_000,
      ),
    ).toBeNull();
  });
  it("a business's year energy cost is its energy share of the one price rule the monthly settlement charges", () => {
    const core = createLifeCore(input(), {
        data: worldCoreData(),
        modules: [PLACE_PRICES_MODULE],
      }),
      api = coreAPI(core);
    const costs = 1_234_567;
    for (const [question, good, share] of [
      [
        "us-policy-positions:environment-energy.clean-electricity-standard",
        "electricity",
        "pricesBusinessElectricityShare",
      ],
      [
        "us-policy-positions:environment-energy.price-carbon",
        "fuel",
        "pricesBusinessFuelShare",
      ],
    ] as const) {
      const rule = energyPriceRule(api, question);
      expect(rule, question).toMatchObject({ good, kind: "share" });
      // The year cost is the settlement's arithmetic on that rule's value:
      // other costs times the business share of the good times the change,
      // and twelve months of the monthly charge add up to it.
      const year = businessEnergyCostYear(api, question, costs)!;
      const monthly = (costs * api.parameter(share) * rule!.value) / 12;
      expect(year, question).toBe(Math.round(monthly * 12));
    }
    expect(
      energyPriceRule(
        api,
        "us-policy-positions:environment-energy.bottle-deposit",
      ),
    ).toBeNull();
  });
});

describe("what households use comes from the world's own pay and prices", () => {
  it("trips, miles, broadband, drinks and vehicles are what a world's pay buys at its prices", () => {
    // Two worlds that opened on different histories: each one's use is its
    // own budget in hours of its pay over its own price of a unit.
    for (const seed of ["goods-use-a", "goods-use-b"]) {
      const scale = worldOpeningScale(seed, start);
      const real = scale.hourlyEarnings / dollarsOfPriceUnits(1, seed, start);
      const w = worldGoods(seed, start).goods;
      const g = goods.goods;
      expect(w["transit-fare"].tripsPerHouseholdYear, seed).toBeCloseTo(
        (g["transit-fare"].farePayHoursPerHouseholdYear * real) /
          g["transit-fare"].farePerTripPriceUnits,
      );
      expect(w["vehicle-miles"].milesPerHouseholdYear, seed).toBeCloseTo(
        (g["vehicle-miles"].drivingPayHoursPerHouseholdYear * real) /
          g["vehicle-miles"].costPerMilePriceUnits,
      );
      expect(w.broadband.subscriptionShare, seed).toBeCloseTo(
        Math.min(
          1,
          (g.broadband.spendPayHoursPerMonth * real) /
            g.broadband.monthlyPricePriceUnits,
        ),
      );
      expect(w["beverage-container"].perPersonYear, seed).toBeCloseTo(
        (g["beverage-container"].beveragePayHoursPerPersonYear * real) /
          g["beverage-container"].containerPriceUnits,
      );
      expect(w["vehicle-repair"].vehiclesPerHousehold, seed).toBeCloseTo(
        w["vehicle-miles"].milesPerHouseholdYear /
          g["vehicle-repair"].milesPerVehicle,
      );
    }
    // A world whose pay buys more drives more miles: pay outran prices between
    // these two openings (worlds that open on one day differ in both alike).
    const real = (opens: string) =>
      worldOpeningScale("goods-use-a", opens).hourlyEarnings /
      dollarsOfPriceUnits(1, "goods-use-a", opens);
    const miles = (opens: string) =>
      worldGoods("goods-use-a", opens).goods["vehicle-miles"]
        .milesPerHouseholdYear;
    expect(real(gameStartDate())).toBeGreaterThan(real(start));
    expect(miles(gameStartDate())).toBeGreaterThan(miles(start));
  });
});

describe("an hour of pay buys on a world's first day what it bought when prices were measured", () => {
  // The day every game opens on, which the scale between the two indexes was set for.
  const opens = gameStartDate();
  it("a fare and a month of broadband cost the hours of work they did in the survey month", () => {
    // July 2024: a price index of 313.569 over average hourly earnings of $35.07.
    const surveyHoursPerPoint = 313.569 / 35.07;
    for (const seed of ["goods-use-a", "goods-use-b"]) {
      const pay = worldOpeningScale(seed, opens).hourlyEarnings;
      const w = worldGoods(seed, opens).goods;
      const g = goods.goods;
      const hours = (minor: number) => minor / 100 / pay;
      expect(hours(w["transit-fare"].farePerTripMinor), seed).toBeCloseTo(
        g["transit-fare"].farePerTripPriceUnits * surveyHoursPerPoint,
        2,
      );
      expect(hours(w.broadband.monthlyPriceMinor), seed).toBeCloseTo(
        g.broadband.monthlyPricePriceUnits * surveyHoursPerPoint,
        2,
      );
    }
  });

  it("a family of four's everyday month is less than one worker's average pay", () => {
    for (const seed of ["goods-use-a", "goods-use-b"]) {
      const scale = worldOpeningScale(seed, opens);
      expect(
        worldMonthlyHouseholdLivingCosts(seed, opens, 4).monthlyMinor / 100,
        seed,
      ).toBeLessThan((scale.hourlyEarnings * scale.hoursPerYear) / 12);
    }
  });
});
