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
import arcs from "../../../src/director/data/purpose-arcs.json" with { type: "json" };
import {
  beatsAllowed,
  composeSceneTalk,
  replyRecordEnding,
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
  after: string,
  beat: string,
) => ({
  subject: "scene",
  step,
  move,
  role,
  purpose: PURPOSE,
  key,
  after,
  beat,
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
    [use("continue", "condition", "asker", "agree", "condition")],
  ),
  part(
    "reason",
    "I asked you because people in {place} still talk about how you stood up at the hearing.",
    [use("continue", "reason", "asker", "decline", "reason")],
  ),
  part(
    "condition-agree",
    "Every meeting in {place}, then. I can give you that much.",
    [use("reply", "agree", "asked", "condition", "condition")],
  ),
  part(
    "condition-bargain",
    "Every other meeting in {place}, and the ones that matter. That's what I can do.",
    [use("reply", "bargain", "asked", "condition", "condition")],
  ),
  part(
    "condition-decline",
    "Then I can't promise you that, not with work as it is in {place}.",
    [use("reply", "decline", "asked", "condition", "condition")],
  ),
  part("reason-ask", "Who in {place} still talks about that hearing?", [
    use("reply", "ask", "asked", "reason", "reason"),
  ]),
  part(
    "reason-accept",
    "That was a long time ago in {place}, but it's kind of you to say.",
    [use("reply", "accept", "asked", "reason", "reason")],
  ),
  part(
    "decline-accept",
    "Then come when you can. The seat in {place} is still yours to run for.",
    [use("follow", "accept", "asker", "decline", "condition")],
  ),
  part(
    "bargain-accept",
    "The ones that matter in {place} will do. I'll tell the others.",
    [use("follow", "accept", "asker", "bargain", "condition")],
  ),
  part(
    "reason-answer",
    "The people who were in that room in {place}, and more than you'd think.",
    [use("follow", "answer", "asker", "ask", "reason")],
  ),
];

/**
 * The bank without any beat lines: the purpose's own exchange, which these
 * tests open beats on with their own lines, so the writers' beat lines landing
 * in the bank never move them (Story Filing, Dec 2: ask-to-run's beats turned
 * eight of these red).
 */
const bankParts = (bank as unknown as { parts: BankPart[] }).parts.filter(
  (row) =>
    !row.uses.some(
      (use) =>
        (use as { beat?: string }).beat !== undefined ||
        use.step === "continue",
    ),
);

