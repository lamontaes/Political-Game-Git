import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readRulings, RULINGS, withLines } from "./ruling-lines.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKILL_ROOT = join(REPO_ROOT, ".agents", "skills");
const CLAUDE_SKILL_ROOT = join(REPO_ROOT, ".claude", "skills");

function skillText(name: string): string {
  return readFileSync(join(SKILL_ROOT, name, "SKILL.md"), "utf8");
}

function skillNames(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function filesUnder(root: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(root, prefix), {
    withFileTypes: true,
  })) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...filesUnder(root, path));
    else out.push(path);
  }
  return out.sort();
}

/** The frontmatter's name and description; a folded (`>`) or one-line description. */
function frontmatter(text: string): { name: string; description: string } {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!block) throw new Error("invalid skill frontmatter");
  const lines = block[1].split("\n");
  const name = /^name:\s*(.+)$/.exec(lines[0] ?? "")?.[1]?.trim() ?? "";
  const at = lines.findIndex((line) => line.startsWith("description:"));
  if (at < 0) throw new Error("skill frontmatter has no description");
  const inline = lines[at].slice("description:".length).trim();
  const folded: string[] = [];
  if (inline === ">" || inline === "|") {
    for (const line of lines.slice(at + 1)) {
      if (!/^\s+/.test(line)) break;
      folded.push(line.trim());
    }
  }
  return {
    name,
    description: inline === ">" || inline === "|" ? folded.join(" ") : inline,
  };
}

/** About 3.6 characters a token in these files. */
const tokens = (text: string): number => Math.round(text.length / 3.6);
const instructions = (path: string): string =>
  readFileSync(join(REPO_ROOT, path), "utf8");

/** Every repository path and npm script a page names in code marks must exist. */
function namesOnlyWhatExists(file: string, text: string): void {
  const { scripts } = JSON.parse(instructions("package.json")) as {
    scripts: Record<string, string>;
  };
  const paths = text.matchAll(
    /(?<![\w/])((?:\.agents|\.claude|art|data|desktop|docs|scripts|src|tests)\/[\w./-]+|(?<=`)(?!SKILL)[A-Z]+\.md(?=`))/g,
  );
  for (const [, path] of paths)
    expect(existsSync(join(REPO_ROOT, path)), `${file}: ${path}`).toBe(true);
  for (const [, name] of text.matchAll(/npm run (?:-s )?([a-z][\w:-]*)/g))
    expect(scripts[name], `${file}: npm run ${name}`).toBeDefined();
}

describe("SKILL-OPS repository skills", () => {
  const names = skillNames(SKILL_ROOT);

  it("ships a handful of skills, each one job, short, and clear about when to open it", () => {
    expect(names.length).toBeGreaterThan(0);
    // A seventh or eighth is a choice; past that they are piling up again.
    expect(names.length).toBeLessThanOrEqual(8);
    for (const name of names) {
      const text = skillText(name);
      const metadata = frontmatter(text);
      expect(metadata.name, name).toBe(name);
      expect(metadata.name, name).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(metadata.description.length, name).toBeGreaterThan(40);
      expect(metadata.description.length, name).toBeLessThanOrEqual(450);
      expect(metadata.description, name).not.toMatch(/<[a-z]/i);
      // When to open it, and when not to.
      expect(metadata.description, name).toMatch(/\b(?:Use|For) /);
      expect(text.split("\n").length, name).toBeLessThan(500);
      expect(tokens(text), name).toBeLessThan(5_000);
    }
  });

  it("names only files and commands that exist", () => {
    for (const name of names) namesOnlyWhatExists(name, skillText(name));
  });

  it("keeps Claude's copy equal: run node scripts/skill-ops/copy-skills.mjs", () => {
    expect(skillNames(CLAUDE_SKILL_ROOT)).toEqual(names);
    for (const name of names) {
      const source = join(SKILL_ROOT, name);
      const mirror = join(CLAUDE_SKILL_ROOT, name);
      expect(filesUnder(mirror), name).toEqual(filesUnder(source));
      for (const file of filesUnder(source)) {
        expect(readFileSync(join(mirror, file)), `${name}/${file}`).toEqual(
          readFileSync(join(source, file)),
        );
      }
    }
  });
});

