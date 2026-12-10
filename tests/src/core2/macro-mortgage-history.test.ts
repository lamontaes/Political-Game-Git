/**
 * An owner carries the 30-year rate of June of the year they bought, in this
 * world's own century from 1925 (housing-mortgages.ts reads the century's
 * mortgage rate through housing-price-path.ts; worldMortgageRate reads the same
 * months), and pays it through a played year. No published rate is read. A
 * place is drawn from all 56 on a seed nobody chose (MORTGAGE_HISTORY_SEED pins
 * one), redrawn (bounded) until an owner there carries a mortgage.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { worldMortgageRate } from "../../../src/core2/macro-model";
import { housingMacroParameter } from "../../../src/core2/modules/housing";

const seed =
  process.env.MORTGAGE_HISTORY_SEED ?? randomBytes(8).toString("hex");

interface MortgageRow {
  id: string;
  householdId: string;
  boughtYear: number;
  rate: number;
  balanceMinor: number;
  missedMonths?: number;
}

it(
  "an owner pays this world's own 30-year rate for June of the year they bought",
  () => {
    const tried: string[] = [];
    for (let draw = 0; draw < 8; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "mortgage-history");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      setBookkeeping(false);
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const started = core.date;
      // The housing engine writes the opening's loans on its first day.
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const mortgages = () =>
        api
          .moduleState("housing")
          .table("mortgages")
          .rows() as unknown as MortgageRow[];
      const recent = [...mortgages()].sort((a, b) => a.id.localeCompare(b.id));
      tried.push(`${where}: ${recent.length} mortgages`);
      if (!recent.length) continue;
      // This world's rate that June: its own century's (worldMortgageRate),
      // the rate the economy's past and the home price path read too.
      for (const row of recent) {
        expect(
          row.rate * 100,
          `${where} ${row.id} bought ${row.boughtYear}`,
        ).toBeCloseTo(
          worldMortgageRate(
            `${row.boughtYear}-06`,
            started,
            core.seed,
            housingMacroParameter,
          ),
          10,
        );
      }
      const loan = recent[0]!;
      const before = loan.balanceMinor;
      advanceCore(core, addDays(makeIsoDate(core.date), 364));
      const after = api
        .moduleState("housing")
        .table("mortgages")
        .get(loan.id) as unknown as MortgageRow;
      // A year's payments at that rate went to the loan.
      expect(after.balanceMinor, `${where} ${loan.id}`).toBeLessThan(before);
      process.stdout.write(
        `MORTGAGE ${where}: ${loan.id} bought ${loan.boughtYear} at ${(loan.rate * 100).toFixed(2)}% (this world's rate for ${loan.boughtYear}-06), balance ${before} to ${after.balanceMinor}, missed ${after.missedMonths ?? 0}; ${recent.length} loans\n`,
      );
      return;
    }
    throw new Error(
      `no owner with a mortgage in 8 places (${seed}): ${tried.join("; ")}`,
    );
    // A drawn town's year took 50 to 190 seconds on a 4-core container.
  },
  8 * 240_000,
);
