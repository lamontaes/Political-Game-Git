import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { centuryLocalSeats } from "../../../src/core2/electorate-century";
import {
  countyPlaceIdOf,
  statePlaces,
  townEligibleVoters,
} from "../../../src/core2/electorate-places";
import { gameStartDate } from "../../../src/core2/game-start";
import { localOfficesForPlace } from "../../../src/core2/offices-local";
import { placeStateKey } from "../../../src/core2/place-map";

// A county office's century race is counted on its county's voters, not the town's (Reader,
// Dec 2: the lookup matched "COUNTY OF GRAFTON" against "county:NH|Grafton County", never hit, and
// fell back to the town, so a county sheriff's past race printed a town-sized count that barely
// moved between worlds and the realistic-not-real guard went red by draw). The place is drawn
// from all 56 on a seed nobody chose (COUNTY_ELECTORATE_SEED pins one for a re-run); a place with
// no elected county or parish office (a consolidated government keeps the town fallback), no recorded county, or a town spread over several counties is passed
// over and named.
const seed =
  process.env.COUNTY_ELECTORATE_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
const WANT = 2;

it("every elected county office's century seat is counted on its county's electorate", () => {
  setBookkeeping(false);
  const passed: string[] = [];
  let checked = 0;
  for (let i = 0; i < DRAWS && checked < WANT; i += 1) {
    const place = drawPlace(`${seed}:${i}`, "century-county-electorate");
    const where = `${place.name ?? place.key} (${place.key}), seed ${place.seed}`;
    const usps = placeStateKey(place.key)?.slice(3);
    const county = localOfficesForPlace(place.key, place.seed).filter(
      (o) =>
        o.elected &&
        o.level === "county" &&
        !o.districted &&
        /^(COUNTY|PARISH) OF /i.test(o.governmentName),
    );
    if (!usps || !county.length) {
      passed.push(`${where}: no elected county or parish office`);
      continue;
    }
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const names = world.core.placeMetadata.countyNames as string | undefined;
    if (!names || /[;]/.test(names.split(", ").slice(0, -1).join(", "))) {
      passed.push(`${where}: county not recorded or more than one`);
      continue;
    }
    const countyId = countyPlaceIdOf(names, usps);
    // The county's place among the state's: the world's own adult citizens in the county area.
    const countyPlace = statePlaces(usps, world.core.seed).find(
      (p) => p.id === countyId,
    );
    if (!countyPlace) {
      passed.push(`${where}: no county place for ${names}`);
      continue;
    }
    const seats = centuryLocalSeats(world.core.seed, gameStartDate());
    const town = townEligibleVoters(place.key, usps, world.core.seed);
    let seen = 0;
    for (const office of county) {
      const seat = seats.get(`seat:${office.id.slice("office:".length)}:0`);
      if (!seat) continue;
      seen += 1;
      expect(
        seat.eligible,
        `${where}: ${office.title} is counted on the county (${countyPlace.id}), not the town (${town})`,
      ).toBe(countyPlace.eligible);
    }
    if (!seen) {
      passed.push(`${where}: the century holds no county seat`);
      continue;
    }
    checked += 1;
  }
  expect(
    checked,
    `places checked ${checked} of ${WANT} wanted; passed over: ${passed.join("; ")}`,
  ).toBeGreaterThanOrEqual(WANT);
  if (passed.length) process.stdout.write(`passed over ${passed.join("; ")}\n`);
}, 300_000);
