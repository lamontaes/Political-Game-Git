export interface MetricsRow {
  readonly unit: string;
  readonly now?: number;
  readonly before?: number | null;
}
export function shownValue(row: MetricsRow, value: number): number;
export function metricsFigure(
  row: MetricsRow,
  value: number,
  percentWord: string,
): string;
export function metricsChange(
  row: MetricsRow,
  pointsWord?: string,
): { direction: "same" | "up" | "down" | null; size: string };
