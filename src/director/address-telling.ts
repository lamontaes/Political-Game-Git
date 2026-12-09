/**
 * The addresses told through the one outline planner
 * (src/english/outline-planner.ts; the Story lead's brief, Nov 24, 2026): the
 * President's inaugural and State of the Union, a governor's State of the
 * State, a mayor's address and a candidate's campaign speech. The planner of record (`planSpeech`) still reads the world: the
 * theme, the speaker's stand and its reason, and the story the country or
 * state has been through. This file hands those facts to the kind's outline
 * row (data/english/outlines.json), which says them in the shapes real
 * addresses take: a pledge, a call or an address run to the people far more
 * than an ask of a body (research: 4 of 88 inaugural points end in an ask of
 * a body; docs/research/first-evening-2026-11-24.md).
 */
import { factsMadeWith } from "./life-news";
import speechOutlines from "./data/speech-outlines.json" with { type: "json" };
import type { EntityId } from "../core2/kernel/brands";
import {
  officialsIn,
  PRESIDENT_FACT,
  type OfficialRow,
} from "../core2/modules/officials";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import { daysBetweenText } from "../core2/kernel/dates";
import { termLeft } from "./address-story";
import type { CoreState, PersonId, PersonState } from "../core2/types";
import type {
  OpeningLevel,
  OpeningSpeechKind,
} from "../english/english-opening-speech";
import type { GroundedEnglishFact } from "../english/grounded-english";
import {
  DISASTER_WORDS,
  tell,
  withoutPointFacts,
  type TellingInput,
  type ToldSentence,
} from "../english/outline-planner";
import { questionSide } from "../english/question-names";
import { officeWords } from "../english/said-as";
import { officeKindSaid } from "./said-office";
import type { OpeningSentence } from "./opening-story";
import {
  outlineOf,
  planSpeech,
  termOf,
  type OutlineSpeaker,
  type SpeechPlan,
} from "./speech-outline";
import { themeNameBy } from "./theme-words";
import { anchorFacts } from "./address-anchor";

type Facts = Record<string, GroundedEnglishFact>;

const THEME = speechOutlines as unknown as {
  themeShort: Record<string, string>;
  themeShortPlural: { themes: readonly string[] };
  nationWords: { nation: string; "nation-full": string };
};

const fact = (text: string, ids: readonly string[]): GroundedEnglishFact => ({
  text,
  sourceRecordIds: ids as EntityId[],
});

/**
 * The plan's first point block: the one it planned, else (a crisis answered
 * from the record) the first point block the plan holds.
 */
function firstPoint(
  plan: SpeechPlan,
): SpeechPlan["blocks"][number] | undefined {
  const points = plan.blocks.filter((block) => block.key.startsWith("point-"));
  return (
    points.find(
      (block) => block.key === `point-${plan.points[P.zero]?.question}`,
    ) ?? points[P.zero]
  );
}

/** The question the address's first point argues, whose record holds each side's own words. */
function firstQuestion(plan: SpeechPlan): string | null {
  const block = firstPoint(plan);
  return block ? block.key.slice("point-".length) : null;
}

/**
 * Every fact the plan's blocks carry, the first block's value kept, and of
 * the points only the first: an address's theme argues one point (its second
 * section the plan's second), so its question, belief and law all come from
 * one block (the Story lead, Nov 24:
 * a stand on sentencing said with a belief about immigrants).
 */
function planFacts(plan: SpeechPlan): Facts {
  const all: Facts = {};
  const first = firstPoint(plan);
  for (const block of plan.blocks) {
    if (block.key.startsWith("point-") && block !== first) continue;
    for (const [key, row] of Object.entries(block.facts)) all[key] ??= row;
  }
  return all;
}

/** The kinds of address told through the outline planner: each has a row in data/english/outlines.json. */
export type AddressTellingKind = Extract<
  OpeningSpeechKind,
  | "inaugural"
  | "state-of-the-union"
  | "state-of-the-state"
  | "town-address"
  | "campaign-speech"
>;

