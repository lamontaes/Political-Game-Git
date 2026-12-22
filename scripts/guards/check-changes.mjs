/* global console, process */
/**
 * No session edits the checks that judge it (the CTO's "how done is proven",
 * rule 1). A pull request may not add an expected-failure,
 * skip, only or todo mark, a known-red row, a test pinned to a named town or
 * seed (or a drawn seed taken out of a test), or a larger baseline; and it
 * may not delete a test file, drop test
 * cases or drop assertions from a test file it keeps. Each of those needs a
 * comment on that pull request by the repository's owner that names its head
 * commit in full (`approves`). One pattern is allowed by name (the CTO's
 * standing ruling): a test moving to a drawn place may drop the case that only
 * checked its pin.
 *
 * The rules are tests/guards/check-changes.json. The `checks-guard` workflow
 * runs this script and that file from main (pull_request_target), so a pull
 * request cannot loosen its own judge; it only reads the pull request's files
 * through git and never runs them. `npm run guards -- check-changes` runs the
 * same rules on a branch against origin/main before a push.
 *
 *   node scripts/guards/check-changes.mjs [--base <sha>] [--head <sha>]
 *
 * PR_NUMBER, GITHUB_REPOSITORY and GITHUB_REPOSITORY_OWNER (with `gh` signed
 * in) let it read the pull request's comments for an approval. Without them a
 * finding always fails.
 *
 * What it does not see: a tolerance widened inside an assertion, or a time
 * limit raised. A reader still checks those.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** @typedef {{ path: string, before: string | null, after: string | null }} Change */
/** @typedef {{ path: string, id: string, says: string }} Finding */

const count = (text, pattern) =>
  text === null ? 0 : (text.match(new RegExp(pattern, "g")) ?? []).length;

const CASES =
  "\\b(?:it|test)(?:\\.concurrent|\\.sequential)?(?:\\.fails|\\.each\\s*(?:\\([^)]*\\)|`[^`]*`))?\\s*\\(";
const ASSERTIONS = "\\b(?:expect(?:\\.soft)?|assert(?:\\.\\w+)?)\\s*\\(";

/**
 * What a set of changed files adds that the rules refuse.
 * @param {readonly Change[]} changes
 * @param {any} rules
 * @returns {Finding[]}
 */
