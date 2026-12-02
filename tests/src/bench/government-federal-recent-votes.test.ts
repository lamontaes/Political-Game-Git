import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { allBills } from "../../../src/core2/modules/bodies-reads";
import {
  FEDERAL_HOUSE,
  floorCountOf,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import { governmentBodies } from "../../../src/bench/government-bodies";

// The House page's Recent votes lists a roll call the House took in play
// (Dec 1, 2026: "H.R. 5, Budget Act" passed the House 299 to 132 and was
// signed in Sept 2025, and the page still showed only 2024). The floor writes
// the members' record rows under the nation's chamber id, `federal:us-house`;
// the page draws the chamber from a state seat's office id. The oracle is the
// floor's own count of the bill (`floorCountOf`), the same record the Bills tab
// shows, so both screens tell one story. A place is drawn on a seed nobody
// chose, and the world runs until the House has voted a bill.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

it(`the House page lists a floor vote taken in play, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let draw = 0; draw < 6; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "federal-recent-votes");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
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
      bill = (allBills(api) as unknown as BillRow[]).find((row) =>
        floorCountOf(api, row.id, FEDERAL_HOUSE),
      );
    }
    if (!bill) {
      passedOver.push(`${where}: the House voted no bill in 400 days`);
      continue;
    }
    const floor = floorCountOf(api, bill.id, FEDERAL_HOUSE)!;
    // An empty state key is the player's own state.
    const view = governmentBodies(built.core, built.playerId!, "federal", "");
    const house = view.legislative.find((body) =>
      body.kind.startsWith("us-house"),
    );
    expect(house, `${where}: no House on the federal page`).toBeTruthy();
    const listed = house!.recentVotes.find((vote) => vote.billId === bill!.id);
    expect(
      listed,
      `${where}: the House voted ${bill.number} ${floor.yes} to ${floor.no} on the floor and its page lists none of it`,
    ).toBeTruthy();
    expect([listed!.yes, listed!.no, listed!.passed]).toEqual([
      floor.yes,
      floor.no,
      floor.carried,
    ]);
    return;
  }
  throw new Error(`no drawn place voted a bill: ${passedOver.join("; ")}`);
}, 1_800_000);
