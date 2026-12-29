import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  EXEMPT,
  exemptProblems,
  jsonStrings,
  literals,
  register,
  sentenceShaped,
} from "../../../scripts/words/line-register";

/**
 * The register of every sentence typed in the game's code or data outside the
 * writers' pages (owner, Nov 16: no leftovers, because every line is
 * registered and traceable), computed in scripts/words/line-register.ts. This
 * guard holds each list to the baseline beside it, which only shrinks. Fix the
 * line (delete it, or give it to the writers' pages), then lower the baseline
 * with `node --import tsx scripts/words/line-register.ts --write-baseline`.
 */
const BASELINE = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, "line-register-baseline.json"),
    "utf8",
  ),
) as ReturnType<typeof register>;

describe("the line register", () => {
  const now = register();

  const grew = (
    label: string,
    current: Record<string, number>,
    known: Record<string, number>,
  ) =>
    Object.entries(current)
      .filter(([name, count]) => count > (known[name] ?? 0))
      .map(
        ([name, count]) =>
          `${label} ${name}: ${count}, known ${known[name] ?? 0}`,
      );
  const stale = (
    label: string,
    current: Record<string, number>,
    known: Record<string, number>,
  ) =>
    Object.entries(known)
      .filter(([name, count]) => (current[name] ?? 0) < count)
      .map(
        ([name, count]) =>
          `${label} ${name}: ${current[name] ?? 0}, lower ${count} in line-register-baseline.json`,
      );

  it("adds no sentence typed in code or a data file", () => {
    expect([
      ...grew("code", now.codeLines, BASELINE.codeLines),
      ...grew("data", now.dataHeldLines, BASELINE.dataHeldLines),
    ]).toEqual([]);
  });
  it("lowers the baseline as soon as a line goes", () => {
    expect([
      ...stale("code", now.codeLines, BASELINE.codeLines),
      ...stale("data", now.dataHeldLines, BASELINE.dataHeldLines),
    ]).toEqual([]);
  });
  it("tells a sentence from a code token", () => {
    expect(sentenceShaped("You meet {name} at the door.")).toBe(true);
    expect(sentenceShaped("person-card")).toBe(false);
    expect(sentenceShaped("scene.opening.home")).toBe(false);
    expect(literals('const a = "Hello there friend"; // "Not code"')).toEqual([
      "Hello there friend",
    ]);
    // A record value the code compares is never said, as a literal beside
    // === or !== or as the file's own constant used only in comparisons.
    expect(
      literals(
        'const TOPIC = "Planning and zoning";\nif (a === "Some words to test") x(TOPIC === b, b !== TOPIC);',
      ),
    ).toEqual([]);
    expect(
      literals('const TOPIC = "Planning and zoning";\nsay(TOPIC);'),
    ).toEqual(["Planning and zoning"]);
    expect(
      jsonStrings({
        label: "A label here",
        note: "A note here",
        rows: ["Row one"],
      }),
    ).toEqual(["Row one"]);
  });
  it("proves every exempt constant by its readers: nothing that puts words on a screen reads it", () => {
    // line-register-exempt.json: each entry gives its reason, still exists,
    // and is read outside tests and developer files only through the fields
    // its row names. A new reader on a player's path fails here.
    expect(EXEMPT.length).toBeGreaterThan(0);
    expect(exemptProblems()).toEqual([]);
  });
});
