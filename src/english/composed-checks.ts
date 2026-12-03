/**
 * The composed checks: the fourth kind of rule test (docs/design/words-composer.md,
 * part 6). A line rule reads one bank piece; a composed rule reads a whole text
 * the player met in a played world (a speech, a talk, a scene, a Journal note
 * or page, a news toast or story) through one check named in its row:
 *
 *   "test": { "kind": "composed", "check": "<name>" | ["<name>", ...], "applies": [kinds] }
 *
 * Each check is a pure function of one text and the sample it came from (the
 * other texts of that life, for checks across a day or a week, and the people
 * the world could name) and returns the breaks it found. A check never pulls
 * a bank line: the count of breaks per rule is kept in
 * tests/guards/english/composed-baseline.json and may only fall.
 *
 * Every number and word list is in data/english/composed-checks.json.
 */
import data from "../../data/english/composed-checks.json" with { type: "json" };
import lineRules from "../../data/english/line-rules.json" with { type: "json" };
import questionNames from "../../data/english/question-names.json" with { type: "json" };
import billCatalogData from "../core2/data/legislature/bill-catalog.json" with { type: "json" };

/** The composed checks' word lists, for readers outside the English engine. */
export const COMPOSED_CHECKS_DATA = data;
import { SENTENCE_WORDS } from "./english-composition";
import {
  linesOf,
  plainSentence,
  type ComposedKind,
  type ComposedLine,
  type ComposedSample,
  type ComposedText,
  type NamedPerson,
} from "./composed-text";

/** The most words a question may have and still be read with the sentence after it as one thought. */
export const SHORT_QUESTION_MOST_WORDS = (
  data as unknown as {
    parameters: { shortQuestionMostWords: { value: number } };
  }
).parameters.shortQuestionMostWords.value;

/** One break: which check, in which text and screen, why, and the words. */
export interface ComposedBreak {
  readonly check: string;
  readonly textId: string;
  readonly screen: number;
  readonly why: string;
  readonly quote: string;
}

export type ComposedCheck = (
  text: ComposedText,
  sample: ComposedSample,
) => ComposedBreak[];

const PARAMETERS = data.parameters;
const value = (key: keyof typeof PARAMETERS): number => PARAMETERS[key].value;
const zero = 0;
const one = 1;

const escape = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordPattern = (text: string, flags = "g"): RegExp =>
  new RegExp(`(?<![\\w'])${escape(text)}(?![\\w'])`, flags);
const plainQuotes = (text: string): string =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
const words = (text: string): string[] =>
  plainSentence(text).split(" ").filter(Boolean);

const breakOf = (
  check: string,
  text: ComposedText,
  screen: number,
  why: string,
  quote: string,
): ComposedBreak => ({ check, textId: text.id, screen, why, quote });

/** Every screen's lines and offered replies as one string, by screen. */
const screenTexts = (text: ComposedText): string[] =>
  text.screens.map((screen) =>
    [...screen.lines.map((line) => line.text), ...screen.offered].join(" "),
  );

/** People with a full name of two words or more, longest names first. */
function namedPeople(sample: ComposedSample): NamedPerson[] {
  return sample.people
    .filter((person) => person.full.trim().includes(" "))
    .sort((a, b) => b.full.length - a.full.length || a.id.localeCompare(b.id));
}

// ---- person-said-by-role-pronoun-or-relationship ----

/** A full name said more than once on one screen (lines and offered replies together). */
const fullNameOncePerScreen: ComposedCheck = (text, sample) => {
  const found: ComposedBreak[] = [];
  const people = namedPeople(sample);
  screenTexts(text).forEach((said, screen) => {
    for (const person of people) {
      const count = said.match(wordPattern(person.full))?.length ?? zero;
      if (count > one)
        found.push(
          breakOf(
            "full-name-once-per-screen",
            text,
            screen,
            `"${person.full}" ${count} times on one screen`,
            said,
          ),
        );
    }
  });
  return found;
};

const ROLE_BEFORE = new RegExp(
  `(?:${data.roleWords.map(escape).join("|")})\\s+$`,
  "i",
);

/**
 * A full name said with no role or relationship before it, at its first
 * mention in the text, about someone the listener was not given: not the
 * speaker or listener, not in the room, not of the player's household.
 */
const noBareFullNameUnintroduced: ComposedCheck = (text, sample) => {
  const known = new Set([
    ...text.presentIds,
    ...sample.householdIds,
    ...(text.speakerId ? [text.speakerId] : []),
    ...(text.listenerId ? [text.listenerId] : []),
  ]);
  const found: ComposedBreak[] = [];
  const seen = new Set<string>();
  const people = namedPeople(sample).filter((person) => !known.has(person.id));
  screenTexts(text).forEach((said, screen) => {
    for (const person of people) {
      if (seen.has(person.id)) continue;
      const match = wordPattern(person.full, "").exec(said);
      if (!match) continue;
      seen.add(person.id);
      const before = said.slice(zero, match.index);
      if (!ROLE_BEFORE.test(before))
        found.push(
          breakOf(
            "no-bare-full-name-unintroduced",
            text,
            screen,
            `"${person.full}"${person.role ? ` (${person.role})` : ""} first said with no role or relationship`,
            said,
          ),
        );
    }
  });
  return found;
};

// ---- one-idea-to-a-sentence ----

const SUBORDINATE = new RegExp(
  `^(?:${data.subordinators.map(escape).join("|")})\\b`,
);
const JOINED = new RegExp(`^(?:${data.conjunctions.map(escape).join("|")})\\b`);
const SUBJECTS = new Set(data.clauseSubjects);
const VERBS = new Set(data.finiteVerbs);
const CONTRACTED_SUBJECT =
  /^(?:i|you|we|they|he|she|it|that|there)'(?:m|re|ll|ve|d|s)$/;

/** The most comma-parts a sentence may have and still be read for a splice. */
const SERIES = value("seriesMostParts");

/** Words that make what follows them part of a noun ("everyone who came"). */
const RELATIVES = new Set(["who", "which", "that", "whom", "whose"]);

/** Whether a word, with the one after it, is a subject and its verb: "I'm", "it is", "we went". */
function subjectAndVerb(word: string, next: string | undefined): boolean {
  if (CONTRACTED_SUBJECT.test(word)) return true;
  return (
    SUBJECTS.has(word) &&
    next !== undefined &&
    (VERBS.has(next) || next.endsWith("n't") || next.endsWith("ed"))
  );
}

/**
 * Whether a stretch of words reads as a full clause: a subject and its verb
 * (or a finite verb after its first word, not inside a relative clause), and
 * no subordinating opener. A list of people addressed ("everyone who came
 * out") has neither, so it is not one.
 */
