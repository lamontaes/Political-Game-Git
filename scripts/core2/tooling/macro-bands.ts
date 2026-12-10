/**
 * Calibration check, outside the game: each simulated month's 12-month changes and each
 * simulated quarter's growth against the 1990-2026 bands (5th to 95th percentile of the
 * published series). The game never reads these; they only say whether a world's own economy
 * moves the way real economies have (owner, Dec 7: "Real data was only calibration for the
 * math and relationships, never a value the game plays").
 */
import bandsFile from "../../../data/research/macro/series/bands.json" with { type: "json" };
import outputBand from "../../../data/research/macro/series/output-band.json" with { type: "json" };
import {
  quarterOf,
  shiftMonth,
  type MacroMonth,
  type MacroParameter,
} from "../../../src/core2/macro-model";

export const MACRO_BANDS = {
  unemployment12MonthChangePoints: [
    bandsFile.unemploymentPct.p05,
    bandsFile.unemploymentPct.p95,
  ],
  prices12MonthChangePct: [bandsFile.priceIndex.p05, bandsFile.priceIndex.p95],
  payrollJobs12MonthChangePct: [
    bandsFile.payrollJobsThousands.p05,
    bandsFile.payrollJobsThousands.p95,
  ],
  outputAnnualizedQuarterlyGrowthPct: [outputBand.p05, outputBand.p95],
  citation:
    "5th to 95th percentile of each measure, 1990 to 2026; data/research/macro/series/bands.json and output-band.json.",
} as const;

export interface BandResult {
  measure: string;
  at: string;
  value: number;
  low: number;
  high: number;
  inside: boolean;
  /** True when the 12-month base is a month of the world's century before the start. */
  baseIsHistory: boolean;
}

/** Each month's 12-month changes and each quarter's growth against the 1990-2026 bands. With `all`, the century's months are checked too, not only the simulated ones. */
export function checkBands(
  months: readonly MacroMonth[],
  p: MacroParameter,
  options: { all?: boolean } = {},
): BandResult[] {
  const checked = (row: MacroMonth) => options.all || row.kind === "simulated";
  const byMonth = new Map(months.map((row) => [row.month, row]));
  const out: BandResult[] = [];
  const hundred = p("macroHundred"),
    one = p("one");
  const push = (
    measure: string,
    at: string,
    value: number,
    [low, high]: readonly number[],
    baseIsHistory: boolean,
  ) =>
    out.push({
      measure,
      at,
      value,
      low: low!,
      high: high!,
      inside: value >= low! && value <= high!,
      baseIsHistory,
    });
  for (const row of months) {
    if (!checked(row)) continue;
    const base = byMonth.get(
      shiftMonth(row.month, -p("macroMonthsPerYear"), p),
    );
    if (!base) continue;
    const fromHistory = base.kind === "history";
    push(
      "unemployment",
      row.month,
      row.unemploymentPct - base.unemploymentPct,
      MACRO_BANDS.unemployment12MonthChangePoints,
      fromHistory,
    );
    push(
      "prices",
      row.month,
      (row.priceIndex / base.priceIndex - one) * hundred,
      MACRO_BANDS.prices12MonthChangePct,
      fromHistory,
    );
    push(
      "payrollJobs",
      row.month,
      (row.payrollJobsThousands / base.payrollJobsThousands - one) * hundred,
      MACRO_BANDS.payrollJobs12MonthChangePct,
      fromHistory,
    );
  }
  // Quarterly output: the mean of each complete quarter against the one before.
  const quarters = new Map<string, MacroMonth[]>();
  for (const row of months) {
    const rows = quarters.get(quarterOf(row.month, p)) ?? [];
    rows.push(row);
    quarters.set(quarterOf(row.month, p), rows);
  }
  const complete = [...quarters].filter(
    ([, rows]) => rows.length === p("macroMonthsPerQuarter"),
  );
  for (let i = 1; i < complete.length; i++) {
    const [quarter, rows] = complete[i]!,
      [, before] = complete[i - 1]!;
    if (!rows.some(checked)) continue;
    const mean = (list: readonly MacroMonth[]) =>
      list.reduce((sum, row) => sum + row.realOutput, p("zero")) / list.length;
    push(
      "output",
      quarter,
      ((mean(rows) / mean(before)) ** p("macroQuartersPerYear") - one) *
        hundred,
      MACRO_BANDS.outputAnnualizedQuarterlyGrowthPct,
      before.some((row) => row.kind === "history"),
    );
  }
  return out;
}
