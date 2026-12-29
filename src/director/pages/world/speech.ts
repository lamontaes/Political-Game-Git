import { P } from "../../../core2/parameters";
import facts from "../../../../data/english/pages/facts.json" with { type: "json" };
import { activeRace } from "./race";
import {
  campaignFor,
  causesFor,
  contestPositions,
  personLean,
  townLean,
  statementSpeechId,
} from "../../../core2/modules/campaigns";
import { promisesOf } from "../../../core2/modules/record";
import { addressesGivenBy, SPEECH_HEARD } from "../../../core2/modules/speech";
import { viewOn, VIEWS_MODULE_ID } from "../../../core2/modules/views";
import type { PageMoment, ReaderGroup } from "../page-world";

// One filing, one delivery and its own statements. Platform entries the
// candidate did not give at this event cannot supply a second subject.
export function delivery(m: PageMoment) {
  const { core, at, playerId, recordId, subject, contestId } = m;
  if (
    !at.outing ||
    m.byPhone ||
    core.date !== at.date ||
    !subject ||
    !recordId ||
    !contestId ||
    core.playerId !== playerId ||
    !core.people.get(playerId)?.alive
  )
    return;
  const running = activeRace(m);
  if (!running) return;
  const { api, contest, filing } = running;
  const promises = promisesOf(api, playerId)
    .map((p) => p.promise)
    .filter(
      (p) =>
        p.date === at.date &&
        p.contestId === contestId &&
        p.candidateId === playerId &&
        p.id ===
          `promise:${playerId}:${at.date}:speech:${p.venue}:${p.stance.question}`,
    );
  const promise = promises.find(
    (p) => p.id === recordId && p.stance.question === subject,
  );
  if (!promise || !contestPositions(api, contest).includes(subject)) return;
  const stand = campaignFor(api, filing.id).platform.find(
    (s) => s.question === subject,
  );
  if (stand?.position !== promise.stance.position) return;
  const id = statementSpeechId(playerId, at.date, {
    act: "speech",
    venue: promise.venue,
  });
  const parts = addressesGivenBy(api, playerId).flatMap((key) => {
    if (key !== id && !key.startsWith(id + ":")) return [];
    const event = core.durableLog.get(key);
    if (
      event?.kind !== SPEECH_HEARD ||
      event.date !== at.date ||
      event.facts?.occasionKind !== "speech" ||
      !event.personIds.includes(playerId)
    )
      return [];
    const part = promises.find(
      (p) =>
        p.id === event.facts?.occasionId &&
        p.venue === promise.venue &&
        p.stance.question === event.topic,
    );
    return part ? [{ event, stance: part.stance, record: part.id }] : [];
  });
  const here = parts.find((p) => p.record === recordId);
  if (!here) return;
  return { ...here, api, id, parts, venue: promise.venue };
}

// The listener's own cause and the witness list must agree. News passed on
// later, a different question and a vote cannot put anyone in this crowd.
export function heardSpeech(m: PageMoment) {
  const { core, themId, playerId, recordId, at } = m;
  if (
    !themId ||
    themId === playerId ||
    !recordId ||
    !core.people.get(themId)?.alive
  )
    return;
  const d = delivery(m);
  if (!d?.event.witnessIds?.includes(themId)) return;
  const heard = d.api.knows(themId, recordId);
  if (
    heard?.value !== "heard" ||
    heard.access !== "perceived" ||
    heard.learnedAt !== at.date
  )
    return;
  const cause = causesFor(d.api, themId, playerId).find(
    (c) =>
      c.id === heard.sourceId &&
      c.date === at.date &&
      c.act === "speech" &&
      c.actorId === playerId &&
      c.voterId === themId &&
      c.candidateId === playerId,
  );
  return cause && { ...d, cause };
}

export function against(m: PageMoment) {
  const d = heardSpeech(m),
    p = m.themId && m.core.people.get(m.themId);
  if (!d || !p || !m.core.modules.has(VIEWS_MODULE_ID)) return;
  const lean = personLean(m.core.people, p, townLean(d.api));
  return (
    viewOn(d.api, p.id, d.stance.question, lean) * d.stance.position < P.zero
  );
}

export function progress(m: PageMoment) {
  const d = delivery(m);
  if (!d || m.delivery?.id !== d.id) return;
  return m.delivery;
}

// Only words actually delivered and identified by that listener can be quoted.
function sentence(m: PageMoment, kind: "liked" | "opposed") {
  if (!heardSpeech(m)) return;
  const log = progress(m);
  if (log?.phase !== "finished") return;
  const heard = log.responses.find(
    (r) => r.who === m.themId && r.kind === kind && r.record === m.recordId,
  );
  if (heard) return log.sentences.find((s) => s.record === heard.record)?.first;
}

const budget = (q: string) => q.startsWith("budget-line:");
function pair(m: PageMoment) {
  const d = delivery(m);
  if (!d) return;
  return d.parts.map((p) => p.stance);
}
function money(m: PageMoment, kind: "more" | "less" | "split") {
  const parts = pair(m);
  if (!parts) return;
  if (parts.length !== P.two || !parts.every((p) => budget(p.question)))
    return false;
  const more = parts.filter((p) => p.position > P.zero).length;
  const less = parts.filter((p) => p.position < P.zero).length;
  return kind === "more"
    ? more === P.two
    : kind === "less"
      ? less === P.two
      : more === P.one && less === P.one;
}

export const speech: ReaderGroup = {
  facts: {
    "speech.under-way": (m) => {
      const log = progress(m);
      return log && log.phase === "speaking";
    },
    "speech.interrupted": (m) =>
      progress(m)?.responses.some(
        (r) =>
          r.kind === "interruption" &&
          r.record === m.recordId &&
          delivery(m)?.event.witnessIds?.includes(r.who),
      ),
    "speech.kept": (m) =>
      progress(m)?.sentences.some((s) => s.record === m.recordId && !!s.first),
    "speech.costs-money": (m) => {
      const d = delivery(m);
      return d && budget(d.stance.question) && d.stance.position > P.zero;
    },
    "speech.both-more": (m) => money(m, "more"),
    "speech.both-less": (m) => money(m, "less"),
    "speech.one-more-one-less": (m) => money(m, "split"),
    "speech.one-money-one-rule": (m) => {
      const parts = pair(m);
      return (
        parts &&
        parts.length === P.two &&
        parts.filter((p) => budget(p.question)).length === P.one
      );
    },
    "speech.rule-is-cheap": (m) => {
      const rules = pair(m)?.filter((p) => !budget(p.question));
      return rules?.length === P.one
        ? facts.cheapRules.includes(rules[0]!.question)
        : undefined;
    },
    "speech.more-on-this": (m) => {
      const d = delivery(m);
      return d && d.stance.position > P.zero;
    },
    "speech.less-on-this": (m) => {
      const d = delivery(m);
      return d && d.stance.position < P.zero;
    },
  },
  fills: {
    "speech.said": (m) => sentence(m, "liked"),
    "speech.said-they-oppose": (m) => sentence(m, "opposed"),
  },
};
