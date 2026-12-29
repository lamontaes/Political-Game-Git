/**
 * One sponsor asking the player about two bills on one evening, staged
 * through the legislature's own records (Words, Nov 2, option three, for
 * legislature-ask-skips-bills-the-committee-will-hold). A played year rarely
 * holds the evening (tests/src/director/one-sponsor-one-evening.test.ts keeps that
 * case for when it does), so here the sponsor files two real bills, the
 * engine schedules both for the same sitting, and the other members' choices
 * are set so the count stands even with the player undecided: the stand-in
 * (ruling 4, test files only). The engine itself writes the asks the evening
 * before (askBeforeTheRoll); no record or line is written by hand. The stop
 * is played as the story screen plays it, each bill answered on its own
 * record, and each bill's roll call reads the answer given about it.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { billCatalog, provisionFor } from "../../../src/core2/bill-catalog";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  bodyOf,
  castMemberVote,
  draftBill,
  memberKey,
  members,
  scheduleVote,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import type { CoreEventInput, PersonId } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Places drawn at most: a small town has no body of three held seats, so the search is wide. */
const DRAWS = 24;

it(`a sponsor's two asks on one evening, written by the engine, come in one stop (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(
      `${seed}:${draw}`,
      "one-sponsor-one-evening-staged",
    );
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    // The town's own lawmaking body, three members or more, every seat held.
    const seat = townSeats(api).find(
      (row) =>
        row.office.level === "city" &&
        bodyOf(api, row.office.id) &&
        members(api, row.office.id).length >= 3 &&
        members(api, row.office.id).every((term) => term.personId),
    );
    if (!seat) {
      tried.push(`${where}: no town body of three held seats`);
      continue;
    }
    const body = seat.office.id;
    const ids = members(api, body).map(memberKey).sort();
    for (const id of ids) fillInPerson(core, id);
    const [player, sponsor, ...others] = ids as [string, string, ...string[]];
    core.playerId = player as PersonId;
    for (const id of ids) {
      core.focusPersonIds.add(id as PersonId);
      director.watch(core, id as PersonId);
    }
    const policies = billCatalog(api, "city")
      .flatMap((subject) => subject.topics.flatMap((topic) => topic.policies))
      .filter((row) => row.kind === "policy-question" && row.authority.allowed);
    if (policies.length < 2) {
      tried.push(`${where}: fewer than two policies the town may enact`);
      continue;
    }
    const bills = policies.slice(0, 2).map((policy) =>
      draftBill(api, {
        bodyOfficeId: body,
        sponsorId: sponsor,
        provisions: [provisionFor({ policyId: policy.id, operation: "enact" })],
      }),
    );
    let sitting: string | null = null;
    try {
      const dates = bills.map((bill) => scheduleVote(api, bill.id));
      sitting = dates[0] === dates[1] ? dates[0]! : null;
    } catch (error) {
      tried.push(`${where}: ${String(error)}`);
      continue;
    }
    if (!sitting || sitting <= addDays(makeIsoDate(core.date), 1)) {
      tried.push(
        `${where}: the two bills do not share a sitting after tomorrow`,
      );
      continue;
    }
    // The stand-in: the others choose so the count stands even, the sponsor
    // for, and the player undecided.
    const voters = [sponsor, ...others];
    for (const bill of bills)
      voters.forEach((id, i) =>
        castMemberVote(
          api,
          bill.id,
          id,
          voters.length % 2 === 1 && i === voters.length - 1
            ? "abstain"
            : i % 2 === 0
              ? "yes"
              : "no",
        ),
      );
    const asks: CoreEventInput[] = [];
    api.subscribeEvents("one-evening-staged", ["vote-ahead"], (_, e) => {
      if (e.facts?.askedId === player) asks.push(e);
    });
    const eve = addDays(makeIsoDate(sitting), -1);
    advanceCore(core, eve);
    const list = asks.filter(
      (e) => e.date === eve && e.facts?.askerId === sponsor,
    );
    expect(
      list.map((e) => String(e.facts?.billId)).sort(),
      `${where}: the sponsor's asks the evening of ${eve}`,
    ).toEqual(bills.map((b) => b.id).sort());
    const book = director.ledger.people.get(player as PersonId)!;
    const entry = book.schedule.find(
      (row) =>
        row.outcome !== "journal-line" &&
        list.some((ask) => row.momentId.includes(ask.id)),
    );
    expect(entry, `${where}: no stop for the asks on ${eve}`).toBeTruthy();
    // One stop for both, each bill bound to it on its own record.
    const stops = book.schedule.filter(
      (row) =>
        row.outcome !== "journal-line" &&
        list.some((ask) => row.momentId.includes(ask.id)) &&
        row.bindings.length,
    );
    expect(stops.length, where).toBe(1);
    expect(
      [
        book.momentsById.get(stops[0]!.momentId)!.causeId,
        ...stops[0]!.bindings.flatMap((row) =>
          (row.joined ?? []).map((joined) => joined.causeId),
        ),
      ].sort(),
      where,
    ).toEqual(list.map((ask) => ask.id).sort());
    process.stdout.write(
      `ONE EVENING STAGED ${where}\n  ${eve}: ${sponsor} asks ${player} about ${list.length} bills in one stop ${entry!.momentId}${tried.length ? `\n  passed over: ${tried.join("; ")}` : ""}\n`,
    );
    return;
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 1_800_000);
