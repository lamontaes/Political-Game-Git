/**
 * The economy's months before the start are this world's own century, run a month at a step
 * from January 1925 (owner, Dec 7: "Every number comes from the world's own simulation, run from
 * 1925"): no published month is read, the same start and seed give the same century, and the
 * pre-start pass, the mortgages and the board read the same months.
 */
import { describe, expect, it } from "vitest";
import {
  MACRO_MODULE,
  macroCoreData,
  withCentralBank,
} from "../../../src/core2/modules/macro";
import {
  centuryMonths,
  historyMonths,
  monthKey,
  shiftMonth,
  worldMonth,
  worldMortgageRate,
  worldYearPriceIndex,
  type MacroMonth,
} from "../../../src/core2/macro-model";
import { experiencedInflationPct } from "../../../src/core2/central-bank-board";
import { parameter } from "../../../src/core2/parameters";
import {
  preStartHistory,
  preStartWindow,
  runPreStart,
} from "../../../src/core2/pre-start";
import { createCore } from "../../../src/core2/state";
import type { CoreInput, Source } from "../../../src/core2/types";

const data = macroCoreData();
const p = (key: string) => parameter(key, data.parameters);
const FIGURES = [
  "unemploymentPct",
  "priceIndex",
  "payrollJobsThousands",
  "hourlyEarnings",
  "policyRatePct",
  "treasury10Pct",
  "mortgage30Pct",
] as const;

const drawnSeed = (label: string) =>
  `${label}-${Math.random().toString(36).slice(2, 10)}`;
