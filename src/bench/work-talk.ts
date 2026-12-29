import a1 from "../../data/english/pages/A001.json" with { type: "json" };
import a2 from "../../data/english/pages/A002.json" with { type: "json" };
import facts from "../../data/english/pages/facts.json" with { type: "json" };
import { ownerOfBusiness } from "../core2/business-reads";
import { positionOf } from "../core2/jobs-reads";
import { coreAPI } from "../core2/state";
import { workingNowV1 } from "../core2/player-v1";
import type { CoreState, PersonId } from "../core2/types";
import type { Conversation, ConversationLine } from "../director/conversation";
import { pageWorld, type PageMoment } from "../director/pages/page-world";
import type { WrittenPage, PagePart } from "../director/pages/page-format";
import {
  PART,
  holds,
  meaningsFor,
  viewTalk,
  answerTalk,
  silentTalk,
  partNamed,
  type Spoken,
} from "../director/pages/page-talk";
import { heardVoice, speakerVoice } from "../director/speaker-voice";
import { isOnShift } from "../director/shift";
import { tapOpens } from "./meeting-reason";
import { state, togetherNow, whereNow } from "./session-state";
import { roomIds } from "./scene";
import { visitPlace } from "./places";

const inquiry = a1 as WrittenPage;
const shift = a2 as WrittenPage;
const meanings = new Map(
  [inquiry, shift].map((p) => [
    p.code,
    meaningsFor(p.code, facts.rows as Parameters<typeof meaningsFor>[1]),
  ]),
);
function exchange(
  page: WrittenPage,
  part: PagePart | undefined,
  world: ReturnType<typeof pageWorld>,
) {
  const means = meanings.get(page.code)!;
  const talk = part?.talks[0];
  const needs = part && means(PART, part.at)?.needs;
  if (!talk || !needs || holds(world, needs) !== true) return;
  const view = viewTalk(talk, means, world);
  if (!view) return;
  return {
    view,
    answer: (n: number) => answerTalk(talk, n, means, world),
    silence: () => silentTalk(talk, means, world),
  };
}
function first(page: WrittenPage, moment: PageMoment) {
  const world = pageWorld(moment);
  for (const at of page === inquiry ? [142, 184] : [252]) {
    const start = exchange(
      page,
      page.parts.find((p) => p.at === at),
      world,
    );
    if (start) return { world, start };
  }
}
type Beat = NonNullable<ReturnType<typeof exchange>>;
type Held = {
  page: WrittenPage;
  world: ReturnType<typeof pageWorld>;
  beat?: Beat;
  recordId: string;
  date: string;
  organization: string;
  voice: number;
  reply?: string;
};
export type WorkConversation = Conversation & { work?: Held };

function inRoom(
  core: CoreState,
  id: PersonId,
  themId: PersonId,
  recordId: string,
  page: WrittenPage,
  /** Who the room shows, where the caller has just drawn it. */
  shown?: readonly PersonId[] | "whoever-is-on-duty",
) {
  const at = togetherNow(core, id);
  if (
    !at.roomId ||
    at.outing ||
    at.meetingId ||
    at.date !== core.date ||
    id === themId
  )
    return;
  if (page === inquiry) {
    if (
      state.visit?.organizationId !== at.roomId ||
      state.visit.date !== at.date ||
      core.people.get(id)?.jobId ||
      ownerOfBusiness(coreAPI(core), at.roomId) !== themId
    )
      return;
  } else if (
    state.visit ||
    !workingNowV1(core, id) ||
    core.people.get(id)?.jobId !== recordId ||
    !isOnShift(core, id, at.minuteOfDay, at.roomId, recordId)
  )
    return;
  if (!isOnShift(core, themId, at.minuteOfDay, at.roomId)) return;
  // A visit names everyone on duty. Only six portraits fit the strip.
  // The Jobs question can reach the on-site owner even in a larger shop.
  const presentIds =
    page === inquiry
      ? Object.keys(
          visitPlace(core, id, at.roomId, at.minuteOfDay).names,
        ).filter((person) => person !== id)
      : shown === "whoever-is-on-duty"
        ? // The introduction changes acquaintance order. Recheck the actual
          // on-duty room on reply, even if the speaker moved off the strip.
          roomIds(core, id, state.player?.packet)
        : (shown ?? whereNow(core, id).people.map((p) => p.personId));
  if (!presentIds.includes(themId)) return;
  return { at, presentIds };
}

/** A listing on the Jobs sheet offers the player's own opening question.
 * Looking never introduces anyone or assigns a voice. */
