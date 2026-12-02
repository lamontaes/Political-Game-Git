/**
 * The web inside a scene (purpose-arcs.json `beats`; owner, Dec 1: "the
 * 3-word answers and the nothing and the no, like the scenes aren't alive";
 * "it needs to be like a real game, like a web or like a tree with a ton of
 * decisions"). Where a reply settles the purpose, the asker opens a next beat
 * (a condition after a yes, a reason after a no) while the scene's stakes
 * allow one; the purpose's ending is still read from the reply that settled
 * it, and what the last beat left goes on the ending. With no beat line the
 * scene closes as before and the beat is listed for the writers.
 *
 * The beat lines here are the test's own, written in our words for the
 * engine; the bank's lines are the Story writers'.
 */
import { describe, expect, it } from "vitest";
import { addDays } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { applyCoreEvent } from "../../../src/core2/state";
import { relationFacts } from "../../../src/director/relation-facts";
import bank from "../../../data/english/parts/scene-talk.json" with { type: "json" };
import {
  beatsAllowed,
  composeSceneTalk,
  type SceneTalk,
  type TreeNode,
} from "../../../src/director/scene-talk";
import type { BankPart } from "../../../src/english/scene-talk-words";
import {
  askedId,
  askerId,
  core,
  director,
  facts,
  HELD,
  types,
} from "../../support/scene-talk-fixture";

const PURPOSE = "ask-to-run";
const type = types.find((row) => row.purpose === PURPOSE)!;
const key = type.tag?.key ?? type.key;

const use = (
  step: string,
  move: string,
  role: "asker" | "asked",
  after?: string,
) => ({
  subject: "scene",
  step,
  move,
  role,
  purpose: PURPOSE,
  key,
  ...(after ? { after } : {}),
});
const part = (
  name: string,
  text: string,
  uses: ReturnType<typeof use>[],
): BankPart => ({ key: `beat-test.${name}`, text, uses });

/** A condition after a yes and a reason after a no, with replies to each and the asker's answers. */
const BEAT_PARTS: BankPart[] = [
  part(
    "condition",
    "One thing before you sign anything: we'd want you at every meeting in {place} until filing closes.",
    [use("continue", "condition", "asker", "agree")],
  ),
  part(
    "reason",
    "I asked you because people in {place} still talk about how you stood up at the hearing.",
    [use("continue", "reason", "asker", "decline")],
  ),
  part(
    "condition-agree",
    "Every meeting in {place}, then. I can give you that much.",
    [use("reply", "agree", "asked", "condition")],
  ),
  part(
    "condition-bargain",
    "Every other meeting in {place}, and the ones that matter. That's what I can do.",
    [use("reply", "bargain", "asked", "condition")],
  ),
  part(
    "condition-decline",
    "Then I can't promise you that, not with work as it is in {place}.",
    [use("reply", "decline", "asked", "condition")],
  ),
  part("reason-ask", "Who in {place} still talks about that hearing?", [
    use("reply", "ask", "asked", "reason"),
  ]),
  part(
    "reason-accept",
    "That was a long time ago in {place}, but it's kind of you to say.",
    [use("reply", "accept", "asked", "reason")],
  ),
  part(
    "bargain-accept",
    "The ones that matter in {place} will do. I'll tell the others.",
    [use("follow", "accept", "asker", "bargain")],
  ),
  part(
    "reason-answer",
    "The people who were in that room in {place}, and more than you'd think.",
    [use("follow", "answer", "asker", "ask")],
  ),
];

const bankParts = (bank as unknown as { parts: BankPart[] }).parts;

function compose(parts?: readonly BankPart[]): SceneTalk {
  const result = composeSceneTalk(
    core,
    director,
    { askerId, askedId },
    type,
    facts,
    {},
    parts ? { ...HELD, parts } : HELD,
  );
  if (result.kind !== "composed") throw new Error(result.reason);
  return result.talk;
}

/** Every path through the tree to an end, as the beats opened on it and the end it reaches. */
function paths(
  node: TreeNode,
  beats: string[] = [],
): { beats: string[]; end: NonNullable<TreeNode["end"]> }[] {
  const here = node.beat ? [...beats, node.beat.move] : beats;
  const below = node.replies.flatMap((reply) =>
    reply.next ? paths(reply.next, here) : [],
  );
  return node.end ? [{ beats: here, end: node.end }, ...below] : below;
}

