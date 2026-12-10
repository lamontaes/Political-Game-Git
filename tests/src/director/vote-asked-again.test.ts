/**
 * The player asks a colleague for their vote a second time (#9369; Account
 * lead, Nov 15: a second ask reads the first from the record and never plays
 * it again word for word). The evening before the roll on the player's bill,
 * the colleague the player asked on an earlier bill on the same question, who
 * voted no on it, is asked again: the opening says they voted against the
 * player's last bill on it, every no says it was asked before, and a second
 * no is let go, never pressed a third time. Banks, Idaho is the one pinned
 * case; the state House case is labeled as forced through dev mode, in a
 * drawn place.
 */
import { randomBytes } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { expect, it } from "vitest";
import { billStage, chooseOwnVote } from "../../../src/bench/bill-stage";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { handleDev } from "../../../src/bench/dev-api";
import { loadDevViews } from "../../../src/bench/dev-views";
import { seatCoveringTown } from "../../../src/core2/office-day-state";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  billOf,
  floorAgendaOn,
  memberKey,
  memberPosition,
  members,
  votesOn,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type {
  CoreEventInput,
  CoreState,
  PersonId,
} from "../../../src/core2/types";
import type { Director } from "../../../src/director/ledger";
import type { ScheduleEntry } from "../../../src/director/scheduling";
import sceneBank from "../../../data/english/parts/scene-talk.json" with { type: "json" };
import { questionSaid } from "../../../src/english/question-names";
import {
  purposeScene,
  replyInScene,
} from "../../../src/director/purpose-scene";

/**
 * Banks, Idaho: a town board; the second ask comes on 2025-03-03, before the
 * roll on the redrafted bill, and no colleague there drafts a bill of their
 * own in a played year, so nothing the player did for them is on the record.
 * Wilmont, Minnesota held a state House case here once (seat 47B drafted HF 66
 * and the player asked 47B again on 2025-05-11, found by a probe, Nov 15); it
 * holds none now, and the state House case is forced in a drawn place (below).
 */
const PINS = [
  {
    name: "Banks, Idaho",
    place: () => drawPlace("probe-va-0", "player-asks-for-a-vote"),
    state: false,
    drafts: 6,
    mostDays: 120,
    backing: false,
  },
] as const;

/**
 * Drawn places tried before the state House case gives up, each named when
 * passed over (drawn-place-tests). Wilmont, Minnesota was pinned here and held
 * no second ask in its played year once the engine asked a colleague only
 * where the count could carry the bill, and a search of drawn places for a
 * second ask in a played year ran past 1,300 seconds; the case is forced
 * through dev mode (below), keeping the pinned case's every assertion, the
 * player's yes behind the second ask included.
 */
const DRAWS = 6;
type Pin = {
  readonly state: boolean;
  readonly drafts: number;
  readonly mostDays: number;
  readonly backing: boolean;
};

function readsAskedBefore(key: string): boolean {
  return (
    (
      sceneBank as unknown as {
        parts: { key: string; uses?: { requiresFacts?: string[] }[] }[];
      }
    ).parts
      .find((part) => part.key === key)
      ?.uses?.some((use) => use.requiresFacts?.includes("asked-before")) ??
    false
  );
}

/** A member's position on a bill, term by term, as printed beside a talk. */
function termsOf(position: Readonly<Record<string, unknown>>): string {
  return Object.entries(position)
    .filter(
      ([key, value]) =>
        typeof value === "number" && value !== 0 && key !== "openingViews",
    )
    .map(([key, value]) => `${key} ${(value as number).toFixed(2)}`)
    .join(", ");
}

