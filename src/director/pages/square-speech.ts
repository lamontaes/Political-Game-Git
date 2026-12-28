/**
 * A campaign speech at the square, from the written pages: the one closest to
 * you before you start, what you say, somebody who's against it while you're
 * up there, and who walks up when you're done. Who comes, who heard it and
 * what it did to them is the campaign engine's; this only finds the words
 * that are so.
 */
import {
  campaignFor,
  giveSpeech,
  statementSpeechId,
  whoComes,
  type CauseRow,
  timesSaidBefore,
} from "../../core2/modules/campaigns";
import { yesLevels } from "../../core2/modules/laws-reads";
import { P } from "../../core2/parameters";
import { applyCoreEvent, coreAPI } from "../../core2/state";
import { leanedYes } from "../../core2/trait-decisions";
import type { CoreState, PersonId } from "../../core2/types";
import { recordLeaving } from "../leave-talk";
import type { PagePart, PagePiece } from "./page-format";
import {
  addressOf,
  AT_ONCE,
  pageMeanings,
  partAt,
  partCondition,
  placeAt,
  SUBJECTS,
  writtenPage,
} from "./library";
import {
  answerTalk,
  holds,
  partNamed,
  pieceText,
  silentTalk,
  viewTalk,
  type Answered,
  type Offered,
  type Spoken,
} from "./page-talk";
import {
  agrees,
  speechWorld,
  touchOf,
  type SaidPiece,
  type SpeechNow,
} from "./speech-facts";

/** Where each stretch of the speech is written. */
const PARTS = {
  before: placeAt("B006b:19#a1962eb9"),
  against: placeAt("B006b:56#1cee12d9"),
  warmer: placeAt("B006b:121#a783c290"),
  cooler: placeAt("B006b:133#259faecc"),
  same: placeAt("B006b:151#77afcab8"),
  wayIn: placeAt("B008c:33#d2be2eb7"),
  between: placeAt("B008c:158#556cde76"),
  wayOut: placeAt("B008c:166#ea4e3a92"),
};
type Where = { readonly page: string; readonly at: number };

/** A talk that's going on, by where it is on its page. */
export interface SquareTalk extends Where {
  readonly withId: PersonId;
  /** Which exchange of the part it's in. */
  readonly talk: number;
  /** The stand it's about, where it's about one. */
  readonly about?: SaidPiece;
}

export interface SquareSpeech extends SpeechNow {
  readonly step:
    "way-in" | "about" | "say" | "more" | "way-out" | "given" | "done";
  readonly talk: SquareTalk | null;
  /** The stand being put into words now. */
  readonly on: Stand | null;
  /** Everything said so far, in order; "You" is the player. */
  readonly turns: readonly Turn[];
  /** Listeners who walked away in the middle. */
  readonly gone: readonly PersonId[];
  /** The stand the player came to talk about, when they picked it first. */
  readonly first: string | null;
  /** How many times the player had spoken before this. */
  readonly before: number;
  /** Who has had their say: nobody gets two talks in a day. */
  readonly talked: readonly PersonId[];
}
export interface Turn extends Spoken {
  readonly page: string;
  readonly withId?: PersonId;
}

/** What can be picked outside a talk: words to say, or which stand to say next. */
export type SquareChoice =
  | { readonly key: string; readonly text: string }
  | { readonly key: string; readonly stand: Stand };
/** Something the player is for (1) or against (-1). */
export interface Stand {
  readonly question: string;
  readonly position: number;
}
export interface SquareView {
  readonly turns: readonly Turn[];
  readonly talk: {
    readonly withId: PersonId;
    readonly picks: readonly { readonly at: number; readonly text: string }[];
    readonly silence: boolean;
  } | null;
  readonly choices: readonly SquareChoice[];
  readonly step: SquareSpeech["step"];
}

/**
 * Start a speech: who's here, and the one closest to you if anybody is. Null
 * where the player has no stand there are words for: a speech with nothing in
 * the middle is no speech.
 */
