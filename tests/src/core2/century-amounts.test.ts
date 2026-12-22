/**
 * The amounts a world opens with (the minimum wage, the unemployment maximum and weeks) are what
 * its own century of sessions set, as a share of its own opening pay (owner, Dec 7, 2026: "No
 * real figures in my game"; "It's all simulated by the game"). A session moves an amount only as
 * far as its most reluctant needed body would take it, a minimum wage is never cut by law, and
 * every row the laws engine opens with names the century's record. Drawn places (skill
 * drawn-place-tests); each assertion names the place and seed.
 */
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  amountSeries,
  amountSession,
  type CenturyAmount,
  type PartyPositions,
  type SessionChamber,
} from "../../../src/core2/electorate-century-laws";
import { setCenturyOpening } from "../../../src/core2/century-opening";
import { centuryAmount } from "../../../src/core2/electorate-century";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  lawChainForPlace,
  startingLawRows,
} from "../../../src/core2/laws-starting";
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";
import { parameter } from "../../../src/core2/parameters";
import "../../../src/core2/modules/laws";

const RUN = `century-amounts:${Date.now()}`;

// Where this test's two parties stand and how widely their members spread: a left party and a
// right party an even distance from the center (test data, not any real Congress).
const parties: PartyPositions = {
  [-1]: { position: -0.5, spread: 0.15 },
  [1]: { position: 0.5, spread: 0.15 },
};

const chamber = (lean: number, side: number): SessionChamber => ({
  chamber: "test",
  body: "legislature",
  members: Array.from({ length: 41 }, (_, i) => ({
    side,
    lean: lean + (i - 20) / 200,
  })),
});

describe("the century sets a world's law amounts", () => {
  const wage = amountSeries(false).find((r) => r.series === "minimum-wage")!;

  it("raises an amount only part of the way, and as far as the most reluctant chamber goes", () => {
    const left = new Map<string, CenturyAmount>();
    amountSession(
      "US-ZZ",
      1930,
      [chamber(-0.6, -1)],
      -1,
      [wage],
      left,
      parties,
    );
    const once = left.get("US-ZZ|minimum-wage")!.share;
    expect(once).toBeGreaterThan(0);
    amountSession(
      "US-ZZ",
      1932,
      [chamber(-0.6, -1)],
      -1,
      [wage],
      left,
      parties,
    );
    const twice = left.get("US-ZZ|minimum-wage")!.share;
    // Two sessions go further than one, by less than the first went.
    expect(twice).toBeGreaterThan(once);
    expect(twice - once * (1 - wage.erosionPerYear.value) ** 2).toBeLessThan(
      once,
    );
    // A second chamber held by one seat moves on its most reluctant needed member, so the raise
    // stops lower; one the other party holds lets none through.
    const narrow: SessionChamber = {
      chamber: "narrow",
      body: "legislature",
      members: Array.from({ length: 41 }, (_, i) => ({
        side: i < 22 ? -1 : 1,
        lean: (i % 7) / 10,
      })),
    };
    const split = new Map<string, CenturyAmount>();
    amountSession(
      "US-ZZ",
      1930,
      [chamber(-0.6, -1), narrow],
      -1,
      [wage],
      split,
      parties,
    );
    const held = split.get("US-ZZ|minimum-wage")!.share;
    expect(held).toBeGreaterThan(0);
    expect(held).toBeLessThan(once);
    const blocked = new Map<string, CenturyAmount>();
    amountSession(
      "US-ZZ",
      1930,
      [chamber(-0.6, -1), chamber(0, 1)],
      -1,
      [wage],
      blocked,
      parties,
    );
    expect(blocked.get("US-ZZ|minimum-wage")!.share).toBe(0);
  });

  it("never cuts a minimum wage by law: it only falls behind pay", () => {
    const amounts = new Map<string, CenturyAmount>();
    amountSession(
      "US-ZZ",
      1930,
      [chamber(-0.6, -1)],
      -1,
      [wage],
      amounts,
      parties,
    );
    const set = amounts.get("US-ZZ|minimum-wage")!;
    amountSession(
      "US-ZZ",
      1940,
      [chamber(0.9, 1)],
      1,
      [wage],
      amounts,
      parties,
    );
    const after = amounts.get("US-ZZ|minimum-wage")!;
    expect(after.share).toBeCloseTo(
      set.share * (1 - wage.erosionPerYear.value) ** 10,
      10,
    );
    expect(after.changedYear).toBe(set.changedYear);
  });

  it("opens every drawn place's minimum wage and unemployment rows from its own century, at three drawn places", () => {
    const start = gameStartDate();
    for (let i = 0; i < 3; i += 1) {
      const place = drawPlace(`${RUN}:${i}`, "century-amounts");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      setCenturyOpening(place.seed, start);
      const rows = startingLawRows(
        lawChainForPlace(place.key),
        place.seed,
        start,
      );
      const scale = worldOpeningScale(place.seed, start);
      for (const row of rows.filter((r) =>
        [
          "minimum-wage",
          "unemployment-insurance",
          "unemployment-weekly-maximum",
        ].includes(r.series),
      )) {
        // Only the nation and the state set these, and each names its century record.
        expect(["federal", "state"], where).toContain(row.level);
        const ids = (row.terms?.centuryRecordIds ?? []) as string[];
        expect(ids.length, `${where}: ${row.id}`).toBeGreaterThan(0);
      }
      const federal = centuryAmount(place.seed, "US", "minimum-wage");
      const row = rows.find(
        (r) => r.series === "minimum-wage" && r.level === "federal",
      );
      if (!federal || federal.share === 0) {
        expect(row, where).toBeUndefined();
        continue;
      }
      const year = Number(start.slice(0, 4));
      const share =
        federal.share *
        (1 -
          amountSeries(true).find((r) => r.series === "minimum-wage")!
            .erosionPerYear.value) **
          Math.max(0, year - federal.satYear);
      const value = Math.round(
        share * scale.hourlyEarnings * parameter("minorPerDollar"),
      );
      if (value === 0) expect(row, where).toBeUndefined();
      else expect(row?.value, where).toBe(value);
    }
  });
});
