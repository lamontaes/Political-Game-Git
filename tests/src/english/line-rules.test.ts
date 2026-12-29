import { describe, it, expect } from "vitest";
import ruleData from "../../../data/english/line-rules.json";
const { rules } = ruleData;
const allowedSubjects = ["line", "set", "exchange", "piece-in-context", "path"];
describe("every rule says what it judges", () => {
  it("each rule judges a line, a set, an exchange or a line in its context", () => {
    const wrong = rules
      .filter((rule) => !allowedSubjects.includes(rule.judges))
      .map((rule) => `${rule.id}: judges is ${String(rule.judges)}`);
    expect(wrong).toEqual([]);
  });

  it("a rule on a set or an exchange whose detector reads one line says so, and no other rule does", () => {
    const wrong = rules.flatMap((rule) => {
      const readsOneLine = ["phrases", "patterns", "sentences"].includes(
        rule.test.kind,
      );
      const whole = rule.judges === "set" || rule.judges === "exchange";
      if (whole && readsOneLine && rule.detectorReads !== "line")
        return [
          `${rule.id} judges a ${rule.judges} but its detector reads a line; set detectorReads`,
        ];
      if (rule.detectorReads && !(whole && readsOneLine))
        return [`${rule.id} has detectorReads but no mismatch`];
      return [];
    });
    expect(wrong).toEqual([]);
  });
});