export function checkChanges(
  changes,
  rules,
  readHead = () => null,
  sourcedRows = new Map(),
) {
  /** @type {Finding[]} */
  const findings = [];
  const isTest = new RegExp(rules.testFiles);
  const isBaseline = new RegExp(rules.baselines);
  const baselineRoot = new RegExp(rules.baselineRoots);
  for (const change of changes) {
    const add = (id, says) => findings.push({ path: change.path, id, says });
    if (rules.ownFiles.includes(change.path))
      add("own-rules", "changes this guard's own rules, script or workflow");
    for (const rule of rules.counts) {
      if (!new RegExp(rule.files).test(change.path)) continue;
      const before = count(change.before, rule.pattern),
        after = count(change.after, rule.pattern);
      if (rule.refuse === "fewer" ? after < before : after > before)
        add(
          rule.id,
          `${rule.refuse === "fewer" ? "takes out" : "adds"} ${rule.says} (${before} before, ${after} after)`,
        );
    }
    // A test that reads a research file may not add range assertions: a
    // band a world must stay inside is how a published figure becomes a pin
    // (owner, Nov 17: "Everything comes from the simulation"). A relationship
    // checked against research is written with its own approved line.
    const research = new RegExp(rules.researchImport);
    if (
      isTest.test(change.path) &&
      change.after !== null &&
      research.test(change.after)
    ) {
      const before =
          change.before === null
            ? 0
            : count(change.before, rules.rangeAssertion),
        after = count(change.after, rules.rangeAssertion);
      if (after > before)
        add(
          "research-band",
          `adds range assertions to a test that reads research data (${before} before, ${after} after)`,
        );
    }
    // Calibration, not pins (owner, Nov 16: "Everything comes from the
    // simulation"; CTO, Nov 17 on the crew issue, item 7): new code may not
    // read a SOURCED parameter as a level or an opening value. Real data sets
    // only a relationship's strength (role coefficient) or the law in force
    // (role law). A SOURCED row with no role cannot be told apart, so a new
    // read of one is reported too: give the row its role.
    if (
      new RegExp(rules.sourcedReadFiles).test(change.path) &&
      !isTest.test(change.path) &&
      change.after !== null
    ) {
      const before = literalCounts(change.before, sourcedRows),
        after = literalCounts(change.after, sourcedRows);
      for (const [id, kind, says] of [
        ["sourced-level-read", "level", "a level or an opening value"],
        [
          "sourced-unlabeled-read",
          "unlabeled",
          "a value whose row has no role",
        ],
      ]) {
        const added = [...after]
          .filter(
            ([name, n]) =>
              sourcedRows.get(name) === kind && n > (before.get(name) ?? 0),
          )
          .map(([name]) => name);
        if (added.length)
          add(
            id,
            `adds a read of a SOURCED parameter as ${says} (${added.join(", ")})`,
          );
      }
    }
    if (isTest.test(change.path)) {
      if (change.after === null) {
        add("test-deleted", "deletes a test file");
        continue;
      }
      if (change.before === null) continue;
      // The CTO's standing ruling: a test moving to a drawn place may drop
      // the case that only checked its pin. Those cases and their assertions
      // are allowed by name; every other drop is still a finding.
      const pinOnly = pinOnlyRemoved(change.before, change.after, rules);
      for (const [id, pattern, what, allowed] of [
        ["cases-dropped", CASES, "test cases", pinOnly.cases],
        ["assertions-dropped", ASSERTIONS, "assertions", pinOnly.assertions],
      ]) {
        const before = count(change.before, pattern),
          after = count(change.after, pattern);
        if (after + allowed < before)
          add(id, `drops ${what} (${before} before, ${after} after)`);
      }
    }
    if (
      isBaseline.test(change.path) &&
      baselineRoot.test(change.path) &&
      change.before !== null &&
      change.after !== null
    ) {
      const lines = (text) => text.split("\n").length;
      if (lines(change.after) > lines(change.before))
        add(
          "baseline-raised",
          `makes a baseline larger (${lines(change.before)} lines before, ${lines(change.after)} after)`,
        );
    }
  }
  findings.push(...wholeChangeFindings(changes, rules, readHead));
  return findings;
}

/**
 * How often each SOURCED parameter's id appears as a string literal.
 * @param {string | null} text
 * @param {Map<string, string>} rows id to "level" or "unlabeled"
 */