/** A talk as the player plays it, the player's choices under "You say:". */
function playedTalk(
  talk: {
    narration: readonly { text: string }[];
    state: { speaker: string; text: string };
    tree: {
      lines: readonly { speaker: string; text: string }[];
      replies: readonly {
        line: { text: string };
        next?: { lines: readonly { speaker: string; text: string }[] };
      }[];
    };
  },
  taken?: number,
): string {
  return [
    ...talk.narration.map((l) => `  ${l.text}`),
    `  ${talk.state.speaker}: ${talk.state.text}`,
    ...talk.tree.lines.map((l) => `  ${l.speaker}: ${l.text}`),
    "  You say:",
    ...talk.tree.replies.flatMap((reply, index) => [
      `    ${index + 1}. ${reply.line.text}${index === taken ? "  (taken)" : ""}`,
      ...(reply.next?.lines.map((l) => `       ${l.speaker}: ${l.text}`) ?? []),
    ]),
  ].join("\n");
}

type Composed = Extract<
  ReturnType<typeof purposeScene>,
  { kind: "composed" }
>["scene"];

/**
 * A second ask played as the player plays it, and every check on it: the
 * opening and every no say it was asked before, a plea that claims the
 * player's yes is offered only where the record holds that yes, and a no
 * to the ask itself leaves only taking it. Where a not-yet is offered, the
 * player leaves it open (or pleads, with their yes behind them).
 */
function playSecondAsk(
  core: CoreState,
  director: Director,
  entry: ScheduleEntry,
  scene: Composed,
  e: CoreEventInput,
  input: {
    asks: readonly CoreEventInput[];
    where: string;
    firstTalk?: string;
  },
): { backing: boolean; deferred?: { billId: string; colleague: string } } {
  const { asks, where, firstTalk } = input;
  const api = coreAPI(core);
  const player = core.playerId as PersonId;
  const colleague = String(e.facts!.askedId);
  let deferred: { billId: string; colleague: string } | undefined;
  // The vote they cast on the bill they were asked about before, from
  // the roll call, so the second ask can be checked against it.
  const before = asks.find(
    (row) =>
      row.facts?.askedId === colleague &&
      String(row.facts?.floorDate) < String(e.facts?.floorDate),
  );
  const beforeBill = before && billOf(api, String(before.facts!.billId));
  const cast = before
    ? votesOn(api, String(before.facts!.billId)).find(
        (v) => v.memberId === colleague,
      )?.vote
    : undefined;
  const subject = beforeBill?.provisions[0]?.question;
  const backing = scene.facts.some((row) => row.key === "read-favor-given");
  const talk = scene.talk;
  // Where they stand on the bill they voted down and on this one,
  // term by term: what moved, if anything, between the two.
  const billId = String(e.facts!.billId);
  const then = memberPosition(api, String(before!.facts!.billId), colleague);
  const now = memberPosition(api, billId, colleague);
  // Their not-yet left open, where it is offered: the player defers
  // to them (or, with their bill's yes behind the player, pleads),
  // and their vote at the roll is what comes of it.
  const pick = (move: string) =>
    talk.tree.replies.findIndex((reply) => reply.line.move === move);
  const defer = backing && pick("plea") >= 0 ? pick("plea") : pick("defer");
  if (defer >= 0) {
    expect(
      replyInScene(core, director, player, entry, [defer], {
        typeKey: "vote-sought",
      }),
      `${where}: the reply is recorded`,
    ).toBeTruthy();
    deferred = { billId, colleague };
  }
  process.stdout.write(
    `VOTE FIRST ASK ${where} ${colleague} (their vote at the roll: ${cast ?? "none"} on ${beforeBill?.number ?? "?"}, a bill on ${subject ? questionSaid(subject) : "?"})\n${firstTalk ?? ""}\nVOTE ASKED AGAIN ${where} ${core.date} (the player's yes on a bill of theirs on the record: ${backing ? "yes" : "no"})\n   terms on the bill they voted down: ${termsOf(then)}\n   terms on this bill: ${termsOf(now)}\n${playedTalk(talk, defer >= 0 ? defer : undefined)}\n`,
  );
  expect(
    readsAskedBefore(talk.narration[0]!.parts[0]!),
    `${where}: ${talk.narration[0]!.text}`,
  ).toBe(true);
  // Every no to the ask itself, or to asking again, says it was asked
  // before (a no to staying out of the room answers that ask instead).
  const noes = [
    talk.tree.lines[0]!,
    ...talk.tree.replies
      .filter((reply) => ["plea", "press"].includes(reply.line.move))
      .flatMap((reply) => reply.next?.lines ?? []),
  ].filter((line) => line.move === "refuse");
  for (const line of noes)
    expect(readsAskedBefore(line.parts[0]!), `${where}: ${line.text}`).toBe(
      true,
    );
  // A plea that claims a past act is offered only where the record
  // holds the player's yes on a bill of theirs.
  if (!backing)
    expect(
      talk.tree.replies.map((reply) => reply.line.move),
      where,
    ).not.toContain("plea");
  if (talk.tree.lines[0]!.move === "refuse")
    expect(
      talk.tree.replies.map((reply) => reply.line.move),
      where,
    ).toEqual(["accept"]);
  return { backing, ...(deferred ? { deferred } : {}) };
}

