import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import type { PersonId } from "../../../src/core2/types";

// Election morning is shown at the day's start ("Election day, 7:00 AM"), but
// the polls open before the core enters the day, so the player's real clock
// stood at that day's 00:00 and, once the voter had voted or left, the card
// was redrawn from it: 7:00 AM, then 12:00 AM, then 1:00 AM after an hour,
// then 7:00 AM again (owner's replay, Renee Okafor, Marietta OH, Dec 1,
// 2026). The oracle is the moment the morning showed (`morningOn`), compared
// with the clock the player stands at once the visit is over, on both ways
// out of the polls: marking every race, and leaving. A place is drawn on a
// seed nobody chose; a draw whose player has no polling morning is passed
// over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

const toPolls = (player: BenchPlayer): boolean => {
  for (let guard = 0; guard < 500 && !player.pollingPlace; guard += 1) {
    if (player.packet?.kind === "stop")
      player.resume({ kind: "stop", pauseId: player.packet.pauseId });
    else player.advance("week");
  }
  return Boolean(player.pollingPlace);
};

for (const way of ["marks every race", "leaves"] as const) {
  it(`the clock after a voter ${way} is not earlier than the morning shown, seed ${seed}`, () => {
    setBookkeeping(false);
    const passedOver: string[] = [];
    try {
      for (let draw = 0; draw < 6; draw += 1) {
        const place = drawPlace(seed, `election-clock:${way}:${draw}`);
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const player = new BenchPlayer(world.core, world.director);
        player.select(world.playerId as PersonId);
        if (!toPolls(player)) {
          passedOver.push(`${where}: no polling morning in 500 weeks`);
          continue;
        }
        const visit = player.pollingPlace!;
        const morning = player.morningOn(visit.record.electionDate);
        for (const contest of visit.contests)
          if (way === "marks every race" && player.pollingPlace)
            player.markBallot(contest.id, null);
        if (way === "leaves") player.leavePolls();
        expect(player.pollingPlace, `${where}: the visit is over`).toBe(
          undefined,
        );
        const at = player.packet!.at;
        expect(
          [at.date, at.minuteOfDay],
          `${where}: the morning showed ${morning.date} ${morning.minuteOfDay}, the clock says ${at.date} ${at.minuteOfDay}`,
        ).toEqual([morning.date, morning.minuteOfDay]);
        // A scene held at that morning is the player's to answer first; once the
        // clock is free, an hour is eight o'clock, never one in the morning.
        for (
          let guard = 0;
          player.packet!.kind === "stop" && guard < 20;
          guard += 1
        )
          player.resume({ kind: "stop", pauseId: player.packet!.pauseId });
        const free = player.packet!.at;
        expect(
          [free.date, free.minuteOfDay >= morning.minuteOfDay],
          `${where}: after the morning's scenes`,
        ).toEqual([morning.date, true]);
        player.spend(1);
        expect(player.packet!.at.minuteOfDay, `${where}: an hour later`).toBe(
          free.minuteOfDay + 60,
        );
        return;
      }
      throw new Error(
        `no drawn place reached the polls: ${passedOver.join("; ")}`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 3_600_000);
}
