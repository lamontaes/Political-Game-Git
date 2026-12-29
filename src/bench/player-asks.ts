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
import { filingsOfPerson } from "../core2/modules/elections";
import { PARTY_MEETING_INVITED } from "../core2/modules/parties";
import { raceLive } from "./campaign";
import type { CoreState, PersonId } from "../core2/types";
import { personName } from "./legislature";
import { raceTitle } from "./race-words";
import { state } from "./session-state";

type Row = Readonly<Record<string, string>>;

/** The player's own records of one kind, newest last, that nobody has answered. */
function unanswered(core: CoreState, playerId: PersonId, kind: string) {
  return [...(core.logByPerson.get(playerId) ?? [])].flatMap((id) => {
    const record = core.durableLog.get(id);
    return record?.kind === kind && !core.eventIds.has(replyId(id))
      ? [record]
      : [];
  });
}

const replyId = (causeId: string) => `scene-reply:asked:${causeId}`;

function open() {
  const { core, player } = state;
  const playerId = player?.personId;
  if (!core || !playerId || !core.people.get(playerId)?.alive) return;
  const api = coreAPI(core);
  const row = (moduleId: string, table: string, id: string) =>
    api.moduleState(moduleId).table(table).get(id) as unknown as
      Row | undefined;
  const meetings = unanswered(core, playerId, PARTY_MEETING_INVITED).flatMap(
    (record) => {
      const facts = record.facts ?? {};
      const held = row(PARTIES_MODULE_ID, "playerAttends", facts.inviteId!);
      return held?.answer === "asked" && facts.meetingDate! >= core.date
        ? [
            {
              id: record.id,
              unit: "party-meeting-invite",
              party: facts.party!,
              date: facts.meetingDate!,
              from: record.personIds.find((id) => id !== playerId),
            },
          ]
        : [];
    },
  );
  const filings = filingsOfPerson(api, playerId);
  const volunteer = unanswered(core, playerId, VOLUNTEER_ASKED_EVENT).flatMap(
    (record) => {
      const facts = record.facts ?? {};
      const held = row(CAMPAIGNS_MODULE_ID, "volunteerAsks", facts.askId!);
      // An ask put again later is answered on its latest record.
      if (held?.answer !== "asked" || held.date !== record.date) return [];
      const filing = api
        .moduleState("core2-elections-v1")
        .table("filings")
        .get(facts.filingId!) as never;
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
          candidate: personName(core, facts.candidateId as PersonId),
          race: raceTitle(facts.office!, undefined),
          date: record.date,
          // A candidate known only by their office is no full person to name on the reply.
          from: record.personIds.find((id) => id !== playerId),
        },
      ];
    },
  );
  return { core, playerId, meetings, volunteer };
}

export function playerAsks() {
  const now = open();
  return { meetings: now?.meetings ?? [], volunteer: now?.volunteer ?? [] };
}

/** The player's own yes or no. False where nothing is waiting under that id. */
export function answerPlayerAsk(q: URLSearchParams): boolean {
  const now = open();
  const move = q.get("move");
  const ask = [...(now?.meetings ?? []), ...(now?.volunteer ?? [])].find(
    (row) => row.id === q.get("id"),
  );
  if (!now || !ask || (move !== "agree" && move !== "decline")) return false;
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
