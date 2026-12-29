// The sentences over an area's numbers say only what its years show (the approved page's
// rule, Nov 12): the one-year move when it carries most of the change, a figure that never
// moved, and nothing where there is one year or no change to tell.
import { describe, expect, it } from "vitest";
import { metricsReport } from "../../../src/english/metrics-report";

const line = (key: string, values: number[]) => ({
  key,
  history: values.map((value, i) => ({ year: 2025 + i, value })),
  say: (value: number) => String(value),
  shown: (value: number) => value,
});

describe("Metrics sentences", () => {
  it("names the one-year move and where the figure stands since", () => {
    expect(metricsReport([line("employed", [25, 25, 17, 20])])).toBe(
      "The number of residents with a job fell from 25 in 2026 to 17 in 2027, and stood at 20 in 2028.",
    );
  });

  it("says a figure that never moved did not", () => {
    expect(metricsReport([line("rentals", [4, 4, 4])])).toBe(
      "The number of rental homes stood at 4 in every year from 2025 to 2027.",
    );
  });

  it("puts two that moved ahead of one that did not", () => {
    const said = metricsReport([
      line("rentals", [4, 4]),
      line("rent", [100, 120]),
      line("homeValue", [300, 250]),
    ]);
    expect(said).not.toContain("rental homes");
    expect(said).toContain("rose from 100");
    expect(said).toContain("fell from 300");
  });

  it("says nothing from a single year, or a figure that came back where it began", () => {
    expect(metricsReport([line("rent", [100])])).toBe("");
    expect(metricsReport([line("rent", [100, 102, 104, 102, 100])])).toBe("");
  });
});
