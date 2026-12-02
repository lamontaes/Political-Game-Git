/**
 * The interview's follow-up (owner, Dec 1, Desk Q12: interviews of 8 to 15
 * exchanges "with follow-ups that push on his answers"; the CTO, Dec 2): after
 * the asker takes an answer in, they push on it in words written for that
 * answer's move, the player answers again, and the answer given last is the
 * one on the record. With no push line the sitting moves on as before. The
 * push lines are the test's own; the bank's are Story Campaign's.
 */
import { describe, expect, it } from "vitest";
import {
  CONVERSATION_DATA,
  type Conversation,
  type ConversationData,
} from "../../../src/director/conversation";
import {
  declineInSitting,
  openSitting,
  saySitting,
  type SittingRow,
} from "../../../src/director/sitting";
import {
  NAMED_QUESTIONS,
  questionAbout,
} from "../../../src/english/question-names";
import type { InterviewAnswer } from "../../../src/core2/modules/press";
import { askedId, askerId, core } from "../../support/scene-talk-fixture";

const questions = NAMED_QUESTIONS.filter((name) => questionAbout(name)).slice(
  0,
  2,
);

const pushed: ConversationData = {
  ...CONVERSATION_DATA,
  subjects: {
    ...(CONVERSATION_DATA as unknown as { subjects: Record<string, unknown> })
      .subjects,
    ...Object.fromEntries(
      ["plain", "further", "turn", "brief"].map((move) => [
        `interview-push-${move}`,
        {
          ask: [
            {
              key: `push.${move}`,
              part: `sitting-push-test.${move}`,
              text: `People will ask you what that means for {{about}}. What do you tell them?`,
              stages: ["push"],
            },
          ],
        },
      ]),
    ),
  },
} as ConversationData;

// The bank now holds push lines (Story Campaign's); "no push line" is the data
// with every push subject taken out.
const bare = {
  ...CONVERSATION_DATA,
  subjects: Object.fromEntries(
    Object.entries(
      (CONVERSATION_DATA as unknown as { subjects: Record<string, unknown> })
        .subjects,
    ).filter(([name]) => !/-push-/.test(name)),
  ),
} as ConversationData;

function sitting(data: ConversationData): {
  conversation: Conversation;
  published: InterviewAnswer[][];
} {
  const published: InterviewAnswer[][] = [];
  const row: SittingRow = {
    kind: "interview",
    id: "sitting-push-test",
    candidateId: askedId,
    askerId,
    filingId: null,
    contestId: null,
    questions,
    ties: {},
    finish: (_state, answers) => {
      published.push([...answers]);
      return { id: "sitting-push-test:published", recordIds: [] };
    },
  };
  const conversation = {
    playerId: askedId,
    otherId: askerId,
    presentIds: [],
    lines: [],
    choices: [],
    lies: [],
    used: [],
    recorded: [],
    topics: [],
  } as unknown as Conversation;
  openSitting(core, conversation, data, row, 1);
  return { conversation, published };
}

describe("an interview's follow-up", () => {
  it("pushes on an answer, takes a second answer to the same question, then moves on", () => {
    expect(questions.length).toBe(2);
    const { conversation, published } = sitting(pushed);
    const first = conversation.choices[0];
    expect(first).toBeDefined();
    expect(first!.key.startsWith("0:")).toBe(true);
    saySitting(core, conversation, pushed, first!.key);
    // The push is said, and the same question is answered again.
    expect(conversation.lines.at(-1)!.text).toContain("What do you tell them?");
    expect(conversation.choices.length).toBeGreaterThan(0);
    expect(
      conversation.choices.every((row) => row.key.startsWith("0:push:")),
    ).toBe(true);
    expect(conversation.choices.some((row) => row.text === first!.text)).toBe(
      false,
    );
    const second = conversation.choices[0]!;
    saySitting(core, conversation, pushed, second.key);
    // Then the next question, with no push yet.
    expect(conversation.choices.every((row) => row.key.startsWith("1:"))).toBe(
      true,
    );
    // Both questions answered and pushed: the sitting is published once, with
    // the answer given last to each question.
    saySitting(core, conversation, pushed, conversation.choices[0]!.key);
    saySitting(core, conversation, pushed, conversation.choices[0]!.key);
    expect(published.length).toBe(1);
    expect(published[0]!.length).toBe(questions.length);
  });

  it("with no push line, moves to the next question as before", () => {
    const { conversation } = sitting(bare);
    const first = conversation.choices[0]!;
    saySitting(core, conversation, bare, first.key);
    expect(conversation.choices.every((row) => row.key.startsWith("1:"))).toBe(
      true,
    );
  });

  it("silence after a push keeps the answer already given", () => {
    const { conversation, published } = sitting(pushed);
    const first = conversation.choices[0]!;
    saySitting(core, conversation, pushed, first.key);
    declineInSitting(core, conversation, pushed);
    expect(conversation.choices.every((row) => row.key.startsWith("1:"))).toBe(
      true,
    );
    saySitting(core, conversation, pushed, conversation.choices[0]!.key);
    declineInSitting(core, conversation, pushed);
    expect(published.length).toBe(1);
    expect(
      published[0]!.every(
        (answer) => answer.position !== null || answer.move !== "plain",
      ),
    ).toBe(true);
    expect(conversation.sitting!.passed).toBe(false);
  });
});
