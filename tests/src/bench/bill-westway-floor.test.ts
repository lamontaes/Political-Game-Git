import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { townSeats } from "../../../src/core2/modules/offices";
import { stateFloorHolds } from "../../../src/core2/office-day-state";
import { coreAPI } from "../../../src/core2/state";
import { floorDecide, floorView } from "../../../src/bench/office";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";

// A state sits for its session with bills on the floor each week (Texas, 4878016,
// seed memA, was measured by Laws and effects). A member of its lower house is held the evening
// before a floor day for each bill on the agenda, before the committee's day has cast their vote
// for them. Played in places drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one):
// a place with no lower-house member to play, or where no floor day holds the member within 120
// days (a state not sitting in those months), is named and passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;

describe(`a state lower-house member is held for their own floor vote (seed ${seed})`, () => {
  it("holds the player on a floor day the chamber votes, and counts their No", () => {
    const tried: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `bill-westway-floor:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const core = world.core;
      const api = coreAPI(core);
      const player = new BenchPlayer(core, world.director);
      const rep = townSeats(api).find(
        (s) => s.office.kind === "legislature-lower",
      )?.holder?.personId;
      if (!rep) {
        tried.push(`${where}: no lower-house member to play`);
        continue;
      }
      player.select(rep);
      for (let guard = 0; guard < 120; guard++) {
        if (player.pollingPlace) player.leavePolls();
        const held = stateFloorHolds(api);
        if (held.length) {
          const bill = held[0]!;
          expect(floorView(core).map((item) => item.billId)).toContain(bill);
          // The floor has spoken before the player votes: the debate is on the record, their vote is not.
          const debate = [...core.durableLog.keys()].find((id) =>
            id.startsWith(`floor-debate:${bill}:`),
          );
          expect(debate, "the floor debate before the roll").toBeTruthy();
          expect(
            api
              .moduleState("core2-legislature-v1")
              .table("choices")
              .get(`${bill}|${rep}`),
          ).toBeUndefined();
          floorDecide(core, bill, "no");
          const chosen = api
            .moduleState("core2-legislature-v1")
            .table("choices")
            .get(`${bill}|${rep}`) as { vote: string } | undefined;
          expect(chosen?.vote).toBe("no");
          console.log(
            `held: ${where}, ${core.date}: ${bill} debate ${debate} before the vote; voted No; passed over: ${tried.join("; ") || "none"}`,
          );
          return;
        }
        const packet = player.packet;
        if (packet?.kind === "stop")
          player.resume({ kind: "stop", pauseId: packet.pauseId });
        else if (packet?.kind === "choice")
          player.resume({ kind: "own-choice", pauseId: packet.pauseId });
        else player.advance("day");
      }
      tried.push(`${where}: no floor day held the member within 120 days`);
    }
    throw new Error(
      `no drawn place held a lower-house member on a floor day (seed ${seed}): ${tried.join("; ")}`,
    );
  }, 900_000);
});
