import { sharedHistory } from "../../../core2/shared-history";
import { promisesBetween } from "../../../core2/modules/promises";
import { dayParts } from "../../day-part";
import { talksWith, TALKS_MODULE_ID } from "../../talks";
import type { PageMoment, ReaderGroup } from "../page-world";
import type { CoreState } from "../../../core2/types";
import { coreAPI } from "../../../core2/state";
import { servingTermsOf, officeById } from "../../../core2/modules/offices";
import { contestOf } from "../../../core2/elections-reads";
import {
  recountOf,
  resultOf,
  VOTING_MODULE_ID,
} from "../../../core2/modules/voting";
import {
  meetingInProgress,
  OFFICE_DAY_MODULE_ID,
} from "../../../core2/modules/office-day";
import {
  floorCountOf,
  billOf,
  learnedStakesOf,
  votesOn,
  LEGISLATURE_MODULE_ID,
} from "../../../core2/modules/legislature";
import { swornOffice } from "../../swearing-in";

/** For a local election the seating event names the contest, not the count row. */
export function electedCouncilStart({
  core,
  playerId,
  recordId,
  at,
  contestId,
}: PageMoment) {
  if (!recordId || core.date !== at.date || !core.modules.has(VOTING_MODULE_ID))
    return;
  const seat = swornOffice(core, recordId);
  if (
    !seat?.resultId ||
    seat.kind !== "council" ||
    seat.date !== at.date ||
    (contestId && seat.resultId !== contestId)
  )
    return;
  const api = coreAPI(core as CoreState);
  const facts = core.durableLog.get(recordId)?.facts;
  const race = contestOf(api, seat.resultId);
  if (
    !race ||
    race.seatId !== seat.seatId ||
    race.officeId !== seat.officeId ||
    facts?.winnerId !== playerId
  )
    return;
  const result = resultOf(api, race.id);
  const recount = recountOf(api, race.id);
  if (
    recount?.status === "open" ||
    recount?.status === "offered" ||
    (recount?.status === "confirmed" && !result?.certifiedOn) ||
    (result?.recountId && !recount)
  )
    return;
  if (
    !result ||
    result.winnerId !== playerId ||
    !result.takesOffice ||
    result.takesOffice > at.date ||
    result.date > at.date ||
    (result.certifiedOn && result.certifiedOn > at.date)
  )
    return;
  const term = servingTermsOf(api, playerId).find(
    (t) =>
      t.id === facts.termId &&
      t.seatId === seat.seatId &&
      t.officeId === seat.officeId &&
      t.startDate === at.date,
  );
  if (!term) return;
  return {
    winnerId: playerId,
    officeId: seat.officeId,
    seatId: seat.seatId,
    contestId: race.id,
    resultId: result.id,
    certifiedOn: result.certifiedOn,
    scheduled: result.takesOffice,
    start: term.startDate,
  };
}

/** Only the held public sitting, never a resident's visit or a ballot. */
function sitting(m: PageMoment) {
  const { core, at, playerId, byPhone, recordId } = m;
  if (
    byPhone ||
    !at.meetingId ||
    !recordId ||
    core.date !== at.date ||
    !core.modules.has(OFFICE_DAY_MODULE_ID) ||
    !core.modules.has(LEGISLATURE_MODULE_ID)
  )
    return;
  const api = coreAPI(core as CoreState),
    room = meetingInProgress(api);
  if (
    !room ||
    room.id !== at.meetingId ||
    room.audience !== undefined ||
    !room.agenda.includes(recordId) ||
    room.date !== at.date ||
    officeById(api, room.officeId)?.kind !== "council"
  )
    return;
  const seated = (who: string) =>
    servingTermsOf(api, who).some(
      (t) => t.officeId === room.officeId && t.startDate <= at.date,
    );
  if (!seated(playerId)) return;
  return { api, room, seated, bill: recordId };
}
export function councilRoll(m: PageMoment) {
  const held = sitting(m);
  if (!held || !held.room.takenUp.includes(held.bill)) return;
  const { api, room, bill, seated } = held;
  const count = floorCountOf(api, bill, room.officeId);
  if (!count) return;
  const votes = votesOn(api, bill) as readonly {
    memberId: string;
    chamber?: string;
    override?: boolean;
    vote: string;
  }[];
  const side = (who: string) =>
    votes.find(
      (v) => v.chamber === room.officeId && !v.override && v.memberId === who,
    )?.vote;
  const other = m.themId;
  return {
    ...count,
    billId: bill,
    meetingId: room.id,
    player: side(m.playerId),
    other:
      other && other !== m.playerId && seated(other) ? side(other) : undefined,
  };
}
/** A first conversation only. A shared roll alone cannot establish a relationship. */
function firstOnBill(m: PageMoment) {
  const held = sitting(m);
  const { core, playerId, themId } = m;
  if (
    !held ||
    !themId ||
    themId === playerId ||
    !held.seated(themId) ||
    !held.room.takenUp.includes(held.bill) ||
    !core.modules.has(TALKS_MODULE_ID)
  )
    return;
  const { api, bill } = held;
  const measure = billOf(api, bill);
  if (
    !core.people.get(themId)?.alive ||
    !core.people.get(playerId)?.alive ||
    measure.deals.length ||
    measure.cosponsors?.length ||
    talksWith(core, playerId, themId) ||
    sharedHistory(core as CoreState, playerId, themId).length
  )
    return false;
  if (promisesBetween(api, playerId, themId).some((p) => p.billId === bill))
    return false;
  return !learnedStakesOf(api, playerId, bill).some(
    (x) => x.memberId === themId && x.route !== "record",
  );
}

export const law: ReaderGroup = {
  facts: {
    "law.first-on-bill": firstOnBill,
    "law.sitting-evening": (m) =>
      sitting(m) ? dayParts(m.at.minuteOfDay).includes("evening") : undefined,
    "law.council-start": (m) => !!electedCouncilStart(m),
    "law.council-open": (m) => {
      const held = sitting(m);
      return (
        !!held &&
        !held.room.takenUp.includes(held.bill) &&
        !floorCountOf(held.api, held.bill, held.room.officeId)
      );
    },
    "law.council-carried": (m) => councilRoll(m)?.carried,
    "law.council-both-yes": (m) => {
      const roll = councilRoll(m);
      return roll?.player && roll.other
        ? roll.player === "yes" && roll.other === "yes"
        : undefined;
    },
  },
  fills: {},
};