describe("EFFICIENCY18 cursor routing and cadence", () => {
  it("ships a native Cursor rule that links cadence without duplicating AGENTS.md", () => {
    const rule = readFileSync(
      join(REPO_ROOT, ".cursor", "rules", "agent-routing.mdc"),
      "utf8",
    );
    expect(rule).toContain("npm run agent:test-cadence");
    expect(rule).toContain("AGENTS.md");
    expect(rule).not.toContain("docs/GAME-CONSTITUTION.md");
  });

  it("routes changed skill-ops files to the instruction contract suite", async () => {
    const { planCadence } = await import("../agent-test-cadence.mjs");
    const stages = planCadence(["scripts/skill-ops/skill-ops.test.ts"]);
    expect(
      stages.some((stage) => stage.command === "npm run test:skill-ops"),
    ).toBe(true);
  });
});

describe("SKILL-OPS1 project delegation profile", () => {
  const configPath = join(REPO_ROOT, ".codex", "config.toml");
  const config = readFileSync(configPath, "utf8");
  const rootInstructions = readFileSync(join(REPO_ROOT, "AGENTS.md"), "utf8");
  const compactRoot = rootInstructions.replace(/\s+/g, " ");

  it("sets only the supported fresh-session helper ceiling", () => {
    expect(config).toMatch(/^\[agents\]$/m);
    expect(config).toMatch(/^max_concurrent_threads_per_session = 2$/m);
    expect(config).not.toMatch(
      /default_subagent_(?:model|reasoning_effort)|approval|sandbox|danger|yolo/i,
    );
  });

  it("keeps the profile repository-scoped", () => {
    expect(relative(REPO_ROOT, configPath)).toBe(".codex/config.toml");
  });

  it("keeps the helper rule in the root", () => {
    expect(compactRoot).toContain(
      "Give a helper one bounded job and read its work before you rely on it.",
    );
  });
});

describe("what a session reads before its first edit", () => {
  // AGENTS.md loads by itself and names the rulings page; the pool page is
  // for a session with no brief.
  const reading = [
    "AGENTS.md",
    "docs/coordination/CURRENT-RULINGS.md",
    "docs/pool/START-A-BUILDER.md",
  ];

  it("keeps the guide to one page and the whole reading short", () => {
    const guide = instructions("AGENTS.md");
    expect(guide.split("\n").length).toBeLessThan(200);
    expect(tokens(guide)).toBeLessThan(2_500);
    const total = reading.reduce((sum, f) => sum + tokens(instructions(f)), 0);
    expect(total).toBeLessThan(8_000);
  });

  it("makes CLAUDE.md only the import of AGENTS.md", () => {
    // Owner, Nov 17: one guide for every tool.
    expect(instructions("CLAUDE.md")).toBe("@AGENTS.md\n");
  });

  it("sends every session to the rulings page, the pool page and the skills", () => {
    const guide = instructions("AGENTS.md");
    for (const path of [...reading.slice(1), ".agents/skills/"])
      expect(guide, path).toContain(path);
  });

  it("names only files and commands that exist", () => {
    for (const file of [
      "AGENTS.md",
      "docs/pool/START-A-BUILDER.md",
      ...readdirSync(join(REPO_ROOT, ".agents", "rules")).map(
        (name) => `.agents/rules/${name}`,
      ),
    ])
      namesOnlyWhatExists(file, instructions(file));
  });

  it("names no model, so a new one never makes the guide wrong", () => {
    expect(instructions("AGENTS.md")).not.toMatch(
      /\b(?:Opus|Sonnet|Haiku|Fable|GPT)\b/,
    );
  });
});

describe("the page of rulings in force", () => {
  const page = readFileSync(join(REPO_ROOT, RULINGS), "utf8");
  const log = readFileSync(
    join(REPO_ROOT, "docs", "coordination", "OWNER-DECISIONS.md"),
    "utf8",
  );

  it("quotes the owner word for word, on every line", () => {
    const rows = readRulings(page, log);
    expect(
      rows.filter((row) => row.now === null).map((row) => row.quote),
    ).toEqual([]);
    // Every rule above the open questions carries one cited quote.
    const rules = page
      .slice(0, page.indexOf("## Open"))
      .split("\n")
      .filter((line) => line.startsWith("- "));
    expect(rules.length).toBeGreaterThan(20);
    expect(
      rules.filter((line) => !/ "[^"]+" \([^()]+, line \d+\)$/.test(line)),
    ).toEqual([]);
  });

  it("stays short enough to read at the start of every session", () => {
    // About 4,000 tokens.
    expect(page.length).toBeLessThan(14_500);
  });

  it("puts a line number right after the log has moved", () => {
    const moved = `# New ruling\n\n\n${log}`;
    const fixed = withLines(page, moved);
    expect(fixed).not.toBe(page);
    expect(readRulings(fixed, moved).filter((r) => r.now !== r.line)).toEqual(
      [],
    );
  });
});
