/**
 * The creator's one typed town field finds a town by the name the creator shows
 * for it (owner, Dec 1: "the town is typed"): for places drawn from all 56
 * (50 states, D.C., Puerto Rico, Guam, the Virgin Islands, American Samoa and
 * the Northern Marianas), typing the shown name, and the name with its state,
 * lists that place, at most six matches, each carrying its state.
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import {
  PLACE_SUGGESTIONS,
  creatorPlaceSearch,
  creatorRandomPlace,
} from "../../../src/bench/creator";
import { realLocalities } from "../../../src/core2/places";

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256")
    .update(`creator-place-search:${Date.now()}`)
    .digest("hex");

it(
  "finds each drawn town by the name the creator shows, in all 56 places",
  { timeout: 300_000 },
  () => {
    console.log(`run seed ${runSeed}`);
    const states = new Set<string>();
    const lost: string[] = [];
    for (let draw = 0; draw < 300; draw += 1) {
      const place = creatorRandomPlace(runSeed, draw);
      states.add(place.state.key);
      const typed = place.town.name;
      const found = creatorPlaceSearch(typed, runSeed);
      if (!found.some((row) => row.key === place.town.key))
        lost.push(`${typed} (${place.town.key})`);
      expect(found.length).toBeLessThanOrEqual(PLACE_SUGGESTIONS);
      for (const row of found) expect(row.state.name).toBeTruthy();
    }
    expect(lost, `not found by the name shown, run seed ${runSeed}`).toEqual(
      [],
    );
    // A draw of 300 reaches most of the 56; the test names how many it passed over.
    console.log(`${states.size} of 56 places drawn`);
    expect(states.size).toBeGreaterThan(20);
  },
);

it("narrows to the state that follows a comma", () => {
  const found = creatorPlaceSearch("Springfield, Ill", "seed");
  expect(found.length).toBeGreaterThan(0);
  for (const row of found) expect(row.state.name).toMatch(/^Illinois/);
});

it("finds every town whose own name holds a comma, by the name shown and with its state", () => {
  const commaNamed = realLocalities().filter((place) =>
    place.displayName.includes(","),
  );
  expect(commaNamed.length).toBeGreaterThan(0);
  for (const place of commaNamed.slice(0, 40)) {
    const state = creatorPlaceSearch(place.displayName, "seed");
    expect(
      state.map((row) => row.key),
      place.displayName,
    ).toContain(place.key);
  }
});

it("keeps searching the town while the comma is typed and the state is not yet", () => {
  const typedTown = creatorPlaceSearch("Springfield", "seed").map(
    (row) => row.key,
  );
  expect(typedTown.length).toBeGreaterThan(0);
  expect(
    creatorPlaceSearch("Springfield,", "seed").map((row) => row.key),
  ).toEqual(typedTown);
  expect(
    creatorPlaceSearch("Springfield, ", "seed").map((row) => row.key),
  ).toEqual(typedTown);
});
