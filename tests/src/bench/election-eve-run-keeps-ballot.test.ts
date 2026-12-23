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
import {
  JUSTICE_MODULE_ID,
  type CaseRow,
  type SentenceRow,
} from "../../../src/core2/modules/justice";
import { mayVoteOn } from "../../../src/core2/modules/voting";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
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
// cannot file, or cannot vote, is passed over and named. The other half is
// a candidate the voting engine bars from voting (a felony conviction on the
// justice record, written as the justice engine writes it, as in
// law-reach-felony-voting.test.ts: the engine convicts only after a bribery
// investigation, which a year may not produce): the candidate's morning is
// kept and no ballot is offered.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const ATTEMPTS = 8;
const BIRTHDAY = "1985-06-15";

/** A felony conviction with a year's probation, as the justice engine writes one. */
function convictOnProbation(core: CoreState, personId: string): void {
  const api = coreAPI(core);
  const date = core.date;
  const table = (name: string) =>
    api.moduleState(JUSTICE_MODULE_ID).table(name);
  const sentence: SentenceRow = {
    id: `sentence:e18:${personId}`,
    kind: "person",
    caseId: `case:e18:${personId}`,
    personId,
    date,
    severity: 0.5,
    fineMinor: 0,
    finePaidMinor: 0,
    treasuryId: null,
    probationMonths: 12,
    custodyMonths: 0,
    releaseDate: null,
    seatsVacated: [],
    jobsEnded: [],
    reasons: {},
    source: { tag: "SOURCED", citation: "test", asOf: date },
  };
  const row: CaseRow = {
    id: sentence.caseId,
    kind: "person",
    investigationId: "investigation:e18",
    prosecutorOfficeId: "office:e18",
    defendantId: personId,
    crimeIds: ["crime:e18"],
    evidence: 1,
    date,
    status: "convicted",
    plea: false,
    trialDate: null,
    reasons: {},
    sentenceId: sentence.id,
  };
  table("sentences").put(sentence as never);
  table("cases").put(row as never);
}

function reachElectionMorning(barPlayer: boolean): void {
  setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const place = drawPlace(
        seed,
        barPlayer
          ? `election-eve-run-barred:${attempt}`
          : `election-eve-run:${attempt}`,
      );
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
          // The call's own answer: a refusal comes back as a status, it does
          // not throw. A refused filing is no ballot and never a pass; the
          // next race is tried, then the next place.
          const answer = fileForOffice(core, me, contest.id);
          if (answer.status === "refused") {
            refused.push(
              `refused on ${answer.unmet.map((u) => u.rule).join(", ") || "its checks"}`,
            );
            continue;
          }
          gatherSignatures(core, `filing:${contest.id}:${me}`);
          if (onBallotOn(core, me, contest.electionDate)) {
            filed = { id: contest.id, date: contest.electionDate };
            break;
          }
          // Filed but short of what the petition needs, not on the ballot.
          refused.push(
            `filed (${answer.status}), not on the ballot after signatures`,
          );
        } catch (error) {
          // The player may not enter this race: the next one.
          refused.push(String(error instanceof Error ? error.message : error));
        }
      }
      if (!filed) {
        passedOver.push(
          `${where}: no race the player could file for and stand in (${races.length} open; first reason: ${refused[0] ?? "none"})`,
        );
        continue;
      }
      if (barPlayer) convictOnProbation(core, me);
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
        expect(
          player.pollingPlace,
          `${where}: a candidate who may not vote is offered no ballot`,
        ).toBeFalsy();
        // The campaign page holds its outings back on this morning too.
        expect(player.electionMorningOpen, where).toBe(true);
        // Going somewhere first begins the day, and the page opens up again
        // though the morning was never answered.
        player.spend(1);
        expect(core.date, `${where}: the day begins`).toBe(filed.date);
        expect(
          player.electionMorningOpen,
          `${where}: held all day by a morning gone by`,
        ).toBe(false);
        if (barPlayer) {
          process.stdout.write(
            `election-eve-run (barred): ${where}; filed ${filed.id}; convicted before the eve, the voting engine bars the player on ${filed.date}; candidate's morning kept, no ballot offered; passed over ${passedOver.length ? passedOver.join("; ") : "none"}\n`,
          );
          return;
        }
        passedOver.push(
          `${where}: the player may not vote there on ${filed.date} (candidate's morning kept)`,
        );
        continue;
      }
      if (barPlayer) {
        passedOver.push(
          `${where}: the state's law lets a convicted person vote, so the player still may (${filed.date})`,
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
      `no drawn place gave a player who could file and ${barPlayer ? "was barred from voting" : "vote"} (seed ${seed}); passed over ${passedOver.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}

it(`a candidate who may vote reaches the polls from a run that begins on the eve (seed ${seed})`, () => {
  reachElectionMorning(false);
}, 1_800_000);

it(`a candidate the voting engine bars keeps the candidate's morning and is offered no ballot (seed ${seed})`, () => {
  reachElectionMorning(true);
}, 1_800_000);