export function askAtWork(core: CoreState, id: PersonId, recordId: string) {
  if (!state.visit || !state.director || state.player?.personId !== id) return;
  if (
    positionOf(coreAPI(core), recordId)?.organizationId !==
    state.visit.organizationId
  )
    return;
  const themId = ownerOfBusiness(coreAPI(core), state.visit.organizationId);
  if (!themId) return;
  const room = inRoom(core, id, themId, recordId, inquiry);
  if (!room || tapOpens(core, state.director, id, themId, room.at) !== "talk")
    return;
  const found = first(inquiry, {
    core,
    playerId: id,
    themId,
    recordId,
    at: room.at,
    byPhone: false,
  });
  const line = found?.start.view.opens.lines[0];
  if (line?.who === "You" && speakerVoice(core, themId) !== undefined)
    return { otherId: themId, text: line.text };
}
function lines(
  c: WorkConversation,
  rows: readonly Spoken[],
): ConversationLine[] {
  const code = c.work!.page.code;
  return rows.map((row) => ({
    speakerId: row.who === "You" ? c.playerId : c.otherId,
    subjectId: code,
    kind: code,
    act: "tell",
    text: row.text,
    sourceRecordIds: [c.work!.recordId, code + ":" + row.at],
    ...(!row.who ? { direction: true } : {}),
  }));
}
function choices(code: string, beat?: Beat) {
  return (beat?.view.picks ?? []).map((p) => ({
    key: code + ":" + p.at,
    text: p.text,
    move: "plain",
    answers: code,
    lie: false,
    sourceRecordIds: [code + ":" + p.at],
  }));
}
/** The page's talk with someone at work, if it has one now. Only looking: nobody is met and no voice is kept. */
export function workTalkFor(
  core: CoreState,
  id: PersonId,
  otherId: PersonId,
  position: string | null,
  shown?: readonly PersonId[],
) {
  const page = position === null ? shift : inquiry;
  const recordId = position ?? core.people.get(id)?.jobId;
  if (!recordId) return;
  const room = inRoom(core, id, otherId, recordId, page, shown);
  if (!room || !room.at.roomId) return;
  const found = first(page, {
    core,
    playerId: id,
    themId: otherId,
    at: room.at,
    recordId,
    byPhone: false,
  });
  const voice = speakerVoice(core, otherId);
  if (
    !found ||
    voice === undefined ||
    !found.start.view.opens.lines.some((l) => l.who === "Them")
  )
    return;
  return { page, recordId, room, roomId: room.at.roomId, found, voice };
}
export function openWork(
  core: CoreState,
  id: PersonId,
  otherId: PersonId,
  position: string | null,
) {
  const offered = workTalkFor(core, id, otherId, position);
  if (!offered || !heardVoice(core, otherId, offered.voice)) return;
  const { page, recordId, room, roomId, found, voice } = offered;
  const c: WorkConversation = {
    playerId: id,
    otherId,
    presentIds: room.presentIds,
    minuteOfDay: room.at.minuteOfDay,
    lines: [],
    choices: choices(page.code, found.start),
    topics: [page.code],
    lies: [],
    used: [],
    recorded: [],
    work: {
      page,
      world: found.world,
      beat: found.start,
      recordId,
      date: room.at.date,
      organization: roomId,
      voice,
    },
  };
  c.lines = lines(c, found.start.view.opens.lines);
  return c;
}
export function workAnswer(
  core: CoreState,
  c: WorkConversation,
  key: string | null,
): WorkConversation {
  const h = c.work;
  if (!h?.beat) throw Error("Not an offered line");
  const room = inRoom(
    core,
    c.playerId,
    c.otherId,
    h.recordId,
    h.page,
    "whoever-is-on-duty",
  );
  if (
    !room ||
    h.organization !== room.at.roomId ||
    h.date !== room.at.date ||
    c.minuteOfDay !== room.at.minuteOfDay ||
    h.voice !== speakerVoice(core, c.otherId)
  )
    throw Error("Not an offered line");
  const pick = h.beat.view.picks.find((p) => h.page.code + ":" + p.at === key);
  const answer =
    key === null ? h.beat.silence() : pick && h.beat.answer(pick.at);
  // The page has them say nothing to a silence: the talk is over.
  if (!answer && key === null)
    return {
      ...c,
      work: { ...h, beat: undefined, reply: undefined },
      choices: [],
    };
  if (!answer) throw Error("Not an offered line");
  const next = answer.goes
    ? exchange(h.page, partNamed(h.page, answer.goes), h.world)
    : undefined;
  if (answer.goes && !next) throw Error("Not an offered line");
  const mine = pick
    ? [{ at: pick.at, text: pick.text, ...(!pick.act ? { who: "You" } : {}) }]
    : [];
  return {
    ...c,
    work: {
      ...h,
      beat: next,
      reply: pick && !pick.act ? (key ?? undefined) : undefined,
    },
    lines: [
      ...c.lines,
      ...lines(c, [
        ...mine,
        ...answer.lines,
        ...(next?.view.opens.lines ?? []),
      ]),
    ],
    choices: choices(h.page.code, next),
  };
}
