/**
 * What the two ways of building an opening speech share: the parts that are
 * true today, how one is chosen over another, the stands the President speaks
 * on, and what the first term did (src/director/inaugural-everyday.ts and
 * inaugural-formal.ts build with them). A part is chosen for what it says
 * about this world and this President. The world's seed gives each part a number
 * from 0 to 1. A formal speech reads it only to settle a tie. An everyday speech
 * adds it to the part's score, so it can also put a part ahead of one that
 * scores up to a point higher. A voice, a kind of speech and the stands are
 * scored without it, and it settles only their ties.
 */
import inauguralData from "./data/inaugural.json" with { type: "json" };
import { stableHash } from "../core2/kernel/ids";
import { P } from "../core2/parameters";
import { markWordsStopgap } from "../core2/stopgaps";
import {
  INAUGURAL_WORDS,
  type SpeechPart,
  type StandSide,
  type Trouble,
  type Voice,
  type Wording,
} from "../english/inaugural-words";
import {
  lean,
  speechNumber,
  type InauguralFacts,
  type SpokenStand,
} from "./inaugural-facts";

/** One kind of speech: what calls for it, whom it suits and the orders it can run in. */
export interface KindRow {
  readonly base: number;
  readonly pull: readonly string[];
  /** The kind of address it is on record. */
  readonly style: string;
  readonly orders: readonly (readonly string[])[];
  readonly needs?: readonly string[];
  readonly bars?: readonly string[];
  readonly add?: Readonly<Record<string, number>>;
  readonly mood?: string;
  /** It opens only with a part written for it. */
  readonly own?: boolean;
}

interface VoiceRow {
  readonly formal: boolean;
  readonly facets: readonly string[];
  readonly bars?: readonly string[];
  readonly kinds?: readonly string[];
}

export const RULES = inauguralData as unknown as {
  readonly voices: Readonly<Record<Voice, VoiceRow>>;
  /** The voices a President can be given: those the owner has read and passed. */
  readonly voicesInUse: readonly Voice[];
  readonly kinds: Readonly<Record<string, KindRow>>;
  readonly formalKinds: Readonly<Record<string, KindRow>>;
  readonly caresFacets: readonly string[];
  readonly refrainFacets: readonly string[];
  readonly refrains: readonly string[];
  readonly groups: Readonly<Record<string, string>>;
  readonly nearGroups: readonly (readonly [string, string])[];
  readonly neverOpens: readonly string[];
  readonly debtClash: {
    readonly question: string;
    readonly sides: readonly StandSide[];
    readonly against: readonly string[];
  };
  readonly mostTimesSaid: Readonly<Record<string, number>>;
  readonly tics: Readonly<Record<string, number>>;
  readonly dropFirst: readonly string[];
  readonly keepsInKind: Readonly<Record<string, string>>;
  readonly addWhenShort: readonly string[];
  readonly dropFirstFormal: readonly string[];
  readonly addWhenShortFormal: readonly string[];
  readonly plainFacts: readonly string[];
  /** What a part says about the country, as a hearer names it afterward (data/english/year-claims.json). */
  readonly yearClaims: Readonly<Record<string, readonly string[]>>;
  readonly joins: {
    readonly leadsOn: readonly string[];
    readonly leadFor: Readonly<Record<string, string>>;
    readonly noLead: readonly string[];
    readonly recordFirst: readonly string[];
  };
  readonly smaller: Readonly<Record<string, { readonly value: number }>>;
  readonly numbers: Readonly<Record<string, { readonly value: number }>>;
};

/** One thing the speech says, in the order it says it. */
export interface Saying {
  readonly id: string;
  readonly kind: string;
  readonly wording: Wording;
  readonly text: readonly string[];
  /** What it needed to be true. */
  readonly when: readonly string[];
  /** The stands it speaks on, the first being the one it says. */
  readonly stands: readonly SpokenStand[];
  /** The sentence that says the stand. */
  readonly quote?: number;
  /** The lead-in said before it. */
  readonly lead?: { readonly id: string; readonly text: string };
}

/** A speech as chosen, before its slots are filled. */
export interface PickedSpeech {
  readonly voice: Voice;
  readonly kind: string;
  readonly style: string;
  readonly says: readonly Saying[];
  readonly stands: readonly SpokenStand[];
  /** The words only this speech's own choices fill. */
  readonly fills: Readonly<Record<string, string>>;
}

export interface Speaker {
  readonly facts: InauguralFacts;
  readonly voice: Voice;
  /** A key's number from 0 to 1, by the world's seed: it settles ties, and an everyday speech adds it to a part's score. */
  readonly tie: (key: string) => number;
}

const HEX = "0123456789abcdef";
const TIE_DIGITS = "0123456789ab".length;
/** The world's own answer between things nothing else decides. */
export function tieOf(seed: string, key: string): number {
  const hex = stableHash(`${seed}/inaugural/${key}`).slice(P.zero, TIE_DIGITS);
  return parseInt(hex, HEX.length) / HEX.length ** hex.length;
}

