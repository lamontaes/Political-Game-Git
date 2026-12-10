/**
 * Counted births come from each counted woman's own yearly pull (her age and
 * whether a partner lives with her, at fitted strengths); no published birth
 * rate is read in play. This is the calibration's check, and the only place
 * the published figures live: in three places drawn from all 56, the births
 * owed a year per 1,000 counted women aged 15 to 49 fall inside the span
 * NCHS published for the 50 states, D.C. and the territories in 2024
 * (general fertility rate, Births: Final Data for 2024, NVSR 75(2): from
 * 29.7 in Puerto Rico to 78.2 in American Samoa), widened by a seventh each
 * way for a small place's sample of households.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { generatedOpening } from "../../../src/core2/generated-world";
import { advanceCore } from "../../../src/core2/life";
import { createRenewalCore } from "../../../src/core2/births-setup";
import { RENEWAL_MODULE_ID } from "../../../src/core2/modules/renewal";
import { coreAPI } from "../../../src/core2/state";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const LOWEST = 29.7 / (8 / 7);
const HIGHEST = 78.2 * (8 / 7);

interface CountsRow {
  expected: { births: number };
  women: number;
}

describe(`counted births land in the published span (seed ${seed})`, () => {
  for (const n of [0, 1, 2]) {
    const place = drawPlace(seed, `counted-births-band:${n}`);
    it(`owes births near the published span in ${place.name}`, () => {
      const core = createRenewalCore(
        generatedOpening(place, { twoLevel: true }),
      );
      advanceCore(core, addDays(makeIsoDate(core.date), 35));
      const rows = coreAPI(core)
        .moduleState(RENEWAL_MODULE_ID)
        .table("counts")
        .rows() as unknown as CountsRow[];
      const women = rows.reduce((sum, row) => sum + (row.women ?? 0), 0);
      const owed = rows.reduce((sum, row) => sum + row.expected.births, 0);
      expect(women, `${place.name}: counted women`).toBeGreaterThan(0);
      const perThousandYear = (owed * 12 * 1000) / women;
      const where = `${place.name} (seed ${seed}): ${perThousandYear.toFixed(1)} births a year per 1,000 women`;
      expect(perThousandYear, where).toBeGreaterThan(LOWEST);
      expect(perThousandYear, where).toBeLessThan(HIGHEST);
    }, 600_000);
  }
});
