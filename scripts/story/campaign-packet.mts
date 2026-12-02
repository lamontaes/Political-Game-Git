// Story Campaign played packet: composes each campaign scene through the one scene engine
// (composeSceneTalk, the fixture's facts) and prints the whole tree, every branch, so a writer
// can see where an ask ends. Usage: node --import tsx scripts/story/campaign-packet.mts [type-key ...]
import { composeSceneTalk, type TreeNode } from "../../src/director/scene-talk";
import * as fixture from "../../tests/support/scene-talk-fixture";

const out = (text: string) => process.stdout.write(`${text}\n`);
const KEYS = process.argv.slice(2).length
  ? process.argv.slice(2)
  : [
      "endorsement-ask",
      "donor-ask",
      "door-signature",
      "door-ask",
      "speech-afterward",
      "volunteer-offer",
      "cause-invite",
      "gathering-missing",
      "rally-word",
      "rally-opponent",
      "town-hall-question",
      "interview-invite",
      "debate-invite",
      "press-interview",
      "petition-short",
      "rival-word",
      "vote-sought",
    ];

let leaves = 0;
const depths: number[] = [];
function walk(node: TreeNode, indent: string, depth: number) {
  if (node.end) {
    leaves += 1;
    depths.push(depth);
  }
  for (const line of node.lines) out(`${indent}${line.role}: ${line.text}`);
  for (const reply of node.replies) {
    out(`${indent}> [${reply.line.move}] ${reply.line.text}`);
    if (reply.next) walk(reply.next, `${indent}    `, depth + 1);
  }
  if (node.end?.close)
    out(`${indent}  (close, ${node.end.outcome}) ${node.end.close.text}`);
  else if (node.end) out(`${indent}  (ends: ${node.end.outcome})`);
}

// A key may carry fact edits after colons: "town-hall-question:host-opposed:-protest" adds a fact
// and removes another from the fixture's facts, so a scene is played the way its record sets it.
for (const spec of KEYS) {
  const [key, ...edits] = spec.split(":");
  const facts = { ...fixture.facts };
  for (const edit of edits) {
    if (edit.startsWith("-")) delete facts[edit.slice(1)];
    else if (edit.includes("="))
      facts[edit.slice(0, edit.indexOf("="))] = fixture.fact(
        edit.slice(edit.indexOf("=") + 1),
      );
    else facts[edit] = fixture.fact("yes");
  }
  const type = fixture.types.find((row) => row.key === key);
  if (!type) {
    out(`\n## ${key}: no such type`);
    continue;
  }
  for (const [index, asker] of fixture.adults.slice(1, 3).entries()) {
    leaves = 0;
    depths.length = 0;
    const result = composeSceneTalk(
      fixture.core,
      fixture.director,
      { askerId: asker.id, askedId: fixture.askedId },
      type,
      facts,
      index ? { standing: { lean: -0.2, favor: 0.3 } } : {},
      fixture.HELD,
    );
    out(`\n## ${spec} (${type.purpose}) asker ${index + 1}`);
    if (result.kind !== "composed") {
      out(`  NOT COMPOSED: ${JSON.stringify(result).slice(0, 200)}`);
      continue;
    }
    const talk = result.talk;
    for (const line of talk.narration) out(`  narrator: ${line.text}`);
    if (talk.open) out(`  ${talk.open.role}: ${talk.open.text}`);
    out(`  ${talk.state.role}: ${talk.state.text}`);
    walk(talk.tree, "  ", 0);
    if (talk.gaps.length) out(`  GAPS: ${talk.gaps.join(" | ")}`);
    out(
      `  [${leaves} paths; player replies per path: min ${Math.min(...depths)}, max ${Math.max(...depths)}, mean ${(depths.reduce((a, b) => a + b, 0) / Math.max(depths.length, 1)).toFixed(1)}]`,
    );
  }
}