/** The highest of some rows by score, then by the tie. */
export function best<T>(
  rows: readonly T[],
  score: (row: T) => number,
  tie: (row: T) => number,
): T | undefined {
  let top: { row: T; score: number; tie: number } | undefined;
  for (const row of rows) {
    const at = { row, score: score(row), tie: tie(row) };
    if (
      !top ||
      at.score > top.score ||
      (at.score === top.score && at.tie > top.tie)
    )
      top = at;
  }
  return top?.row;
}

/** Whether a voice has words for a stand on its side; it speaks on the ones it does. */
export function hasWords(voice: Voice, row: SpokenStand): boolean {
  const same = (part: { question?: string; side?: StandSide }) =>
    part.question === row.question && part.side === row.side;
  return RULES.voices[voice].formal
    ? INAUGURAL_WORDS.bigPoints.some(
        (point) => point.voice === voice && same(point),
      )
    : INAUGURAL_WORDS.parts.some(
        (part) =>
          part.kind === "aim" &&
          same(part) &&
          (part.fits?.includes(voice) || part.borrows?.includes(voice)),
      );
}

/** A stand a speech may open on: any but the debt, the capital and Congress's stocks. */
const isOpener = (voice: Voice, row: SpokenStand): boolean =>
  !RULES.neverOpens.includes(row.question) && hasWords(voice, row);

/** Whether some stand of the President's is one this voice may open on. */
export const hasOpener = (voice: Voice, facts: InauguralFacts): boolean =>
  facts.stands.some((row) => isOpener(voice, row));

/**
 * Whether a voice can give this President's speech. A formal speech is built
 * around a stand, so it needs one to open on; the everyday voices can also
 * speak on a small cause alone, or say plainly that they brought no list.
 */
export const canSpeak = (voice: Voice, facts: InauguralFacts): boolean =>
  !RULES.voices[voice].bars?.some((key) => facts.holds.has(key)) &&
  (!RULES.voices[voice].formal || hasOpener(voice, facts));

/**
 * The voice in use that the President's temperament comes closest to, of those
 * that can give their speech.
 */
export function voiceOf(facts: InauguralFacts, seed: string): Voice {
  const voice = best(
    RULES.voicesInUse.filter((voice) => canSpeak(voice, facts)),
    (voice) =>
      RULES.voices[voice].facets.reduce(
        (sum, key) => sum + (facts.traits[key] ?? P.zero),
        P.zero,
      ) / Math.sqrt(RULES.voices[voice].facets.length),
    (voice) => tieOf(seed, `voice/${voice}`),
  );
  if (!voice)
    throw new Error("No voice in use has words for this President's stands");
  return voice;
}

/** Whether everything a part needs is so. */
export const holdsAll = (
  when: readonly string[] | undefined,
  holds: { has(key: string): boolean },
): boolean =>
  (when ?? []).every((key) =>
    key.startsWith("!") ? !holds.has(key.slice(P.one)) : holds.has(key),
  );

/** The kind of speech this President gives today. */
export function kindFor(
  speaker: Speaker,
  kinds: Readonly<Record<string, KindRow>>,
  allowed: (kind: string) => boolean = () => true,
): string {
  const { holds, traits } = speaker.facts;
  const kind = best(
    Object.keys(kinds).filter(
      (key) =>
        allowed(key) &&
        holdsAll(kinds[key]!.needs, holds) &&
        !kinds[key]!.bars?.some((fact) => holds.has(fact)),
    ),
    (key) =>
      kinds[key]!.base +
      Object.entries(kinds[key]!.add ?? {}).reduce(
        (sum, [key, more]) => sum + (holds.has(key) ? more : P.zero),
        P.zero,
      ) +
      lean(traits, kinds[key]!.pull) * speechNumber("traitWeight"),
    (key) => speaker.tie(`kind/${key}`),
  );
  if (!kind) throw new Error("No kind of opening speech fits this President");
  return kind;
}

/** One of a kind's orders. */
export const orderOf = (speaker: Speaker, row: KindRow, kind: string) =>
  best(
    row.orders.map((order, at) => ({ order, at })),
    () => P.zero,
    ({ at }) => speaker.tie(`order/${kind}/${at}`),
  )!.order;

const ANSWERS = new Map<string, Set<Trouble>>();
for (const part of INAUGURAL_WORDS.parts)
  if (part.question && part.side && part.answers) {
    const key = `${part.question}/${part.side}`;
    ANSWERS.set(key, new Set([...(ANSWERS.get(key) ?? []), ...part.answers]));
  }
