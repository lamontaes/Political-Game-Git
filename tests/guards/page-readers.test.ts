/**
 * The names a written page can ask for (data/english/pages/facts.json) and the
 * code that answers them (src/director/pages/world/) are one list: every name
 * has exactly one reader, and every reader has a name.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  READER_GROUPS,
  type ReaderGroup,
} from "../../src/director/pages/page-world";

const ROOT = join(import.meta.dirname, "..", "..");
type Names = Readonly<
  Record<"facts" | "fills", Readonly<Record<string, string>>>
>;
const list = JSON.parse(
  readFileSync(join(ROOT, "data/english/pages/facts.json"), "utf8"),
) as Names;

function readerFaults(
  names: Names,
  groups: Readonly<Record<string, ReaderGroup>>,
): string[] {
  const faults: string[] = [];
  for (const kind of ["facts", "fills"] as const) {
    const read = new Set<string>();
    for (const [group, readers] of Object.entries(groups))
      for (const name of Object.keys(readers[kind])) {
        read.add(name);
        if (name.split(".")[0] !== group)
          faults.push(`"${name}" is read in world/${group}.ts.`);
        if (!names[kind][name]) faults.push(`"${name}" isn't in ${kind}.`);
      }
    for (const name of Object.keys(names[kind]))
      if (!read.has(name)) faults.push(`"${name}" in ${kind} has no reader.`);
  }
  return faults;
}

describe("what a written page asks and what answers it", () => {
  it("has one reader for every name, and a name for every reader", () => {
    expect(readerFaults(list, READER_GROUPS)).toEqual([]);
  });

  it("takes in every file of readers", () => {
    const files = readdirSync(join(ROOT, "src/director/pages/world"))
      .map((file) => file.replace(/\.ts$/, ""))
      .sort();
    expect(Object.keys(READER_GROUPS).sort()).toEqual(files);
  });

  it("says no to a name with no reader, a reader with no name, and one in the wrong file", () => {
    const names = { facts: { "home.warm": "It is." }, fills: {} };
    const warm = { "home.warm": () => true };
    expect(readerFaults(names, { home: { facts: warm, fills: {} } })).toEqual(
      [],
    );
    expect(readerFaults(names, {})).toHaveLength(1);
    expect(
      readerFaults(
        { facts: {}, fills: {} },
        { home: { facts: warm, fills: {} } },
      ),
    ).toHaveLength(1);
    expect(
      readerFaults(names, { you: { facts: warm, fills: {} } }),
    ).toHaveLength(1);
  });
});
