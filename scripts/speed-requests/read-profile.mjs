/* global process, console */
/**
 * Reads a V8 .cpuprofile (node --cpu-prof): the heaviest functions by self time
 * and by inclusive time, with file and line, and optionally only the time under
 * calls to one named function, or only the samples between two moments of the
 * profile (`--from` and `--to`, seconds from its start: one year of a long run).
 *
 *   node scripts/speed-requests/read-profile.mjs <file.cpuprofile> [--under <functionName>] [--from <s> --to <s>] [--top 40]
 *
 * Times are seconds of the profile; a profiled run is about 1.35 times slower
 * than an unprofiled one (speed-work skill), so convert before quoting.
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const file = args[0];
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? fallback : args[at + 1];
};
const under = flag("under");
const top = Number(flag("top", 40));
const from = Number(flag("from", 0)) * 1e6;
const to = Number(flag("to", Infinity)) * 1e6;
const profile = JSON.parse(readFileSync(file, "utf8"));
const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
const parent = new Map();
for (const node of profile.nodes)
  for (const child of node.children ?? []) parent.set(child, node.id);
const self = new Map();
let clock = 0;
profile.samples.forEach((id, i) => {
  clock += profile.timeDeltas[i] ?? 0;
  if (clock < from || clock > to) return;
  self.set(id, (self.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
});
const label = (node) => {
  const f = node.callFrame;
  const where = f.url.replace(/^file:\/\/.*\/Political-Game-Git\//, "");
  // tsx hands V8 one long line per file, so a line number would only say 1: find the line by the function name.
  return `${f.functionName || "(anonymous)"}  ${where}`;
};
const selfBy = new Map();
const inclusiveBy = new Map();
let total = 0;
for (const [id, micros] of self) {
  // The chain of ancestors; a function counts once per sample however often it recurs.
  const chain = [];
  for (let at = id; at !== undefined; at = parent.get(at)) chain.push(at);
  if (
    under &&
    !chain.some((at) => nodes.get(at).callFrame.functionName === under)
  )
    continue;
  total += micros;
  const seen = new Set();
  chain.forEach((at, depth) => {
    const key = label(nodes.get(at));
    if (depth === 0) selfBy.set(key, (selfBy.get(key) ?? 0) + micros);
    if (!seen.has(key)) {
      seen.add(key);
      inclusiveBy.set(key, (inclusiveBy.get(key) ?? 0) + micros);
    }
  });
}
const seconds = (micros) => (micros / 1e6).toFixed(2).padStart(8);
console.log(`${file}${under ? ` under ${under}` : ""}: ${seconds(total)} s`);
for (const [title, map] of [
  ["self", selfBy],
  ["inclusive", inclusiveBy],
]) {
  console.log(`\nBy ${title} time`);
  for (const [key, micros] of [...map]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top))
    console.log(`${seconds(micros)} s  ${key}`);
}
