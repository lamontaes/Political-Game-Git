import { describe, expect, it } from "vitest";
import { playable } from "../../../src/english/bank-parts";
import sceneBank from "../../../data/english/parts/scene-talk.json" with { type: "json" };
import {
  factsSetBy,
  fitting,
  type BankPart,
  type Fact,
  type SceneMove,
} from "../../../src/english/scene-talk-words";
import {
  follows,
  tableOf,
  type ReplyFollowsTable,
} from "../../../src/english/reply-follows";
import { replyPairs } from "../../../scripts/english/reply-pairs";
import { talkReplyFlow, talkScenes } from "../../../src/director/scene-talk";
import {
  buildTalks,
  fact,
  facts as factsOfFixture,
  observedPairs,
  type ObservedPair,
} from "../../support/scene-talk-fixture";

const parts = (sceneBank as unknown as { parts: BankPart[] }).parts.filter(
  playable,
);
const NONE: ReplyFollowsTable = new Map();

/**
 * The facts that hold where a pair's reply is said: the fixture's, and the
 * facts the lines said before it on the path set (setsFacts), read through
 * the picker's own reader. Old premise: the rival check read only the
 * fixture's facts, so after a line that sets a fact (the desk visit's
 * deadline line sets asked-only) it counted a reply the fact rules out
 * ("You've made your case. Bring the pen.") as a rival that fit, though
 * play never offers it there. New premise: the check reads the set facts
 * as the picker does.
 */
function factsAt(pair: ObservedPair): Record<string, Fact> {
  const spot = {
    purpose: pair.ask.purpose,
    family: pair.ask.family,
    key: pair.ask.key,
  };
  return {
    ...factsOfFixture,
    ...Object.fromEntries(
      factsSetBy(pair.said, spot).map((key) => [key, fact("yes")]),
    ),
  };
}
/** A pair said after a line that set a fact for its spot. */
const afterSetFact = (pair: ObservedPair) =>
  factsSetBy(pair.said, {
    purpose: pair.ask.purpose,
    family: pair.ask.family,
    key: pair.ask.key,
  }).length > 0;
const tagged = (part: BankPart) =>
  part.uses.some((u) => u.requiresFacts?.some((n) => n.startsWith("asked_")));

/**
 * The replies that fit where a produced pair's reply was said, asked the way
 * the director asked: the same purpose, move, line answered and, inside a beat,
 * the same beat chain (a line with no beat is said only outside beats, and a
 * beat's line only inside it, `beatFits`), and that follow the line answered
 * under the verdicts. A reply written for another beat is no rival.
 */
function rivalsOf(
  pair: ObservedPair,
  bank: BankPart[],
  table: ReplyFollowsTable,
): BankPart[] {
  const reply = parts.find((part) => part.key === pair.reply)!;
  const use = reply.uses.find(
    (u) => u.step === pair.step && u.move === pair.move,
  )!;
  const ask: SceneMove = {
    step: pair.step as SceneMove["step"],
    move: pair.move,
    role: use.role,
    // A variant says a piece of its family's only when none of its own is left to say.
    ...(pair.ask.family &&
    !reply.uses.some((u) => u.purpose === pair.ask.purpose)
      ? { purpose: pair.ask.family }
      : {
          purpose: pair.ask.purpose,
          ...(pair.ask.family ? { family: pair.ask.family } : {}),
        }),
    key: pair.ask.key,
    after: pair.ask.afterMove,
    afterPiece: pair.before,
    ...(pair.ask.beat ? { beat: pair.ask.beat } : {}),
  };
  return fitting(
    ask,
    factsAt(pair),
    (part) => tagged(part) === pair.ask.tagged,
    bank,
    NONE,
  ).filter((part) => follows(part.key, pair.before, table));
}