/**
 * The facts an address's pieces read, from the plan and the speaker's
 * record: the years left in the term, the theme said as people say it, the
 * disaster as people say it, and what the other side of the speaker's stand
 * wants. A national address adds the Vice President; the inaugural alone adds
 * the oath taken today and the election last November.
 */
export function addressFacts(
  core: CoreState,
  kind: AddressTellingKind,
  speaker: OutlineSpeaker,
  plan: SpeechPlan,
  occasionId: string,
): Facts {
  const facts = planFacts(plan);
  const { person, official } = speaker;
  const ids = [official?.id ?? person.id];
  // The years left, from the offices engine, where the plan's blocks did not
  // carry them.
  // A local speaker's term is the one their seat's record holds.
  const termId = official?.termId ?? speaker.local?.termId;
  const { term } = termOf(core, termId ?? null);
  if (!facts["term-left"] && term)
    Object.assign(facts, termLeft(core, { term }));
  // A local speaker (a mayor, a candidate) never speaks for the nation.
  const national = !speaker.local && outlineOf(kind).level === "federal";
  // A term not yet a year old has no year behind it to look back on: the
  // planner's gates (outlines.json) refuse a piece that says "this year" about
  // it (SL11; the address of 2025-03-04, six weeks after the oath, said "This
  // year the worst disaster to hit the country was the fires"). The inaugural
  // is the term's first day and has its own pieces.
  const underAYear =
    kind !== "inaugural" &&
    !!term?.startDate &&
    daysBetweenText(term.startDate, core.date) <
      coreAPI(core).parameter("daysPerMeanYear");
  if (term && underAYear) facts["term-under-a-year"] = fact("yes", [term.id]);
  // A national address in a term's first year is the new President's first
  // address to Congress, not a State of the Union: it greets Congress (the
  // planner's gates keep only a greeting that names it).
  if (national && term && underAYear)
    facts["first-to-congress"] = fact("yes", [occasionId, term.id]);
  // The country by name, for a blessing or a send-off: a national address only.
  if (national) {
    facts.nation = fact(THEME.nationWords.nation, ids);
    facts["nation-full"] = fact(THEME.nationWords["nation-full"], ids);
  }
  // The Vice President, from the officials engine, where the plan's blocks
  // did not carry them: a national address only.
  if (national && !facts["vice-president"]) {
    const vice = officialsIn(coreAPI(core), "US:vice-president")[P.zero];
    const vicePerson = vice ? core.people.get(vice.id) : undefined;
    if (vice && vicePerson)
      facts["vice-president"] = fact(
        [vicePerson.givenName, vicePerson.familyName].join(" "),
        [vice.id],
      );
  }
  if (kind === "inaugural" && official) {
    facts["took-oath"] = fact("yes", [occasionId, official.id]);
    const elected = factsMadeWith(core, person.id as PersonId).find(
      (row) => row.kind === PRESIDENT_FACT.elected,
    );
    if (
      elected &&
      Number(elected.facts?.year) ===
        Number(core.date.slice(P.zero, core.date.indexOf("-"))) - P.one
    )
      facts["elected-last-fall"] = fact("yes", [elected.id]);
  }
  // The theme said is the argued point's own family, so the speech never
  // names one subject and argues another (a crisis address answers with a
  // question outside its theme).
  const family = plan.points[P.zero]?.family ?? plan.theme;
  // The resident the speech tells its problem through, from the records of
  // the town where it is watched (P21; address-anchor.ts).
  Object.assign(facts, anchorFacts(core, family ?? null));
  const theme = family ? themeNameBy(person.traits, family) : undefined;
  if (theme) facts["theme-name"] = fact(theme, ids);
  const short = family ? THEME.themeShort[family] : undefined;
  if (short) facts["theme-short"] = fact(short, ids);
  else delete facts["theme-short"];
  // A plural short name ("hard times") takes a plural verb.
  if (short && family && THEME.themeShortPlural.themes.includes(family))
    facts["theme-short-plural"] = fact("yes", ids);
  else delete facts["theme-short-plural"];
  const disaster = facts["story-disaster"];
  const said = disaster ? DISASTER_WORDS[disaster.text] : undefined;
  if (disaster && said)
    facts["the-disaster"] = fact(said, disaster.sourceRecordIds);
  // The Vice President by office and name, as the said-as reader words an office.
  const vp = national ? facts["vice-president"] : undefined;
  const vpId = vp?.sourceRecordIds[P.zero];
  const vpOffice = vpId ? officeWords(officeKindSaid(core, vpId)) : undefined;
  if (vp && vpOffice)
    facts["the-vice-president"] = fact(
      [vpOffice.before, vp.text].join(" "),
      vp.sourceRecordIds,
    );
  Object.assign(facts, otherSide(facts, firstQuestion(plan)));
  return facts;
}

