/** The opening's homes belong to the played town, with real values, owners and renters (sim stories, Oct 12, item 16). */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { hudRentRowFor } from "../../../src/core2/hud-rents";
import { withHousing } from "../../../src/core2/modules/housing";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import type { CoreState } from "../../../src/core2/types";

type DrawnPlace = ReturnType<typeof drawPlace>;
import type { CoreInput, Source } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const start = "2026-10-12";
const src: Source = {
  tag: "ESTIMATED",
  asOf: start,
  citation: "Technical fixture records.",
  estimatedFrom: "Housing opening fixture only.",
};

function input(place: DrawnPlace, townHomes = 12): CoreInput {
  const town = corePlaceByKey(place.key)!.context.jurisdiction.id;
  // The opening also generates the county, with more households than the town.
  const county = "place:county-fixture";
  const homes = [
    ...Array.from({ length: townHomes }, (_, i) => ({ i, placeId: town })),
    ...Array.from({ length: 40 }, (_, i) => ({
      i: i + townHomes,
      placeId: county,
    })),
  ];
  return {
    seed: "housing-opening-fixture",
    startedAt: start,
    people: homes.map(({ i, placeId }) => ({
      id: `person:${i}`,
      givenName: `P${i}`,
      familyName: "Fixture",
      // Ages from 21 to 76, so the young have had few years to set money aside.
      birthDate: `${1950 + ((i * 5) % 56)}-01-01`,
      placeId,
      householdId: `household:${i}`,
      tier: "monthly",
      traits: {},
      liquidMinor: 100_000,
      livingCostDailyMinor: 0,
      source: src,
      familyIds: [],
      knownIds: [],
    })),
    households: homes.map(({ i, placeId }) => ({
      id: `household:${i}`,
      placeId,
      memberIds: [`person:${i}`],
      source: src,
    })),
    // Only the town's residents have recorded jobs, at different pay.
    jobs: homes
      .filter(({ placeId }) => placeId === town)
      .map(({ i }) => ({
        id: `job:${i}`,
        personId: `person:${i}`,
        organizationId: "organization:employer",
        title: "Worker",
        wageDailyMinor: 8_000 + i * 1_500,
        hoursDaily: 8,
        source: src,
      })),
    organizations: [
      {
        id: "organization:employer",
        placeId: town,
        name: "Employer",
        kind: "employer",
        liquidMinor: 0,
        source: src,
      },
    ],
    finance: { contracts: [], facilities: [], businesses: [], gaps: [] },
    focusPersonIds: [],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
    placeMetadata: { placeKey: place.key },
  };
}

type Dwelling = [string, "own" | "rent", number, string];
const dwellingsOf = (housed: CoreInput) =>
  JSON.parse(housed.placeMetadata!.housingDwellings!) as Dwelling[];

// A random place from all 56, named with its seed in the test title: the
// first draw whose owner share leaves both owners and renters among the
// town's homes (a place that is nearly all owners has no renter to lease to).
const { place, housed } = (() => {
  for (let attempt = 0; attempt < 30; attempt++) {
    const drawn = drawPlace(
      seed,
      attempt ? `core2-housing-opening-${attempt}` : "core2-housing-opening",
    );
    const opening = withHousing(input(drawn));
    const dwellings = dwellingsOf(opening);
    if (
      dwellings.some((row) => row[1] === "own") &&
      dwellings.some((row) => row[1] === "rent")
    )
      return { place: drawn, housed: opening };
  }
  throw new Error(
    `no place with owners and renters in 30 draws (seed ${seed})`,
  );
})();

describe(`opening homes in ${place.name} (seed ${seed})`, () => {
  it("houses the played town's households, owners at real values and renters on leases", () => {
    const opening = input(place);
    const town = corePlaceByKey(place.key)!.context.jurisdiction.id;
    const dwellings = dwellingsOf(housed);
    const inTown = new Set(
      opening.households
        .filter((row) => row.placeId === town)
        .map((row) => row.id),
    );
    // Every home on record is in the town, and every town household has one.
    expect(dwellings.map((row) => row[0]).sort()).toEqual([...inTown].sort());
    const owned = dwellings.filter((row) => row[1] === "own");
    const rented = dwellings.filter((row) => row[1] === "rent");
    expect(owned.length).toBeGreaterThan(0);
    expect(rented.length).toBeGreaterThan(0);
    expect(owned.every((row) => row[2] > 0)).toBe(true);
    expect(rented.every((row) => row[2] > 0)).toBe(true);
    // Renters pay their rent each month through a lease.
    const leases = housed.finance!.contracts.filter((row) =>
      row.id.startsWith("lease:"),
    );
    expect(leases.map((row) => row.householdId).sort()).toEqual(
      rented.map((row) => row[0]).sort(),
    );
    expect(leases.every((row) => row.amountMinor > 0)).toBe(true);
  });
});