export function beginSquare(
  core: CoreState,
  speakerId: PersonId,
  filingId: string,
  venue: string,
  first: string | null = null,
): SquareSpeech | null {
  const api = coreAPI(core);
  const campaign = campaignFor(api, filingId);
  const speech: SquareSpeech = {
    speakerId,
    filingId,
    contestId: campaign.contestId,
    venue,
    date: core.date,
    listeners: whoComes(api, campaign).filter((id) => id !== speakerId),
    said: [],
    interrupted: false,
    stage: "before",
    step: "way-in",
    talk: null,
    on: null,
    turns: [],
    gone: [],
    talked: [],
    first,
    before: timesSaidBefore(api, speakerId, core.date),
  };
  const stands = standsToSay(core, speech);
  if (first && !stands.some((stand) => keyOf(stand) === first))
    throw new Error(`There are no words for ${first} here.`);
  return stands.length
    ? openWithFirst(core, speech, PARTS.before, speech.listeners)
    : null;
}

/** The pages are about people who don't know the player well: never the player's own family, or anyone they live with. */
function isKin(core: CoreState, one: PersonId, other: PersonId): boolean {
  const you = core.people.get(one)!;
  return (
    you.familyIds.has(other) ||
    you.householdId === core.people.get(other)!.householdId
  );
}

/** Opens a part's talk with the first of these people it can be had with. */
function openWithFirst(
  core: CoreState,
  speech: SquareSpeech,
  where: Where,
  people: readonly PersonId[],
  about?: SaidPiece,
): SquareSpeech {
  for (const id of people) {
    if (speech.talked.includes(id) || speech.gone.includes(id)) continue;
    if (isKin(core, speech.speakerId, id)) continue;
    const opened = openPart(core, speech, where, id, about);
    if (opened) return { ...opened, talked: [...opened.talked, id] };
  }
  return speech;
}

function openPart(
  core: CoreState,
  speech: SquareSpeech,
  where: Where,
  withId: PersonId,
  about?: SaidPiece,
): SquareSpeech | null {
  const page = writtenPage(where.page);
  const part = partAt(where.page, where.at);
  const world = speechWorld(core, speech, withId, about);
  const condition = partCondition(page, part);
  if (!condition?.needs || holds(world, condition.needs) !== true) return null;
  const means = pageMeanings(where.page);
  for (const [index, talk] of part.talks.entries()) {
    const view = viewTalk(talk, means, world);
    if (!view) continue;
    const next = { ...speech, turns: said(speech, view.opens, where, withId) };
    return {
      ...next,
      talk: view.picks.length
        ? { ...where, withId, talk: index, ...(about ? { about } : {}) }
        : null,
    };
  }
  return null;
}

const said = (
  speech: SquareSpeech,
  answered: Answered,
  where: Where,
  withId?: PersonId,
): readonly Turn[] => [
  ...speech.turns,
  ...answered.lines.map((line) => ({
    ...line,
    page: where.page,
    ...(withId ? { withId } : {}),
  })),
];

