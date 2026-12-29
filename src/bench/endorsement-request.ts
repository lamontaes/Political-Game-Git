import { coreAPI, applyCoreEvent } from "../core2/state";
import type { ScheduleEntry } from "../director/scheduling";
import {
  openPage,
  answerPage,
  pageAt,
  type PageConversation,
} from "../director/pages/spots";
import { pendingRequest } from "../director/pages/endorsement";
import type { Offered } from "../director/pages/page-talk";
import { state } from "./session-state";
const code = "B001b";
const unit = "endorsement-ask";
interface Turn {
  conversation?: PageConversation;
  opening: { role: string; text: string; at: number }[];
  picks: readonly Offered[];
  pending?: Offered | undefined;
  finished?: boolean;
}
// The save replays each press, including Back. A preview is never a reply.
const turns = new WeakMap<ScheduleEntry, Turn>();

export function endorsementRequest(momentId: string, action?: string) {
  const { core, director, player } = state;
  const playerId = player?.personId,
    packet = player?.packet;
  if (
    !core ||
    !director ||
    !playerId ||
    packet?.kind !== "stop" ||
    !packet.stop.modules.some(
      (m) => m.moduleId === "p13-story-director" && m.recordId === momentId,
    )
  )
    return;
  const book = director.ledger.people.get(playerId);
  const entry = book?.schedule.find((x) => x.momentId === momentId);
  const recordId = book?.momentsById.get(momentId)?.causeId;
  const binding = entry?.bindings.find((x) => x.typeKey === unit);
  const themId = binding?.roles.find((x) => x.role === "candidate")
    ?.personIds[0];
  if (
    !entry ||
    !recordId ||
    !binding ||
    !themId ||
    entry.outcome === "journal-line" ||
    binding.setting.kind !== "home" ||
    !binding.setting.recordId ||
    binding.openUntil < core.date ||
    entry.stop?.at.date !== core.date ||
    !binding.presentIds.includes(themId) ||
    !binding.presentIds.includes(playerId) ||
    !binding.roles.some(
      (x) => x.role === "you" && x.personIds.includes(playerId),
    )
  )
    return;
  const show = (turn: Turn) => ({
    page: code,
    typeKey: code,
    askerId: themId,
    opening: turn.opening,
    picks: turn.picks,
    pending: turn.pending,
    finished: turn.finished,
  });
  const previous = turns.get(entry);
  if (previous?.finished)
    return action === undefined ? show(previous) : undefined;
  if (entry.answered?.includes(unit) || entry.passed?.[unit]) return;
  const event = core.durableLog.get(recordId);
  const contestId = event?.facts?.contestId;
  if (event?.date !== entry.date || typeof contestId !== "string") return;
  const moment = {
    core,
    playerId,
    themId,
    recordId,
    contestId,
    at: { ...packet.at, outing: false, roomId: binding.setting.recordId },
    byPhone: false,
  };
  if (!pendingRequest(moment)) return;
  const now = previous?.conversation?.page.now ?? pageAt(moment, unit);
  if (!now || now === "none" || now.spot.page !== code) return;
  const { view } = now;
  if (
    !view?.silence ||
    !view.picks.some((p) => p.at === 512) ||
    !view.picks.some((p) => p.at === 514)
  )
    return;
  const spoken = (lines: readonly { text: string; at: number }[]) =>
    lines.map(({ text, at }) => ({ role: "asker", text, at }));
  const turn: Turn = previous ?? {
    opening: spoken(view.opens.lines),
    picks: view.picks,
  };
  if (action === undefined) return show(turn);
  const keep = (next: Turn) => {
    turns.set(entry, next);
    return show(next);
  };
  if (action === "back" && turn.pending)
    return keep({ ...turn, pending: undefined });
  const leave = action === "leave",
    silent = action === "silent";
  const choice = turn.picks.find((p) => String(p.at) === action);
  const confirmed = turn.pending && action === "confirm-" + turn.pending.at;
  if (!leave && !silent && !confirmed) {
    if (!choice || turn.pending) return;
    if (choice.at === 512 || choice.at === 514)
      return keep({ ...turn, pending: choice });
  }
  const pick = confirmed ? turn.pending : choice;
  // Record the first actual turn, never a GET, so a reload gets the same
  // speaker, transcript and one meeting even after the follow-up question.
  const conversation =
    turn.conversation ?? openPage(core, now, binding.presentIds);
  const next = leave
    ? conversation
    : answerPage(core, conversation, pick ? code + ":" + pick.at : null);
  const opening = next.lines.map((l) => ({
    role: l.speakerId === playerId ? "asked" : "asker",
    text: l.text,
    at: Number(l.sourceRecordIds[0]?.split(":")[1]),
  }));
  if (pick?.at === 516) {
    // Paragraph 521 returns to the same question with only 1, 2 and 4.
    const picks = turn.picks.filter((p) => p.at !== 516);
    const following = { ...now, view: { ...now.view, picks } };
    return keep({
      opening,
      picks,
      conversation: { ...next, page: { ...next.page, now: following } },
    });
  }
  if (confirmed && pick) {
    // Only the second, matching press can reach the existing campaign writer.
    const id = code + ":" + momentId;
    if (core.eventIds.has(id)) return;
    applyCoreEvent(core, {
      id,
      date: core.date,
      kind: "scene.reply",
      personIds: [playerId, themId],
      placeId: core.people.get(playerId)!.placeId,
      facts: {
        typeKey: unit,
        causeId: recordId,
        page: code,
        move: pick.at === 512 ? "agree" : "decline",
        line: pick.text,
      },
      source: { tag: "SOURCED", citation: recordId, asOf: core.date },
    });
    entry.replies = [...(entry.replies ?? []), id];
  }
  if (leave || silent)
    entry.passed = { ...entry.passed, [unit]: leave ? "leaving" : "silence" };
  else entry.answered = [...(entry.answered ?? []), unit];
  const cause = director.ledger.people
    .get(playerId)
    ?.momentsById.get(momentId)?.causeId;
  if (cause)
    coreAPI(core).observe(playerId, {
      key: "talk:heard:subject:player-news:" + cause,
      value: "player-news:" + cause,
      learnedAt: core.date,
      sourceId: "scene:" + momentId + ":" + core.date,
      access: "perceived",
    });
  return keep({ opening, picks: [], finished: true });
}