/**
 * What the other side of a stand wants done, as a verb phrase, in the
 * question record's own words (data/english/question-names.json: `keep` and
 * `repeal` for a law in force, each side's own words as `other-words`).
 * Never a phrase built here (owner, Dec 2, on a made-up "block a cap on
 * consumer loan interest": "so specific and informal and not inaugural";
 * "No, don't block. Remove. Change."). Where the record holds no words for
 * the other side, the fact is not there and the move is not said.
 */
function otherSide(facts: Facts, question: string | null): Facts {
  const about = facts.about;
  if (!about || !question) return {};
  const other = facts["law-in-force"]
    ? questionSide(question, facts["stance-against"] ? "keep" : "repeal")
    : (facts["other-words"]?.text ?? null);
  return other ? { "other-side": fact(other, about.sourceRecordIds) } : {};
}

/**
 * The stand facts of one of the plan's further points (`at` from 1, the
 * second), where it has one: said in the address's `second` and `third`
 * sections (data/english/outlines.json `point`).
 */
function pointAt(
  plan: SpeechPlan,
  at: number,
): { facts: Facts; question: string } | null {
  const point = plan.points[at];
  const block = point
    ? plan.blocks.find((row) => row.key === `point-${point.question}`)
    : undefined;
  if (!point || !block) return null;
  const facts: Facts = { ...block.facts };
  return {
    facts: { ...facts, ...otherSide(facts, point.question) },
    question: point.question,
  };
}

/** A told sentence as the address keeps it: one part per paragraph, its camera, its pieces and the stand it speaks on. */
function asOpening(
  row: ToldSentence,
  facts: Facts,
  question: string | null,
): OpeningSentence {
  const about = facts.about;
  const to = facts.to;
  const onStand =
    (row.section === "theme" ||
      row.section === "second" ||
      row.section === "third" ||
      row.facts.includes("about")) &&
    about &&
    to &&
    (facts["stance-for"] || facts["stance-against"]);
  return {
    level: (row.camera ?? "country") as OpeningLevel,
    part: row.paragraph,
    section: row.section,
    text: row.text,
    // A sentence on the stand cites its question, so every view of the
    // address (the talk at home, the Journal, the news) finds the point it
    // argued, whichever slots its words used (pre-grade, Nov 24: the
    // Journal's evening lost the point when no sentence said {about}).
    sourceRecordIds:
      onStand && question
        ? [...new Set([...row.sourceRecordIds, `question:${question}`])]
        : row.sourceRecordIds,
    facts: row.facts,
    pieces: row.pieces,
    values: {
      ...Object.fromEntries(
        row.facts.map((key) => [
          key,
          row.said?.[key] ?? facts[key]?.text ?? "",
        ]),
      ),
      ...(onStand ? { about: about.text, to: to.text } : {}),
    },
    ...(onStand
      ? {
          stand: {
            about: about.text,
            to: to.text,
            stance: facts["stance-for"]
              ? ("for" as const)
              : ("against" as const),
            inForce: !!facts["law-in-force"],
          },
        }
      : {}),
  };
}

