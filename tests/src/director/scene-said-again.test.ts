/**
 * An office said in full once in a scene is said short after (said-as.json
 * `slotAgain`; the CTO, Dec 2, on Story Home's grade of the clerk's lines:
 * "county commissioner in District 1" three times in four lines; the owner,
 * Nov 12: "saying the full name every time. There needs to be pronouns and
 * titles"), said the way people say it ("the commission seat"), and a
 * phrase that ends on it drops (the CTO, Dec 2, 11:10). A line that says the
 * office as part of a longer name ("the {office} debate") keeps it whole. The
 * lines are the test's own.
 */
import { describe, expect, it } from "vitest";
import {
  composeSceneTalk,
  type TreeNode,
} from "../../../src/director/scene-talk";
import type { BankPart } from "../../../src/english/scene-talk-words";
import {
  askedId,
  askerId,
  core,
  director,
  facts,
  HELD,
  types,
} from "../../support/scene-talk-fixture";

const PURPOSE = "ask-to-run";
const type = types.find((row) => row.purpose === PURPOSE)!;
const key = type.tag?.key ?? type.key;
const part = (
  name: string,
  step: string,
  move: string,
  role: "asker" | "asked",
  text: string,
  after?: string,
): BankPart => ({
  key: `said-again.${name}`,
  text,
  uses: [
    {
      subject: "scene",
      step: step as never,
      move,
      role,
      purpose: PURPOSE,
      key,
      ...(after ? { after } : {}),
    },
  ],
});
const PARTS: BankPart[] = [
  part(
    "narrate",
    "narrate",
    "narrate",
    "narrator" as never,
    "{name} stops by after supper.",
  ),
  part(
    "state",
    "state",
    "request",
    "asker",
    "Nobody has filed for {office} yet. Will you?",
  ),
  part(
    "agree",
    "reply",
    "agree",
    "asked",
    "Then I'll file for {office}.",
    "request",
  ),
  part(
    "decline",
    "reply",
    "decline",
    "asked",
    "Not {office}, and not this year.",
    "request",
  ),
  part(
    "thank",
    "follow",
    "thank",
    "asker",
    "Good. I'll tell the {office} committee tonight.",
    "agree",
  ),
  part(
    "accept",
    "follow",
    "accept",
    "asker",
    "Then someone else serves as {office}.",
    "decline",
  ),
];

const lines = (node: TreeNode): string[] => [
  ...node.lines.map((line) => line.text),
  ...node.replies.flatMap((reply) => [
    reply.line.text,
    ...(reply.next ? lines(reply.next) : []),
  ]),
  ...(node.end?.close ? [node.end.close.text] : []),
];

