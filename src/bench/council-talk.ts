import cutPage from "../../data/english/pages/H128b.json" with { type: "json" };
import { councilCut } from "../director/pages/world/law";
import vetoPage from "../../data/english/pages/A007.json" with { type: "json" };
import { councilVeto } from "../director/pages/world/law";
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

const cutBook = cutPage as unknown as WrittenPage;
const cutMeans = meaningsFor(
  cutBook.code,
  facts.rows as unknown as MeaningRow[],
);
function cutExchange(m: PageMoment, part?: number) {
  const decision = councilCut(m);
  if (!decision) return;
  const at = part ?? decision.part;
  if (
    !(decision.part === 271 ? [271, 284, 295, 321, 324] : [380, 386]).includes(
      at,
    )
  )
    return;
  const rules = cutMeans(PART, at)?.needs,
    world = pageWorld(m);
  const talk = cutBook.parts.find((p) => p.at === at)?.talks[0];
  if (!rules || !talk || holds(world, rules) !== true) return;
  const view = viewTalk(talk, cutMeans, world);
  if (!view) return;
  const choices = view.picks.map((p) => ({
    key: "H128b:" + p.at,
    text: p.text,
    move: "plain",
    answers: "H128b",
    lie: false,
    sourceRecordIds: ["H128b:" + p.at, m.recordId!],
  }));
  return { decision, at, choices, view, world, talk };
}
function openCut(m: PageMoment, part?: number) {
  let beat = cutExchange(m, part);
  if (!beat) return;
  const lines = [...beat.view.opens.lines];
  if (!beat.choices.length) {
    const next = beat.at === 321 ? 324 : beat.at === 380 ? 386 : undefined;
    if (!next) return;
    beat = cutExchange(m, next);
    if (!beat) return;
    lines.push(...beat.view.opens.lines);
  }
  return { ...beat, lines };
}

const vetoMeans = meaningsFor(
  vetoPage.code,
  facts.rows as unknown as MeaningRow[],
);
function vetoExchange(m: PageMoment) {
  const decision = councilVeto(m);
  if (!decision) return;
  const part = (vetoPage as unknown as WrittenPage).parts.find(
    (p) => p.at === decision.part,
  );
  const talk = part?.talks[0],
    rules = part && vetoMeans(PART, part.at)?.needs,
    world = pageWorld(m);
  if (!talk || !rules || holds(world, rules) !== true) return;
  const view = viewTalk(talk, vetoMeans, world);
  if (!view) return;
  const choices = view.picks.map((p) => ({
    key: "A007:" + p.at,
    text: p.text,
    move: "plain",
    answers: "A007",
    lie: false,
    sourceRecordIds: ["A007:" + p.at, m.recordId!],
  }));
  return { talk, view, choices, world, decision };
}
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
    cutTalk: scene.seated
      ? scene.people.flatMap(({ personId }) => {
          const themId = personId as PersonId;
          return scene.members.some((x) => x.key === themId && !x.you) &&
            openCut({
              core,
              playerId,
              themId,
              at,
              byPhone: false,
              recordId: item.billId,
            })
            ? [themId]
            : [];
        })
      : [],
    vetoTalk:
      scene.seated && item.takenUp
        ? scene.people.flatMap(({ personId }) => {
            const themId = personId as PersonId;
            if (
              !scene.members.some((x) => x.key === themId && !x.you) ||
              speakerVoice(core, themId) === undefined
            )
              return [];
            return vetoExchange({
              core,
              playerId,
              themId,
              at,
              byPhone: false,
              recordId: item.billId,
            })
              ? [themId]
              : [];
          })
        : [],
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
  code = "A003",
): ConversationLine[] =>
  rows.map(({ at, text }) => ({
    speakerId,
    subjectId: code,
    kind: code,
    act: "tell",
    text,
    sourceRecordIds: [code + ":" + at, billId, speakerId],
  }));
