/**
 * A speech the player builds as they give it. Four stages, up to four choices
 * at each: an opener, two parts at the core on different subjects, and a
 * closer. Every choice is a part of the player's own stump speech as the one
 * outline planner tells it (`stumpDraft`, the campaign speech of the race
 * they run in): an opener is its greeting and occasion, a part at the core is
 * one of their stands said as the speech's point (or the town's story the
 * speech opens on), a closer is its close. Nothing is typed here and no bank
 * is read here.
 */
import { decisionLean } from "../core2/trait-decisions";
import { P } from "../core2/parameters";
import type { CoreState, PersonId } from "../core2/types";
import { DEFAULT_DIRECTOR_DATA } from "./ledger";
import { stumpDraft } from "./local-speeches";
import { standsOf } from "./speech-outline";
import type { OpeningSentence } from "./opening-story";

export type SpeechStage = "opener" | "core" | "closer";
/** Opener, two parts at the core, closer. */
export const SPEECH_STAGES: readonly SpeechStage[] = [
  "opener",
  "core",
  "core",
  "closer",
];

export interface SpeechChoice {
  key: string;
  stage: SpeechStage;
  /** What the part is about: a stand's question id, or the town's story; empty for an opener or closer. */
  subject: string;
  text: string;
  /** The outline bank pieces the words came from, in order. */
  pieces: readonly string[];
  sourceRecordIds: readonly string[];
  /** A stand the speaker takes in this part, for the speech engine. */
  stand?: { question: string; desiredChange: "enact" | "repeal" };
}

export interface SpeechBuild {
  speakerId: PersonId;
  placeId: string;
  /** The date it began; with the speaker, it keys the wording. */
  startedOn: string;
  picked: SpeechChoice[];
  /** The choices for the next stage; empty once the speech is whole. */
  choices: SpeechChoice[];
  done: boolean;
}

/** The outline sections each edge of the speech is said from. */
const EDGE_SECTIONS: Readonly<Record<"opener" | "closer", readonly string[]>> =
  {
    opener: ["greeting", "occasion"],
    closer: ["close"],
  };
/** The section a stand is said in as the speech's point. */
const POINT_SECTION = "theme";
/** The section the town's story is said in, and the subject it is offered as. */
const STORY = "story";

/** How many choices a stage offers (the director's choices per turn). */
const choiceCount = () =>
  DEFAULT_DIRECTOR_DATA.parameters.directorChoicesPerTurn!.value;

/** One choice from the told sentences of the given sections; null when the draft said none of them. */
function choiceOf(
  sentences: readonly OpeningSentence[],
  sections: readonly string[],
  base: Pick<SpeechChoice, "key" | "stage" | "subject"> &
    Partial<Pick<SpeechChoice, "stand">>,
): SpeechChoice | null {
  const rows = sentences.filter((row) => sections.includes(row.section ?? ""));
  if (!rows.length) return null;
  return {
    ...base,
    text: rows.map((row) => row.text).join(" "),
    pieces: rows.flatMap((row) => row.pieces),
    sourceRecordIds: [...new Set(rows.flatMap((row) => row.sourceRecordIds))],
  };
}

/**
 * The openers or closers on offer: the edge as told in successive draws of
 * the stump speech, each said differently, until the stage is full or the
 * draws stop giving new words.
 */
function edgePool(
  core: CoreState,
  speakerId: PersonId,
  stage: "opener" | "closer",
): SpeechChoice[] {
  const count = choiceCount();
  const seen = new Set<string>();
  const pool: SpeechChoice[] = [];
  for (let draw = P.zero; pool.length < count && draw < count * P.two; draw++) {
    const draft = stumpDraft(core, speakerId, [], draw);
    if (!draft) break;
    const choice = choiceOf(draft.sentences, EDGE_SECTIONS[stage], {
      key: `${stage}:${draw}`,
      stage,
      subject: "",
    });
    if (!choice || seen.has(choice.text)) continue;
    seen.add(choice.text);
    pool.push(choice);
  }
  return pool;
}

