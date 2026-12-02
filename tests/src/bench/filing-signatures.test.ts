// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  checkEligibility,
  filingOfficeFor,
  petitionOf,
  playerContests,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import {
  chooseAtCounter,
  openBenchFilingVisit,
} from "../../../src/bench/filing";
import { fileForOffice } from "../../../src/bench/government";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";

// The clerk's counter says the signatures the law asks (Elections queue 3, S38, owner Dec 1): the
// count the counter holds for a race before anyone files is the count the petition opens with,
// one read (`petitionAskedOf`), never a second count. Drawn places (skill drawn-place-tests); the
// place, seed and race are printed.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
const WEEKS = 52;

it(`the counter's signature count is the petition's (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "filing-signatures");
    const where = `${place.name} (${place.key}), world seed ${place.seed}`;
    let core;
    try {
      ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      }));
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${where}: no player can live here`);
      continue;
    }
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
    if (!contest) {
      passed.push(`${where}: no local race the player may file for`);
      continue;
    }
    const filedWith = filingOfficeFor(api, contest.id).filedWith;
    let counter = openBenchFilingVisit(core, playerId, filedWith, 10 * 60);
    const offered = counter.visit.contests.find(
      (row) => row.id === contest!.id,
    );
    expect(offered, `${where}: the counter offers ${contest.id}`).toBeTruthy();
    expect(
      offered!.signatures,
      `${where}: the counter holds a signature count`,
    ).toBeTypeOf("number");
    // A race whose law asks signatures shows the count best; one that asks none is passed over
    // by name until the last draw, which checks whatever it holds.
    if (offered!.signatures === 0 && draw < DRAWS - 1) {
      passed.push(`${where}: the law asks no signatures`);
      continue;
    }
    // Where the clerk's counter has its scene lines (Story's, #11173) the clerk speaks the count from
    // the facts it was handed, or says the law asks none; the counter's count is checked either way.
    if (counter.visit.choices.some((row) => row.key === `pick:${contest.id}`)) {
      counter = chooseAtCounter(core, counter, `pick:${contest.id}`);
      const facts = counter.visit.picked!.facts;
      if (offered!.signatures! > 0)
        expect(facts.signatures?.text, where).toBe(String(offered!.signatures));
      else expect(facts["no-signatures"], where).toBeTruthy();
    }
    const result = fileForOffice(core, playerId, contest.id) as {
      status: string;
      filing?: { id: string };
    };
    expect(result.status, where).not.toBe("refused");
    const petition = petitionOf(api, result.filing!.id);
    process.stdout.write(
      `filing-signatures (GOLDEN_PATH_SEED=${seed}): ${where}, ${contest.title}: counter ${offered!.signatures}, petition ${petition?.needed ?? "none"}${passed.length ? `; passed over: ${passed.join("; ")}` : ""}\n`,
    );
    expect(petition?.needed ?? 0, where).toBe(offered!.signatures);
    return;
  }
  expect.fail(`seed ${seed}: ${passed.join("; ")}`);
}, 600_000);
