import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  register,
  controlLabels,
  labelProblems,
  EXEMPT,
  exemptProblems,
  jsonStrings,
  literals,
  sentenceShaped,
} from "../../../scripts/words/line-register";
import { loadingLines } from "../../../src/english/loading-step-words";
import loading from "../../../data/english/parts/loading-steps.json";
const baseline = JSON.parse(
  readFileSync(
    path.resolve(import.meta.dirname, "line-register-baseline.json"),
    "utf8",
  ),
);
describe("the line register", () => {
  it("keeps every code and data file at its exact recorded count", () => {
    const actual = register();
    expect(actual.codeLines).toEqual(baseline.codeLines);
    expect(actual.dataHeldLines).toEqual(baseline.dataHeldLines);
    expect(labelProblems(actual.controlLabels, baseline.controlLabels)).toEqual(
      [],
    );
  });
  it("requires review even when a replacement leaves the count unchanged", () => {
    const reviewed = controlLabels({ jobs: { take: "Take the job" } });
    const check = (jobs: Record<string, string>) =>
      labelProblems(controlLabels({ jobs }), reviewed);
    expect(check({ take: "Take the job" })).toEqual([]);
    expect(check({ take: "Take the job", extra: "Take the job" })).toEqual([
      "Unreviewed control /jobs/extra",
    ]);
    expect(check({ take: "Turn it down" })).toEqual([
      "Changed control /jobs/take",
    ]);
    expect(check({})).toEqual(["Stale control /jobs/take"]);
    expect(check({ other: "Take the job" })).toEqual([
      "Unreviewed control /jobs/other",
      "Stale control /jobs/take",
    ]);
    expect(
      Object.keys(controlLabels({ "a/b": "Job offer", a: { b: "Job offer" } })),
    ).toEqual(["/a~1b", "/a/b"]);
  });
  it("registers every bank file in data/english/parts", () => {
    const files = readdirSync(
      path.resolve(import.meta.dirname, "../../../data/english/parts"),
    )
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.replace(/\.json$/, ""))
      .sort();
    expect(files).toEqual([loading.register]);
    expect(loading.parts.length).toBeGreaterThan(0);
    expect(loadingLines(() => 0).sort()).toEqual(
      loading.parts.map((p) => p.text).sort(),
    );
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
