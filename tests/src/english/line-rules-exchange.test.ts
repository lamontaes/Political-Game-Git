/**
 * Words machine part 3: a rule that judges a line with the line it answers.
 * Each line is judged after each line it can follow. A "no" pair goes on the
 * rewrite queue for that pair, and the line itself breaks the rule only when
 * it is "no" after every line it can follow. Nothing is barred at play time:
 * the picker reads one table, the rule's own "no" verdicts (owner, Dec 2:
 * "No, don't block. Remove. Change.").
 */
import { describe, expect, it } from "vitest";
import type { PartGradeLedger } from "../../../src/english/english-grades";
import { verdictId, type JudgedStore } from "../../../src/english/judged";
import {
  caseIsOwners,
  exchangeOutcome,
  exchangeSubjects,
  judgesExchanges,
  runRules,
  type LinePair,
  type LineRule,
  type RulePiece,
} from "../../../scripts/english/line-rules";
import { follows, tableOf } from "../../../src/english/reply-follows";

const piece = (key: string, text: string, move: string): RulePiece => ({
  bank: "scene-talk",
  key,
  text,
  kind: "spoken",
  move,
  uses: [{ subject: "scene", role: "asked", move, step: "reply" }],
});

const NO_GRADES: PartGradeLedger = {
  schema: "english-part-grades/1",
  batches: [],
  parts: {},
};

const exchange = (status: LineRule["status"]): LineRule => ({
  id: "commits",
  says: "A line that commits names who, what or why.",
  judges: "exchange",
  from: [{ date: "2026-10-15", words: "his words" }],
  status,
  test: { kind: "judged" },
  applies: { moves: "promise" },
});

const ask = piece("ask", "Will you fix the bus route by Friday?", "state-ask");
const other = piece("other", "Nice weather today.", "state-small");
const promise = piece("promise", "I'll do it. I promise.", "reply-promise");
const opener = piece("opener", "I promise I'll be there.", "state-promise");
const PIECES = [ask, other, promise, opener];
const PAIRS: LinePair[] = [
  { before: "ask", reply: "promise" },
  { before: "other", reply: "promise" },
];
const pairId = (before: RulePiece, line: RulePiece) =>
  verdictId([before.key, line.key], [before.text, line.text]);
const store = (no: string[], yes: string[] = []): JudgedStore => ({
  no: new Map(no.map((id) => [id, { keys: [], why: "names nothing" }])),
  yes: new Set(yes),
});

describe("exchange subjects", () => {
  it("judges an answering line after each line it can follow, and an opener alone", () => {
    const subjects = exchangeSubjects(
      exchange("sample"),
      PIECES,
      NO_GRADES,
      PAIRS,
    );
    expect(subjects.map((s) => s.keys)).toEqual([
      ["ask", "promise"],
      ["other", "promise"],
      ["opener"],
    ]);
    expect(subjects[0]!.id).toBe(pairId(ask, promise));
    expect(subjects[2]!.id).toBe(verdictId(["opener"], [opener.text]));
  });

  it("is only for judged exchange rules", () => {
    expect(judgesExchanges(exchange("sample"))).toBe(true);
    expect(judgesExchanges({ ...exchange("sample"), judges: "line" })).toBe(
      false,
    );
    expect(
      exchangeSubjects(
        { ...exchange("sample"), judges: "line" },
        PIECES,
        NO_GRADES,
        PAIRS,
      ),
    ).toEqual([]);
  });
});

describe("what a no pair does", () => {
  const subjects = exchangeSubjects(
    exchange("enforced"),
    PIECES,
    NO_GRADES,
    PAIRS,
  );

  it("queues the pair after that line only and keeps the line in play", () => {
    const outcome = exchangeOutcome(
      subjects,
      store([pairId(other, promise)], [pairId(ask, promise)]),
    );
    expect(outcome.flagged.has("promise")).toBe(false);
    expect([...outcome.judgedNoAfter.get("promise")!.keys()]).toEqual([
      "other",
    ]);
    expect(outcome.count).toEqual({ judged: 2, bad: 1, waiting: 1 });
  });

  it("flags the line only when it is no after every line it follows", () => {
    const outcome = exchangeOutcome(
      subjects,
      store([pairId(other, promise), pairId(ask, promise)]),
    );
    expect(outcome.flagged.has("promise")).toBe(true);
  });

  // Before Dec 2 the run barred the pair at play time. Now it only names it,
  // for its writer to change the reply or delete it; the picker reads the
  // rule's own "no" verdicts and nothing else.
  it("an enforced rule queues the pair for a rewrite, named by rule and verdict, and bars nothing", () => {
    const run = runRules(
      [exchange("enforced")],
      PIECES,
      NO_GRADES,
      {},
      new Map([["commits", store([pairId(other, promise)])]]),
      PAIRS,
    );
    expect(run.broken).toEqual({});
    expect(run.judgedNoAfter).toEqual({
      promise: { other: `commits:${pairId(other, promise)}` },
    });
    // The one table play reads: the rule's "no" verdicts, which this fixture
    // store is not. Nothing the run found is added to it.
    const table = tableOf({});
    expect(follows("promise", "other", table)).toBe(true);
    expect(follows("promise", "ask", table)).toBe(true);
  });

  it("a sample rule queues nothing and breaks nothing", () => {
    const run = runRules(
      [exchange("sample")],
      PIECES,
      NO_GRADES,
      {},
      new Map([
        ["commits", store([pairId(other, promise), pairId(ask, promise)])],
      ]),
      PAIRS,
    );
    expect(run.judgedNoAfter).toEqual({});
    expect(run.broken).toEqual({});
    expect(run.sample).toEqual({ promise: ["commits"] });
  });

  it("never holds a line he graded good against the rule: the rule is in conflict", () => {
    const liked: PartGradeLedger = {
      ...NO_GRADES,
      parts: { promise: { good: 1, bad: 0 } } as PartGradeLedger["parts"],
    };
    const run = runRules(
      [exchange("enforced")],
      PIECES,
      liked,
      {},
      new Map([["commits", store([pairId(other, promise)])]]),
      PAIRS,
    );
    expect(run.judgedNoAfter).toEqual({});
    expect(run.conflicts).toEqual([{ key: "promise", rule: "commits" }]);
  });
});

describe("whose spare a case is", () => {
  it("a lead's case tests the rule but is never one of the owner's liked lines", () => {
    expect(caseIsOwners("All right.")).toBe(true);
    expect(caseIsOwners({ text: "All right." })).toBe(true);
    expect(caseIsOwners({ text: "Need help moving?", by: "lead" })).toBe(false);
  });
});
