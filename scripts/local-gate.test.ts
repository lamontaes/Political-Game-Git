import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain JavaScript, so the gate starts without a loader
import * as gate from "./local-gate.mjs";

const at = {
  base: "b",
  main: "m",
  head: "h",
  out: "/tmp/gate",
  replay: "town",
  read: (file: string) =>
    file.includes("node") ? 'import test from "node:test";' : "",
};
const plan = (...rows: [string, string][]) =>
  gate.planSteps(
    rows.map(([status, path]) => ({ status, path })),
    at,
  ) as { id: string; command?: string[]; problem?: string }[];
const ids = (...rows: [string, string][]) => plan(...rows).map((s) => s.id);

describe("which steps a change needs", () => {
  it("opens a new life for any file a player runs, and not for docs, tests or tools", () => {
    for (const file of [
      "src/core2/life.ts",
      "src/bench/play.css",
      "data/english/outlines.json",
      "public/a.svg",
      "package.json",
      "somewhere-new/a.ts",
    ])
      expect(ids(["M", file]), file).toContain("new-life");
    expect(ids(["D", "src/core2/life.ts"])).toContain("new-life");
    for (const file of ["docs/a.md", "tests/a.test.ts", "scripts/a.ts"])
      expect(ids(["M", file]), file).not.toContain("new-life");
  });

  it("runs the guards and the release note for every change", () => {
    for (const file of ["docs/a.md", "src/a.ts", "scripts/a.mjs"])
      expect(ids(["M", file])).toEqual(
        expect.arrayContaining(["guards", "release-note"]),
      );
  });

  it("never hands a tool an empty list when a change only deletes", () => {
    const steps = ids(["D", "src/a.ts"], ["D", "tests/a.test.ts"]);
    expect(steps).toContain("types");
    for (const id of ["formatting", "lint", "changed-tests"])
      expect(steps).not.toContain(id);
  });

  it("gives each changed test file to the runner it imports, whatever its name", () => {
    const steps = plan(
      ["M", "tests/a.test.ts"],
      ["M", "scripts/b.test.mjs"],
      ["M", "scripts/node-c.test.mjs"],
      ["M", "tests/d.node-test.ts"],
    );
    const command = (id: string) => steps.find((s) => s.id === id)?.command;
    expect(command("changed-tests")).toEqual(
      expect.arrayContaining(["tests/a.test.ts", "scripts/b.test.mjs"]),
    );
    expect(command("changed-node-tests")?.slice(-2)).toEqual([
      "scripts/node-c.test.mjs",
      "tests/d.node-test.ts",
    ]);
    // The files the rule was wrong about when it went by name.
    const real = (file: string) => gate.isNodeTest(readFileSync(file, "utf8"));
    expect(real("scripts/storage/storage-guard.test.mjs")).toBe(false);
    expect(real("scripts/secrets/scan-tracked-secrets.test.mjs")).toBe(true);
  });

  it("names a changed browser check it cannot run", () => {
    const step = plan(["M", "tests/src/bench/a.browser.mjs"]).find(
      (s) => s.id === "changed-screen-checks",
    );
    expect(step?.problem).toContain("tests/src/bench/a.browser.mjs");
  });

  it("reads git's list with odd names whole", () => {
    expect(gate.readChanges("M\0a b.ts\0D\0c.ts\0")).toEqual([
      { status: "M", path: "a b.ts" },
      { status: "D", path: "c.ts" },
    ]);
  });
});

describe("what a finished step means", () => {
  const step = { files: ["tests/a.test.ts", "tests/b.test.ts"] };
  const row = (file: string, statuses: string[]) => ({
    name: join(resolve("."), file),
    status: "passed",
    assertionResults: statuses.map((status) => ({ status })),
  });

  it("calls a kill or a missing command a step that did not run", () => {
    for (const [code, signal] of [
      [137, null],
      [127, null],
      [null, "SIGKILL"],
    ])
      expect(gate.readResult({}, code, signal, null).status).toBe(
        "DID NOT RUN",
      );
    expect(gate.readResult({}, 0, null, null, true).status).toBe("DID NOT RUN");
    expect(gate.readResult({}, 1, null, null).status).toBe("FAILED");
    expect(gate.readResult({}, 0, null, null).status).toBe("PASSED");
  });

  it("refuses a green run that left a listed test file out, or skipped all of one", () => {
    const a = row("tests/a.test.ts", ["passed"]);
    const read = (...rows: unknown[]) =>
      gate.readResult(step, 0, null, { testResults: rows });
    expect(read(a).note).toContain("tests/b.test.ts");
    expect(read(a).status).toBe("DID NOT RUN");
    expect(read(a, row("tests/b.test.ts", ["skipped"])).status).toBe(
      "DID NOT RUN",
    );
    expect(read(a, row("tests/b.test.ts", ["passed"])).status).toBe("PASSED");
    expect(gate.readResult(step, 0, null, null).status).toBe("DID NOT RUN");
  });
});

describe("the answer", () => {
  const facts = {
    head: "f".repeat(40),
    main: "m",
    behind: 0,
    seconds: 9,
    replay: "",
  };
  const passed = { name: "lint", status: "PASSED" };

  it("says yes only when every step passed, with the whole commit", () => {
    const line = gate.verdict([passed], facts);
    expect(line).toContain(`GATE YES ${"f".repeat(40)}`);
    expect(line).toContain("1 of 1 steps passed");
    expect(gate.exitCode([passed])).toBe(0);
  });

  it("says how far the branch is behind main", () => {
    expect(gate.verdict([passed], { ...facts, behind: 3 })).toContain(
      "3 commit(s) behind main m",
    );
  });

  it("says no and names the step that failed or did not run", () => {
    const failed = { name: "types", status: "FAILED" };
    const unrun = { name: "guards", status: "DID NOT RUN" };
    expect(gate.verdict([passed, failed], facts)).toMatch(
      /^GATE NO .*types FAILED$/,
    );
    expect(gate.verdict([passed, unrun], facts)).toMatch(
      /^GATE NO .*guards DID NOT RUN$/,
    );
    expect(gate.exitCode([passed, failed])).toBe(1);
    expect(gate.exitCode([passed, failed, unrun])).toBe(3);
    expect(gate.verdict([], facts)).toMatch(/^GATE NO /);
    expect(gate.exitCode([])).toBe(3);
  });
});
