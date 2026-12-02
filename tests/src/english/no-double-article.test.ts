/**
 * A line's own "the" before a slot whose words already open on one is said
 * once (Story Campaign, Dec 2, played: "Let's talk about the the Bradford
 * Township Board of Supervisors race."). The line is the test's own.
 */
import { describe, expect, it } from "vitest";
import {
  wordSceneMove,
  type BankPart,
} from "../../../src/english/scene-talk-words";

const part = (key: string, text: string): BankPart => ({
  key,
  text,
  uses: [
    {
      subject: "scene",
      step: "state",
      move: "request",
      role: "asker",
      purpose: "article-test",
      key: "routine",
    },
  ],
});

const word = (text: string, seat: string) => {
  const worded = wordSceneMove({
    move: {
      step: "state",
      move: "request",
      role: "asker",
      purpose: "article-test",
      key: "routine",
    },
    facts: { seat: { text: seat, sourceRecordIds: ["test:seat"] } },
    seed: "article-test",
    speakerId: "person:article-test",
    traits: {},
    momentKey: "article-test",
    said: new Set(),
    options: { parts: [part("article-test.line", text)] },
  });
  return worded && "text" in worded ? worded.text : null;
};

describe("a slot after the line's own article", () => {
  it("is said with one 'the' where its words open on one", () => {
    expect(
      word(
        "Let's talk about the {seat} race.",
        "the Bradford Township Board of Supervisors",
      ),
    ).toBe("Let's talk about the Bradford Township Board of Supervisors race.");
  });

  it("keeps its own 'the' where the line has none before it", () => {
    expect(
      word(
        "You'd sit on {seat}.",
        "the Bradford Township Board of Supervisors",
      ),
    ).toBe("You'd sit on the Bradford Township Board of Supervisors.");
  });
});
