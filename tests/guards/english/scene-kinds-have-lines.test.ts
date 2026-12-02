import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { composeSceneTalk } from "../../../src/director/scene-talk";
import { variantFamilies } from "../../../src/director/arc-variant";
import situationFile from "../../../src/director/data/situation-types.json" with { type: "json" };
import sceneBank from "../../../data/english/parts/scene-talk.json" with { type: "json" };
import {
  askedId,
  askerId,
  core,
  director,
  facts,
  HELD,
  seed,
  types,
} from "../../support/scene-talk-fixture";

/**
 * Which way the guard runs (Story lead, Dec 2; the Story lead and the CTO pick):
 *   "strict"   fails for every scene kind that can fire and has no lines.
 *   "shrinking" fails only for a kind that is empty and not in
 *              scene-kinds-without-lines-baseline.json, or a listed kind that
 *              now has lines, so the list only shrinks.
 */
const MODE: "strict" | "shrinking" = "strict";

/**
 * A scene kind is a situation type with a purpose. It can fire when one of its
 * causes has a match and is not waiting on a producer. It has lines when the
 * composer, given the shared fixture's facts, words it. A skip that says no
 * line can be worded means the bank holds nothing the composer can use; where
 * the bank also holds no piece for the kind's purpose (or its variants), the
 * kind is certainly empty. A skip with pieces in the bank is fixture-thin: the
 * fixture lacks a fact, and the guard only reports it.
 */
const NO_LINE = /can be worded|cannot be worded|no unused (?:open|narration)/;

interface Cause {
  match?: object;
  awaitingProducer?: string;
}
interface Part {
  uses?: { purpose?: string }[];
}

const baselineFile = path.join(
  import.meta.dirname,
  "scene-kinds-without-lines-baseline.json",
);

const canFire = (causes: readonly Cause[]) =>
  causes.some((cause) => cause.match && !cause.awaitingProducer);

/** Purposes whose lines serve a kind: its own, and each variant of its family. */
const servedBy = (purpose: string): Set<string> => {
  const own = new Set([purpose]);
  for (const [variant, family] of Object.entries(variantFamilies()))
    if (family === purpose) own.add(variant);
  return own;
};

const piecesFor = (purpose: string): number => {
  const names = servedBy(purpose);
  const base = (use: string) => use.split(".")[0]!;
  return (sceneBank as unknown as { parts: Part[] }).parts.filter((part) =>
    part.uses?.some(
      (use) =>
        use.purpose !== undefined &&
        (names.has(use.purpose) || names.has(base(use.purpose))),
    ),
  ).length;
};

interface Finding {
  key: string;
  purpose: string;
  pieces: number;
  reason: string;
}

function findKinds() {
  const empty: Finding[] = [];
  const fixtureThin: Finding[] = [];
  const otherSkips: Finding[] = [];
  const seen = new Set<string>();
  for (const type of types) {
    if (seen.has(type.key)) continue;
    seen.add(type.key);
    const raw = (
      situationFile as unknown as {
        types: { key: string; causes: Cause[] }[];
      }
    ).types.filter((row) => row.key === type.key);
    if (!raw.some((row) => canFire(row.causes))) continue;
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      facts,
      {},
      HELD,
    );
    if (result.kind === "composed") continue;
    const finding = {
      key: type.key,
      purpose: type.purpose,
      pieces: piecesFor(type.purpose),
      reason: result.reason,
    };
    if (!NO_LINE.test(result.reason)) otherSkips.push(finding);
    else if (finding.pieces === 0) empty.push(finding);
    else fixtureThin.push(finding);
  }
  return { empty, fixtureThin, otherSkips };
}

const describeAll = (rows: Finding[]) =>
  rows
    .map(
      (row) =>
        `  ${row.key} (${row.purpose}, ${row.pieces} pieces): ${row.reason}`,
    )
    .join("\n");

describe(`every scene kind that can fire has lines (seed ${seed})`, () => {
  it(
    MODE === "strict"
      ? "has no kind that can fire and has no lines in the bank"
      : "has no kind that can fire, has no lines and is not on the baseline",
    () => {
      const { empty, fixtureThin, otherSkips } = findKinds();
      const info = [
        `fixture-thin (pieces in the bank, the fixture could not word them; not failed): ${fixtureThin.length}`,
        describeAll(fixtureThin),
        `skipped for another reason (not failed): ${otherSkips.length}`,
        describeAll(otherSkips),
      ].join("\n");
      if (MODE === "strict") {
        expect(
          empty.map((row) => row.key),
          `Scene kinds that can fire have no lines. Write lines for them, or mark their causes awaitingProducer:\n${describeAll(empty)}\n${info}`,
        ).toEqual([]);
        return;
      }
      const listed = new Set<string>(
        (JSON.parse(readFileSync(baselineFile, "utf8")) as { kinds: string[] })
          .kinds,
      );
      const now = new Set(empty.map((row) => row.key));
      const added = [...now].filter((key) => !listed.has(key));
      const gained = [...listed].filter((key) => !now.has(key));
      expect(
        added,
        `Kinds with no lines that are not on the baseline:\n${describeAll(empty.filter((row) => added.includes(row.key)))}`,
      ).toEqual([]);
      expect(
        gained,
        "Kinds on the baseline that now have lines: remove them from scene-kinds-without-lines-baseline.json",
      ).toEqual([]);
    },
    120_000,
  );
});
