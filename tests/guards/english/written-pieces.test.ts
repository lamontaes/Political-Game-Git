import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { editedByHand } from "../../../scripts/words/ship-written.mjs";
import rules from "../../../src/director/data/scene-talk-rules.json" with { type: "json" };
import {
  filled,
  WRITTEN_SCENES,
  WRITTEN_SPEECHES,
  type WrittenScene,
  type WrittenSpeech,
} from "../../../src/english/written-pieces";
import {
  hasCheck,
  unaskedChecks,
} from "../../../src/director/written/conditions";
import { stagingOf } from "../../../src/director/written/stage";
import { castingFaults } from "../../../src/director/written/talk";

/**
 * Story's written speeches and scenes, held to what the game can play: every
 * condition has a check, every line can be said, every box is reached. A fault
 * names the file and the sentence, so nothing is skipped and nothing is taken
 * as true.
 */
const SAID = {
  he: "he",
  He: "He",
  him: "him",
  his: "his",
  His: "His",
  player: "Casey Marsh",
  spelled: "M, A, R, S, H",
};

function speechFaults(speech: WrittenSpeech): string[] {
  const asked = [
    ...speech.needs,
    ...speech.boxes.flatMap((box) => (box.swaps ?? []).map((row) => row.when)),
    ...Object.values(speech.heard).flatMap((lines) =>
      lines.flatMap((line) => (typeof line === "string" ? [] : [line.when])),
    ),
  ];
  return [
    ...asked
      .filter((row) => !hasCheck(row))
      .map((row) => `${speech.id}: nothing checks "${row}"`),
    ...speech.boxes
      .flatMap((box) => [box.text, ...(box.swaps ?? []).map((row) => row.text)])
      .filter((text) => /\{/.test(text))
      .map((text) => `${speech.id}: nothing fills "${text}"`),
    ...(speech.boxes.some((box) => box.text.includes(speech.quote))
      ? []
      : [`${speech.id}: no box says "${speech.quote}"`]),
  ];
}

function sceneFaults(scene: WrittenScene): string[] {
  const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
  const at = (text: string) => `${scene.id}: ${text}`;
  const lines = scene.nodes.flatMap((node) => [
    node,
    ...(node.replies ?? []),
    ...(node.end ? [{ text: node.end, heard: undefined }] : []),
  ]);
  const seen = new Set<string>();
  const walk = (id: string): void => {
    const node = nodes.get(id);
    if (!node || seen.has(id)) return;
    seen.add(id);
    for (const row of [node, ...(node.replies ?? [])])
      if (row.next) walk(row.next);
  };
  walk(scene.start);
  const faults = [
    ...castingFaults(scene),
    ...scene.needs
      .filter((row) => !hasCheck(row))
      .map((row) => at(`nothing checks "${row}"`)),
    ...scene.nodes
      .flatMap((node) => node.replies ?? [])
      .flatMap((row) => [row.when, row.lie])
      .filter((row) => row && !hasCheck(row))
      .map((row) => at(`nothing checks "${row}"`)),
    ...scene.nodes
      .filter(
        (node) => (node.replies?.length ?? 0) > rules.tree.maxReplies.value,
      )
      .map((node) =>
        at(
          `${node.id} offers ${node.replies!.length} replies, over ${rules.tree.maxReplies.value}`,
        ),
      ),
    ...scene.nodes
      .filter((node) => !seen.has(node.id))
      .map((node) => at(`nothing leads to "${node.text}"`)),
    ...scene.nodes
      .filter((node) => !node.next && !node.replies?.length && !node.end)
      .map((node) => at(`${node.id} stops with nothing after it`)),
    ...WRITTEN_SPEECHES.flatMap((speech) =>
      lines.flatMap((row) =>
        row.heard !== undefined &&
        typeof speech.heard[row.heard]?.[
          ("version" in row ? (row.version ?? 1) : 1) - 1
        ] !== "string"
          ? [at(`${speech.id} has no plain line for "${row.heard}"`)]
          : [],
      ),
    ),
  ];
  for (const row of lines)
    if (row.text !== undefined)
      try {
        filled(row.text, SAID);
      } catch (error) {
        faults.push(at((error as Error).message));
      }
  try {
    stagingOf(scene.id);
  } catch (error) {
    faults.push((error as Error).message);
  }
  return faults;
}

describe("the written speeches and scenes", () => {
  it("can all be played as written", () => {
    expect(WRITTEN_SPEECHES.flatMap(speechFaults)).toEqual([]);
    expect(WRITTEN_SCENES.flatMap(sceneFaults)).toEqual([]);
    expect(unaskedChecks()).toEqual([]);
  });

  it("are the files Story wrote, unedited here, and every shipped file is read", async () => {
    expect(await editedByHand()).toEqual([]);
    const shipped = (folder: string) =>
      readdirSync(
        path.resolve(
          import.meta.dirname,
          "../../../data/english/written",
          folder,
        ),
      )
        .map((name) => name.replace(/\.json$/, ""))
        .sort();
    expect(WRITTEN_SPEECHES.map((row) => row.id).sort()).toEqual(
      shipped("speeches"),
    );
    expect(WRITTEN_SCENES.map((row) => row.id).sort()).toEqual(
      shipped("scenes"),
    );
  });

  it("name the file and the sentence when one can't be played", () => {
    const [scene] = WRITTEN_SCENES;
    const [speech] = WRITTEN_SPEECHES;
    const [first, ...rest] = scene!.nodes;
    const reply = { text: "Yes.", next: first!.id };
    expect(
      sceneFaults({ ...scene!, needs: [...scene!.needs, "It rained"] }),
    ).toEqual([`${scene!.id}: nothing checks "It rained"`]);
    expect(speechFaults({ ...speech!, needs: ["The war is over"] })).toEqual([
      `${speech!.id}: nothing checks "The war is over"`,
    ]);
    expect(
      sceneFaults({
        ...scene!,
        nodes: scene!.nodes.map((node) =>
          node.replies
            ? { ...node, replies: [...node.replies, ...Array(6).fill(reply)] }
            : node,
        ),
      }).filter((row) => row.includes("over 5")).length,
    ).toBe(scene!.nodes.filter((node) => node.replies).length);
    expect(
      sceneFaults({
        ...scene!,
        nodes: [
          { ...first!, text: "It's {day}." } as typeof first & object,
          ...rest,
        ],
      }),
    ).toEqual([`${scene!.id}: Nothing says {day} in: It's {day}.`]);
    expect(
      sceneFaults({
        ...scene!,
        people: scene!.people.map((row) => ({ ...row, role: "a dog" })),
      }),
    ).toEqual(scene!.people.map(() => `${scene!.id}: nothing casts "a dog"`));
  });
});
