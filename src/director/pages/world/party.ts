import { spokenDate } from "../../words";
import { PARTIES_MODULE_ID } from "../../../core2/elections-reads";
import { CAMPAIGNS_MODULE_ID } from "../../../core2/modules/campaigns";
import { PARTY_MEETING_INVITED } from "../../../core2/modules/parties";
import { coreAPI } from "../../../core2/state";
import type { PageMoment, ReaderGroup } from "../page-world";

// A chair's invitation, never a guess from the player's lean or membership.
function invitation({ core, playerId, themId, recordId, at }: PageMoment) {
  if (
    !recordId ||
    !themId ||
    core.playerId !== playerId ||
    core.date !== at.date
  )
    return;
  const cause = core.durableLog.get(recordId);
  if (cause?.kind !== PARTY_MEETING_INVITED || cause.date > at.date) return;
  const f = cause.facts;
  if (
    !f ||
    f.askedId !== playerId ||
    f.chairId !== themId ||
    typeof f.partyId !== "string" ||
    typeof f.meetingDate !== "string" ||
    f.inviteId !== f.partyId + ":" + f.meetingDate
  )
    return;
  const book = coreAPI(core).moduleState(PARTIES_MODULE_ID);
  const answer = book.table("playerAttends").get(f.inviteId);
  const meeting = book.table("meetings").get("party-meeting:" + f.inviteId);
  return {
    partyId: f.partyId,
    meetingDate: f.meetingDate,
    issue: cause.date,
    answer:
      answer?.partyId === f.partyId && answer.date === f.meetingDate
        ? answer.answer
        : undefined,
    attended:
      f.meetingDate <= at.date &&
      meeting?.partyId === f.partyId &&
      meeting.date === f.meetingDate &&
      Array.isArray(meeting.attendeeIds)
        ? meeting.attendeeIds.includes(playerId)
        : undefined,
  };
}

// The held answer is per filing and person. It cannot prove a second
// request has occurred. A group answer is not a personal endorsement.
function personal({
  core,
  playerId,
  themId,
  recordId,
  contestId,
  at,
}: PageMoment) {
  if (
    !recordId ||
    !themId ||
    !contestId ||
    core.playerId !== playerId ||
    core.date !== at.date
  )
    return;
  const row = coreAPI(core)
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("endorsements")
    .get(recordId);
  if (
    !row ||
    row.contestId !== contestId ||
    row.candidateId !== playerId ||
    row.askerId !== playerId ||
    row.speakerId !== themId ||
    row.organizationId !== null ||
    typeof row.date !== "string" ||
    row.date > at.date ||
    row.id !== "endorsement:" + row.filingId + ":" + themId
  )
    return;
  return row;
}

export const party: ReaderGroup = {
  facts: {
    // The chair issues the next invitation on the date of this party's
    // meeting. Only the exact no still on file and actual absence qualify.
    "party.after-decline": (m) => {
      const now = invitation(m);
      if (
        !now ||
        now.answer !== "asked" ||
        !m.byPhone ||
        now.meetingDate <= m.at.date
      )
        return;
      const prior = invitation({
        ...m,
        recordId:
          PARTY_MEETING_INVITED +
          ":" +
          now.partyId +
          ":" +
          now.issue +
          ":" +
          m.playerId,
      });
      if (
        !prior ||
        prior.meetingDate !== now.issue ||
        prior.partyId !== now.partyId ||
        prior.attended === undefined ||
        prior.answer === undefined
      )
        return;
      return prior.answer === "no" && !prior.attended;
    },
    "party.invitation-pending": (m) => {
      const answer = invitation(m)?.answer;
      return answer === undefined ? undefined : answer === "asked";
    },
    "party.accepted": (m) => {
      const answer = invitation(m)?.answer;
      return answer === undefined ? undefined : answer === "yes";
    },
    "party.attended": (m) => invitation(m)?.attended,
    "party.endorsed": (m) => {
      const row = personal(m);
      return row && row.answer === "yes";
    },
    "party.prior-refusal": (m) => {
      const row = personal(m);
      return row && row.answer === "no" && String(row.date) < m.at.date;
    },
  },
  fills: {
    "party.meeting-day": (m) => {
      const invite = invitation(m);
      if (invite) return spokenDate(invite.meetingDate, m.at.date);
    },
  },
};
