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
    const draw = (key: string, size: number) =>
      Number.parseInt(stableHash(key).slice(0, 8), 16) % size;
    // A world's century may leave a state without a wage law, so draw a state first and step on
    // from it (a draw over places alone lands in the states with the most of them), one drawn
    // place per state, until two opened under a floor.
    const states = [
      ...new Set(realLocalities().map((place) => place.stateJurisdictionKey)),
    ].sort();
    let withFloor = 0;
    for (let step = 0; step < states.length && withFloor < 2; step += 1) {
      const stateKey =
        states[(draw(seed, states.length) + step) % states.length]!;
      const places = realLocalities().filter(
        (place) => place.stateJurisdictionKey === stateKey,
      );
      const place = places[draw(`${seed}:${stateKey}`, places.length)]!;
      const floor = startingMinimumHourlyAt(seed, place.key, startedAt);
      if (floor === null || floor <= 0) continue;
      withFloor += 1;
      const label = `${place.key} (${stateKey}, floor ${floor}) seed ${seed}`;
      const opening = buildPopulation({
        seed,
        placeKey: place.key,
        startedAt,
        minimumPeople: p("populationTestMinimum"),
      });
      const hourly = opening.jobs.map((job) => job.hourlyMinor);
      expect(hourly.length, label).toBeGreaterThan(p("zero"));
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
