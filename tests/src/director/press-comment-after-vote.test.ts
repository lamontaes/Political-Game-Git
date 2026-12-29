import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { billStage, chooseOwnVote } from "../../../src/bench/bill-stage";
import { seatAct, seatView } from "../../../src/bench/legislature";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { LEGISLATURE_MODULE_ID } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
interface Case {
  readonly who: string;
  readonly seed: string;
  readonly key: string;
  readonly own: boolean;
  readonly vote: "yes" | "no";
}
const CASES: readonly Case[] = [
  {
    who: "the author",
    seed: "yes-vote-6:0",
    key: "0405140",
    own: true,
    vote: "yes",
  },
  {
    who: "a member voting on a colleague's bill",
    seed: "yes-vote-6:0",
    key: "0405140",
    own: false,
    vote: "yes",
  },
  {
    who: "a member voting on a colleague's bill",
    seed: "pr-1:0",
    key: "4121215",
    own: false,
    vote: "yes",
  },
  // Against their own bill no reason is set (vote-stand-facts.ts reads the
  // sponsor off the bill), so no line gives one: the two plain wordings say
  // the vote and nothing more (Words lead, Nov 16; second reader's hold,
  // upheld by the Account lead).
  {
    who: "the author",
    seed: "yes-vote-6:0",
    key: "0405140",
    own: true,
    vote: "no",
  },
  {
    who: "the author",
    seed: "pr-4:0",
    key: "2623500",
    own: true,
    vote: "no",
  },
  // Here the author's own view leans no, and still no reason is said.
  {
    who: "the author",
    seed: "yes-vote-3:0",
    key: "2018500",
    own: true,
    vote: "no",
  },
  // A no on a colleague's bill that came up in play, with the member's own
  // view leaning no.
  {
    who: "a member voting on a colleague's bill",
    seed: "pr-44:0",
    key: "5035725",
    own: false,
    vote: "no",
  },
];

const VOTE_DAYS = 120;
const BILL_DAYS = 60;

function play(c: Case) {
  const place = drawPlace(c.seed, "press-comment-context");
  expect(place.key).toBe(c.key);
  setBookkeeping(false);
  const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const me = [...core.people.values()]
    .filter((p) => p.alive && p.id.startsWith("person_"))
    .sort((a, b) => a.id.localeCompare(b.id))
    .find((p) => seatView(core, p.id).bodies.length > 0)!.id as PersonId;
  core.playerId = me;
  director.watch(core, me);
  const seat = seatView(core, me);
  const body = seat.bodies[0]!;
  let bill: { id: string; status: string; sponsorId?: string } | undefined;
  if (c.own) {
    for (const question of [...seat.questions].slice(0, 4)) {
      if (bill && bill.status !== "blocked") break;
      bill = seatAct(core, me, {
        kind: "draft",
        officeId: body.officeId,
        question,
        value: 1,
      }) as { id: string; status: string };
    }
  } else {
    const bills = () =>
      coreAPI(core)
        .moduleState(LEGISLATURE_MODULE_ID)
        .table("bills")
        .rows() as unknown as {
        id: string;
        status: string;
        sponsorId: string;
        bodyOfficeId: string;
      }[];
    for (let day = 0; day < BILL_DAYS && !bill; day++) {
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      bill = bills().find(
        (row) =>
          row.bodyOfficeId === body.officeId &&
          row.sponsorId !== me &&
          billStage(core, row.id, me).yours.mayChoose,
      );
    }
    expect(
      bill,
      "a colleague's bill comes up for the player's vote",
    ).toBeTruthy();
  }
  expect(bill && bill.status).not.toBe("blocked");
  chooseOwnVote(core, bill!.id, c.vote, me);
  const voteId = `bill-vote:${bill!.id}:${body.officeId}`;
  for (let day = 0; day < VOTE_DAYS && !core.durableLog.has(voteId); day++)
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
  expect(core.durableLog.has(voteId), "the vote is held").toBe(true);
  advanceCore(core, addDays(makeIsoDate(core.date), 1));
  const entry = director.ledger.people
    .get(me)
    ?.schedule.find(
      (row) =>
        row.momentId.includes(voteId) &&
        row.bindings.some((b) => b.typeKey === "press-interview"),
    );
  expect(entry, "the vote stages the reporter's call").toBeTruthy();
}
it.each(CASES)(
  "a $vote vote by $who schedules the reporter call",
  play,
  60_000,
);