function fullClause(segment: string): boolean {
  const list = words(segment);
  if (!list.length || SUBORDINATE.test(list.join(" "))) return false;
  return list.some(
    (word, at) =>
      subjectAndVerb(word, list[at + one]) ||
      (at > zero && VERBS.has(word) && !RELATIVES.has(list[at - one]!)),
  );
}

/** Whether a stretch opens on its own subject and verb: "I'll ...", "it is ...". */
function opensClause(segment: string): boolean {
  const [first, second] = words(segment);
  return (
    first !== undefined && !JOINED.test(first) && subjectAndVerb(first, second)
  );
}

/** Two full clauses joined by a comma alone. */
const noCommaSplice: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const sentence of line.sentences) {
        const parts = plainQuotes(sentence).split(/,\s+/);
        // A run of three or more commas is a series or a list of names, not a splice.
        if (parts.length > SERIES) continue;
        for (let index = one; index < parts.length; index += one)
          if (opensClause(parts[index]!) && fullClause(parts[index - one]!)) {
            found.push(
              breakOf(
                "no-comma-splice",
                text,
                at,
                "two full clauses joined by a comma",
                sentence,
              ),
            );
            break;
          }
      }
  });
  return found;
};

// ---- line-fits-the-hour ----

const DAYPART_OVER: readonly [RegExp, number][] = [
  [new RegExp(data.futureDayparts.tonight, "i"), value("nightStartsMinute")],
  [
    new RegExp(data.futureDayparts["this morning"], "i"),
    value("morningEndsMinute"),
  ],
  [
    new RegExp(data.futureDayparts["this afternoon"], "i"),
    value("eveningStartsMinute"),
  ],
];
const END_OF_DAY = data.endOfDay.map((source) => new RegExp(source, "i"));
/** A line that carries its own day ("How did school go yesterday?") is not end-of-day talk in the morning. */
const END_OF_DAY_SPARED = data.endOfDaySpared.map(
  (source) => new RegExp(source, "i"),
);

/** A line looking ahead to a part of the day already under way or over, or end-of-day talk in the morning. */
const noOverDaypart: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const sentence of line.sentences) {
        const late = DAYPART_OVER.find(
          ([pattern, from]) =>
            text.minuteOfDay >= from && pattern.test(plainQuotes(sentence)),
        );
        if (late)
          found.push(
            breakOf(
              "no-over-daypart",
              text,
              at,
              `looks ahead to a part of the day already here (minute ${text.minuteOfDay})`,
              sentence,
            ),
          );
        else if (
          text.minuteOfDay < value("morningLastMinute") &&
          END_OF_DAY.some((pattern) => pattern.test(plainQuotes(sentence))) &&
          !END_OF_DAY_SPARED.some((pattern) =>
            pattern.test(plainQuotes(sentence)),
          )
        )
          found.push(
            breakOf(
              "no-over-daypart",
              text,
              at,
              `end-of-day talk in the morning (minute ${text.minuteOfDay})`,
              sentence,
            ),
          );
      }
  });
  return found;
};

/** A sentence with every name the world could say replaced, so two people's same words compare. */
function sentenceShape(sentence: string, sample: ComposedSample): string {
  let out = plainQuotes(sentence);
  for (const person of namedPeople(sample)) {
    out = out.replace(wordPattern(person.full), "someone");
    if (person.given.length > one)
      out = out.replace(wordPattern(person.given), "someone");
  }
  return plainSentence(out);
}

const TALK_KINDS: readonly ComposedKind[] = ["talk:home", "talk:town", "scene"];
/** Milliseconds in a day: a unit, not a tunable. */
const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date: string): number =>
  Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

/** The first line a speaker says in a talk: its first sentence. */
function openerOf(text: ComposedText): ComposedLine | undefined {
  return linesOf(text).find((line) => line.speakerId === text.speakerId);
}

/**
 * The same opener from the same speaker to the same listener on `loopDays`
 * days within one `loopWindowDays` window (read at the text that makes it so).
 */
const noDailySubjectLoop: ComposedCheck = (text, sample) => {
  if (!TALK_KINDS.includes(text.kind) || !text.speakerId) return [];
  const opener = openerOf(text)?.sentences[zero];
  if (!opener) return [];
  const shape = sentenceShape(opener, sample);
  const today = dayNumber(text.date);
  const days = new Set<number>();
  for (const other of sample.texts) {
    if (
      !TALK_KINDS.includes(other.kind) ||
      other.speakerId !== text.speakerId ||
      other.listenerId !== text.listenerId
    )
      continue;
    const day = dayNumber(other.date);
    if (day > today || today - day >= value("loopWindowDays")) continue;
    const said = openerOf(other)?.sentences[zero];
    if (said && sentenceShape(said, sample) === shape) days.add(day);
  }
  // Only the day that reaches the count is a break, so a loop is counted once a day past it.
  const earlier = [...days].filter((day) => day < today).length;
  return days.has(today) && earlier + one >= value("loopDays")
    ? [
        breakOf(
          "no-daily-subject-loop",
          text,
          zero,
          `the same opener on ${earlier + one} days of one week`,
          opener,
        ),
      ]
    : [];
};

// ---- two-speakers-make-different-points ----

/**
 * A sentence one speaker said that another speaker of the same household
 * already said the same day (names set aside).
 */
const noEchoBetweenSpeakers: ComposedCheck = (text, sample) => {
  if (!TALK_KINDS.includes(text.kind)) return [];
  const household = new Set(sample.householdIds);
  const at = sample.texts.indexOf(text);
  const earlier = new Map<string, string>();
  for (const other of sample.texts.slice(zero, at < zero ? zero : at))
    if (TALK_KINDS.includes(other.kind) && other.date === text.date)
      for (const line of linesOf(other))
        if (line.speakerId && household.has(line.speakerId))
          for (const sentence of line.sentences)
            earlier.set(sentenceShape(sentence, sample), line.speakerId);
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, index) => {
    for (const line of screen.lines) {
      if (!line.speakerId || !household.has(line.speakerId)) continue;
      for (const sentence of line.sentences) {
        const shape = sentenceShape(sentence, sample);
        if (shape.split(" ").length < value("echoLeastWords")) continue;
        const first = earlier.get(shape);
        if (first && first !== line.speakerId)
          found.push(
            breakOf(
              "no-echo-between-speakers",
              text,
              index,
              "a housemate said this sentence earlier the same day",
              sentence,
            ),
          );
      }
    }
  });
  return found;
};

// ---- narration-not-opening-on-the-clock-or-date ----

