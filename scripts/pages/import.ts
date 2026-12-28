/**
 * Puts a writer's page in the game's form.
 *
 *   npx tsx scripts/pages/import.ts <page.docx> <code> <private words> [paragraphs to leave out]
 *
 * The code is the page's code on the team's list. The private words are a file
 * kept off this repository, a row for each: what the page says, a tab, and
 * what goes here in its place. A page's own notes can name people. It stops if
 * any other word doesn't come back as it was written.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { docxLines } from "./docx-lines";
import { differences, readPage } from "./read-page";

const [file, code, privateWords, leave = ""] = process.argv.slice(2);
if (!file || !code || !privateWords || !/^[A-Z]+\d+[a-z]?$/.test(code))
  throw new Error("Give the Word file, the page's code and the private words.");
const swaps = readFileSync(privateWords, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((row) => row.split("\t") as [string, string]);
const written = docxLines(readFileSync(file));
const lines = written.map((line) =>
  swaps.reduce((text, [from, to]) => text.replaceAll(from, to), line),
);
const page = readPage(
  code,
  lines,
  leave.split(",").filter(Boolean).map(Number),
  createHash("sha256").update(written.join("\n")).digest("hex").slice(0, 16),
);
const wrong = differences(page, lines);
if (wrong.length)
  throw new Error(
    `These paragraphs don't come back as written: ${wrong.map((row) => row.at).join(", ")}`,
  );
const out = path.join(
  import.meta.dirname,
  "../../data/english/pages",
  `${code}.json`,
);
writeFileSync(out, `${JSON.stringify(page, null, 1)}\n`);
console.log(
  `${code}: ${lines.length} paragraphs, ${page.left.length} left out, all the rest word for word.`,
);
