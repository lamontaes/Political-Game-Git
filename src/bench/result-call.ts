import { applyCoreEvent } from "../core2/state";
import { answerTo, keepsAt, pageAt } from "../director/pages/spots";
import { keepVoice } from "../director/speaker-voice";
import { electionNight, resultMomentOf } from "./election-night";
import { fullName } from "../english/said-as";
import { state, requireCore } from "./session-state";

type Night = NonNullable<ReturnType<typeof electionNight>>;

// Only a live result on the world date can initiate a call. The returns
// screen also allows yesterday's paper; that must never backdate a reply.
function context(night: Night) {
  const core = requireCore(),
    playerId = state.player?.personId,
    packet = state.player?.packet;
  if (
    !playerId ||
    !packet ||
    !state.director ||
    core.date !== night.date ||
    !night.settled ||
    !night.mine ||
    !night.scene
  )
    return;
  const { recordId, contestId } = night;
  const watched = playerId + "|" + contestId;
  if (state.nightsWatched.has(watched)) return;
  const themId = core.durableLog.get(recordId)?.facts?.winnerId;
  const winner = themId && core.people.get(themId);
  if (!themId || !winner) return;
  const momentId = resultMomentOf(state.director, playerId, recordId);
  const entry = state.director.ledger.people
    .get(playerId)
    ?.schedule.find((x) => x.momentId === momentId);
  if (!entry?.bindings.some((b) => b.typeKey === "race-lost")) return;
  const moment = {
    core,
    playerId,
    themId,
    recordId,
    contestId,
    subject: "outgoing",
    byPhone: true,
    at: {
      date: core.date,
      minuteOfDay: packet.at.minuteOfDay,
      outing: false,
      roomId: night.scene.place,
    },
  };
  const page = pageAt(moment, "result-call");
  if (!page || page === "none") return;
  const key = page.spot.page + ":" + recordId + ":" + playerId;
  const receipt = core.durableLog.get(key);
  if (entry.answered?.includes("race-lost") && !receipt) return;
  const contact = {
    id: themId,
    name: fullName(winner),
  };
  return {
    core,
    entry,
    moment,
    page,
    contact,
    key,
    receipt,
    watched,
    clock: packet.at,
  };
}

function connected(c: NonNullable<ReturnType<typeof context>>) {
  return { contact: c.contact, view: c.page.view };
}

export function callOffer(night: Night) {
  const c = context(night);
  if (!c) return;
  if (!c.receipt) return { contact: c.contact };
  if (c.receipt.facts?.connected === "yes") return connected(c);
}

export function resultCall(url: URL) {
  const core = requireCore(),
    playerId = state.player?.personId;
  const night = playerId && electionNight(core, playerId);
  const c = night ? context(night) : undefined;
  const q = url.searchParams;
  if (
    !night ||
    !c ||
    q.get("contestId") !== night.contestId ||
    q.get("to") !== c.contact.id ||
    q.get("id") !== playerId
  )
    return null;
  const { entry, moment, key, watched, contact } = c;
  const source = {
    tag: "SOURCED" as const,
    citation: "Election result call " + night.recordId,
    asOf: core.date,
  };
  const event = {
    date: core.date,
    personIds: [moment.playerId, moment.themId],
    placeId: core.people.get(moment.playerId)!.placeId,
    source,
  };
  const facts = {
    causeId: night.recordId,
    contestId: night.contestId,
    page: c.page.spot.page,
    caller: moment.playerId,
    recipient: moment.themId,
    clockDate: c.clock.date,
    minute: String(c.clock.minuteOfDay),
  };
  const action = q.get("action");
  if (action === "close" && !c.receipt) {
    // Closing the count is not a refusal, nor permission to ask again via the old scene.
    entry.answered = [...(entry.answered ?? []), "race-lost"];
    state.nightsWatched.add(watched);
    return { closed: true };
  }
  if (action === "dial") {
    if (c.receipt) return null;
    const open = connected(c);
    if (!open) return null;
    applyCoreEvent(core, {
      ...event,
      id: key,
      kind: "election.call",
      facts: {
        ...facts,
        connected: "yes",
        opening: String(c.page.view.opens.lines[0]!.at),
      },
    });
    entry.answered = [...(entry.answered ?? []), "race-lost"];
    keepVoice(core, moment.themId);
    return open;
  }
  if (c.receipt?.facts?.connected !== "yes") return null;
  if (action === "leave") {
    applyCoreEvent(core, {
      ...event,
      id: key + ":leave",
      kind: "election.call-ended",
      facts: { ...facts, callId: key, unanswered: "yes" },
    });
    state.nightsWatched.add(watched);
    return { closed: true };
  }
  if (action !== "reply") return null;
  const pick = q.get("pick");
  const choice = pick === "silent" ? null : Number(pick);
  const line = c.page.view.picks.find((x) => x.at === choice);
  if (choice !== null && !line) return null;
  const answer = answerTo(c.page, choice);
  if (!pick || !answer) return null;
  const id = key + ":reply";
  if (core.eventIds.has(id)) return null;
  applyCoreEvent(core, {
    ...event,
    id,
    kind: "scene.reply",
    facts: {
      ...facts,
      typeKey: "race-lost",
      callId: key,
      pick,
      answer: String(answer.lines[0]!.at),
      ...(line && !line.act ? { line: line.text } : {}),
      ...(keepsAt(c.page, "conceded", choice) ? { conceded: "yes" } : {}),
    },
  });
  entry.replies = [...(entry.replies ?? []), id];
  state.nightsWatched.add(watched);
  return { contact, answer, recordId: id };
}
