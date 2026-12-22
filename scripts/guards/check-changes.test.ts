import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  approves,
  checkChanges,
  sourcedLevelRows,
  splitByMode,
} from "./check-changes.mjs";

const rules = JSON.parse(
  readFileSync("tests/guards/check-changes.json", "utf8"),
);

// The marks are spelled in pieces so this file does not carry them itself.
const mark = (name: string) => `it.${name}("a case", () => {});\n`;
const plain = 'it("a case", () => { expect(1).toBe(1); });\n';
const ids = (
  path: string,
  before: string | null,
  after: string | null,
): string[] => checkChanges([{ path, before, after }], rules).map((f) => f.id);

describe("check-changes: what a pull request may not add to its own checks", () => {
  it("refuses each added mark, in a new file or an old one", () => {
    for (const name of ["fails", "skip", "only", "todo", "skipIf", "runIf"]) {
      expect(ids("src/a.test.ts", null, mark(name)), name).toContain(
        "expected-failure",
      );
      expect(ids("src/a.test.ts", plain, plain + mark(name)), name).toContain(
        "expected-failure",
      );
    }
    expect(
      ids("src/a.test.ts", plain, `describe.${"skip"}("x", () => {});` + plain),
    ).toContain("expected-failure");
    expect(
      ids("src/a.test.ts", plain, `x${"it"}("x", () => {});` + plain),
    ).toContain("expected-failure");
    expect(
      ids(
        "src/a.test.ts",
        plain,
        `(red ? it.${"fails"} : it)("x", () => {});` + plain,
      ),
    ).toContain("expected-failure");
  });

  it("lets a mark move or come out, and ignores marks outside test files", () => {
    const one = mark("fails");
    expect(ids("src/a.test.ts", one + plain, plain + one)).toEqual([]);
    expect(ids("src/a.test.ts", one + plain, plain + plain)).toEqual([]);
    expect(ids("docs/notes.md", null, one)).toEqual([]);
  });

  it("refuses a new known-red row and a new failing-today row", () => {
    const row = `{ "table": "x", "${"knownRed"}": "some-item" }`;
    expect(ids("src/core2/data/opening/day-zero.json", "{}", row)).toEqual([
      "known-red-row",
    ]);
    const failing = (rows: number) =>
      `const FAILING = {\n${'  "a check": { owner: "X" },\n'.repeat(rows)}};\n`;
    expect(
      ids(
        "tests/golden-path/played-world.node-test.ts",
        failing(2),
        failing(3),
      ),
    ).toEqual(["failing-today-row"]);
    expect(
      ids(
        "tests/golden-path/played-world.node-test.ts",
        failing(3),
        failing(2),
      ),
    ).toEqual([]);
  });

  it("refuses a test newly pinned to a named town or seed", () => {
    const seed = "a".repeat(64);
    for (const pin of [
      `build({ ${"placeKey"}: "2264905" });`,
      `const SEED = "${seed}";`,
      `const PINS = [{ ${"key"}: "territory:GU:inarajan" }];`,
      `process.env.GOLDEN_PATH_${"SEED"} = seed;`,
    ])
      expect(ids("src/a.test.ts", plain, plain + pin), pin).toEqual([
        "pinned-place-or-seed",
      ]);
    // A drawn place carries no literal key or seed.
    expect(
      ids(
        "src/a.test.ts",
        plain,
        plain + 'const place = drawPlace(seed, "a");',
      ),
    ).toEqual([]);
    // Reading the replay seed is not a pin.
    expect(
      ids(
        "src/a.test.ts",
        plain,
        plain + "const s = process.env.GOLDEN_PATH_SEED;",
      ),
    ).toEqual([]);
  });

  it("refuses a test that names a place key or a seed as a bare literal", () => {
    for (const pin of [
      'yearsOf(seed, "1150000", 3);',
      'const SEED = "8d04db587cd640d7";',
      'const place = drawPlace("dpA", "drift-played");',
    ])
      expect(ids("src/a.test.ts", plain, plain + pin), pin).toEqual([
        "pinned-key-or-seed-literal",
      ]);
    // A seed built from a drawn one, and a short number, are not pins.
    for (const fine of [
      'const place = drawPlace(`${seed}:0`, "a");',
      'const n = "12345";',
      'const hash = "abc";',
    ])
      expect(ids("src/a.test.ts", plain, plain + fine), fine).toEqual([]);
    // Taking a literal out is not a finding.
    expect(ids("src/a.test.ts", plain + 'const k = "1150000";', plain)).toEqual(
      [],
    );
  });

  it("refuses a drawn seed taken out of a test, the commonest pin", () => {
    const drawn = (from: string) =>
      `const seed = ${from};\nconst place = drawPlace(\`\${seed}:0\`, "a");\n${plain}`;
    const pinned = `const PLACES = ["a-pin:1", "a-pin:3"];\n${plain}`;
    expect(
      ids(
        "src/a.test.ts",
        drawn(`${"randomBytes"}(8).toString("hex")`),
        pinned,
      ),
    ).toEqual(["drawn-seed-dropped"]);
    expect(
      ids(
        "src/a.test.ts",
        drawn(`process.env.GOLDEN_PATH_${"SEED"} ?? "x"`),
        pinned,
      ),
    ).toEqual(["drawn-seed-dropped"]);
    // Putting the draw back is not a finding.
    expect(
      ids(
        "src/a.test.ts",
        pinned,
        drawn(`${"randomBytes"}(8).toString("hex")`),
      ),
    ).toEqual([]);
  });

  it("refuses a deleted test file, dropped cases and dropped assertions", () => {
    expect(ids("src/a.test.ts", plain, null)).toEqual(["test-deleted"]);
    expect(ids("src/a.test.ts", plain + plain, plain)).toEqual([
      "cases-dropped",
      "assertions-dropped",
    ]);
    expect(ids("src/a.test.ts", plain, 'it("a case", () => {});\n')).toEqual([
      "assertions-dropped",
    ]);
    expect(ids("src/a.test.ts", plain, plain + plain)).toEqual([]);
    expect(ids("src/a.ts", "expect(1)", null)).toEqual([]);
  });

  it("lets a test moving to a drawn place drop only its pin-checking case (the CTO's standing ruling)", () => {
    const pinCheck = `it("draws its pinned place from the fixed seed", () => {\n  expect(drawPlace("pin-a:0", "a")).toMatchObject({ key: "1" });\n});\n`;
    const real = 'it("a real case", () => { expect(1).toBe(1); });\n';
    const pinnedFile = `const seed = "pin-a";\n${pinCheck}${real}`;
    const drawnFile = `const seed = process.env.GOLDEN_PATH_${"SEED"} ?? ${"randomBytes"}(8).toString("hex");\n${real}`;
    expect(ids("src/a.test.ts", pinnedFile, drawnFile)).toEqual([]);
    // Staying pinned, the same deletion is still a finding.
    expect(
      ids("src/a.test.ts", pinnedFile, `const seed = "pin-a";\n${real}`),
    ).toEqual(["cases-dropped", "assertions-dropped"]);
    // Moving to a drawn place does not excuse dropping a real case.
    expect(
      ids(
        "src/a.test.ts",
        pinnedFile + real.replace("a real", "another"),
        drawnFile,
      ),
    ).toEqual(["cases-dropped", "assertions-dropped"]);
  });

  it("refuses a baseline that grows, and lets one shrink", () => {
    const list = (rows: number) =>
      JSON.stringify({ files: Array(rows).fill("a") }, null, 2);
    expect(
      ids("tests/guards/families-baseline.json", list(2), list(3)),
    ).toEqual(["baseline-raised"]);
    expect(
      ids("tests/guards/families-baseline.json", list(3), list(2)),
    ).toEqual([]);
    expect(ids("tests/guards/not-on-yet.json", list(2), list(3))).toEqual([
      "baseline-raised",
    ]);
    expect(
      ids(
        "data/research/nationwide1/chief-executive-baseline-51.json",
        list(2),
        list(3),
      ),
    ).toEqual([]);
  });

  it("refuses a range assertion added to a test that reads research data", () => {
    const research =
      'import rates from "../../data/research/migration/rates.json" with { type: "json" };\n';
    const band = "expect(count).toBeGreaterThan(rates.low);\n";
    const ids = (before: string | null, after: string) =>
      checkChanges([{ path: "src/a.test.ts", before, after }], rules).map(
        (f) => f.id,
      );
    expect(ids(research + plain, research + plain + band)).toEqual([
      "research-band",
    ]);
    expect(ids(null, research + band)).toEqual(["research-band"]);
    // The same bound in a test that reads no research file is the world's own.
    expect(ids(plain, plain + band)).toEqual([]);
    // Taking a band out passes.
    expect(ids(research + band, research + plain)).not.toContain(
      "research-band",
    );
  });

  it("refuses a new parameter row whose role is a level or an opening value, and lets a coefficient in", () => {
    const row = (role: string) =>
      `{ "a": { "value": 1, "tag": "SOURCED", "role": "${role}" } }\n`;
    const ids = (after: string) =>
      checkChanges(
        [{ path: "src/core2/data/x.json", before: row("coefficient"), after }],
        rules,
      ).map((f) => f.id);
    expect(ids(row("coefficient") + row("level"))).toEqual(["level-row-added"]);
    expect(ids(row("coefficient") + row("opening"))).toEqual([
      "level-row-added",
    ]);
    expect(ids(row("coefficient") + row("coefficient"))).toEqual([]);
  });

  it("refuses a new guard test the guard list does not run", () => {
    const guard = {
      path: "tests/guards/new-rule.test.ts",
      before: null,
      after: plain,
    };
    const listed = (text: string) => () => text;
    expect(
      checkChanges(
        [guard],
        rules,
        listed('vitest("tests/guards/old.test.ts")'),
      ).map((f) => f.id),
    ).toEqual(["guard-unlisted"]);
    expect(
      checkChanges(
        [guard],
        rules,
        listed('vitest("tests/guards/new-rule.test.ts")'),
      ).map((f) => f.id),
    ).toEqual([]);
    expect(
      checkChanges(
        [
          guard,
          {
            path: rules.guardList,
            before: "",
            after: 'vitest("tests/guards/new-rule.test.ts")',
          },
        ],
        rules,
      ).map((f) => f.id),
    ).toEqual([]);
  });

  it("refuses a change to its own rules, script or workflow", () => {
    for (const file of rules.ownFiles)
      expect(ids(file, "a", "b")).toContain("own-rules");
  });

  describe("an approval", () => {
    const head = "0123456789abcdef0123456789abcdef01234567";
    const pull = { owner: "owner", head };
    const comment = {
      user: { login: "owner" },
      body: `Check change approved ${head}`,
      created_at: "2026-12-21T00:00:00Z",
      updated_at: "2026-12-21T00:00:00Z",
    };
    it("is the owner's comment naming the head commit in full", () => {
      expect(approves(comment, pull, rules)).toBe(true);
      expect(
        approves(
          { ...comment, body: `\n${comment.body}\r\n\nThe case moved.` },
          pull,
          rules,
        ),
      ).toBe(true);
    });
    it.each([
      ["a stranger's", { user: { login: "stranger" } }],
      ["a deleted account's", { user: null }],
      [
        "a stranger's, signed CTO",
        { user: { login: "stranger" }, body: `CTO: ${comment.body}` },
      ],
      ["one edited since", { updated_at: "2026-12-21T00:01:00Z" }],
      [
        "one naming a short commit",
        { body: `Check change approved ${head.slice(0, 12)}` },
      ],
      [
        "one naming an older commit",
        { body: `Check change approved ${"f".repeat(40)}` },
      ],
      [
        "one naming a pull request",
        { body: "CTO: check change approved #9801" },
      ],
      ["a quoted one", { body: `> ${comment.body}` }],
      ["a refusal", { body: `Not approved.\n${comment.body}` }],
      ["an empty one", { body: null }],
    ])("is never %s comment", (_, change) => {
      expect(approves({ ...comment, ...change }, pull, rules)).toBe(false);
    });
    it("is void after a new push, and never given when the owner is not known", () => {
      expect(approves(comment, { ...pull, head: "a".repeat(40) }, rules)).toBe(
        false,
      );
      expect(
        approves({ ...comment, user: {} }, { owner: undefined, head }, rules),
      ).toBe(false);
    });
  });

  it("refuses what the CTO named and only reports the rest", () => {
    for (const id of [
      "test-deleted",
      "cases-dropped",
      "assertions-dropped",
      "expected-failure",
      "known-red-row",
      "baseline-raised",
      "own-rules",
    ])
      expect(rules.observe, id).not.toContain(id);
  });

  it("reports an observe-mode rule's finding without refusing, and refuses once the rule is taken out of observe", () => {
    const finding = { path: "a.test.ts", id: "research-band", says: "x" };
    expect(rules.observe).toContain("research-band");
    expect(splitByMode([finding], rules)).toEqual({
      enforced: [],
      observed: [finding],
    });
    expect(splitByMode([finding], { ...rules, observe: [] })).toEqual({
      enforced: [finding],
      observed: [],
    });
  });

  it("names only rule ids the guard can find in observe", () => {
    const script = readFileSync("scripts/guards/check-changes.mjs", "utf8");
    const ids = new Set([
      ...rules.counts.map((rule: { id: string }) => rule.id),
      ...[...script.matchAll(/(?:add\(|id: |\[)\s*"([a-z]+-[a-z-]+)"/g)].map(
        (match) => match[1],
      ),
      ...[...script.matchAll(/^\s+"([a-z]+-[a-z-]+)",$/gm)].map(
        (match) => match[1],
      ),
    ]);
    for (const id of rules.observe) expect(ids, id).toContain(id);
  });

  it("refuses a new read of a SOURCED level and reports one of a row with no role, but not a coefficient or a test", () => {
    const sourced = sourcedLevelRows([
      {
        path: "src/core2/data/x/parameters.json",
        text: JSON.stringify({
          openingVacancyRate: { value: 0.06, tag: "SOURCED", role: "opening" },
          wageElasticity: { value: 0.3, tag: "SOURCED", role: "coefficient" },
          monthsPerYear: { value: 12, tag: "SOURCED" },
          rows: [{ id: "jobsLevel", value: 5, tag: "SOURCED", role: "level" }],
          guess: { value: 2, tag: "TUNABLE", role: "level" },
          stakes: { reference: { value: 1, tag: "SOURCED", role: "level" } },
        }),
      },
    ]);
    expect([...sourced].sort()).toEqual([
      ["jobsLevel", "level"],
      ["monthsPerYear", "unlabeled"],
      ["openingVacancyRate", "level"],
    ]);
    const read = (path: string, before: string, after: string) =>
      checkChanges([{ path, before, after }], rules, () => null, sourced)
        .filter((f) => f.id.startsWith("sourced-"))
        .map((f) => `${f.id}: ${f.says}`);
    expect(
      read(
        "src/core2/modules/jobs.ts",
        'const a = c(api, "wageElasticity");',
        'const a = c(api, "wageElasticity");\nconst b = c(api, "openingVacancyRate") * c(api, "wageElasticity");',
      ),
    ).toEqual([
      "sourced-level-read: adds a read of a SOURCED parameter as a level or an opening value (openingVacancyRate)",
    ]);
    expect(
      read("src/core2/modules/jobs.ts", "", 'c(api, "monthsPerYear")'),
    ).toEqual([
      "sourced-unlabeled-read: adds a read of a SOURCED parameter as a value whose row has no role (monthsPerYear)",
    ]);
    expect(
      read(
        "src/core2/modules/jobs.ts",
        'c(api, "jobsLevel")',
        'c(api, "jobsLevel")',
      ),
      "a read that was already there",
    ).toEqual([]);
    expect(
      read("tests/src/core2/jobs.test.ts", "", 'c(api, "jobsLevel")'),
      "a test may compare with a level",
    ).toEqual([]);
    expect(rules.observe).toContain("sourced-level-read");
  });
});
