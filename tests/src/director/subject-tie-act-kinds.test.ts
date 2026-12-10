/**
 * A talk asks, for each story and each of its two people, whether the person
 * has a recorded act of their own on the story's bill or question
 * (`storyTie`). It used to read the person's whole played history for that,
 * told row by row, and a room of people made a press of Day, Week or Continue
 * wait seconds on the scene read (Renee, Marietta OH, Sep 2: 20 s). It reads
 * only the act kinds now. The same acts come back in the same order for every
 * person of a played world: that is shown by the records read of a drawn,
 * played world in the pull request, not here.
 */
import { afterEach, expect, it, vi } from "vitest";
import { piecesInput } from "../../support/core-pieces-fixture";
import { createLifeCore } from "../../../src/core2/life";
import type { PersonId } from "../../../src/core2/types";
import type { Story } from "../../../src/core2/modules/news";
import type * as PastHistory from "../../../src/core2/past-history";

const asked: { scope: unknown; ask: Record<string, unknown> }[] = [];
vi.mock("../../../src/core2/past-history", async (importOriginal) => {
  const real = await importOriginal<typeof PastHistory>();
  return {
    ...real,
    historyOf: (
      core: never,
      scope: never,
      ask: Record<string, unknown> = {},
    ) => {
      asked.push({ scope, ask });
      return real.historyOf(core, scope, ask);
    },
  };
});

afterEach(() => {
  asked.length = 0;
});

it("reads only a person's own act kinds when it looks for their act on a story", async () => {
  const { storyTie } = await import("../../../src/director/subject-tie");
  const core = createLifeCore(piecesInput());
  const story = {
    id: "story:1",
    topic: "question.x",
    facts: { billId: "bill:1" },
  } as unknown as Story;
  storyTie(core, story, "actor" as PersonId, "actor" as PersonId);
  const reads = asked.filter(
    (read) => (read.ask.from as string | undefined) === "played",
  );
  expect(reads.length).toBeGreaterThan(0);
  for (const read of reads)
    expect(read.ask.kinds).toEqual([
      "office.voted",
      "office.introduced",
      "public-comment",
      "vote-recorded",
    ]);
});

it("reads each person's acts once for the stories one talk walks, and finds the same act", async () => {
  const { storyTie } = await import("../../../src/director/subject-tie");
  const core = createLifeCore(piecesInput());
  const actor = "actor" as PersonId;
  // One recorded vote of the actor's on a bill the third story covers.
  const voteId = "log:vote-1";
  core.durableLog.set(
    voteId as never,
    {
      id: voteId,
      kind: "office.voted",
      date: core.date,
      personIds: [actor],
      facts: { billId: "bill:3" },
    } as never,
  );
  core.logByPerson.set(actor, new Set([voteId]));
  core.logByKind.set("office.voted" as never, new Set([voteId]));
  const stories = [1, 2, 3, 4].map(
    (n) =>
      ({
        id: `story:${n}`,
        topic: `question.${n}`,
        facts: { billId: `bill:${n}` },
      }) as unknown as Story,
  );
  const played = () =>
    asked.filter((read) => (read.ask.from as string | undefined) === "played")
      .length;
  const alone = stories.map((story) => storyTie(core, story, actor, actor));
  const readsAlone = played();
  asked.length = 0;
  const memo = new Map();
  const kept = stories.map((story) =>
    storyTie(core, story, actor, actor, memo),
  );
  expect(kept).toEqual(alone);
  // The story that covers the actor's vote is the one tied by it.
  expect(kept[2]).toEqual({ kind: "stand", recordIds: ["story:3", voteId] });
  expect(kept.filter((tie) => tie === null).length).toBe(3);
  // Four stories read the actor's acts for the speaker and the hearer each
  // without a memo, and once with one.
  expect(readsAlone).toBeGreaterThan(played());
  expect(played()).toBe(1);
});
