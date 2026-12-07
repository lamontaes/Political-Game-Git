/**
 * Opening pay rests on the minimum wage in force on the start date: the world's own, which its
 * century's sessions set (owner, Dec 7, 2026: "No real figures in my game"). Nobody in a drawn
 * place opens below that day's floor.
 */
import { describe, expect, it } from "vitest";
import { stableHash } from "../../../src/core2/kernel/ids";
import { parameter as p } from "../../../src/core2/parameters";
import { realLocalities } from "../../../src/core2/places";
import { buildPopulation } from "../../../src/core2/population";
import { startingMinimumHourlyAt } from "../../../src/core2/laws-resolve";
import "../../../src/core2/modules/laws";

const startedAt = "2026-01-01";

describe("opening pay rests on the minimum wage of the start date", () => {
  it("opens no worker in a drawn place below the world's own floor on the start date", () => {
    const seed = `start-law-pay:${stableHash(`${Date.now()}`)}`;
    const places = realLocalities();
    let withFloor = 0;
    for (let step = 0; step < 6 && withFloor < 2; step += 1) {
      const place =
        places[
          Number.parseInt(stableHash(`${seed}:${step}`).slice(0, 8), 16) %
            places.length
        ]!;
      const floor = startingMinimumHourlyAt(seed, place.key, startedAt);
      const label = `${place.key} (${place.stateJurisdictionKey}, floor ${floor}) seed ${seed}`;
      const opening = buildPopulation({
        seed,
        placeKey: place.key,
        startedAt,
        minimumPeople: p("populationTestMinimum"),
      });
      const hourly = opening.jobs.map((job) => job.hourlyMinor);
      expect(hourly.length, label).toBeGreaterThan(p("zero"));
      if (floor === null || floor <= 0) continue;
      withFloor += 1;
      expect(Math.min(...hourly), label).toBeGreaterThanOrEqual(
        Math.round(floor * p("minorPerDollar")),
      );
    }
    expect(
      withFloor,
      `no drawn place opened under a floor, seed ${seed}`,
    ).toBeGreaterThan(0);
  });
});
