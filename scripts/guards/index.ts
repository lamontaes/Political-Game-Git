/**
 * The guards: every check that holds one of the owner's standing rules,
 * run together on every pull request and push (the `guards` job in
 * .github/workflows/validate.yml) and locally with `npm run guards`.
 *
 * Each guard names the rule it holds in plain words and where the rule is
 * written, so a failure says what was broken and where to read why.
 * docs/design/guards.md describes each one and how to extend it.
 *
 * To add a guard: add one entry to GUARDS. A test file under tests/guards/
 * must have an entry here (scripts/guards/guards.test.ts checks it).
 *
 *   npm run guards              run every guard
 *   npm run guards -- <id> ...  run the named guards only
 *
 * CHANGED_FILES (one path per line) narrows the guards that answer only for
 * what a change touches (the pool's writing checks); the rest read the tree.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { vitestBatch } from "../../tests/golden-path/runner.mjs";

export type Guard = {
  /** Short name used on the command line and in the job log. */
  readonly id: string;
  /** The rule in plain words, as the owner gave it. */
  readonly rule: string;
  /** Where the rule and its self-check are written. */
  readonly readMore: string;
  /** The command, run from the repository root. */
  readonly command: readonly string[];
};

const vitest = (...args: string[]): string[] => [
  "npx",
  "vitest",
  "run",
  ...args,
];

