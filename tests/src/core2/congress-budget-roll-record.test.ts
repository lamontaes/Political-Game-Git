// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { governmentBodies } from "../../../src/bench/government-bodies";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { allBills } from "../../../src/core2/modules/bodies-reads";
import {
  FEDERAL_HOUSE,
  FEDERAL_SENATE,
  floorCountOf,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";

// A chamber's roll on the budget is a floor vote like any bill's, so the
// chamber's page lists it with the floor's own count (Dec 1, 2026: the
// Budget Act passed the Senate 63 to 37 and the Senate's Recent votes did not
// list it; the House's did, from the roll it took on the bill's other
// sections). The budget engine wrote its rolls to the legislature's votes table
// and a news event but not to the record the page reads. A place is drawn on a
// seed nobody chose; the oracle is the floor's count of the bill.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

it(`each chamber's page lists the budget roll it took, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let draw = 0; draw < 6; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "budget-roll-record");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    process.stdout.write(`budget-roll-record: ${where}\n`);
    let built: ReturnType<typeof buildBenchWorld>;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passedOver.push(`${where}: ${error.message}`);
      continue;
    }
    const api = coreAPI(built.core);
    let date = makeIsoDate(built.core.date);
    let bill: BillRow | undefined;
    for (let day = 0; day < 400 && !bill; day++) {
      date = addDays(date, 1);
      advanceCore(built.core, date);
      bill = (allBills(api) as unknown as BillRow[]).find(
        (row) =>
          (row as BillRow & { kind?: string }).kind === "budget" &&
          floorCountOf(api, row.id, FEDERAL_SENATE) &&
          floorCountOf(api, row.id, FEDERAL_HOUSE),
      );
    }
    if (!bill) {
      passedOver.push(`${where}: no federal budget rolled in 400 days`);
      continue;
    }
    const view = governmentBodies(built.core, built.playerId!, "federal", "");
    for (const [chamber, kind] of [
      [FEDERAL_HOUSE, "us-house"],
      [FEDERAL_SENATE, "us-senate"],
    ] as const) {
      const floor = floorCountOf(api, bill.id, chamber)!;
      const body = view.legislative.find((b) => b.kind.startsWith(kind));
      expect(body, `${where}: no ${kind} on the federal page`).toBeTruthy();
      const listed = body!.recentVotes.find((v) => v.billId === bill!.id);
      expect(
        listed,
        `${where}: the ${kind} rolled ${bill.number} ${floor.yes} to ${floor.no} and its page lists none of it`,
      ).toBeTruthy();
      expect([listed!.yes, listed!.no]).toEqual([floor.yes, floor.no]);
    }
    return;
  }
  throw new Error(`no drawn place rolled a budget: ${passedOver.join("; ")}`);
}, 1_800_000);
