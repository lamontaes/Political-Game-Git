import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { lawInForce } from "../../../src/core2/modules/laws";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { coreAPI } from "../../../src/core2/state";

// The sales tax's counted reach is the counted people it stands for, once: a
// law's counted groups add up to no more than the town's counted people (a
// buyer household stands for its own record's people, the residents account
// for the rest), never the whole town once per buyer.
const seed = process.env.PURCHASE_REACH_SEED ?? randomBytes(8).toString("hex");
const KEYS = [
  "sales-tax",
  "us-policy-positions:fiscal.exempt-groceries-from-sales-tax",
];

/** How many places a run draws, at most, to find one with a sales tax in force. */
const ATTEMPTS = 6;

describe(`sales tax counted reach (seed ${seed})`, () => {
  it("never stands for more people than the town's counted residents, and writes no reach where no sales tax is in force", () => {
    // Whether the place taxes sales is read from its own law record (a rate
    // above zero at a city, county, township or state level, not set aside):
    // a place with the tax must write counted reach rows held to the town's
    // counted people, and a place with none (a gross receipts tax instead)
    // must write none. Each world sets its own sales tax, so places are drawn
    // until one has it in force over counted people (the bound is the bug this
    // test exists for); every place drawn before it is named, with why it was
    // passed over.
    const passedOver: string[] = [];
    let found: string | null = null;
    for (let attempt = 0; attempt < ATTEMPTS && !found; attempt += 1) {
      const place = drawPlace(`${seed}:${attempt}`, "purchase-tax-reach");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const core = world.core;
      const api = coreAPI(core);
      // A row counts the people its household stood for on the day it was
      // written, and the town's counted people move in the 40 days (households
      // are filled in as staff and leave the counts), so the reach is held to
      // the most counted people the town had on any day of the window, not to
      // the town at the end of it.
      const town = [...core.visiblePlaceIds][0]!;
      const peopleToday = () =>
        residentsRuntime(core)?.store.weightedPeople(town) ?? 0;
      let whole = peopleToday();
      for (let day = 0; day < 40; day += 1) {
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
        whole = Math.max(whole, peopleToday());
      }
      const taxed = lawInForce(api, "sales-tax").levels.some(
        (l) =>
          l.row &&
          !l.setAside &&
          l.level !== "federal" &&
          (l.row.value ?? 0) > 0,
      );
      let witnessed = 0;
      for (const key of KEYS) {
        const rows = appliedOn(api, key).filter((r) => r.target === "group");
        const byLaw = new Map<string, number>();
        for (const r of rows)
          byLaw.set(r.lawId, (byLaw.get(r.lawId) ?? 0) + r.count);
        for (const [lawId, people] of byLaw) {
          witnessed += 1;
          expect(
            people,
            `${where}: ${key} (${lawId}) counted groups stand for ${people} of at most ${whole} counted people`,
          ).toBeLessThanOrEqual(whole);
        }
      }
      process.stdout.write(
        `purchase-tax-counted-reach: ${where}: sales tax in force ${taxed}, ${witnessed} counted reach rows\n`,
      );
      if (taxed && whole > 0) {
        expect(
          witnessed,
          `${where}: a sales tax is in force over ${whole} counted people, counted sales-tax reach rows`,
        ).toBeGreaterThan(0);
        found = where;
      } else {
        // No tax, or a town whose residents are all full people (no counted
        // group to stand for): no counted reach rows, and the bound is not
        // tried here.
        expect(
          witnessed,
          `${where}: ${taxed ? "no counted residents" : "no sales tax in force"}, so no counted reach rows`,
        ).toBe(0);
        passedOver.push(
          `${where}: ${taxed ? "sales tax in force but no counted residents (every resident is a full person)" : "no sales tax in force"}`,
        );
      }
    }
    if (passedOver.length)
      process.stdout.write(
        `purchase-tax-counted-reach: passed over ${passedOver.join("; ")}\n`,
      );
    expect(
      found,
      `no place with a sales tax in force over counted people in ${ATTEMPTS} draws; passed over ${passedOver.join("; ")}`,
    ).not.toBeNull();
  }, 900_000);
});
