// @vitest-environment node
import { describe, expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json";
import { policyNames } from "../../../src/bench/words";
import { lineName } from "../../../src/bench/budget";
import {
  GOVERNOR_ORDERS,
  orderQuestionOf,
} from "../../../src/core2/modules/executive";
import projects from "../../../src/core2/data/projects/parameters.json";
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
    expect(GOVERNOR_ORDERS.length).toBeGreaterThan(0);
    for (const order of GOVERNOR_ORDERS)
      expect(policyNames()[orderQuestionOf(order)!], order).toBeTruthy();
  });
  it("name every budget line a ribbon can be cut for", () => {
    expect(projects.lines.length).toBeGreaterThan(0);
    for (const line of projects.lines)
      expect(lineName(line), line).toBeTruthy();
  });
  it("give every state post one name", () => {
    const posts = Object.values(powers.places).flatMap(
      (place) =>
        (place as { cabinet?: { positions?: { title: string }[] } }).cabinet
          ?.positions ?? [],
    );
    expect(posts.length).toBeGreaterThan(0);
    for (const { title } of posts) expect(title).not.toContain("/");
  });
  it("name every cabinet post", () => {
    expect(CABINET_POSTS.length).toBeGreaterThan(0);
    for (const post of CABINET_POSTS)
      expect(cabinetTitle(post), post).toBeTruthy();
  });
});
