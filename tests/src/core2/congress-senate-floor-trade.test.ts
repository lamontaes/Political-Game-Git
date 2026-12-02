/**
 * The Senate's floor trade seeks the bar the Senate's roll applies (Dec 1
 * wave, Congress). A sponsor whose bill has a simple majority in the Senate
 * but not the three fifths that end debate trades a holdout their own
 * section for their vote on the floor, and the trade is the bill's record.
 * Before the fix the trade stopped at a simple majority, so the bill went to
 * a roll it was bound to lose on cloture. Drawn places, played years
 * (replay with CONGRESS_SEED): the test draws until a Senate floor trade
 * from a bill already past a majority appears (waiting up to three years in
 * a place, then drawing another), and names the places it passed over.
 */
import { createHash, randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  FEDERAL_SENATE,
  LEGISLATURE_MODULE_ID,
  clotureVotesNeeded,
  members,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";

const base = process.env.CONGRESS_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 3;
const YEARS = 3;

it(`a Senate floor trade is sought past a simple majority, up to the bar the roll applies (seed ${base})`, () => {
  const was = setBookkeeping(false);
  const passedOver: string[] = [];
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const seed = createHash("sha256")
        .update(`${base}:${attempt}`)
        .digest("hex");
      const place = drawPlace(seed, "congress-senate-floor-trade");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      process.stdout.write(
        `congress-senate-floor-trade: ${where}, CONGRESS_SEED=${base} attempt ${attempt}\n`,
      );
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      let trades: { bill: BillRow; deal: BillRow["deals"][number] }[] = [];
      let pastMajority: typeof trades = [];
      let bar = 0;
      for (let year = 1; year <= YEARS && !pastMajority.length; year += 1) {
        advanceCore(core, addDays(makeIsoDate(core.date), 365));
        const bills = api
          .moduleState(LEGISLATURE_MODULE_ID)
          .table("bills")
          .rows() as unknown as BillRow[];
        const majority =
          Math.floor(members(api, FEDERAL_SENATE).length / 2) + 1;
        bar = clotureVotesNeeded(api, FEDERAL_SENATE);
        trades = bills.flatMap((bill) =>
          bill.deals
            .filter(
              (d) =>
                d.kind === "trade-amendment" &&
                d.stage === "floor" &&
                d.chamber === FEDERAL_SENATE &&
                d.status !== "declined" &&
                d.reasons,
            )
            .map((deal) => ({ bill, deal })),
        );
        // A trade is only made short of the bar the roll applies.
        for (const { bill, deal } of trades)
          expect(
            deal.reasons!.support.before,
            `${where}: ${bill.id} traded with ${deal.memberId} already at the bar`,
          ).toBeLessThan(bar);
        pastMajority = trades.filter(
          ({ deal }) => deal.reasons!.support.before >= majority,
        );
      }
      if (!pastMajority.length) {
        passedOver.push(
          `${where}: ${trades.length} Senate floor trades in ${YEARS} years, none from a bill already past a majority`,
        );
        continue;
      }
      process.stdout.write(
        `congress-senate-floor-trade: ${where}: ${pastMajority
          .map(
            ({ bill, deal }) =>
              `${bill.number} ${deal.reasons!.support.before}->${deal.reasons!.support.after} of ${bar} needed`,
          )
          .join("; ")}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place had a Senate floor trade from a bill past a majority: ${passedOver.join("; ")} (seed ${base})`,
    );
  } finally {
    setBookkeeping(was);
  }
}, 3_600_000);
