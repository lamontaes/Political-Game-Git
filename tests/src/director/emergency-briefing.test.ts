import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ordersDecide, ordersView } from "../../../src/bench/office";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  EXECUTIVE_MODULE_ID,
  emergencyPowerIn,
} from "../../../src/core2/modules/executive";
import { advanceCore } from "../../../src/core2/life";
import { memberKey } from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { stateOffices } from "../../../src/core2/offices-state";
import { placeStateKey } from "../../../src/core2/place-map";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import {
  drawStruckTown,
  playToTownDisaster,
  type DrawnTown,
} from "../../support/town-disasters";
import { leaving } from "../../support/office-play";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const MONTHS = 2;
/** The days a governor is played day by day before the disaster: the draw keeps a town whose disaster begins within them. */
const WITHIN_DAYS = 28;

let picked: DrawnTown | undefined;
/** The drawn town, kept for every case: the first struck town whose state's governor holds the power. */
function town(): DrawnTown {
  if (picked) return picked;
  for (let draw = 0, skip = 0; draw < 12; draw += 1) {
    const found = drawStruckTown(seed, "emergency-briefing", {
      months: MONTHS,
      maxDraws: 8000,
      skip,
      accept: (_county, _hazard, _month, begins) =>
        begins <= addDays(gameStartDate(), WITHIN_DAYS),
    });
    skip = found.draw + 1;
    // The state's own offices (the ones the offices engine opens a world
    // with) hold a governor, and its executive research the power; read
    // without building the world, which a place with no governor would
    // build for nothing.
    const stateKey = placeStateKey(found.place.key) ?? "";
    if (
      stateOffices(stateKey, "", gameStartDate()).some(
        (row) => row.office.kind === "governor",
      ) &&
      emergencyPowerIn(stateKey)
    )
      return (picked = found);
  }
  throw new Error(
    `no struck town under a governor with the power (seed ${seed})`,
  );
}

/**
 * The world played to the day the disasters engine records its first disaster
 * in the town, with or without the player governing: the game's own path,
 * nothing inserted.
 */
function worldAtDisaster(playerIsGovernor: boolean) {
  const drawn = town();
  const where = drawn.where;
  setBookkeeping(false);
  const world = buildBenchWorld(drawn.place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: drawn.place.key,
  });
  const core = world.core as CoreState;
  const api = coreAPI(core);
  const governor = townSeats(api).find(
    (s) => s.office.kind === "governor",
  )?.holder;
  expect(governor, `${where}: no governor`).toBeTruthy();
  const hazards = () => [...(core.logByKind.get("hazard.disaster") ?? [])];
  const player = new BenchPlayer(core, world.director);
  if (playerIsGovernor) {
    // The governor is the player; control binds when the clock next advances.
    player.select(memberKey(governor!));
    for (let guard = 0; guard < 400 && !hazards().length; guard += 1) {
      const packet = player.packet;
      if (player.pollingPlace) player.leavePolls();
      else if (packet?.kind === "stop") {
        // The governor's desk: orders and posts the player sets aside, as a player who is not
        // answering today would.
        for (const item of ordersView(core))
          ordersDecide(core, item.entryId, leaving(item.answers));
        player.resume({ kind: "stop", pauseId: packet.pauseId });
      } else if (packet?.kind === "choice")
        player.resume({ kind: "own-choice", pauseId: packet.pauseId });
      else player.advance("day");
    }
  } else {
    const disaster = playToTownDisaster(core, MONTHS + 1, where);
    advanceCore(core, makeIsoDate(disaster.begins));
  }
  const hazardId = hazards()[0];
  expect(
    hazardId,
    `${where}: no disaster recorded by ${core.date}`,
  ).toBeTruthy();
  const hazard = core.durableLog.get(hazardId!)!;
  return {
    where,
    world,
    core,
    api,
    player,
    governor: governor!,
    hazardId: hazardId!,
    hazard,
  };
}

describe(`the governor's briefing room (seed ${seed})`, () => {
  it("is not staged where the player is not the governor: the engine declares as before", () => {
    const { where, core, api, hazardId } = worldAtDisaster(false);
    expect(
      core.durableLog.get(`emergency-offered:${hazardId}`),
      where,
    ).toBeUndefined();
    const declared = api
      .moduleState(EXECUTIVE_MODULE_ID)
      .table("emergencies")
      .rows() as unknown as { hazardRecordId: string }[];
    expect(
      declared.map((row) => row.hazardRecordId),
      where,
    ).toContain(hazardId);
  }, 120_000);
});
