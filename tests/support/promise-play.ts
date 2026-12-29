/**
 * A promise to pay on time played on a real borrower, for promises.test.ts.
 * Nothing here is staged but the choice to promise: the loan, the missed
 * payments, the quarrel, the promise's window and its end are the engines'
 * own, on the player's own clock. Each check is passed in (`Check`), so it
 * stops on the first failure.
 */
import { applyCoreEvent, coreAPI } from "../../src/core2/state";
import type { CoreEventInput, PersonId } from "../../src/core2/types";
import { promisesBetween } from "../../src/core2/modules/promises";
import { chooseVariant } from "../../src/director/arc-variant";
import { play, type TownBorrower } from "./real-borrower";

/** A check that holds or stops the run with its message. */
export type Check = (holds: boolean, message: string) => void;

/** A promise the engines took, and the one who made it. */
interface Staged {
  readonly quarrel: CoreEventInput;
  readonly borrowerId: PersonId;
  readonly owedId: PersonId;
  readonly replyId: string;
}

/**
 * A promise to pay on time, played in a drawn place on whoever the credit
 * engine's own missed payment and the partnerships engine's own quarrel name
 * (`findTownBorrower`): the promise engine is one rule for every person (CTO,
 * Nov 17). Only each borrower's choice is staged, and labeled where it
 * stands: the apology answered with the promise to make it right, written as
 * the reply record the apology scene writes for it (`scene.reply` with the
 * promise's kind on it). Every money quarrel in the window gets one, so the
 * town's next missed payments are what break them. The window, the break or
 * keep, the tie's move and the talk are the engines' own, and each promise
 * must end as the rule says (broken by the holder's next missed payment in
 * its window, kept when none). Returns the played record, or what the place
 * lacked when no promise in it was broken (the place is passed over).
 */
export function playPayOnTime(
  found: TownBorrower,
  check: Check,
): { played?: string; passed: string } {
  const { core, playerId, where } = found;
  const staged: Staged[] = [];
  const quarrels: CoreEventInput[] = [found.quarrel];
  coreAPI(core).subscribeEvents(
    "promises-quarrel",
    ["family.quarrel"],
    (_, event) => {
      if (event.facts?.missedId && event.facts.owes && event !== found.quarrel)
        quarrels.push(event);
    },
  );
  const missedBy = new Map<string, CoreEventInput[]>();
  const hold = (event: CoreEventInput) => {
    const holder = event.personIds[0]!;
    missedBy.set(holder, [...(missedBy.get(holder) ?? []), event]);
  };
  hold(found.missed);
  coreAPI(core).subscribeEvents(
    "promises-test",
    ["credit.payment-missed"],
    (_, event) => hold(event),
  );
  const moves = new Map<string, string[]>();
  coreAPI(core).subscribeRelationshipChanges(
    "promises-tie",
    ["*"],
    (_, notice) => {
      const source = notice.reason?.sourceId;
      if (!source?.startsWith("promise:")) return;
      for (const change of notice.changes)
        if (change.measure === "level")
          moves.set(source, [
            ...(moves.get(source) ?? []),
            `${notice.date} ${notice.reason.cause}: tie level ${change.before.toFixed(8)} to ${change.after.toFixed(8)}`,
          ]);
    },
  );
  // HAND-STAGED: a borrower's choice to promise, as the scene's reply records
  // it (director/purpose-scene.ts, replyInScene). Nothing it settles is
  // written here.
  const stage = (quarrel: CoreEventInput) => {
    const borrowerId = String(quarrel.facts!.owes) as PersonId;
    const owedId = quarrel.personIds.find(
      (id) => id !== borrowerId,
    ) as PersonId;
    const variant = chooseVariant(core, {
      family: "owed-apology",
      askerId: owedId,
      askedId: borrowerId,
      cause: {
        id: quarrel.id,
        date: quarrel.date,
        facts: Object.fromEntries(
          Object.entries(quarrel.facts ?? {}).map(([k, v]) => [k, String(v)]),
        ),
      },
    });
    check(
      /^owed-apology\.(money|close|pressed|repeat)$/.test(
        variant?.purpose ?? "",
      ),
      `${where}: variant ${variant?.purpose}`,
    );
    const replyId = `scene-reply:staged:${quarrel.id}:promised-to-make-it-right`;
    applyCoreEvent(core, {
      id: replyId,
      date: core.date,
      kind: "scene.reply",
      personIds: [borrowerId, owedId],
      placeId: core.people.get(borrowerId)!.placeId,
      facts: {
        typeKey: "apology",
        causeId: quarrel.id,
        variant: variant!.variant,
        move: "promise",
        promise: "pay-on-time",
      },
      source: {
        tag: "SOURCED",
        citation:
          "Staged reply: the borrower's choice to promise to pay on time.",
        asOf: core.date,
      },
    });
    staged.push({ quarrel, borrowerId, owedId, replyId });
  };
  const rowOf = (one: Staged) =>
    promisesBetween(coreAPI(core), one.borrowerId, one.owedId).find(
      (row) => row.id === `promise:${one.replyId}`,
    );
  // The engines' own days: stage a promise for each new money quarrel (a week
  // at a time) until every promise made has had its whole window.
  const first = core.date;
  let staged_ = 0;
  for (;;) {
    while (staged_ < quarrels.length) stage(quarrels[staged_++]!);
    const last = staged.reduce(
      (day, one) => (rowOf(one)!.dueOn > day ? rowOf(one)!.dueOn : day),
      first,
    );
    if (core.date > last) break;
    play(core, playerId, 3);
  }
  // Each promise ends as the rule says: broken by the holder's first missed
  // payment inside its window, kept when none fell in it.
  const broken: Staged[] = [];
  const lines: string[] = [];
  for (const one of staged) {
    const row = rowOf(one);
    check(Boolean(row), `${where}: ${one.replyId} was not kept as a record`);
    const misses = (missedBy.get(one.borrowerId) ?? []).filter(
      (event) => event.date > row!.since && event.date <= row!.dueOn,
    );
    if (misses.length) {
      check(
        row!.outcome === "broken",
        `${where}: ${row!.id} ${row!.outcome} with the holder's missed payment ${misses[0]!.id} in its window`,
      );
      check(
        row!.endedBy === misses[0]!.id,
        `${where}: ${row!.id} ended by ${row!.endedBy}, the first missed payment was ${misses[0]!.id}`,
      );
      // The break took trust's share of the tie, kept on the row
      // (people-broken-promise-costs-share-of-tie).
      check(
        (row!.tieCost ?? 0) > 0,
        `${where}: ${row!.id} cost the tie ${row!.tieCost}`,
      );
      check(
        (moves.get(row!.id) ?? []).length > 0,
        `${where}: ${row!.id} broke and moved no tie`,
      );
      broken.push(one);
    } else
      check(
        row!.outcome === "kept",
        `${where}: ${row!.id} ${row!.outcome} with no missed payment in its window`,
      );
    lines.push(`${row!.id} ${row!.outcome}`);
  }
  const passed = `${where}: ${staged.length} promise(s) to pay on time, ${broken.length} broken (${lines.join("; ")})`;
  const one = broken[0];
  if (!one) return { passed };
  const row = rowOf(one)!;
  return {
    passed,
    played: `${where}: the promise's own move: ${(moves.get(row.id) ?? []).join("; ")}\n    quarrel ${one.quarrel.id} over the earlier missed payment ${String(one.quarrel.facts?.missedId)}\n    ${row.id} owed to ${one.owedId}, ${row.outcome} by ${row.endedBy} on ${row.endedAt} at a cost of ${row.tieCost?.toFixed(4)} hours`,
  };
}