/** The node a root reply of this move leads to. */
function after(talk: SceneTalk, move: string): TreeNode {
  const reply = talk.tree.replies.find((row) => row.line.move === move);
  if (!reply?.next) throw new Error(`no ${move} reply at the root`);
  return reply.next;
}

/** The first node at or under this one where a beat opened. */
function firstBeat(node: TreeNode): TreeNode | undefined {
  if (node.beat) return node;
  for (const reply of node.replies)
    if (reply.next) {
      const found = firstBeat(reply.next);
      if (found) return found;
    }
  return undefined;
}

describe("the web inside a scene", () => {
  it("a scene of the road to office may open more beats than an everyday one", () => {
    expect(beatsAllowed(PURPOSE)).toBeGreaterThan(beatsAllowed("introduction"));
  });

  it("with no beat line the scene closes as before, and each beat it could open is listed for the writers", () => {
    const talk = compose();
    expect(paths(talk.tree).every((row) => row.beats.length === 0)).toBe(true);
    expect(talk.beatGaps).toContain(`${PURPOSE}/beat/condition after agree`);
    // The beat gaps are the writers' list, apart from the scene's own gaps.
    expect(talk.gaps.some((row) => row.includes("/beat/"))).toBe(false);
  });

  it("a yes opens a condition the player answers, and the purpose's ending still reads the yes", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    const beat = firstBeat(after(talk, "agree"));
    expect(beat?.beat).toMatchObject({
      move: "condition",
      settledReply: "agree",
    });
    // The asker's answer to the yes, then the condition, in that order.
    expect(beat!.lines.at(-1)!.parts[0]).toBe("beat-test.condition");
    const moves = beat!.replies.map((row) => row.line.move);
    expect(moves).toEqual(expect.arrayContaining(["agree", "decline"]));
    const ends = paths(beat!, []);
    expect(ends.length).toBeGreaterThan(0);
    for (const row of ends) {
      // Saying yes to run is still the ending, whatever the beats after it got.
      expect(row.end.ending?.id).toBe("running");
      expect(row.beats[0]).toBe("condition");
      // The ending keeps what the last beat on the path left.
      expect(row.end.ending?.beat?.move).toBe(row.beats.at(-1));
    }
    // Taking the condition up ends on it, kept as taken.
    const onCondition = ends.filter((row) => row.beats.length === 1);
    expect(onCondition.length).toBeGreaterThan(0);
    for (const row of onCondition)
      expect(row.end.ending?.beat).toEqual({
        move: "condition",
        leaves: "condition",
        taken: true,
      });
    // Turning it down never just ends: the asker answers with another beat.
    const declined = beat!.replies.find((row) => row.line.move === "decline");
    expect(declined?.next).toBeTruthy();
    expect(firstBeat(declined!.next!)?.beat?.move).toBeDefined();
  });

  it("a no never just ends: the asker gives a reason the player can answer", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    const beat = firstBeat(after(talk, "decline"));
    expect(beat?.beat?.move).toBe("reason");
    expect(beat!.replies.length).toBeGreaterThan(0);
    for (const row of paths(beat!, [])) {
      expect(row.beats[0]).toBe("reason");
      expect(row.end.ending?.beat?.move).toBe(row.beats.at(-1));
    }
  });

  it("no path opens more beats than its stakes allow, or one beat twice", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    for (const row of paths(talk.tree)) {
      expect(row.beats.length).toBeLessThanOrEqual(beatsAllowed(PURPOSE));
      expect(new Set(row.beats).size).toBe(row.beats.length);
    }
  });

  // Last: it moves the shared world a day on.
  it("the next scene between the two reads what the last beat left, by its reply record", () => {
    const record = (id: string, beatTaken: string) =>
      applyCoreEvent(core, {
        id,
        date: core.date,
        kind: "scene.reply",
        personIds: [askedId, askerId],
        placeId: core.people.get(askedId)!.placeId,
        facts: {
          typeKey: type.key,
          causeId: "beat-test",
          move: "agree",
          ending: "running",
          keeps: "promise",
          beat: "condition",
          leaves: "condition",
          beatTaken,
        },
        source: { tag: "SOURCED", citation: "Test reply.", asOf: core.date },
      });
    record("scene-reply:beat-test:taken", "yes");
    record("scene-reply:beat-test:turned-down", "no");
    advanceCore(core, addDays(core.date, 1));
    expect(relationFacts(core, askerId, askedId).passed.left).toEqual({
      condition: {
        taken: ["scene-reply:beat-test:taken"],
        turnedDown: ["scene-reply:beat-test:turned-down"],
      },
    });
  });
});