/** A start date drawn at random between 1990 and 2035, so no test leans on one opening. */
function drawnStart(): string {
  const year = 1990 + Math.floor(Math.random() * 46);
  const month = 1 + Math.floor(Math.random() * 12);
  const day = 1 + Math.floor(Math.random() * 28);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
const pick = <K extends keyof MacroMonth>(
  row: MacroMonth,
  keys: readonly K[],
) => Object.fromEntries(keys.map((key) => [key, row[key]]));

describe("the world's own century", () => {
  it("is the same for the same start and seed, and differs across seeds", () => {
    const start = drawnStart(),
      a = drawnSeed("century-a"),
      b = drawnSeed("century-b");
    const where = `start ${start}, seeds ${a} and ${b}`;
    const once = centuryMonths(start, a, p);
    // A fresh lookup of the same strengths runs the century again, not the kept copy.
    const fresh = (key: string) => parameter(key, macroCoreData().parameters);
    expect(centuryMonths(start, a, fresh), where).toEqual(once);
    const other = centuryMonths(start, b, p);
    expect(other.length, where).toBe(once.length);
    const differing = once.filter(
      (row, i) =>
        row.unemploymentPct !== other[i]!.unemploymentPct ||
        row.priceIndex !== other[i]!.priceIndex,
    );
    expect(differing.length, where).toBeGreaterThan(once.length / 2);
  });

  it("starts in January 1925 and ends at the opening month, the last complete month before the start", () => {
    const start = drawnStart(),
      seed = drawnSeed("century-span");
    const where = `start ${start}, seed ${seed}`;
    const months = centuryMonths(start, seed, p);
    expect(months[0]!.month, where).toBe(`${p("macroCenturyFirstYear")}-01`);
    expect(months[0]!.month, where).toBe("1925-01");
    expect(months.at(-1)!.month, where).toBe(
      shiftMonth(monthKey(start), -1, p),
    );
    // Every month in order, none missing, every one from the history before the start.
    for (const [i, row] of months.entries()) {
      expect(row.month, where).toBe(shiftMonth(months[0]!.month, i, p));
      expect(row.kind, `${where} ${row.month}`).toBe("history");
    }
  });

  it("raises prices over the century and never brings unemployment to zero", () => {
    const start = drawnStart(),
      seed = drawnSeed("century-prices");
    const where = `start ${start}, seed ${seed}`;
    const months = centuryMonths(start, seed, p);
    expect(months.at(-1)!.priceIndex, where).toBeGreaterThan(
      months[0]!.priceIndex,
    );
    expect(months.at(-1)!.hourlyEarnings, where).toBeGreaterThan(
      months[0]!.hourlyEarnings,
    );
    for (const row of months) {
      expect(row.unemploymentPct, `${where} ${row.month}`).toBeGreaterThan(0);
      for (const key of FIGURES)
        expect(Number.isFinite(row[key]), `${where} ${row.month} ${key}`).toBe(
          true,
        );
    }
  });

  it("has no downturn on a schedule: the gaps between unemployment peaks are not all equal", () => {
    const start = drawnStart(),
      seed = drawnSeed("century-peaks");
    const where = `start ${start}, seed ${seed}`;
    const months = centuryMonths(start, seed, p);
    // A peak: the highest unemployment within two years either side.
    const reach = 24;
    const peaks: number[] = [];
    for (let i = reach; i < months.length - reach; i++) {
      const here = months[i]!.unemploymentPct;
      let highest = true;
      for (let j = i - reach; j <= i + reach && highest; j++)
        if (j !== i && months[j]!.unemploymentPct >= here) highest = false;
      if (highest) peaks.push(i);
    }
    const gaps = peaks.slice(1).map((at, i) => at - peaks[i]!);
    process.stderr.write(
      `${where}: ${peaks.length} unemployment peaks, gaps in months ${gaps.join(", ")}\n`,
    );
    expect(peaks.length, where).toBeGreaterThanOrEqual(3);
    expect(
      new Set(gaps).size,
      `${where}: gaps ${gaps.join(", ")}`,
    ).toBeGreaterThan(1);
  });

  it("moves what people treat as normal toward what they lived", () => {
    const start = drawnStart(),
      seed = drawnSeed("century-normal");
    const where = `start ${start}, seed ${seed}`;
    const months = centuryMonths(start, seed, p);
    for (let i = 1; i < months.length; i++) {
      const before = months[i - 1]!,
        row = months[i]!;
      const lived = before.unemploymentPct - before.naturalUnemploymentPct;
      const moved = row.naturalUnemploymentPct - before.naturalUnemploymentPct;
      expect(
        Math.sign(moved) * Math.sign(lived) >= 0,
        `${where} ${row.month}`,
      ).toBe(true);
    }
  });
});

describe("the months play keeps and reads", () => {
  it("keeps the century's last years, ending at the opening month", () => {
    const start = drawnStart(),
      seed = drawnSeed("history");
    const where = `start ${start}, seed ${seed}`;
    const century = centuryMonths(start, seed, p);
    const kept = historyMonths(start, seed, p);
    expect(kept, where).toEqual(century.slice(-kept.length));
    expect(kept.length, where).toBeGreaterThanOrEqual(p("macroHistoryMonths"));
    const openingYear = Number(kept.at(-1)!.month.slice(0, 4));
    expect(
      kept[0]!.month <= `${openingYear - p("macroHistoryKeptYears")}-01`,
      where,
    ).toBe(true);
    expect(historyMonths(start, seed, p), where).toEqual(kept);
  });

  it("reads each past month as the century's, and nothing before 1925 or after the opening", () => {
    const start = drawnStart(),
      seed = drawnSeed("world-month");
    const where = `start ${start}, seed ${seed}`;
    const century = centuryMonths(start, seed, p);
    for (const row of century)
      expect(
        worldMonth(row.month, start, seed, p),
        `${where} ${row.month}`,
      ).toBe(row);
    expect(worldMonth("1924-12", start, seed, p), where).toBeUndefined();
    expect(
      worldMonth(shiftMonth(century.at(-1)!.month, 1, p), start, seed, p),
      where,
    ).toBeUndefined();
    // A whole year's price index is the mean of its months.
    const year = 1925 + Math.floor(Math.random() * 60);
    const inYear = century.filter((row) => row.month.startsWith(`${year}-`));
    expect(
      worldYearPriceIndex(year, start, seed, p),
      `${where} ${year}`,
    ).toBeCloseTo(
      inYear.reduce((sum, row) => sum + row.priceIndex, 0) / inYear.length,
      9,
    );
    expect(worldYearPriceIndex(1924, start, seed, p), where).toBeUndefined();
  });

  it("gives a past month's mortgage rate as the century's 30-year rate", () => {
    const start = drawnStart(),
      seed = drawnSeed("mortgage");
    const where = `start ${start}, seed ${seed}`;
    const century = centuryMonths(start, seed, p);
    for (const row of century)
      expect(
        worldMortgageRate(row.month, start, seed, p),
        `${where} ${row.month}`,
      ).toBe(row.mortgage30Pct);
    // Before the first month, the first; after the opening, the opening's.
    expect(worldMortgageRate("1900-06", start, seed, p), where).toBe(
      century[0]!.mortgage30Pct,
    );
    expect(
      worldMortgageRate(
        shiftMonth(century.at(-1)!.month, 6, p),
        start,
        seed,
        p,
      ),
      where,
    ).toBe(century.at(-1)!.mortgage30Pct);
  });

  it("gives a board member the inflation of the world's own prices they lived through", () => {
    const start = drawnStart(),
      seed = drawnSeed("lived");
    const world = { startedAt: start, seed };
    const where = `start ${start}, seed ${seed}`;
    const year = Number(start.slice(0, 4));
    const older = experiencedInflationPct(1935, year, world, p),
      younger = experiencedInflationPct(year - 30, year, world, p);
    expect(Number.isFinite(older), where).toBe(true);
    expect(Number.isFinite(younger), where).toBe(true);
    expect(older, where).not.toBe(younger);
    // Another world's prices give the same person another lesson.
    const other = experiencedInflationPct(
      1935,
      year,
      {
        startedAt: start,
        seed: drawnSeed("lived-other"),
      },
      p,
    );
    expect(other, where).not.toBe(older);
  });
});

describe("the economy's pre-start pass", () => {
  const source: Source = {
    tag: "ESTIMATED",
    asOf: "2000-01-01",
    citation: "Technical fixture records.",
    estimatedFrom: "Macro pre-start fixture only.",
  };
  const input = (seed: string, startedAt: string): CoreInput =>
    withCentralBank({
      seed,
      startedAt,
      people: [],
      households: [],
      jobs: [],
      organizations: [
        {
          id: "organization:past",
          name: "past",
          placeId: "place:past",
          kind: "employer",
          liquidMinor: 0,
          source: { ...source, asOf: startedAt },
        },
      ],
      finance: { contracts: [], facilities: [], businesses: [], gaps: [] },
      focusPersonIds: [],
      focusPlaceIds: [],
      calendarDates: [],
      gaps: [],
    });

  it("records each month's conditions as the world's own month", () => {
    const startedAt = drawnStart(),
      seed = drawnSeed("pre-start");
    const where = `start ${startedAt}, seed ${seed}`;
    const core = createCore(input(seed, startedAt), {
      data,
      modules: [MACRO_MODULE],
    });
    const back = 1 + Math.floor(Math.random() * 20);
    runPreStart(
      core,
      preStartWindow(
        core,
        `${Number(startedAt.slice(0, 4)) - back}-01-01`,
        "month",
      ),
    );
    const rows = preStartHistory(core, { kind: "economy.conditions" });
    expect(rows.length, where).toBeGreaterThan(back * 12 - 12);
    for (const row of rows) {
      const month = row.date.slice(0, "YYYY-MM".length);
      const own = worldMonth(month, startedAt, seed, p);
      expect(own, `${where} ${row.id}`).toBeDefined();
      expect(row.facts, `${where} ${row.id}`).toEqual(pick(own!, FIGURES));
    }
  });
});
