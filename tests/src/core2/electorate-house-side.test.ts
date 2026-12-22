/**
 * A House district stands where the century's last count left it (CTO line
 * 6948900249 on #9747), at drawn places (skill drawn-place-tests).
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import { centuryDistrictLean } from "../../../src/core2/electorate-century";
import { gameStartDate } from "../../../src/core2/game-start";
import corpus from "../../../data/source/electoral-calibration-2024/corpus.json" with { type: "json" };
import { housePlace } from "../../../src/core2/electorate-places";

interface HouseRow {
  stateUsps: string;
  districtCode: string;
  certifiedWinnerParty: string | null;
  candidateTotalsByParty: { democratic?: number; republican?: number };
}

it("stands each House district where the century's last count left it, at drawn century worlds", () => {
  const rows = (corpus as unknown as { house: HouseRow[] }).house;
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
    for (const row of rows) {
      const lean = centuryDistrictLean(place.seed, {
        usps: row.stateUsps,
        houseCode: row.districtCode,
      });
      const at = housePlace(row.stateUsps, row.districtCode, place.seed);
      if (lean === undefined || !at) continue;
      read += 1;
      // The century's lean is its people's, cleared of each race's candidates and tide.
      expect(
        at.rightShare,
        `${where}: ${row.stateUsps}-${row.districtCode}`,
      ).toBe(lean);
      world.push(lean.toFixed(6));
    }
    expect(read, `${where}: districts read from the century`).toBeGreaterThan(
      400,
    );
    leans.push(world.join(","));
  }
  expect(new Set(leans).size, named.join("; ")).toBe(leans.length);
}, 120_000);
