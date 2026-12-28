/**
 * Playing a written page: a line that asks something is said when it's so,
 * its other words when it isn't, and nothing at all when nobody knows.
 */
import { describe, expect, it } from "vitest";
import { readPage } from "../../../scripts/pages/read-page";
import {
  answerTalk,
  meaningsFor,
  partNamed,
  silentTalk,
  viewTalk,
  type MeaningRow,
  type PageWorld,
} from "../../../src/director/pages/page-talk";

const page = readPage("X001", [
  "# AT THE FENCE",
  "Them: Hi, [your name].",
  '1. "Your dog got out." [Needs: they have a dog.]',
  "Them: Not again.",
  '2. "Nice day." [Needs: it\'s nice out. If not: "Some day."]',
  "Them: (They look up.) It is.",
  '3. "I fixed your fence."',
  "If they like you: Them: You didn't have to do that.",
  '4. "I was never here." [It\'s a lie if you were.]',
  "Them: Okay. (go to LATER)",
  "If you say nothing:",
  "Them: Well, bye.",
  "## LATER",
  "Them: You were here.",
]);
const rows: MeaningRow[] = [
  { says: "your name", fills: "name" },
  { says: "Needs: they have a dog.", needs: ["dog"] },
  { says: "Needs: it's nice out.", needs: ["nice"] },
  { says: "If they like you", needs: ["likes"] },
  { says: "It's a lie if you were.", lie: "never-here" },
  { says: "They look up.", shown: true },
];
const means = meaningsFor("X001", rows);
const talk = page.parts[0]!.talks[0]!;
const world = (
  facts: Record<string, boolean>,
  name: string | undefined = "Ruth",
): PageWorld => ({ fact: (row) => facts[row], fill: () => name });
const offered = (facts: Record<string, boolean>) =>
  viewTalk(talk, means, world(facts))!.picks.map((row) => row.text);

describe("a written page, played", () => {
  it("offers what's so, with its other words when it isn't", () => {
    expect(offered({ dog: true, nice: true })).toEqual([
      "Your dog got out.",
      "Nice day.",
    ]);
    expect(offered({ dog: false, nice: false })).toEqual(["Some day."]);
  });

  it("says nothing in place of what isn't known", () => {
    expect(viewTalk(talk, means, world({}))).toBeNull();
    expect(offered({ dog: true })).toEqual(["Your dog got out."]);
    expect(
      viewTalk(talk, means, {
        ...world({ dog: true }),
        fill: () => undefined,
      }),
    ).toBeNull();
  });

  it("offers a line only when it can be answered", () => {
    expect(offered({ likes: true })).toEqual(["I fixed your fence."]);
    expect(offered({ dog: true, likes: false })).toEqual(["Your dog got out."]);
  });

  it("offers a lie only when it's one", () => {
    expect(offered({ dog: true, "never-here": true })).toHaveLength(1);
    const lie = viewTalk(talk, means, world({ "never-here": false }))!.picks;
    expect(lie).toEqual([
      expect.objectContaining({ text: "I was never here.", lie: true }),
    ]);
  });

  it("answers a pick, tells what's seen, and goes where it says", () => {
    const now = world({ nice: true, "never-here": false });
    expect(answerTalk(talk, 5, means, now)!.lines).toEqual([
      { at: 6, text: "They look up." },
      { at: 6, who: "Them", text: "It is." },
    ]);
    const { goes } = answerTalk(talk, 9, means, now)!;
    expect(partNamed(page, goes!)?.at).toBe(13);
    expect(answerTalk(talk, 3, means, now)).toBeNull();
  });

  it("keeps the rest of an answer with the condition it came under", () => {
    const [part] = readPage("X001", [
      "# AT THE FENCE",
      "Them: Well?",
      '1. "What would you do?"',
      "If they like you: Them: I'd paint it.",
      "You: That's not bad.",
      "If they'd leave it alone: Them: Nothing.",
      '2. "Who knows?"',
      "(They look around.) Them: Not me.",
    ]).parts;
    const here = meaningsFor("X001", [
      ...rows,
      { says: "If they'd leave it alone", needs: ["leave"] },
      { says: "They look around.", shown: true },
    ]);
    const said = (facts: Record<string, boolean>, at = 3) =>
      answerTalk(part!.talks[0]!, at, here, world(facts))?.lines.map(
        (row) => `${row.who ?? ""}: ${row.text}`,
      );
    expect(said({ likes: true, leave: false })).toEqual([
      "Them: I'd paint it.",
      "You: That's not bad.",
    ]);
    expect(said({ leave: true })).toEqual(["Them: Nothing."]);
    expect(said({ likes: false })).toBeUndefined();
    expect(said({}, 7)).toEqual([": They look around.", "Them: Not me."]);
  });

  it("answers silence", () => {
    expect(silentTalk(talk, means, world({}))!.lines).toEqual([
      { at: 12, who: "Them", text: "Well, bye." },
    ]);
  });
});

it("keeps nothing from an answer that another one replaced", () => {
  const swapped = readPage("X002", [
    "# AT THE FENCE",
    "Them: Hi.",
    '1. "I fixed your fence."',
    "Them: You did? [Keep that they thanked you.] (go to LATER)",
    "Or, if it's not their fence: Them: That's not mine.",
    '2. "Nice day."',
    "Them: It is.",
    "If you say nothing:",
    "Them: Well, bye.",
    "## LATER",
    "Them: You were here.",
  ]);
  const read = meaningsFor("X002", [
    { says: "Keep that they thanked you.", keeps: "thanked" },
    { says: "Or, if it's not their fence", needs: ["!theirs"] },
  ]);
  const there = swapped.parts[0]!.talks[0]!;
  const said = (theirs: boolean) =>
    answerTalk(there, there.picks[0]!.at, read, world({ theirs }))!;
  expect(said(true)).toMatchObject({ keeps: ["thanked"], goes: "LATER" });
  expect(said(false).lines.map((row) => row.text)).toEqual([
    "That's not mine.",
  ]);
  expect(said(false).keeps).toEqual([]);
  expect(said(false).goes).toBeUndefined();
});