/**
 * The words that open a line on a clock time or a date are the line rule's
 * own patterns (`no-day-or-place-in-narration` in data/english/line-rules.json,
 * the ones that are not a slot), so a bank line and a composed text are
 * judged by one list.
 */
const OPENING_ON_TIME: RegExp[] = (
  (
    lineRules.rules.find((rule) => rule.id === "no-day-or-place-in-narration")
      ?.test as { patterns?: string[] } | undefined
  )?.patterns ?? []
).map((source) => new RegExp(source, "i"));

/**
 * A line of narration that opens on a clock time or a date (owner, Nov 24:
 * "shouldn't really say this because the date is in the bottom left"; "you
 * already know what day and time it is"). Naming the occasion ("It's the
 * evening of January 20.") is not listed.
 */
export const narrationNotOpeningOnTheClockOrDate: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      if (
        !line.speakerId &&
        OPENING_ON_TIME.some((pattern) => pattern.test(line.text.trim()))
      )
        found.push(
          breakOf(
            "narration-not-opening-on-the-clock-or-date",
            text,
            at,
            "narration opens on a clock time or a date",
            line.text,
          ),
        );
  });
  return found;
};

// ---- no-catalog-name-in-speech ----

const CATALOG_NAMES: readonly string[] = (
  billCatalogData as unknown as {
    subjects: { topics: { policies: { name: string }[] }[] }[];
  }
).subjects.flatMap((subject) =>
  subject.topics.flatMap((topic) =>
    topic.policies.map((policy) => policy.name),
  ),
);

/** The phrases a record names a policy by: the bill catalog's policy names and each question's `about` noun phrase. */
const POLICY_PHRASES: readonly string[] = [
  ...new Set(
    [
      ...CATALOG_NAMES,
      ...Object.values(
        (
          questionNames as unknown as {
            names: Record<string, { about?: string }>;
          }
        ).names,
      ).map((row) => row.about ?? ""),
    ]
      .map((phrase) => plainSentence(plainQuotes(phrase)))
      .filter((phrase) => phrase.split(" ").length >= 2),
  ),
];

/**
 * The policy phrase a spoken line holds, when its filled text names a policy
 * by the bill catalog's policy name or by the question's `about` noun phrase
 * (owner, Nov 24, on a mother's "So the President wants a higher top income
 * tax rate": "No person would say that. They'd be like, finally, someone
 * wants to tax the rich"; Nov 23: "random ass laws like ban the box public
 * hiring. What does that mean?"). Null when the line names none.
 */
export function holdsCatalogName(text: string): string | null {
  const plain = ` ${plainSentence(plainQuotes(text))} `;
  return POLICY_PHRASES.find((phrase) => plain.includes(` ${phrase} `)) ?? null;
}

/** A spoken line whose filled text holds a policy's catalog name or its `about` wording. */
const noCatalogNameInSpeech: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines) {
      if (!line.speakerId) continue;
      const phrase = holdsCatalogName(line.text);
      if (phrase)
        found.push(
          breakOf(
            "no-catalog-name-in-speech",
            text,
            at,
            `a spoken line names a policy by the catalog's words ("${phrase}")`,
            line.text,
          ),
        );
    }
  });
  return found;
};

// ---- no-non-replies ----

const ACKS = new Set(data.acknowledgments);
const CHECK_IN = data.checkInClose.map((source) => new RegExp(source, "i"));

/** Whether a line only acknowledges: a few words, each piece of it an acknowledgment. */
export function onlyAcknowledges(text: string): boolean {
  const all = words(text);
  if (!all.length || all.length > value("ackMostWords")) return false;
  return plainQuotes(text)
    .split(/[.,!?]+/)
    .map(plainSentence)
    .filter(Boolean)
    .every((piece) => ACKS.has(piece));
}

/**
 * In a talk, an answer from the other person that only acknowledges what the
 * player said, or a talk that closes on a promise to talk again.
 */
const noNonReply: ComposedCheck = (text, sample) => {
  if (!TALK_KINDS.includes(text.kind)) return [];
  const found: ComposedBreak[] = [];
  let playerSaid = false;
  let last: { line: ComposedLine; screen: number } | undefined;
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines) {
      if (line.speakerId === sample.playerId) {
        playerSaid = true;
        continue;
      }
      if (!line.speakerId) continue;
      if (playerSaid && onlyAcknowledges(line.text))
        found.push(
          breakOf(
            "no-non-reply",
            text,
            at,
            "the answer only acknowledges",
            line.text,
          ),
        );
      playerSaid = false;
      last = { line, screen: at };
    }
  });
  // The talk ends on the player's line: nobody answered it (pre-grade of
  // #8879, Nov 12: "She didn't say anything back").
  if (playerSaid)
    found.push(
      breakOf(
        "no-non-reply",
        text,
        text.screens.length - one,
        "the talk ends on the player's line, unanswered",
        text.screens.at(-one)?.lines.at(-one)?.text ?? "",
      ),
    );
  // A reply offered that only acknowledges ("Wow.", "Really?", "I know.").
  text.screens.forEach((screen, at) => {
    for (const reply of screen.offered)
      if (onlyAcknowledges(reply))
        found.push(
          breakOf("no-non-reply", text, at, "a bare reply is offered", reply),
        );
  });
  const close = last?.line.sentences.at(-one);
  if (last && close && CHECK_IN.some((pattern) => pattern.test(close)))
    found.push(
      breakOf(
        "no-non-reply",
        text,
        last.screen,
        "the talk closes on a promise to talk again",
        close,
      ),
    );
  return found;
};

// ---- no-reply-asks-what-the-listener-cannot-know ----

const ASK_AFTER = data.askAfter;

/** A line asking after someone who is in the room. */
const notAskedAfterWhilePresent: ComposedCheck = (text, sample) => {
  if (!TALK_KINDS.includes(text.kind)) return [];
  const present = sample.people.filter(
    (person) =>
      text.presentIds.includes(person.id) &&
      person.id !== text.speakerId &&
      person.id !== text.listenerId &&
      person.id !== sample.playerId,
  );
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines) {
      if (!line.speakerId) continue;
      for (const sentence of line.sentences)
        for (const person of present) {
          const asked = ASK_AFTER.some((source) =>
            new RegExp(
              source.replace("{name}", escape(person.given)),
              "i",
            ).test(plainQuotes(sentence)),
          );
          if (asked)
            found.push(
              breakOf(
                "not-asked-after-while-present",
                text,
                at,
                `asks after ${person.full}, who is in the room`,
                sentence,
              ),
            );
        }
    }
  });
  return found;
};

const KNOWN_FACTS = data.knownFactQuestions.map(
  (source) => new RegExp(source, "i"),
);

