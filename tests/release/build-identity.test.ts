/**
 * The build stamp names the tree that was checked out, and no game file
 * hard-codes the release number: the version has one source, package.json,
 * read through build-time substitution.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveBuildIdentity } from "../../scripts/release/build-identity.js";

/** `git grep` exits 1 when it finds nothing, which here is the passing case. */
function gitGrep(args: readonly string[]): string {
  try {
    return execFileSync("git", ["grep", ...args], {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

const packageVersion = (
  JSON.parse(readFileSync("package.json", "utf8")) as { version: string }
).version;

describe("no second version literal", () => {
  it("no player-facing source file hard-codes the release number", () => {
    const hits = gitGrep([
      "-n",
      "-E",
      `["'\`]v?${packageVersion.replace(/\./g, "\\.")}["'\`]`,
      "--",
      "src",
    ]);
    expect(hits).toBe("");
  });
});

describe("which revision gets stamped", { timeout: 30_000 }, () => {
  it("is the checked-out tree, not a synthetic merge commit the environment names", () => {
    // On a pull request GITHUB_SHA names a merge commit that is not the tree the
    // job checked out. Stamping it would name a revision nobody built.
    const previous = process.env.GITHUB_SHA;
    process.env.GITHUB_SHA = "f".repeat(40);
    try {
      expect(resolveBuildIdentity(process.cwd()).revision).toBe(
        execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      );
    } finally {
      if (previous === undefined) delete process.env.GITHUB_SHA;
      else process.env.GITHUB_SHA = previous;
    }
  });
});