/** What an address is told from: the outline input, the plan, its facts and its second point's. */
export interface AddressTelling {
  readonly input: TellingInput;
  readonly plan: SpeechPlan;
  readonly facts: Facts;
  readonly second: { facts: Facts; question: string } | null;
  readonly third: { facts: Facts; question: string } | null;
}

/**
 * What an address is told from, for a plan the planner of record made: the
 * outline input (its facts, its second point, the speaker's traits), the
 * plan, and the facts of each point. The address and the sameness measure
 * read the same input.
 */
export function tellingOfPlan(
  core: CoreState,
  kind: AddressTellingKind,
  speaker: OutlineSpeaker,
  plan: SpeechPlan,
  occasionId: string,
): AddressTelling {
  const { person, official } = speaker;
  const facts = addressFacts(core, kind, speaker, plan, occasionId);
  const second = pointAt(plan, P.one);
  const third = second ? pointAt(plan, P.two) : null;
  return {
    input: {
      kind,
      facts,
      momentKey: `${kind}:${core.date}:${person.id}`,
      worldSeed: core.seed,
      sourceRecordIds: [
        (official?.id ?? person.id) as EntityId,
        occasionId as EntityId,
      ],
      knower: person.id as EntityId,
      traits: person.traits,
      ...(second
        ? { points: [second.facts, ...(third ? [third.facts] : [])] }
        : {}),
    },
    plan,
    facts,
    second,
    third,
  };
}

/** What an address of a kind is told from, planned now by the planner of record. */
export function addressTelling(
  core: CoreState,
  kind: AddressTellingKind,
  speaker: OutlineSpeaker,
  occasionId: string,
): AddressTelling {
  return tellingOfPlan(
    core,
    kind,
    speaker,
    planSpeech(core, kind, speaker),
    occasionId,
  );
}

/**
 * An address's sentences as told from its telling. Null when a required
 * section cannot be said (its outline bank holds no piece for it yet).
 */
export function toldSentences(
  telling: AddressTelling,
): OpeningSentence[] | null {
  const { input, plan, facts, second, third } = telling;
  const told = tell(input);
  if (!told) return null;
  return told.sentences.map((row) => {
    const point =
      row.section === "second"
        ? second
        : row.section === "third"
          ? third
          : null;
    // A further point's stand is its own: the first point's facts are left
    // out before its own are laid over them, as the planner tells it.
    return point
      ? asOpening(
          row,
          { ...(withoutPointFacts(facts) as Facts), ...point.facts },
          point.question,
        )
      : asOpening(row, facts, plan.points[P.zero]?.question ?? null);
  });
}

/**
 * An address as told: its sentences, and the plan whose theme, story and
 * stand they say. Null when a required section cannot be said.
 */
export function tellAddress(
  core: CoreState,
  kind: AddressTellingKind,
  speaker: OutlineSpeaker,
  occasionId: string,
): { sentences: OpeningSentence[]; plan: SpeechPlan } | null {
  const telling = addressTelling(core, kind, speaker, occasionId);
  const sentences = toldSentences(telling);
  return sentences ? { sentences, plan: telling.plan } : null;
}

/** The President as the planner of record hears them speak for the country. */
export function presidentSpeaker(
  president: PersonState,
  official: OfficialRow,
): OutlineSpeaker {
  return {
    person: president,
    official,
    jurisdiction: "US",
    serviceStart: official.serviceStart,
  };
}

/** What the inaugural is told from (the sameness gate's inputs read it). */
export function inauguralTelling(
  core: CoreState,
  president: PersonState,
  official: OfficialRow,
  inaugurationId: string,
): AddressTelling {
  return addressTelling(
    core,
    "inaugural",
    presidentSpeaker(president, official),
    inaugurationId,
  );
}

/** The inaugural as told; null when a required section cannot be said. */
export function tellInaugural(
  core: CoreState,
  president: PersonState,
  official: OfficialRow,
  inaugurationId: string,
): { sentences: OpeningSentence[]; plan: SpeechPlan } | null {
  return tellAddress(
    core,
    "inaugural",
    presidentSpeaker(president, official),
    inaugurationId,
  );
}
