import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A scene-talk piece follows one move, or none (R24, deputy CTO, Dec. 4: R23).
 * The picker (`useFit`, src/english/scene-talk-words.ts) types a use's `after`
 * as one string (line 71) and keeps a piece only when that string equals the
 * move it follows (line 351, `u.after !== use.after`). A list never equals a
 * string, so a piece written `"after": ["answer", "tell"]` is cut from every
 * talk, in every place, and no test of the picker notices: its replies simply
 * never appear. This guard reads every bank file under `data/english/parts/`, finds
 * each `uses` entry whose `subject` is `scene` and fails on any `after` that is
 * not one string, naming the file, the piece and the value. The fix is to split
 * the piece into one piece per move, never to widen the picker.
 */
const BANKS = path.resolve(import.meta.dirname, "../../../data/english/parts");

function jsonFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return jsonFiles(full);
    return entry.name.endsWith(".json") ? [full] : [];
  });
}

/** Every `uses` list in a bank file, with the key of the piece it sits in. */
function useLists(
  node: unknown,
  key: string,
  out: { key: string; uses: unknown[] }[],
): void {
  if (Array.isArray(node)) {
    for (const item of node) useLists(item, key, out);
    return;
  }
  if (node === null || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  const here = typeof record.key === "string" ? record.key : key;
  if (Array.isArray(record.uses)) out.push({ key: here, uses: record.uses });
  for (const value of Object.values(record)) useLists(value, here, out);
}

describe("a scene-talk piece's after is one move", () => {
  it("never writes a list or anything but one string", () => {
    const bad: string[] = [];
    let seen = 0;
    for (const file of jsonFiles(BANKS)) {
      const lists: { key: string; uses: unknown[] }[] = [];
      useLists(JSON.parse(readFileSync(file, "utf8")), "", lists);
      for (const { key, uses } of lists) {
        for (const use of uses) {
          if (use === null || typeof use !== "object") continue;
          const u = use as Record<string, unknown>;
          if (u.subject !== "scene") continue;
          seen += 1;
          if (!("after" in u)) continue;
          if (typeof u.after === "string") continue;
          bad.push(
            `${path.relative(BANKS, file)}: ${key} after ${JSON.stringify(u.after)}`,
          );
        }
      }
    }
    // The guard reads something: scene uses exist, so a loader that finds
    // none is a broken guard, not a clean bank.
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
});