/** Say one of the picks in the talk that's going on, or nothing (`null`). */
export function answerSquare(
  core: CoreState,
  speech: SquareSpeech,
  at: number | null,
): SquareSpeech {
  const { talk } = speech;
  if (!talk) throw new Error("Nobody's talking to you.");
  const means = pageMeanings(talk.page);
  const world = speechWorld(core, speech, talk.withId, talk.about);
  const written = partAt(talk.page, talk.at).talks[talk.talk]!;
  const offered = picksNow(core, speech, talk).find((pick) => pick.at === at);
  const answer =
    at === null
      ? silentTalk(written, means, world)
      : offered && answerTalk(written, at, means, world);
  if (!answer) throw new Error("That isn't one of the things to say.");
  if (offered)
    speech = {
      ...speech,
      turns: [
        ...speech.turns,
        {
          at: offered.at,
          page: talk.page,
          withId: talk.withId,
          ...(offered.act ? {} : { who: "You" }),
          text: offered.text,
        },
      ],
    };
  keepReply(core, speech, talk, at, offered?.text, answer.keeps);
  let next: SquareSpeech = {
    ...speech,
    turns: said(speech, answer, talk, talk.withId),
    talk: null,
    gone: answer.keeps.includes("left-early")
      ? [...speech.gone, talk.withId]
      : speech.gone,
  };
  if (answer.goes) {
    const to = partNamed(writtenPage(talk.page), answer.goes);
    if (!to) throw new Error(`${talk.page} has no "${answer.goes}".`);
    const on = goOn(core, next, talk, to);
    if (!on) throw new Error(`"${answer.goes}" has nothing to say here.`);
    next = on;
  }
  return next.talk ? next : afterTalk(core, next, talk);
}

const goOn = (
  core: CoreState,
  speech: SquareSpeech,
  { page, withId, about }: SquareTalk,
  to: PagePart,
) => openPart(core, speech, { page, at: to.at }, withId, about);

/** What can be said in a talk now. One that leads to a part with nothing to say isn't offered. */
function picksNow(
  core: CoreState,
  speech: SquareSpeech,
  talk: SquareTalk,
): readonly Offered[] {
  const means = pageMeanings(talk.page);
  const world = speechWorld(core, speech, talk.withId, talk.about);
  const written = partAt(talk.page, talk.at).talks[talk.talk]!;
  return (viewTalk(written, means, world)?.picks ?? []).filter((pick) => {
    const goes = answerTalk(written, pick.at, means, world)?.goes;
    const to = goes && partNamed(writtenPage(talk.page), goes);
    return !goes || (!!to && !!goOn(core, speech, talk, to));
  });
}

/**
 * What was said, to whom, kept as every scene's reply is. Only the two of them
 * have it: what the crowd knows is the stand, from the speech.
 */
function keepReply(
  core: CoreState,
  speech: SquareSpeech,
  talk: SquareTalk,
  at: number | null,
  line: string | undefined,
  keeps: readonly string[],
): void {
  const id = `page-reply:${speech.speakerId}:${talk.withId}:${speech.date}:${speech.venue}:${talk.page}:${at ?? `${talk.at}.${talk.talk}.silent`}`;
  if (core.eventIds.has(id)) return;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [speech.speakerId, talk.withId],
    placeId: core.people.get(speech.speakerId)!.placeId,
    facts: {
      typeKey: "written-page",
      causeId: speech.filingId,
      saidAt: addressOf(talk.page, at ?? talk.at),
      ...(line ? { line } : { silent: "yes" }),
      ...(keeps.length ? { kept: keeps.join(" ") } : {}),
    },
    source: {
      tag: "SOURCED",
      citation: "Recorded talk: what the player chose to say.",
      asOf: core.date,
    },
  });
}

/** Walk away in the middle of the talk that's going on: the speech goes on from there. */
export function leaveSquare(
  core: CoreState,
  speech: SquareSpeech,
): SquareSpeech {
  const { talk } = speech;
  if (!talk) throw new Error("Nobody's talking to you.");
  const last = speech.turns
    .filter(
      (turn) => turn.withId === talk.withId && turn.who && turn.who !== "You",
    )
    .at(-P.one);
  recordLeaving(core, {
    playerId: speech.speakerId,
    otherId: talk.withId,
    talkId: `${squareSpeechId(speech)}:${talk.page}:${talk.at}.${talk.talk}`,
    venue: speech.venue,
    about: talk.about?.question,
    last: last?.text,
    saidAt: last && addressOf(talk.page, last.at),
    nearIds: speech.listeners,
  });
  return afterLeaving(core, { ...speech, talk: null }, talk);
}

/** Where walking away takes the player: back to the speech, or done with it. */
const afterLeaving = afterTalk;