function compose(parts: readonly BankPart[] = bankParts): SceneTalk {
  const result = composeSceneTalk(
    core,
    director,
    { askerId, askedId },
    type,
    facts,
    {},
    { ...HELD, parts },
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
      // Saying yes to run is still the ending and the outcome, whatever the
      // player said to the condition.
      expect(row.end.ending?.id).toBe("running");
      expect(row.end.outcome).toBe("resolved");
      expect(row.beats).toEqual(["condition"]);
    }
    // Taking the condition up and turning it down are told apart on the ending.
    const taken = (move: string) => {
      const reply = beat!.replies.find((row) => row.line.move === move);
      return paths(reply!.next!, ["condition"]).map(
        (row) => row.end.ending?.beat,
      );
    };
    for (const kept of [...taken("agree"), ...taken("bargain")])
      expect(kept).toEqual({
        move: "condition",
        leaves: "condition",
        taken: true,
      });
    for (const kept of taken("decline"))
      expect(kept).toEqual({
        move: "condition",
        leaves: "condition",
        taken: false,
      });
  });

  it("a beat says only its own lines: the purpose's replies and the reason for a no never leak in", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    const beat = firstBeat(after(talk, "agree"))!;
    const spoken = (node: TreeNode): string[] => [
      ...node.lines.map((line) => line.parts[0]!),
      ...node.replies.flatMap((reply) => [
        reply.line.parts[0]!,
        ...(reply.next ? spoken(reply.next) : []),
      ]),
    ];
    const inside = beat.replies.flatMap((reply) => [
      reply.line.parts[0]!,
      ...(reply.next ? spoken(reply.next) : []),
    ]);
    expect(inside.length).toBeGreaterThan(0);
    for (const piece of inside) expect(piece).toMatch(/^beat-test\./);
    expect(inside).not.toContain("beat-test.reason");
  });

  it("a no never just ends: the asker gives a reason the player can answer", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    const beat = firstBeat(after(talk, "decline"));
    expect(beat?.beat?.move).toBe("reason");
    expect(beat!.lines.at(-1)!.parts[0]).toBe("beat-test.reason");
    expect(beat!.replies.length).toBeGreaterThan(0);
    for (const row of paths(beat!, [])) {
      expect(row.end.ending?.id).toBe("not-this-time");
      expect(row.end.outcome).toBe("refused");
      expect(row.end.ending?.beat?.leaves).toBe("reason");
    }
  });

  it("every reply offered leads somewhere: no button is pruned past the node bound", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    const dead = (node: TreeNode): number =>
      node.replies.reduce(
        (sum, reply) => sum + (reply.next ? dead(reply.next) : 1),
        0,
      );
    expect(dead(talk.tree)).toBe(0);
  });

  it("no path opens more beats than its stakes allow, or one beat twice", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    for (const row of paths(talk.tree)) {
      expect(row.beats.length).toBeLessThanOrEqual(beatsAllowed(PURPOSE));
      expect(new Set(row.beats).size).toBe(row.beats.length);
    }
  });

  it("a beat the player cannot answer never opens: its missing replies are listed", () => {
    const opening = BEAT_PARTS.filter((row) =>
      row.uses.some((u) => u.step === "continue"),
    );
    const talk = compose([...bankParts, ...opening]);
    expect(paths(talk.tree).every((row) => row.beats.length === 0)).toBe(true);
    expect(talk.beatGaps).toContain(
      `${PURPOSE}/beat-reply/condition after condition`,
    );
  });

  it("the reply that settles the ask carries its ending, and the last reply in a beat carries only what the beat left", () => {
    const talk = compose([...bankParts, ...BEAT_PARTS]);
    const agree = talk.tree.replies.find((row) => row.line.move === "agree")!;
    // The yes: its answer opens the condition, so the yes keeps "You'll run".
    expect(replyRecordEnding(agree.next)).toEqual({
      ending: expect.objectContaining({ id: "running", keeps: "promise" }),
    });
    const beat = firstBeat(agree.next!)!;
    const declined = beat.replies.find((row) => row.line.move === "decline")!;
    expect(declined.line.beat).toBe("condition");
    // Turning the condition down ends the talk: that record keeps only the beat.
    const end = replyRecordEnding(declined.next);
    expect(end).toEqual({
      beat: { move: "condition", leaves: "condition", taken: false },
    });
  });

  it("every beat and chain written for a scene of the road to office stays under the node bound, with no button that leads nowhere", () => {
    const shape = arcs.beats as unknown as {
      after: Record<string, string[]>;
      replies: Record<string, string[]>;
    };
    // Every reply and answer move an exchange inside a beat can reach.
    const replyMoves = [
      ...new Set([
        ...Object.values(shape.replies).flat(),
        "relent",
        "refuse",
        "confront",
        "apologize",
        "request",
      ]),
    ];
    const answerMoves = [
      "thank",
      "accept",
      "answer",
      "press",
      "plea",
      "refuse",
      "promise",
      "confront",
      "deflect",
      "disagree",
      "comfort",
      "bargain",
      "threaten",
      "ask",
    ];
    const chains: string[][] = [];
    for (const moves of Object.values(shape.after)) {
      const grow = (chain: string[]) => {
        if (chain.length) chains.push(chain);
        if (chain.length >= beatsAllowed(PURPOSE)) return;
        for (const move of moves)
          if (!chain.includes(move)) grow([...chain, move]);
      };
      grow([]);
    }
    const loose = (
      step: string,
      move: string,
      role: "asker" | "asked",
      beat: string,
    ) => ({
      subject: "scene",
      step,
      move,
      role,
      purpose: PURPOSE,
      key,
      beat,
    });
    const every: BankPart[] = [
      ...new Set(chains.map((c) => c.join(">"))),
    ].flatMap((beat) => {
      const move = beat.split(">").at(-1)!;
      return [
        part(`full.${beat}.open`, `About {place}, the ${beat} part.`, [
          loose("continue", move, "asker", beat) as ReturnType<typeof use>,
        ]),
        ...replyMoves.map((reply) =>
          part(
            `full.${beat}.reply.${reply}`,
            `In {place}, my ${reply} to the ${beat}.`,
            [loose("reply", reply, "asked", beat) as ReturnType<typeof use>],
          ),
        ),
        ...answerMoves.map((answer) =>
          part(
            `full.${beat}.follow.${answer}`,
            `In {place}, my ${answer} inside the ${beat}.`,
            [loose("follow", answer, "asker", beat) as ReturnType<typeof use>],
          ),
        ),
      ];
    });
    const talk = compose([...bankParts, ...every]);
    const dead = (node: TreeNode): number =>
      node.replies.reduce(
        (sum, reply) => sum + (reply.next ? dead(reply.next) : 1),
        0,
      );
    expect(paths(talk.tree).some((row) => row.beats.length > 1)).toBe(true);
    expect({ nodes: talk.nodes, dead: dead(talk.tree) }).toEqual({
      nodes: talk.nodes,
      dead: 0,
    });
  });

  it("a line written for one beat serves every chain that ends in it, and one written for the chain wins", () => {
    // An opening written for any point in the talk names no `after`.
    const worry = (name: string, beat: string, text: string) => {
      const { after: _after, ...open } = use(
        "continue",
        "worry",
        "asker",
        "agree",
        beat,
      );
      void _after;
      return part(name, text, [open as ReturnType<typeof use>]);
    };
    const replies = (beat: string) =>
      ["comfort", "promise"].map((move) =>
        part(
          `worry-${move}-${beat}`,
          `In {place}, the ${move} to the ${beat}.`,
          [use("reply", move, "asked", "worry", beat)],
        ),
      );
    const single = [
      worry(
        "worry",
        "worry",
        "What worries me is the hours this takes from {place}.",
      ),
      ...replies("worry"),
    ];
    // The asker's answer to taking the condition up, inside the condition.
    const thanks = part(
      "condition-thank",
      "Good. I'll put you down for every meeting in {place}.",
      [use("follow", "thank", "asker", "agree", "condition")],
    );
    const chained = (parts: BankPart[]) => {
      const talk = compose([...bankParts, ...BEAT_PARTS, thanks, ...parts]);
      const condition = firstBeat(after(talk, "agree"))!;
      const took = condition.replies.find((row) => row.line.move === "agree")!;
      return firstBeat(took.next!);
    };
    // The worry written once opens inside the condition beat too.
    const once = chained(single);
    expect(once?.beat?.move).toBe("worry");
    expect(once!.lines.at(-1)!.parts[0]).toBe("beat-test.worry");
    // A worry written for the chain itself is the one said there.
    const both = chained([
      ...single,
      worry(
        "worry-after-condition",
        "condition>worry",
        "Even with every meeting in {place}, I worry it costs you your job.",
      ),
    ]);
    expect(both!.lines.at(-1)!.parts[0]).toBe(
      "beat-test.worry-after-condition",
    );
  });

  it("an opening written after the ask's own no never opens after a turned-down condition", () => {
    // A suggestion written for a no to running, and a yes path whose
    // condition the player turns down.
    const suggest = part(
      "suggest-after-no",
      "If not you, then talk to the county party in {place} about who else.",
      [use("continue", "suggest", "asker", "decline", "suggest")],
    );
    const suggestReplies = ["agree", "ask", "decline"].map((move) =>
      part(`suggest-${move}`, `In {place}, ${move} to the suggestion.`, [
        use("reply", move, "asked", "suggest", "suggest"),
      ]),
    );
    const talk = compose([
      ...bankParts,
      ...BEAT_PARTS,
      suggest,
      ...suggestReplies,
    ]);
    const condition = firstBeat(after(talk, "agree"))!;
    const declined = condition.replies.find(
      (row) => row.line.move === "decline",
    )!;
    const spoken = (node: TreeNode): string[] => [
      ...node.lines.map((line) => line.parts[0]!),
      ...node.replies.flatMap((reply) =>
        reply.next ? spoken(reply.next) : [],
      ),
    ];
    expect(spoken(declined.next!)).not.toContain("beat-test.suggest-after-no");
    // At the top of the scene, after a no to the ask, it opens.
    const no = firstBeat(after(talk, "decline"));
    expect(spoken(after(talk, "decline"))).toContain(
      "beat-test.suggest-after-no",
    );
    expect(no).toBeDefined();
  });

  // Last: it moves the shared world a day on.
  it("the next scene between the two reads what the last beat left, by its reply record", () => {
    const record = (id: string, facts: Record<string, string>) =>
      applyCoreEvent(core, {
        id,
        date: core.date,
        kind: "scene.reply",
        personIds: [askedId, askerId],
        placeId: core.people.get(askedId)!.placeId,
        facts: { typeKey: type.key, causeId: "beat-test", ...facts },
        source: { tag: "SOURCED", citation: "Test reply.", asOf: core.date },
      });
    // The yes that settled the ask carries its ending; the reply inside the
    // condition beat that turned it down carries what the beat left.
    record("scene-reply:beat-test:0", {
      move: "agree",
      ending: "running",
      keeps: "promise",
    });
    record("scene-reply:beat-test:0.1", {
      move: "decline",
      beat: "condition",
      leaves: "condition",
      beatTaken: "no",
      inBeat: "condition",
    });
    advanceCore(core, addDays(core.date, 1));
    const passed = relationFacts(core, askerId, askedId).passed;
    expect(passed.left).toEqual({
      condition: { taken: [], turnedDown: ["scene-reply:beat-test:0.1"] },
    });
    // Turning down the condition is not a no to the ask.
    expect(passed.refusedBefore).not.toContain("scene-reply:beat-test:0.1");
    expect(passed.askedBefore).toContain("scene-reply:beat-test:0");
  });
});
