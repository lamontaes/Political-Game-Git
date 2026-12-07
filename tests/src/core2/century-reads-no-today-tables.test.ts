/**
 * Only the "Just like today" start may read real present-day tables (owner,
 * Dec 6, 2026: "It needs to come from the game ... when you start the game").
 * A world whose history runs from 1925 opens from its own record:
 *
 * - no real upcoming ballot measure is on any ballot;
 * - no official's party or lean comes from today's researched holders or the
 *   real 2024 votes;
 * - the town's lean is where the century left its House district, or its
 *   state where the century has no count for the district.
 *
 * A place drawn from all 56 on a seed nobody chose (CENTURY_READS_SEED to
 * reproduce), the played world as `buildBenchWorld` opens it.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { BALLOT_MEASURES_MODULE_ID } from "../../../src/core2/modules/ballot-measures-reads";
import {
  CAMPAIGNS_MODULE_ID,
  townLean,
} from "../../../src/core2/modules/campaigns";
import {
  centurySignedLean,
  historyMode,
} from "../../../src/core2/modules/elections";
import { OFFICIALS_MODULE_ID } from "../../../src/core2/modules/officials";
import { townDistrict } from "../../../src/core2/offices-state";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.CENTURY_READS_SEED ?? randomBytes(8).toString("hex");

/** Labels a reader writes when it reads a today table. */
const TODAY_LABELS = [
  "unrecorded-holder-parties-2026",
  "the party that carried the state in 2024",
  "2024 House vote (Clerk)",
  "2024 state legislative vote in the district",
  "state's 2024 presidential vote",
];

it(`a world started in 1925 reads none of today's tables (seed ${seed})`, () => {
  const place = drawPlace(seed, "century-reads-no-today-tables");
  const where = `${place.name} (${place.key}), seed ${place.seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  expect(historyMode(core.seed), where).toBe("century");

  const measures = api
    .moduleState(BALLOT_MEASURES_MODULE_ID)
    .table("measures")
    .rows();
  expect(measures, `${where}: real measures on the ballot`).toEqual([]);

  const officials = JSON.stringify(
    api.moduleState(OFFICIALS_MODULE_ID).table("officials").rows(),
  );
  for (const label of TODAY_LABELS)
    expect(
      officials.includes(label),
      `${where}: an official reads "${label}"`,
    ).toBe(false);

  const town = api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("town")
    .get("town") as unknown as { stateKey: string; geoid: string };
  const { stateKey, geoid } = town;
  const district = townDistrict(
    geoid,
    stateKey.slice(3),
    "congressional",
    core.date,
  );
  const century =
    (district
      ? centurySignedLean(core.seed, stateKey, {
          usps: stateKey.slice(3),
          houseCode: district.districtCode,
        })
      : undefined) ??
    centurySignedLean(core.seed, stateKey) ??
    0;
  expect(townLean(api), `${where}: the town's lean`).toBeCloseTo(
    Math.max(-1, Math.min(1, century)),
    12,
  );
}, 600_000);