const keyOf = ({ question, position }: Stand) => `${question}=${position}`;

/** Up to four of them at a time. When there are more, the next speech starts where this one stopped. */
function four<T>(speech: SquareSpeech, all: readonly T[]): T[] {
  if (all.length <= AT_ONCE) return [...all];
  const from = speech.before * AT_ONCE;
  return Array.from(
    { length: AT_ONCE },
    (_, step) => all[(from + step) % all.length]!,
  );
}

/** What can be picked now, outside a talk. */
function choicesNow(core: CoreState, speech: SquareSpeech): SquareChoice[] {
  return four(speech, allChoices(core, speech));
}

function allChoices(core: CoreState, speech: SquareSpeech): SquareChoice[] {
  if (speech.talk) return [];
  if (speech.step === "way-in") return pieces(core, speech, PARTS.wayIn);
  if (speech.step === "way-out") return pieces(core, speech, PARTS.wayOut);
  if (speech.step === "say") return waysToSay(core, speech, speech.on!);
  if (speech.step === "about" || speech.step === "more")
    return standsToSay(core, speech).map((stand) => ({
      key: keyOf(stand),
      stand,
    }));
  return [];
}

function pieces(
  core: CoreState,
  speech: SquareSpeech,
  where: Where,
): { key: string; text: string }[] {
  const world = speechWorld(core, speech);
  const means = pageMeanings(where.page);
  return partAt(where.page, where.at).pieces.flatMap((piece) => {
    const when = means(piece.name, piece.at);
    if (!when?.needs || holds(world, when.needs) !== true) return [];
    return worded(core, speech, where.page, piece);
  });
}

function worded(
  core: CoreState,
  speech: SquareSpeech,
  page: string,
  piece: PagePiece,
): { key: string; text: string }[] {
  const lines = pieceLines(core, speech, page, piece);
  const text = lines
    ?.filter((line) => line.who)
    .map((line) => line.text)
    .join(" ");
  return text ? [{ key: `${page}:${piece.at}`, text }] : [];
}

/** A piece as it's said and seen, or null where it can't be said now. */
function pieceLines(
  core: CoreState,
  speech: SquareSpeech,
  page: string,
  { at, bits }: PagePiece,
): Turn[] | null {
  const lines = pieceText(
    bits,
    at,
    pageMeanings(page),
    speechWorld(core, speech),
  );
  return lines && lines.map((line) => ({ ...line, page }));
}

/** The lines of a piece that was picked, by its key. */
function linesAt(core: CoreState, speech: SquareSpeech, key: string): Turn[] {
  const [page, at] = key.split(":") as [string, string];
  const piece = writtenPage(page)
    .parts.flatMap((part) => part.pieces)
    .find((row) => row.at === Number(at))!;
  return pieceLines(core, speech, page, piece)!;
}

/** The player's own stands in this race that there are words for, not said yet. */
function standsToSay(core: CoreState, speech: SquareSpeech) {
  const { platform } = campaignFor(coreAPI(core), speech.filingId);
  return platform
    .filter((stand) => stand.position !== P.zero)
    .map((stand) => ({
      question: stand.question,
      position: Math.sign(stand.position),
    }))
    .filter(
      (stand) =>
        !speech.said.some((piece) => piece.question === stand.question) &&
        waysToSay(core, speech, stand).length > P.zero,
    );
}

/** The part of a page that's about a question. */
function subjectPart(question: string): { page: string; part: PagePart }[] {
  return Object.entries(SUBJECTS)
    .filter(([, about]) => about === question)
    .map(([place]) => {
      const { page, at } = placeAt(place);
      return { page, part: partAt(page, at) };
    });
}

