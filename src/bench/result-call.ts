import { applyCoreEvent } from "../core2/state";
import { openConversation } from "../director/conversation";
import { lossCall } from "../director/pages/world/race";
import { winnerOnLine } from "./loss-call";
import { electionNight, resultMomentOf } from "./election-night";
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
  if (!lossCall(moment)) return;
  const key = "B018:" + recordId + ":" + playerId;
  const receipt = core.durableLog.get(key);
  if (entry.answered?.includes("race-lost") && !receipt) return;
  const contact = {
    id: themId,
    name: winner.givenName + " " + winner.familyName,
  };
  return {
    core,
    entry,
    moment,
    contact,
    key,
    receipt,
    watched,
    clock: packet.at,
  };
}

function connected(c: NonNullable<ReturnType<typeof context>>) {
  const opened = winnerOnLine(c.moment);
  if (!opened?.view) return;
  return { contact: c.contact, view: opened.view };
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
    page: "B018",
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
    const phone = openConversation(core, moment.playerId, moment.themId, {
      byPhone: true,
      phoneOpeningOnly: true,
    });
    const first = phone.lines[0];
    const pickedUp =
      phone.byPhone &&
      phone.otherId === moment.themId &&
      first?.speakerId === moment.themId &&
      first.kind === "greet";
    const open = pickedUp ? connected(c) : undefined;
    if (!open) return null;
    applyCoreEvent(core, {
      ...event,
      id: key,
      kind: "election.call",
      facts: { ...facts, connected: "yes", opening: "48" },
    });
    entry.answered = [...(entry.answered ?? []), "race-lost"];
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
  if (!pick || !["49", "51", "53", "55", "silent"].includes(pick)) return null;
  const choice = pick === "silent" ? "silent" : Number(pick);
  const offered = connected(c);
  const response = winnerOnLine(moment, choice);
  if (!offered || !response?.answer) return null;
  const line = offered.view.picks.find((x) => x.at === choice);
  const id = key + ":reply";
  if (core.eventIds.has(id)) return null;
  const acknowledged = choice === 49 || choice === 53;
  applyCoreEvent(core, {
    ...event,
    id,
    kind: "scene.reply",
    facts: {
      ...facts,
      typeKey: "race-lost",
      callId: key,
      pick,
      answer: String(response.answer.lines[0]!.at),
      ...(line && !line.act ? { line: line.text } : {}),
      ...(acknowledged ? { conceded: "yes" } : {}),
    },
  });
  entry.replies = [...(entry.replies ?? []), id];
  state.nightsWatched.add(watched);
  return { contact, answer: response.answer, recordId: id };
}
