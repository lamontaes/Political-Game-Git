import { describe, expect, it } from "vitest";
import { composeNewsStory } from "../../../src/english/english-newscast";
import type { GroundedEnglishPacket } from "../../../src/english/grounded-english";

/**
 * The paper's story about the President's address is told by the outline
 * planner's `news-address` rows (a headline, a lede and a body of its own),
 * not by the older bank's one lede (Story Speeches, Dec 2: the rows existed
 * and nothing told them, so every address story was one sentence).
 */
const fact = (text: string) => ({
  text,
  sourceRecordIds: ["record:test"] as never,
});

const packet = (): GroundedEnglishPacket => ({
  surface: "news",
  momentKey: "test:address:1",
  worldSeed: "seed-address-story",
  bankVersion: "test",
  stage: "tell",
  sourceRecordIds: ["record:test"] as never,
  facts: {
    name: fact("Carla Lawson"),
    surname: fact("Lawson"),
    date: fact("January 20"),
    about: fact("a higher federal minimum wage"),
    "president-for": fact("yes"),
    inaugural: fact("yes"),
    quote: fact("A full day's work ought to pay enough to live on."),
  },
  knowledge: [],
});

describe("the President's address story", () => {
  it("has a lede and a body of its own, told by the outline planner", () => {
    const told = composeNewsStory(packet(), "address");
    expect(told.paragraphs?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(told.lede).toBe(told.paragraphs?.[0]);
    expect(told.paragraphs?.join(" ")).toContain("A full day's work");
    expect(told.headline).toBeTruthy();
  });
});