export function openCouncil(
  core: CoreState,
  playerId: PersonId,
  otherId: PersonId,
  at: Here,
  scene: Scene,
  billId: string,
  meetingId: string,
  code: string,
): CouncilConversation | undefined {
  if (
    !meetingId ||
    scene.id !== meetingId ||
    !councilItems(core, playerId, at, scene).some(
      (item) =>
        item.billId === billId &&
        (code === "H128b"
          ? item.cutTalk
          : code === "A007"
            ? item.vetoTalk
            : item.afterRoll
        ).includes(otherId),
    )
  )
    return;
  const cut =
    code === "H128b"
      ? openCut({
          core,
          playerId,
          themId: otherId,
          at,
          byPhone: false,
          recordId: billId,
        })
      : undefined;
  const veto =
    code === "A007"
      ? vetoExchange({
          core,
          playerId,
          themId: otherId,
          at,
          byPhone: false,
          recordId: billId,
        })
      : undefined;
  const part = cut
    ? "H128b:" + cut.at
    : veto
      ? "A007:" + veto.decision.part
      : "START";
  const start =
    code === "H128b"
      ? cut
      : code === "A007"
        ? veto
        : exchange(
            {
              core,
              playerId,
              themId: otherId,
              at,
              byPhone: false,
              recordId: billId,
            },
            part,
          );
  const voice = speakerVoice(core, otherId);
  if (
    !start ||
    !(cut?.lines ?? start.view.opens.lines).length ||
    voice === undefined ||
    !heardVoice(core, otherId, voice)
  )
    return;
  return {
    playerId,
    otherId,
    presentIds: scene.people.map((p) => p.personId as PersonId),
    lines: spoken(cut?.lines ?? start.view.opens.lines, otherId, billId, code),
    choices: start.choices,
    used: [],
    recorded: [],
    lies: [],
    topics: [code],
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
  if (held.part.startsWith("H128b:")) {
    const current = cutExchange(m, Number(held.part.split(":")[1]));
    if (!current) throw new Error("Not an offered line");
    const { talk, world, decision } = current;
    const pick = current.choices.find((p) => p.key === key);
    const answer =
      key === null
        ? silentTalk(talk, cutMeans, world)
        : pick &&
          answerTalk(talk, Number(pick.key.split(":")[1]), cutMeans, world);
    if (!answer) throw new Error("Not an offered line");
    const next =
      current.at === 271
        ? 284
        : current.at === 284
          ? 295
          : current.at === 295
            ? 321
            : undefined;
    const more = next && openCut(m, next);
    if (next && !more) throw new Error("Not an offered line");
    const said: ConversationLine[] = pick
      ? [
          {
            speakerId: c.playerId,
            subjectId: "H128b",
            kind: "H128b",
            act: "answer",
            text: pick.text,
            sourceRecordIds: pick.sourceRecordIds,
          },
        ]
      : [];
    if (!more)
      decision.rows.put({
        id: decision.id,
        part: decision.part,
        key: key ?? "silent",
        date: at.date,
        voice: held.voice,
        line: decision.line,
        amount: decision.amount,
      });
    return {
      ...c,
      council: { ...held, part: "H128b:" + (more?.at ?? current.at) },
      lines: [
        ...c.lines,
        ...said,
        ...spoken(
          [...answer.lines, ...(more?.lines ?? [])],
          c.otherId,
          held.billId,
          "H128b",
        ),
      ],
      choices: more?.choices ?? [],
    };
  }

  if (held.part.startsWith("A007:")) {
    const current = vetoExchange(m);
    if (!current || held.part !== "A007:" + current.decision.part)
      throw new Error("Not an offered line");
    const { talk, world, decision } = current;
    const pick = current.choices.find((x) => x.key === key);
    const answer =
      key === null
        ? silentTalk(talk, vetoMeans, world)
        : pick &&
          answerTalk(talk, Number(pick.key.split(":")[1]), vetoMeans, world);
    if (!answer) throw new Error("Not an offered line");
    const said: ConversationLine[] = pick
      ? [
          {
            speakerId: c.playerId,
            subjectId: "A007",
            kind: "A007",
            act: "answer",
            text: pick.text,
            sourceRecordIds: pick.sourceRecordIds,
          },
        ]
      : [];
    decision.rows.put({
      id: decision.id,
      part: decision.part,
      key: key ?? "silent",
      date: at.date,
      voice: held.voice,
    });
    return {
      ...c,
      lines: [
        ...c.lines,
        ...said,
        ...spoken(answer.lines, c.otherId, held.billId, "A007"),
      ],
      choices: [],
    };
  }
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
