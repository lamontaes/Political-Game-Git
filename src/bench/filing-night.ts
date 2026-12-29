import words from "../../data/english/filing-night.json" with { type: "json" };
import { ageOnDate } from "../core2/kernel/dates";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { Conversation } from "../director/conversation";
import type { Together } from "../director/ledger";
import { keepVoice, speakerVoice } from "../director/speaker-voice";
import { titleInSentence } from "../director/swearing-in";

// The counter closes before the next room is shown. Replay rebuilds this
// from hand-in and movement, never from opening the race or looking at home.
type Return = { id: string; clerk?: string; minute?: number };
const pending = new WeakMap<CoreState, Return>();
export function handedIn(core: CoreState, filingId: string, clerk?: string) {
  const id = "candidate-filed:" + filingId;
  if (core.durableLog.get(id)?.date === core.date)
    pending.set(core, { id, clerk });
}
export function trackReturn(
  core: CoreState,
  me: PersonId,
  where: () => Together,
) {
  const trip = pending.get(core);
  if (!trip) return;
  const at = where();
  if (core.durableLog.get(trip.id)?.date !== at.date) {
    pending.delete(core);
    return;
  }
  if (at.roomId === core.people.get(me)?.householdId && at.roomId) {
    trip.minute ??= at.minuteOfDay;
    if (trip.minute === at.minuteOfDay) return;
  }
  if (trip.minute !== undefined) pending.delete(core);
}

type Night = Conversation & {
  night: { id: string; contest: string; office: string; knew: boolean };
};
export function isNight(t: Conversation): t is Night {
  return "night" in t;
}
export function filingNight(
  core: CoreState,
  me: PersonId,
  other: PersonId,
  at: Together,
  room: () => readonly string[],
  look = false,
) {
  const trip = pending.get(core);
  if (
    !trip ||
    trip.clerk === other ||
    me === other ||
    (trip.minute !== undefined && trip.minute !== at.minuteOfDay)
  )
    return;
  const event = core.durableLog.get(trip.id),
    contest = event?.facts?.contestId,
    office = event?.facts?.office;
  const person = core.people.get(other);
  if (
    !event ||
    !contest ||
    !office ||
    event.date !== at.date ||
    !event.personIds.includes(me) ||
    event.witnessIds?.includes(other) ||
    event.personIds.includes(other) ||
    !person?.alive ||
    !at.roomId ||
    at.roomId !== person.householdId ||
    at.roomId !== core.people.get(me)?.householdId ||
    ageOnDate(person.birthDate, at.date) < 13 ||
    !room().includes(other) ||
    speakerVoice(core, other) !== 7
  )
    return;
  // An ordinary homecoming cannot take the place of a household loss.
  for (const member of core.households.get(person.householdId)?.memberIds ??
    []) {
    for (const key of core.logByPerson.get(member) ?? []) {
      const row = core.durableLog.get(key);
      if (
        row?.date === at.date &&
        (row.kind === "life.death" || row.kind === "health.serious-illness")
      )
        return;
    }
  }
  const known = core.knowledgeByPerson.get(other);
  if (
    known?.has("home:" + trip.id + ":filed") ||
    (known && [...known.values()].some((fact) => fact.sourceId === trip.id))
  )
    return;
  const knew = known?.get("candidate:" + me)?.value === contest;
  if (look) return true;
  pending.delete(core);
  keepVoice(core, other);
  return turn(
    {
      playerId: me,
      otherId: other,
      presentIds: room(),
      minuteOfDay: at.minuteOfDay,
      lines: [],
      choices: [],
      lies: [],
      used: [],
      recorded: [],
      topics: ["O362"],
      night: { id: trip.id, contest, office: titleInSentence(office), knew },
    },
    [10],
    [251, 13, 17, 337],
  );
}
const bank: Record<number, string> = words;
function turn(t: Night, said: number[], offers: number[] = []): Night {
  const sources = (n: number) => ["O362:" + n, t.night.id];
  const lines = [...t.lines];
  for (const n of said)
    lines.push({
      speakerId: t.otherId,
      subjectId: "O362",
      kind: "O362",
      act: "tell",
      text: bank[n]!,
      sourceRecordIds: sources(n),
    });
  const choices = offers.map((n) => ({
    key: "O362:" + n,
    text: bank[n]!.replace("[what it is]", t.night.office),
    move: "plain",
    answers: "O362",
    lie: false,
    sourceRecordIds: sources(n),
  }));
  return { ...t, lines, choices };
}
export function answerNight(core: CoreState, t: Night, key: string | null) {
  const pick = t.choices.find((x) => x.key === key);
  if (!t.choices.length || (!pick && key !== null))
    throw Error("Not an offered line.");
  if (!pick && t.choices.length === 1) return turn(t, [365]);
  if (!pick)
    return turn(t, [
      t.choices.some((c) => c.key === "O362:251")
        ? 20
        : t.choices.some((c) => c.key === "O362:341")
          ? 348
          : 269,
      365,
    ]);
  const next = {
    ...t,
    lines: [
      ...t.lines,
      {
        speakerId: t.playerId,
        subjectId: "O362",
        kind: "O362",
        act: "tell" as const,
        text: pick.text,
        sourceRecordIds: pick.sourceRecordIds,
      },
    ],
  };
  const { id, contest, knew } = t.night;
  const remember = (key: string, value: string) =>
    coreAPI(core).observe(t.otherId, {
      key,
      value,
      sourceId: id,
      learnedAt: core.date,
      access: "told",
    });
  switch (pick.key) {
    case "O362:251":
      remember("home:" + id + ":filed", pick.text);
      return knew ? turn(next, [252], [259, 262]) : turn(next, [253], [254]);
    case "O362:254":
      remember("candidate:" + t.playerId, contest);
      return turn(next, [255], [259, 262]);
    case "O362:259":
      return turn(next, [260], [261]);
    case "O362:261":
      return turn(next, [365]);
    case "O362:262":
      return turn(next, [263, 365]);
    case "O362:13":
      return turn(next, [14, 365]);
    case "O362:17":
      return turn(next, [18, 365]);
    case "O362:337":
      return turn(next, [338], [341, 345]);
    case "O362:341":
      return turn(next, [342, 365]);
    case "O362:345":
      return turn(next, [346, 365]);
    default:
      throw Error("Not an offered line.");
  }
}
