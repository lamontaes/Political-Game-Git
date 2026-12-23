import { describe, expect, it } from "vitest";

import bank from "../../../data/english/parts/loading-steps.json" with { type: "json" };
import { loadingLines } from "../../../src/english/loading-step-words";

/** A repeatable stand-in for the server's draw, one per load. */
const draws = (load: number) => {
  let state = load * 7919 + 1;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
};

const runs = new Map<string, string[]>();
for (const part of bank.parts)
  runs.set(part.move, [...(runs.get(part.move) ?? []), part.text]);

describe("one load's lines", () => {
  it("shows every line once, each run together and in order", () => {
    for (let load = 0; load < 200; load += 1) {
      const lines = loadingLines(draws(load));
      expect(lines).toHaveLength(bank.parts.length);
      expect(new Set(lines).size).toBe(bank.parts.length);
      for (const run of runs.values()) {
        const at = lines.indexOf(run[0]!);
        expect(lines.slice(at, at + run.length)).toEqual(run);
      }
    }
  });

  it("orders two loads differently", () => {
    expect(loadingLines(draws(1))).not.toEqual(loadingLines(draws(2)));
  });
});