export const GUARDS: readonly Guard[] = [
  {
    id: "no-dice",
    rule: "No seeded roll or fixed percentage decides what a person, business, official or body does.",
    readMore: "AGENTS.md, Rules for the code; skill simulation",
    command: ["node", "scripts/zero-dice-guard.mjs"],
  },
  {
    id: "old-imports",
    rule: "The new core is the engine: nothing new imports the old core.",
    readMore:
      "AGENTS.md, Rules for the code; docs/design/core2-porting-plan.md",
    command: ["node", "scripts/core2-guard/old-imports.mjs"],
  },
  {
    id: "written-pages",
    rule: "A written page says only what its writer wrote, where the records show it's so: every condition and blank has a meaning, and nothing is said in place of what the game doesn't know.",
    readMore: "tests/guards/written-pages.test.ts; scripts/pages/check.ts",
    command: vitest("tests/guards/written-pages.test.ts"),
  },
  {
    id: "no-second-source",
    rule: "One engine per mechanic and one source per fact: no second writer of an event kind, no new importer of the old core.",
    readMore: "AGENTS.md, Rules for the code",
    command: vitest("tests/guards/no-second-source.test.ts"),
  },
  {
    id: "register-duplicate-keys",
    rule: "A register entry is never glued to another: no repeated key inside any object of a stopgap register file (JSON.parse hides it, the later key wins and an entry vanishes).",
    readMore:
      "docs/design/guards.md; tests/guards/register-duplicate-keys.test.ts",
    command: vitest("tests/guards/register-duplicate-keys.test.ts"),
  },
  {
    id: "families",
    rule: "One engine per mechanic: every file is in one engine family, and reaches another family only through its entry files; the deep imports only shrink.",
    readMore:
      "docs/design/guards.md, One engine per mechanic; tests/guards/families.json",
    command: vitest("tests/guards/families.test.ts"),
  },
  {
    id: "engine-tables",
    rule: "One engine does not open another engine's records: no new module table opened, row put or removed, state map written or state row edited in place from another family; the counts only shrink.",
    readMore:
      "scripts/guards/engine-tables.ts, its header; tests/guards/engine-tables-baseline.json",
    command: vitest("tests/guards/engine-tables.test.ts"),
  },
  {
    id: "duplicate-exports",
    rule: "Two engine families must not define an exported function with the same name and body.",
    readMore: "docs/design/guards.md, One engine per mechanic",
    command: vitest("tests/guards/duplicate-exports.test.ts"),
  },
  {
    id: "core-imports-no-engine",
    rule: "The core imports no engine; engines plug in: no file of the core family imports a file of an engine family, and the counts only shrink.",
    readMore:
      "tests/guards/core-imports-no-engine.test.ts, its header; tests/guards/families.json, the core family",
    command: vitest("tests/guards/core-imports-no-engine.test.ts"),
  },
  {
    id: "two-seeds-differ",
    rule: "Realistic, not real: no statistic but law opens on its published value, and two worlds never open on the same one; the known copies only shrink.",
    readMore:
      "tests/src/core2/realistic-not-real.test.ts, its header; docs/coordination/OWNER-DECISIONS.md, Realistic not real",
    // Two played worlds: its npm script gives it the heap it needs.
    command: ["npm", "run", "-s", "zero-real-data"],
  },
  {
    id: "research-data-has-reader",
    rule: "An effect is a read, not a record: every research file has code that reads it, and the unread list only shrinks.",
    readMore: "AGENTS.md, Rules for the code",
    command: vitest("tests/guards/research-data-has-reader.test.ts"),
  },
  {
    id: "no-module-load-registries",
    rule: "Handler registries are built inside a function, never while a module loads.",
    readMore: "tests/guards/no-module-load-registries.test.ts, its header",
    command: vitest("tests/guards/no-module-load-registries.test.ts"),
  },
  {
    id: "one-history",
    rule: "One history: no new reader of the generated past, and no reader of a generated kind once its simulated kind exists; the proxy list only shrinks.",
    readMore:
      "tests/guards/one-history-proxies.json, its about line; docs/coordination/OWNER-DECISIONS.md, One history",
    command: vitest("tests/guards/one-history.test.ts"),
  },
  {
    id: "determinism",
    rule: "Determinism holds: game code reads no Math.random, randomBytes, randomUUID, Date.now, performance.now or argument-less new Date() outside the dev panels and the play server; the tools still in src only shrink.",
    readMore:
      "tests/guards/determinism.test.ts, its header; the core audit, row K11",
    command: vitest("tests/guards/determinism.test.ts"),
  },
  {
    id: "scene-pictures",
    rule: "Every scene type is mapped to a picture in the one list, and a missing picture never holds work back: a scene with no fitting picture ships on its fallback with a line in the pictures-wanted list.",
    readMore: "skill screens; docs/art/SCENE-PICTURES.md",
    command: vitest("tests/guards/scene-pictures.test.ts"),
  },
  {
    id: "test-in-a-shard",
    rule: "Every test file is run by some shard, or names what runs it: a test file the hosted full run does not discover is on a list with its command, and the list only shrinks.",
    readMore:
      "tests/guards/test-in-a-shard.test.ts, its header; tests/guards/test-runners.json",
    command: vitest("tests/guards/test-in-a-shard.test.ts"),
  },
  {
    id: "bring-it-up-lean",
    rule: "A race's result brought up in talk is read on one path, and a line that claims a ballot or a shared side plays only where that path sets the fact; no line says a figure, a place or a first name.",
    readMore:
      "tests/guards/bring-it-up-lean.test.ts, its header; src/director/bring-it-up.ts",
    command: vitest("tests/guards/bring-it-up-lean.test.ts"),
  },
  {
    id: "day-zero",
    rule: "Day one in motion: the day-zero file is well formed, its known-red list only shrinks, and every module has answered what its records hold on day zero.",
    readMore: "skill simulation; src/core2/data/opening/day-zero.json",
    command: vitest("tests/guards/day-zero.test.ts"),
  },
  {
    id: "line-extra",
    rule: "One reading of how far a budget line stands above its base: a line's extra is read with lineExtra, never as a line minus baseBudget.",
    readMore:
      "tests/guards/line-extra.test.ts, its header; src/core2/modules/budgets.ts",
    command: vitest("tests/guards/line-extra.test.ts"),
  },
  {
    id: "no-private-place-lookup",
    rule: "A town's state and county parts are read through their one reader, never by looking a place record up on the side.",
    readMore:
      "tests/guards/no-private-place-lookup.test.ts, its header; src/core2/place-map.ts",
    command: vitest("tests/guards/no-private-place-lookup.test.ts"),
  },
  {
    id: "one-face-one-card",
    rule: "One face part and one person card: a face is drawn only by the face part from the one face record, and a person shown by face and name only by the person card.",
    readMore:
      "tests/guards/one-face-one-card.test.ts, its header; AGENTS.md, Rules for the code",
    command: vitest("tests/guards/one-face-one-card.test.ts"),
  },
  {
    id: "one-list-and-detail-part",
    rule: "One screen renderer per menu type: every list beside its detail is the roster screen and every bar of tabs is the tab bar.",
    readMore:
      "tests/guards/one-list-and-detail-part.test.ts, its header; src/bench/ui/roster-screen.mjs",
    command: vitest("tests/guards/one-list-and-detail-part.test.ts"),
  },
  {
    id: "person-card-headings",
    rule: "A person card's headings never show a slot: every heading label is worded with its slots filled.",
    readMore:
      "tests/guards/person-card-headings.test.ts, its header; skill screens",
    command: vitest("tests/guards/person-card-headings.test.ts"),
  },
  {
    id: "import-cycles",
    rule: "One order to load in: source files that import each other in a ring load in an order nobody chose; the imports on a cycle only shrink.",
    readMore:
      "tests/guards/import-cycles-baseline.json; tests/guards/import-cycles.test.ts",
    command: vitest("tests/guards/import-cycles.test.ts"),
  },
  {
    id: "ui-tokens",
    rule: "One UI system: a size, a corner or a color is named once in the root of play.css and every rule reads the name; the hand-typed count only shrinks.",
    readMore: "tests/guards/ui-tokens-baseline.json; src/bench/ui/README.md",
    command: vitest("tests/guards/ui-tokens.test.ts"),
  },
  {
    id: "daily-register",
    rule: "Not everything is tracked every day: every daily engine step and every kept table is written in the daily register, and a daily step or a table that grows unfolded is approved by name; the unapproved list only shrinks.",
    readMore: "docs/design/daily-register.md; skill simulation",
    command: vitest("tests/guards/daily-register.test.ts"),
  },
  {
    id: "english",
    rule: "Player text is American English, never restates where the player is or who is there, and carries no developer text; the known lists only shrink.",
    readMore:
      "tests/guards/english/ (allowlist.ts holds the one allowlist); AGENTS.md, Rules for the code",
    command: vitest("tests/guards/english/"),
  },
  {
    id: "kit-only-ui",
    rule: "Every piece of UI comes from the UI kit in src/bench/ui/, nothing invented; the known markup outside it only shrinks.",
    readMore: ".claude/skills/screens/SKILL.md",
    command: vitest("tests/guards/kit-only-ui.test.ts"),
  },
  {
    id: "no-steering",
    rule: "A measure moves because something in the world caused it: no step code pulls it toward a level, a researched figure or a higher place's value, or clamps an outcome to a range; every parameter row names its role; the known lists only shrink.",
    readMore:
      "tests/guards/no-steering.test.ts; the owner's rule that real ranges are not targets",
    command: vitest("tests/guards/no-steering.test.ts"),
  },
  {
    id: "canned-content",
    rule: "No hand-written player text in code; removed canned content stays removed.",
    readMore: ".claude/skills/screens/SKILL.md",
    command: vitest("tests/canned-content-guard.test.ts"),
  },
  {
    id: "director-numbers-in-data",
    rule: "Every number lives in a parameter table, and every stopgap the director marks is registered.",
    readMore: "AGENTS.md, Rules for the code",
    command: vitest(
      "tests/src/director/director.test.ts",
      "-t",
      "registers every stopgap it marks and keeps numbers in data",
    ),
  },
  {
    id: "pool",
    rule: "The pool is the backlog: the index is current, and every item is well formed and SMART, with every path it names still in the repository.",
    readMore: "docs/pool/README.md; .agents/rules/pool-item-standard.md",
    // The whole pool, not only the items a change touches (Dec 7): a change
    // that deletes or moves a file answers for every item that names it.
    // Narrowed to the changed items, the Dec 6 docs deletion merged green
    // while 43 items pointed at missing paths.
    command: ["node", "--import", "tsx", "scripts/pool/index.ts", "--check"],
  },
  {
    id: "reading-line",
    rule: "A question for the owner shows the look-first search: an OWNER DECISIONS NEEDED section that is not none carries the reading line.",
    readMore: "AGENTS.md, How to work",
    command: ["node", "scripts/guards/reading-line.mjs"],
  },
  {
    id: "game-only",
    rule: "The game folder holds only the game: no test file, and no file that imports a test runner, under src, public or art.",
    readMore: "docs/design/guards.md, game-only; scripts/guards/game-only.ts",
    command: vitest("tests/guards/game-only.test.ts"),
  },
  {
    id: "no-native-pop-ups",
    rule: "No pop-up the system draws on any player screen: no select list, date or color field, and no browser alert, confirm or prompt.",
    readMore: "tests/guards/no-native-pop-ups.test.ts, its header",
    command: vitest("tests/guards/no-native-pop-ups.test.ts"),
  },
  {
    id: "panel-look",
    rule: "Every menu wears the one approved panel.",
    readMore: "tests/guards/panel-look.test.ts, its header",
    command: vitest("tests/guards/panel-look.test.ts"),
  },
  {
    id: "real-tables-in-play",
    rule: "No real table is read in play unless a ruling keeps it.",
    readMore: "tests/guards/real-tables-in-play.test.ts, its header",
    command: vitest("tests/guards/real-tables-in-play.test.ts"),
  },
  {
    id: "current-pointers",
    rule: "The page of current files names files that exist, and nothing points at one that was replaced.",
    readMore:
      "tests/guards/current-pointers.test.ts, its header; docs/CURRENT.md",
    command: vitest("tests/guards/current-pointers.test.ts"),
  },
  {
    id: "place-map",
    rule: "Every place has its parents, its chain of law, its budget, its offices and its election days: one rule for all 56 places.",
    readMore: "scripts/core2/tooling/place-map-check.ts, its header",
    command: [
      "node",
      "--import",
      "tsx",
      "scripts/core2/tooling/place-map-check.ts",
      "--strict",
    ],
  },
  {
    id: "law-tables",
    rule: "The statute tables the core reads cover every one of the 56 places, and every band recomputes from its rows.",
    readMore: "scripts/research/check-core-research.ts, its header",
    command: [
      "node",
      "--import",
      "tsx",
      "scripts/research/check-core-research.ts",
    ],
  },
  {
    id: "order-and-vacancy-tables",
    rule: "The tables of executive orders and vacancies are whole and agree with themselves.",
    readMore: "scripts/research/check-orders-and-vacancies.ts, its header",
    command: [
      "node",
      "--import",
      "tsx",
      "scripts/research/check-orders-and-vacancies.ts",
    ],
  },
  {
    id: "stance-tables",
    rule: "Every row that ties a view to a trait names a question the game asks and sits inside its own interval.",
    readMore: "scripts/research/check-stance-loadings.ts, its header",
    command: [
      "node",
      "--import",
      "tsx",
      "scripts/research/check-stance-loadings.ts",
    ],
  },
  {
    id: "housing-tables",
    rule: "The housing law tables match what the engine reads.",
    readMore: "scripts/research/housing-check.ts, its header",
    command: ["node", "--import", "tsx", "scripts/research/housing-check.ts"],
  },
  {
    id: "local-rules-tables",
    rule: "Every place's rules for its local body are whole.",
    readMore: "scripts/research/legislature-local-rules-check.ts, its header",
    command: [
      "node",
      "--import",
      "tsx",
      "scripts/research/legislature-local-rules-check.ts",
    ],
  },
  {
    id: "check-changes",
    rule: "No session edits the checks that judge it: a change adds no expected-failure, skip, only or todo mark, no known-red row, no test pinned to a named town or seed and no larger baseline, and drops no test file, case or assertion, without the CTO's line on the crew issue.",
    readMore:
      "scripts/guards/check-changes.mjs, its header; tests/guards/check-changes.json; docs/design/guards.md, check-changes",
    // Its spelling list is TypeScript; CI runs Node 22.13, which loads it only
    // with the flag (the checks-guard workflow passes it too).
    command: [
      "node",
      "--experimental-strip-types",
      "scripts/guards/check-changes.mjs",
    ],
  },
  {
    id: "secrets",
    rule: "No credential or signing material is ever committed.",
    readMore: "scripts/secrets/scan-tracked-secrets.mjs, its header",
    command: ["node", "scripts/secrets/scan-tracked-secrets.mjs"],
  },
  {
    id: "wording",
    rule: "Player wording carries no bookkeeping language; the counts only go down.",
    readMore:
      ".claude/skills/screens/SKILL.md; scripts/english-check/wording.ts",
    command: ["node", "--import", "tsx", "scripts/english-check/wording.ts"],
  },
];

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