function waysToSay(
  core: CoreState,
  speech: SquareSpeech,
  stand: Stand,
): { key: string; text: string }[] {
  const isRule = !stand.question.startsWith("budget-line:");
  const already =
    isRule && yesLevels(coreAPI(core), stand.question).length > P.zero;
  const going = {
    ...speech,
    said: [...speech.said, { ...stand, page: "", at: P.zero }],
  };
  return subjectPart(stand.question).flatMap(({ page, part }) => {
    const condition = partCondition(writtenPage(page), part);
    if (
      condition &&
      (!condition.needs ||
        holds(speechWorld(core, going), condition.needs) !== true)
    )
      return [];
    return part.pieces
      .filter((piece) => sideOf(piece.name, already) === stand.position)
      .flatMap((piece) => worded(core, going, page, piece));
  });
}

/** Which way a piece goes: more and for are one way, less and against the other; none where it doesn't fit the law now. */
function sideOf(name: string, already: boolean): number | undefined {
  const kept = /^IF .*\bALREADY\b.*\b(KEEP|LEAVE)\b/.test(name);
  if (/^IF .*\bALREADY\b/.test(name))
    return already ? (kept ? P.one : -P.one) : undefined;
  if (already) return undefined;
  if (/^(MORE|FOR)\b/.test(name)) return P.one;
  if (/^(LESS|AGAINST)\b/.test(name)) return -P.one;
  return undefined;
}

/** Take a choice: a way in, what to talk about, how to say it, or a way out. */
export function chooseSquare(
  core: CoreState,
  speech: SquareSpeech,
  key: string,
): SquareSpeech {
  const choice = choicesNow(core, speech).find((row) => row.key === key);
  if (!choice) throw new Error("That isn't on offer.");
  if ("stand" in choice) return { ...speech, step: "say", on: choice.stand };
  const [page, at] = key.split(":") as [string, string];
  const piece: SaidPiece = {
    page,
    at: Number(at),
    ...(speech.step === "say" ? speech.on! : {}),
  };
  const second =
    speech.step === "say" && speech.said.some((row) => row.question);
  const next: SquareSpeech = {
    ...speech,
    stage: "under-way",
    said: [...speech.said, piece],
    on: null,
  };
  const turns: Turn[] = [
    ...(second ? bridge(core, next) : []),
    ...linesAt(core, next, key),
  ];
  const spoken = { ...next, turns: [...next.turns, ...turns] };
  if (speech.step === "way-in") {
    const { first } = speech;
    const on = standsToSay(core, spoken).find((row) => keyOf(row) === first);
    return on ? { ...spoken, step: "say", on } : { ...spoken, step: "about" };
  }
  if (speech.step === "way-out") return give(core, spoken);
  return heckled(core, { ...spoken, step: second ? "way-out" : "more" });
}

/** What goes between two stands: the first of the page's that's so. */
function bridge(core: CoreState, speech: SquareSpeech): Turn[] {
  const [first] = pieces(core, speech, PARTS.between);
  return first ? linesAt(core, speech, first.key) : [];
}

/** One stand is enough. */
export function wrapUp(speech: SquareSpeech): SquareSpeech {
  if (speech.step !== "more" || speech.talk)
    throw new Error("You haven't said anything yet.");
  return { ...speech, step: "way-out" };
}

/** Whoever is most against it speaks up, if they're somebody who would. Once a speech. */
function heckled(core: CoreState, speech: SquareSpeech): SquareSpeech {
  const piece = speech.said.at(-P.one)!;
  if (speech.interrupted) return speech;
  const loudest = speech.listeners
    .map((id) => ({ id, view: agrees(core, id, piece) ?? P.zero }))
    .filter(
      ({ id, view }) =>
        view < P.zero &&
        leanedYes(
          core,
          core.people.get(id)!,
          "conversation.reply-reach",
          "carry-on",
          "keep-short",
          -view,
        ),
    )
    .sort((a, b) => a.view - b.view || a.id.localeCompare(b.id))
    .map(({ id }) => id);
  const after = openWithFirst(core, speech, PARTS.against, loudest, piece);
  return after === speech ? speech : { ...after, interrupted: true };
}