/** A housemate asking the player what a household already knows: their work, their home, their name. */
const housemateDoesNotAskKnownFact: ComposedCheck = (text, sample) => {
  if (!TALK_KINDS.includes(text.kind)) return [];
  const household = new Set(sample.householdIds);
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines) {
      if (
        !line.speakerId ||
        line.speakerId === sample.playerId ||
        !household.has(line.speakerId)
      )
        continue;
      for (const sentence of line.sentences)
        if (KNOWN_FACTS.some((pattern) => pattern.test(plainQuotes(sentence))))
          found.push(
            breakOf(
              "housemate-does-not-ask-known-fact",
              text,
              at,
              "a housemate asks what the household already knows",
              sentence,
            ),
          );
    }
  });
  return found;
};

// ---- the speech checks ----

/** A place whose bare name means something else in speech, and the spelling that means the place. */
const PLACE_SAID_ONLY_AS: Readonly<Record<string, string>> =
  data.placeSaidOnlyAs.names;

const SPEECH_KINDS: readonly ComposedKind[] = [
  "speech:president",
  "speech:governor",
  "speech:mayor",
  "speech:player",
];

/**
 * A speech naming a state that is not its own jurisdiction's, or a national
 * speech naming the player's town. A state whose bare name means something
 * else in speech is matched only by the spelling the data gives for it
 * (`placeSaidOnlyAs` in data/english/composed-checks.json).
 */
const speechNamesNoStrayPlace: ComposedCheck = (text, sample) => {
  if (!SPEECH_KINDS.includes(text.kind)) return [];
  const own = new Set(text.ownPlaces ?? []);
  const stray = [
    ...sample.stateNames.filter((name) => !own.has(name)),
    ...(text.kind === "speech:president" && sample.townName
      ? [sample.townName]
      : []),
  ];
  // Every place the text could name, its own included: a name found inside a
  // longer place's name is that longer place, whichever of the two is stray.
  const known = [...new Set([...own, ...stray])];
  const found: ComposedBreak[] = [];
  screenTexts(text).forEach((said, at) => {
    const spans = known.flatMap((name) =>
      [...said.matchAll(wordPattern(PLACE_SAID_ONLY_AS[name] ?? name))].map(
        (match) => ({
          name,
          start: match.index,
          end: match.index + match[0].length,
        }),
      ),
    );
    const named = new Set<string>();
    for (const span of spans) {
      if (own.has(span.name) || named.has(span.name)) continue;
      const inside = spans.some(
        (other) =>
          other.start <= span.start &&
          other.end >= span.end &&
          other.end - other.start > span.end - span.start,
      );
      if (inside) continue;
      named.add(span.name);
      found.push(
        breakOf(
          "speech-names-no-stray-place",
          text,
          at,
          `names ${span.name}, not this speech's own place`,
          said,
        ),
      );
    }
  });
  return found;
};

const ASK = new RegExp(data.askVerbs, "i");
const STOP = new Set(data.stopwords);
const stem = (word: string): string =>
  word.length > value("subjectWordLeastLetters") &&
  word.endsWith("s") &&
  !word.endsWith("ss")
    ? word.slice(zero, -one)
    : word;
const subjectWords = (sentence: string): string[] =>
  words(sentence)
    .filter(
      (word) =>
        !STOP.has(word) &&
        word.length >= value("subjectWordLeastLetters") &&
        !/^\d/.test(word),
    )
    .map(stem);

/** The same ask said twice in one speech (by its subject words). */
const askSaidOnce: ComposedCheck = (text) => {
  if (!SPEECH_KINDS.includes(text.kind)) return [];
  const asks: { words: Set<string>; sentence: string; screen: number }[] = [];
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const sentence of line.sentences) {
        if (!ASK.test(sentence)) continue;
        const own = new Set(subjectWords(sentence));
        if (own.size < value("askLeastWords")) continue;
        const twin = asks.find((ask) => {
          const shared = [...own].filter((word) => ask.words.has(word)).length;
          return (
            shared / Math.min(own.size, ask.words.size) >= value("askOverlap")
          );
        });
        if (twin)
          found.push(
            breakOf(
              "ask-said-once",
              text,
              at,
              `asks again for what it asked: "${twin.sentence}"`,
              sentence,
            ),
          );
        asks.push({ words: own, sentence, screen: at });
      }
  });
  return found;
};

/**
 * The subject words of a sentence and how many times one speech may say
 * each: the same reader the composed check uses, so the one address writer
 * holds the rule as it composes (src/director/opening-story.ts
 * `composeBlocks`) and the check reads what it held.
 */
export const SUBJECT_WORDS = {
  of: (sentence: string): string[] => subjectWords(sentence),
  most: (): number => value("subjectBudget"),
  wordsOf: (text: string): string[] => words(text),
};

/** A subject's word said more than `subjectBudget` times in one speech (names of people set aside). */
const subjectBudget: ComposedCheck = (text, sample) => {
  if (!SPEECH_KINDS.includes(text.kind)) return [];
  const nameWords = new Set(
    sample.people.flatMap((person) => words(person.full)),
  );
  const counts = new Map<string, number>();
  for (const line of linesOf(text))
    for (const word of subjectWords(line.text))
      if (!nameWords.has(word))
        counts.set(word, (counts.get(word) ?? zero) + one);
  return [...counts]
    .filter(([, count]) => count > value("subjectBudget"))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([word, count]) =>
      breakOf(
        "subject-budget",
        text,
        zero,
        `"${word}" ${count} times in one speech`,
        word,
      ),
    );
};

// ---- point-made-once ----

/** A wording as it is found inside a sentence: lower case, plain quotes, no closing period. */
const asFound = (text: string): string =>
  plainQuotes(text)
    .toLocaleLowerCase("en-US")
    .replace(/[.!?]+$/, "")
    .trim();

/** Every group of wordings that make one claim (question-names.json `points`), by question and tag. */
const POINT_GROUPS: readonly { tag: string; texts: readonly string[] }[] =
  Object.entries(
    questionNames.names as Record<
      string,
      { points?: Readonly<Record<string, readonly string[]>> }
    >,
  ).flatMap(([question, row]) =>
    Object.entries(row.points ?? {}).map(([tag, texts]) => ({
      tag: `${question}#${tag}`,
      texts: [...new Set(texts.map(asFound))],
    })),
  );

