import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  committeeRecords,
  votesOn,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { stateFloorHolds } from "../../../src/core2/office-day-state";
import {
  heldFederal,
  releaseFederal,
} from "../../../src/core2/office-day-federal";
import { coreAPI } from "../../../src/core2/state";
import { DevMode } from "../../../src/bench/dev-mode";
import {
  floorDecide,
  floorView,
  ordersDecide,
  ordersView,
} from "../../../src/bench/office";
import { BenchPlayer } from "../../../src/bench/player";
import { leaving } from "../../support/office-play";

// Dev mode's introduce, asked to schedule, puts the bill on its body's next sitting; a state
// legislator in that chamber is held the evening before for their own floor vote.
const seed =
  process.env.DEV_INTRODUCE_SEED ??
  process.env.GOLDEN_PATH_SEED ??
  randomBytes(8).toString("hex");

/** More stops than one day has: the clock is held by something the test does not answer. */
const STUCK = 25;

describe(`a scheduled dev bill holds the player for a floor vote (seed ${seed})`, () => {
  it("holds a lower-house member on the day the introduced bill is on the floor", () => {
    const tried: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const draw = drawPlace(`${seed}:${i}`, "dev-introduce-schedule");
      const world = buildBenchWorld(draw.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: draw.key,
      });
      const api = coreAPI(world.core);
      const seat = townSeats(api).find(
        (s) => s.office.kind === "legislature-lower" && s.holder,
      );
      const rep = seat?.holder?.personId;
      if (!rep || !world.core.people.has(rep)) {
        tried.push(`${draw.name}: no lower-house member who is a person`);
        continue;
      }
      const player = new BenchPlayer(world.core, world.director);
      const dev = new DevMode(
        world.core,
        world.director,
        player,
        world.placeId,
      );
      const chamber = dev
        .lawmakingBodies()
        .find((b) => b.members.some((m) => m.key === rep));
      if (!chamber) {
        tried.push(`${draw.name}: no chamber`);
        continue;
      }
      let billId: string;
      try {
        const introduced = dev.introduce({
          bodyOfficeId: chamber.id,
          sponsorId: chamber.members[0]!.key,
          series: "minimum-wage",
          value: 1500,
          schedule: true,
        }).bill;
        if (introduced.status === "blocked") {
          tried.push(`${draw.name}: the chamber may not set it`);
          continue;
        }
        billId = introduced.id;
      } catch (error) {
        tried.push(`${draw.name}: ${(error as Error).message}`);
        continue;
      }
      player.select(rep);
      let heldOn: string | null = null;
      let stops = 0;
      let day = world.core.date;
      for (let guard = 0; guard < 150 && !heldOn; guard += 1) {
        if (player.pollingPlace) player.leavePolls();
        if (stateFloorHolds(api).includes(billId)) {
          heldOn = world.core.date;
          break;
        }
        // A duty of the seat (a hearing they chair, their district office) holds the clock until it is answered.
        for (const order of ordersView(world.core))
          ordersDecide(world.core, order.entryId, leaving(order.answers));
        // Another bill's floor vote holds it the same way until the member votes on that one.
        for (const bill of floorView(world.core))
          floorDecide(world.core, bill.billId, "no");
        stops = world.core.date === day ? stops + 1 : 0;
        day = world.core.date;
        const packet = player.packet;
        if (packet?.kind === "stop") {
          for (const key of heldFederal(api)) releaseFederal(api, key);
          player.resume({ kind: "stop", pauseId: packet.pauseId });
        } else if (packet?.kind === "choice")
          player.resume({ kind: "own-choice", pauseId: packet.pauseId });
        else player.advance("day");
      }
      const where = `${draw.name} (${draw.key}, seed ${draw.seed})`;
      if (!heldOn) {
        // The days ran on: a stop nobody answers would hold them on one day, and prove nothing.
        expect(
          stops,
          `${where}: still held on ${world.core.date} by a stop with no answer`,
        ).toBeLessThan(STUCK);
        // A bill its committee kept, heard or not, never reaches the floor, so there is no vote to hold for.
        expect(
          votesOn(api, billId),
          `${where}: the floor voted without the member`,
        ).toEqual([]);
        const kept = committeeRecords(api, billId).find((row) => !row.reported);
        expect(kept, `${where}: no committee kept it`).toBeDefined();
        tried.push(
          `${where}: the ${kept!.committee} committee kept it on ${kept!.date}${kept!.heard ? `, ${kept!.yes} to ${kept!.no}` : " without a hearing"}`,
        );
        continue;
      }
      console.log(
        `scheduled dev bill: ${where} ${billId} held the member on ${heldOn}; passed over: ${tried.join("; ")}`,
      );
      return;
    }
    throw new Error(
      `no drawn place held a lower-house member for a scheduled bill (seed ${seed}): ${tried.join("; ")}`,
    );
  }, 1_800_000);
});
