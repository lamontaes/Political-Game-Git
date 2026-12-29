import { expect, it } from "vitest";
import { fileForOffice, governmentView } from "../../../src/bench/government";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { takeCampaignDayChoice } from "../../../src/core2/campaign-day";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  campaignFor,
  PETITION_SHORT_EVENT,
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
import { DevMode } from "../../../src/bench/dev-mode";
const PLACE = "3972242";
const SEED = "scan-3";
function filer(seed: string = SEED) {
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
    filedOn: core.date,
  };
}

const toldId = (filingId: string) => `${PETITION_SHORT_EVENT}:${filingId}`;
type Case = ReturnType<typeof filer>;
function playToTold(world: Case): string | undefined {
  const { core, api, filing } = world;
  const petition = petitionOf(api, filing.id)!;
  while (core.date <= petition.due && !core.durableLog.has(toldId(filing.id))) {
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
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

function told(world: Case, label: string, seed: string = SEED) {
  const { core, director, me, filing } = world;
  const day = playToTold(world);
  expect(day, `${PLACE} ${seed} ${label}: told as short`).toBeDefined();
  const record = core.durableLog.get(toldId(filing.id))!;
  const f = record.facts as Readonly<Record<string, string>>;
  expect(f.tellerKind).toBe("clerk");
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
  return { entry, record };
}
function startedByHand(
  world: Case,
  hours: number,
  short: "needed" | "gathers",
) {
  const { api, filing } = world;
  takeCampaignDayChoice(api, filing.id, "canvass", { hours });
  const petition = petitionOf(api, filing.id)!;
  expect(petition.signed).toBeGreaterThan(0);
  expect(petition.signed).toBeLessThan(
    short === "needed" ? petition.needed : signaturesToGather(api, filing.id),
  );
}

const doorsOf = (world: Case) =>
  campaignFor(world.api, world.filing.id).doorsKnockedCount ?? 0;
it("a short petition records the clerk warning before any door is walked", () => {
  const world = filer();
  const before = doorsOf(world);
  const { record } = told(world, "clerk");
  expect(doorsOf(world)).toBe(before);
  expect(record.facts?.tellerKind).toBe("clerk");
  expect(record.facts?.started).toBe("no");
}, 120_000);
it("the clerk records a partially signed petition", () => {
  const started = filer();
  startedByHand(started, 0.5, "needed");
  const a = told(
    started,
    "Clerk, some names but fewer than the office requires",
  );
  expect(a.record.facts?.tellerKind).toBe("clerk");
  expect(a.record.facts?.started).toBe("yes");
  expect(Number(a.record.facts?.signed)).toBeLessThan(
    Number(a.record.facts?.needed),
  );
}, 330_000);

it("a clerk says nothing when the names already meet what the office requires", () => {
  const world = filer();
  const { core, api, filing } = world;
  takeCampaignDayChoice(api, filing.id, "canvass", { hours: 1 });
  const petition = petitionOf(api, filing.id)!;
  expect(
    petition.signed,
    "an hour of canvass met the requirement",
  ).toBeGreaterThanOrEqual(petition.needed);
  expect(playToTold(world), "nothing told").toBeUndefined();
  advanceCore(core, addDays(makeIsoDate(petition.due), 1));
}, 110_000);

/**
 * Seed scan-1 of this town is a world where a volunteer fills the petition on their own
 * (found by a script outside the test: of scan-1 to scan-16, 10 are filled by volunteers and
 * 6 told short on Train a2cbd213, 9 and 7 on f26c10de, 10 and 6 on b6c9feab21, so the rate
 * held and only the seed moved). It was scan-25 until the Train's opening-savings folds moved
 * who volunteers in that world; the petition is on pace by play, with nothing written by the test.
 */
const ON_PACE_SEED = "scan-1";

it("a petition the count has filled by play is never told", () => {
  const world = filer(ON_PACE_SEED);
  const { core, api, filing } = world;
  const petition = petitionOf(api, filing.id)!;
  const gather = signaturesToGather(api, filing.id);
  expect(playToTold(world), "nothing told").toBeUndefined();
  advanceCore(core, addDays(makeIsoDate(petition.due), 1));
  const after = petitionOf(api, filing.id)!;
  expect(
    after.signed,
    `${PLACE} ${ON_PACE_SEED}: the petition filled with no act of the player's`,
  ).toBeGreaterThanOrEqual(gather);
  expect(campaignFor(api, filing.id).volunteerIds.length).toBeGreaterThan(0);
  expect(core.durableLog.has(toldId(filing.id))).toBe(false);
}, 120_000);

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
  // A petition on pace by play is never told, and the control says so.
  const onPace = filer(ON_PACE_SEED);
  const none = new DevMode(
    onPace.core,
    onPace.director,
    undefined,
    PLACE,
  ).petitionShort(onPace.filing.id);
  expect(none.told).toBeNull();
}, 220_000);