/** One paragraph of a speech that makes one point twice: two wordings of one `points` group (the lead, Nov 12: "to people who know the work. Because I believe an officer should be judged by people who have done the job"). */
const pointMadeOnce: ComposedCheck = (text) => {
  if (!SPEECH_KINDS.includes(text.kind)) return [];
  const found: ComposedBreak[] = [];
  screenTexts(text).forEach((screen, at) => {
    const said = asFound(screen);
    for (const group of POINT_GROUPS) {
      const twice = group.texts.filter((wording) => said.includes(wording));
      if (twice.length > one)
        found.push(
          breakOf(
            "point-made-once",
            text,
            at,
            `makes one point twice (${group.tag.split("#")[one]})`,
            twice.join(" / "),
          ),
        );
    }
  });
  return found;
};

// ---- note-stands-alone ----

const LEANING = data.leaningOpeners.map((source) => new RegExp(source, "i"));
const DOUBLED = new RegExp(data.doubledWord, "i");
const NOTE_KINDS: readonly ComposedKind[] = ["journal:note", "news:toast"];

/** A Journal note or news toast that leans on a sentence it is shown without, or doubles a word. */
const noteStandsAlone: ComposedCheck = (text) => {
  if (!NOTE_KINDS.includes(text.kind)) return [];
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    const first = screen.lines[zero];
    const opener = first?.sentences[zero];
    if (opener && LEANING.some((pattern) => pattern.test(plainQuotes(opener))))
      found.push(
        breakOf(
          "note-stands-alone",
          text,
          at,
          "opens leaning on a sentence it is shown without",
          opener,
        ),
      );
    for (const line of screen.lines)
      for (const sentence of line.sentences)
        if (DOUBLED.test(plainQuotes(sentence)))
          found.push(
            breakOf("note-stands-alone", text, at, "a word doubled", sentence),
          );
  });
  return found;
};

// ---- act-named ----

const STAND_IN = new RegExp(data.actStandIn, "i");

/**
 * A stance whose act is a pronoun ("The last thing we need is to do that.")
 * with no act named before it in the same text (pre-grade of #8879, Nov 12:
 * "Do what? 'Do that'?").
 */
const actNamed: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const sentence of line.sentences)
        if (STAND_IN.test(plainQuotes(sentence)))
          found.push(
            breakOf(
              "act-named",
              text,
              at,
              'the act is said as "do that"',
              sentence,
            ),
          );
  });
  return found;
};

// ---- concession-names-what-it-concedes ----

const CONCESSION = new RegExp(data.concession, "i");
const CONCESSION_BEFORE = new RegExp(data.concessionBefore, "i");

/**
 * A sentence that concedes ("I'd vote to do it even so.") with nothing
 * contrary said before it in the same line: the frame names what it
 * concedes or it is not said (words composer, Nov 12).
 */
const concessionNamesWhat: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      line.sentences.forEach((sentence, index) => {
        if (!CONCESSION.test(plainQuotes(sentence).trim())) return;
        const before = line.sentences.slice(zero, index).join(" ");
        const own = plainQuotes(sentence).replace(CONCESSION, "");
        if (CONCESSION_BEFORE.test(before) || CONCESSION_BEFORE.test(own))
          return;
        found.push(
          breakOf(
            "concession-names-what-it-concedes",
            text,
            at,
            "a concession with nothing before it to concede",
            sentence,
          ),
        );
      });
  });
  return found;
};

// ---- no-figure-in-talk (rule 101) ----

/**
 * The words that make a spoken figure are the line rule's own patterns
 * (`no-figure-in-talk` in data/english/line-rules.json), so a bank line and a
 * composed text are judged by one list.
 */
const FIGURE_PATTERNS: RegExp[] = (
  (
    lineRules.rules.find((rule) => rule.id === "no-figure-in-talk")?.test as
      { patterns?: string[] } | undefined
  )?.patterns ?? []
).map((source) => new RegExp(source, "i"));

/** A spoken line that quotes a rate, a percentage, an index or a statistic (owner, Nov 14: people say how it sits, not the figure). */
const noFigureInTalk: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      if (
        line.speakerId &&
        FIGURE_PATTERNS.some((pattern) => pattern.test(line.text))
      )
        found.push(
          breakOf(
            "no-figure-in-talk",
            text,
            at,
            "a spoken line quotes a figure",
            line.text,
          ),
        );
  });
  return found;
};

const THEY_FORMS =
  /\b(they|them|their|theirs|they're|they've|they'd|they'll|themselves)\b/i;

/**
 * Rule 109 (Words lead, Nov 14): a line that speaks of one named person says
 * the pronoun that person's record holds. A spoken or narrated sentence that
 * names a person whose record says he or she, and says they, them or their in
 * that sentence or the next, is listed. It reads sentences, so a plural in the
 * same sentence ("the Hansens", "your parents") can be listed wrongly; the rule
 * is a sample and lists, it pulls nothing.
 */
const pronounFitsThePerson: ComposedCheck = (text, sample) => {
  const found: ComposedBreak[] = [];
  const gendered = sample.people.filter(
    (person) => person.pronoun === "he" || person.pronoun === "she",
  );
  if (gendered.length === 0) return found;
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines) {
      line.sentences.forEach((sentence, index) => {
        const named = gendered.find((person) =>
          new RegExp(`\\b${person.given}\\b`).test(sentence),
        );
        if (!named) return;
        const tail = `${sentence} ${line.sentences[index + 1] ?? ""}`;
        // Only the words after the name count, so "They said {name} ..." is not read as about the person.
        const after = tail.slice(
          tail.search(new RegExp(`\\b${named.given}\\b`)),
        );
        const they = THEY_FORMS.exec(after);
        if (they)
          found.push(
            breakOf(
              "pronoun-fits-the-person",
              text,
              at,
              `names ${named.given} (${named.pronoun}) and says ${they[0]}`,
              line.text,
            ),
          );
      });
    }
  });
  return found;
};

// ---- answer-adds-something ----

const AGREEMENT_ONLY = data.agreementOnly.map(
  (pattern) => new RegExp(pattern, "i"),
);

/**
 * An answer that only says the two agree or differ ("Glad you see it like I
 * do.") and nothing else: what the speaker expects, who they will tell or
 * what they will do is never left out (words composer, Nov 12).
 */
const answerAddsSomething: ComposedCheck = (text, sample) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines) {
      if (line.speakerId === sample.playerId || !line.sentences.length)
        continue;
      const said = plainQuotes(line.text).trim();
      if (!AGREEMENT_ONLY.some((pattern) => pattern.test(said))) continue;
      const rest = line.sentences.filter(
        (sentence) =>
          !AGREEMENT_ONLY.some((pattern) =>
            pattern.test(plainQuotes(sentence).trim()),
          ) && !/^good\.?$/i.test(plainQuotes(sentence).trim()),
      );
      if (rest.length) continue;
      found.push(
        breakOf(
          "answer-adds-something",
          text,
          at,
          "an answer that only says they agree or differ",
          said,
        ),
      );
    }
  });
  return found;
};

