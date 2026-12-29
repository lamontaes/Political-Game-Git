import { isOnShift } from "../director/shift";
import { counterFilingReplyId } from "../director/filing-visit";
import { contestOf, atLargeGroup } from "../core2/modules/elections";
import { ballot } from "../core2/elections-reads";
import { state } from "./session-state";
import oathPage from "../../data/english/pages/B007b.json" with { type: "json" };
import facts from "../../data/english/pages/facts.json" with { type: "json" };
import { applyCoreEvent, coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { localClerkFor } from "../core2/modules/filing-clerk";
import { termsOfPerson } from "../core2/offices-reads";
import type { Director } from "../director/ledger";
import { swornOffice, titleInSentence } from "../director/swearing-in";
import {
  electedCouncilStart,
  sameOfficiant,
} from "../director/pages/world/law";
import {
  viewTalk,
  answerTalk,
  silentTalk,
  meaningsFor,
  type MeaningRow,
} from "../director/pages/page-talk";
import type { WrittenPage } from "../director/pages/page-format";

const read = meaningsFor("B007b", facts.rows as unknown as MeaningRow[]);
const part = (n: number) =>
  (oathPage as unknown as WrittenPage).parts.find((p) => p.at === n)!.talks[0]!;
const how = part(42),
  done = part(76);
const source =
  "https://www.legislature.mi.gov/Laws/MCL?objectName=mcl-Article-XI-1";
// Michigan Constitution, Art XI §1. MCL 64.5(6) authorizes the village clerk.
// Do not substitute an elected colleague or an unverified filing officer.
export function villageOath(
  core: CoreState,
  director: Director,
  playerId: PersonId,
  momentId: string,
) {
  const book = director.ledger.people.get(playerId),
    entry = book?.schedule.find((e) => e.momentId === momentId),
    recordId = book?.momentsById.get(momentId)?.causeId;
  const binding = entry?.bindings.find((b) => b.typeKey === "swearing-in");
  if (
    !recordId ||
    !entry ||
    !binding ||
    entry.answered?.includes(binding.typeKey) ||
    entry.passed?.[binding.typeKey] ||
    !binding.presentIds.includes(playerId) ||
    !core.people.get(playerId)?.alive
  )
    return;
  const packet = state.player?.packet;
  if (
    state.player?.personId !== playerId ||
    packet?.kind !== "stop" ||
    !packet.stop.modules.some((r) => r.recordId === momentId) ||
    entry.stop?.recordId !== momentId ||
    entry.stop.at.date !== core.date ||
    entry.stop.at.minuteOfDay !== packet.at.minuteOfDay
  )
    return;
  const seat = swornOffice(core, recordId);
  if (
    seat?.stateUsps !== "MI" ||
    seat.kind !== "council" ||
    seat.level !== "city"
  )
    return;
  const clerk = binding.roles.find((r) => r.role === "officiant")?.personIds[0];
  if (
    !clerk ||
    clerk === playerId ||
    !binding.presentIds.includes(clerk) ||
    !core.people.get(clerk)?.alive
  )
    return;
  const api = coreAPI(core),
    office = localClerkFor(api, "municipalOffice");
  if (office?.personId !== clerk) return;
  const start = electedCouncilStart(
    {
      core,
      playerId,
      themId: clerk,
      at: {
        date: core.date,
        minuteOfDay: packet.at.minuteOfDay,
        outing: false,
      },
      byPhone: false,
      recordId,
    },
    { seatedOn: seat.date },
  );
  if (!start) return;
  const earlier = termsOfPerson(api, playerId).filter(
    (t) => t.officeId === seat.officeId && t.startDate < start.start,
  );
  const same = sameOfficiant(core, playerId, clerk, start.officeId);
  const world = {
    fact: (k: string) =>
      k === "law.council-start"
        ? true
        : k === "law.same-officiant"
          ? same
          : undefined,
    fill: (k: string) =>
      k === "race.office-said" ? titleInSentence(seat.title) : undefined,
  };
  // The receipt is a successful handover. Neither an inquiry nor a matching clerk today suffices.
  const contest = contestOf(api, start.contestId);
  const receipt =
    contest &&
    atLargeGroup(api, contest)
      .flatMap((c) => ballot(api, c.id))
      .filter((f) => f.personId === playerId)
      .map((f) => core.durableLog.get(counterFilingReplyId(f.id)))
      .find(
        (r) =>
          r?.kind === "scene.reply" &&
          r.facts?.filingId &&
          r.personIds[0] === playerId &&
          r.personIds[1] === clerk &&
          r.date <= contest.electionDate,
      );
  // Paragraph 17 explicitly stops after the first sentence if the item isn't known.
  const known = part(15);
  const line = known.opens[0]!;
  const bit = line.bits[0]!;
  const first = "say" in bit ? bit.say.split(". ")[0] + "." : "";
  const recognition =
    receipt && !earlier.length && first
      ? viewTalk(
          { ...known, opens: [{ ...line, bits: [{ say: first }] }] },
          read,
          world,
        )
      : null;
  const begin = earlier.length === 1 && same ? part(268) : how;
  const view = viewTalk(begin, read, world),
    end = viewTalk(done, read, world);
  if (!view || !end) return;
  const id = "B007b:" + recordId;
  const signed = core.durableLog.get(id);
  if (
    signed &&
    (signed.facts?.officiantId !== clerk ||
      !signed.personIds.includes(playerId))
  )
    return;
  const witnesses = [...new Set(binding.presentIds)].filter(
    (id) =>
      id !== playerId &&
      id !== clerk &&
      core.people.get(id)?.alive &&
      !isOnShift(core, id, packet.at.minuteOfDay),
  );
  const wording = (verb: string) => [
    "I do solemnly " + verb,
    "that I will support the Constitution of the United States",
    "and the constitution of this state,",
    "and that I will faithfully discharge",
    "the duties of the office of " + titleInSentence(seat.title),
    "according to the best of my ability.",
  ];
  return {
    entry,
    binding,
    begin,
    world,
    seat,
    start,
    id,
    recordId,
    witnesses,
    signed,
    receipt,
    view: {
      signed: !!signed,
      recognition,
      remembered: recognition
        ? Object.fromEntries(
            recognition.picks.map((p) => [
              p.at,
              answerTalk(known, p.at, read, world)?.lines,
            ]),
          )
        : undefined,
      clerk,
      view,
      end,
      answers: Object.fromEntries(
        view.picks.map((p) => [
          p.at,
          answerTalk(begin, p.at, read, world)?.lines,
        ]),
      ),
      silence: silentTalk(begin, read, world)?.lines,
      swear: wording("swear"),
      affirm: wording("affirm"),
    },
  };
}
export function signOath(
  core: CoreState,
  director: Director,
  playerId: PersonId,
  momentId: string,
  path: readonly number[],
) {
  const a = villageOath(core, director, playerId, momentId);
  if (!a) return;
  if (a.signed) {
    if (path.length !== 1) return;
    const close = path[0]!;
    const last =
      close === 0
        ? silentTalk(done, read, a.world)
        : answerTalk(done, close, read, a.world);
    if (!last) return;
    const id = a.id + ":close";
    if (core.eventIds.has(id)) return;
    applyCoreEvent(core, {
      id,
      date: core.date,
      kind: "scene.reply",
      personIds: [playerId, a.view.clerk],
      placeId: a.seat.placeId,
      facts: {
        causeId: a.recordId,
        page: "B007b",
        typeKey: a.binding.typeKey,
        close: String(close),
        signedRecord: a.id,
      },
      source: { tag: "SOURCED", citation: a.id, asOf: core.date },
    });
    a.entry.answered = [...(a.entry.answered ?? []), a.binding.typeKey];
    a.entry.replies = [...(a.entry.replies ?? []), id];
    return { recordId: id, answer: last.lines };
  }
  if (path.length !== 3) return;
  const [pick, mode, greeting] = path;
  if ((mode !== 1 && mode !== 2) || (pick === 52 && mode !== 2)) return;
  if (
    greeting !== 0 &&
    !a.view.recognition?.picks.some((p) => p.at === greeting)
  )
    return;
  const answer =
    pick === 0
      ? silentTalk(a.begin, read, a.world)
      : answerTalk(a.begin, pick!, read, a.world);
  if (!answer) return;
  const {
    entry,
    binding,
    seat,
    id,
    recordId,
    view: { clerk },
  } = a;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [playerId, clerk],
    placeId: seat.placeId,
    facts: {
      causeId: recordId,
      page: "B007b",
      typeKey: binding.typeKey,
      officeId: seat.officeId,
      seatId: seat.seatId,
      officiantId: clerk,
      keeps: "oath",
      form: mode === 2 ? "affirm" : "swear",
      signed: "yes",
      pick: String(pick),
      ...(greeting
        ? { greeting: String(greeting), receipt: a.receipt!.id }
        : {}),
      witnesses: JSON.stringify(a.witnesses),
    },
    source: { tag: "SOURCED", citation: source, asOf: core.date },
  });

  entry.replies = [...(entry.replies ?? []), id];
  return { recordId: id, answer: a.view.end.opens.lines };
}