/**
 * The parts at the core on offer: each of the speaker's stands not yet said,
 * strongest first, as the speech's point when it leads on that stand, and
 * the town's story the speech opens on.
 */
function corePool(
  core: CoreState,
  build: Pick<SpeechBuild, "speakerId" | "picked">,
): SpeechChoice[] {
  const taken = new Set(build.picked.map((row) => row.subject));
  const pool: SpeechChoice[] = [];
  let story: SpeechChoice | null = null;
  for (const { question } of standsOf(core, build.speakerId)) {
    if (pool.length >= choiceCount()) break;
    if (taken.has(question)) continue;
    const draft = stumpDraft(core, build.speakerId, [question], P.zero);
    const point = draft?.plan.points[P.zero];
    if (!draft || !point) continue;
    if (!story && !taken.has(STORY))
      story = choiceOf(draft.sentences, [STORY], {
        key: `core:${STORY}`,
        stage: "core",
        subject: STORY,
      });
    // The planner leads on the stand it can say; one it led on another is that one's.
    if (
      taken.has(point.question) ||
      pool.some((row) => row.subject === point.question)
    )
      continue;
    const choice = choiceOf(draft.sentences, [POINT_SECTION], {
      key: `core:${point.question}`,
      stage: "core",
      subject: point.question,
      stand: {
        question: point.question,
        desiredChange: point.side === "for" ? "enact" : "repeal",
      },
    });
    if (choice) pool.push(choice);
  }
  return story ? [story, ...pool] : pool;
}

/**
 * The choices, in the order the speaker's traits take them: someone who
 * carries talk on sees the longer, weightier parts first, someone who keeps
 * it short the plainer ones; parts of one length keep their order. The
 * town's story, where there is one, is always among the parts at the core.
 */
function rank(
  core: CoreState,
  speakerId: PersonId,
  pool: readonly SpeechChoice[],
): SpeechChoice[] {
  const person = core.people.get(speakerId);
  const longFirst =
    !person ||
    decisionLean(
      core,
      person,
      "conversation.reply-reach",
      "carry-on",
      "keep-short",
    ) >= P.zero;
  return pool
    .slice(P.zero, choiceCount())
    .map((row, at) => ({ row, at }))
    .sort(
      (a, b) =>
        (longFirst ? -P.one : P.one) *
          (a.row.text.length - b.row.text.length) || a.at - b.at,
    )
    .map(({ row }) => row);
}

function offer(
  core: CoreState,
  build: Pick<SpeechBuild, "speakerId" | "picked">,
): SpeechChoice[] {
  const stage = SPEECH_STAGES[build.picked.length];
  if (!stage) return [];
  const pool =
    stage === "core"
      ? corePool(core, build)
      : edgePool(core, build.speakerId, stage);
  return rank(core, build.speakerId, pool);
}

/** Begin a speech: the opener's choices. Null when the speaker is not a living person running in a race. */
export function beginSpeech(
  core: CoreState,
  speakerId: PersonId,
): SpeechBuild | null {
  const person = core.people.get(speakerId);
  if (!person?.alive) return null;
  const build = {
    speakerId,
    placeId: person.placeId,
    startedOn: core.date,
    picked: [] as SpeechChoice[],
  };
  const choices = offer(core, build);
  return choices.length ? { ...build, choices, done: false } : null;
}

/** Say one of the choices; the next stage's follow. Unknown keys change nothing. */
export function chooseSpeechPart(
  core: CoreState,
  build: SpeechBuild,
  key: string,
): SpeechBuild {
  const choice = build.choices.find((row) => row.key === key);
  if (!choice) return build;
  const picked = [...build.picked, choice];
  const next = { ...build, picked };
  const choices = offer(core, next);
  return { ...next, choices, done: picked.length >= SPEECH_STAGES.length };
}

/** The speech as given so far, parts in order. */
export function speechText(build: Pick<SpeechBuild, "picked">): string {
  return build.picked.map((row) => row.text).join(" ");
}