describe("an office said once in a scene", () => {
  it("is said in full the first time and short after, and whole where it names something longer", () => {
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      facts,
      {},
      { ...HELD, parts: PARTS },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    const office = facts.office!.text;
    const talk = result.talk;
    expect(talk.state.text).toContain(office);
    const after = lines(talk.tree);
    // Said again at a phrase's end, the phrase drops (the CTO, Dec 2, 11:10:
    // "a slot said again in a tail phrase drops the phrase"); elsewhere the
    // office is said the way people say it.
    expect(after).toContain("Then I'll file.");
    expect(after).toContain("Not the commission seat, and not this year.");
    expect(after).toContain(`Good. I'll tell the ${office} committee tonight.`);
    // Said as a title ("as {office}"), it keeps its full words.
    expect(after).toContain(`Then someone else serves as ${office}.`);
    expect(after.filter((text) => text.includes("the the "))).toEqual([]);
  });

  it("counts only what was said on the path: a reply that names it first shortens what follows it, and an option not picked does not", () => {
    const parts: BankPart[] = [
      part(
        "narrate-2",
        "narrate",
        "narrate",
        "narrator" as never,
        "{name} stops by after supper.",
      ),
      part(
        "state-2",
        "state",
        "request",
        "asker",
        "Will you file this year, {first}?",
      ),
      part("agree-2", "reply", "agree", "asked", "Yes, I will.", "request"),
      part(
        "decline-2",
        "reply",
        "decline",
        "asked",
        "Not for {office}.",
        "request",
      ),
      part(
        "thank-2",
        "follow",
        "thank",
        "asker",
        "Then {office} has a candidate.",
        "agree",
      ),
      part(
        "accept-2",
        "follow",
        "accept",
        "asker",
        "Then {office} waits.",
        "decline",
      ),
    ];
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      facts,
      {},
      { ...HELD, parts },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    const office = facts.office!.text;
    const answer = (move: string) =>
      result.talk.tree.replies.find((row) => row.line.move === move)!.next!
        .lines[0]!.text;
    // Nothing on the yes path named it: the decline offered beside it was not said.
    expect(answer("agree")).toBe(`Then ${office} has a candidate.`);
    // The no named it first: the answer to it says it short.
    expect(answer("decline")).toBe("Then the commission seat waits.");
  });

  it("keeps the town's name, says it 'here' at a phrase's end, and says the opponent once and then their surname", () => {
    const parts: BankPart[] = [
      part(
        "narrate-3",
        "narrate",
        "narrate",
        "narrator" as never,
        "{name} stops by after supper.",
      ),
      part(
        "state-3",
        "state",
        "request",
        "asker",
        "People in {place} want to beat {opponent}. Will you run?",
      ),
      part(
        "agree-3",
        "reply",
        "agree",
        "asked",
        "For {place}, yes. I can beat {opponent}.",
        "request",
      ),
      part(
        "decline-3",
        "reply",
        "decline",
        "asked",
        "Not this year.",
        "request",
      ),
      part(
        "thank-3",
        "follow",
        "thank",
        "asker",
        "Then {place} has a race, and {opponent} has a fight.",
        "agree",
      ),
      part(
        "accept-3",
        "follow",
        "accept",
        "asker",
        "Then {opponent} walks in, and nobody runs in {place}.",
        "decline",
      ),
    ];
    const withOpponent = {
      ...facts,
      place: { text: "Millbrook", sourceRecordIds: ["test:place"] },
      opponent: {
        text: "Dana Lee, a member of the council",
        bare: "Dana Lee",
        sourceRecordIds: ["test:opponent"],
      },
    };
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      withOpponent,
      {},
      { ...HELD, parts },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    expect(result.talk.state.text).toContain("Millbrook");
    expect(result.talk.state.text).toContain(
      "Dana Lee, a member of the council",
    );
    const all = lines(result.talk.tree);
    // A place said again keeps its name, and is "here" where a phrase ends
    // on it (the CTO, Dec 2, 11:10: "never 'the town'").
    expect(all).toContain("For Millbrook, yes. I can beat Lee.");
    expect(all).toContain("Then Millbrook has a race, and Lee has a fight.");
    expect(all).toContain("Then Lee walks in, and nobody runs here.");
  });

  it("says a payment once and then 'it'", () => {
    const parts: BankPart[] = [
      part(
        "narrate-4",
        "narrate",
        "narrate",
        "narrator" as never,
        "{name} stops by after supper.",
      ),
      part(
        "state-4",
        "state",
        "request",
        "asker",
        "We have to talk about {payment}. Will you help?",
      ),
      part(
        "agree-4",
        "reply",
        "agree",
        "asked",
        "I'll settle {payment} with you this week.",
        "request",
      ),
      part(
        "decline-4",
        "reply",
        "decline",
        "asked",
        "Not this week.",
        "request",
      ),
      part(
        "thank-4",
        "follow",
        "thank",
        "asker",
        "{payment} is behind us.",
        "agree",
      ),
      part(
        "accept-4",
        "follow",
        "accept",
        "asker",
        "Then we'll talk about it again.",
        "decline",
      ),
    ];
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      {
        ...facts,
        payment: { text: "the March rent", sourceRecordIds: ["test:payment"] },
      },
      {},
      { ...HELD, parts },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    expect(result.talk.state.text).toContain("the March rent");
    const all = lines(result.talk.tree);
    expect(all).toContain("I'll settle it with you this week.");
    expect(all).toContain("It is behind us.");
  });

  it("says a day once, then drops 'on' it at a phrase's end or says 'then'", () => {
    const parts: BankPart[] = [
      part(
        "narrate-5",
        "narrate",
        "narrate",
        "narrator" as never,
        "{name} stops by after supper.",
      ),
      part(
        "state-5",
        "state",
        "request",
        "asker",
        "We meet on {day}. Will you come?",
      ),
      part(
        "agree-5",
        "reply",
        "agree",
        "asked",
        "I'll be there on {day}.",
        "request",
      ),
      part(
        "decline-5",
        "reply",
        "decline",
        "asked",
        "I can't make it on {day}, and I'm sorry.",
        "request",
      ),
      part(
        "thank-5",
        "follow",
        "thank",
        "asker",
        "Good. I'll look for you.",
        "agree",
      ),
      part(
        "accept-5",
        "follow",
        "accept",
        "asker",
        "Call me before {day} if you change your mind.",
        "decline",
      ),
    ];
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      {
        ...facts,
        day: { text: "March 20", sourceRecordIds: ["test:day"] },
      },
      {},
      { ...HELD, parts },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    expect(result.talk.state.text).toContain("March 20");
    const all = lines(result.talk.tree);
    expect(all).toContain("I'll be there.");
    expect(all).toContain("I can't make it, and I'm sorry.");
    expect(all).toContain("Call me before then if you change your mind.");
  });

  it("says a party once in the talk, then 'the party' wherever the line names it, though the narrator named it first", () => {
    const parts: BankPart[] = [
      part(
        "narrate-6",
        "narrate",
        "narrate",
        "narrator" as never,
        "{name} from the {party} Party stops by after supper.",
      ),
      part(
        "state-6",
        "state",
        "request",
        "asker",
        "The {party} Party meets next week. Will you come?",
      ),
      part(
        "agree-6",
        "reply",
        "agree",
        "asked",
        "Who comes to the {party} Party's meetings?",
        "request",
      ),
      part(
        "decline-6",
        "reply",
        "decline",
        "asked",
        "I'd rather not come to a {party} Party meeting.",
        "request",
      ),
      part(
        "thank-6",
        "follow",
        "thank",
        "asker",
        "People from the {party} Party, mostly.",
        "agree",
      ),
      part(
        "accept-6",
        "follow",
        "accept",
        "asker",
        "The {party} Party won't push you on it.",
        "decline",
      ),
    ];
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      {
        ...facts,
        party: { text: "Democratic", sourceRecordIds: ["test:party"] },
      },
      {},
      { ...HELD, parts },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    expect(result.talk.state.text).toContain("The Democratic Party meets");
    const all = lines(result.talk.tree);
    expect(all).toContain("Who comes to the party's meetings?");
    expect(all).toContain("I'd rather not come to a party meeting.");
    expect(all).toContain("People from the party, mostly.");
    expect(all).toContain("The party won't push you on it.");
  });

  it("says an issue once, then 'it' (the second time in one line too), and calls the asker by their given name to their face", () => {
    const parts: BankPart[] = [
      part(
        "narrate-5",
        "narrate",
        "narrate",
        "narrator" as never,
        "{name} stops by after supper.",
      ),
      part(
        "state-5",
        "state",
        "request",
        "asker",
        "People keep asking me about {issue}. Will you run on {issue}?",
      ),
      part(
        "agree-5",
        "reply",
        "agree",
        "asked",
        "Yes, {name}. I'll run on {issue}.",
        "request",
      ),
      part(
        "decline-5",
        "reply",
        "decline",
        "asked",
        "Not this year, {name}.",
        "request",
      ),
      part(
        "thank-5",
        "follow",
        "thank",
        "asker",
        "{issue} is the fight, then.",
        "agree",
      ),
      part(
        "accept-5",
        "follow",
        "accept",
        "asker",
        "Then I'll ask around.",
        "decline",
      ),
    ];
    const issue = "a higher minimum wage";
    const result = composeSceneTalk(
      core,
      director,
      { askerId, askedId },
      type,
      { ...facts, issue: { text: issue, sourceRecordIds: ["test:issue"] } },
      {},
      { ...HELD, parts },
    );
    if (result.kind !== "composed") throw new Error(result.reason);
    // Story Speeches' grades, Dec 2: the issue nine times in one scene and
    // twice in one line; "How many hours a week can you give, Pat Rivera?"
    const given = core.people.get(askerId)!.givenName;
    expect(result.talk.state.text).toBe(
      `People keep asking me about ${issue}. Will you run on it?`,
    );
    const all = lines(result.talk.tree);
    expect(all).toContain(`Yes, ${given}. I'll run on it.`);
    expect(all).toContain(`Not this year, ${given}.`);
    expect(all).toContain("It is the fight, then.");
    expect(all.filter((text) => text.includes(issue))).toEqual([]);
  });
});
