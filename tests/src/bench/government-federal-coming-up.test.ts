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
  floorDateOf,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import { governmentBodies } from "../../../src/bench/government-bodies";

// The House page's Coming up lists a bill waiting for the House floor. A
// federal bill is held under the nation's chamber id, `federal:us-house`; the
// page draws the chamber from a state seat's office id, so a federal bill
// never showed there (the same id mismatch as Recent votes, Dec 1, 2026). The
// oracle is the legislature's own record: a drafted bill of the House with a
// floor date ahead. A place is drawn on a seed nobody chose, and the world
// runs until the House holds such a bill.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

it(`the House page lists a bill waiting for the floor, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let draw = 0; draw < 6; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "federal-coming-up");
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
    for (let day = 0; day < 400; day++) {
      date = addDays(date, 1);
      advanceCore(built.core, date);
      // The soonest House bill waiting for its floor, a few weeks out so the
      // page's four lines can't have filled with nearer ones.
      const waiting = (allBills(api) as unknown as BillRow[])
        .filter((row) => row.bodyOfficeId === FEDERAL_HOUSE)
        .filter((row) => row.status === "drafted")
        .map((row) => ({ row, floor: floorDateOf(api, row.id) }))
        .filter(
          (entry): entry is { row: BillRow; floor: string } =>
            !!entry.floor &&
            entry.floor >= date &&
            entry.floor <= addDays(date, 21),
        )
        .sort((a, b) => a.floor.localeCompare(b.floor))[0];
      if (!waiting) continue;
      const view = governmentBodies(built.core, built.playerId!, "federal", "");
      const house = view.legislative.find((body) =>
        body.kind.startsWith("us-house"),
      );
      if (!house) break;
      const listed = house.comingUp.filter((item) => item.kind === "bill");
      expect(
        listed.map((item) => item.date),
        `${where}: ${date}: the House holds ${waiting.row.number} for the floor on ${waiting.floor} and its page's Coming up lists ${JSON.stringify(house.comingUp)}`,
      ).toContain(waiting.floor);
      return;
    }
    passedOver.push(`${where}: no House bill waited for its floor`);
  }
  throw new Error(`no drawn place showed one: ${passedOver.join("; ")}`);
}, 1_800_000);