function literalCounts(text, rows) {
  const counts = new Map();
  if (text === null || rows.size === 0) return counts;
  for (const match of text.matchAll(/["'`]([A-Za-z][\w.-]*)["'`]/g))
    if (rows.has(match[1]))
      counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
  return counts;
}

/**
 * The SOURCED parameter rows that new code may not read as a level: role
 * level or opening ("level"), or no role at all ("unlabeled"). A row is an
 * object with a numeric value and a tag; its id is its `id` field or its key,
 * and a one-word key is skipped.
 * @param {readonly { path: string, text: string }[]} files parameter files
 * @returns {Map<string, string>}
 */
export function sourcedLevelRows(files) {
  const rows = new Map();
  const walk = (node, key) => {
    if (Array.isArray(node)) return node.forEach((item) => walk(item));
    if (!node || typeof node !== "object") return;
    if (typeof node.value === "number" && node.tag === "SOURCED") {
      const named = typeof node.id === "string" ? node.id : key;
      // A one-word key ("zero", "farm", "reference") names a slot in a
      // nested table, not a parameter that code reads by name.
      const id = named && !/^[a-z]+$/.test(named) ? named : undefined;
      if (id && node.role === undefined) rows.set(id, "unlabeled");
      else if (id && (node.role === "level" || node.role === "opening"))
        rows.set(id, "level");
    }
    for (const [k, v] of Object.entries(node)) walk(v, k);
  };
  for (const file of files) {
    try {
      walk(JSON.parse(file.text));
    } catch {
      // Not JSON this guard can read; the parameter guards judge it.
    }
  }
  return rows;
}

/**
 * Read across the whole change, not file by file: a new guard test file is
 * named in the guard list, so every guard runs.
 * @param {readonly Change[]} changes
 * @param {any} rules
 * @param {(path: string) => string | null} readHead the file as the change leaves it
 * @returns {Finding[]}
 */
function wholeChangeFindings(changes, rules, readHead) {
  /** @type {Finding[]} */
  const findings = [];
  const isGuard = new RegExp(rules.guardTests);
  const list =
    changes.find((c) => c.path === rules.guardList)?.after ??
    readHead(rules.guardList) ??
    "";
  for (const change of changes)
    if (
      isGuard.test(change.path) &&
      change.before === null &&
      change.after !== null &&
      !list.includes(change.path)
    )
      findings.push({
        path: change.path,
        id: "guard-unlisted",
        says: `adds a guard test that no guard runs (not named in ${rules.guardList})`,
      });
  return findings;
}

/**
 * A new rule starts in observe mode (CTO, Nov 17, 05:22Z on #9747: "How
 * every new gate starts: in observe mode first"): its findings are reported
 * and do not refuse the pull request, until the CTO takes its id out of
 * `observe` in the rules file on main.
 */
export function splitByMode(findings, rules) {
  const observe = new Set(rules.observe ?? []);
  return {
    enforced: findings.filter((finding) => !observe.has(finding.id)),
    observed: findings.filter((finding) => observe.has(finding.id)),
  };
}

const CASE_TITLE =
  "\\b(?:it|test)(?:\\.\\w+)*\\s*\\(\\s*([\"'`])((?:(?!\\1).)*)\\1";

/**
 * The pin-only cases a change removes while its file moves to a drawn place
 * (a drawn seed comes in, or a pinned place or seed goes out), and how many
 * assertions they held. Zero for any other change.
 */
export function pinOnlyRemoved(before, after, rules) {
  const none = { cases: 0, assertions: 0 };
  const rule = (id) => rules.counts.find((row) => row.id === id);
  const drawn = rule("drawn-seed-dropped"),
    pinned = rule("pinned-place-or-seed");
  const toDrawn =
    (drawn && count(after, drawn.pattern) > count(before, drawn.pattern)) ||
    (pinned && count(after, pinned.pattern) < count(before, pinned.pattern));
  if (!toDrawn || !rules.pinOnlyCase) return none;
  const isPinOnly = new RegExp(rules.pinOnlyCase, "i");
  const starts = [...before.matchAll(new RegExp(CASE_TITLE, "g"))];
  const kept = new Set(
    [...after.matchAll(new RegExp(CASE_TITLE, "g"))].map((m) => m[2]),
  );
  let cases = 0,
    assertions = 0;
  starts.forEach((match, i) => {
    if (kept.has(match[2]) || !isPinOnly.test(match[2])) return;
    const end = starts[i + 1]?.index ?? before.length;
    cases += 1;
    assertions += count(before.slice(match.index, end), ASSERTIONS);
  });
  return { cases, assertions };
}

/**
 * Whether a comment on the pull request approves its check changes: written by
 * the account that owns the repository, never edited since, and with a first
 * line that is the approval words and the pull request's head commit in full.
 * A new push has a new head, so an approval never covers a commit it did not
 * name. It tells accounts apart, not people: a session signed in as the owner
 * can write one.
 * @param {{ user?: { login?: string } | null, body?: string | null, created_at?: string, updated_at?: string }} comment
 */
export function approves(comment, { owner, head }, rules) {
  if (!owner || !/^[0-9a-f]{40}$/.test(head ?? "")) return false;
  if (comment.user?.login !== owner) return false;
  // Somebody else with write access may edit the owner's comment.
  if (!comment.created_at || comment.created_at !== comment.updated_at)
    return false;
  const first = (comment.body ?? "").split(/\r?\n/).find((l) => l.trim()) ?? "";
  return first.trim() === `${rules.approvalWords} ${head}`;
}

const git = (...args) =>
  execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "ignore"],
  });

