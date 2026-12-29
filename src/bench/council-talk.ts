import page from "../../data/english/pages/A003.json" with { type: "json" };
import facts from "../../data/english/pages/facts.json" with { type: "json" };
import type { CoreState, PersonId } from "../core2/types";
import type { Conversation, ConversationLine } from "../director/conversation";
import { heardVoice, speakerVoice } from "../director/speaker-voice";
import type { WrittenPage } from "../director/pages/page-format";
import {
  PART,
  answerTalk,
  holds,
  meaningsFor,
  partNamed,
  silentTalk,
  viewTalk,
  type MeaningRow,
  type Spoken,
} from "../director/pages/page-talk";
import { pageWorld, type PageMoment } from "../director/pages/page-world";
import { councilRoll } from "../director/pages/world/law";
import type { meetingSceneView } from "./office";

const book = page as unknown as WrittenPage;
const means = meaningsFor(book.code, facts.rows as unknown as MeaningRow[]);
const needs = means(PART, 48)?.needs;
type Scene = NonNullable<ReturnType<typeof meetingSceneView>>;
type Here = PageMoment["at"];
export type CouncilConversation = Conversation & {
  council?: {
    billId: string;
    meetingId: string;
    date: string;
    part: string;
    voice: number;
  };
};

function exchange(m: PageMoment, part: string) {
  const world = pageWorld(m);
  if (part === "START" && (!needs || holds(world, needs) !== true)) return;
  const talk = partNamed(book, part)?.talks[0];
  if (!talk) return;
  const view = viewTalk(talk, means, world);
  if (!view) return;
  const choices = view.picks.map((p) => ({
    key: "A003:" + p.at,
    text: p.text,
    move: "plain",
    answers: "A003",
    lie: false,
    sourceRecordIds: ["A003:" + p.at, m.recordId!],
  }));
  return { talk, view, choices, world };
}

/** Offer a speaker on the item they voted on, before leaving the meeting. */
export function councilItems(
  core: CoreState,
  playerId: PersonId,
  at: Here,
  scene: Scene,
) {
  return scene.items.map((item) => ({
    ...item,
    afterRoll:
      scene.seated &&
      item.takenUp &&
      at.meetingId === scene.id &&
      at.date === scene.date
        ? scene.people.flatMap(({ personId }) => {
            const themId = personId as PersonId;
            if (
              !scene.members.some((x) => x.key === themId && !x.you) ||
              speakerVoice(core, themId) === undefined
            )
              return [];
            return exchange(
              {
                core,
                playerId,
                themId,
                at,
                byPhone: false,
                recordId: item.billId,
              },
              "START",
            )
              ? [themId]
              : [];
          })
        : [],
  }));
}
const spoken = (
  rows: readonly Spoken[],
  speakerId: PersonId,
  billId: string,
): ConversationLine[] =>
  rows.map(({ at, text }) => ({
    speakerId,
    subjectId: "A003",
    kind: "A003",
    act: "tell",
    text,
    sourceRecordIds: ["A003:" + at, billId, speakerId],
  }));
export function openCouncil(
  core: CoreState,
  playerId: PersonId,
  otherId: PersonId,
  at: Here,
  scene: Scene,
  billId: string,
  meetingId: string,
): CouncilConversation | undefined {
  if (
    !meetingId ||
    scene.id !== meetingId ||
    !councilItems(core, playerId, at, scene).some(
      (item) => item.billId === billId && item.afterRoll.includes(otherId),
    )
  )
    return;
  const part = "START";
  const start = exchange(
    { core, playerId, themId: otherId, at, byPhone: false, recordId: billId },
    part,
  );
  const voice = speakerVoice(core, otherId);
  if (
    !start?.view.opens.lines.length ||
    voice === undefined ||
    !heardVoice(core, otherId, voice)
  )
    return;
  return {
    playerId,
    otherId,
    presentIds: scene.people.map((p) => p.personId as PersonId),
    lines: spoken(start.view.opens.lines, otherId, billId),
    choices: start.choices,
    used: [],
    recorded: [],
    lies: [],
    topics: ["A003"],
    minuteOfDay: at.minuteOfDay,
    council: { billId, meetingId, part, voice, date: at.date },
  };
}
export function answerCouncil(
  core: CoreState,
  c: CouncilConversation,
  at: Here,
  key: string | null,
): CouncilConversation {
  const held = c.council;
  if (
    !held ||
    !c.choices.length ||
    held.meetingId !== at.meetingId ||
    held.date !== at.date ||
    c.minuteOfDay !== at.minuteOfDay ||
    speakerVoice(core, c.otherId) !== held.voice ||
    !core.people.get(c.playerId)?.alive
  )
    throw new Error("Not an offered line");
  const m = {
    core,
    playerId: c.playerId,
    themId: c.otherId,
    at,
    byPhone: false,
    recordId: held.billId,
  };
  const roll = councilRoll(m);
  if (!roll?.carried || roll.player !== "yes" || roll.other !== "yes")
    throw new Error("Not an offered line");
  // The actual introduction makes this no longer a first meeting. Keep only
  // the already-open branch; recheck the room and roll on every reply.
  const world = pageWorld(m);
  const talk = partNamed(book, held.part)!.talks[0]!;
  const pick = c.choices.find((p) => p.key === key);
  const reply =
    key === null
      ? silentTalk(talk, means, world)
      : pick && answerTalk(talk, Number(pick.key.split(":")[1]), means, world);
  // The page has them say nothing to a silence: the talk is over.
  if (!reply && key === null) return { ...c, choices: [] };
  if (!reply) throw new Error("Not an offered line");
  const said: ConversationLine[] = pick
    ? [
        {
          speakerId: c.playerId,
          subjectId: "A003",
          kind: "A003",
          act: "answer",
          text: pick.text,
          sourceRecordIds: pick.sourceRecordIds,
        },
      ]
    : [];
  const next = reply.goes && exchange(m, reply.goes);
  return {
    ...c,
    council: { ...held, part: reply.goes ?? held.part },
    lines: [
      ...c.lines,
      ...said,
      ...spoken(reply.lines, c.otherId, held.billId),
    ],
    choices: next ? next.choices : [],
  };
}
