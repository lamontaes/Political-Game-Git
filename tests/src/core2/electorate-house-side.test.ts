/**
 * A House district and a state legislative district stand where the century's
 * last count left them (CTO line 6948900249 on #9747), at drawn places (skill
 * drawn-place-tests).
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  centuryDistrictLean,
  centuryLegislatures,
  setCenturyOpening,
} from "../../../src/core2/electorate-century";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  congressSeatKeys,
  congressStateKeys,
  housePlace,
  legislativePlace,
} from "../../../src/core2/electorate-places";

it("stands each House district where the century's last count left it, at drawn century worlds", () => {
  const run = `electorate-house-side:${Date.now()}`;
  const leans: string[] = [];
  const named: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const place = drawPlace(`${run}:${i}`, "electorate-house-side");
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    named.push(where);
    setCenturyOpening(place.seed, gameStartDate(), place.state);
    let read = 0;
    const world: string[] = [];
    // Every House seat the roster keys: each state's districts and each
    // at-large seat or delegate ("0").
    for (const stateKey of congressStateKeys())
      for (const code of congressSeatKeys(stateKey)) {
        const usps = stateKey.slice(3);
        const lean = centuryDistrictLean(place.seed, {
          usps,
          houseCode: code,
        });
        const at = housePlace(usps, code, place.seed);
        if (lean === undefined || !at) continue;
        read += 1;
        // The century's lean is its people's, cleared of each race's candidates and tide.
        expect(at.rightShare, `${where}: ${usps}-${code}`).toBe(lean);
        world.push(lean.toFixed(6));
      }
    expect(read, `${where}: districts read from the century`).toBeGreaterThan(
      400,
    );
    leans.push(world.join(","));
  }
  expect(new Set(leans).size, named.join("; ")).toBe(leans.length);
}, 120_000);

it("stands each legislative district where the century's last count left it, at drawn century worlds", () => {
  const run = `electorate-legislative-side:${Date.now()}`;
  const days: string[] = [];
  const named: string[] = [];
  for (let i = 0; i < 2; i += 1) {
    const place = drawPlace(`${run}:${i}`, "electorate-legislative-side");
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    named.push(where);
    setCenturyOpening(place.seed, gameStartDate(), place.state);
    let read = 0;
    const leans: string[] = [];
    for (const seat of centuryLegislatures(
      place.seed,
      gameStartDate(),
    ).values()) {
      const usps = seat.stateKey.slice(3);
      const at = legislativePlace(usps, seat.key, 10, 0, null, place.seed);
      const lean = centuryDistrictLean(place.seed, { seatId: seat.key });
      if (!at || lean === undefined) continue;
      read += 1;
      expect(at.rightShare, `${where}: ${seat.key}`).toBe(lean);
      if (read <= 200) leans.push(lean.toFixed(6));
    }
    expect(
      read,
      `${where}: legislative districts read from the century`,
    ).toBeGreaterThan(1000);
    days.push(leans.join(","));
  }
  expect(new Set(days).size, named.join("; ")).toBe(days.length);
}, 180_000);
