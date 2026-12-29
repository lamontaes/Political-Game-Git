import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";

import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";

import {
  checkEligibility,
  playerContests,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { fileAtCounter } from "../../../src/bench/filing";
import { buildBenchWorld } from "../../../src/bench/world";

// The player sets stands in Where I stand. The clerk must not turn private views into promises.
const PINNED = ["filing-platform-a", "filing-platform-b"];
const SEED = "c1-filing-platform-from-views";
const WEEKS = 52;

it.each(PINNED)(
  "a first filing does not assign stands (%s)",
  (tag) => {
    setBookkeeping(false);
    const place = drawPlace(SEED, tag);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const playerId = core.playerId as PersonId;
    const open = () =>
      playerContests(api).find(
        (row) =>
          row.level !== "federal" &&
          row.level !== "state" &&
          checkEligibility(api, playerId, row.id).every((check) => check.met),
      );
    let contest: ContestRow | undefined = open();
    for (let week = 0; week < WEEKS && !contest; week += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
      contest = open();
    }
    expect(
      contest,
      `${where}: no local race the player may file for`,
    ).toBeTruthy();
    const result = fileAtCounter(core, playerId, contest!.id);
    expect(result.status, where).not.toBe("refused");
    if (result.status === "refused") throw Error(where);
    expect(result.filing.platform, where).toEqual([]);
    expect(result.filing.platformWhy, where).toEqual([]);
  },
  600_000,
);
