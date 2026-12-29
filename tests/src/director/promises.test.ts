/**
 * Promises kept and broken (Words lead brief T, Nov 14 2026). A promise is a
 * fact held by the one who promised and owed to the other, and it ends kept or
 * broken on the day the record that settles it lands (a missed payment) or
 * when its window closes; the tie moves once, citing it.
 *
 * The test advances drawn places until any borrower the credit engine bills
 * misses a payment and the partnerships engine writes the quarrel over it
 * (`findTownBorrower`, tests/support/real-borrower.ts). HAND-STAGED: the
 * borrower's choice to promise to pay on time (the reply record). The loan,
 * the missed payments, the promise's end and the tie are the engines' own.
 */
import { expect, it } from "vitest";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  LOAN_SEED,
  findTownBorrower,
  MAX_PLACES,
} from "../../support/real-borrower";
import { type Check, playPayOnTime } from "../../support/promise-play";

/** A check that holds, as a test assertion. */
const ok: Check = (holds, message) => expect(holds, message).toBe(true);

/**
 * The pay test plays the pinned borrower's days about nine months (the loan,
 * the missed payment, the promise's window): 135 seconds alone and 130 beside
 * the file's other cases on Nov 16, so twice the slower.
 *
 * Old premise, re-pinned Nov 16 (Account lead): a borrower who takes work
 * pays the next bill on time, so a second run took the next employer's call
 * and expected the promise kept. It stopped being true with #9532, which
 * more than doubled the living costs a personal loan is sized from (two
 * months of them, creditPersonalMonthsOfCosts): the bill falls on the
 * 1st and the first paycheck after taking work is smaller or later (Ragland:
 * $161 due Sep 1 at $0, first pay $614 on Sep 5). A one-hour hunt on the
 * Train found no played borrower who keeps it, so the kept case is a fault in
 * the world, pool item world-loan-bill-before-first-payday-no-borrower-keeps,
 * and comes back when that item lands.
 */
/**
 * The limit is the search's own bound, not one guessed number (CTO, Nov 19:
 * "a timeout that fires before the search's own bound is a wrong limit"):
 * `findTownBorrower` draws up to MAX_PLACES places, each a world build and the
 * days to its first money quarrel (49 s and 57 s measured for two places at
 * seed ce982b4d98156199 on a cloud container, Nov 19, so twice the slower is
 * 120 s), and then the nine months above are played once (270 s, the figure
 * this case had before). The runner's own per-place time replaces these
 * figures when its logs print them (the search prints each place's seconds).
 */
const FIND_PLACE_BUDGET = 120_000;
const PLAY_BUDGET = 270_000;
const PAY_TIMEOUT = MAX_PLACES * FIND_PLACE_BUDGET + PLAY_BUDGET;

it(
  `a promise to pay on time after a money quarrel over a real missed payment is broken by the next one, felt by the one owed (seed ${LOAN_SEED})`,
  () => {
    setBookkeeping(false);
    try {
      // Advance drawn places until a promise to pay on time is broken by the
      // town's own missed payments; a place where every borrower paid on time
      // is named and passed over.
      const passedOver: string[] = [];
      let from = 0;
      let played: string | undefined;
      while (!played) {
        const found = findTownBorrower(from, passedOver);
        const result = playPayOnTime(found, ok);
        if (result.played) {
          played = result.played;
          process.stdout.write(
            `PAY ON TIME (places passed over: ${passedOver.join("; ") || "none"})\n  ${result.passed}\n  ${played}\n`,
          );
        } else {
          passedOver.push(result.passed);
          // Print each place the moment it is passed over, so a draw that runs
          // out of time still names every place played before it.
          process.stdout.write(`PAY ON TIME passed over: ${result.passed}\n`);
          from = found.nextDraw;
        }
      }
    } finally {
      setBookkeeping(true);
    }
  },
  PAY_TIMEOUT,
);