// ---- vote-month-on-calendar ----

const VOTE_MONTH = new RegExp(data.voteMonth, "g");
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS_IN_YEAR = 366;

/**
 * A line that names the month a vote comes ("come November") when the
 * world's election calendar holds no election in that month within the year
 * after the line is said (owner via the coordinator, Nov 12). A sample with
 * no calendar is read as holding none.
 */
const voteMonthOnCalendar: ComposedCheck = (text, sample) => {
  const found: ComposedBreak[] = [];
  const said = Date.parse(`${text.date}T00:00:00Z`);
  const held = new Set(
    (sample.electionDates ?? [])
      .filter((date) => {
        const at = Date.parse(`${date}T00:00:00Z`);
        return at >= said && at - said <= DAYS_IN_YEAR * DAY_MS;
      })
      .map((date) => MONTHS[Number(date.slice(5, 7)) - one]),
  );
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const match of plainQuotes(line.text).matchAll(VOTE_MONTH))
        if (!held.has(match[one]!))
          found.push(
            breakOf(
              "vote-month-on-calendar",
              text,
              at,
              `names ${match[one]} with no election on the calendar then`,
              line.text,
            ),
          );
  });
  return found;
};

// ---- organization-named-once ----

const ORGANIZATION = new RegExp(
  `\\b(?:[A-Z][\\w'&.]*\\s+(?:and\\s+|of\\s+)?)+(?:${data.organizationWords.join("|")})\\b`,
  "g",
);

/**
 * An organization named more than once in one spoken exchange (one screen's
 * lines and the replies it offers): after the first naming it is said by the tie,
 * "work" or "school" (said-as ownPlace; owner via the coordinator, Nov 12).
 */
const organizationNamedOnce: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  // Said aloud only: a printed story names its subject as print does.
  if (!text.kind.startsWith("talk") && text.kind !== "scene") return found;
  // The exchange is the whole talk: its lines on every screen and the
  // replies offered there.
  const said = screenTexts(text).join(" ");
  const counts = new Map<string, number>();
  for (const match of plainQuotes(said).matchAll(ORGANIZATION))
    counts.set(match[zero], (counts.get(match[zero]) ?? zero) + one);
  for (const [name, count] of counts)
    if (count > one)
      found.push(
        breakOf(
          "organization-named-once",
          text,
          zero,
          `${name} named ${count} times in one exchange`,
          said,
        ),
      );
  return found;
};

// ---- reason-fits-the-side ----

const OWN_PAY = new RegExp(data.ownPay, "i");
const AGAINST = data.againstFrames.map((frame) => new RegExp(frame, "i"));
const PAY_QUESTIONS = Object.entries(
  data.payQuestions as Readonly<Record<string, number>>,
);

/**
 * A stand on a minimum-wage question whose reason is the speaker's own pay
 * when that pay does not argue for the side taken (lead, Nov 12: "At about
 * $15 an hour, it's my own paycheck on the line" from someone against the
 * raise that would pay her more; "Because I make about $40 an hour" from
 * someone it would not touch). Own pay is a reason only for a raise, and only
 * at or under the proposal times payNear.
 */
const reasonFitsTheSide: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  const said = screenTexts(text).join(" ");
  const plain = plainQuotes(said);
  const question = PAY_QUESTIONS.find(([about]) => plain.includes(about));
  const pay = OWN_PAY.exec(plain);
  if (!question || !pay) return found;
  const against = AGAINST.some((frame) => frame.test(plain));
  const dollars = Number(pay[one]!.replace(/,/g, ""));
  if (!against && dollars <= question[one] * data.payNear) return found;
  found.push(
    breakOf(
      "reason-fits-the-side",
      text,
      zero,
      `own pay of ${pay[zero]} given as the reason ${against ? "against" : "for"} ${question[zero]}`,
      said,
    ),
  );
  return found;
};

// ---- address-argues-its-points (Story thread #9750, part 4) ----

/** A sentence that opens on someone being in the room ("With Vice President Sandra Solomon here,"). */
const PRESENCE_LEAD =
  /^With (?:[A-Z][\w.'-]* ){1,4}(?:here|beside me|with me|in the room|in this room)\b/;

/**
 * A name said only to say the person is there: a speech sentence that opens
 * "With <name> here," does no work for the point after it (owner, Nov 16:
 * "With Vice President Sandra Solomon here, I'll tell you plainly... what
 * does that have to do with anything?").
 */
const nameCheckDoesWork: ComposedCheck = (text) => {
  if (!SPEECH_KINDS.includes(text.kind)) return [];
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const sentence of line.sentences)
        if (PRESENCE_LEAD.test(plainQuotes(sentence)))
          found.push(
            breakOf(
              "name-check-does-work",
              text,
              at,
              "a name said only to say the person is in the room",
              sentence,
            ),
          );
  });
  return found;
};

/**
 * A speech's close that names nothing from what the speech said (owner, Nov
 * 16, of "That's the work in front of California, and I thank you for
 * hearing me out.": "She didn't really say anything that's in front of
 * it."): the last line shares fewer than `closeSharedWordsLeast` subject
 * words with the screens before it, places, people and the close's own
 * frame words (`closeFrameWords`) set aside.
 */
const closeNamesTheBody: ComposedCheck = (text, sample) => {
  if (!SPEECH_KINDS.includes(text.kind) || text.screens.length < 2) return [];
  const last = text.screens.at(-one)!;
  const close = last.lines.at(-one)?.text;
  if (!close) return [];
  const names = new Set(
    [
      ...sample.people.map((person) => person.full),
      ...sample.stateNames,
      sample.townName,
      ...(data as unknown as { closeFrameWords: string[] }).closeFrameWords,
    ].flatMap((name) => subjectWords(name)),
  );
  const before = new Set(
    text.screens
      .slice(zero, -one)
      .flatMap((screen) => screen.lines)
      .flatMap((line) => subjectWords(line.text))
      .filter((word) => !names.has(word)),
  );
  const shared = new Set(
    subjectWords(close).filter((word) => before.has(word) && !names.has(word)),
  );
  return shared.size >= value("closeSharedWordsLeast")
    ? []
    : [
        breakOf(
          "close-names-the-body",
          text,
          text.screens.length - one,
          `the close shares ${shared.size} subject words with the speech`,
          close,
        ),
      ];
};

/**
 * Two sentences glued at a comma: a word that only takes a capital at a
 * sentence's start said with one after a comma ("Because I believe ... their
 * family, Don't look for my name ..."; the Story lead's read of #9831, the
 * Alaska governor). The words are the composer's own list of them.
 */
