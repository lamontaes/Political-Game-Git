// Every area the Metrics page can make has a name to put on it, and every
// town figure has a subject for its sentences. No world is built.
import { describe, expect, it } from "vitest";
import bank from "../../../data/english/metrics-report.json";
import { METRICS_AREAS } from "../../../src/bench/metrics";
import controls from "../../../src/bench/data/controls.json";

describe("Metrics words", () => {
  it("names every area", () => {
    const names: Record<string, string> = controls.metrics.areas;
    expect(METRICS_AREAS.length).toBeGreaterThan(0);
    for (const area of METRICS_AREAS)
      expect(names[area.key], area.key).toBeTruthy();
  });

  it("has a sentence subject for every town figure", () => {
    const subjects: Record<string, string> = bank.subjects;
    const town = METRICS_AREAS.flatMap((area) => area.figures)
      .map(([figure]) => figure.split(":"))
      .filter(([section]) => section !== "state" && section !== "nation");
    expect(town.length).toBeGreaterThan(0);
    for (const [, key] of town) expect(subjects[key!], key).toBeTruthy();
  });
});
