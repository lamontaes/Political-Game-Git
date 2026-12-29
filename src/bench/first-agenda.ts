import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { bodyOf, billOf, servingTerms } from "../core2/modules/legislature";
import { meetingInProgress, meetingsOf } from "../core2/modules/office-day";
import { allTerms, officeSeats } from "../core2/modules/offices";
import { remarksOn } from "../core2/modules/meetings";
import { VOTING_MODULE_ID, type ResultRow } from "../core2/modules/voting";
import { keepVoice, speakerVoice } from "../director/speaker-voice";
import {
  lastContact,
  metRecords,
  relationFacts,
} from "../director/relation-facts";
import { swornOffice } from "../director/swearing-in";
import page from "../../data/english/first-agenda.json" with { type: "json" };

const key = "A015:TWO";
export function firstAgenda(core: CoreState, me: PersonId) {
  const api = coreAPI(core),
    m = meetingInProgress(api);
  if (
    !m ||
    m.audience !== undefined ||
    m.takenUp.length ||
    !m.agenda.length ||
    core.knowledgeByPerson.get(me)?.has(key)
  )
    return;
  const office = m.officeId,
    billId = m.agenda[0]!;
  if (
    !/board|council|commission/.test(bodyOf(api, office)?.kind ?? "") ||
    billOf(api, billId)?.status !== "drafted"
  )
    return;
  const terms = servingTerms(api, office),
    mine = terms.find((t) => t.personId === me);
  if (
    !mine ||
    mine.startDate > m.date ||
    swornOffice(core, "took-office:" + mine.seatId + ":" + mine.startDate)
      ?.officeId !== office
  )
    return;
  const previous = meetingsOf(api, office).filter((x) => x.date < m.date);
  // Leave a previous resident speaker to ANSEL 13, including on a return to office.
  if (
    previous.some(
      (x) =>
        x.date >= mine.startDate ||
        x.agenda.some((b) =>
          remarksOn(api, b).some((r) => r.personId === me && r.date === x.date),
        ),
    )
  )
    return;
  if (
    allTerms(api).some(
      (t) => t.officeId === office && t.personId === me && t.id !== mine.id,
    )
  )
    return;
  const seats = officeSeats(api, office).map((s) => s.id),
    at = seats.indexOf(mine.seatId);
  if (at < 0) return;
  const speaker = terms.find((t) => {
    const id = t.personId as PersonId | null;
    if (
      !id ||
      !core.people.has(id) ||
      Math.abs(seats.indexOf(t.seatId) - at) !== 1 ||
      speakerVoice(core, id) !== 1
    )
      return false;
    for (const [a, b] of [
      [me, id],
      [id, me],
    ] as const) {
      const rel = relationFacts(core, a, b);
      if (
        rel.kin ||
        rel.partners ||
        rel.close ||
        rel.tieId ||
        core.people.get(a)?.knownIds.has(b) ||
        lastContact(core, a, b)
      )
        return false;
      const met = metRecords(core, a, b);
      if (
        (rel.acquainted && !met.length) ||
        met.some(
          (r) => r.by !== "sittings" || r.id !== office || r.date !== m.date,
        )
      )
        return false;
    }
    for (const event of core.durableLog.values())
      if (
        event.personIds.includes(me) &&
        event.personIds.includes(id) &&
        event.date <= m.date &&
        event.id !== m.id
      )
        return false;
    // Even a previously defeated candidate now filling a vacancy cannot introduce themselves.
    const counts = api
      .moduleState(VOTING_MODULE_ID)
      .table("results")
      .rows() as unknown as ResultRow[];
    return !counts.some(
      (r) => Object.hasOwn(r.totals, me) && Object.hasOwn(r.totals, id),
    );
  });
  if (!speaker?.personId) return;
  const personId = speaker.personId as PersonId;
  return {
    meetingId: m.id,
    billId,
    personId,
    opening: page.opening,
    choices: page.choices.map(([choice, text]) => ({ choice, text })),
  };
}

export function answerAgenda(
  core: CoreState,
  me: PersonId,
  q: URLSearchParams,
) {
  const offer = firstAgenda(core, me);
  const pick = page.choices.find(([id]) => id === q.get("choice"));
  if (
    !offer ||
    !pick ||
    offer.personId !== q.get("personId") ||
    offer.meetingId !== q.get("meetingId") ||
    offer.billId !== q.get("billId")
  )
    throw new Error("A015");
  const { meetingId, billId, personId } = offer;
  const api = coreAPI(core);
  const heard =
    pick[0] === "supposed"
      ? servingTerms(api, meetingInProgress(api)!.officeId)
          .map((t) => t.personId)
          .filter(Boolean)
      : [];
  keepVoice(core, personId);
  api.observe(me, {
    key,
    value: JSON.stringify({
      meetingId,
      billId,
      personId,
      date: core.date,
      choice: pick[0],
      heard,
    }),
    sourceId: meetingId,
    learnedAt: core.date,
    access: "perceived",
  });
  return { personId, billId, text: pick[2] };
}
