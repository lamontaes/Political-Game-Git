/**
 * The state legislators' per diem rule covers all 56 places and every row
 * cites its source (pool: office-pay-through-the-payroll-and-per-diem). A
 * place whose rate was not found is an estimate with its spread and where the
 * figure was estimated from, never missing. The allowance is hours of the
 * world's own average pay, so the dollars are the world's (owner, Dec 7, 2026).
 */
import { expect, it } from "vitest";
import perDiem from "../../../src/core2/data/office-day/state-legislator-per-diem.json" with { type: "json" };
import { placeStateKeys } from "../../../src/core2/places";
import { perDiemOf } from "../../../src/core2/office-day-state";
import { gameStartDate } from "../../../src/core2/game-start";
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";

interface Row {
  dailyPayHours: number;
  basis: string;
  tag: "SOURCED" | "ESTIMATED";
  spreadPayHours: number;
  source: string;
  estimatedFrom?: string;
}

it("has a cited row for every one of the 56 places", () => {
  const table = perDiem as unknown as {
    sources: Record<string, { url: string; title: string }>;
    places: Record<string, Row>;
  };
  const keys = [...placeStateKeys()].sort();
  expect(keys).toHaveLength(56);
  expect(Object.keys(table.places).sort()).toEqual(keys);
  const bases = new Set([
    "session-day",
    "calendar-day-in-session",
    "vouchered",
    "none",
  ]);
  for (const key of keys) {
    const row = table.places[key]!;
    expect(bases.has(row.basis), `${key} basis ${row.basis}`).toBe(true);
    // Every row names a source with a title and a link.
    const source = table.sources[row.source];
    expect(source, `${key} source ${row.source}`).toBeDefined();
    expect(source!.title.length, key).toBeGreaterThan(0);
    expect(source!.url.startsWith("http"), key).toBe(true);
    // An estimate says what it was estimated from and how far it may be off.
    if (row.tag === "ESTIMATED") {
      expect(
        row.estimatedFrom?.length ?? 0,
        `${key} estimatedFrom`,
      ).toBeGreaterThan(0);
      if (row.dailyPayHours > 0)
        expect(row.spreadPayHours, `${key} spread`).toBeGreaterThan(0);
    }
    // The reader gives the row back with its citation for a world seed.
    const world = { seed: "per-diem-data-test", startedAt: gameStartDate() };
    const read = perDiemOf(key, world);
    expect(read?.citation, key).toContain(key);
    expect(read!.dailyMinor, key).toBeGreaterThanOrEqual(0);
    // A sourced rule pays its hours at this world's own opening pay.
    if (row.tag === "SOURCED")
      expect(read!.dailyMinor, key).toBe(
        Math.round(
          row.dailyPayHours *
            worldOpeningScale(world.seed, world.startedAt).hourlyEarnings *
            100,
        ),
      );
  }
});
