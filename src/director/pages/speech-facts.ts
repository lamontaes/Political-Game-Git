/**
 * What the pages about a campaign speech ask, answered from the records: the
 * race from the elections engine, who heard it and what it did from the
 * campaign's own touches and each listener's own knowledge, what was said
 * from the lines the player gave. Anything nothing records is left undefined.
 */
import {
  causesFor,
  promiseAt,
  promiseKeyOf,
  type CauseRow,
} from "../../core2/modules/campaigns";
import {
  filingsInContest,
  filingsOfPerson,
} from "../../core2/modules/elections";
import { contestOf } from "../../core2/elections-reads";
import { lawInForceToday } from "../../core2/modules/laws-reads";
import { termsOfPerson } from "../../core2/offices-reads";
import { contestPositions } from "../../core2/contest-positions";
import { viewOf, viewOn } from "../../core2/modules/views";
import { addressesGivenBy } from "../../core2/modules/people";
import { P } from "../../core2/parameters";
import { coreAPI } from "../../core2/state";
import type { CoreState, PersonId } from "../../core2/types";
import { raceMemberTitle, officeSaid } from "../cause-facts";
import { titleInSentence } from "../filing-visit";
import { spokenDate } from "../words";
import type { PageWorld } from "./page-talk";
import { pieceText } from "./page-talk";
import { CHEAP_RULES, pageMeanings, placeAt, writtenPage } from "./library";

/** One thing the player says at the square: whose words, and where they stand by it. */
export interface SaidPiece {
  readonly page: string;
  readonly at: number;
  readonly question?: string;
  readonly position?: number;
}

export interface SpeechNow {
  readonly speakerId: PersonId;
  readonly filingId: string;
  readonly contestId: string;
  readonly venue: string;
  readonly date: string;
  /** Who comes to hear it, before; who did, after. */
  readonly listeners: readonly PersonId[];
  readonly said: readonly SaidPiece[];
  readonly interrupted: boolean;
  readonly stage: "before" | "under-way" | "given";
}

const BUDGET = "budget-line:";

/** The person's touch from this speech, where it reached them. */
export function touchOf(
  core: CoreState,
  speech: SpeechNow,
  personId: PersonId,
): CauseRow | undefined {
  return causesFor(coreAPI(core), personId, speech.speakerId).find(
    (row) =>
      row.act === "speech" &&
      row.date === speech.date &&
      row.actorId === speech.speakerId,
  );
}

/** The key of the record a stand leaves when it's said. */
const keyOf = (speech: SpeechNow, question: string) =>
  promiseKeyOf(speech.speakerId, speech.date, {
    act: "speech",
    venue: speech.venue,
    question,
  });

/** Whether the person knows the stand from hearing it at this speech. */
function heardIt(core: CoreState, speech: SpeechNow, personId: PersonId) {
  return speech.said.filter(
    (piece) =>
      piece.question &&
      core.knowledgeByPerson.get(personId)?.get(keyOf(speech, piece.question))
        ?.value === "heard",
  );
}

/** How far the person's own view goes with what was said on a question: below zero is against. */
export function agrees(
  core: CoreState,
  personId: PersonId,
  piece: SaidPiece,
): number | undefined {
  const api = coreAPI(core);
  const view = viewOf(api, personId);
  return view && piece.question && piece.position
    ? viewOn(api, personId, piece.question, view.lean) * piece.position
    : undefined;
}

/**
 * The first thing said on a stand, as the listener would say it back: from
 * the line the stand's own record says it was said in.
 */
function quoted(
  core: CoreState,
  speech: SpeechNow,
  stand: SaidPiece,
  world: PageWorld,
): string | undefined {
  const at = promiseAt(coreAPI(core), keyOf(speech, stand.question!))?.saidAt;
  if (!at) return undefined;
  const piece = placeAt(at);
  const row = writtenPage(piece.page)
    .parts.flatMap((part) => part.pieces)
    .find((entry) => entry.at === piece.at);
  const text =
    row &&
    pieceText(row.bits, row.at, pageMeanings(piece.page), world)
      ?.filter((line) => line.who)
      .map((line) => line.text)
      .join(" ");
  // One whole sentence, with no stop of its own: the line goes on after it.
  const first = text && /^[^.?!]+(?=[.?!](?:\s|$))/.exec(text)?.[P.zero];
  return first ? `“${first}”` : undefined;
}