/** One guard's verdict. A guard whose test files gave no result has failed. */
export type Verdict = {
  readonly guard: Guard;
  readonly passed: boolean;
  readonly output: string;
};

/** What one test file did, by its path from the repository root. */
export type FileResult = {
  readonly file: string;
  readonly passed: boolean;
};

/**
 * The verdict of each guard that ran in the shared Vitest process. A guard
 * passes only when every path it names gave a result and every result passed,
 * so a file Vitest never reached is a failure and not a pass.
 */
export function batchVerdicts(
  guards: readonly Guard[],
  results: readonly FileResult[],
  output: string,
  code: number | null,
): Verdict[] {
  // Vitest exits red on an unhandled error although every file passed, and
  // names no file for it, so no guard in the run can be called a pass.
  const unexplained = code !== 0 && results.every((row) => row.passed);
  return guards.map((guard) => {
    const own = vitestBatch(guard.command)!.files.map((named: string) =>
      results.filter((row) =>
        named.endsWith("/") ? row.file.startsWith(named) : row.file === named,
      ),
    );
    const passed =
      !unexplained &&
      own.every(
        (rows: FileResult[]) =>
          rows.length > 0 && rows.every((row) => row.passed),
      );
    return { guard, passed, output: passed ? "" : output };
  });
}