/**
 * One place's played year: the second asks played there and how many had the
 * player's yes behind them. Null where the place holds no body to play it in.
 */
function trial(
  place: { name: string; key: string; seed: string },
  pin: Pin,
): { played: number; backed: number; where: string } | null {
  const where = `${place.name} (${place.key}), world seed ${place.seed}`;
  setBookkeeping(false);
  const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const full = (officeId: string) =>
    members(api, officeId)
      .map(memberKey)
      .filter((id) => core.people.get(id)?.alive)
      .sort();
  const body = [
    ...new Map(
      townSeats(api)
        .filter(
          (row) =>
            (pin.state
              ? row.office.level === "state" &&
                row.office.kind.startsWith("legislature-")
              : ["city", "county", "township"].includes(row.office.level)) &&
            full(row.office.id).length > 2,
        )
        .map((row) => [row.office.id, row.office] as const),
    ).values(),
  ].sort((a, b) => full(b.id).length - full(a.id).length)[0];
  if (!body) return null;
  const seated = full(body.id);
  core.playerId = seated[0]! as PersonId;
  const player = core.playerId;
  for (const id of pin.state ? [player] : seated) {
    core.focusPersonIds.add(id as PersonId);
    director.watch(core, id as PersonId);
  }
  const asks: CoreEventInput[] = [];
  api.subscribeEvents("vote-asked-again", ["vote-ahead"], (_, e) => {
    if (e.facts?.askerId === player) asks.push(e);
  });
  const draft = (question: string) => {
    try {
      seatAct(core, player, {
        kind: "draft",
        officeId: body.id,
        question,
        value: 1,
      });
    } catch {
      // A question the body cannot take now is passed over.
    }
  };
  const questions = seatView(core, player).questions;
  for (const question of questions.slice(0, pin.drafts)) draft(question);
  // After a roll where a colleague the player asked voted no, the player
  // drafts again on that question.
  const firstTalks = new Map<string, string>();
  const redrafted = new Set<string>();
  const checked = new Set<string>();
  let played = 0;
  let backed = 0;
  const deferred: { billId: string; colleague: string }[] = [];
  const told = new Set<string>();
  // The player votes yes, through their own seat, on every colleague's own
  // bill as it comes to the floor: what a plea may later say they did.
  const votedFor = new Set<string>();
  for (
    let day = 1;
    day <= pin.mostDays &&
    (!played || told.size < deferred.length || (pin.backing && !backed));
    day += 1
  ) {
    for (const ahead of [0, 1])
      for (const bill of floorAgendaOn(
        api,
        makeIsoDate(addDays(makeIsoDate(core.date), ahead)),
      )) {
        if (bill.sponsorId === player || votedFor.has(bill.id)) continue;
        if (!billStage(core, bill.id, player).yours.mayChoose) continue;
        chooseOwnVote(core, bill.id, "yes");
        votedFor.add(bill.id);
      }
    advanceCore(core, addDays(makeIsoDate(gameStartDate()), day));
    // What came of a not-yet the player left open: their vote at the roll.
    for (const { billId, colleague } of deferred) {
      const vote = votesOn(api, billId).find(
        (row) => row.memberId === colleague,
      )?.vote;
      if (!vote || told.has(billId + colleague)) continue;
      told.add(billId + colleague);
      process.stdout.write(
        `VOTE AFTER ${where} ${[core.people.get(colleague as PersonId)?.givenName, core.people.get(colleague as PersonId)?.familyName].join(" ")} on ${billOf(api, billId)?.number}: at the roll, ${vote}\n`,
      );
    }
    for (const e of asks) {
      const billId = String(e.facts!.billId);
      const question = billOf(api, billId)?.provisions[0]?.question;
      const vote = votesOn(api, billId).find(
        (v) => v.memberId === e.facts!.askedId,
      );
      if (vote?.vote === "no" && question && !redrafted.has(question)) {
        redrafted.add(question);
        draft(question);
      }
    }
    for (const e of asks) {
      if (checked.has(e.id) || String(e.facts?.floorDate) <= core.date)
        continue;
      checked.add(e.id);
      const book = director.ledger.people.get(player)!;
      const entry = book.schedule.find((row) => row.momentId.includes(e.id));
      if (!entry) continue;
      const result = purposeScene(core, director, player, entry, {
        typeKey: "vote-sought",
      });
      if (result?.kind !== "composed") continue;
      const colleague = String(e.facts!.askedId);
      if (!result.scene.facts.some((row) => row.key === "asked-before")) {
        firstTalks.set(colleague, playedTalk(result.scene.talk));
        continue;
      }
      const second = playSecondAsk(core, director, entry, result.scene, e, {
        asks,
        where,
        firstTalk: firstTalks.get(colleague),
      });
      if (second.backing) backed += 1;
      played += 1;
      if (second.deferred) deferred.push(second.deferred);
    }
  }
  return { played, backed, where };
}

