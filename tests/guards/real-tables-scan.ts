import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/**
 * The scanner behind tests/guards/real-tables-in-play.test.ts and
 * tests/src/core2/published-figures-move-nothing.test.ts: which real-source
 * tables the game's own code reads, and the list that says why each may.
 */

export const ROOT = path.resolve(import.meta.dirname, "../..");

/**
 * A real-source table: a published or researched table kept in the
 * repository (data/research, data/source, data/tables) or a generated copy of
 * one in the game's reference folder.
 */
export function isRealTable(repoPath: string): boolean {
  return (
    /^data\/(research|source|tables)(\/|$)/.test(repoPath) ||
    /^src\/core2\/reference\/[^/]+\.generated\.ts$/.test(repoPath)
  );
}

/** Every code file the game runs: src/, without tests. */
function gameFiles(dir = path.join(ROOT, "src"), out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) gameFiles(full, out);
    else if (
      /\.(ts|tsx|mts|mjs|js|cjs)$/.test(name) &&
      !/\.(test|spec)\./.test(name)
    )
      out.push(full);
  }
  return out;
}

/** Comments out, so a path named in a comment is not a read. */
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/**
 * The repository path a quoted string names when it points at a real table:
 * a relative import or URL from the file, or a path from the repository root.
 * A template's fixed part counts, so a folder read by a computed name is read.
 */
function namedTable(file: string, quoted: string): string | null {
  let text = quoted.replace(/[#:].*$/, "");
  const cut = text.indexOf("${");
  if (cut >= 0) text = text.slice(0, cut);
  const repoPath = (
    text.startsWith(".")
      ? path.relative(ROOT, path.resolve(path.dirname(file), text))
      : text
  )
    .split(path.sep)
    .join("/")
    .replace(/\/$/, "");
  const withExtension =
    !existsSync(path.join(ROOT, repoPath)) &&
    existsSync(path.join(ROOT, `${repoPath}.ts`))
      ? `${repoPath}.ts`
      : repoPath;
  return isRealTable(withExtension) &&
    existsSync(path.join(ROOT, withExtension))
    ? withExtension
    : null;
}

/** For every real table the game's code names, the game files that name it. */
export function realTableReads(): Map<string, Set<string>> {
  const reads = new Map<string, Set<string>>();
  for (const file of gameFiles()) {
    const self = path.relative(ROOT, file).split(path.sep).join("/");
    if (isRealTable(self)) continue;
    const text = withoutComments(readFileSync(file, "utf8"));
    for (const match of text.matchAll(
      /(["'`])((?:\.\.?\/|data\/|src\/)[^"'`\n]*?)\1/g,
    )) {
      const table = namedTable(file, match[2]!);
      if (!table) continue;
      if (!reads.has(table)) reads.set(table, new Set());
      reads.get(table)!.add(self);
    }
  }
  return reads;
}

export type KeptKind = "law" | "map" | "strength" | "words";

export interface RealTablesList {
  readonly rulings: Readonly<Record<KeptKind, string>>;
  readonly kept: readonly {
    readonly table: string;
    readonly kind: KeptKind;
    readonly why: string;
  }[];
  readonly stillRead: readonly {
    readonly table: string;
    readonly kind: "figure" | "mixed";
    readonly deletedBy: string | null;
    readonly why: string;
  }[];
}

export const LIST_FILE = path.join(
  ROOT,
  "tests/guards/real-tables-in-play.json",
);

export function realTablesList(): RealTablesList {
  return JSON.parse(readFileSync(LIST_FILE, "utf8")) as RealTablesList;
}

/** Whether a table falls under a listed entry (a folder entry covers its files). */
export function listed(
  table: string,
  entries: readonly { readonly table: string }[],
): boolean {
  return entries.some(
    (entry) => entry.table === table || table.startsWith(`${entry.table}/`),
  );
}
