import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { parameter as p } from "../../../src/core2/parameters";
import { generatedOpening } from "../../../src/core2/generated-world";
import {
  choosesPrivateSchool,
  worldPrivateTuitionAnnualUsd,
} from "../../../src/core2/opening-private-tuition";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const place = drawPlace(seed, "core2-private-tuition");

describe(`private tuition in ${place.name}, ${place.state} (seed ${seed})`, () => {
  it("town families with school-age children pay the town's private schools", () => {
    const input = generatedOpening(place, {
      settings: { population: 1500 },
    });
    const schools = new Map(
      input.organizations
        .filter((row) => row.classification === "service:private-school")
        .map((row) => [row.id, row]),
    );
    const tuition = input.finance!.contracts.filter(
      (row) => row.kind === "household.customer.private-school",
    );
    if (!schools.size) {
      expect(tuition).toEqual([]);
      return;
    }
    const homes = new Map(input.households.map((row) => [row.id, row]));
    const people = new Map(input.people.map((row) => [row.id, row]));
    const perChild =
      (worldPrivateTuitionAnnualUsd(input.seed) * p("minorPerDollar")) /
      p("monthsPerYear");
    const cashPerHome = (id: string) =>
      homes
        .get(id)!
        .memberIds.reduce((sum, m) => sum + people.get(m)!.liquidMinor, 0);
    const enrolledByTown = new Map<
      string,
      { id: string; children: number }[]
    >();
    for (const row of tuition) {
      const school = schools.get(row.payeeId)!;
      const home = homes.get(row.householdId!)!;
      // Paid to a private school in the family's own town.
      expect(school.placeId).toBe(home.placeId);
      // The full tuition for a whole number of children.
      const children = row.amountMinor / perChild;
      expect(Math.abs(children - Math.round(children))).toBeLessThan(0.01);
      expect(Math.round(children)).toBeGreaterThan(0);
      enrolledByTown.set(home.placeId, [
        ...(enrolledByTown.get(home.placeId) ?? []),
        { id: home.id, children: Math.round(children) },
      ]);
    }
    // Who enrolls is each family's own choice by its means: every enrolled
    // family holds at least the years of tuition a family wants in hand per
    // child, and every family with children and a payer that did not enroll
    // holds fewer. No share of the town is filled.
    const tuitionYear = perChild * p("monthsPerYear");
    let privatePupils = 0;
    for (const enrolled of enrolledByTown.values())
      for (const row of enrolled) {
        privatePupils += row.children;
        expect(
          choosesPrivateSchool(
            cashPerHome(row.id) / row.children,
            tuitionYear,
            false,
            null,
          ),
        ).toBe(true);
      }
    expect(Number(input.placeMetadata?.openingPrivatePupils ?? 0)).toBe(
      privatePupils,
    );
    const towns = new Set([...schools.values()].map((row) => row.placeId));
    const inSchool = new Set(
      [...enrolledByTown.values()].flat().map((row) => row.id),
    );
    for (const home of input.households) {
      if (!towns.has(home.placeId) || inSchool.has(home.id)) continue;
      const ageOf = (m: string) =>
        ageOnDate(
          makeIsoDate(people.get(m)!.birthDate),
          makeIsoDate(input.startedAt),
        );
      const kids = home.memberIds.filter(
        (m) =>
          ageOf(m) >= p("openingSchoolAgeFirst") &&
          ageOf(m) <= p("openingSchoolAgeLast"),
      ).length;
      const payer = home.memberIds.some(
        (m) => ageOf(m) > p("openingSchoolAgeLast"),
      );
      if (!payer || !kids) continue;
      expect(
        choosesPrivateSchool(
          cashPerHome(home.id) / kids,
          tuitionYear,
          false,
          null,
        ),
      ).toBe(false);
    }
  }, 300_000);
});

describe("a family's choice of private school", () => {
  it("follows its means, its public school's results and whether it is already enrolled", () => {
    const tuition = 1_000_000;
    const wanted = p("privateSchoolCashYearsWanted");
    // More cash per child, the same tuition: a family that would not enroll does.
    expect(
      choosesPrivateSchool(tuition * wanted * 0.9, tuition, false, null),
    ).toBe(false);
    expect(
      choosesPrivateSchool(tuition * wanted * 1.1, tuition, false, null),
    ).toBe(true);
    // Dearer tuition, the same cash: it no longer does.
    expect(
      choosesPrivateSchool(tuition * wanted * 1.1, tuition * 2, false, null),
    ).toBe(false);
    // A public school whose students fall short pulls a family toward private
    // school at less cash in hand; one where all pass pulls none.
    const short = tuition * wanted * (1 - p("privateSchoolQualityPull") / 2);
    expect(choosesPrivateSchool(short, tuition, false, 1)).toBe(false);
    expect(choosesPrivateSchool(short, tuition, false, 0)).toBe(true);
    // A family already enrolled stays while it can pay the year ahead.
    expect(choosesPrivateSchool(tuition * 1.01, tuition, true, 1)).toBe(true);
    expect(choosesPrivateSchool(tuition * 0.99, tuition, true, 1)).toBe(false);
  });
});
