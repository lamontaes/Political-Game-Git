// @vitest-environment node
import { describe, expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json";
import { policyNames } from "../../../src/bench/words";
import { orderQuestionOf } from "../../../src/core2/modules/executive";
import { CABINET_POSTS } from "../../../src/core2/office-day-federal-president";
import { cabinetTitle } from "../../../src/core2/modules/office-day";
import committees from "../../../src/core2/data/legislature/committees.json";
import powers from "../../../data/research/executive/executive-powers-2026.json";

// A duty with no words would stop the calendar, so every value a label takes
// from the engines' own lists is checked here against the words it needs (the
// kinds themselves are checked by the type in src/bench/office-duties.ts).
describe("the words of the coming duties", () => {
  it("name every committee a legislator can sit on", () => {
    const words = controls.officeDuties.committees as Record<string, string>;
    expect(committees.committees.map((c) => c.id).sort()).toEqual(
      Object.keys(words).sort(),
    );
  });
  it("name every order a governor can issue", () => {
    const orders = [
      ...new Set(
        JSON.stringify(powers).match(
          /restore-voting-after-sentence|public-employee-collective-bargaining-recognition/g,
        ),
      ),
    ];
    expect(orders.length).toBeGreaterThan(0);
    for (const order of orders)
      expect(policyNames()[orderQuestionOf(order)!], order).toBeTruthy();
  });
  it("name every cabinet post", () => {
    expect(CABINET_POSTS.length).toBeGreaterThan(0);
    for (const post of CABINET_POSTS)
      expect(cabinetTitle(post), post).toBeTruthy();
  });
});
