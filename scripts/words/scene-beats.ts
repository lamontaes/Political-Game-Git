/**
 * The writers' view of the web inside a scene (purpose-arcs.json `beats`):
 * a purpose's whole tree as composed, each beat marked where it opens, and
 * the beats the asker could open but no line words yet (the beat gaps), so a
 * writer sees exactly which `continue` line to write and after which reply.
 *
 *   node --import tsx scripts/words/scene-beats.ts ask-to-run      one purpose's tree and gaps
 *   node --import tsx scripts/words/scene-beats.ts --gaps          every purpose's beat gaps
 *   node --import tsx scripts/words/scene-beats.ts ask-to-run --held   with held lines too
 *
 * The scene is composed in the scene-talk tests' drawn world (tests/support/
 * scene-talk-fixture.ts; GOLDEN_PATH_SEED and GOLDEN_PATH_PLACE_KEY draw
 * another), from the bank as play says it.
 */
import {
  beatsAllowed,
  composeSceneTalk,
  type SceneTalk,
  type SceneTalkLine,
  type TreeNode,
} from "../../src/director/scene-talk";
import {
  askedId,
  askerId,
  core,
  director,
  facts,
  talkTypes,
} from "../../tests/support/scene-talk-fixture";

const args = process.argv.slice(2);
const held = args.includes("--held");
const gapsOnly = args.includes("--gaps");
const wanted = args.find((arg) => !arg.startsWith("--"));

function compose(
  type: ReturnType<typeof talkTypes>[number],
): SceneTalk | string {
  const result = composeSceneTalk(
    core,
    director,
    { askerId, askedId },
    type,
    facts,
    {},
    held ? { includeHeld: true } : {},
  );
  return result.kind === "composed" ? result.talk : result.reason;
}

const say = (line: SceneTalkLine) =>
  `${line.role === "narrator" ? "(narrator)" : line.role === "asker" ? "THEM" : "YOU"} [${line.step}/${line.move}${line.after ? ` after ${line.after}` : ""}] ${line.text}`;

function print(node: TreeNode, depth: number): void {
  const pad = "  ".repeat(depth);
  for (const line of node.lines) console.log(`${pad}${say(line)}`);
  if (node.beat)
    console.log(
      `${pad}  ^ beat "${node.beat.move}" (the purpose settled on ${node.beat.settledReply})`,
    );
  for (const reply of node.replies) {
    console.log(`${pad}- ${say(reply.line)}`);
    if (reply.next) print(reply.next, depth + 1);
    else console.log(`${pad}  (pruned past the node bound)`);
  }
  if (node.end) {
    if (node.end.close) console.log(`${pad}${say(node.end.close)}`);
    const ending = node.end.ending;
    console.log(
      `${pad}= ${node.end.outcome}${ending ? `: ${ending.label} (keeps ${ending.keeps}${ending.beat ? `; leaves ${ending.beat.leaves}, ${ending.beat.taken ? "taken" : "turned down"}` : ""})` : ""}`,
    );
  }
}

for (const type of talkTypes()) {
  const purpose = type.purpose!;
  if (wanted && purpose !== wanted) continue;
  const talk = compose(type);
  if (typeof talk === "string") {
    console.log(`${purpose}: skipped (${talk})`);
    continue;
  }
  if (gapsOnly) {
    if (talk.beatGaps.length)
      console.log(`${purpose}: ${talk.beatGaps.join("; ")}`);
    continue;
  }
  console.log(
    `${purpose} (${type.key}): ${talk.nodes} nodes, ${talk.depth} turns deep, up to ${beatsAllowed(type.family ?? purpose)} beats`,
  );
  for (const line of [
    ...talk.narration,
    ...(talk.open ? [talk.open] : []),
    ...talk.intro,
    talk.state,
  ])
    console.log(say(line));
  print(talk.tree, 0);
  console.log(
    `beat gaps: ${talk.beatGaps.length ? `\n  ${talk.beatGaps.join("\n  ")}` : "none"}`,
  );
  // A beat's missing replies and answers inside it are the scene's own gaps.
  console.log(
    `other gaps: ${talk.gaps.length ? `\n  ${talk.gaps.join("\n  ")}` : "none"}`,
  );
}
