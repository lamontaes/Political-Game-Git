// Story Campaign variety check: composes one scene type with fixture facts across many askers and several real {issue} fills
// and prints which of the bank's pieces ever play (by key), so a line that can never play is found. Usage:
// node --import tsx scripts/story/campaign-variety.mts <type-key> <purpose> <fact> ...
import { composeSceneTalk, type TreeNode } from "../../src/director/scene-talk";
import * as fixture from "../../tests/support/scene-talk-fixture";
import bank from "../../data/english/parts/scene-talk.json" with { type: "json" };

const [typeKey, purpose, ...raw] = process.argv.slice(2);
const edits = raw.flatMap((spec) => spec.split(":"));
const type = fixture.types.find((row) => row.key === typeKey)!;
const FILLS = [
  "rents",
  "bus fares",
  "the gas tax",
  "Medicaid",
  "right-to-work",
  "a higher minimum wage",
];
const used = new Set<string>();
const openers = new Map<string, number>();
const textToKey = new Map<string, string[]>();
for (const part of bank.parts as {
  key: string;
  text: string;
  uses: { purpose?: string }[];
}[])
  if (part.uses.some((use) => use.purpose === purpose))
    textToKey.set(part.key, [part.text]);
function walk(node: TreeNode) {
  for (const line of node.lines) for (const k of line.parts) used.add(k);
  for (const reply of node.replies) {
    for (const k of reply.line.parts) used.add(k);
    if (reply.next) walk(reply.next);
  }
  if (node.end?.close) for (const k of node.end.close.parts) used.add(k);
}
let composed = 0;
for (const fill of FILLS)
  for (const asker of fixture.adults.slice(1, 9)) {
    const facts = { ...fixture.facts };
    for (const edit of edits) {
      if (edit.startsWith("-")) delete facts[edit.slice(1)];
      else if (edit.includes("="))
        facts[edit.slice(0, edit.indexOf("="))] = fixture.fact(
          edit.slice(edit.indexOf("=") + 1),
        );
      else facts[edit] = fixture.fact("yes");
    }
    if (!edits.some((e) => e.startsWith("about=")))
      facts.issue = fixture.fact(fill);
    for (const standing of [{}, { standing: { lean: -0.2, favor: 0.3 } }]) {
      const result = composeSceneTalk(
        fixture.core,
        fixture.director,
        { askerId: asker.id, askedId: fixture.askedId },
        type,
        facts,
        standing,
        fixture.HELD,
      );
      if (result.kind !== "composed") continue;
      composed += 1;
      const talk = result.talk;
      for (const k of talk.state.parts) used.add(k);
      if (talk.open) for (const k of talk.open.parts) used.add(k);
      for (const line of talk.narration)
        for (const k of line.parts) used.add(k);
      openers.set(talk.state.text, (openers.get(talk.state.text) ?? 0) + 1);
      walk(talk.tree);
    }
  }
const mine = [...textToKey.keys()].filter((k) =>
  (bank.parts as { key: string; author?: string }[])
    .find((p) => p.key === k)
    ?.author?.startsWith("Story Campaign"),
);
const factKeys = new Set(
  Object.keys(fixture.facts)
    .filter((k) => !edits.includes(`-${k}`))
    .concat(
      edits.filter((e) => !e.startsWith("-")).map((e) => e.split("=")[0]!),
    ),
);
const fits = (key: string) => {
  const use = (
    bank.parts as {
      key: string;
      uses: { requiresFacts?: string[]; excludesFacts?: string[] }[];
    }[]
  ).find((p) => p.key === key)!.uses[0]!;
  return (
    (use.requiresFacts ?? []).every((f) => factKeys.has(f)) &&
    !(use.excludesFacts ?? []).some((f) => factKeys.has(f))
  );
};
const never = mine.filter((k) => fits(k) && !used.has(k));
process.stdout.write(
  `composed ${composed} scenes; ${mine.filter(fits).length} Story Campaign pieces fit these facts for ${purpose}; ${mine.filter((k) => fits(k) && used.has(k)).length} play, ${never.length} never played\n`,
);
for (const [text, n] of openers)
  process.stdout.write(`  opener x${n}: ${text}\n`);
for (const k of never) process.stdout.write(`  NEVER: ${k}\n`);
