import { P } from "../../../core2/parameters";
import {
  purchaseTaxes,
  PURCHASE_TAX_MODULE_ID,
} from "../../../core2/modules/purchase-tax";
import { billTitleOf, billTitleSaid } from "../../../english/bill-names";
import { remarksOn } from "../../../core2/modules/meetings";
import { speakerVoice } from "../../speaker-voice";
import { sharedHistory } from "../../../core2/shared-history";
import { promisesBetween } from "../../../core2/modules/promises";
import { dayParts } from "../../day-part";
import { talksWith, TALKS_MODULE_ID } from "../../talks";
import type { PageMoment, ReaderGroup } from "../page-world";
import type { CoreState, PersonId } from "../../../core2/types";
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
  executiveOf,
  mayorVeto,
  members,
  overrideNeeded,
  overridePending,
  floorCountOf,
  billOf,
  learnedStakesOf,
  votesOn,
  LEGISLATURE_MODULE_ID,
} from "../../../core2/modules/legislature";
import { swornOffice } from "../../swearing-in";

/** For a local election the seating event names the contest, not the count row. */
export function electedCouncilStart(
  { core, playerId, recordId, at, contestId }: PageMoment,
  ceremony?: { seatedOn: string },
) {
  if (!recordId || core.date !== at.date || !core.modules.has(VOTING_MODULE_ID))
    return;
  const seat = swornOffice(core, recordId);
  if (
    !seat?.resultId ||
    seat.kind !== "council" ||
    seat.date !== (ceremony?.seatedOn ?? at.date) ||
    seat.date > at.date ||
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
      t.startDate === seat.date,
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

/** B007b looks back at a signed oath for this office, not a filing visit. */
export function sameOfficiant(
  core: Readonly<CoreState>,
  playerId: PersonId,
  clerk: PersonId,
  officeId: string,
) {
  let latest: string | undefined;
  let previous: string | undefined;
  for (const id of core.logByPerson.get(playerId) ?? []) {
    const event = core.durableLog.get(id);
    if (
      event?.kind !== "scene.reply" ||
      event.personIds[0] !== playerId ||
      event.facts?.page !== "B007b" ||
      event.facts.officeId !== officeId ||
      event.facts.signed !== "yes" ||
      event.date >= core.date ||
      (latest && event.date <= latest)
    )
      continue;
    latest = event.date;
    previous = event.facts.officiantId;
  }
  return previous ? previous === clerk : undefined;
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

// A007 TWO. Only the sponsor and the sole public opponent, still in the room.
// The veto itself is public; the executive's private reasoning is not read.
export function councilVeto(m: PageMoment) {
  const held = sitting(m),
    floor = councilRoll(m);
  if (
    !held ||
    !floor?.carried ||
    floor.player !== "yes" ||
    floor.other !== "no" ||
    floor.no !== 1 ||
    !m.themId
  )
    return;
  const { api, room, bill } = held,
    b = billOf(api, bill);
  const action = m.core.durableLog.get("executive-action:" + bill);
  if (
    b.sponsorId !== m.playerId ||
    b.deals.some((d) => d.memberId === m.themId && d.status !== "declined") ||
    !action?.publicRecord ||
    action.kind !== "executive-action" ||
    action.facts?.action !== "vetoed" ||
    action.facts.billId !== bill ||
    action.date !== room.date ||
    executiveOf(api, room.officeId, false).office?.kind !== "mayor"
  )
    return;
  const count = members(api, room.officeId).length,
    rule = mayorVeto(api);
  if (!rule.veto || count !== floor.yes + floor.no) return;
  const needed = overrideNeeded(rule)(count);
  const id = JSON.stringify([room.id, bill, m.playerId, m.themId]);
  const rows = api.moduleState(TALKS_MODULE_ID).table("councilVetoes");
  const receipt = rows.get(id);
  const again = m.core.durableLog.get("veto-override:" + bill);
  if (!again) {
    if (
      b.status !== "vetoed" ||
      !overridePending(api, bill) ||
      receipt ||
      talksWith(m.core, m.playerId, m.themId)
    )
      return;
    return { part: 173, needed, floor, id, rows };
  }
  if (
    !receipt ||
    receipt.part !== 173 ||
    !again.publicRecord ||
    again.date !== room.date
  )
    return;
  const votes = votesOn(api, bill) as readonly {
    memberId: string;
    vote: string;
    override?: boolean;
    chamber?: string;
  }[];
  const side = (who: string) =>
    votes.find(
      (x) => x.override && x.chamber === room.officeId && x.memberId === who,
    )?.vote;
  if (side(m.themId) !== "no") return;
  const mine = side(m.playerId);
  const part =
    mine === "no"
      ? 265
      : mine === "yes" && b.status === "overridden"
        ? 238
        : undefined;
  return part ? { part, needed, floor, id, rows } : undefined;
}

// H128b: the member who has not said. A forecast is not a commitment.
export function councilCut(m: PageMoment) {
  const held = sitting(m),
    who = m.themId;
  if (
    !held ||
    !who ||
    who === m.playerId ||
    !held.seated(who) ||
    speakerVoice(m.core, who) !== 2
  )
    return;
  const { api, room, bill } = held,
    b = billOf(api, bill),
    p = b.provisions[0];
  if (
    b.sponsorId !== m.playerId ||
    b.bodyOfficeId !== room.officeId ||
    b.provisions.length !== 1 ||
    p?.kind !== "budget-line" ||
    !p.line ||
    p.value >= 0 ||
    !p.of ||
    !Number.isSafeInteger(p.value) ||
    b.budgetFor ||
    b.deals.length ||
    b.cosponsors?.length ||
    members(api, room.officeId).length < 4
  )
    return;
  const name = billTitleOf(b);
  if (!name) return;
  const id = JSON.stringify([room.id, bill, m.playerId, who]);
  const rows = api.moduleState(TALKS_MODULE_ID).table("councilCuts"),
    receipt = rows.get(id);
  const base = {
    rows,
    id,
    title: billTitleSaid(name.title),
    line: p.line,
    amount: p.value,
  };
  const chamber = api.moduleState(LEGISLATURE_MODULE_ID);
  if (
    remarksOn(api, bill).some((x) => x.personId === who) ||
    chamber
      .table("voteAsks")
      .rows()
      .some(
        (x) => x.billId === bill && (x.askedId === who || x.askerId === who),
      ) ||
    promisesBetween(api, m.playerId, who).some((x) => x.billId === bill) ||
    learnedStakesOf(api, m.playerId, bill).some(
      (x) => x.memberId === who && x.route !== "record",
    )
  )
    return;
  if (!room.takenUp.includes(bill)) {
    if (
      receipt ||
      b.status !== "drafted" ||
      floorCountOf(api, bill, room.officeId) ||
      votesOn(api, bill).length ||
      chamber.table("choices").get(bill + "|" + who)
    )
      return;
    return { ...base, part: 271, agreed: undefined };
  }
  const roll = councilRoll(m);
  if (
    !receipt ||
    receipt.part !== 271 ||
    receipt.line !== p.line ||
    !roll ||
    !["yes", "no"].includes(roll.other ?? "") ||
    !["yes", "no"].includes(roll.player ?? "")
  )
    return;
  // A direct request to vote no is different from leaving it up to them.
  if (receipt.key !== "silent" && receipt.key !== "H128b:331") return;
  const wanted = receipt.key === "H128b:331" ? "no" : roll.player;
  return { ...base, part: 380, agreed: wanted === roll.other };
}

export const law: ReaderGroup = {
  facts: {
    "law.groceries-taxed": ({ core, playerId, at }) => {
      const place = core.people.get(playerId)?.placeId;
      if (
        !place ||
        core.date !== at.date ||
        !core.modules.has(PURCHASE_TAX_MODULE_ID)
      )
        return;
      const here = [...purchaseTaxes(core as CoreState).values()].filter(
        (t) =>
          t.placeId === place &&
          !t.kinds &&
          t.from <= at.date &&
          (!t.endedAt || t.endedAt > at.date) &&
          t.id.startsWith("sales-tax:"),
      );
      if (!here.length) return;
      return here.some(
        (t) =>
          t.ratePercent > P.zero &&
          !t.exemptions?.some(
            (e) =>
              e.lawKey ===
                "us-policy-positions:fiscal.exempt-groceries-from-sales-tax" ||
              ("enterprise:retail".startsWith(e.classificationPrefix) &&
                e.share === P.one),
          ),
      );
    },

    "law.cut-open": (m) => councilCut(m)?.part === 271,
    "law.cut-return": (m) => councilCut(m)?.part === 380,
    "law.cut-agreed": (m) => councilCut(m)?.agreed,

    "law.veto-open": (m) => councilVeto(m)?.part === 173,
    "law.veto-against": (m) => councilVeto(m)?.part === 238,
    "law.veto-changed": (m) => councilVeto(m)?.part === 265,
    "law.veto-short": (m) => {
      const v = councilVeto(m);
      return v ? v.floor.yes < v.needed : undefined;
    },
    "law.first-on-bill": firstOnBill,
    "law.sitting-evening": (m) =>
      sitting(m) ? dayParts(m.at.minuteOfDay).includes("evening") : undefined,
    "law.council-start": (m) => !!electedCouncilStart(m),
    "law.same-officiant": (m) => {
      if (!m.themId || !m.recordId || m.byPhone) return;
      const seat = swornOffice(m.core, m.recordId);
      if (!seat) return;
      const start = electedCouncilStart(m, { seatedOn: seat.date });
      return (
        start && sameOfficiant(m.core, m.playerId, m.themId, start.officeId)
      );
    },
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
  fills: {
    "law.cut-name": (m) => councilCut(m)?.title,

    "law.more-votes": (m) => {
      const v = councilVeto(m);
      return v ? String(Math.max(0, v.needed - v.floor.yes)) : undefined;
    },
  },
};
