import { describe, expect, it } from "vitest";
import { partsOf } from "../../../src/english/outline-planner";

// Occasion and time in the address planner (SL11, Dec 3). The four export
// worlds' first address to Congress, 2025-03-04, six weeks after the oath,
// opened "Fellow citizens." (the inaugural's greeting) and said "This year the
// worst disaster to hit the country was the fires" with no year of the term
// behind it. Over every piece of the bank, not a seed: what a first address to
// Congress may open with, and what a term not yet a year old may not say.
const ruledOut = (kind: string, fact: string) =>
  partsOf(kind).filter((part) => (part.use.excludesFacts ?? []).includes(fact));
const offered = (kind: string, fact: string) =>
  partsOf(kind).filter(
    (part) => !(part.use.excludesFacts ?? []).includes(fact),
  );

describe("the address planner's occasion and time", () => {
  it("opens a first address to Congress only on a greeting that names Congress", () => {
    const greetings = offered("state-of-the-union", "first-to-congress").filter(
      (part) => part.move === "greeting",
    );
    expect(greetings.length).toBeGreaterThan(0);
    for (const part of greetings)
      expect(part.text, part.key).toMatch(
        /\b(Congress|House|Senate|Speaker)\b/,
      );
    // The greetings the export worlds played.
    const out = ruledOut("state-of-the-union", "first-to-congress").map(
      (part) => part.text,
    );
    expect(out).toContain("Fellow citizens.");
    expect(out).toContain("My fellow Americans.");
  });

  it("says nothing about the year behind a term not yet a year old", () => {
    const out = ruledOut("state-of-the-union", "term-under-a-year").map(
      (part) => part.text,
    );
    // The lines the export worlds played on 2025-03-04.
    for (const text of [
      "This year the worst disaster to hit the country was the {the-disaster}.",
      "{nation} spent the year answering {the-disaster}, and the answer isn't finished.",
      "None of that stands apart from the disaster that struck {nation} this year, so I have to begin there.",
      "A disaster changed this year for {nation}, and it changes what I have to say.",
    ])
      expect(out, text).toContain(text);
    // A line about the year ahead still plays.
    const kept = offered("inaugural", "term-under-a-year").concat(
      offered("state-of-the-union", "term-under-a-year"),
    );
    expect(
      kept.some((part) => / this year\b/.test(part.text)),
      "a look-ahead 'this year' line",
    ).toBe(true);
  });

  it("leaves every move of every address something to say", () => {
    for (const kind of [
      "state-of-the-union",
      "state-of-the-state",
      "town-address",
      "campaign-speech",
    ]) {
      const parts = partsOf(kind);
      for (const move of new Set(parts.map((part) => part.move))) {
        const left = parts.filter(
          (part) =>
            part.move === move &&
            !(part.use.excludesFacts ?? []).some(
              (fact) =>
                fact === "first-to-congress" || fact === "term-under-a-year",
            ),
        );
        expect(left.length, `${kind} ${move}`).toBeGreaterThan(0);
      }
    }
  });
});