function secondAskIsRemembered(pin: (typeof PINS)[number]): void {
  const place = pin.place();
  expect(place.name).toBe(pin.name);
  const result = trial(place, pin);
  expect(result?.played, `${place.name}: no second ask played`).toBeGreaterThan(
    0,
  );
  if (pin.backing)
    expect(
      result?.backed,
      `${place.name}: a second ask with the player's yes behind it`,
    ).toBeGreaterThan(0);
}

// Banks, Idaho was marked failing once the cut of Nov 17 left the second
// ask's lines unwritten (CTO, Nov 19 00:38Z on #9750); Story's lines are
// written and it plays, so it is checked as passing.
for (const pin of PINS)
  it(
    `a colleague asked again for their vote says they were asked before (${pin.name})`,
    { timeout: 170_000 },
    () => secondAskIsRemembered(pin),
  );

function request(method: string, input?: unknown): IncomingMessage {
  const text = input === undefined ? "" : JSON.stringify(input);
  return {
    method,
    async *[Symbol.asyncIterator]() {
      if (text) yield text;
    },
  } as unknown as IncomingMessage;
}

/**
 * The state House case, labeled: forced through dev mode, in a drawn place.
 * Both asks come from the scene view's force control (POST
 * scene-trace/force, the `sought` recipe in dev-force-legislature.ts), which
 * writes only through the legislature's own calls: the player's bill one
 * vote short, the player's count asking the colleague whose vote it needs,
 * their no at the roll; then a bill of theirs with the player's yes, and the
 * player's next bill on the same question, where the count asks them again.
 * A drawn state House holds this rarely in a played year (one in nine at 12
 * drafts, Backlog's measure on #10377, Dec 10), so the case is brought about
 * rather than waited for. A place where the force cannot run is passed over
 * by name with its reason; a second ask the scene does not remember fails.
 */