function run(
  command: readonly string[],
): Promise<{ code: number | null; output: string }> {
  return new Promise((done) => {
    const [cmd, ...args] = command;
    const child = spawn(cmd!, args, {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    let output = "";
    child.stdout.on("data", (part: Buffer) => (output += part.toString()));
    child.stderr.on("data", (part: Buffer) => (output += part.toString()));
    child.on("error", (error) => done({ code: null, output: String(error) }));
    child.on("close", (code) => done({ code, output }));
  });
}

/** Guards that are plain `vitest run <paths>` share one process: startup is paid once. */
async function runBatch(guards: readonly Guard[]): Promise<Verdict[]> {
  const directory = mkdtempSync(path.join(tmpdir(), "guards-"));
  const report = path.join(directory, "report.json");
  try {
    const files = guards.flatMap((guard) => vitestBatch(guard.command)!.files);
    const { code, output } = await run([
      ...vitest(...files),
      "--reporter=default",
      "--reporter=json",
      `--outputFile.json=${report}`,
    ]);
    // A run that died leaves no report, so no guard in it has a result.
    const rows: FileResult[] = existsSync(report)
      ? (
          JSON.parse(readFileSync(report, "utf8")) as {
            testResults: { name: string; status: string }[];
          }
        ).testResults.map((row) => ({
          file: path.relative(ROOT, row.name).split(path.sep).join("/"),
          passed: row.status === "passed",
        }))
      : [];
    return batchVerdicts(guards, rows, output, code);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Guards run beside the shared Vitest process, this many at a time. */
const BESIDE = 2;

async function runGuards(selected: readonly Guard[]): Promise<number> {
  const batched = selected.filter((guard) => vitestBatch(guard.command));
  const alone = selected.filter((guard) => !vitestBatch(guard.command));
  const verdicts: Verdict[] = [];
  const tell = (verdict: Verdict) => {
    verdicts.push(verdict);
    const { guard, passed, output } = verdict;
    if (passed) {
      console.log(`guard ${guard.id}: passed`);
      return;
    }
    console.log(
      `::error title=guard ${guard.id}::${guard.rule} Read: ${guard.readMore}`,
    );
    if (!vitestBatch(guard.command))
      console.log(`::group::guard ${guard.id}\n${output}\n::endgroup::`);
  };
  const queue = [...alone];
  const lane = async () => {
    for (let guard = queue.shift(); guard; guard = queue.shift()) {
      const { code, output } = await run(guard.command);
      tell({ guard, passed: code === 0, output });
    }
  };
  await Promise.all([
    (async () => {
      if (!batched.length) return;
      const done = await runBatch(batched);
      const red = done.find((verdict) => !verdict.passed);
      if (red)
        console.log(
          `::group::the guards' test files\n${red.output}\n::endgroup::`,
        );
      done.forEach(tell);
    })(),
    ...Array.from({ length: BESIDE }, lane),
  ]);
  const failed = selected.filter(
    (guard) =>
      !verdicts.some((verdict) => verdict.guard === guard && verdict.passed),
  );
  console.log("");
  if (!failed.length) {
    console.log(`All ${selected.length} guards passed.`);
    return 0;
  }
  console.log(`${failed.length} of ${selected.length} guards failed:`);
  for (const guard of failed) {
    console.log(`- ${guard.id}: ${guard.rule}`);
    console.log(`  Read: ${guard.readMore}`);
  }
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const names = process.argv.slice(2);
  const unknown = names.filter(
    (name) => !GUARDS.some((guard) => guard.id === name),
  );
  if (unknown.length) {
    console.error(
      `No such guard: ${unknown.join(", ")}. Known: ${GUARDS.map((g) => g.id).join(", ")}`,
    );
    process.exit(2);
  }
  const selected = names.length
    ? GUARDS.filter((guard) => names.includes(guard.id))
    : GUARDS;
  process.exit(await runGuards(selected));
}
