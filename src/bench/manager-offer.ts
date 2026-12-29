import { applyCoreEvent, coreAPI } from "../core2/state";
import {
  campaignFor,
  VOLUNTEER_OFFERED_EVENT,
} from "../core2/modules/campaigns";
import { filingsOfPerson } from "../core2/modules/elections";
import { raceLive } from "../core2/campaign-day";
import { personName } from "./legislature";
import { state } from "./session-state";

const unit = "manager-offer";

// A playable scene owns its own reply. If the director could only journal
// the offer, keep the same helper and the same deadline on the race board.
function pending(filingId: string) {
  const { core, director, player } = state;
  const playerId = player?.personId;
  if (!core || !playerId || !core.people.get(playerId)?.alive) return;
  const book = director?.ledger.people.get(playerId);
  if (!book) return;
  const api = coreAPI(core);
  const filing = filingsOfPerson(api, playerId).find((f) => f.id === filingId);
  if (
    !filing ||
    !raceLive(api, filing) ||
    campaignFor(api, filingId).staffIds.length
  )
    return;
  for (const entry of book.schedule) {
    if (
      entry.outcome !== "journal-line" ||
      entry.stop ||
      entry.answered?.includes(unit) ||
      entry.passed?.[unit]
    )
      continue;
    const binding = entry.bindings.find((b) => b.typeKey === unit);
    if (!binding || binding.openUntil < core.date) continue;
    const helper = binding.roles.find((r) => r.role === "helper")?.personIds[0];
    const causeId = book.momentsById.get(entry.momentId)?.causeId;
    if (!helper || !core.people.get(helper)?.alive || !causeId) continue;
    const offer = core.durableLog.get(causeId);
    const facts = offer?.facts;
    const replyId = "scene-reply:manager-offer:" + causeId;
    if (
      offer?.kind === VOLUNTEER_OFFERED_EVENT &&
      facts?.role === "manager" &&
      facts.invitedId === playerId &&
      facts.offeredBy === helper &&
      facts.filingId === filingId &&
      facts.contestId === filing.contestId &&
      !core.eventIds.has(replyId)
    )
      return {
        core,
        playerId,
        entry,
        helper,
        causeId,
        replyId,
        date: offer.date,
      };
  }
}

export function managerOffer(filingId: string) {
  const row = pending(filingId);
  if (row)
    return {
      id: row.causeId,
      name: personName(row.core, row.helper),
      date: row.date,
    };
}

export function answerManager(q: URLSearchParams) {
  const move = q.get("move");
  const row = pending(q.get("filingId") ?? "");
  if (
    !row ||
    q.get("offer") !== row.causeId ||
    (move !== "agree" && move !== "decline")
  )
    return false;
  const { core, playerId, entry, helper, causeId, replyId } = row;
  // Only the campaigns engine interprets the answer and changes the staff.
  applyCoreEvent(core, {
    id: replyId,
    date: core.date,
    kind: "scene.reply",
    personIds: [playerId, helper],
    placeId: core.people.get(playerId)!.placeId,
    facts: { typeKey: unit, causeId, move },
    source: { tag: "SOURCED", citation: causeId, asOf: core.date },
  });
  entry.replies = [...(entry.replies ?? []), replyId];
  entry.answered = [...(entry.answered ?? []), unit];
  return true;
}
