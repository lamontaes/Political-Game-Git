import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

/**
 * Every rule that can stop a filing has a line for the clerk to say. The rule
 * against two offices on one ballot had none, so she turned the player away
 * without a word (Hessen Cassel, Indiana; the CTO, Dec 22, 2026). The rules
 * are read from the check's own type, so a new rule comes with its line.
 */
const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

it("every rule that can stop a filing has a line for the clerk", () => {
  const check =
    /export interface RequirementCheck \{(?<body>[\s\S]*?)\n\}/.exec(
      read("src/core2/modules/elections.ts"),
    )?.groups?.body;
  const union = /readonly rule:(?<rules>[^;]*);/.exec(check ?? "")?.groups
    ?.rules;
  const rules = [...(union ?? "").matchAll(/"(?<rule>[a-z-]+)"/g)].map(
    (row) => row.groups!.rule!,
  );
  expect(rules).toContain("one-office-per-ballot");
  const said = new Set(
    (
      JSON.parse(read("data/english/parts/scene-talk.json")) as {
        parts: {
          uses: { purpose?: string; role?: string; move: string }[];
        }[];
      }
    ).parts.flatMap((part) =>
      part.uses
        .filter((use) => use.purpose === "filing-clerk" && use.role === "asker")
        .map((use) => use.move),
    ),
  );
  expect(rules.filter((rule) => !said.has(`rule-${rule}`))).toEqual([]);
});
