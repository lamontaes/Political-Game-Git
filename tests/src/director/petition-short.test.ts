/**
 * A filed player whose petition is behind is told so, once, by someone who
 * would really say it, and the answer is theirs (owner, Oct 14: "No engine
 * accepts a job, a home, a filing or any choice for the controlled person; the
 * engine offers, the player decides"). Pinned at Sherrodsville, Ohio
 * (3972242, seed "scan-3"): the first council petition needs 10 signatures
 * and a campaign gathers 10 (`signaturesToGather`: the clerk's count plus the signers off the roll, none here; it was 15 under the deleted half-again cushion), and nobody else is walking
 * the player's petition. The record is written on the last turn on which a
 * canvass shift a day (`petitionShiftYield`) can still close the gap; a
 * petition the count has filled never gets one. A yes ("I'll go out and knock
 * on doors") takes the player's canvass day; a no changes nothing, whether the clerk
 * presses once more (PRESS_SEED) or lets it go (SEED).
 * Nov 16 re-pin, Train a2cbd213: the first-bad folds moved who the clerk is and who volunteers
 * (the player's start at 18 or older, #9684; the opening savings, #9645 and #9657). Before it,
 * the clerk at SEED pressed, and scan-25 was the on-pace world; the cushion deletion changed neither
 * (the cushion row set to 0 at f26c10de leaves the clerk pressing at scan-3, 4 and 14).
 * NOT a one-minute test: the town's own days from the start date to the filing
 * window are the only way to a real petition (about 4 minutes each case).
 * PETITION_SHORT_PLAYED=<file> keeps the played talks and the arithmetic.
 * Limits are twice the slower of the test alone and beside another run (Nov 16, Train a2cbd213, alone,
 * seconds): 56, 108, 53, 162, 54, 58, 108 and, for the other worlds' talks, 632 alone / 646 beside
 * the others. Each case plays about 100 days of a town, so the limits are long.
 */
import { appendFileSync } from "node:fs";
import { expect, it } from "vitest";
import { fileForOffice, governmentView } from "../../../src/bench/government";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { PETITION_SHORT_EVENT } from "../../../src/core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { DevMode } from "../../../src/bench/dev-mode";

const PLACE = "3972242";
const SEED = "scan-3";
const OUT = process.env.PETITION_SHORT_PLAYED;
const write = (text: string) => {
  if (OUT) appendFileSync(OUT, `${text}\n`);
};

function filer(seed: string = SEED, helped = false) {
  setBookkeeping(false);
  const world = buildBenchWorld(seed, gameStartDate(), {
    twoLevel: true,
    placeKey: PLACE,
  });
  const { core, director } = world;
  const api = coreAPI(core);
  const contest = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  )
    .filter((c) => /:council:/.test(c.officeId + c.id))
    .sort((a, b) => a.id.localeCompare(b.id))[0]!;
  advanceToRaceFiling(core, contest);
  const candidates = [...core.people.values()]
    .filter(
      (p) =>
        p.alive &&
        [...(core.households.get(p.householdId)?.memberIds ?? [])].length > 1,
    )
    .map((p) => p.id)
    .sort();
  let entrant: PersonId | undefined;
  let contestId = "";
  for (const id of candidates) {
    const open = governmentView(core, id).contests.find((row) =>
      row.checks.every((check) => check.met),
    );
    if (open) {
      entrant = id;
      contestId = open.contest.id;
      break;
    }
  }
  expect(entrant, `${PLACE} ${SEED}: a person with a race open`).toBeDefined();
  (core as { playerId?: string }).playerId = entrant!;
  director.watch(core, entrant!);
  fileForOffice(core, entrant!, contestId);
  const filing = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .rows() as unknown as FilingRow[]
  ).find((f) => f.personId === entrant && f.contestId === contestId)!;
  return {
    core,
    api,
    director,
    me: entrant!,
    filing,
    helped,
    filedOn: core.date,
  };
}

const toldId = (filingId: string) => `${PETITION_SHORT_EVENT}:${filingId}`;

it("dev mode brings on the offer and traces what the engine read", () => {
  const { core, director, filing } = filer();
  const dev = new DevMode(core, director, undefined, PLACE);
  const result = dev.petitionShort(filing.id);
  expect(result.told, "dev mode advanced to the day the engine told them").toBe(
    "2025-08-03",
  );
  expect(result.tellerKind).toBe("clerk");
  expect(result.signed).toBe(0);
  expect(result.gathers).toBe(10);
  expect(result.canAddAfterNextTurn).toBe(0);
  expect(core.durableLog.has(toldId(filing.id))).toBe(true);
  const labels = controls.devCampaign;
  write(
    `## Dev mode, a petition that falls behind: the button "${labels.petitionBehind}" advanced to ${result.told}; the line shown: "${labels.petitionTold}". Told by the ${result.tellerKind}; ${result.signed} of ${result.gathers} signed, ${result.daysLeft} days left.\n`,
  );
  // A petition on pace by play is never told, and the control says so.
  const onPace = filer(ON_PACE_SEED);
  const none = new DevMode(
    onPace.core,
    onPace.director,
    undefined,
    PLACE,
  ).petitionShort(onPace.filing.id);
  expect(none.told).toBeNull();
  write(
    `## Dev mode, a petition that meets the requirement: the button "${labels.petitionBehind}"; the line shown: "${labels.petitionNotTold}".\n`,
  );
}, 220_000);