describe(`a drawn place's owners come from its own households' money (seed ${seed})`, () => {
  it("opens a household as an owner once its own pay over its adult years saved the down payment, and one just come of age as a renter however much cash it holds", () => {
    const drawn = drawPlace(seed, "core2-housing-owners-by-money");
    const opening = input(drawn, 100);
    const town = corePlaceByKey(drawn.key)!.context.jurisdiction.id;
    const where = `${drawn.name} (${drawn.key}), seed ${seed}`;
    const tenure = (housed: CoreInput) =>
      new Map(dwellingsOf(housed).map((row) => [row[0], row[1]]));
    const before = tenure(withHousing(opening));
    const renters = [...before]
      .filter(([, t]) => t === "rent")
      .map(([id]) => id);
    const owner = [...before].find(([, t]) => t === "own")?.[0];
    expect(renters.length, `${where} has no renters`).toBeGreaterThan(0);
    expect(owner, `${where} has no owners`).toBeDefined();
    // The same town with every renter household's members long into adult
    // life, and the owner's just come of age and rich in cash: today's cash
    // buys the next home, not the one held on the first day.
    const year = Number(start.slice(0, 4));
    const old = new Set(renters);
    const changed: CoreInput = {
      ...opening,
      people: opening.people.map((person) =>
        person.householdId && old.has(person.householdId)
          ? { ...person, birthDate: `${year - 90}-01-01` }
          : person.householdId === owner
            ? {
                ...person,
                liquidMinor: 1_000_000_000_000,
                birthDate: `${year - 18}-01-01`,
              }
            : person,
      ),
    };
    expect(
      opening.people.some(
        (person) => person.householdId === owner && person.placeId === town,
      ),
    ).toBe(true);
    const after = tenure(withHousing(changed));
    expect(
      renters.some((id) => after.get(id) === "own"),
      `${where}: no renter with a long adult life owns`,
    ).toBe(true);
    expect(after.get(owner!), where).toBe("rent");
  });
});

describe(`the played bench world of a drawn place (seed ${seed})`, () => {
  it("has counted renters whose rent flows are settled in the first weeks", () => {
    // A small place can have its few counted renters filled in as full
    // households by the fortieth day; it holds no case, and is passed over
    // by name.
    const passedOver: string[] = [];
    for (let draw = 0; draw < 6; draw++) {
      const drawn = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "core2-housing-counted-rent-world",
      );
      const world = buildBenchWorld(drawn.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: drawn.key,
      });
      const core = world.core as unknown as CoreState;
      advanceCore(core, addDays(makeIsoDate(core.date), 40));
      const rt = residentsRuntime(core)!;
      const rents = [...rt.flows.values()].filter(
        (flow) =>
          flow.id.startsWith("rent:") && rt.households.has(flow.id.slice(5)),
      );
      const where = `${drawn.name} (${drawn.key}), place seed ${drawn.seed}, test seed ${seed}`;
      if (!rents.length) {
        passedOver.push(`${where}: no counted renter on ${core.date}`);
        continue;
      }
      const paid = rents.filter((flow) => (flow.lastPaidMinor ?? 0) > 0);
      expect(
        paid.length,
        `counted rent flows settled in ${where}: first is ${rents[0]!.id}`,
      ).toBeGreaterThan(0);
      process.stdout.write(
        `housing-opening counted rent: ${where}, ${paid.length} of ${rents.length} settled; passed over: ${passedOver.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place kept a counted renter to day 40 (seed ${seed}); passed over: ${passedOver.join("; ")}`,
    );
  }, 600_000);
});

describe(`opening renter leases take the world's rent and a due-day spread across 3 drawn places (seed ${seed})`, () => {
  it("gives zero-income opening renters the world's own fair rent and distinct due days of the month", () => {
    const checked: string[] = [];
    const passedOver: string[] = [];
    for (let attempt = 0; attempt < 40 && checked.length < 3; attempt++) {
      const drawSeed =
        attempt === 0 ? `${seed}:spread` : `${seed}:spread:${attempt}`;
      const drawn = drawPlace(drawSeed, "housing-opening-renter-spread");
      const label = `${drawn.name} (${drawn.key}, seed ${drawSeed})`;
      // Build an opening where all town households have zero recorded income
      // (matching outside-town relatives' households at opening).
      const baseInput = input(drawn, 30);
      const zeroIncomeInput: CoreInput = {
        ...baseInput,
        seed: drawSeed,
        jobs: [],
      };
      const opened = withHousing(zeroIncomeInput);
      const leases = (opened.finance?.contracts ?? []).filter((row) =>
        row.id.startsWith("lease:"),
      );
      if (leases.length < 3) {
        passedOver.push(`${label} (${leases.length} renters)`);
        continue;
      }
      // With no recorded income in town, the typical rent is this world's own
      // fair rent for a two-bedroom home, never a published rent.
      const fairRentMinor =
        hudRentRowFor(
          corePlaceByKey(drawn.key)!.context.jurisdiction.id,
          drawSeed,
          start,
        ).rents[2]! * 100;
      const dueDays = leases.map((row) => Number(row.dueAt.slice(8, 10)));
      const distinctDueDays = new Set(dueDays);
      for (const row of leases)
        expect(
          Math.abs(row.amountMinor - fairRentMinor),
          `${label}: zero-income renter ${row.householdId} pays ${row.amountMinor}, the world's fair rent is ${fairRentMinor}`,
        ).toBeLessThanOrEqual(1);
      expect(
        distinctDueDays.size,
        `${label}: opening leases should not all share one due day (${dueDays.join(", ")})`,
      ).toBeGreaterThan(1);
      for (const day of dueDays) {
        expect(day, `${label}: due day in 1..28`).toBeGreaterThanOrEqual(1);
        expect(day, `${label}: due day in 1..28`).toBeLessThanOrEqual(28);
      }
      checked.push(
        `${label} (${leases.length} renters at ${fairRentMinor} cents, ${distinctDueDays.size} distinct due days)`,
      );
    }
    expect(checked.length).toBe(3);
    console.log(
      `housing-opening-renter-spread passed: ${checked.join("; ")}. Passed over: ${passedOver.length ? passedOver.join("; ") : "none"}`,
    );
  });
});