const noCapitalAfterComma: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const line of screen.lines)
      for (const [, word] of plainQuotes(line.text).matchAll(
        /, ([A-Z][A-Za-z']*)\b/g,
      ))
        if (SENTENCE_WORDS.has(word!))
          found.push(
            breakOf(
              "no-capital-after-comma",
              text,
              at,
              `"${word}" takes a capital after a comma`,
              line.text,
            ),
          );
  });
  return found;
};

/** What the read loop's road checks read (Dec 1 wave, Story lead item 3). */
const SCENE_MATTERS = value("sceneMattersStakes");
const SCENE_LEAST_REPLIES = value("sceneLeastReplies");
const REPLY_LEAST_WORDS = value("replyLeastWords");
const CLOSE_LEAST_WORDS = value("closeLeastWords");
const ADDRESS_LEAST_PARTS = value("addressLeastParts");
const ADDRESS_MOST_PARTS = value("addressMostParts");
const BARE = new Set(data.bareAnswers);
const CONNECT_BACK = new Set(data.connectBack);
const CONNECT_OPENING_WORDS = value("connectOpeningWords");

/**
 * A scene that matters (its purpose's stakes) that can end after fewer
 * replies than a scene that matters takes: some first reply ends it, so no
 * beat follows (owner, Dec 1: "like the scenes aren't alive").
 */
export const sceneGoesOnWhenItMatters: ComposedCheck = (text) => {
  const scene = text.scene;
  if (
    !scene ||
    scene.stakes < SCENE_MATTERS ||
    scene.fewestReplies >= SCENE_LEAST_REPLIES
  )
    return [];
  return [
    breakOf(
      "scene-goes-on-when-it-matters",
      text,
      zero,
      `a ${scene.purpose} scene (${scene.typeKey}, stakes ${scene.stakes}) can end after ${scene.fewestReplies} ${scene.fewestReplies === one ? "reply" : "replies"}`,
      text.screens[0]?.lines.map((line) => line.text).join(" ") ?? "",
    ),
  ];
};

/**
 * A reply offered to the player shorter than every reply the owner graded
 * good, and a scene's close shorter than every close he graded good.
 */
export const replyAsLongAsGradedGood: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    for (const reply of screen.offered)
      if (words(reply).length < REPLY_LEAST_WORDS)
        found.push(
          breakOf(
            "reply-as-long-as-graded-good",
            text,
            at,
            `a reply of ${words(reply).length} ${words(reply).length === one ? "word" : "words"}`,
            reply,
          ),
        );
  });
  const close = text.scene?.close;
  if (close && words(close).length < CLOSE_LEAST_WORDS)
    found.push(
      breakOf(
        "reply-as-long-as-graded-good",
        text,
        text.screens.length - one,
        `a close of ${words(close).length} words`,
        close,
      ),
    );
  return found;
};

/** A reply or a line that says only yes or no (`bareAnswers`), with nothing of the speaker's own. */
export const noBareYesOrNo: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  const bare = (said: string) => BARE.has(words(said).join(" ").toLowerCase());
  text.screens.forEach((screen, at) => {
    for (const said of [
      ...screen.offered,
      ...screen.lines.map((line) => line.text),
    ])
      if (bare(said))
        found.push(
          breakOf("no-bare-yes-or-no", text, at, "says only yes or no", said),
        );
  });
  return found;
};

/** The words of a sentence that carry its content, cut to a stem so "run" meets "running". */
const contentStems = (sentence: string): Set<string> =>
  new Set(
    words(sentence)
      .map((word) => word.toLowerCase())
      .filter(
        (word) =>
          !STOP.has(word) && word.length >= value("connectWordLeastLetters"),
      )
      .map((word) => word.slice(zero, value("subjectWordLeastLetters"))),
  );

/**
 * Whether a sentence ties back to the one before it: one of its first words
 * reaches back (a pronoun, "then", "so", "but": `connectBack`), or it shares a
 * content word with it. The one definition: the `sentence-connects` check
 * reads it, and the outline planner reads it to bridge a jump into a new
 * subject only where the opening does not already tie back.
 */
export const connectsBack = (sentence: string, before: string): boolean => {
  const reaches = words(sentence)
    .slice(zero, CONNECT_OPENING_WORDS)
    .some((word) => CONNECT_BACK.has(word.toLowerCase()));
  if (reaches) return true;
  const stems = contentStems(before);
  return [...contentStems(sentence)].some((stem) => stems.has(stem));
};

/**
 * A sentence in a line that does not connect to the sentence before it in
 * the same line: it shares no content word with it, and none of its first
 * words reaches back (a pronoun, "then", "so", "but": `connectBack`). Only a
 * speaker's line is read, and a sentence of `ackMostWords` words or fewer on
 * either side is passed over. A heuristic: a sample rule that reports and
 * ratchets, never one that pulls a line.
 */
export const sentenceConnects: ComposedCheck = (text) => {
  const found: ComposedBreak[] = [];
  text.screens.forEach((screen, at) => {
    // Narration sets a scene a sentence at a time; only a speaker's line is read.
    for (const line of screen.lines.filter((row) => row.speakerId)) {
      const sentences = line.sentences;
      for (let i = one; i < sentences.length; i += 1) {
        const before = sentences[i - one]!;
        const after = sentences[i]!;
        if (before.trim().endsWith("?")) continue;
        // A greeting, an answer or a thanks ("No.", "Good. Thank you.") is
        // not a thought the next sentence must reach back to, nor is one so
        // short it carries none ("For what it's worth.").
        if (
          words(before).length <= value("ackMostWords") ||
          words(after).length <= value("ackMostWords")
        )
          continue;
        if (!connectsBack(after, before))
          found.push(
            breakOf(
              "sentence-connects",
              text,
              at,
              "shares no word with the sentence before and reaches no word back",
              `${before} ${after}`,
            ),
          );
      }
    }
  });
  return found;
};

/** An address of fewer or more boxes than an address shows (the CTO's A, Dec 2: 10 to 15). */
export const addressPartsInRange: ComposedCheck = (text) => {
  const boxes = text.screens.length;
  if (boxes >= ADDRESS_LEAST_PARTS && boxes <= ADDRESS_MOST_PARTS) return [];
  return [
    breakOf(
      "address-parts-in-range",
      text,
      zero,
      `${boxes} boxes`,
      text.screens[0]?.lines[0]?.text ?? "",
    ),
  ];
};

const TIE_WORDS = new Set(data.tieWords);

