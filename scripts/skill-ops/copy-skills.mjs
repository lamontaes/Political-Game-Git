/* global console */
/**
 * Writes .claude/skills from .agents/skills. Claude Code loads skills only
 * from .claude/skills; Codex and Cursor read .agents/skills. Edit the
 * .agents copy, then run this. A link between the two folders would check out
 * as a text file on Windows, so they are two real folders and
 * skill-ops.test.ts fails when they differ.
 *
 *   node scripts/skill-ops/copy-skills.mjs
 */
import { cpSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const from = path.join(ROOT, ".agents", "skills");
const to = path.join(ROOT, ".claude", "skills");

rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log("Copied .agents/skills to .claude/skills.");
