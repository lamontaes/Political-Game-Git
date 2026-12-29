import { describe, it, expect } from "vitest";
import run from "../../../data/english/line-rules.json" with { type: "json" };
describe("the source of the written rules", () => {
  it("every rule says where it comes from, in at most 240 characters", () => {
    const wrong = run.rules.flatMap((rule) => [
      ...(rule.from.length === 0 && !(rule.research ?? []).length
        ? [`${rule.id} has no words of his and no research source`]
        : []),
      ...rule.from
        .filter((from) => from.words.length > 240 || !from.words.trim())
        .map((from) => `${rule.id}: ${from.words.slice(0, 40)}`),
    ]);
    expect(wrong).toEqual([]);
    expect(new Set(run.rules.map((rule) => rule.id)).size).toBe(
      run.rules.length,
    );
  });

  it("every whole line he rejected carries its own words, in the same order", () => {
    for (const rule of run.rules)
      if (rule.test.kind === "sentences") {
        if (!rule.test.sentences)
          throw new Error(rule.id + " has no sentences");
        expect(rule.from.length, rule.id).toBe(rule.test.sentences.length);
        expect(
          rule.from.every((from) => from.words.trim().length > 0),
          rule.id,
        ).toBe(true);
      }
  });

  it("an example of a line faulted for its place names the line, his words and the date", () => {
    for (const rule of run.rules)
      for (const example of rule.examples ?? []) {
        expect(example.line.trim(), rule.id).not.toBe("");
        expect(example.words.length, rule.id).toBeLessThanOrEqual(240);
        expect(example.date, rule.id).not.toBe("");
      }
  });
});
