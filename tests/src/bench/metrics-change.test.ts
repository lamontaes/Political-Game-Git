import { describe, expect, it } from "vitest";
import {
  metricsChange,
  metricsFigure,
} from "../../../src/bench/ui/metrics-change.mjs";

// A Metrics row's change from last year is the difference of the two figures the row shows
// (Words lead, Nov 13: "$209,000 / last year $207,000, up $2,200"). The figures are
// rounded to three figures for display, so a change taken from the raw values disagreed.
describe("Metrics change from last year comes from the shown figures", () => {
  const row = (unit: string, now: number, before: number | null) => ({
    unit,
    now,
    before,
  });

  it("home value: $209,400 against $207,200 shows $209,000, $207,000 and up $2,000", () => {
    const r = row("money", 20_940_000, 20_720_000);
    expect(metricsFigure(r, r.now, "%")).toBe("$209,000");
    expect(metricsFigure(r, r.before!, "%")).toBe("$207,000");
    expect(metricsChange(r)).toEqual({ direction: "up", size: "$2,000" });
  });

  it("dollars: rent $1,231.20 against $1,228.80 shows $1,230 both ways and no change", () => {
    const r = row("dollars", 1231.2, 1228.8);
    expect(metricsFigure(r, r.now, "%")).toBe("$1,230");
    expect(metricsFigure(r, r.before!, "%")).toBe("$1,230");
    expect(metricsChange(r)).toEqual({ direction: "same", size: "" });
  });

  it("down, and the size is the shown difference", () => {
    const r = row("money", 20_720_000, 20_940_000);
    expect(metricsChange(r)).toEqual({ direction: "down", size: "$2,000" });
  });

  it("millions use the shown tenths", () => {
    const r = row("money", 524_900_000, 515_100_000);
    expect(metricsFigure(r, r.now, "%")).toBe("$5.2 million");
    expect(metricsFigure(r, r.before!, "%")).toBe("$5.2 million");
    expect(metricsChange(r).direction).toBe("same");
  });

  it("counts and percents use their shown figures", () => {
    expect(metricsChange(row("count", 1000.4, 999.6))).toEqual({
      direction: "same",
      size: "",
    });
    expect(metricsChange(row("count", 1500.4, 1000.6))).toEqual({
      direction: "up",
      size: "499",
    });
    expect(metricsChange(row("percent", 5.04, 4.96), "points")).toEqual({
      direction: "same",
      size: "",
    });
    expect(metricsChange(row("percent", 5.2, 4.8), "points")).toEqual({
      direction: "up",
      size: "0.4 points",
    });
  });

  it("counts shown exactly give an exact change (3,214 against 3,213)", () => {
    const r = row("count", 3214, 3213);
    expect(metricsFigure(r, r.now, "%")).toBe("3,214");
    expect(metricsFigure(r, r.before!, "%")).toBe("3,213");
    expect(metricsChange(r)).toEqual({ direction: "up", size: "1" });
    expect(metricsChange(row("count", 3213, 3214))).toEqual({
      direction: "down",
      size: "1",
    });
  });

  it("no last year, no change", () => {
    expect(metricsChange(row("money", 1, null))).toEqual({
      direction: null,
      size: "",
    });
  });
});

// The approved drawing (Dec 28): an hour's pay reads in cents, and a change under a dollar in ¢.
describe("Metrics figures under a hundred dollars keep their cents", () => {
  it("shows $28.32 against $27.47 and up 85¢", () => {
    const r = { unit: "dollars", now: 28.3214, before: 27.4712 };
    expect(metricsFigure(r, r.now, "%")).toBe("$28.32");
    expect(metricsFigure(r, r.before, "%")).toBe("$27.47");
    expect(metricsChange(r)).toEqual({ direction: "up", size: "85¢" });
  });

  it("writes a percent with no space", () => {
    expect(metricsFigure({ unit: "percent" }, 4.04, "%")).toBe("4.0%");
  });
});
