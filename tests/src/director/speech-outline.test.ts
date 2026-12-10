import { describe, expect, it } from "vitest";
import OUTLINES from "../../../src/director/data/speech-outlines.json" with { type: "json" };
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { outlineOf } from "../../../src/director/speech-outline";
import TOLD from "../../../data/english/outlines.json" with { type: "json" };
setBookkeeping(false);

/** Two full clauses joined by a comma alone (a simple reader; the shared composed check replaces it once it lands on main). */
const CLAUSE_START =
  /^(?:I|I'm|I'll|I've|I'd|we|we're|we'll|we've|you're|you'll|it's|they're|they'll|that's|this is)\b/i;
const SUBORDINATE =
  /^(?:if|when|whether|because|while|as|since|after|before|until|though|although|once|unless|where|whoever|whatever|wherever|and|but|so|or|nor|for|yet|with|without|from|to|in|on|at|over|under|across|all|every|whichever|however|first|second|third|next|then|now)\b/i;
const FINITE =
  /\b(?:I'm|I'll|I've|I'd|we're|we'll|we've|it's|that's|is|are|was|were|am|will|has|have|had|can|did|does)\b/i;
export function commaSplices(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).filter((sentence) => {
    const parts = sentence.split(/,\s+/);
    if (parts.length > 3) return false;
    // The clause before the comma is read from where it starts: a list
    // inside a "Because ..." clause ("affordable, reliable energy") keeps
    // the clause subordinate (W-F, Nov 12).
    const clauseBefore = (at: number) => {
      let from = at - 1;
      while (
        from > 0 &&
        !CLAUSE_START.test(parts[from]!) &&
        !SUBORDINATE.test(parts[from]!)
      )
        from -= 1;
      return parts.slice(from, at).join(", ");
    };
    return parts.some(
      (part, at) =>
        at > 0 &&
        CLAUSE_START.test(part) &&
        !SUBORDINATE.test(clauseBefore(at)) &&
        FINITE.test(parts[at - 1]!),
    );
  });
}

describe("every speech through the one outline planner", () => {
  it("has a planner row and an outline row for every kind of speech, with a greeting first and a close last", () => {
    for (const kind of Object.keys(OUTLINES.kinds)) {
      outlineOf(kind);
      const row = TOLD.kinds[kind as keyof typeof TOLD.kinds] as
        | { sections: readonly { name: string; required?: boolean }[] }
        | undefined;
      expect(row, kind).toBeTruthy();
      const names = row!.sections.map((section) => section.name);
      expect(names[0], kind).toBe("greeting");
      expect(names.at(-1), kind).toBe("close");
      for (const section of ["greeting", "close"])
        expect(
          row!.sections.find((row) => row.name === section)?.required,
          `${kind} ${section}`,
        ).toBe(true);
    }
    expect(outlineOf("inaugural").numberedAsks).toBe(false);
    expect(outlineOf("inaugural").ownRecord).toBe(false);
  });
});
