import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import RULE from "./place-and-presence.json" with { type: "json" };

/**
 * The English ban on lines that restate the place or who is there, with the
 * owner's words and the lines it must and must not flag
 * (`place-and-presence.json`), run over everything a player can read: every
 * English data file and every string in the director, the English engine and
 * the bench.
 */

const ROOT = path.resolve(__dirname, "../../..");

const PATTERNS = RULE.patterns.map((source) => new RegExp(source, "i"));

const banned = (text: string) =>
  text
    .split(/(?<=[.!?])\s+/)
    .some((sentence) => PATTERNS.some((pattern) => pattern.test(sentence)));

/** Every string value in a JSON document. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) strings(item, out);
  else if (value && typeof value === "object")
    for (const item of Object.values(value)) strings(item, out);
  return out;
}

function files(dir: string, keep: (file: string) => boolean): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return files(full, keep);
    return keep(full) ? [full] : [];
  });
}

/** The string literals in a source file: quoted, single-quoted and template text. */
function literals(source: string): string[] {
  return [...source.matchAll(/"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map(
    (match) => match[1] ?? match[2] ?? "",
  );
}

describe("the English ban: no line restates the place or who is there", () => {
  it("catches the lines it must and spares the ones it must not", () => {
    expect(RULE.catches.filter((line) => !banned(line))).toEqual([]);
    expect(RULE.spares.filter(banned)).toEqual([]);
  });

  it("no English data file holds a banned sentence", () => {
    const sources = [
      ...files(path.join(ROOT, "data/english"), (file) =>
        file.endsWith(".json"),
      ),
    ];
    const found = sources.flatMap((file) =>
      strings(JSON.parse(readFileSync(file, "utf8")))
        .filter(banned)
        .map((text) => `${path.relative(ROOT, file)}: ${text}`),
    );
    expect(found).toEqual([]);
  });

  it("no string in the director, the English engine or the bench says one", () => {
    const sources = ["src/director", "src/english", "src/bench"].flatMap(
      (dir) =>
        files(
          path.join(ROOT, dir),
          (file) =>
            /\.(ts|mjs|js|json)$/.test(file) &&
            !/\.test\.|\.browser\./.test(file),
        ),
    );
    const found = sources.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      const values = file.endsWith(".json")
        ? strings(JSON.parse(text))
        : literals(text);
      return values
        .filter(banned)
        .map((value) => `${path.relative(ROOT, file)}: ${value}`);
    });
    expect(found).toEqual([]);
  });
});