export function speechWorld(
  core: CoreState,
  speech: SpeechNow,
  themId?: PersonId,
  /** The one stand they're talking about; the last one said when not given. */
  about?: SaidPiece,
): PageWorld {
  const api = coreAPI(core);
  const { speakerId } = speech;
  const contest = contestOf(api, speech.contestId);
  const them = themId ? core.people.get(themId) : undefined;
  const stands = speech.said.filter((piece) => piece.question);
  const now = about ?? stands.at(-P.one);
  /** What they could be for or against here. */
  const theirs = about ? [about] : stands;
  const spending = stands.filter((piece) => piece.question!.startsWith(BUDGET));
  const more = spending.filter((piece) => piece.position! > P.zero).length;
  const less = spending.length - more;
  const two = stands.length === P.two;
  const touch = () => (themId ? touchOf(core, speech, themId) : undefined);
  const moved = () => {
    const row = touch();
    return row && row.warmthAfter - row.warmthBefore;
  };
  const others = () =>
    speech.listeners.filter((id) => id !== themId && id !== speakerId);
  const against = (id: PersonId) =>
    now ? (agrees(core, id, now) ?? P.zero) < P.zero : undefined;
  const opposed = () =>
    themId
      ? theirs
          .map((piece) => ({ piece, view: agrees(core, themId, piece) }))
          .filter((row) => row.view !== undefined && row.view < P.zero)
          .sort((a, b) => a.view! - b.view!)[P.zero]?.piece
      : undefined;
  const liked = () =>
    themId
      ? heardIt(core, speech, themId)
          .map((piece) => ({ piece, view: agrees(core, themId, piece) }))
          .filter((row) => row.view !== undefined && row.view > P.zero)
          .sort((a, b) => b.view! - a.view!)[P.zero]?.piece
      : undefined;

  const facts: Record<string, () => boolean | undefined> = {
    "race.running": () =>
      !!contest &&
      contest.electionDate >= core.date &&
      filingsOfPerson(api, speakerId).some(
        (row) => row.id === speech.filingId && row.status !== "withdrawn",
      ),
    "race.one-rival": () =>
      !!contest &&
      filingsInContest(api, contest.id).filter(
        (row) => row.personId !== speakerId && row.status !== "withdrawn",
      ).length === P.one,
    "race.sets-this": () =>
      contest && now
        ? contestPositions(api, contest).includes(now.question!)
        : undefined,
    "speech.kept": () => (themId ? !!(liked() ?? opposed()) : undefined),
    "speech.under-way": () => speech.stage === "under-way",
    "speech.interrupted": () => speech.interrupted,
    "speech.both-more": () => two && more === P.two,
    "speech.both-less": () => two && less === P.two,
    "speech.more-then-less": () =>
      two &&
      more === P.one &&
      less === P.one &&
      spending[P.zero]!.position! > P.zero,
    "speech.money-then-rule": () =>
      two && spending.length === P.one && spending[P.zero] === stands[P.zero],
    "speech.rule-is-cheap": () =>
      stands.length
        ? stands.some((piece) => CHEAP_RULES.has(piece.question!))
        : undefined,
    "speech.costs-money": () =>
      now && now.question!.startsWith(BUDGET) && now.position! > P.zero,
    "speech.less-on-this": () => now && now.position! < P.zero,
    "speech.more-on-this": () => now && now.position! > P.zero,
    "audience.any": () => speech.listeners.length > P.zero,
    "audience.two": () => speech.listeners.length === P.two,
    "audience.more-than-one": () => speech.listeners.length > P.one,
    "audience.others": () => others().length > P.zero,
    "audience.others-against": () => now && others().some((id) => against(id)),
    "them.waiting": () =>
      themId ? speech.listeners.includes(themId) : undefined,
    "them.heard": () =>
      themId ? heardIt(core, speech, themId).length > P.zero : undefined,
    "them.warmer": () => {
      const by = moved();
      return by === undefined ? undefined : by > P.zero;
    },
    "them.cooler": () => {
      const by = moved();
      return by === undefined ? undefined : by < P.zero;
    },
    "them.against": () => (themId && stands.length ? !!opposed() : undefined),
    "them.would-leave-it-alone": () =>
      themId && now && !now.question!.startsWith(BUDGET)
        ? now.position! > P.zero &&
          lawInForceToday(api, now.question!).value !== P.one &&
          !!against(themId)
        : undefined,
    "them.has-sister": () =>
      them &&
      (them.pastFacts ?? []).some((fact) => {
        const kin =
          fact.kind === "family:sibling"
            ? core.people.get(fact.facts?.otherPersonId as PersonId)
            : undefined;
        return !!kin?.alive && kin.looks?.gender === "female";
      }),
    "them.heard-another-speech": () =>
      themId && contest
        ? filingsInContest(api, contest.id)
            .filter((row) => row.personId !== speakerId)
            .some((rival) =>
              causesFor(api, themId, rival.personId).some(
                (row) => row.act === "speech",
              ),
            )
        : undefined,
    "you.gave-speech-before": () =>
      addressesGivenBy(api, speakerId).length > P.zero,
    "you.hold-office": () =>
      contest &&
      termsOfPerson(api, speakerId).some(
        (row) => row.officeId === contest.officeId && row.status === "serving",
      ),
    "law.groceries-taxed": () => {
      const exempt = now && lawInForceToday(api, now.question!).value;
      return exempt === null || exempt === undefined
        ? undefined
        : exempt !== P.one;
    },
  };
  const fills: Record<string, () => string | undefined> = {
    "you.name": () => {
      const you = core.people.get(speakerId);
      return you && `${you.givenName} ${you.familyName}`;
    },
    "race.office-said": () =>
      officeSaid(core, { contestId: speech.contestId })?.text,
    "race.member-said": () =>
      contest &&
      (raceMemberTitle(core, contest.id) ?? titleInSentence(contest.title)),
    "race.day-said": () =>
      contest && spokenDate(contest.electionDate, core.date),
    "speech.said": () => {
      const piece = liked();
      return piece && quoted(core, speech, piece, world);
    },
    "speech.said-they-oppose": () => {
      const piece = opposed();
      return piece && quoted(core, speech, piece, world);
    },
  };
  const world: PageWorld = {
    fact: (name) => read(facts, name)(),
    fill: (name) => read(fills, name)(),
  };
  return world;
}

/** A page may ask only what's answered here; anything else is a mistake in the list. */
function read<T>(from: Record<string, () => T>, name: string): () => T {
  const reader = from[name];
  if (!reader) throw new Error(`Nothing here answers "${name}".`);
  return reader;
}
