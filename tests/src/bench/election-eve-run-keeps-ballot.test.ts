import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { onBallotOn } from "../../../src/bench/election-night";
import { fileForOffice } from "../../../src/bench/government";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { openContests } from "../../../src/core2/modules/elections";
import { mayVoteOn } from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { gatherSignatures } from "../../support/campaign-petition-kit";

// A candidate who may vote is offered the polls on election morning, however
// the run that reaches it began (E17, Dec 4: at Hampstead, MD and Blue Mound,
// KS a candidate born in 1985 got only Continue on election morning). The
// advance loop asked for the polls the director stages at the eve's close
// while the clock was still inside the eve (a run that begins at the eve's
// 7 a.m.), found none, and made a candidate's morning with no ballot. The
// oracle is the voting engine's own answer (`mayVoteOn`) and the race's
// ballot (`onBallotOn`): a player who is both has a polling visit on the
// day. Places are drawn on a seed nobody chose; a place where the player
// cannot file, or cannot vote, is passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const ATTEMPTS = 8;
const BIRTHDAY = "1985-06-15";

it(`a candidate who may vote reaches the polls from a run that begins on the eve (seed ${seed})`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const place = drawPlace(seed, `election-eve-run:${attempt}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        playerBirthDate: BIRTHDAY,
      });
      const { core, director } = world;
      const api = coreAPI(core);
      const me = world.playerId as PersonId;
      const player = new BenchPlayer(core, director);
      player.select(me);
      // Play to the first day a race is open for filing, then file for the
      // first race the player may enter and gather what its petition asks.
      for (
        let waited = 0;
        waited < 500 &&
        ![...openContests(api)].some(
          (c) => c.electionDate >= addDays(makeIsoDate(core.date), 60),
        );
        waited += 1
      )
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const races = [...openContests(api)]
        .filter((c) => c.electionDate >= addDays(makeIsoDate(core.date), 60))
        .sort(
          (a, b) =>
            a.electionDate.localeCompare(b.electionDate) ||
            a.id.localeCompare(b.id),
        );
      let filed: { id: string; date: string } | undefined;
      const refused: string[] = [];
      for (const contest of races) {
        try {
          fileForOffice(core, me, contest.id);
          gatherSignatures(core, `filing:${contest.id}:${me}`);
          if (onBallotOn(core, me, contest.electionDate)) {
            filed = { id: contest.id, date: contest.electionDate };
            break;
          }
        } catch (error) {
          // The player may not enter this race: the next one.
          refused.push(String(error instanceof Error ? error.message : error));
        }
      }
      if (!filed) {
        passedOver.push(
          `${where}: no race the player could file for and stand in (${races.length} open; first refusal: ${refused[0] ?? "none, not on the ballot after filing"})`,
        );
        continue;
      }
      const eve = addDays(makeIsoDate(filed.date), -1);
      // The run that starts inside the eve: the clock stops at the eve's morning.
      for (let guard = 0; guard < 400 && core.date < eve; guard += 1) {
        if (player.packet?.kind === "stop")
          player.resume({ kind: "stop", pauseId: player.packet.pauseId });
        else if (player.pollingPlace) {
          // An earlier election the player may vote in: leave it, and go on.
          if (player.pollingPlace.record.electionDate >= filed.date) break;
          player.leavePolls();
        } else
          player.advance(
            "calendar",
            addDays(makeIsoDate(core.date), 7) > eve
              ? eve
              : addDays(makeIsoDate(core.date), 7),
          );
      }
      if (core.date !== eve) {
        passedOver.push(
          `${where}: the clock did not stop on the eve (${core.date})`,
        );
        continue;
      }
      // From the eve's morning, the run on: a scene's stop is gone on from, a
      // quiet morning is jumped to the election day.
      for (
        let step = 0;
        step < 20 && !player.pollingPlace && !player.candidateMorning;
        step += 1
      ) {
        if (player.packet?.kind === "stop")
          player.resume({ kind: "stop", pauseId: player.packet.pauseId });
        else player.advance("calendar", filed.date);
      }
      if (!mayVoteOn(api, me, filed.date)) {
        // The other side: a candidate who may not vote keeps the candidate's morning.
        expect(
          player.candidateMorning,
          `${where}: a candidate who may not vote keeps the candidate's morning`,
        ).toBe(filed.date);
        passedOver.push(
          `${where}: the player may not vote there on ${filed.date} (candidate's morning kept)`,
        );
        continue;
      }
      expect(
        player.pollingPlace,
        `${where}: a candidate who may vote, on ${filed.id}'s ballot, has a polling visit on ${filed.date}`,
      ).toBeTruthy();
      expect(
        player.candidateMorning,
        `${where}: no candidate's morning with no ballot for a player who may vote`,
      ).toBeUndefined();
      process.stdout.write(
        `election-eve-run: ${where}; filed ${filed.id}; the run began on the eve and reached the polls on ${filed.date}; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place gave a player who could file and vote (seed ${seed}); passed over ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
