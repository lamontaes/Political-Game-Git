/* global console, process */
/**
 * Holds docs/coordination/CURRENT-RULINGS.md to the rulings log: every quote
 * in it must stand word for word on one line of OWNER-DECISIONS.md. Line
 * numbers move whenever the CTO adds a ruling at the top of the log, so a
 * moved number is not an error; `--write` puts the numbers right.
 *
 *   node scripts/skill-ops/ruling-lines.mjs [--write]
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const LOG = "docs/coordination/OWNER-DECISIONS.md";
export const RULINGS = "docs/coordination/CURRENT-RULINGS.md";

/** "quote" (Dec 7, line 19) and, in the Open part, Dec 7 (line 19): "quote". */
const CITED =
  /"(?<a>[^"]+)" \([^()]*, line (?<an>\d+)\)|\(line (?<bn>\d+)\): "(?<b>[^"]+)"/g;

/** The log's lines that hold a quote, as line numbers. */
const linesWith = (log, quote) =>
  log.flatMap((line, at) => (line.includes(quote) ? [at + 1] : []));

/**
 * Every cited quote, the line the page gives and the line it is on now (null
 * when the log does not hold it).
 */
export function readRulings(page, logText) {
  const log = logText.split("\n");
  const cited = [...page.matchAll(CITED)].map((match) => {
    const { a, an, b, bn } = match.groups;
    const quote = a ?? b;
    return { quote, line: Number(an ?? bn), found: linesWith(log, quote) };
  });
  // How far the log has moved, read from the quotes it holds only once.
  const moves = cited
    .filter((row) => row.found.length === 1)
    .map((row) => row.found[0] - row.line)
    .sort((x, y) => x - y);
  const moved = moves[Math.floor(moves.length / 2)] ?? 0;
  return cited.map(({ quote, line, found }) => ({
    quote,
    line,
    now: found.length
      ? found.reduce((best, at) =>
          Math.abs(at - line - moved) < Math.abs(best - line - moved)
            ? at
            : best,
        )
      : null,
  }));
}

/** The page with each cited line number put right. */
export function withLines(page, logText) {
  const rows = readRulings(page, logText);
  let at = 0;
  return page.replace(CITED, (text) => {
    const { line, now } = rows[at++];
    return now === null ? text : text.replace(`line ${line})`, `line ${now})`);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = readFileSync(path.join(ROOT, RULINGS), "utf8");
  const log = readFileSync(path.join(ROOT, LOG), "utf8");
  const rows = readRulings(page, log);
  const missing = rows.filter((row) => row.now === null);
  const moved = rows.filter((row) => row.now !== null && row.now !== row.line);
  for (const row of missing) console.error(`Not in the log: "${row.quote}"`);
  if (process.argv.includes("--write"))
    writeFileSync(path.join(ROOT, RULINGS), withLines(page, log));
  console.log(
    `${rows.length} quotes, ${missing.length} not in the log, ${moved.length} line numbers ${process.argv.includes("--write") ? "put right" : "moved"}.`,
  );
  if (missing.length) process.exitCode = 1;
}
