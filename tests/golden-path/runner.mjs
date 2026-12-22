/* global process, console */
import {
  readFileSync,
  writeFileSync,
  appendFileSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { runCommand } from "../../scripts/core2-guard/process.mjs";
import policies from "../../scripts/core2-guard/policies.json" with { type: "json" };
export function validateFeatures(document) {
  if (!Array.isArray(document.features))
    throw new Error("Missing feature list");
  const ids = new Set();
  for (const row of document.features) {
    if (
      typeof row.id !== "string" ||
      ids.has(row.id) ||
      typeof row.passes !== "boolean"
    )
      throw new Error("Invalid or duplicate feature spec");
    ids.add(row.id);
    if (
      row.command !== null &&
      !(typeof row.command === "string" && row.command.trim()) &&
      !(
        Array.isArray(row.command) &&
        row.command.length &&
        row.command.every((x) => typeof x === "string" && x.length)
      )
    )
      throw new Error(`Invalid command: ${row.id}`);
    // An accepted spec runs on its own clock, set from its own measured
    // time, so it must say what that time is.
    if (
      row.passes &&
      row.command !== null &&
      !(
        Number.isFinite(row.measuredMilliseconds) &&
        row.measuredMilliseconds > 0
      )
    )
      throw new Error(`Accepted spec without a measured time: ${row.id}`);
  }
  return document.features;
}
/**
 * A registered command is batchable when it is plain `vitest run <files>`
 * (optionally through `npx`), with no flags: those run together in one vitest
 * process, so startup and module loading are paid once. Anything else runs
 * alone, as before.
 */
export function vitestBatch(command) {
  if (command === null || command === undefined) return null;
  const tokens =
    typeof command === "string"
      ? /^[\w./@:=-]+(\s+[\w./@:=-]+)*$/.test(command.trim())
        ? command.trim().split(/\s+/)
        : null
      : command;
  if (!tokens) return null;
  const at = tokens.findIndex((t) => t === "vitest" || t.endsWith("/vitest"));
  if (at < 0 || at > 1 || (at === 1 && tokens[0] !== "npx")) return null;
  if (tokens[at + 1] !== "run") return null;
  const files = tokens.slice(at + 2);
  if (!files.length || files.some((f) => f.startsWith("-"))) return null;
  return { prefix: tokens.slice(0, at + 2), files };
}
/**
 * An accepted spec's own budget: the longest time measured for it times the
 * ratio in the policies file (its job's own ratio where the job has one), never
 * under the floor. It does not depend on what any other spec used, so the last
 * spec cannot be starved.
 */
export function specBudget(row, policy = policies) {
  return Math.max(
    policy.specBudgetFloorMilliseconds,
    Math.ceil(
      row.measuredMilliseconds *
        (policy.jobSpecBudgetRatio?.[row.job] ?? policy.specBudgetRatio),
    ),
  );
}
/**
 * The job a spec runs in: one named by its row (`job`, a spec that is a whole
 * job by itself, as the played path is), else the long job for a played year,
 * else the quick one.
 */
export function jobOf(row) {
  return row.job ?? (row.longRunning === true ? "long" : "quick");
}
/**
 * The place a spec was playing when it ended: one that passes over places says
 * each as it starts it (`golden-path place: <key> <name>`), so its last such
 * line is the place, and the draw's own place is where it began.
 */
export function placePlayed(place, output) {
  const last = [...output.matchAll(/^golden-path place: (\S+) (.+)$/gm)].at(-1);
  return last ? { ...place, key: last[1], name: last[2] } : place;
}
async function runBatch(rows, { cwd, milliseconds, env, execute }) {
  const directory = mkdtempSync(join(tmpdir(), "golden-vitest-")),
    outputFile = join(directory, "report.json");
  try {
    const first = vitestBatch(rows[0].command),
      files = [...new Set(rows.flatMap((r) => vitestBatch(r.command).files))];
    const receipt = await execute(
      [
        ...first.prefix,
        ...files,
        "--reporter=json",
        `--outputFile=${outputFile}`,
      ],
      { cwd, milliseconds, env },
    );
    let report = null;
    try {
      report = JSON.parse(readFileSync(outputFile, "utf8"));
    } catch {
      /* a crash or timeout leaves no report */
    }
    const byFile = new Map(
      (report?.testResults ?? []).map((r) => [resolve(cwd, r.name), r]),
    );
    return new Map(
      rows.map((row) => {
        const own = vitestBatch(row.command).files.map((f) =>
          byFile.get(resolve(cwd, f)),
        );
        const passed =
          receipt.code === 0 || own.every((r) => r?.status === "passed");
        return [
          row.id,
          {
            ...receipt,
            code: passed ? 0 : (receipt.code ?? 1),
            timedOut: !passed && receipt.timedOut,
          },
        ];
      }),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
export async function runSuite({
  document,
  commit,
  cwd,
  budget,
  drawPlace,
  mode = "pr",
  only = "all",
  execute = runCommand,
  policy = policies,
}) {
  // "quick" leaves out the long-running specs (a played year), which run as
  // their own job with their own budget ("long"), and a spec with a job of its
  // own runs only under that job's name; "all" runs every one.
  const features = validateFeatures(document).filter(
      (r) => only === "all" || jobOf(r) === only,
    ),
    started = performance.now(),
    results = [],
    batchRows = features.filter((r) => r.command && vitestBatch(r.command));
  // A job that plays nothing would pass: a misspelled name is an error.
  if (only !== "all" && !features.length)
    throw new Error(`No spec runs in the ${only} job.`);
  let batch = null;
  // Accepted specs first, each on its own clock; then the goals, which share
  // what is left of the job's clock. Within each group the long ones (a
  // played year) last.
  for (const row of [...features].sort(
    (a, b) =>
      Number(b.passes) - Number(a.passes) ||
      Number(a.longRunning === true) - Number(b.longRunning === true),
  )) {
    const batched = batchRows.length > 1 && batchRows.includes(row),
      place = drawPlace(commit, batched ? "vitest-batch" : row.id);
    let receipt = { code: null, timedOut: false, milliseconds: 0, output: "" },
      status = "missing-command";
    if (row.command) {
      // An accepted spec has its own clock; a batch has the sum of its
      // accepted rows' clocks. A goal runs in what is left of the job's one.
      const left = budget - (performance.now() - started),
        own = (batched ? batchRows : [row])
          .filter((r) => r.passes)
          .reduce((sum, r) => sum + specBudget(r, policy), 0),
        remaining = own > 0 ? own : left;
      status = "not-reached";
      if (remaining > 0) {
        const env = {
          GOLDEN_PATH_SEED: place.seed,
          GOLDEN_PATH_PLACE_KEY: place.key,
          GOLDEN_PATH_SPEC_ID: batched
            ? batchRows.map((r) => r.id).join(",")
            : row.id,
          GOLDEN_PATH_COMMIT: commit,
          GOLDEN_PATH_MODE: mode,
        };
        if (batched) {
          batch ??= await runBatch(batchRows, {
            cwd,
            milliseconds: remaining,
            env,
            execute,
          });
          receipt = batch.get(row.id);
        } else
          receipt = await execute(row.command, {
            cwd,
            milliseconds: remaining,
            env,
          });
        status = receipt.timedOut
          ? "timeout"
          : receipt.code === 0
            ? "passed"
            : "failed";
      }
    }
    results.push({
      id: row.id,
      accepted: row.passes,
      command: row.command,
      place: placePlayed(place, receipt.output ?? ""),
      status,
      ...(row.passes && row.command
        ? { budgetMilliseconds: specBudget(row, policy) }
        : {}),
      ...receipt,
      // A spec with a job of its own is read for how far it got and how long
      // each part took, passed or not.
      output: status === "passed" && !row.job ? "" : receipt.output,
    });
  }
  return {
    schema: "golden-path-v1",
    commit,
    budgetMilliseconds: budget,
    elapsedMilliseconds: performance.now() - started,
    configuredCommands: results.filter((r) => r.command).length,
    regression: results.some((r) => r.accepted && r.status !== "passed"),
    results,
  };
}
/**
 * What a spec stopped by its clock says, so nobody reads it as a broken game:
 * how long it had, where it was playing and the last line it printed. It is
 * still red. Null for a spec that ended by itself.
 */
export function ranOutOfTime(row) {
  if (row.status !== "timeout") return null;
  const seconds = (milliseconds) => Math.round(milliseconds / 1000),
    limit = row.budgetMilliseconds ?? row.milliseconds,
    // The place is said on its own, so its marker line is not the progress.
    last = (row.output ?? "")
      .split("\n")
      .filter((line) => line.trim() && !line.startsWith("golden-path place:"))
      .at(-1)
      ?.trim();
  return (
    `${row.id} RAN OUT OF TIME. It was stopped after ${seconds(row.milliseconds)} s; it is given ${seconds(limit)} s. ` +
    `The clock stopped it, not a check that failed. ` +
    `Place: ${row.place.name} (${row.place.key}), seed ${row.place.seed}. ` +
    (last ? `How far it got: ${last}` : "It had printed nothing yet.")
  );
}
export function summary(receipt) {
  const red = receipt.results.filter(
      (r) => r.accepted && r.status !== "passed",
    ),
    stopped = receipt.results.map(ranOutOfTime).filter(Boolean),
    verdict = !receipt.regression
      ? "no accepted regression"
      : red.every((r) => r.status === "timeout")
        ? "RED, RAN OUT OF TIME"
        : "REGRESSION";
  return (
    `## Golden path: ${verdict}\n\n${receipt.configuredCommands} registered commands. Unaccepted results are goals, not acceptance.\n\n| Spec | Acceptance | Result | Place / seed | ms |\n|---|---|---|---|---|\n` +
    receipt.results
      .map(
        (r) =>
          `| ${r.id} | ${r.accepted ? "accepted" : "goal"} | ${r.status === "timeout" ? "ran out of time" : r.status} | ${r.place.name.replaceAll("|", "\\|")} / ${r.place.seed} | ${Math.round(r.milliseconds)} |`,
      )
      .join("\n") +
    "\n" +
    stopped.map((line) => `\n${line}\n`).join("")
  );
}
export async function main() {
  const args = process.argv.slice(2),
    mode = args.includes("--nightly") ? "nightly" : "pr",
    value = (flag) => args[args.indexOf(flag) + 1],
    only = args.includes("--job")
      ? value("--job")
      : args.includes("--only-long")
        ? "long"
        : args.includes("--skip-long")
          ? "quick"
          : "all";
  const cwd = process.cwd(),
    commit = args.includes("--commit")
      ? value("--commit")
      : execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const document = JSON.parse(
    readFileSync(
      args.includes("--features")
        ? value("--features")
        : "docs/roadmap/features.json",
      "utf8",
    ),
  );
  const { drawPlace } = await import("./place.ts");
  const receipt = await runSuite({
    document,
    cwd,
    commit,
    drawPlace,
    mode,
    only,
    budget:
      only === "long"
        ? policies.longRunningMilliseconds
        : policies[`${mode}Milliseconds`],
  });
  receipt.sourceRevision = execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  const text = summary(receipt);
  for (const row of receipt.results)
    if (row.output) process.stdout.write(`--- ${row.id} ---\n${row.output}\n`);
  process.stdout.write(text);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  if (args.includes("--output"))
    writeFileSync(value("--output"), JSON.stringify(receipt, null, 2) + "\n");
  process.exitCode = receipt.regression ? 1 : 0;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
