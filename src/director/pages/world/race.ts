import { pendingRequest } from "../endorsement";
import { P } from "../../../core2/parameters";
import { raceMemberTitle } from "../../office-said";
import { spokenDate } from "../../words";
import { officeInSentence } from "../../../core2/person-work";
import {
  filingsOfPerson,
  filingsInContest,
  contestOf,
} from "../../../core2/modules/elections";
import { contestPositions } from "../../../core2/modules/campaigns";
import { raceLive } from "../../../core2/campaign-day";
import { officeSaid } from "../../office-said";
import { petitionDoor } from "../petition-door";
import type { PageMoment, ReaderGroup } from "../page-world";
import type { CoreState } from "../../../core2/types";
import { coreAPI } from "../../../core2/state";
import {
  recountOf,
  resultOf,
  VOTING_MODULE_ID,
} from "../../../core2/modules/voting";

/** B018 starts here only once the player has chosen to call and the winner
 * is on the line. A count alone never starts or completes a call.
 * Restrict this first exchange to single-seat races with direct person IDs. */
export function lossCall({
  core,
  playerId,
  themId,
  recordId,
  contestId,
  byPhone,
  at,
  subject,
}: PageMoment) {
  if (
    !byPhone ||
    subject !== "outgoing" ||
    !themId ||
    themId === playerId ||
    !contestId ||
    !recordId ||
    at.date !== core.date ||
    !core.modules.has(VOTING_MODULE_ID) ||
    !core.people.get(playerId)?.alive ||
    !core.people.get(themId)?.alive
  )
    return;
  const event = core.durableLog.get(recordId);
  if (
    event?.kind !== "election-result" ||
    event.date !== at.date ||
    event.facts?.contestId !== contestId ||
    event.facts.winnerId !== themId ||
    event.facts.seats ||
    !event.personIds.includes(playerId) ||
    !event.personIds.includes(themId)
  )
    return;
  const api = coreAPI(core as CoreState);
  const result = resultOf(api, contestId);
  if (
    !result ||
    result.date !== event.date ||
    result.contestId !== contestId ||
    result.recountId ||
    recountOf(api, contestId) ||
    result.winnerId !== themId ||
    result.winnerCandidateId !== themId ||
    (result.certifiedOn && result.certifiedOn > at.date)
  )
    return;
  const theirVotes = result.totals[themId],
    yourVotes = result.totals[playerId];
  if (
    theirVotes === undefined ||
    yourVotes === undefined ||
    Object.entries(result.totals).some(
      ([id, n]) => id !== themId && n >= theirVotes,
    )
  )
    return;
  for (const id of core.logByPerson.get(playerId) ?? []) {
    const e = core.durableLog.get(id);
    if (
      e?.kind === "scene.reply" &&
      e.facts?.causeId === recordId &&
      (e.facts.typeKey === "race-lost" || e.facts.conceded)
    )
      return;
  }
  for (const said of ["yes", "no"])
    if (
      core.durableLog.has(
        "concession:" + contestId + ":" + playerId + ":" + said,
      )
    )
      return;
  return {
    recordId,
    contestId,
    playerId,
    winnerId: themId,
    yourVotes,
    theirVotes,
  };
}

export function activeRace({ core, playerId, at, contestId }: PageMoment) {
  if (
    !contestId ||
    core.playerId !== playerId ||
    core.date !== at.date ||
    !core.people.get(playerId)?.alive
  )
    return;
  const api = coreAPI(core);
  const contest = contestOf(api, contestId);
  if (!contest) return;
  const filing = filingsOfPerson(api, playerId).find(
    (f) => f.contestId === contestId && raceLive(api, f),
  );
  if (filing) return { api, contest, filing };
}

export const race: ReaderGroup = {
  facts: {
    "race.request": (m) => !!pendingRequest(m),
    "race.filing-open": (m) => pendingRequest(m)?.open,
    "race.other": (m) => pendingRequest(m)?.count === 1,
    "race.several": (m) => (pendingRequest(m)?.count ?? 0) > 1,
    "race.alone": (m) => pendingRequest(m)?.count === 0,
    "race.running": (m) =>
      m.contestId && m.at.date === m.core.date ? !!activeRace(m) : undefined,
    "race.one-rival": (m) => {
      const r = activeRace(m);
      if (!r) return;
      return (
        new Set(
          filingsInContest(r.api, r.contest.id)
            .filter((f) => f.personId !== m.playerId && raceLive(r.api, f))
            .map((f) => f.personId),
        ).size === P.one
      );
    },
    "race.sets-this": (m) => {
      const r = activeRace(m);
      return r && m.subject
        ? contestPositions(r.api, r.contest).includes(m.subject)
        : undefined;
    },

    "race.seated-group": (m) => !!m.groupFinish,
    "race.got-seat": (m) => m.groupFinish?.won,
    "race.out-clear": (m) =>
      m.groupFinish && !m.groupFinish.won && !m.groupFinish.close,
    "race.loss-call": (m) => !!lossCall(m),
    "race.petition-door": (moment) => (petitionDoor(moment) ? true : undefined),
    "race.plain-check-in": ({
      core,
      playerId,
      themId,
      at,
      byPhone,
      recordId,
    }) => {
      if (
        byPhone ||
        !at.roomId ||
        !themId ||
        recordId !== playerId + ":" + at.date
      )
        return undefined;
      const voter = core.people.get(playerId);
      const worker = core.people.get(themId);
      if (!voter?.alive || !worker?.alive || voter.id === worker.id)
        return false;
      return (
        !worker.knownIds.has(playerId) &&
        !voter.knownIds.has(themId) &&
        !worker.familyIds.has(playerId) &&
        !voter.familyIds.has(themId) &&
        voter.householdId !== worker.householdId
      );
    },
  },
  fills: {
    "race.speaker": (m) => pendingRequest(m)?.speaker,
    "race.others": (m) => pendingRequest(m)?.others,
    "race.day-said": (m) => {
      const c = activeRace(m)?.contest;
      if (!c) return;
      return spokenDate(
        c.primaryDate && c.primaryDate >= m.at.date
          ? c.primaryDate
          : c.electionDate,
        m.at.date,
      );
    },
    "race.member-said": (m) => {
      const c = activeRace(m)?.contest;
      if (!c) return;
      return raceMemberTitle(m.core, c.id) ?? officeInSentence(c.title);
    },

    "race.finish": (m) => m.groupFinish?.place,
    "race.office-said": ({ core, contestId }) =>
      contestId ? officeSaid(core, { contestId })?.text : undefined,
  },
};
