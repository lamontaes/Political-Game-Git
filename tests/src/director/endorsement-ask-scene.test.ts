import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { billCatalog, provisionFor } from "../../../src/core2/bill-catalog";
import { advanceCore } from "../../../src/core2/life";
import {
  LEGISLATURE_MODULE_ID,
  draftBill,
  memberKey,
  members,
  obligationsOwedTo,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import {
  ENDORSEMENT_ASKED_EVENT,
  endorsementsOf,
} from "../../../src/core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  openContests,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import { filingClerkFor } from "../../../src/core2/modules/filing-clerk";
import { lawChain } from "../../../src/core2/modules/laws";
import { applyCoreEvent, coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";

// A candidate's campaign asks the people closest to them for an endorsement
// each turn; the player was skipped. Now the player is asked in a scene
// (endorsement-ask), the endorsement row says "asked" until their reply, and
// the reply writes the yes or the no.
// Pinned (owner ruling: a test names its place and world seed from data, and
// never draws at run time): Loving, New Mexico (3544420), the seed the
// carried donor-ask test names.
const PLACE = {
  key: "3544420",
  name: "Loving, New Mexico",
  seed: "d1ef254b96157871fa107765d9300048c2d5d9e252b59d2ae19b810ed8cc83be",
};
const where = `${PLACE.name} (${PLACE.key}), seed ${PLACE.seed}`;

function world(favor = false) {
  setBookkeeping(false);
  const { core, director } = buildBenchWorld(PLACE.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: PLACE.key,
  });
  const api = coreAPI(core);
  const playerId = core.playerId as PersonId;
  const player = core.people.get(playerId)!;
  director.watch(core, playerId);
  const open = () =>
    [...openContests(api)].sort(
      (a, b) =>
        a.electionDate.localeCompare(b.electionDate) ||
        a.id.localeCompare(b.id),
    );
  for (let day = 0; !open().length && day < 365; day += 7)
    advanceCore(core, addDays(makeIsoDate(core.date), 7));
  // A favor is owed over a bill before the race's own body: a body with
  // members to sponsor one.
  const race = (
    favor
      ? open().find((row) =>
          townSeats(api).some(
            (seat) =>
              seat.office.id === row.officeId &&
              members(api, row.officeId).length > 1,
          ),
        )
      : open()[0]
  ) as ContestRow | undefined;
  const clerkId = race ? filingClerkFor(api, race.id)?.personId : undefined;
  const town = lawChain(api).townPlaceId;
  // The first adult the player knows (their circle, by id) who files.
  const circle = [...new Set([...player.familyIds, ...player.knownIds])]
    .sort()
    .map((id) => core.people.get(id))
    .filter(
      (p) =>
        p &&
        p.alive &&
        p.id !== clerkId &&
        p.placeId === town &&
        ageOnDate(p.birthDate, core.date) >= 18,
    );
  const candidate = race
    ? circle.find((p) =>
        ["petitioning", "on-ballot"].includes(
          fileCandidacy(api, {
            personId: p!.id,
            contestId: race.id,
            platform: [],
          }).status ?? "",
        ),
      )
    : undefined;
  if (!race || !candidate)
    throw new Error(`${where}: no one the player knows filed for a race`);
  const filing = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .rows() as unknown as FilingRow[]
  ).find((row) => row.personId === candidate.id)!;
  // Edge case by hand (a fixture, not a played deal): the player owes the
  // candidate a favor from a deal over a bill the body has before it.
  let obligationId: string | undefined;
  if (favor) {
    const sponsor = members(api, race.officeId)[0]!;
    const policy = billCatalog(api, race.level as "city" | "county" | "state")
      .flatMap((subject) => subject.topics.flatMap((t) => t.policies))
      .find((row) => row.kind === "policy-question" && row.authority.allowed)!;
    const bill = draftBill(api, {
      bodyOfficeId: race.officeId,
      sponsorId: memberKey(sponsor),
      provisions: [provisionFor({ policyId: policy.id, operation: "enact" })],
    });
    obligationId = `obligation:${bill.id}:${candidate.id}:fixture`;
    api
      .moduleState(LEGISLATURE_MODULE_ID)
      .table("obligations")
      .put({
        id: obligationId,
        owedBy: playerId,
        owedTo: candidate.id,
        kind: "trade",
        billId: bill.id,
        measure: bill.number,
        date: core.date,
        settled: false,
      } as never);
  }
  return {
    core,
    director,
    api,
    race,
    filing,
    candidate,
    playerId,
    obligationId,
  };
}

function asked(ctx: ReturnType<typeof world>) {
  const { core, api, filing, candidate, playerId } = ctx;
  const rowId = `endorsement:${filing.id}:${playerId}`;
  for (
    let day = 0;
    day < 60 &&
    !endorsementsOf(api, filing.id).some((row) => row.speakerId === playerId);
    day += 1
  )
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
  const row = endorsementsOf(api, filing.id).find(
    (r) => r.speakerId === playerId,
  );
  expect(
    row,
    `${where}: the player was never asked (${filing.id})`,
  ).toBeTruthy();
  expect(row!.id).toBe(rowId);
  expect(row!.answer).toBe("asked");
  expect(row!.askerId).toBe(candidate.id);
  const record = [...core.durableLog.values()]
    .filter(
      (r) =>
        r.kind === ENDORSEMENT_ASKED_EVENT && r.facts?.endorsementId === rowId,
    )
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  expect(record, `${where}: no endorsement-asked record`).toBeTruthy();
  expect(record!.personIds).toEqual([candidate.id, playerId]);
  return { row: row!, record: record!, rowId };
}

