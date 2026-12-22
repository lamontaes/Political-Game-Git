/**
 * One life files, campaigns and is counted: the headless check
 * (tests/golden-path/path-check.ts) plays the person who turned 18 to the end
 * of their race, and prints the one player id it played as. Only after that,
 * and only when that life reached no vote on a bill of its own, does it begin
 * a second life as a sitting member, and it says so. Run with
 *   node --max-old-space-size=8192 --import tsx tests/golden-path/one-life.node-test.ts
 * The place is the one the seed draws from all 56 (GOLDEN_PATH_SEED fixes it).
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

describe(`the golden path is one life (seed ${seed})`, () => {
  it("selects another person only for the second life, which it names", () => {
    const source = readFileSync("tests/golden-path/path-check.ts", "utf8");
    const selects = source.match(/player\.select\(/g) ?? [];
    assert.equal(selects.length, 2, "the player, then the second life");
    assert.match(source, /player\.select\(me\)/);
    const second = source.slice(source.indexOf("function secondLife()"));
    assert.match(second, /player\.select\(pick\.personId\)/);
    assert.match(second, /a second life, by Advanced's Play as/);
  });

  it("plays as one player id from the filing to the last step it reaches", () => {
    const run = spawnSync(
      process.execPath,
      [
        "--max-old-space-size=8192",
        "--import",
        "tsx",
        "tests/golden-path/path-check.ts",
      ],
      {
        env: { ...process.env, GOLDEN_PATH_SEED: seed },
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    const line = run.stdout
      .split("\n")
      .find((l) => l.startsWith("path-check:"));
    assert.ok(line, `seed ${seed}: ${run.stderr.slice(-400)}`);
    // The player never changes from the filing to the count.
    assert.match(
      line,
      /one life files, runs and is counted: person_\w+/,
      `seed ${seed}: ${line}`,
    );
    assert.doesNotMatch(line, /the player changed/, `seed ${seed}: ${line}`);
  });
});
