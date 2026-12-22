import { describe, expect, it } from "vitest";
import spending from "../../../src/core2/data/budgets/treasury-spending.json" with { type: "json" };
import { contractSaid } from "../../../src/english/contract-words";

// Every line a government buys work on (the treasury's providers, which the
// contracts engine awards) is said by its own word, never by a budget heading
// and never as only "the contract".
describe("contract words", () => {
  it("has a word for every line the contracts engine awards", () => {
    const lines = Object.keys(spending.providers.lines);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines)
      expect(contractSaid(line)).toMatch(/^the \S.* contract$/);
  });

  it("fails on a line with no word", () => {
    expect(contractSaid("schools")).toBe("the school contract");
    expect(() => contractSaid("no-such-line")).toThrow("no-such-line");
    expect(() => contractSaid(undefined)).toThrow("No word for a contract");
  });
});