/**
 * A scene's asker who speaks before anything says who they are: no narration
 * before their first line (the scene's own narration text, just before it)
 * names them by name, office or tie, and their own first line does not say
 * their name (owner, Dec 2: "First of all, who's saying that?"). A heuristic:
 * any tie word counts, whoever it is said of.
 */
export const speakerSaidFirst: ComposedCheck = (text, sample) => {
  if (text.kind !== "scene" || !text.speakerId) return [];
  const person = sample.people.find((row) => row.id === text.speakerId);
  if (!person) return [];
  const names = [
    person.given,
    person.full,
    ...(person.role ? [person.role] : []),
  ]
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  const says = (line: string) => {
    const lower = line.toLowerCase();
    return (
      names.some((name) => lower.includes(name)) ||
      words(line).some((word) => TIE_WORDS.has(word.toLowerCase()))
    );
  };
  const at = sample.texts.indexOf(text);
  const before = at > zero ? sample.texts[at - one] : undefined;
  if (
    before?.kind === "narration" &&
    before.date === text.date &&
    before.screens.some((screen) =>
      screen.lines.some((line) => says(line.text)),
    )
  )
    return [];
  for (const [index, screen] of text.screens.entries())
    for (const line of screen.lines) {
      if (!line.speakerId && says(line.text)) return [];
      if (line.speakerId === text.speakerId)
        return names.some((name) => line.text.toLowerCase().includes(name))
          ? []
          : [
              breakOf(
                "speaker-said-first",
                text,
                index,
                `speaker not said first: ${person.given}`,
                line.text,
              ),
            ];
    }
  return [];
};

/** Every composed check by its name: the names a rule row's `check` may hold. */
export const COMPOSED_CHECKS: Readonly<Record<string, ComposedCheck>> = {
  "full-name-once-per-screen": fullNameOncePerScreen,
  "no-bare-full-name-unintroduced": noBareFullNameUnintroduced,
  "no-comma-splice": noCommaSplice,
  "no-over-daypart": noOverDaypart,
  "no-daily-subject-loop": noDailySubjectLoop,
  "no-echo-between-speakers": noEchoBetweenSpeakers,
  "no-non-reply": noNonReply,
  "narration-not-opening-on-the-clock-or-date":
    narrationNotOpeningOnTheClockOrDate,
  "no-catalog-name-in-speech": noCatalogNameInSpeech,
  "not-asked-after-while-present": notAskedAfterWhilePresent,
  "housemate-does-not-ask-known-fact": housemateDoesNotAskKnownFact,
  "speech-names-no-stray-place": speechNamesNoStrayPlace,
  "ask-said-once": askSaidOnce,
  "subject-budget": subjectBudget,
  "point-made-once": pointMadeOnce,
  "note-stands-alone": noteStandsAlone,
  "act-named": actNamed,
  "concession-names-what-it-concedes": concessionNamesWhat,
  "answer-adds-something": answerAddsSomething,
  "vote-month-on-calendar": voteMonthOnCalendar,
  "organization-named-once": organizationNamedOnce,
  "reason-fits-the-side": reasonFitsTheSide,
  "no-figure-in-talk": noFigureInTalk,
  "pronoun-fits-the-person": pronounFitsThePerson,
  "name-check-does-work": nameCheckDoesWork,
  "close-names-the-body": closeNamesTheBody,
  "no-capital-after-comma": noCapitalAfterComma,
  "scene-goes-on-when-it-matters": sceneGoesOnWhenItMatters,
  "reply-as-long-as-graded-good": replyAsLongAsGradedGood,
  "no-bare-yes-or-no": noBareYesOrNo,
  "sentence-connects": sentenceConnects,
  "address-parts-in-range": addressPartsInRange,
  "speaker-said-first": speakerSaidFirst,
};

/** A composed rule's checks, as a list. */
export const checksOf = (check: string | readonly string[]): string[] =>
  typeof check === "string" ? [check] : [...check];

/** What one composed rule found over a sample. */
export interface ComposedRuleCount {
  readonly rule: string;
  readonly read: number;
  readonly breaks: readonly ComposedBreak[];
}

/** A rule row as the composed run reads it. */
export interface ComposedRuleRow {
  readonly id: string;
  readonly test: {
    readonly kind: string;
    readonly check?: string | readonly string[];
    readonly applies?: readonly string[];
  };
}

/** Runs every composed rule over every text of a sample it applies to. */
export function runComposedRules(
  rules: readonly ComposedRuleRow[],
  sample: ComposedSample,
): ComposedRuleCount[] {
  return rules
    .filter((rule) => rule.test.kind === "composed" && rule.test.check)
    .map((rule) => {
      const applies = rule.test.applies;
      const texts = sample.texts.filter(
        (text) => !applies?.length || applies.includes(text.kind),
      );
      const breaks = texts.flatMap((text) =>
        checksOf(rule.test.check!).flatMap((name) => {
          const check = COMPOSED_CHECKS[name];
          if (!check) throw new Error(`No composed check named ${name}`);
          return check(text, sample);
        }),
      );
      return { rule: rule.id, read: texts.length, breaks };
    });
}

/** One rule's row in the baseline: texts read, breaks, and breaks per 100 texts. */
export interface BaselineRow {
  readonly read: number;
  readonly breaks: number;
  readonly per100: number;
}

/**
 * Why a fresh run fails against the committed baseline, one line each: a
 * rule whose rate rose, and a rule the baseline read texts for that now
 * reads none or is missing. Reading nothing is lost coverage, never an
 * improvement: a sampler that stops making a kind of text would otherwise
 * report every rule about it at zero.
 */
export function baselineFailures(
  committed: Readonly<Record<string, BaselineRow>>,
  fresh: Readonly<Record<string, BaselineRow>>,
): string[] {
  const failures: string[] = [];
  for (const [rule, was] of Object.entries(committed)) {
    const now = fresh[rule];
    if (was.read > 0 && (now === undefined || now.read === 0))
      failures.push(
        `COVERAGE: ${rule} read no texts; the baseline read ${was.read}. A rule that reads nothing has checked nothing.`,
      );
    // A rate rises only with its count where fewer texts were read (lead,
    // Nov 12): fewer texts can neither fake a rise (the same breaks over a
    // smaller count) nor hide one (more breaks in fewer texts is a rise).
    else if (
      now !== undefined &&
      now.per100 > was.per100 &&
      (now.read >= was.read || now.breaks > was.breaks)
    )
      failures.push(
        `ROSE: ${rule} ${was.per100} -> ${now.per100} breaks per 100 texts (${was.breaks} -> ${now.breaks} breaks in ${was.read} -> ${now.read} texts)`,
      );
  }
  return failures;
}