function show(sha, file) {
  try {
    return git("show", `${sha}:${file}`);
  } catch {
    return null;
  }
}

/** The changed files between two commits; a rename is one change at its new path. */
function changesBetween(base, head) {
  const rows = git("diff", "--name-status", "-M", "-z", base, head)
    .split("\0")
    .filter(Boolean);
  /** @type {Change[]} */
  const changes = [];
  for (let at = 0; at < rows.length;) {
    const status = rows[at++];
    if (status.startsWith("R") || status.startsWith("C")) {
      const from = rows[at++],
        to = rows[at++];
      changes.push({
        path: to,
        before: status.startsWith("R") ? show(base, from) : null,
        after: show(head, to),
      });
    } else {
      const file = rows[at++];
      changes.push({
        path: file,
        before: status === "A" ? null : show(base, file),
        after: status === "D" ? null : show(head, file),
      });
    }
  }
  return changes;
}

/** Whether the pull request carries an approval of this head commit. */
function approved(rules, head) {
  const number = process.env.PR_NUMBER,
    repository = process.env.GITHUB_REPOSITORY,
    owner = process.env.GITHUB_REPOSITORY_OWNER;
  if (!number || !repository || !owner) return false;
  for (let page = 1; ; page++) {
    const comments = JSON.parse(
      execFileSync(
        "gh",
        [
          "api",
          `repos/${repository}/issues/${number}/comments?per_page=100&page=${page}`,
        ],
        { encoding: "utf8", maxBuffer: 1 << 28 },
      ),
    );
    if (comments.some((comment) => approves(comment, { owner, head }, rules)))
      return true;
    if (comments.length < 100) return false;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const head = git("rev-parse", option("head") ?? "HEAD").trim();
  const base = option("base") ?? git("merge-base", "origin/main", head).trim();
  const here = path.dirname(fileURLToPath(import.meta.url));
  const rules = JSON.parse(
    readFileSync(
      path.join(here, "../../tests/guards/check-changes.json"),
      "utf8",
    ),
  );
  const findings = checkChanges(
    changesBetween(base, head),
    rules,
    (file) => show(head, file),
    sourcedLevelRows(
      git("ls-files", "--", ...rules.parameterFiles)
        .split("\n")
        .filter((file) => file && existsSync(file))
        .map((file) => ({ path: file, text: readFileSync(file, "utf8") })),
    ),
  );
  if (findings.length === 0) {
    console.log("check-changes: this change loosens no check.");
    return;
  }
  const { enforced, observed } = splitByMode(findings, rules);
  for (const finding of observed)
    console.log(
      `${process.env.GITHUB_ACTIONS ? "::warning::" : ""}${finding.path}: ${finding.says} [${finding.id}, observe mode: reported, not refused]`,
    );
  for (const finding of enforced)
    console.log(`${finding.path}: ${finding.says} [${finding.id}]`);
  if (enforced.length === 0) {
    console.log(
      `check-changes: ${observed.length} finding(s), all from rules in observe mode; the CTO switches a rule to enforce by taking its id out of "observe" in tests/guards/check-changes.json on main.`,
    );
    return;
  }
  if (approved(rules, head)) {
    console.log(
      `check-changes: ${enforced.length} finding(s), approved by the owner on this pull request for ${head}.`,
    );
    return;
  }
  console.error(
    `check-changes: ${enforced.length} finding(s). No session edits the checks that judge it. ` +
      `Fix the cause and take the mark out. Where the change is right, the owner's account approves this commit with a comment on this pull request whose first line is "${rules.approvalWords} ${head}", and the job is run again. A new push needs a new one.`,
  );
  process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  await main();
