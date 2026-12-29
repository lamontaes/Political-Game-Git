/**
 * Two things somebody can ask the player that wait on a yes or a no: a party's invitation to its
 * next meeting, and a campaign's ask for their evenings. Each is read from the engine's own open
 * row, and the answer is written as the `scene.reply` record that engine already reads.
 */
import { applyCoreEvent, coreAPI } from "../core2/state";
import { PARTIES_MODULE_ID } from "../core2/elections-reads";
import {
  CAMPAIGNS_MODULE_ID,
  VOLUNTEER_ASKED_EVENT,
} from "../core2/modules/campaigns";
import { filingOf, filingsOfPerson } from "../core2/modules/elections";
import {
  nextPartyMeeting,
  PARTY_MEETING_INVITED,
} from "../core2/modules/parties";
import { pendingDebateIds, raceLive } from "./campaign";
import type { CoreState, PersonId } from "../core2/types";
import { personName } from "./legislature";
import { raceTitle } from "./race-words";
import { state } from "./session-state";

type Row = Readonly<{ answer: "asked" | "yes" | "no"; date: string }>;

/** Keep only the latest invitation for each meeting or campaign. A reply can change the row date. */
function invitations(core: CoreState, playerId: PersonId, kind: string) {
  const seen = new Set<string>();
  return [...(core.logByPerson.get(playerId) ?? [])].reverse().flatMap((id) => {
    const record = core.durableLog.get(id);
    if (record?.kind !== kind || record.facts?.askedId !== playerId) return [];
    const key = record.facts.inviteId ?? record.facts.askId;
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [record];
  });
}

const replyId = (causeId: string) => `scene-reply:asked:${causeId}`;

function decisions() {
  const { core, player } = state;
  const playerId = player?.personId;
  if (!core || !playerId || !core.people.get(playerId)?.alive) return;
  const api = coreAPI(core);
  const row = (moduleId: string, table: string, id: string) =>
    api.moduleState(moduleId).table(table).get(id) as unknown as
      Row | undefined;
  const meetings = invitations(core, playerId, PARTY_MEETING_INVITED).flatMap(
    (record) => {
      const facts = record.facts ?? {};
      const held = row(PARTIES_MODULE_ID, "playerAttends", facts.inviteId!);
      return held &&
        held.date === facts.meetingDate &&
        held.date === nextPartyMeeting(api)
        ? [
            {
              id: record.id,
              unit: "party-meeting-invite",
              answer: held.answer,
              party: facts.party!,
              date: facts.meetingDate!,
              from: record.personIds.find((id) => id !== playerId),
            },
          ]
        : [];
    },
  );
  const filings = filingsOfPerson(api, playerId);
  const volunteer = invitations(core, playerId, VOLUNTEER_ASKED_EVENT).flatMap(
    (record) => {
      const facts = record.facts ?? {};
      const held = row(CAMPAIGNS_MODULE_ID, "volunteerAsks", facts.askId!);
      if (!held || (held.answer === "asked" && held.date !== record.date))
        return [];
      const filing = filingOf(api, facts.filingId!);
      // Somebody who has since filed against them is not asked.
      if (
        !filing ||
        !raceLive(api, filing) ||
        filings.some((mine) => mine.contestId === facts.contestId)
      )
        return [];
      return [
        {
          id: record.id,
          unit: "volunteer-ask",
          answer: held.answer,
          candidate: personName(core, facts.candidateId as PersonId),
          race: raceTitle(facts.office!, undefined),
          date: record.date,
          // A candidate known only by their office is no full person to name on the reply.
          from: record.personIds.find((id) => id !== playerId),
        },
      ];
    },
  );
  return { core, api, filings, playerId, meetings, volunteer };
}

export function playerAsks() {
  const now = decisions();
  const meetings = now?.meetings ?? [];
  const volunteer = now?.volunteer ?? [];
  const debates = new Map<string, string>();
  if (now) {
    for (const filing of now.filings) {
      if (!raceLive(now.api, filing)) continue;
      for (const id of pendingDebateIds(
        now.api,
        filing.contestId,
        now.playerId,
      )) {
        if (!debates.has(id)) debates.set(id, filing.id);
      }
    }
  }
  return {
    debatePerson: now?.playerId ?? null,
    debateFilings: [...debates.values()],
    meetings: meetings.filter((a) => a.answer === "asked"),
    volunteer: volunteer.filter((a) => a.answer === "asked"),
    meetingAnswers: meetings.filter((a) => a.answer !== "asked"),
    volunteerAnswers: volunteer.filter((a) => a.answer !== "asked"),
  };
}

/** The player's own yes or no. False where nothing is waiting under that id. */
export function answerPlayerAsk(q: URLSearchParams): boolean {
  const now = decisions();
  const move = q.get("move");
  const ask = [...(now?.meetings ?? []), ...(now?.volunteer ?? [])].find(
    (row) => row.id === q.get("id"),
  );
  if (
    !now ||
    !ask ||
    ask.answer !== "asked" ||
    now.core.eventIds.has(replyId(ask.id)) ||
    (move !== "agree" && move !== "decline")
  )
    return false;
  const { core, playerId } = now;
  const id = replyId(ask.id);
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [playerId, ...(ask.from ? [ask.from] : [])],
    placeId: core.people.get(playerId)!.placeId,
    facts: { typeKey: ask.unit, causeId: ask.id, move },
    source: { tag: "SOURCED", citation: ask.id, asOf: core.date },
  });
  // A call or a scene still to come about the same ask is answered too.
  const book = state.director?.ledger.people.get(playerId);
  for (const entry of book?.schedule ?? []) {
    if (book?.momentsById.get(entry.momentId)?.causeId !== ask.id) continue;
    entry.replies = [...(entry.replies ?? []), id];
    entry.answered = [...(entry.answered ?? []), ask.unit];
  }
  return true;
}