// The campaign reads a confirmed endorsement from the scene.reply record.
// A request that has not been answered must leave the row pending.
function answer(
  ctx: ReturnType<typeof world>,
  recordId: string,
  move: "agree" | "decline",
) {
  const { core, director, playerId, candidate } = ctx;
  const book = director.ledger.people.get(playerId)!;
  const entry = book.schedule.find(
    (e) => book.momentsById.get(e.momentId)?.causeId === recordId,
  );
  expect(entry?.bindings.some((b) => b.typeKey === "endorsement-ask")).toBe(
    true,
  );
  const id = "B001b:" + entry!.momentId;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [playerId, candidate.id],
    placeId: core.people.get(playerId)!.placeId,
    facts: {
      causeId: recordId,
      typeKey: "endorsement-ask",
      page: "B001b",
      move,
    },
    source: { tag: "SOURCED", citation: recordId, asOf: core.date },
  });
  expect(core.durableLog.get(id)?.facts?.causeId).toBe(recordId);
}
const endorsed = (ctx: ReturnType<typeof world>, rowId: string) =>
  [...ctx.core.durableLog.values()].some(
    (r) => r.kind === "campaign-endorsed" && r.facts?.endorsementId === rowId,
  );

const answerOf = (ctx: ReturnType<typeof world>) =>
  endorsementsOf(ctx.api, ctx.filing.id).find(
    (r) => r.speakerId === ctx.playerId,
  )!.answer;

it(`the player is asked and a yes endorses, in public (${PLACE.name})`, () => {
  const ctx = world();
  const { rowId, record } = asked(ctx);
  expect(endorsed(ctx, rowId)).toBe(false);
  answer(ctx, record.id, "agree");
  expect(answerOf(ctx)).toBe("yes");
  expect(endorsed(ctx, rowId)).toBe(true);
}, 600_000);

it(`a no is kept as the row's answer and nothing is said in public (${PLACE.name})`, () => {
  const ctx = world();
  const { rowId, record } = asked(ctx);
  answer(ctx, record.id, "decline");
  expect(answerOf(ctx)).toBe("no");
  expect(endorsed(ctx, rowId)).toBe(false);
  // It is not asked again: the days pass and the one row stands.
  advanceCore(ctx.core, addDays(makeIsoDate(ctx.core.date), 40));
  expect(answerOf(ctx)).toBe("no");
}, 600_000);

it(`an unanswered request returns on the same endorsement row (${PLACE.name})`, () => {
  const ctx = world();
  const first = asked(ctx);

  expect(answerOf(ctx)).toBe("asked");
  for (
    let day = 0;
    day < 60 &&
    ![...ctx.core.durableLog.values()].some(
      (r) =>
        r.kind === ENDORSEMENT_ASKED_EVENT &&
        r.facts?.endorsementId === first.rowId &&
        r.id !== first.record.id,
    );
    day += 1
  )
    advanceCore(ctx.core, addDays(makeIsoDate(ctx.core.date), 1));
  const back = [...ctx.core.durableLog.values()].find(
    (r) =>
      r.kind === ENDORSEMENT_ASKED_EVENT &&
      r.facts?.endorsementId === first.rowId &&
      r.id !== first.record.id,
  );
  expect(back, `${where}: the put-off never came back`).toBeTruthy();
  expect(back!.facts?.again).toBe("yes");
  answer(ctx, back!.id, "agree");
  expect(answerOf(ctx)).toBe("yes");
}, 900_000);

it(`a favor the player owes is asked by name, a no is final, and a yes settles it (${PLACE.name})`, () => {
  const no = world(true);
  const ask = asked(no);
  expect(ask.record.facts?.obligationId).toBe(no.obligationId);
  expect(ask.record.facts?.billId).toBeTruthy();
  answer(no, ask.record.id, "decline");
  expect(answerOf(no)).toBe("no");
  // The no is final: the favor is not owed any more, and no later
  // campaign of the candidate's calls it in again.
  expect(
    obligationsOwedTo(no.api, no.candidate.id).map((o) => o.id),
  ).not.toContain(no.obligationId);
  advanceCore(no.core, addDays(makeIsoDate(no.core.date), 40));
  expect(answerOf(no)).toBe("no");

  const yes = world(true);
  const ask2 = asked(yes);
  answer(yes, ask2.record.id, "agree");
  expect(answerOf(yes)).toBe("yes");
  expect(
    obligationsOwedTo(yes.api, yes.candidate.id).map((o) => o.id),
  ).not.toContain(yes.obligationId);
}, 900_000);
