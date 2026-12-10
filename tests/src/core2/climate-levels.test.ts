import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import history from "../../../src/core2/data/climate/hazard-history.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { buildPopulation } from "../../../src/core2/population";
import {
  HAZARDS,
  hazardFactor,
  hazardRate,
  recordedHazardRate,
} from "../../../src/core2/modules/climate";
import { countyCode } from "../../../src/core2/modules/disasters";
import { openLaws } from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";
import { openClimate } from "../../support/open-modules";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");

describe(`a county's hazard levels from its hazard record (seed ${seed})`, () => {
  it("reads the county's hazard exposure level by season and moves it only with the climate", () => {
    let tried = "";
    for (let draw = 0; draw < 200; draw++) {
      const place = drawPlace(`${seed}:levels:${draw}`, "core2-climate");
      // A small life core with the laws and the climate: the climate reads no town people.
      const core = createLifeCore(
        buildPopulation({
          seed: place.seed,
          placeKey: place.key,
          startedAt: gameStartDate(),
          minimumPeople: 30,
        }),
      );
      openLaws(core);
      openClimate(core);
      const county = countyCode(core);
      tried = `${place.name}, ${place.state} (seed ${seed}:levels:${draw})`;
      if (!county) continue;
      // The county's hazard exposure level, read straight from the hazard
      // record: each month's rate is its season's count over the years, in thirds.
      const cells = (history.byCounty as unknown as Record<string, number[][]>)[
        county
      ];
      const bySeason = cells?.[history.hazards.indexOf("flood")];
      if (!bySeason || !bySeason.some((count) => count > 0)) continue;
      for (const [month, season] of [
        [1, 0],
        [4, 1],
        [7, 2],
        [10, 3],
      ] as const)
        expect(
          recordedHazardRate(county, "flood", month),
          `${tried} month ${month}`,
        ).toBeCloseTo(bySeason[season]! / history.years / 3, 10);
      // A year on, the climate has moved the level; the rate is the record's times the level, and nothing else.
      advanceCore(core, addDays(makeIsoDate(core.date), 400));
      const api = coreAPI(core);
      for (const hazard of HAZARDS)
        for (const month of [1, 4, 7, 10])
          expect(
            hazardRate(api, county, hazard, month),
            `${tried} ${hazard} ${month}`,
          ).toBeCloseTo(
            recordedHazardRate(county, hazard, month) *
              hazardFactor(api, hazard),
            10,
          );
      expect(hazardFactor(api, "flood")).toBeGreaterThan(1);
      // Heat and drought have no hazard record.
      expect(recordedHazardRate(county, "heat", 7)).toBe(0);
      process.stdout.write(
        `hazard levels: ${tried}; county ${county}; flood record by season ${bySeason.join("/")}; flood rate in July ${hazardRate(api, county, "flood", 7).toExponential(5)} per month at level ${hazardFactor(api, "flood").toFixed(8)}\n`,
      );
      return;
    }
    throw new Error(
      `no county with a flood history in 200 draws; last ${tried}`,
    );
  }, 900_000);
});
