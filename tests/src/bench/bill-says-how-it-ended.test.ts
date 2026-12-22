// @vitest-environment node
/**
 * The bill's page says which committee or chamber stopped it, and the count.
 * Before, a bill that one chamber passed and the other's committee stopped the
 * same week read "Passed, 65 to 35" and "Decided: Failed", with no reason; and
 * a vote to override a veto read "Passed" on any majority, though the veto
 * stood. Each world runs through a stretch of session with nobody at the
 * controls, and every bill that ended is read against the records of the
 * committees and the roll calls themselves. The places are drawn on
 * GOLDEN_PATH_SEED, or on a seed nobody chose.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { billStage } from "../../../src/bench/bill-stage";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { endingText, resultText } from "../../../src/bench/ui/bill-stage.mjs";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { allBills } from "../../../src/core2/modules/bodies-reads";
import {
  committeeRecords,
  votesOn,
} from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const words = controls.billStage;
const committees = controls.officeDuties.committees as Record<string, string>;
const DAYS = 75;
const WANTED = ["committee-lost", "committee-held", "floor-lost", "vetoed"];

describe(`a bill says how it ended (seed ${seed})`, () => {
  it("names the committee or chamber that stopped it, with the count on the record", () => {
    setBookkeeping(false);
    const seen = new Map<string, string>();
    let shortOverrides = 0;
    for (
      let draw = 0;
      draw < 8 && !WANTED.every((how) => seen.has(how));
      draw += 1
    ) {
      const place = drawPlace(`${seed}:${draw}`, "bill-says-how-it-ended");
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      advanceCore(core, addDays(makeIsoDate(gameStartDate()), DAYS));
      for (const bill of allBills(api)) {
        if (bill.status === "drafted") continue;
        const where = `${place.name} (${place.key}, world seed ${place.seed}): ${bill.number}`;
        const stage = billStage(core, bill.id);
        const said = endingText(
          stage,
          words,
          committees,
          controls.floor.status,
        );
        expect(said, where).toMatch(/^[A-Z][^{}]+$/);
        const how = stage.ending!.how;
        if (!seen.has(how))
          seen.set(
            how,
            `${where}: ${said}${stage.ending!.chamberTitle ? ` · ${stage.ending!.chamberTitle}` : ""}`,
          );
        const stopped = committeeRecords(api, bill.id).find(
          (row) => !row.reported,
        );
        const rolls = votesOn(api, bill.id) as unknown as {
          vote: string;
          chamber?: string;
          override?: boolean;
          itemIndex?: number;
        }[];
        const count = (chamber: string, override: boolean, vote: string) =>
          rolls.filter(
            (row) =>
              row.chamber === chamber &&
              Boolean(row.override) === override &&
              row.itemIndex === undefined &&
              row.vote === vote,
          ).length;
        if (bill.status === "failed" && stopped && !bill.moot) {
          expect(said, where).toContain(
            `the ${committees[stopped.committee]} committee`,
          );
          expect(said, where).toContain(
            stopped.heard
              ? `${stopped.yes} for and ${stopped.no} against`
              : "without a hearing",
          );
          expect(stage.ending!.chamberTitle, where).toBeTruthy();
        } else if (bill.status === "failed" && stage.floor.length) {
          const last = stage.floor.at(-1)!;
          expect(said, where).toContain(
            `${count(last.chamber, false, "yes")} for and ${count(last.chamber, false, "no")} against`,
          );
          expect(resultText(last, words), where).not.toMatch(/^(Passed|Adopt)/);
        }
        // Every chamber before the last carried the bill, or it would not have gone on.
        for (const entry of stage.floor.slice(0, -1))
          expect(resultText(entry, words), where).toMatch(/^(Passed|Adopt)/);
        if (!stage.override.length) continue;
        const last = stage.override.at(-1)!;
        if (bill.status === "overridden")
          expect(resultText(last, words), where).toMatch(/^Passed/);
        else {
          expect(resultText(last, words), where).not.toMatch(/^Passed/);
          expect(said, where).toContain(
            `got ${count(last.chamber, true, "yes")} of the`,
          );
          if (
            count(last.chamber, true, "yes") > count(last.chamber, true, "no")
          )
            shortOverrides += 1;
        }
      }
    }
    process.stdout.write(
      `${[...seen].map(([how, line]) => `${how}: ${line}`).join("\n")}\noverrides that fell short with most voting yes: ${shortOverrides}\n`,
    );
    for (const how of WANTED)
      expect([...seen.keys()], `a bill that ended ${how}`).toContain(how);
  }, 900_000);
});
