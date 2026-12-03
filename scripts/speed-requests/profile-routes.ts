/**
 * CPU-profiles chosen read routes of a saved life (Speed, Dec 1).
 *
 * Replays the save's commands through `benchRequest` (as time-replay.ts does),
 * then times each given GET route a few times and writes one V8 CPU profile
 * covering only those reads. `{id}` in a route is the played person's id.
 *
 *   node --max-semi-space-size=128 --import tsx scripts/speed-requests/profile-routes.ts \
 *     --save <save.json> --routes "/api/scene?id={id},/api/bills/following" \
 *     --repeat 2 --out <profile.cpuprofile>
 *
 * Read the profile with read-profile.mjs. Measurement only.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : (args[at + 1] ?? "");
};
const savePath = flag("save");
const out = flag("out");
const routes = (flag("routes") ?? "").split(",").filter(Boolean);
const repeat = Number(flag("repeat") ?? 2);
if (!savePath || !out || !routes.length)
  throw new Error("Usage: --save <save.json> --routes <a,b> --out <file>");
process.env.OCD_SAVE_DIR ??= join(tmpdir(), `speed-routes-${process.pid}`);
process.env.OCD_STORAGE_OVERRIDE ??= "cloud session, owner approved Oct 14";
mkdirSync(process.env.OCD_SAVE_DIR, { recursive: true });

const { benchRequest, emptyBench, benchWorld } =
  await import("../../src/bench/handler");
const { parseSave } = await import("../../src/core2/saves");
const save = parseSave(readFileSync(savePath, "utf8"));
emptyBench();
for (const command of save.commands) {
  const { method, url } = command.payload as { method: string; url: string };
  try {
    await benchRequest(method, new URL(url, "http://bench"), {
      developer: false,
    });
  } catch {
    // A refused command is skipped, as replaySave does.
  }
}
const id = benchWorld().player?.personId ?? "";
console.log(`replayed to ${benchWorld().core?.date}, person ${id}`);

const session = new Session();
session.connect();
await session.post("Profiler.enable");
await session.post("Profiler.setSamplingInterval", { interval: 1000 });
await session.post("Profiler.start");
for (const route of routes)
  for (let n = 0; n < repeat; n += 1) {
    // "POST:/api/advance?mode=day" runs a POST (once, whatever the repeat) so a read can follow it.
    const method = route.startsWith("POST:") ? "POST" : "GET";
    if (method === "POST" && n > 0) continue;
    const url = new URL(
      route.replace(/^POST:/, "").replace("{id}", encodeURIComponent(id)),
      "http://bench",
    );
    const t0 = performance.now();
    const reply = await benchRequest(method, url, { developer: false });
    console.log(
      `${Math.round(performance.now() - t0)} ms  ${route}  status ${reply.status}  body ${createHash("sha256").update(reply.body).digest("hex").slice(0, 12)}`,
    );
  }
const { profile } = await session.post("Profiler.stop");
writeFileSync(out, JSON.stringify(profile));
process.exit(0);
