import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  billOf,
  memberKey,
  memberPosition,
  members,
  votesOn,
} from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { CoreEventInput } from "../../../src/core2/types";
import { SITUATION_LIBRARY } from "../../../src/director/scheduling";
import type { PersonLedger } from "../../../src/director/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Places tried before giving up on an ask the evening before a vote. */
const DRAWS = 6;
/** Days played in each place at most, one at a time so the evening before a vote is caught. */
const MOST_DAYS = 240;

/**
 * Why the director kept an ask that is on the record off the stage, by its own
 * scheduling rules (`scheduleMoment`): the sitting that evening, with the same
 * two people, took the ask in; or the member's season of vote-ask scenes is
 * full (`seasonCap`: past it a type's causes go to the journal). Undefined
 * when neither explains it, which is a real miss.
 */
function notStagedBecause(
  book: PersonLedger,
  ask: CoreEventInput,
): string | undefined {
  const taken = book.schedule.find((row) =>
    row.bindings.some(
      (b) =>
        b.typeKey === "vote-asked" &&
        (b.joined ?? []).some((j) => j.causeId === ask.id),
    ),
  );
  if (taken) return `taken into the sitting of ${taken.momentId}`;
  // The cap explains only an ask the director did record, as a journal line
  // with no vote-ask scene, and counts only the scenes already staged when it
  // was scheduled (the entries before it), as scheduleMoment counts them.
  const at = book.schedule.findIndex((row) => row.momentId.includes(ask.id));
  const entry = at >= 0 ? book.schedule[at] : undefined;
  if (
    !entry ||
    entry.outcome !== "journal-line" ||
    entry.bindings.some((b) => b.typeKey === "vote-asked")
  )
    return undefined;
  const { value, days } = SITUATION_LIBRARY.scheduling.seasonCap;
  const from = addDays(makeIsoDate(ask.date), -days);
  const staged = book.schedule
    .slice(0, at)
    .filter(
      (row) =>
        row.date > from &&
        row.date <= ask.date &&
        row.outcome !== "journal-line" &&
        row.bindings.some((b) => b.typeKey === "vote-asked"),
    );
  if (staged.length >= value)
    return `the director's season cap: ${staged.length} vote-ask scenes already staged for the member in the ${days} days to ${ask.date} (cap ${value})`;
  return undefined;
}

it(`a vote ask names the member and sponsor before the roll (seed ${seed})`, () => {
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "ask-before-the-roll");
    const where = `${place.name} (${place.key}), run seed ${seed} draw ${draw}, world seed ${place.seed}`;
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
    const bodies = [
      ...new Map(
        townSeats(api)
          .filter((row) => full(row.office.id).length > 1)
          .map((row) => [row.office.id, row.office] as const),
      ).values(),
    ];
    const body =
      bodies.find((o) => o.level === "state" && o.id.endsWith("-lower")) ??
      bodies.find((o) => o.level === "state") ??
      bodies
        .filter((o) => ["city", "county", "township"].includes(o.level))
        .sort((a, b) => full(b.id).length - full(a.id).length)[0];
    if (!body) {
      tried.push(`${where}: no body with two full-person members`);
      continue;
    }
    // The player sits on the body and knows its members: each is in the
    // player's circle (whose records the world keeps) and watched, so an
    // ask to any of them is staged.
    const seated = full(body.id);
    core.playerId = seated[0]!;
    for (const id of seated) {
      core.focusPersonIds.add(id as never);
      director.watch(core, id as never);
    }
    const asks: CoreEventInput[] = [];
    api.subscribeEvents("ask-before-the-roll-test", ["vote-ahead"], (_, e) => {
      asks.push(e);
    });
    const passedOver: string[] = [];
    const checked = new Set<string>();
    // An ask of a member who is not the player, its bill still waiting.
    const open = () =>
      asks.find(
        (e) =>
          !checked.has(e.id) &&
          e.personIds[0] !== core.playerId &&
          String(e.facts?.floorDate) > core.date &&
          billOf(api, String(e.facts?.billId)).status === "drafted",
      );
    for (let day = 1; day <= MOST_DAYS; day += 1) {
      if (core.date < addDays(makeIsoDate(gameStartDate()), day))
        advanceCore(core, addDays(makeIsoDate(gameStartDate()), day));
      for (let ask = open(); ask; ask = open()) {
        checked.add(ask.id);
        const [memberId, sponsorId] = ask.personIds as [string, string];
        const billId = String(ask.facts!.billId);
        const bill = billOf(api, billId);
        // The record names the bill, the member and the sponsor.
        expect(ask.facts?.askedId, `${where}: ${ask.id}`).toBe(memberId);
        expect(ask.facts?.askerId, `${where}: ${ask.id}`).toBe(bill.sponsorId);
        expect(sponsorId).toBe(bill.sponsorId);
        // The director stages the ask from the record: the sponsor asks the member.
        const book = director.ledger.people.get(memberId as never)!;
        const entry = book.schedule.find((row) =>
          row.momentId.includes(ask.id),
        );
        const binding = entry?.bindings.find(
          (row) => row.typeKey === "vote-asked",
        );
        if (!binding) {
          // The ask is on the record; the director keeps some off the stage by
          // its own rules. Named and the next ask taken, but only when a rule
          // explains it: an ask the director dropped for no reason fails.
          const why = notStagedBecause(book, ask);
          expect(
            why,
            `${where}: ${ask.id}: no vote ask staged, and neither the evening's sitting nor the season cap explains it`,
          ).toBeTruthy();
          passedOver.push(`${ask.id}: not staged, ${why}`);
          continue;
        }
        expect(
          binding!.roles.find((row) => row.role === "colleague")!.personIds,
        ).toEqual([sponsorId]);
        const before = memberPosition(api, billId, memberId);
        advanceCore(core, String(ask.facts!.floorDate));
        const vote = votesOn(api, billId).find(
          (v) =>
            v.memberId === memberId &&
            !(v as { override?: boolean }).override &&
            (v as { chamber?: string }).chamber === ask.facts!.chamber,
        );
        if (!vote) {
          // The bill ended before its roll call (blocked, or its text found
          // wanting): no vote to read. Named, and the next ask taken.
          passedOver.push(
            `${ask.id}: ${bill.number} ${billOf(api, billId).status} with no roll call`,
          );
          continue;
        }
        expect(
          before.total,
          `${where}: ${memberId} was asked though already for the bill`,
        ).toBeLessThanOrEqual(0);
        if (vote.position.total > 0)
          expect(["yes", "absent"], `${where}: ${memberId}`).toContain(
            vote.vote,
          );
        return;
      }
    }
    tried.push(
      `${where}: ${asks.length} asks in ${MOST_DAYS} days, none of a member but the player that reached a roll call${passedOver.length ? ` (${passedOver.join("; ")})` : ""}`,
    );
  }
  expect.fail(`seed ${seed}: ${tried.join("; ")}`);
}, 3_600_000);
