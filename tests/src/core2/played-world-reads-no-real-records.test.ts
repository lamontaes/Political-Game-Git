/**
 * No real figures in the game (owner, Dec 7, 2026: "It's all simulated by the
 * game"). Every world's history runs from 1925 and it opens from its own record:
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
import { centurySignedLean } from "../../../src/core2/modules/elections";
import { OFFICIALS_MODULE_ID } from "../../../src/core2/modules/officials";
import { townDistrict } from "../../../src/core2/offices-state";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.CENTURY_READS_SEED ?? randomBytes(8).toString("hex");

/** Labels a reader would write if it read a real 2024 or 2026 table. */
const TODAY_LABELS = [
  "unrecorded-holder-parties-2026",
  "legislature-party-counts-2026",
  "statewide-executive-parties-2026",
  "federal-executive-2026",
  "the party that carried the state in 2024",
  "2024 House vote (Clerk)",
  "2024 state legislative vote in the district",
  "state's 2024 presidential vote",
];

it(`a played world reads no real 2024 vote, roster or ballot measure (seed ${seed})`, () => {
  const place = drawPlace(seed, "played-world-reads-no-real-records");
  const where = `${place.name} (${place.key}), seed ${place.seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);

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
