/**
 * The President's opening speech, from the oath to the blessing. The words are
 * the writer's own (data/english/inaugural.json); what is true comes from the
 * world's records (inaugural-facts.ts); the President's temperament picks how
 * they talk, and their record what they talk about. The speech is told as
 * sentences, each kept with its key, what its slots said and the records it
 * stands on, so the screen, the news and everyone who heard it read the same
 * speech.
 */
import type { CoreState, PersonState } from "../core2/types";
import type { OfficialRow } from "../core2/modules/officials";
import { P } from "../core2/parameters";
import {
  INAUGURAL_WORDS,
  greetingId,
  inauguralSentence,
  sentenceKey,
} from "../english/inaugural-words";
import { questionAbout, questionTo } from "../english/question-names";
import type { AddressKind } from "./address-kind";
import { sentenceText } from "./address-render";
import { buildEveryday } from "./inaugural-everyday";
import {
  inauguralFacts,
  speechNumber,
  type InauguralFacts,
  type SpokenStand,
} from "./inaugural-facts";
import { buildFormal } from "./inaugural-formal";
import {
  RULES,
  best,
  tieOf,
  voiceOf,
  type PickedSpeech,
  type Saying,
  type Speaker,
} from "./inaugural-picks";
import type { OpeningSentence } from "./opening-story";
import {
  poleOf,
  themeOfQuestion,
  type OpeningLevel,
  type PlannedPoint,
} from "./speech-outline";

/** Where the picture is while each kind of part is said. */
const LEVEL: Readonly<Record<string, OpeningLevel>> = {
  open: "occasion",
  record: "country",
  verdict: "people",
  state: "country",
  trouble: "country",
  hope: "people",
  doubt: "people",
  turn: "people",
  rail: "congress",
  who: "people",
  vp: "vice-president",
  congress: "congress",
  disaster: "states",
  storm2: "states",
  end: "close",
};
const SLOT = /\{([\w-]+)\}/g;
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;

/** Who holds a stand, as every reader of an address reads it. */
function standOf(row: SpokenStand) {
  const about = questionAbout(row.question);
  const to = questionTo(row.question);
  if (!about || !to) throw new Error(`No plain name for ${row.question}`);
  const stance = row.stand.stance > P.zero ? "for" : "against";
  return { about, to, stance, inForce: row.stand.law.inForce } as const;
}

/** The speech's sentences, box by box: a box takes sentences of one part until it is full. */
export function sentencesOf(
  speaker: Speaker,
  speech: PickedSpeech,
  official: OfficialRow,
): OpeningSentence[] {
  const { facts, voice, tie } = speaker;
  const fills: Record<string, string> = {
    ...facts.fills,
    ...speech.fills,
    bless: best(
      INAUGURAL_WORDS.blessings,
      () => P.zero,
      (text) => tie(`bless/${text}`),
    )!,
  };
  const group = INAUGURAL_WORDS.greetings.findIndex((row) =>
    row.voices.includes(voice),
  );
  const opening = speech.says[P.zero]!.text.join(" ").toLowerCase();
  const greeting = best(
    INAUGURAL_WORDS.greetings[group]!.text.map((text, at) => ({
      text,
      at,
    })).filter(
      // It doesn't thank everyone twice.
      ({ text }) => !(/\bthank/i.test(text) && /\bthank/.test(opening)),
    ),
    () => P.zero,
    ({ at }) => tie(`greeting/${at}`),
  )!;
  const recordsOf = (says: Saying) =>
    says.when.flatMap((key) => facts.holds.get(key) ?? []);
  const out: OpeningSentence[] = [];
  let part = P.zero;
  const add = (
    says: Saying | null,
    keys: readonly string[],
    level: OpeningLevel,
    quotes: boolean,
    room: { words: number },
  ) => {
    const text = keys.map((key) => inauguralSentence(key)!).join(" ");
    const values: Record<string, string> = {};
    for (const [, slot] of text.matchAll(SLOT)) {
      const value =
        slot === "policy"
          ? fills[`policy:${says!.stands[P.zero]!.question}`]
          : fills[slot!];
      if (value === undefined)
        throw new Error(`Nothing fills {${slot}} in ${keys.join(", ")}`);
      values[slot!] = value;
    }
    const lead = says?.stands[P.zero];
    const stand = lead ? standOf(lead) : undefined;
    if (stand && quotes)
      Object.assign(values, {
        about: stand.about,
        to: stand.to,
        [`stance-${stand.stance}`]: "yes",
      });
    const said = sentenceText({ pieces: keys, values });
    if (!said) return;
    const words = wordCount(said);
    // A line of a few words never has a box to itself.
    if (
      room.words > speechNumber("shortTail") &&
      words > speechNumber("shortTail") &&
      room.words + words > speechNumber("wordsPerBox")
    ) {
      part += P.one;
      room.words = P.zero;
    }
    room.words += words;
    out.push({
      level,
      part,
      section: says?.kind ?? "greeting",
      text: said,
      sourceRecordIds: [
        ...new Set([
          official.id,
          ...(says ? recordsOf(says) : []),
          ...(says?.stands ?? []).flatMap((row) => [
            `question:${row.question}`,
            row.stand.law.id,
          ]),
        ]),
      ],
      facts: [
        ...(says?.when.flatMap((key) => RULES.yearClaims[key] ?? []) ?? []),
        ...(stand && quotes ? ["about", "to", `stance-${stand.stance}`] : []),
      ],
      pieces: keys,
      values,
      ...(stand ? { stand } : {}),
    });
  };
  speech.says.forEach((says, at) => {
    const room = { words: P.zero };
    if (at) part += P.one;
    const level = says.stands.length
      ? "people"
      : (LEVEL[says.kind] ?? "people");
    if (!at)
      add(
        null,
        [sentenceKey(greetingId(group), "text", greeting.at)],
        "salutation",
        false,
        room,
      );
    says.text.forEach((_, line) => {
      const key = sentenceKey(says.id, says.wording, line);
      if (says.lead && !line)
        add(
          null,
          [sentenceKey(says.lead.id, "text", P.zero)],
          level,
          false,
          room,
        );
      add(says, [key], level, line === says.quote, room);
    });
  });
  return out;
}

