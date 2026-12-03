/**
 * Times every request of a saved life on the server side (Speed, Dec 1).
 *
 * Runs a save's recorded commands one at a time through `benchRequest`, the
 * one door the bench listener and the desktop app both use, as the app does:
 * `developer: false`, the same V8 young generation, a save written after each
 * request that moves the date. Prints one row per request: wall time, the date
 * before and after, days moved, milliseconds per day, reply size and whether a
 * time request moved no days (the server half of "I had to press it again").
 *
 *   node --max-semi-space-size=128 --import tsx scripts/speed-requests/time-replay.ts \
 *     --save <path to a save .json> --out <result .json> [--developer] [--extra <weeks>]
 *
 * Measurement only: it adds no route, reads nothing a player cannot read and
 * writes saves to a scratch folder (OCD_SAVE_DIR).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : (args[at + 1] ?? "");
};
const savePath = flag("save");
const outPath = flag("out");
if (!savePath || !outPath)
  throw new Error("Usage: --save <save.json> --out <result.json>");
const developer = args.includes("--developer");
// --extra N: press Week N more times after the save's own requests (what a player does next).
const extra = Number(flag("extra") ?? 0);
process.env.OCD_SAVE_DIR ??= join(tmpdir(), `speed-requests-${process.pid}`);
process.env.OCD_STORAGE_OVERRIDE ??= "cloud session, owner approved Oct 14";
mkdirSync(process.env.OCD_SAVE_DIR, { recursive: true });

const { benchRequest, emptyBench, benchWorld, saveLifeNow } =
  await import("../../src/bench/handler");
const { parseSave } = await import("../../src/core2/saves");
const { recordProof } = await import("../../src/bench/dev-proof");

const save = parseSave(readFileSync(savePath, "utf8"));
emptyBench();

const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
const rows: Record<string, unknown>[] = [];
const refused: { index: number; reason: string }[] = [];
const started = performance.now();
let index = 0;
const commands = [
  ...save.commands.map((command) => command.payload),
  ...Array.from({ length: extra }, () => ({
    method: "POST",
    url: "/api/advance?mode=week",
  })),
];
for (const payload of commands) {
  const { method, url } = payload as { method: string; url: string };
  const target = new URL(url, "http://bench");
  const before = benchWorld().core?.date ?? null;
  const t0 = performance.now();
  let status = 0;
  let bytes = 0;
  let error: string | undefined;
  try {
    const reply = await benchRequest(method, target, { developer });
    status = reply.status;
    bytes =
      typeof reply.body === "string"
        ? Buffer.byteLength(reply.body)
        : reply.body.byteLength;
    if (status >= 400) {
      error = typeof reply.body === "string" ? reply.body.slice(0, 160) : "";
      refused.push({ index, reason: `${status} ${error}` });
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
    refused.push({ index, reason: error });
  }
  const wall = performance.now() - t0;
  const after = benchWorld().core?.date ?? before;
  const days =
    before && after && before !== after
      ? dayNumber(after) - dayNumber(before)
      : 0;
  // The save the request wrote is inside `wall`; time one more write alone.
  const s0 = performance.now();
  saveLifeNow();
  const saveMs = performance.now() - s0;
  rows.push({
    index,
    path: target.pathname,
    query: target.search.length > 90 ? "" : target.search,
    wallMs: Math.round(wall),
    saveMs: Math.round(saveMs),
    before,
    after,
    days,
    msPerDay: days > 0 ? Math.round(wall / days) : null,
    status,
    bytes,
    error,
  });
  index += 1;
}
const core = benchWorld().core;
const proof = core ? recordProof(core) : undefined;
const result = {
  save: savePath,
  developer,
  semiSpace: process.execArgv.filter((a) => a.includes("semi")).join(" "),
  node: process.version,
  totalMs: Math.round(performance.now() - started),
  endDate: core?.date,
  proofDigest: proof?.digest,
  proofTables: proof ? Object.keys(proof.tables).length : 0,
  refused,
  rows,
};
writeFileSync(outPath, JSON.stringify(result, null, 1));
const slow = [...rows].sort((a, b) => Number(b.wallMs) - Number(a.wallMs));
console.log(
  `${savePath}: ${rows.length} requests, ${result.totalMs} ms, end ${result.endDate}, refused ${refused.length}, digest ${result.proofDigest}`,
);
for (const row of slow.slice(0, 25))
  console.log(
    `${String(row.wallMs).padStart(7)} ms  save ${String(row.saveMs).padStart(5)}  ${String(row.days).padStart(3)} d  ${row.path}${row.query}  ${row.before}->${row.after}${row.error ? "  ERR " + row.error : ""}`,
  );
process.exit(0);
