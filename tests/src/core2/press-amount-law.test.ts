/**
 * A change to a law's amount (the minimum wage, a tax rate) reaches the paper:
 * the desk sizes its readers' care by how far the amount in force moved.
 * A state wage raised in a drawn place from all 56. (The recorded Ohio world
 * read the real 2025 end of its state wage; a world's wages are its own
 * century's now, owner, Dec 7, 2026: "No real figures in my game".)
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { enactLaw, lawInForce } from "../../../src/core2/modules/laws";
import { outletsHere, storiesPrinted } from "../../../src/core2/modules/press";
import { minimumWageTarget } from "../../../src/core2/question-wages";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/** The stories any local outlet printed about a wage law taking effect. */
function wageStories(api: ReturnType<typeof coreAPI>) {
  return outletsHere(api).flatMap((outlet) =>
    storiesPrinted(api, outlet.id).filter(
      (story) =>
        story.kind === "law-took-effect" && story.topic === "minimum-wage",
    ),
  );
}

describe(`an amount law in the paper (seed ${seed})`, () => {
  it("prints a state wage raised in a drawn place", () => {
    setBookkeeping(false);
    try {
      const tried: string[] = [];
      for (let draw = 0; draw < 10; draw += 1) {
        const place = drawPlace(`${seed}:${draw}`, "press-amount-law");
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const { core } = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const api = coreAPI(core);
        const stateRow = lawInForce(api, "minimum-wage").levels.find(
          (level) => level.level === "state",
        );
        const jurisdiction = stateRow?.jurisdiction;
        const hasReporter = outletsHere(api).some(
          (o) => o.tier === "local" && o.reporterIds.length > 0,
        );
        if (!jurisdiction || !hasReporter) {
          tried.push(`${where}: no state wage level or no reporter`);
          continue;
        }
        // Half again the floor in force, or the state standard where the world left none.
        const wage =
          lawInForce(api, "minimum-wage").value ??
          minimumWageTarget(api, "state");
        const row = enactLaw(api, {
          jurisdiction,
          level: "state",
          series: "minimum-wage",
          value: Math.round(wage * 1.5),
          unit: "minor/hour",
          effectiveDate: addDays(makeIsoDate(core.date), 1),
          measureId: "TEST-WAGE-RAISE",
          citation: "Minimum wage raised for the press test",
        });
        advanceCore(core, addDays(makeIsoDate(core.date), 21));
        const printed = wageStories(api).filter((s) =>
          s.wireId.includes("TEST-WAGE-RAISE"),
        );
        expect(
          printed.length,
          `${where}: no outlet printed ${row.id}`,
        ).toBeGreaterThan(0);
        return;
      }
      throw new Error(`no drawn place could raise a wage: ${tried.join("; ")}`);
    } finally {
      setBookkeeping(true);
    }
  }, 1_500_000);
});
