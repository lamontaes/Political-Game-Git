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
import { campaignParameter } from "../../../src/core2/campaign-data";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  PETITION_SHORT_EVENT,
  petitionShiftYield,
  signaturesToGather,
} from "../../../src/core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  petitionOf,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { DevMode } from "../../../src/bench/dev-mode";
import {
  purposeScene,
  replyInScene,
} from "../../../src/director/purpose-scene";
import { composeScene } from "../../../src/director/scene";
import type { TreeNode } from "../../../src/director/scene-talk";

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

/** Lines under a node, with the reply that led to each. */
function lines(node: TreeNode | null, path: string[], out: string[]): void {
  if (!node) return;
  for (const line of node.lines)
    out.push(`${path.join(" > ")} => ${line.text}`);
  if (node.end?.close)
    out.push(`${path.join(" > ")} => ${node.end.close.text}`);
  for (const reply of node.replies) {
    out.push(`${path.join(" > ")} ? ${reply.line.text}`);
    lines(reply.next, [...path, `"${reply.line.text}"`], out);
  }
}

type Case = ReturnType<typeof filer>;

/**
 * Plays days until the record is written, or the deadline passes. A player
 * with `helped` says yes to the offers of help that come (the game's own
 * manager-offer and offer-help scenes), as a player who wants a helper would;
 * the others leave every offer unanswered.
 */
function playToTold(world: Case): string | undefined {
  const { core, api, director, me, filing } = world;
  const petition = petitionOf(api, filing.id)!;
  const answered = new Set<string>();
  while (core.date <= petition.due && !core.durableLog.has(toldId(filing.id))) {
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    if (!world.helped) continue;
    const book = director.ledger.people.get(me)!;
    for (const entry of book.schedule)
      for (const binding of entry.bindings) {
        if (!["manager-offer", "offer-help"].includes(binding.typeKey))
          continue;
        const key = `${entry.momentId}:${binding.typeKey}`;
        if (answered.has(key)) continue;
        const result = purposeScene(core, director, me, entry, {
          typeKey: binding.typeKey,
        });
        if (result?.kind !== "composed") continue;
        const yes = result.scene.talk.tree.replies.findIndex(
          (r) => r.line.move === "agree",
        );
        if (yes < 0) continue;
        answered.add(key);
        const said = result.scene.talk.tree.replies[yes]!;
        write(
          `Played ask on ${core.date} (${binding.typeKey}): ${core.people.get(result.scene.askerId)!.givenName} offers. Opener: ${result.scene.talk.state.text}\nYou say: "${said.line.text}" => ${said.next?.lines.map((l) => l.text).join(" ") ?? ""}\n`,
        );
        replyInScene(core, director, me, entry, [yes], {
          typeKey: binding.typeKey,
        });
      }
  }
  return core.durableLog.has(toldId(filing.id)) ? core.date : undefined;
}

function stagedEntry(world: Case) {
  const { director, me } = world;
  const book = director.ledger.people.get(me)!;
  return book.schedule.find((entry) => {
    const moment = book.momentsById.get(entry.momentId);
    return (
      moment &&
      entry.bindings.some((b) => b.typeKey === "petition-short") &&
      moment.causeId === toldId(world.filing.id)
    );
  });
}

/** Tells the player, writes the arithmetic and the whole talk to the played file, returns the composed scene. */
function told(world: Case, label: string, seed: string = SEED) {
  const { core, api, director, me, filing } = world;
  const petition = petitionOf(api, filing.id)!;
  const gather = signaturesToGather(api, filing.id);
  const day = playToTold(world);
  expect(day, `${PLACE} ${seed} ${label}: told as short`).toBeDefined();
  const record = core.durableLog.get(toldId(filing.id))!;
  const f = record.facts as Readonly<Record<string, string>>;
  expect(f.tellerKind, `${seed} ${label}: told by`).toBe(
    world.helped ? "helper" : "clerk",
  );
  write(
    `## ${label}: ${PLACE} ${seed}, needed ${petition.needed}, a campaign gathers ${gather}, due ${petition.due}. A canvass shift adds ${petitionShiftYield()} (${campaignParameter("playerCanvassHours")} hours x ${campaignParameter("doorsPerCanvasserHour")} doors an hour x ${campaignParameter("petitionSignOpenness")} sign).\nTold on ${day} by ${f.tellerKind} ${f.tellerId}: ${f.signed} signed of ${f.gathers}, ${f.daysLeft} days left, the days after the next turn can add ${f.canAddAfterNextTurn} against a gap of ${Number(f.gathers) - Number(f.signed)}.\n`,
  );
  const entry = stagedEntry(world);
  if (!entry) {
    const book = director.ledger.people.get(me)!;
    const mine = book.schedule.filter(
      (e) => book.momentsById.get(e.momentId)?.causeId === toldId(filing.id),
    );
    throw new Error(
      `${label}: not staged; entries ${JSON.stringify(mine.map((e) => ({ outcome: e.outcome, coverage: e.coverage, closed: e.closed, heldBack: e.heldBack, bindings: e.bindings.map((b) => b.typeKey) })))}; moments ${book.moments.filter((m) => m.causeId === toldId(filing.id)).length}`,
    );
  }
  const result = purposeScene(core, director, me, entry!, {
    typeKey: "petition-short",
  });
  expect(result?.kind, result?.kind === "skipped" ? result.reason : "").toBe(
    "composed",
  );
  if (result?.kind !== "composed") throw new Error("not composed");
  const staged = composeScene(core, director, me, entry);
  write(
    `Lead (${staged?.setting.kind}): ${staged?.narration.map((line) => line.text).join(" ") || "(none)"}`,
  );
  const all: string[] = [];
  lines(result.scene.talk.tree, [], all);
  write(
    `Narration: ${result.scene.talk.narration.map((line) => line.text).join(" ") || "(none)"}\nOpener: ${result.scene.talk.state.text}\n\n${all.join("\n")}\n`,
  );
  return { entry: entry!, scene: result.scene, record, day: day! };
}

/**
 * Seed scan-1 of this town is a world where a volunteer fills the petition on their own
 * (found by a script outside the test: of scan-1 to scan-16, 10 are filled by volunteers and
 * 6 told short on Train a2cbd213, 9 and 7 on f26c10de, 10 and 6 on b6c9feab21, so the rate
 * held and only the seed moved). It was scan-25 until the Train's opening-savings folds moved
 * who volunteers in that world; the petition is on pace by play, with nothing written by the test.
 */
const ON_PACE_SEED = "scan-1";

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