/** The speech is given: the campaign engine says who heard it and what it did. */
function give(core: CoreState, speech: SquareSpeech): SquareSpeech {
  const stands = speech.said.filter((piece) => piece.question);
  const causes: readonly CauseRow[] = giveSpeech(coreAPI(core), {
    filingId: speech.filingId,
    venue: speech.venue,
    statements: stands.map((piece) => ({
      question: piece.question!,
      position: piece.position!,
    })),
    saidAt: Object.fromEntries(
      stands.map((piece) => [piece.question!, addressOf(piece.page, piece.at)]),
    ),
  });
  const heard = [...new Set(causes.map((row) => row.voterId as PersonId))];
  // Somebody who heard it has to be somebody: a name is never made up for one.
  const nobody = heard.filter((id) => !core.people.has(id));
  if (nobody.length)
    throw new Error(`Heard it, and isn't a person here: ${nobody.join(", ")}`);
  return walkUp(core, {
    ...speech,
    stage: "given",
    step: "given",
    listeners: heard,
  });
}

/** Who comes up when it's over: somebody it moved, the most first, or else anybody who heard it. */
function walkUp(core: CoreState, speech: SquareSpeech): SquareSpeech {
  const people = byHowMoved(core, speech);
  const after = { ...speech, talked: [] };
  // Where a page has somebody ask about a stand that was said, they come first.
  for (const piece of speech.said)
    for (const { page, part } of piece.question
      ? subjectPart(piece.question)
      : []) {
      if (!part.talks.length) continue;
      const where = { page, at: part.at };
      const asked = openWithFirst(core, after, where, people, piece);
      if (asked !== after) return asked;
    }
  return somebodyMoved(core, after, people);
}

function byHowMoved(core: CoreState, speech: SquareSpeech): PersonId[] {
  const by = (id: PersonId) => {
    const row = touchOf(core, speech, id);
    return row ? row.warmthAfter - row.warmthBefore : P.zero;
  };
  // Somebody who hasn't had a turn goes first; in a small crowd, somebody who
  // has can still come up when it's over.
  const had = (id: PersonId) => Number(speech.talked.includes(id));
  return [...speech.listeners].sort(
    (a, b) =>
      had(a) - had(b) ||
      Math.abs(by(b)) - Math.abs(by(a)) ||
      a.localeCompare(b),
  );
}

function somebodyMoved(
  core: CoreState,
  speech: SquareSpeech,
  people: readonly PersonId[],
): SquareSpeech {
  for (const where of [PARTS.warmer, PARTS.cooler, PARTS.same]) {
    const met = openWithFirst(core, speech, where, people);
    if (met !== speech) return met;
  }
  return { ...speech, step: "done" };
}

/** After somebody walks up: one more, if the first only asked about a stand. */
function afterTalk(
  core: CoreState,
  speech: SquareSpeech,
  over: SquareTalk,
): SquareSpeech {
  if (speech.step !== "given") return speech;
  return over.about
    ? somebodyMoved(core, speech, byHowMoved(core, speech))
    : { ...speech, step: "done" };
}

export function squareView(core: CoreState, speech: SquareSpeech): SquareView {
  const { talk } = speech;
  const view =
    talk &&
    viewTalk(
      partAt(talk.page, talk.at).talks[talk.talk]!,
      pageMeanings(talk.page),
      speechWorld(core, speech, talk.withId, talk.about),
    );
  return {
    turns: speech.turns,
    talk: view
      ? {
          withId: talk!.withId,
          picks: picksNow(core, speech, talk!).map(({ at, text }) => ({
            at,
            text,
          })),
          silence: view.silence,
        }
      : null,
    choices: choicesNow(core, speech),
    step: speech.step,
  };
}

/** The speech engine's own id for this speech, for what cites it. */
export const squareSpeechId = (speech: SquareSpeech) =>
  statementSpeechId(speech.speakerId, speech.date, {
    act: "speech",
    venue: speech.venue,
  });