/** The picker's question for a pair, read back from the pair and the reply's own use. */
function askOf(pair: {
  before: string;
  reply: string;
  step: string;
  move: string;
  purpose: string;
  key: string;
}): SceneMove {
  const before = parts.find((part) => part.key === pair.before)!;
  const reply = parts.find((part) => part.key === pair.reply)!;
  const use = reply.uses.find(
    (u) => u.step === pair.step && u.move === pair.move,
  )!;
  return {
    step: pair.step as SceneMove["step"],
    move: pair.move,
    role: use.role,
    purpose: pair.purpose,
    key: pair.key,
    after: before.uses.find((u) => u.subject === "scene")!.move,
    afterPiece: pair.before,
  };
}

describe("a reply that does not follow is not offered after that line", () => {
  const pairs = replyPairs(parts, {
    scenes: talkScenes(),
    flow: talkReplyFlow,
  });

  it("follows is true unless a judge said no", () => {
    const table = tableOf({ r: ["b"] });
    expect(follows("r", "b", table)).toBe(false);
    expect(follows("r", "other", table)).toBe(true);
    expect(follows("other", "b", table)).toBe(true);
    expect(follows("r", "b", NONE)).toBe(true);
  });

  it("with a no for (B, R) the picker leaves R out while another reply exists, and offers it when it is the only one", () => {
    const facts: Record<string, Fact> = {};
    let checked = 0;
    for (const pair of pairs) {
      const ask = askOf(pair);
      const all = fitting(ask, facts, (p) => !tagged(p), parts, NONE);
      if (all.length < 2 || !all.some((part) => part.key === pair.reply))
        continue;
      const table = tableOf({ [pair.reply]: [pair.before] });
      const kept = fitting(ask, facts, (p) => !tagged(p), parts, table);
      expect(kept.map((part) => part.key)).not.toContain(pair.reply);
      expect(kept.length).toBeGreaterThan(0);
      const only = fitting(
        ask,
        facts,
        (p) => !tagged(p),
        [parts.find((part) => part.key === pair.reply)!],
        table,
      );
      expect(only.map((part) => part.key)).toEqual([pair.reply]);
      // Marking every one of them "no" serves them all: a spot is never silent.
      const every = tableOf(
        Object.fromEntries(all.map((part) => [part.key, [pair.before]])),
      );
      expect(
        fitting(ask, facts, (p) => !tagged(p), parts, every).map(
          (part) => part.key,
        ),
      ).toEqual(all.map((part) => part.key));
      checked += 1;
      if (checked >= 5) break;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("in 60 or more built scenes, a chosen 5 percent of the pairs seen are not produced where another reply existed", () => {
    const talks = buildTalks();
    expect(talks.length).toBeGreaterThanOrEqual(60);
    const baseline = talks.flatMap(observedPairs);
    const seen = new Map(baseline.map((p) => [`${p.reply}|${p.before}`, p]));
    const ordered = [...seen.keys()].sort();
    expect(ordered.length).toBeGreaterThan(200);
    // A chosen 5 percent, and every pair said after a line that set a fact
    // (the setsFacts path is always checked, whatever the sample draws).
    const chosen = ordered.filter(
      (id, index) => index % 20 === 0 || afterSetFact(seen.get(id)!),
    );
    const no: Record<string, string[]> = {};
    for (const id of chosen) {
      const [reply, before] = id.split("|");
      (no[reply!] ??= []).push(before!);
    }
    const table = tableOf(no);
    const again = buildTalks({ replyFollows: table });
    expect(again.length).toBeGreaterThanOrEqual(60);
    let produced = 0;
    let alternatives = 0;
    const detail: string[] = [];
    for (const pair of again.flatMap(observedPairs)) {
      if (follows(pair.reply, pair.before, table)) continue;
      produced += 1;
      // It was produced, so nothing else fit: ask the picker again without the verdicts.
      const rivals = rivalsOf(pair, parts, table);
      alternatives += rivals.length;
      if (rivals.length)
        detail.push(
          `${pair.scene} ${pair.step}/${pair.move} after ${pair.ask.afterMove} [${pair.ask.purpose}/${pair.ask.family}/${pair.ask.key}] tagged=${pair.ask.tagged}: ${pair.before} then ${pair.reply}; rivals ${rivals.map((r) => r.key).join(", ")}`,
        );
    }
    expect(detail).toEqual([]);
    expect(alternatives).toBe(0);
    // The verdicts changed the talks: the pairs marked "no" are produced less often than before.
    const before = baseline.filter(
      (p) => !follows(p.reply, p.before, table),
    ).length;
    expect(produced).toBeLessThan(before);
  }, 600_000);

  it("inside a beat only a reply written for that beat is a rival: a plain reply is none, a planted one still is", () => {
    const observed = buildTalks().flatMap(observedPairs);
    const inBeat = observed.filter((pair) => pair.ask.beat);
    expect(inBeat.length, "no pair said inside a beat").toBeGreaterThan(0);
    // The beat the fixture records is the beat the picker fits: asked with
    // it and no verdicts, the picker offers the reply that was produced, for
    // every pair said inside a beat, nested chains included.
    const lost = inBeat.filter(
      (pair) =>
        !rivalsOf(pair, parts, NONE).some((part) => part.key === pair.reply),
    );
    expect(
      lost.map((pair) => `${pair.scene} ${pair.ask.beat}: ${pair.reply}`),
    ).toEqual([]);
    expect(
      inBeat.some((pair) => pair.ask.beat!.includes(">")),
      "no pair said inside a chain of beats",
    ).toBe(true);
    let planted = 0;
    let plainOnly = 0;
    for (const pair of inBeat) {
      const table = tableOf({ [pair.reply]: [pair.before] });
      const own = rivalsOf(pair, parts, table);
      // The beat's own other replies are rivals; where there are none, the
      // check holds nothing against the picker serving the barred one.
      if (own.length) continue;
      // The same question asked as the old check asked it, with no beat:
      // the plain replies, which the picker never offers inside the beat.
      const outside = rivalsOf(
        { ...pair, ask: { ...pair.ask, beat: undefined } },
        parts,
        table,
      );
      if (outside.length) plainOnly += 1;
      // A reply written for this same beat, planted in the bank, is a rival.
      const barred = parts.find((part) => part.key === pair.reply)!;
      const rival: BankPart = {
        ...barred,
        key: `${barred.key}.planted`,
      };
      expect(
        rivalsOf(pair, [...parts, rival], table).map((part) => part.key),
        `${pair.scene} ${pair.before} then ${pair.reply}`,
      ).toEqual([rival.key]);
      planted += 1;
      if (planted >= 10) break;
    }
    expect(planted, "no beat pair with a single reply").toBeGreaterThan(0);
    expect(
      plainOnly,
      "no beat pair whose plain replies the beat excludes",
    ).toBeGreaterThan(0);
  }, 300_000);

  it("the lookup is a Map of Sets built once, and does not slow the picker", () => {
    expect(tableOf({ a: ["b"] }) instanceof Map).toBe(true);
    expect(tableOf({ a: ["b"] }).get("a") instanceof Set).toBe(true);
    const pair = pairs.find((p) => p.step === "follow")!;
    const ask = askOf(pair);
    const big = tableOf(
      Object.fromEntries(
        Array.from({ length: 20000 }, (_, i) => [
          `reply-${i}`,
          [`before-${i}`],
        ]),
      ),
    );
    const time = (table: ReplyFollowsTable) => {
      const start = performance.now();
      for (let i = 0; i < 400; i += 1)
        fitting(ask, {}, undefined, parts, table);
      return performance.now() - start;
    };
    time(NONE);
    // Timed in turn, the best of five each: on a busy machine one slow slice
    // lands on either side, and the best run of each is what the code costs.
    let bare = Infinity,
      withTable = Infinity;
    for (let round = 0; round < 5; round += 1) {
      bare = Math.min(bare, time(NONE));
      withTable = Math.min(withTable, time(big));
    }
    expect(withTable).toBeLessThan(bare * 1.5 + 25);
  });
});
