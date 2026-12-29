import { describe, expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };

// The acts the journal of acts and a place's reasons name (play-stopgap-controls-text).
const ACTS = [
  "work-shift",
  "rest",
  "contact-known-person",
  "care-for-relative",
  "join-association",
  "organize-meeting",
  "approach-office",
  "look-up-local-institution",
  "office-hours",
  "town-hall",
  "interview",
  "name-department-head",
  "talk-to-colleague",
  "cut-ribbon",
  "vote",
  "sign",
  "veto",
  "case",
  "speak",
  "state-of-the-city",
];

describe("the action labels shown by the bench", () => {
  it("names every act in short, slot-free words with no id", () => {
    const names: Record<string, string> = controls.actions;
    for (const act of ACTS) {
      const name = names[act];
      expect(name, act).toBeTruthy();
      expect(name, act).not.toMatch(/[{}]|\.$|-/);
      expect(name!.split(" ").length, act).toBeLessThanOrEqual(7);
    }
  });
});
