import { expect, it } from "vitest";
import { countMargin } from "../../../src/core2/recount-rules";
const rule = { marginOf: "office" } as const;
const ranks = (...totals: number[]) =>
  totals.map((v, i) => [String.fromCharCode(65 + i), v] as const);
it("two candidates for two seats have no challenger, including equal totals", () => {
  expect(countMargin(ranks(9, 9), rule, 2)).toBeNull();
  expect(countMargin(ranks(10, 9), rule, 2)).toBeNull();
  expect(countMargin(ranks(8), rule, 2)).toBeNull();
});
it("equal winners do not produce a zero margin above a third candidate", () => {
  expect(countMargin(ranks(9, 9, 3), rule, 2)).toEqual({
    leaderId: "B",
    trailingId: "C",
    margin: 6,
    base: 21,
    cast: 21,
  });
});
it("a tie spanning the last seat remains a zero margin", () => {
  expect(countMargin(ranks(20, 9, 9), rule, 2)).toMatchObject({
    leaderId: "B",
    trailingId: "C",
    margin: 0,
  });
  expect(countMargin(ranks(20, 9, 9), rule, 2, "C")).toMatchObject({
    leaderId: "C",
    trailingId: "B",
    margin: 0,
  });
});
it("a close challenger is compared to the last winner while the tiers retain the full count", () => {
  const r = ranks(500, 120, 119, 5);
  expect(countMargin(r, rule, 2)).toEqual({
    leaderId: "B",
    trailingId: "C",
    margin: 1,
    base: 744,
    cast: 744,
  });
  expect(countMargin(r, { marginOf: "winner" }, 2)?.base).toBe(120);
  expect(countMargin(r, { marginOf: "top-two" }, 2)?.base).toBe(239);
});
it("the default single-seat comparison is unchanged", () => {
  expect(countMargin(ranks(9, 9), rule)).toMatchObject({
    leaderId: "A",
    trailingId: "B",
    margin: 0,
  });
  expect(countMargin(ranks(9, 7, 1), rule)).toMatchObject({
    leaderId: "A",
    trailingId: "B",
    margin: 2,
    base: 17,
  });
  expect(countMargin(ranks(0, 0), rule)).toBeNull();
});
