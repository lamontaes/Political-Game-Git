/**
 * The thresholds (the poverty line, made from this world's own pay, which the
 * poverty measure and every means test read, the income fifth limits and the
 * award a new retirement claim sets) stand as the world opened on
 * day one and then move with this world's own prices or pay, read from the
 * economy's own months (SG-WORLD-tax-index-january). Played in a place drawn
 * from all 56 on a seed nobody chose.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import COUNTED from "../../../src/core2/data/counted/parameters.json" with { type: "json" };
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  incomeBandOf,
  incomeBandOn,
} from "../../../src/core2/counted-income-fifth";
import { lawChain } from "../../../src/core2/modules/laws";
import { advanceCore } from "../../../src/core2/life";
import { povertyLineDollars } from "../../../src/core2/law-reach/poverty-line";
import { placesFacts } from "../../../src/core2/law-reach/group-b-people";
import {
  groupKeyOf,
  householdIncome,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import { retirementAwardMonthlyMinor } from "../../../src/core2/modules/retirement-claims";
import { coreAPI } from "../../../src/core2/state";
import { sinceOpeningIndex, taxIndexOf } from "../../../src/core2/tax-index";
import { householdPoverty } from "../../../src/core2/world-poverty";
import { povertyThresholdMinor } from "../../../src/core2/law-reach/poverty-line";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(replay, "thresholds-follow-the-world");
const where = `${place.name} (${place.key}), replay ${replay}`;
const near = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(0.001 * Math.abs(b), 1);

describe("thresholds follow the world's own prices and pay", () => {
  it(`${where}: day one as written, a year on as this world's economy moved`, () => {
    setBookkeeping(false);
    try {
      const opening = gameStartDate();
      const { core } = buildBenchWorld(place.seed, opening, {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const chain = lawChain(api);
      const openingYear = Number(core.startedAt.slice(0, 4));
      const rt = residentsRuntime(core)!;
      const households = [...rt.store.liveHouseholds()].slice(0, 300);
      const claimant = {
        birthDate: "1950-01-01",
        traits: {} as Record<string, number>,
      };
      const dayOne = () => ({
        poverty: householdPoverty(core)
          .slice(0, 40)
          .map((row) => ({ ...row })),
        line: povertyLineDollars(core, [40, 40, 10], 1),
        fifthBands: households.map((h) =>
          incomeBandOf(householdIncome(rt, h), 1),
        ),
        award: retirementAwardMonthlyMinor(api, claimant, 1)!.monthlyMinor,
      });

      // Day one: every household reads the line as this world opened it.
      const first = dayOne();
      for (const row of first.poverty)
        expect(
          row.thresholdMinor,
          `${where}: day-one household ${row.householdId} line`,
        ).toBe(
          povertyThresholdMinor(core, row.size, row.children, row.eldestAge, 1),
        );
      expect(
        sinceOpeningIndex(api, "prices"),
        `${where}: day-one price index`,
      ).toBe(1);
      expect(
        sinceOpeningIndex(api, "wages"),
        `${where}: day-one wage index`,
      ).toBe(1);
      expect(
        retirementAwardMonthlyMinor(api, claimant)!.monthlyMinor,
        `${where}: day-one award`,
      ).toBe(first.award);
      // Every means test reads the same line, each household's own, from its facts.
      const dayOneFacts = placesFacts(api, [chain.townPlaceId]);
      const dayOneHomes = [...dayOneFacts.households.values()].slice(0, 40);
      expect(dayOneHomes.length).toBeGreaterThan(0);
      for (const h of dayOneHomes)
        expect(
          h.povertyLineDollars,
          `${where}: day-one means-test line of ${h.id}`,
        ).toBe(povertyLineDollars(core, h.ages, 1));

      // A year and about a month on, in February of the next year.
      advanceCore(core, addDays(makeIsoDate(`${openingYear + 1}-02-10`), 0));
      const index = taxIndexOf(api)!;
      const prices = index("prices", openingYear);
      const wages = index("wages", openingYear);
      expect(
        prices,
        `${where}: prices ${prices} did not move, so this proves nothing`,
      ).not.toBe(1);
      expect(
        wages,
        `${where}: wages ${wages} did not move, so this proves nothing`,
      ).not.toBe(1);

      // 1. The Census poverty line, every household's, by the prices.
      const rows = householdPoverty(core).slice(0, 40);
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows)
        expect(
          near(
            row.thresholdMinor,
            povertyThresholdMinor(
              core,
              row.size,
              row.children,
              row.eldestAge,
              1,
            ) * prices,
          ),
          `${where}: household ${row.householdId} line ${row.thresholdMinor} against base times ${prices}`,
        ).toBe(true);

      // 2. The line every means test reads, each household's, by the prices.
      const facts = placesFacts(api, [chain.townPlaceId]);
      const homes = [...facts.households.values()].slice(0, 40);
      expect(homes.length).toBeGreaterThan(0);
      for (const h of homes)
        expect(
          near(h.povertyLineDollars, povertyLineDollars(core, h.ages) * prices),
          `${where}: means-test line of ${h.id} ${h.povertyLineDollars} against base times ${prices}`,
        ).toBe(true);
      const moved = povertyLineDollars(core, [40, 40, 10], prices);
      expect(
        near(moved, first.line * prices),
        `${where}: line ${moved} against ${first.line} times ${prices}`,
      ).toBe(true);

      // 3. The income fifth limits, by the pay. A pay between the old and
      // the moved first limit sits one fifth apart; the caller reads the same index.
      const limit =
        (COUNTED as unknown as Record<string, { value: number }>)[
          "countedIncomeFifthLimit1Dollars"
        ]!.value * 100;
      const between = (limit * (1 + wages)) / 2;
      expect(
        incomeBandOf(between, wages),
        `${where}: a pay between the day-one and moved limit`,
      ).toBe(incomeBandOf(between, 1) + (wages > 1 ? -1 : 1));
      expect(
        incomeBandOf(limit * wages * 0.999, wages),
        `${where}: just under the moved limit`,
      ).toBe(0);
      expect(
        incomeBandOf(limit * wages * 1.001, wages),
        `${where}: just over the moved limit`,
      ).toBeGreaterThanOrEqual(1);
      const date = core.date;
      for (const h of households)
        expect(
          groupKeyOf(rt, h, date).incomeBand,
          `${where}: household ${h.id} band read with the pay index ${wages}`,
        ).toBe(incomeBandOf(householdIncome(rt, h), wages));
      // Every other engine reads the same fifth (health, crime, prices, bills, schools, births, stances).
      for (const h of households.slice(0, 50))
        expect(
          incomeBandOn(api, householdIncome(rt, h)),
          `${where}: household ${h.id} band as every engine reads it`,
        ).toBe(incomeBandOf(householdIncome(rt, h), wages));

      // 4. The award a new claim sets, by the pay.
      const base = retirementAwardMonthlyMinor(api, claimant, 1)!;
      const now = retirementAwardMonthlyMinor(api, claimant)!;
      expect(
        near(now.monthlyMinor, Math.floor(base.monthlyMinor * wages)),
        `${where}: award ${now.monthlyMinor} against base ${base.monthlyMinor} times ${wages}`,
      ).toBe(true);
      process.stderr.write(
        `thresholds ${where}: prices ${prices}, wages ${wages}; ` +
          `poverty ${first.poverty[0]!.thresholdMinor} -> ${rows[0]!.thresholdMinor}; ` +
          `line of three ${first.line} -> ${moved}; ` +
          `award ${first.award} -> ${now.monthlyMinor}\n`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 600_000);
});