const boxesOf = (sentences: readonly OpeningSentence[]) =>
  new Set(sentences.map((row) => row.part)).size;

/** The speech at the length one runs to: too long, and the least needed part goes; too short, and it says one more true thing. */
export function fitted(speaker: Speaker, official: OfficialRow) {
  const formal = RULES.voices[speaker.voice].formal;
  const build = formal ? buildFormal : buildEveryday;
  const told = (speech: PickedSpeech) => ({
    speech,
    sentences: sentencesOf(speaker, speech, official),
  });
  let at = told(build(speaker));
  const { kind } = at.speech;
  const dropped: string[] = [];
  for (const place of formal ? RULES.dropFirstFormal : RULES.dropFirst) {
    if (boxesOf(at.sentences) <= speechNumber("mostBoxes")) break;
    if (RULES.keepsInKind[kind] === place) continue;
    const shorter = told(build(speaker, kind, [...dropped, place]));
    if (boxesOf(shorter.sentences) < boxesOf(at.sentences)) {
      at = shorter;
      dropped.push(place);
    }
  }
  const added: string[] = [];
  for (const place of formal ? RULES.addWhenShortFormal : RULES.addWhenShort) {
    if (boxesOf(at.sentences) >= speechNumber("leastBoxes")) break;
    const longer = told(build(speaker, kind, dropped, [...added, place]));
    if (
      boxesOf(longer.sentences) > boxesOf(at.sentences) &&
      boxesOf(longer.sentences) <= speechNumber("mostBoxes")
    ) {
      at = longer;
      added.push(place);
    }
  }
  return at;
}

/** A stand as the plan of an address keeps it. */
const pointOf = (row: SpokenStand): PlannedPoint => ({
  question: row.question,
  side: row.stand.stance > P.zero ? "for" : "against",
  today: null,
  todays: [],
  family: themeOfQuestion(row.question),
  pole: poleOf(row.stand),
  figure: null,
  number: "one",
  belief: null,
  join: null,
});

/** The opening speech this President gives in this world today. */
export function inauguralSpeech(
  core: CoreState,
  president: PersonState,
  official: OfficialRow,
): {
  readonly sentences: OpeningSentence[];
  readonly addressKind: AddressKind;
  readonly story: string;
  readonly theme: string | null;
  readonly asks: readonly string[];
  readonly points: readonly PlannedPoint[];
  readonly speech: PickedSpeech;
  readonly facts: InauguralFacts;
} {
  const facts = inauguralFacts(core, president, official);
  const speaker: Speaker = {
    facts,
    voice: voiceOf(facts, core.seed),
    tie: (key) => tieOf(core.seed, key),
  };
  const { speech, sentences } = fitted(speaker, official);
  const spoken = speech.stands.filter((row) =>
    sentences.some((line) =>
      line.sourceRecordIds.includes(`question:${row.question}`),
    ),
  );
  const [lead] = spoken;
  return {
    sentences,
    addressKind: speech.style as AddressKind,
    story: speech.kind,
    theme: lead ? themeOfQuestion(lead.question) : null,
    asks: spoken.map((row) => row.question),
    points: spoken.map(pointOf),
    speech,
    facts,
  };
}
