import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import {
  stagePollingVisits,
  stagedPollingVisit,
} from "../../../src/director/polling-place";

// Election morning named one person twice: "Mira Sanchez is working the polls
// where you vote" and "Mira Sanchez asks if you'd like to go and vote
// together" (owner's replay, Renee Okafor, Marietta OH, Dec 1, 2026). The
// voting engine's roster says who works a polling place; the companions are
// the voter's household members who may vote. The oracle is the roster: a
// housemate on it is never a companion. A place is drawn on a seed nobody
// chose; the case is built from the world's own people (a poll worker with a
// household member who votes at the same place), and a place with none is
// passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");

it(`a housemate working the polls is not the voter's companion, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let draw = 0; draw < 6; draw += 1) {
      const place = drawPlace(seed, `polling-companion:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const { core, director } = world;
      const player = new BenchPlayer(core, director);
      player.select(world.playerId as PersonId);
      // The player's own morning gives the election's eve and a roster.
      for (let g = 0; g < 500 && !player.pollingPlace; g += 1) {
        if (player.packet?.kind === "stop")
          player.resume({ kind: "stop", pauseId: player.packet.pauseId });
        else player.advance("week");
      }
      const visit = player.pollingPlace;
      if (!visit) {
        passedOver.push(`${where}: no polling morning in 500 weeks`);
        continue;
      }
      // A voter who shares a home with someone on the roster, at one polling place.
      const api = coreAPI(core);
      const date = visit.record.electionDate;
      const roster = new Set<string>(visit.pollWorkerIds);
      const voters: PersonId[] = [];
      for (const worker of roster) {
        const home = core.people.get(worker as PersonId)?.householdId;
        for (const id of core.households.get(home ?? "")?.memberIds ?? [])
          if (!roster.has(id) && !director.ledger.people.has(id as PersonId)) {
            core.focusPersonIds.add(id as PersonId);
            director.watch(core, id as PersonId);
            voters.push(id as PersonId);
          }
      }
      stagePollingVisits(core, director.ledger);
      let checked = 0;
      for (const voter of voters) {
        const staged = stagedPollingVisit(core, director.ledger, voter, date);
        if (!staged || staged.pollingPlaceId !== visit.pollingPlaceId) continue;
        checked += 1;
        for (const id of staged.withIds)
          expect(
            staged.pollWorkerIds,
            `${where}: ${voter}'s companion ${id} works the polls on ${date}`,
          ).not.toContain(id);
        // The roster is the voting engine's, so it is the same one the player's own visit read.
        expect(api.state.people.has(voter)).toBe(true);
      }
      if (!checked) {
        passedOver.push(
          `${where}: no housemate of a poll worker voting at the same place`,
        );
        continue;
      }
      return;
    }
    throw new Error(`no drawn place had the case: ${passedOver.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
