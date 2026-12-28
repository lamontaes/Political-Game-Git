/* global clearTimeout, console, process, setTimeout */
/**
 * `npm run gate`: the one command a builder runs before pushing. It judges the
 * commit you are on, in your own session, by the files it changes against main:
 * formatting, lint, the release note, types, the guards and the changed tests.
 * A change to the game also opens a new life in a town drawn at random.
 *
 * The GATE line at the end is the answer: GATE YES or GATE NO, the full commit, what ran,
 * how many passed and how long it took. A step that could not run makes the
 * answer no, and the line names it. Exit 0 is yes, 1 is a failed step, 3 is a
 * step that did not run.
 *
 *   npm run gate
 *   npm run gate -- --replay <number>   the new life in the same town again
 *
 * Each step's whole output is kept under test-results/gate/<commit>/.
 */
import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism, freemem } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const GIB = 1024 ** 3;
/** A step still running after this has hung, so it did not run. */
const STEP_MINUTES = 45;

/** Test files Vitest does not run (vite.config.ts); the same list validate.yml leaves out. */
const NOT_VITEST =
  /^(tests\/e2e|tests\/caller-proofs|desktop|art\/authoring)\//;
const TEST_FILE = /(\.(test|spec)\.[cm]?[jt]sx?|[.-]node-test\.[cm]?[jt]s)$/;
/** A test file says which runner it is for by what it imports, not by its name. */
export const isNodeTest = (source) =>
  /^import\b[^;]*?\bfrom\s+["']node:test["']/m.test(source);
const BROWSER_FILE = /\.browser\.mjs$/;
/** What a change can touch without touching what a player runs. Everything else is the game. */
const NOT_THE_GAME =
  /^(docs|tests|scripts|tooling|\.[^/]+)\/|(^|\/)[^/]+\.md$|^\.[^/]+$|^eslint\.config\.js$/;

/**
 * A step's `gib` is the most memory its processes held at once, measured on a
 * four-core cloud session (changed tests: two workers, a played world each).
 * Steps share the machine by it, because a kill for memory is no result.
 */
/** @typedef {{ status: string, path: string }} Change */
/** @typedef {{ id: string, name: string, command?: string[], env?: Record<string,string>, gib?: number, cores?: number, files?: string[], report?: string, problem?: string }} Step */

/** `git diff --name-status -z` as rows. A rename is a deletion and an addition. */
export function readChanges(text) {
  const parts = text.split("\0").filter(Boolean);
  const changes = [];
  for (let at = 0; at < parts.length; at += 2)
    changes.push({ status: parts[at], path: parts[at + 1] });
  return changes;
}

/**
 * The steps this change needs, in the order they start.
 * @param {readonly Change[]} changes
 * @param {{ base: string, main: string, head: string, out: string, replay: string, read: (file: string) => string }} at
 * @returns {Step[]}
 */
export function planSteps(changes, at) {
  const kept = changes.filter((c) => c.status !== "D").map((c) => c.path);
  const code = kept.filter((file) => /\.(ts|tsx|js|mjs|cjs)$/.test(file));
  const testFiles = kept.filter(
    (file) => TEST_FILE.test(file) && !NOT_VITEST.test(file),
  );
  const nodeTests = testFiles.filter((file) => isNodeTest(at.read(file)));
  const tests = testFiles.filter((file) => !nodeTests.includes(file));
  const screens = kept.filter((file) => BROWSER_FILE.test(file));
  /** @type {Step[]} */
  const steps = [];
  // The longest step starts first, so the others finish beside it.
  steps.push({
    id: "guards",
    name: "guards",
    command: ["npm", "run", "-s", "guards"],
    env: {
      CHANGED_FILES: kept
        .filter((file) => file.startsWith("docs/pool/items/"))
        .join("\n"),
    },
    gib: 8.5,
    cores: 2,
  });
  // An empty list would send Prettier, ESLint and Vitest over the whole repository.
  if (kept.length)
    steps.push({
      id: "formatting",
      name: "formatting",
      command: ["npx", "prettier", "--check", "--ignore-unknown", ...kept],
      gib: 0.5,
      cores: 1,
    });
  if (code.length)
    steps.push({
      id: "lint",
      name: "lint",
      command: ["npx", "eslint", "--no-warn-ignored", ...code],
      gib: 1,
      cores: 1,
    });
  steps.push({
    id: "release-note",
    name: "release note",
    command: ["npm", "run", "-s", "release:check", "--", "--mode", "pr"],
    env: {
      RELEASE_DECLARATION_BASE: at.main,
      RELEASE_DECLARATION_HEAD: at.head,
    },
    gib: 0.5,
    cores: 1,
  });
  steps.push({
    id: "pictures",
    name: "no proof pictures in docs",
    command: [
      "node",
      "scripts/guards/no-doc-proof-images.mjs",
      at.base,
      "HEAD",
    ],
    gib: 0.2,
    cores: 1,
  });
  if (changes.some((c) => !/^docs\/|^[^/]*\.md$/.test(c.path))) {
    steps.push({
      id: "types",
      name: "types",
      command: ["node", "--import", "tsx", "scripts/dev-lab/typecheck.ts"],
      // One home for the build info, so the next run checks only what changed.
      env: { PG_RUN_ID: "gate" },
      gib: 3.2,
      cores: 1,
    });
    steps.push({
      id: "test-imports",
      name: "tests' imports",
      command: [
        "node",
        "--import",
        "tsx",
        "scripts/dev-lab/typecheck-test-imports.ts",
      ],
      gib: 4.3,
      cores: 1,
    });
  }
  if (changes.some((c) => !NOT_THE_GAME.test(c.path)))
    steps.push({
      id: "new-life",
      name: "new life",
      command: ["npm", "run", "-s", "new-game-check", "--", at.replay],
      gib: 3.7,
      cores: 1,
    });
  if (tests.length)
    steps.push({
      id: "changed-tests",
      name: `${tests.length} changed test file(s)`,
      files: tests,
      report: join(at.out, "changed-tests.json"),
      command: [
        "npx",
        "vitest",
        "run",
        ...tests,
        "--maxWorkers=2",
        "--reporter=default",
        "--reporter=json",
        `--outputFile.json=${join(at.out, "changed-tests.json")}`,
      ],
      gib: 7,
      cores: 2,
    });
  if (nodeTests.length)
    steps.push({
      id: "changed-node-tests",
      name: `${nodeTests.length} changed Node test file(s)`,
      command: [
        "node",
        // The played-world test measures memory after a collection.
        "--expose-gc",
        "--import",
        "tsx",
        "--test",
        "--test-concurrency=1",
        ...nodeTests,
      ],
      gib: 5,
      cores: 1,
    });
  if (screens.length)
    steps.push({
      id: "changed-screen-checks",
      name: "changed screen checks",
      problem: `this command cannot run a browser check yet; run each with the bench up and say so in the pull request: ${screens.join(" ")}`,
    });
  return steps;
}

/**
 * What a finished command means. A kill, a crash with no exit code, or a test
 * file with no result is a step that did not run, never a pass.
 */
export function readResult(step, code, signal, report, hung = false) {
  if (hung)
    return {
      status: "DID NOT RUN",
      note: `still going after ${STEP_MINUTES} minutes, so it was stopped`,
    };
  if (code === null || signal || code === 137 || code === 127)
    return { status: "DID NOT RUN", note: `stopped (${signal ?? code})` };
  if (step.files) {
    if (!report)
      return { status: "DID NOT RUN", note: "Vitest left no report" };
    const seen = new Map(
      report.testResults.map((row) => [
        relative(ROOT, row.name).split("\\").join("/"),
        row,
      ]),
    );
    const missing = step.files.filter((file) => !seen.get(file));
    if (missing.length)
      return {
        status: "DID NOT RUN",
        note: `Vitest never ran ${missing.join(" ")}`,
      };
    const empty = step.files.filter(
      (file) =>
        seen.get(file).status === "passed" &&
        !seen.get(file).assertionResults.some((t) => t.status === "passed"),
    );
    if (empty.length)
      return {
        status: "DID NOT RUN",
        note: `no test in it ran: ${empty.join(" ")}`,
      };
  }
  return code === 0
    ? { status: "PASSED", note: "" }
    : { status: "FAILED", note: `exit ${code}` };
}

/** The answer. Yes only when every planned step passed. */
export function verdict(results, { head, main, behind, seconds, replay }) {
  const bad = results.filter((row) => row.status !== "PASSED");
  const passed = results.length - bad.length;
  const parts = [
    `GATE ${results.length && !bad.length ? "YES" : "NO"} ${head}`,
    `${passed} of ${results.length} steps passed`,
    results.map((row) => row.name).join(", ") || "nothing",
    `${seconds} s`,
    behind ? `${behind} commit(s) behind main ${main}` : `main ${main}`,
  ];
  if (replay) parts.push(`new life ${replay}`);
  if (bad.length)
    parts.push(bad.map((row) => `${row.name} ${row.status}`).join(", "));
  return parts.join(" | ");
}

export const exitCode = (results) =>
  !results.length || results.some((row) => row.status === "DID NOT RUN")
    ? 3
    : results.some((row) => row.status === "FAILED")
      ? 1
      : 0;

const running = new Set();
/** Stops a step and everything it started. */
function stop(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

function execute(step, out) {
  if (step.problem)
    return Promise.resolve({ status: "DID NOT RUN", note: step.problem });
  if (step.report) rmSync(step.report, { force: true });
  return new Promise((done) => {
    const child = spawn(step.command[0], step.command.slice(1), {
      cwd: ROOT,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_OPTIONS: process.env.NODE_OPTIONS ?? "--max-old-space-size=8192",
        ...step.env,
      },
    });
    running.add(child);
    let hung = false;
    const timer = setTimeout(() => {
      hung = true;
      stop(child);
    }, STEP_MINUTES * 60_000);
    let output = "";
    child.stdout.on("data", (part) => (output += part));
    child.stderr.on("data", (part) => (output += part));
    const finish = (code, signal) => {
      clearTimeout(timer);
      running.delete(child);
      const log = join(out, `${step.id}.log`);
      writeFileSync(log, output);
      const report =
        step.report && existsSync(step.report)
          ? JSON.parse(readFileSync(step.report, "utf8"))
          : null;
      done({ ...readResult(step, code, signal, report, hung), output, log });
    };
    child.on("error", (error) => {
      output += String(error);
      finish(null, "could not start");
    });
    child.on("close", finish);
  });
}

/**
 * Starts each step as soon as the machine has the cores and memory for it. The
 * memory is what is free, or the container's own limit when that is lower;
 * process.availableMemory() counts the file cache as used, so it is not read.
 */
async function runAll(steps, out, tell) {
  const waiting = [...steps];
  const results = new Map();
  let cores = availableParallelism();
  let gib = Math.min(freemem(), process.constrainedMemory() || Infinity) / GIB;
  let live = 0;
  await new Promise((done) => {
    const next = () => {
      if (!waiting.length && !live) return done(undefined);
      for (const step of [...waiting]) {
        const need = { cores: step.cores ?? 0, gib: step.gib ?? 0 };
        // Alone, a step always starts, however small the machine.
        if (live && (need.cores > cores || need.gib > gib)) continue;
        waiting.splice(waiting.indexOf(step), 1);
        cores -= need.cores;
        gib -= need.gib;
        live += 1;
        const began = performance.now();
        execute(step, out).then((result) => {
          cores += need.cores;
          gib += need.gib;
          live -= 1;
          const row = {
            name: step.name,
            ...result,
            seconds: Math.round((performance.now() - began) / 1000),
          };
          results.set(step, row);
          tell(row);
          next();
        });
      }
    };
    next();
  });
  return steps.map((step) => results.get(step));
}

const git = (...args) =>
  execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  }).trimEnd();

