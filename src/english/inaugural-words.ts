/**
 * The words of the President's opening speech (data/english/inaugural.json),
 * as the writer wrote them: whole parts, each a few sentences in order. A
 * speech's record keeps a sentence by its key (`inaugural/<part>/<n>`), so
 * every reader of the address says it from here and none keeps a copy.
 */
import data from "../../data/english/inaugural.json" with { type: "json" };

export type Voice =
  | "statesman"
  | "comforter"
  | "commander"
  | "orator"
  | "explainer"
  | "blunt one"
  | "neighbor"
  | "fighter";
/** What a President means to do about a law: pass it, keep it out, keep it, or end it. */
export type StandSide = "want" | "wont" | "keep" | "undo";
export type Hazard = "floods" | "storms" | "wildfires";
export type Trouble = "jobs" | "prices";

/** Something the speech can say: a part, in sentences. */
export interface SpeechPart {
  readonly id: string;
  readonly kind: string;
  readonly text: readonly string[];
  /** The same part as a blunt speaker says it ("I want" for "I'd like"). */
  readonly plainer?: readonly string[];
  /** The same part once the speech has already spoken of the disaster. */
  readonly afterDisaster?: readonly string[];
  readonly voices: readonly Voice[];
  /** The voices that can say it. */
  readonly fits?: readonly Voice[];
  /** The voices that say it only when nothing of their own fits. */
  readonly borrows?: readonly Voice[];
  /** Written for one voice alone. */
  readonly own?: boolean;
  /** What has to be true ("!" for what must not be). */
  readonly when?: readonly string[];
  /** What it says that a speech says only so many times. */
  readonly says?: readonly string[];
  readonly question?: string;
  readonly side?: StandSide;
  /** The sides an argument serves, where it serves more than one. */
  readonly sides?: readonly StandSide[];
  /** Two stands said together, by question. */
  readonly stands?: Readonly<Record<string, StandSide>>;
  readonly answers?: readonly Trouble[];
  readonly notWhenTrouble?: readonly Trouble[];
  readonly order?: "first" | "notfirst";
  readonly moods?: readonly string[];
  readonly place?: "lead" | "follow" | "late";
  readonly leadsTo?: string;
  readonly person?: readonly string[];
  /** The sentence that says the stand itself, the one people repeat. */
  readonly quote?: number;
}

export interface BigPoint {
  readonly id: string;
  readonly voice: Voice;
  readonly question: string;
  readonly side: StandSide;
  readonly first: readonly string[];
  readonly second: readonly string[];
}

export interface JoinLine {
  readonly before: string;
  readonly sides?: readonly StandSide[];
  readonly text: string;
  /** The lead-in it can only come right after. */
  readonly rightAfter?: string;
  readonly voices: readonly Voice[];
  readonly fits: readonly Voice[];
}

interface Words {
  readonly greetings: readonly {
    readonly voices: readonly Voice[];
    readonly text: readonly string[];
  }[];
  readonly blessings: readonly string[];
  readonly parts: readonly SpeechPart[];
  readonly formalParts: readonly SpeechPart[];
  readonly bigPoints: readonly BigPoint[];
  readonly policy: readonly {
    readonly question: string;
    readonly side: StandSide;
    readonly formal: string;
    readonly commander: string;
  }[];
  readonly questions: readonly {
    readonly question: string;
    readonly asked: string;
    readonly subject: string;
  }[];
  readonly wins: readonly {
    readonly question: string;
    readonly record: string;
    readonly voice?: Voice;
    readonly afterWe: readonly string[];
  }[];
  readonly hardYears: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
  readonly hardYearsShort: Readonly<Record<string, string>>;
  readonly joins: readonly JoinLine[];
  readonly disasters: Readonly<
    Record<Hazard, { readonly home: string; readonly scene: string }>
  >;
  readonly fills: {
    readonly before: Readonly<Record<"term1" | "term2", string>>;
    readonly "good-idea": Readonly<Record<Trouble | "calm", string>>;
    readonly "the-fix": Readonly<Record<Trouble | "calm", string>>;
    readonly "this-months": string;
    readonly "last-years": string;
    readonly "Last-years": string;
    readonly hit: string;
    readonly house: string;
    readonly senate: string;
    readonly they: { readonly lower: string; readonly object: string };
    readonly thinks: { readonly one: string; readonly they: string };
  };
}

const WORDS = data as unknown as Words;

/** The words, and every question the speech has a stand written on. */
export const INAUGURAL_WORDS: Words & {
  readonly asked: ReadonlyMap<string, Words["questions"][number]>;
  readonly named: ReadonlySet<string>;
} = {
  ...WORDS,
  asked: new Map(WORDS.questions.map((row) => [row.question, row])),
  named: new Set(WORDS.policy.map((row) => row.question)),
};

const KEY = "inaugural";
/** Which wording of a part a sentence is from. */
export type Wording = "text" | "plainer" | "afterDisaster" | "first" | "second";

/** The key a speech's record keeps a sentence by. */
export const sentenceKey = (id: string, wording: Wording, at: number): string =>
  [KEY, id, wording, at].join("/");

const SENTENCES = new Map<string, string>();
function keep(
  id: string,
  wording: Wording,
  text: readonly string[] | undefined,
): void {
  text?.forEach((sentence, at) => {
    const key = sentenceKey(id, wording, at);
    if (SENTENCES.has(key)) throw new Error(`Two sentences are kept as ${key}`);
    SENTENCES.set(key, sentence);
  });
}
for (const part of [...WORDS.parts, ...WORDS.formalParts]) {
  keep(part.id, "text", part.text);
  keep(part.id, "plainer", part.plainer);
  keep(part.id, "afterDisaster", part.afterDisaster);
}
for (const point of WORDS.bigPoints) {
  keep(point.id, "first", point.first);
  keep(point.id, "second", point.second);
}
/** The id a lead-in or a greeting is kept by: its place in the file. */
export const joinId = (line: JoinLine): string =>
  `join.${WORDS.joins.indexOf(line)}`;
for (const line of WORDS.joins) keep(joinId(line), "text", [line.text]);
export const greetingId = (group: number): string => `greeting.${group}`;
WORDS.greetings.forEach((row, group) =>
  keep(greetingId(group), "text", row.text),
);

/** A sentence of the opening speech by its key, its slots unfilled; undefined for a key of another bank. */
export function inauguralSentence(key: string): string | undefined {
  if (!key.startsWith(`${KEY}/`)) return undefined;
  const sentence = SENTENCES.get(key);
  if (sentence === undefined)
    throw new Error(`The opening speech has no sentence ${key}`);
  return sentence;
}