it(
  "a colleague asked again for their vote says they were asked before (a drawn state House, both asks forced through dev mode)",
  { timeout: 1_300_000 },
  async () => {
    const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    setBookkeeping(false);
    await loadDevViews();
    const passed: string[] = [];
    for (let attempt = 0; attempt < DRAWS; attempt += 1) {
      const place = drawPlace(seed, `vote-asked-again:${attempt}`);
      const where = `${place.name} (${place.key}), world seed ${place.seed}`;
      let world: ReturnType<typeof buildBenchWorld>;
      try {
        world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      } catch (error) {
        // A place where no player can live is passed over by name
        // (drawn-place-tests).
        if (!(error instanceof NoPlayerHereError)) throw error;
        passed.push(`${where}: ${error.message}`);
        continue;
      }
      const { core, director } = world;
      const api = coreAPI(core);
      if (!seatCoveringTown(api, "legislator")) {
        passed.push(`${where}: no state House seat covers the town`);
        continue;
      }
      const player = world.playerId as PersonId;
      director.watch(core, player);
      const asks: CoreEventInput[] = [];
      api.subscribeEvents("vote-asked-again", ["vote-ahead"], (_, e) => {
        if (e.facts?.askerId === player) asks.push(e);
      });
      const force = async () => {
        let answer: { status: number; value: unknown } | undefined;
        await handleDev(
          request("POST", { typeKey: "vote-sought" }),
          new URL("http://bench/api/dev/scene-trace/force"),
          (status, value) => (answer = { status, value }),
          () => ({ core, director, placeId: world.placeId }),
        );
        expect(
          answer!.status,
          `${where}: ${JSON.stringify(answer!.value)}`,
        ).toBe(200);
        return answer!.value as { why: string | null; written: string[] };
      };

      // The first ask, which the colleague answers with their no at the roll.
      const first = await force();
      if (first.why) {
        passed.push(`${where}: the first ask: ${first.why}`);
        continue;
      }
      const firstAsk = asks.at(-1)!;
      const colleague = String(firstAsk.facts!.askedId);
      const firstBill = String(firstAsk.facts!.billId);
      for (
        let day = 0;
        day < 30 &&
        !votesOn(api, firstBill).some((v) => v.memberId === colleague);
        day += 1
      )
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const theirNo = votesOn(api, firstBill).find(
        (v) => v.memberId === colleague,
      )?.vote;
      if (theirNo !== "no") {
        passed.push(
          `${where}: the first bill's roll held no no from the colleague asked (${theirNo ?? "no roll in 30 days"})`,
        );
        continue;
      }

      // The second ask: a bill of theirs with the player's yes, then the
      // player's next bill on the same question.
      const second = await force();
      if (second.why) {
        passed.push(`${where}: the second ask: ${second.why}`);
        continue;
      }
      const e = asks.at(-1)!;
      expect(
        e.facts?.askedId,
        `${where}: the second ask goes to the colleague asked first`,
      ).toBe(colleague);
      const entry = director.ledger.people
        .get(player)!
        .schedule.find((row) => row.momentId.includes(e.id));
      expect(entry, `${where}: the second ask is staged`).toBeTruthy();
      const result = purposeScene(core, director, player, entry!, {
        typeKey: "vote-sought",
      });
      expect(result?.kind, `${where}: the second ask is composed`).toBe(
        "composed",
      );
      if (result?.kind !== "composed") return;
      expect(
        result.scene.facts.some((row) => row.key === "asked-before"),
        `${where}: the second ask cites the first (asked-before)`,
      ).toBe(true);
      const played = playSecondAsk(core, director, entry!, result.scene, e, {
        asks,
        where: `${where} (forced through dev mode)`,
      });
      expect(
        played.backing,
        `${where}: a second ask with the player's yes behind it`,
      ).toBe(true);
      process.stdout.write(
        `VOTE ASKED AGAIN FORCED ${where} after ${passed.length} places passed over: ${passed.join("; ") || "none"}\n`,
      );
      return;
    }
    expect.fail(
      `no drawn state House could host the forced second ask in ${DRAWS} places (seed ${seed}): ${passed.join("; ")}`,
    );
  },
);