/** Whether a stand would help with the country's trouble. */
export const answersTrouble = (
  row: SpokenStand,
  trouble: readonly Trouble[],
): boolean =>
  trouble.some((key) => ANSWERS.get(`${row.question}/${row.side}`)?.has(key));

/** The President's stands, the ones they'd most want to speak on first. */
export function rankedStands(speaker: Speaker): SpokenStand[] {
  const { facts, tie } = speaker;
  const score = (row: SpokenStand) =>
    Math.abs(row.stand.stance) +
    (facts.pull.get(row.question) ?? P.zero) +
    (answersTrouble(row, facts.trouble)
      ? speechNumber("answerWeight")
      : P.zero) -
    (row.side === "keep" ? speechNumber("keepWeight") : P.zero) +
    (RULES.smaller[row.question]?.value ?? P.zero);
  return [...facts.stands].sort(
    (a, b) =>
      score(b) - score(a) ||
      tie(`stand/${b.question}`) - tie(`stand/${a.question}`),
  );
}

/** Whether two stands can't share a speech: cutting the debt beside a new thing to pay for. */
export function clashes(
  row: SpokenStand,
  chosen: readonly SpokenStand[],
): boolean {
  const { question, sides, against } = RULES.debtClash;
  const debt = (at: SpokenStand) =>
    at.question === question && sides.includes(at.side);
  const costs = (at: SpokenStand) =>
    against.includes(at.question) && at.side === "want";
  return (debt(row) && chosen.some(costs)) || (costs(row) && chosen.some(debt));
}

/** The stand that answers the trouble, where it's near enough their strongest to come first. */
export function answerFirst(
  ranked: readonly SpokenStand[],
  facts: InauguralFacts,
): SpokenStand | undefined {
  const at = ranked.findIndex((row) => answersTrouble(row, facts.trouble));
  if (at < P.zero) return undefined;
  const strength = (row: SpokenStand) =>
    Math.abs(row.stand.stance) + (facts.pull.get(row.question) ?? P.zero);
  return strength(ranked[at]!) >=
    strength(ranked[P.zero]!) - speechNumber("answerWithin")
    ? ranked[at]
    : undefined;
}

/** How this voice says one thing done in the first term, after "we". */
function winWords(
  speaker: Speaker,
  question: string,
  record: string,
): string | undefined {
  const rows = INAUGURAL_WORDS.wins.filter(
    (row) => row.question === question && row.record === record,
  );
  const row =
    rows.find((entry) => entry.voice === speaker.voice) ??
    rows.find((entry) => !entry.voice);
  return row
    ? best(
        row.afterWe,
        () => P.zero,
        (words) => speaker.tie(`win/${question}/${words}`),
      )
    : undefined;
}

/** The first term's own list, in words: what they changed, then what they kept or held off that the speech doesn't argue. */
export function firstTermWins(
  speaker: Speaker,
  spoken: readonly SpokenStand[],
): string[] {
  const { facts } = speaker;
  if (!facts.holds.has("term2")) return [];
  // stopgapId: SG-WORDS-inaugural-first-term-results
  markWordsStopgap("SG-WORDS-inaugural-first-term-results");
  const most = P.two + P.one;
  const wins = facts.firstTerm.flatMap(({ question, record }) =>
    spoken.some((row) => row.question === question)
      ? []
      : (winWords(speaker, question, record) ?? []),
  );
  const done = new Set(facts.firstTerm.map((row) => row.question));
  for (const row of rankedStands(speaker)) {
    if (
      wins.length >=
      (facts.holds.has("trouble.prices") || facts.holds.has("trouble.both")
        ? most
        : P.two)
    )
      break;
    if (row.side !== "keep" && row.side !== "wont") continue;
    if (
      done.has(row.question) ||
      spoken.some((at) => at.question === row.question)
    )
      continue;
    const words = winWords(
      speaker,
      row.question,
      row.side === "keep" ? "kept" : "held",
    );
    if (words) wins.push(words);
  }
  if (facts.holds.has("pay.ahead")) {
    const words = winWords(speaker, "economy", "pay");
    if (words) wins.splice(P.one, P.zero, words);
  }
  return wins.slice(P.zero, most);
}

/** "we did this. We did that." */
export const saidWins = (wins: readonly string[], capital: boolean): string =>
  wins.map((win, at) => `${at || capital ? "We" : "we"} ${win}.`).join(" ");

/** A chosen part as the speech says it. */
export function saying(
  speaker: Speaker,
  part: SpeechPart,
  extra: Partial<Saying> = {},
): Saying {
  const plain =
    part.plainer &&
    (speaker.voice === "blunt one" || speaker.voice === "fighter");
  return {
    id: part.id,
    kind: part.kind,
    wording: plain ? "plainer" : "text",
    text: plain ? part.plainer! : part.text,
    when: part.when ?? [],
    stands: [],
    ...(part.quote !== undefined ? { quote: part.quote } : {}),
    ...extra,
  };
}
