/**
 * Reads the stored pages again after the reader learns something, from the
 * words they already hold, and stops if any word would change.
 *
 *   npx tsx scripts/pages/reread.ts [codes]
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { WrittenPage } from "../../src/director/pages/page-format";
import { pageLines, readPage } from "./read-page";

const DIR = path.join(import.meta.dirname, "../../data/english/pages");
const NOT_PAGES = new Set(["facts.json", "refused.json"]);
const only = new Set(process.argv.slice(2));
for (const name of readdirSync(DIR).sort()) {
  if (NOT_PAGES.has(name) || (only.size && !only.has(name.slice(0, -5))))
    continue;
  const file = path.join(DIR, name);
  const had = JSON.parse(readFileSync(file, "utf8")) as WrittenPage;
  const lines = pageLines(had).map((line) => line ?? "");
  const now = readPage(had.code, lines, had.left, had.text);
  const moved = now.prints.flatMap((print, index) =>
    print === had.prints[index] ? [] : [index + 1],
  );
  if (moved.length)
    throw new Error(`${had.code} would change at ${moved.join(", ")}.`);
  if (JSON.stringify(now) === JSON.stringify(had)) continue;
  const lists = now.parts.flatMap((part) => part.lists ?? []).length;
  writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
  console.log(`${had.code}: ${lists} lists.`);
}
