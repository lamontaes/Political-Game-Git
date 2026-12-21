import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { readRulings, RULINGS, withLines } from "./ruling-lines.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SKILL_ROOT = join(REPO_ROOT, ".agents", "skills");
const CLAUDE_SKILL_ROOT = join(REPO_ROOT, ".claude", "skills");

interface SkillContract {
  readonly name: string;
  readonly trigger: RegExp;
  readonly nontrigger: RegExp;
  readonly links: readonly string[];
  /** The heading under which the skill states where it stops. */
  readonly boundary?: RegExp;
}

/**
 * Skills whose descriptions must keep a discriminating trigger and nontrigger,
 * and whose directory holds only SKILL.md (they reuse repository tooling
 * instead of shipping their own).
 */
const contracts: readonly SkillContract[] = [
  {
    name: "civic-reports",
    trigger:
      /report, write-up or document meant for the owner: playtest and life reports/i,
    nontrigger: /not for player-visible game text, which is civic-prose/i,
    links: [
      "scripts/report-check/cli.mjs",
      "scripts/report-check/hook.mjs",
      ".claude/agents/civic-report-reviewer.md",
      "docs/writing/the-next-generation-rewrite.md",
    ],
  },
  {
    name: "asset-scene-admission",
    trigger:
      /environment intake, scene geometry, asset-bank disposition, or release review/i,
    nontrigger: /do not use to approve pixels without review/i,
    links: [
      "art/people-engine/v4/README.md",
      "art/people-rooms/mannequin-plates/README.md",
    ],
  },
];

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

describe("SKILL-OPS repository skills", () => {
  const names = skillNames(SKILL_ROOT);

  it("ships skills, each with valid frontmatter, a bounded description and a short body", () => {
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const text = skillText(name);
      const metadata = frontmatter(text);
      expect(metadata.name, name).toBe(name);
      expect(metadata.name, name).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(metadata.description.length, name).toBeGreaterThan(40);
      expect(metadata.description.length, name).toBeLessThanOrEqual(1024);
      expect(metadata.description, name).not.toMatch(/<[a-z]/i);
      expect(text.split("\n").length, name).toBeLessThan(500);
    }
  });

  it("mirrors every skill file byte for byte in the Claude root", () => {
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

  for (const contract of contracts) {
    it(`${contract.name} exposes a discriminating trigger and nontrigger`, () => {
      const metadata = frontmatter(skillText(contract.name));
      expect(metadata.name).toBe(contract.name);
      expect(metadata.description).toMatch(contract.trigger);
      expect(metadata.description).toMatch(contract.nontrigger);
      expect(metadata.description.length).toBeLessThan(520);
    });

    it(`${contract.name} links only existing repository interfaces`, () => {
      for (const link of contract.links) {
        expect(existsSync(join(REPO_ROOT, link)), link).toBe(true);
      }
      expect(skillText(contract.name)).toMatch(
        contract.boundary ?? /## Stop condition/,
      );
      expect(
        readdirSync(join(SKILL_ROOT, contract.name)).sort(),
        "entrypoint reuses implementation instead of adding a validator",
      ).toEqual(["SKILL.md"]);
    });
  }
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

  it("keeps the helper rules in the root and the reference", () => {
    const reference = readFileSync(
      join(REPO_ROOT, ".agents", "rules", "repository-reference.md"),
      "utf8",
    ).replace(/\s+/g, " ");
    expect(compactRoot).toContain(
      "Give a helper one bounded job and read its work before you rely on it.",
    );
    expect(reference).toContain("caps open helper threads at two per parent");
  });
});

/** About 3.6 characters a token in these files. */
const tokens = (text: string): number => Math.round(text.length / 3.6);
const instructions = (path: string): string =>
  readFileSync(join(REPO_ROOT, path), "utf8");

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
    const { scripts } = JSON.parse(instructions("package.json")) as {
      scripts: Record<string, string>;
    };
    for (const file of ["AGENTS.md", "docs/pool/START-A-BUILDER.md"]) {
      const text = instructions(file);
      for (const [, path] of text.matchAll(
        /`((?:\.agents|\.claude|docs|src|data|scripts|tests)\/[^`\s<]*|(?!SKILL)[A-Z]+\.md)`/g,
      ))
        expect(existsSync(join(REPO_ROOT, path)), `${file}: ${path}`).toBe(
          true,
        );
      for (const [, name] of text.matchAll(/npm run ([a-z][\w:-]*)/g))
        expect(scripts[name], `${file}: npm run ${name}`).toBeDefined();
    }
  });

  it("names no model, so a new one never makes the guide wrong", () => {
    expect(instructions("AGENTS.md")).not.toMatch(
      /\b(?:Opus|Sonnet|Haiku|Fable|GPT)\b/,
    );
  });
});

describe("SKILL-OPS1 civic prose correction", () => {
  const civic = skillText("civic-prose");
  const compactCivic = civic.replace(/\s+/g, " ");

  it("routes prose work while retaining brief-orientation boundaries", () => {
    const ownerContract = readFileSync(
      join(
        REPO_ROOT,
        ".agents",
        "skills",
        "civic-prose",
        "references",
        "owner-authoring-contract.md",
      ),
      "utf8",
    );
    const compactOwner = ownerContract.replace(/\s+/g, " ");
    expect(civic).toContain("references/owner-authoring-contract.md");
    expect(compactCivic).toContain(
      "A concise orientation is allowed when the screen does not already provide it",
    );
    expect(compactCivic).toContain("Do not repeat titles, recap needlessly");
    expect(ownerContract).toContain(
      "Orient briefly only when this moment needs it",
    );
    expect(compactOwner).toContain(
      "Use only packet-established facts, say it once",
    );
    expect(ownerContract).toContain(
      "No repetitive recap or invented exposition",
    );
  });

  it("resolves relocated markdown and contract paths from their new directories", () => {
    const relocated = [
      join(REPO_ROOT, ".agents", "rules", "repository-reference.md"),
      join(REPO_ROOT, ".agents", "skills", "civic-prose", "SKILL.md"),
      join(
        REPO_ROOT,
        ".agents",
        "skills",
        "civic-prose",
        "references",
        "owner-authoring-contract.md",
      ),
    ];
    const link = /\]\(([^)]+)\)/g;
    const localFile = /`([^`]+?\.(?:md|jsonl|ts))`/g;
    for (const file of relocated) {
      const text = readFileSync(file, "utf8");
      const dir = dirname(file);
      for (const match of text.matchAll(link)) {
        const target = match[1] ?? "";
        if (/^(https?:|mailto:|#)/.test(target)) continue;
        const pathOnly = target.split("#")[0] ?? target;
        expect(existsSync(join(dir, pathOnly)), `${file} -> ${target}`).toBe(
          true,
        );
      }
      for (const match of text.matchAll(localFile)) {
        const target = match[1] ?? "";
        const fromFile = join(dir, target);
        const fromRoot = join(REPO_ROOT, target);
        expect(
          existsSync(fromFile) || existsSync(fromRoot),
          `${file} -> ${target}`,
        ).toBe(true);
      }
    }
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