/** Why this commit cannot be judged, or null. */
function refusal() {
  const dirty = git("status", "--porcelain");
  if (dirty)
    return `commit your work first, because the answer names a commit and these files are not in it:\n${dirty}`;
  try {
    git("fetch", "--quiet", "origin", "main");
  } catch (error) {
    return `could not fetch main: ${error.stderr || error.message}`;
  }
  try {
    git("merge-base", "origin/main", "HEAD");
  } catch {
    return "this clone does not reach back to main; run: git fetch --unshallow --filter=blob:none origin main";
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const replayAt = args.indexOf("--replay");
  const known = replayAt < 0 ? 0 : 2;
  if (args.length !== known || (replayAt >= 0 && !args[replayAt + 1])) {
    console.error("usage: npm run gate [-- --replay <number>]");
    process.exit(3);
  }
  const began = performance.now();
  const head = git("rev-parse", "HEAD");
  const why = refusal();
  if (why) {
    console.log(why);
    console.log(`GATE NO ${head} | nothing ran | the commit DID NOT RUN`);
    process.exit(3);
  }
  const mainSha = git("rev-parse", "origin/main");
  const base = git("merge-base", "origin/main", "HEAD");
  const changes = readChanges(
    git("diff", "--name-status", "--no-renames", "-z", base, "HEAD"),
  );
  const replay =
    replayAt < 0 ? randomBytes(8).toString("hex") : args[replayAt + 1];
  const out = join(ROOT, "test-results", "gate", head);
  mkdirSync(out, { recursive: true });
  if (!changes.length) {
    console.log(`GATE NO ${head} | nothing ran | no change against main`);
    process.exit(3);
  }
  const steps = planSteps(changes, {
    base,
    main: mainSha,
    head,
    out,
    replay,
    read: (file) => readFileSync(join(ROOT, file), "utf8"),
  });
  console.log(
    `${changes.length} changed files against main ${mainSha.slice(0, 12)}; steps: ${steps.map((s) => s.name).join(", ")}`,
  );
  const behind = Number(git("rev-list", "--count", "HEAD..origin/main"));
  if (behind)
    console.log(
      `Main has ${behind} commit(s) this branch lacks, so this judges the branch as it stands and not as merged.`,
    );
  process.on("SIGINT", () => {
    running.forEach(stop);
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    running.forEach(stop);
    process.exit(143);
  });
  const results = await runAll(steps, out, (row) => {
    console.log(
      `${row.status.padEnd(11)} ${row.name} (${row.seconds} s)${row.note ? `: ${row.note}` : ""}`,
    );
    if (row.status !== "PASSED" && row.output)
      console.log(
        `${row.output.trimEnd().split("\n").slice(-60).join("\n")}\n  whole log: ${relative(ROOT, row.log)}`,
      );
  });
  // A step that rewrote a tracked file means the commit is not what was judged.
  if (git("status", "--porcelain") || git("rev-parse", "HEAD") !== head)
    results.push({
      name: "the commit stayed as it was",
      status: "DID NOT RUN",
    });
  const life = results.find((row) => row.name === "new life");
  const town = life?.output?.match(/^New game check: place (.+)$/m)?.[1];
  const line = verdict(results, {
    head,
    main: mainSha,
    behind,
    seconds: Math.round((performance.now() - began) / 1000),
    replay: life ? `${town ?? "no town"}, replay ${replay}` : "",
  });
  console.log(line);
  // The pull request's own line, so nobody types a commit or a town by hand.
  if (exitCode(results) === 0)
    console.log(
      `For the pull request:\nChecked in my session at ${head}: ${line.split(" | ").slice(1).join("; ")}`,
    );
  process.exit(exitCode(results));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
