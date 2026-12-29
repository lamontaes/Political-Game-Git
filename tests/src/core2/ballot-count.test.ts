import { expect, it } from "vitest";
import { roundBallots } from "../../../src/core2/ballot-count";
import { countPlaces } from "../../../src/core2/electorate";
import {
  countMargin,
  insideRecountMargin,
  recountRuleFor,
} from "../../../src/core2/recount-rules";

it("can remove an excess mark or restore a missing one without changing turnout", () => {
  const extra = { a: 21.6, b: 17.4, c: 11 };
  const short = { a: 22.8, b: 16.6, c: 10.6 };
  for (const votes of [extra, short])
    expect(roundBallots(votes, 50, 1, "town", 0.5)).toBe(25);
  expect(extra).toEqual({ a: 11, b: 9, c: 5 });
  expect(short).toEqual({ a: 12, b: 8, c: 5 });
});

it("shares the rounded turnout, including genuine blanks, without borrowing abstentions", () => {
  const votes = { a: 6.4, b: 2.3 };
  expect(roundBallots(votes, 10, 1, "town")).toBe(10);
  expect(votes).toEqual({ a: 7, b: 2 });
  const blank = { a: 0 };
  expect(roundBallots(blank, 12.4, 1, "town")).toBe(12);
  expect(blank.a).toBe(0);
  const none = { a: 0.2, b: 0.15 };
  expect(roundBallots(none, 0.35, 1, "town")).toBe(0);
  expect(none).toEqual({ a: 0, b: 0 });
});

it("keeps an exact tie and resolves only a leftover fraction independently of filing order", () => {
  const tied = { a: 9.8, b: 9.8 };
  expect(roundBallots(tied, 19.6, 1, "town")).toBe(20);
  expect(tied).toEqual({ a: 10, b: 10 });
  const odd = { a: 10.5, b: 10.5 };
  const reversed = { b: 10.5, a: 10.5 };
  for (const votes of [odd, reversed])
    expect(roundBallots(votes, 21, 1, "town")).toBe(21);
  expect(odd).toEqual(reversed);
  expect(Object.values(odd).sort()).toEqual([10, 11]);
});

it("keeps the same blank share when three fractional choices reverse order", () => {
  const first = { A: 0.1, B: 0.2, C: 0.5 };
  const reversed = { C: 0.5, B: 0.2, A: 0.1 };
  for (const votes of [first, reversed])
    expect(roundBallots(votes, 1.3, 1, "A123")).toBe(1);
  expect(first).toEqual(reversed);
});

it("leaves a valid multi-seat overcount of marks alone", () => {
  const votes = { a: 22.9, b: 19.2, c: 6.8 };
  expect(roundBallots(votes, 25, 3, "town")).toBe(25);
  expect(votes).toEqual({ a: 23, b: 19, c: 7 });
});

it("tests the corrected margin at and just outside the automatic recount line", () => {
  const rule = recountRuleFor("US-AL")!;
  for (const [votes, margin] of [
    [{ a: 500.8, b: 495.7, c: 3.5 }, 5],
    [{ a: 501.7, b: 495.8, c: 2.5 }, 6],
  ] as const) {
    const block = { ...votes };
    roundBallots(block, 1000, 1, "town");
    const result = countMargin(Object.entries(block), rule)!;
    expect(result.cast).toBe(1000);
    expect(result.margin).toBe(margin);
    expect(insideRecountMargin(rule.automatic, result)).toBe(margin === 5);
  }
});

it("conserves each reporting place before pooling and keeps the original shares", () => {
  const sample = [
    { id: "v", rank: 0.5, readiness: 0, incumbentLean: 0, weight: 1 },
  ];
  const places = Array.from({ length: 50 }, (_, i) => ({
    id: String(i),
    name: String(i),
    eligible: i + 1,
    rightShare: 0.5,
    votes2024: 0,
    source: "test",
  }));
  const field = ["a", "b", "c"].map((id) => ({
    id,
    side: 0,
    isIncumbent: false,
    standing: 0,
    localStanding: 0,
    recognition: 0,
    platform: [],
  }));
  const result = countPlaces(sample, places, field);
  const total = (votes: Readonly<Record<string, number>>) =>
    Object.values(votes).reduce((a, b) => a + b, 0);
  expect(result.cast).toBeGreaterThan(0);
  expect(total(result.votes)).toBe(result.cast);
  expect(result.exact.some((v) => !Number.isInteger(total(v)))).toBe(true);
  for (const [i, row] of result.places.entries()) {
    expect(total(row.votes)).toBe(row.cast);
    // Zero readiness and equal appeals mean half turn out. Check that
    // directly: adding three floating-point thirds can lose a half tie.
    const raw = row.eligible / 2;
    expect(row.cast).toBe(Math.round(raw));
    for (const id of ["a", "b", "c"])
      expect(result.exact[i]![id]).toBeCloseTo(raw / 3, 12);
  }
});
