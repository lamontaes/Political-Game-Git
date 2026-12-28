/**
 * The Metrics rows of one registry section, found in the page's own grouping:
 * the state's and the country's figures stand in their own level, every other
 * section in the town's. In the registry's order.
 */
import type { metricsView } from "../../src/bench/metrics";
import { OUTPUT_NUMBERS } from "../../src/core2/output-numbers";

type View = ReturnType<typeof metricsView>;

export function metricsRows(view: View, section: string) {
  const level =
    section === "nation" || section === "state" ? section : ("town" as const);
  const rows =
    view.levels
      .find((l) => l.key === level)
      ?.areas.flatMap((area) => area.rows) ?? [];
  return OUTPUT_NUMBERS.flatMap((number) => {
    if (number.metrics?.section !== section) return [];
    return rows.find((row) => row.key === number.metrics!.key) ?? [];
  });
}
