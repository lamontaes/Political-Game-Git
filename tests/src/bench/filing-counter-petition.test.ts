import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";

import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  checkEligibility,
  filingsOfPerson,
  playerContests,
  petitionOf,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { fileAtCounter } from "../../../src/bench/filing";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 4;
const WEEKS = 52;

it(`the counter returns the petition opened by the filing, with its signature count and due day (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `filing-counter:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const town = core.people.get(core.playerId!)?.placeId;
    // A grown resident who lives alone, so no household talk leads the scene.
    const player = [...core.people.values()]
      .filter(
        (row) =>
          row.alive &&
          row.placeId === town &&
          row.birthDate < "2000-01-01" &&
          core.households.get(row.householdId)?.memberIds.length === 1,
      )
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (!player) {
      tried.push(`${where}: nobody grown lives alone`);
      continue;
    }
    const playerId = player.id as PersonId;
    core.playerId = playerId;

    // A local race the player may file for, as the town's weeks go by.
    const open = () =>
      // The races the player may file for, as the counter offers them.
      playerContests(api).find(
        (row) =>
          row.level !== "federal" &&
          row.level !== "state" &&
          checkEligibility(api, playerId, row.id).every((check) => check.met),
      );
    let contest = open();
    for (let week = 0; week < WEEKS && !contest; week += 1) {
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
      contest = open();
    }
    if (!contest) {
      tried.push(`${where}: no local race the player may file for`);
      continue;
    }
    const result = fileAtCounter(core, playerId, contest.id);
    expect(result.status, where).not.toBe("refused");
    if (result.status === "refused") throw Error(where);
    const petition = petitionOf(api, result.filing.id);
    expect(petition, where).toBeTruthy();
    expect(result.petition, where).toMatchObject({
      id: petition!.id,
      needed: petition!.needed,
      signed: petition!.signed,
      due: petition!.due,
    });
    expect(
      filingsOfPerson(api, playerId).filter(
        (row) => row.contestId === contest.id,
      ),
      where,
    ).toHaveLength(1);
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 900_000);
