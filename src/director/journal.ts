import {
  corePlaceByJurisdictionId,
  coreStateKeyOfPlaceholderId,
  coreStateName,
} from "../core2/place-lookup";
import { familyFactsOf, FAMILY_PARTNERED } from "../core2/modules/people";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import { OFFICES_MODULE_ID } from "../core2/modules/offices";
import { jobTitleSaid, personWorkOf } from "../core2/person-work";
import {
  LEGISLATURE_MODULE_ID,
  type BillRow,
} from "../core2/modules/legislature";
import { LAWS_MODULE_ID } from "../core2/modules/laws";
import type { LawRowInput } from "../core2/laws-starting";
import {
  billNumberAndTitle,
  billTitleOf,
  billTitleSaid,
} from "../english/bill-names";
import { amountSubjectAt } from "../english/bill-sections";
import { topicInSentence } from "../english/policy-names";
import { laterRecordsOf, officePhrase } from "./journal-later";
import type { CoreState, IsoDate, PersonId, PersonState } from "../core2/types";
import {
  addDays,
  ageOnDate,
  daysBetween,
  makeIsoDate,
} from "../core2/kernel/dates";
import {
  billNumberName,
  framedByAge,
  journalBackdrop,
  journalClosing,
  journalEntry,
  journalRows,
  metRelation,
  possessivePronoun,
  relationPhrase,
  saysOffice,
  seatSaid,
  employerSaid,
  withArticle,
  wordJournalLine,
  type Fact,
  type JournalMove,
  JOURNAL_WORDS,
  type JournalWords,
  type MemoirField,
} from "../english/journal-words";
import { DEFAULT_DIRECTOR_DATA, type Director } from "./ledger";
import { comingOfAgeOn } from "./coming-of-age";
import { eveningChapter } from "./journal-evening";
import { chapterOpenTelling } from "./journal-chapter-open";
import { markWordsStopgap } from "../core2/stopgaps";
import { tell, type TellingInput } from "../english/outline-planner";
import { causeRecordFacts } from "./cause-facts";
import { raceMargin } from "./race-margin";
import {
  organizationName,
  properName,
  spokenDate,
  stateInSentence,
} from "./words";
import { graduationResults, schoolResult } from "./school";
import {
  PAST_WORK_OUT,
  PAST_WORK_SPELL,
  PERSON_MOVED_IN,
  SCHOOL_STARTED,
  historyEvent,
  historyOf,
  schoolsAttended,
  sharedHistory,
} from "../core2/past";
import { pastParameter } from "../core2/past-module";
import { moneySaid } from "../english/count-words";

import { spanSaid } from "../english/span-words";
import type { CallbackLink, Moment } from "./types";
import { tieSide } from "./relation-facts";
import { OFFICE_ACT, OFFICE_DAY_MODULE_ID } from "../core2/modules/office-day";

/** The school year's end, as the director keeps its moment. */
const SCHOOL_FINISHED = "event:school.finished";
/** A letter from a relative who lives elsewhere (the kin-contact record). */
const KIN_LETTER = "event:family.contact";
/** The id prefix of the past-work engine's records (src/core2/past-work.ts). */
const PAST_WORK_PREFIX = "past-work:";
/** The facts that say when, not what: two tellings differing only in these are one. */
/** The facts that say how old the person was, which an age frame has already said. */
const AGE_FACTS = new Set(["age", "age-then"]);
const TIME_FACTS = new Set(["age", "span", "when", "held"]);
/** How many other wordings a repeated sentence may try before it is not told. */
const rewordings = P.two * P.two * P.two;
const zero = P.zero;
const one = P.one;
/** A letter's own record id begins with its kind. */
const KIN_LETTER_RECORD = `${KIN_LETTER.slice(KIN_LETTER.indexOf(":") + one)}:`;

export interface JournalLine {
  id: string;
  date: IsoDate;
  text: string;
  momentIds: readonly string[];
  sourceRecordIds: readonly string[];
  /** The earlier entries this one revises, when a later record changed what they meant. */
  revises?: readonly string[];
  /** How this line follows the one told before it; the first line has none. */
  link?: JournalLink;
  /** The line as the event tells it, before the words joining it to the line before ("Because of that, ..."). */
  plain?: string;
}

/**
 * Why one line follows another (director-journal-one-story): its records
 * name the earlier line's records or share a fact with them (the same
 * contest, the same bill), the person's mood moved the same way, or only
 * time passed. The joining words read it; it decides nothing.
 */
export interface JournalLink {
  by: "cause" | "feeling" | "time";
  /** The line it follows. */
  earlierId: string;
  /** The records that join them: the shared record or fact's records, or the two lines' own. */
  recordIds: readonly string[];
  /** Days from the earlier line. */
  days: number;
}

export interface JournalChapter {
  key: string;
  title: string;
  from: IsoDate;
  through: IsoDate;
  lines: JournalLine[];
}

/** A recorded fact the line may copy; ids are core record ids. */
type Facts = Record<string, Fact>;

/** What the journal reads of a moment: a director moment, or an act the player kept in office. */
type JournalMoment = Pick<
  Moment,
  | "id"
  | "date"
  | "causeId"
  | "causeFactId"
  | "causeKind"
  | "counterpartIds"
  | "selfNamed"
  | "hindsight"
  | "impact"
  | "echoes"
> & {
  readonly actFacts?: Facts;
  /** Moments of one beat are told together, as one memoir entry. */
  readonly beat?: string;
};

/**
 * A person's records of the asked kinds from the simulated past, read from
 * the one history reader, as the Journal reads a record: its kind, day, place,
 * the people it names and its facts.
 */
function pastOf(
  core: Readonly<CoreState>,
  personId: PersonId,
  kinds: readonly string[],
) {
  return historyOf(
    core as CoreState,
    { person: personId },
    { kinds, from: "past" },
  ).map((event) => ({
    id: event.id,
    date: event.date,
    kind: event.record,
    placeId: event.placeId,
    personIds: event.personIds,
    facts: event.facts ?? {},
  }));
}

/** The facts a person was made with (their family, their children), from the one history reader, in the order their record holds them. */
function madeWith(core: Readonly<CoreState>, personId: PersonId) {
  return historyOf(
    core as CoreState,
    { person: personId },
    { from: "built" },
  ).map((event) => ({
    id: event.id,
    date: event.date,
    kind: event.record,
    facts: event.facts,
  }));
}

/**
 * A bill's real name, from the legislature's own record of it, as a
 * sentence says it: "the Wage Floor Increase Act". Undefined where the bill
 * is not on record or has no name, and the line that would name it is left
 * out.
 */
export function billName(
  core: Readonly<CoreState>,
  billId: string | undefined,
  /** Said with its number first ("HB 9, the Income Tax Act"), as a scene about it names it. */
  withNumber = false,
): string | undefined {
  if (!billId || !core.modules.has(LEGISLATURE_MODULE_ID)) return undefined;
  const api = coreAPI(core as CoreState);
  const row = api
    .moduleState(LEGISLATURE_MODULE_ID)
    .table("bills")
    .get(billId) as unknown as BillRow | undefined;
  const title = row ? billTitleOf(row)?.title : undefined;
  if (!title) return undefined;
  return withNumber && row?.number
    ? billNumberAndTitle(row.number, row.form.kind, title)
    : billTitleSaid(title);
}

/**
 * A law's name, from the bill that enacted it, as a sentence says it ("the
 * Bottle Deposit Act"), with the records it rests on. Undefined for a law no
 * bill enacted, and the line that would name it is left out.
 */
export function lawName(
  core: Readonly<CoreState>,
  lawId: string | undefined,
): { text: string; recordIds: string[] } | undefined {
  if (!lawId || !core.modules.has(LAWS_MODULE_ID)) return undefined;
  const law = coreAPI(core as CoreState)
    .moduleState(LAWS_MODULE_ID)
    .table("laws")
    .get(lawId) as unknown as LawRowInput | undefined;
  const billId = law?.terms?.enactedByBill;
  const text = typeof billId === "string" ? billName(core, billId) : undefined;
  return text ? { text, recordIds: [lawId, billId as string] } : undefined;
}

/**
 * A law no bill enacted (a starting law), by what it is about ("electricity
 * and the grid"), from its own record: what the line says in place of a name.
 */
export function lawTopic(
  core: Readonly<CoreState>,
  lawId: string | undefined,
): { text: string; recordIds: string[] } | undefined {
  if (!lawId || !core.modules.has(LAWS_MODULE_ID)) return undefined;
  const law = coreAPI(core as CoreState)
    .moduleState(LAWS_MODULE_ID)
    .table("laws")
    .get(lawId) as unknown as (LawRowInput & { level?: string }) | undefined;
  // An amount is said at its own law's level, as the scenes say it: the
  // federal income tax is "the federal income tax rate", never the bank's
  // "the local income tax rate" (Bradford, New Hampshire, seed jy-1751).
  const text = law
    ? ((law.level ? amountSubjectAt(law.series, law.level) : undefined) ??
      topicInSentence(law.series))
    : null;
  return text ? { text, recordIds: [lawId] } : undefined;
}

/**
 * An employer's name as the person says it in a sentence, by the kind of its
 * record ("the Town of Island Falls", "Neal's Market"), citing the records
 * that name it.
 */
function employerName(
  core: Readonly<CoreState>,
  organizationId: string | undefined,
  ...recordIds: string[]
): Fact | undefined {
  const org = organizationId
    ? core.organizations.get(organizationId)
    : undefined;
  // The outside buyers and sellers are the market's stand-in for work out of
  // town, never an employer to name (skill words-engine).
  return org && org.kind !== "outside-market"
    ? {
        text: employerSaid(organizationName(org), org),
        sourceRecordIds: [...recordIds, org.id],
      }
    : undefined;
}

function listOf(items: readonly string[]): string {
  return items.length < P.two + one
    ? items.join(" and ")
    : `${items.slice(zero, -one).join(", ")} and ${items.at(-one)}`;
}

/**
 * Which of the family's stories a parent or sibling belongs to, by the
 * household each is in and their birth against the person's own.
 */
function familyCategory(
  person: PersonState,
  relative: PersonState,
  parent: boolean,
): string {
  if (parent)
    return relative.householdId === person.householdId
      ? "household:raised-by"
      : "household:parent-apart";
  const against = relative.birthDate.localeCompare(person.birthDate);
  return against > zero
    ? "household:sibling-born"
    : against < zero
      ? "household:sibling-older"
      : "household:sibling-twin";
}

/**
 * A place as a person names it: the town, county or territory, or the state
 * for someone whose records put them elsewhere in it (the wider population's
 * state-level households).
 */
export function placeLabel(placeId: string | undefined): string | null {
  if (!placeId) return null;
  const place = corePlaceByJurisdictionId(placeId as never);
  if (place) return place.displayName;
  const state = coreStateKeyOfPlaceholderId(placeId);
  const name = state ? coreStateName(state.slice("US-".length)) : null;
  return name ? stateInSentence(name) : null;
}

type HouseholdSetup = ReturnType<typeof householdSetup>;
type SchoolRow = ReturnType<typeof schoolsAttended>[number];

/**
 * What each earner in the household does for work now, from the one reader the card and Travel
 * tell it from, and what a parent's job meant to the person. The last step of `householdMoments`.
 */
function earnerMoments(
  core: Readonly<CoreState>,
  person: PersonState,
  s: HouseholdSetup,
  c: {
    parents: string[];
    remembers: IsoDate;
    grown: IsoDate;
    first: SchoolRow | undefined;
  },
) {
  const { parentIds, bornOn, base, moments } = s;
  const { remembers, grown } = c;
  // What each earner in the household does for work now: the job they held
  // on day one and each office they serve in, from the one reader the card
  // and Travel tell it from (`personWorkOf`), so the journal never says a
  // sales job where the card says commissioner. The parents first, then the
  // brothers, sisters and partner.
  const household = core.households.get(person.householdId);
  const earners = [...(household?.memberIds ?? [])].sort(
    (a, b) =>
      Number(!parentIds.has(a)) - Number(!parentIds.has(b)) ||
      String(core.people.get(a)?.birthDate ?? "").localeCompare(
        String(core.people.get(b)?.birthDate ?? ""),
      ),
  );
  const lastDay = addDays(makeIsoDate(core.startedAt), -one);
  for (const [at, id] of earners.entries()) {
    const earner = core.people.get(id);
    if (!earner?.alive || id === person.id) continue;
    const work = personWorkOf(core, earner.id);
    // One sentence per person, in the household's order (parents first,
    // then by age): the id leads with that place so the entry keeps it.
    const order = `livelihood:${String(at).padStart(P.two, "0")}:${person.id}`;
    // An office is said the way people say it (lead, Nov 11): a seat on a
    // body is "sits on the Nelson City Council"; any other office is "serves
    // as county clerk for the County of Nuckolls". A job held beside it joins
    // the same sentence ("... and works as a janitor at ..."): one sentence
    // per person.
    const office = work.offices[zero];
    const job = work.job ? core.jobs.get(work.job.id) : undefined;
    if (office) {
      const ids = [office.termId, office.officeId];
      const side = job
        ? employerName(core, job.organizationId, job.id)
        : undefined;
      moments.push({
        ...base(`${order}:${office.termId}`, lastDay),
        causeId: office.termId,
        causeFactId: office.termId,
        // A fact the record does not hold picks the wording that does
        // without it: an office with no government on record, a job with no
        // employer on record.
        causeKind: [
          "household:livelihood:",
          office.bodyName ? "seat" : "office",
          !office.bodyName && !office.governmentName ? "-plain" : "",
          // Work for the outside buyers names no workplace: only a body
          // seat or a plain office says it without one.
          job && (side || office.bodyName || !office.governmentName)
            ? "-and-job"
            : "",
          job && !side && (office.bodyName || !office.governmentName)
            ? "-plain"
            : "",
        ].join(""),
        counterpartIds: [earner.id],
        beat: "work",
        actFacts: {
          ...(office.bodyName
            ? {
                body: {
                  text: seatSaid({
                    title: office.title,
                    seats: office.seats,
                    bodyName: properName(office.bodyName),
                  }),
                  sourceRecordIds: ids,
                },
              }
            : {
                office: {
                  text: seatSaid({ title: office.title }),
                  sourceRecordIds: ids,
                },
                ...(office.governmentName
                  ? {
                      employer: {
                        // The government itself ("the County of Nuckolls").
                        text: employerSaid(office.governmentName, {
                          kind: "government-treasury",
                        }),
                        sourceRecordIds: ids,
                      },
                    }
                  : {}),
              }),
          ...(job
            ? {
                job: {
                  text: withArticle(jobTitleSaid(core, job)),
                  sourceRecordIds: [job.id],
                },
                ...(side ? { workplace: side } : {}),
              }
            : {}),
        },
      });
      continue;
    }
    if (!job) continue;
    const held = pastOf(core, earner.id, [PAST_WORK_SPELL]).find(
      (row) => row.facts.jobId === job.id,
    );
    const employer = employerName(core, job.organizationId, job.id);
    const cause = held?.id ?? job.id;
    // The last spell they started while the person was a child at home who
    // remembers it: the start of the job they hold ("started at ... when I
    // was 15 and still works there"), or the move to it from the one before.
    const spells = pastOf(core, earner.id, [PAST_WORK_SPELL]).sort((a, b) =>
      String(a.facts.startedAt).localeCompare(String(b.facts.startedAt)),
    );
    const last = spells.at(-one);
    const startedAt = String(last?.facts.startedAt ?? "");
    const remembered =
      !!last &&
      !!employer &&
      startedAt >= remembers &&
      startedAt < grown &&
      String(last.facts.organizationId) === job.organizationId;
    const before = remembered ? spells.at(-P.two) : undefined;
    const from = before?.facts.organizationId
      ? employerName(core, String(before.facts.organizationId), before.id)
      : undefined;
    const moved = !!from && from.text !== employer?.text;
    moments.push({
      ...base(`${order}:${cause}`, lastDay),
      causeId: cause,
      causeFactId: cause,
      // A job whose employer is on record is said with it; the plain words
      // are for a job with no employer on record.
      causeKind: remembered
        ? moved
          ? "household:livelihood:moved"
          : "household:livelihood:since"
        : employer
          ? "household:livelihood:at"
          : "household:livelihood",
      counterpartIds: [earner.id],
      beat: "work",
      actFacts: {
        job: {
          text: withArticle(jobTitleSaid(core, job)),
          sourceRecordIds: [job.id],
        },
        ...(employer ? { employer } : {}),
        ...(remembered
          ? {
              age: {
                text: String(ageOnDate(bornOn, makeIsoDate(startedAt))),
                sourceRecordIds: [last!.id, person.id],
              },
            }
          : {}),
        ...(moved ? { from: from! } : {}),
      },
    });
  }
}

/**
 * The spells of the working-life run the person was old enough to remember, and the first school
 * they attended and the high school when it was another: the third step of `householdMoments`.
 */
function schoolMoments(
  core: Readonly<CoreState>,
  person: PersonState,
  s: HouseholdSetup,
) {
  const { bornOn, base, moments } = s;
  // The working-life run's spells the person was old enough to remember and
  // still a child at home for: a relative's start or move is told inside the
  // one sentence about that relative's work (lead, Nov 11: "one sentence per
  // person").
  const remembers = addDays(
    bornOn,
    Math.round(
      pastParameter(null, "pastEarliestMemoryAge") * P.daysPerMeanYear,
    ),
  );
  const grown = addDays(bornOn, Math.round(P.votingAge * P.daysPerMeanYear));
  // The first school they attended, and the high school when it was another
  // school, told by the school's own record ("When I was 5, I started at
  // ..."); a school with no record of its own goes unnamed and untold.
  const schools = schoolsAttended(core, person.id).filter((row) => row.name);
  const first = schools.find((row) => row.stage === "elementary");
  const high = schools.find(
    (row) => row.stage === "high" && row.schoolId !== first?.schoolId,
  );
  for (const school of [first, high])
    if (school && school.date < core.startedAt)
      moments.push({
        ...base(school.recordId, school.date),
        causeKind: `household:school-started:${school.stage}`,
        counterpartIds: [],
        actFacts: {
          school: {
            text: properName(school.name!),
            sourceRecordIds: [school.recordId, school.schoolId],
          },
        },
      });
  return { remembers, grown, first };
}

/**
 * Each parent from the day the person was born, the brothers and sisters, the partner and where
 * they moved in from: the second step of `householdMoments`.
 */
function familyMoments(
  core: Readonly<CoreState>,
  person: PersonState,
  s: HouseholdSetup,
) {
  const {
    history,
    made,
    toldOf,
    parentIds,
    familyGroups,
    bornOn,
    base,
    placeOf,
    moments,
  } = s;
  // Each parent from the day the person was born: those who raised them at
  // home together, or the one who lived apart, by the household each is in.
  // Brothers and sisters by their birth against the person's own, older
  // ones together and younger ones together.
  for (const fact of made) {
    const otherId = fact.facts?.otherPersonId;
    const relative = otherId ? core.people.get(otherId) : undefined;
    const parent = ["family:parent", "family:other-parent"].includes(fact.kind);
    if (
      !relative?.alive ||
      !(parent || fact.kind === "family:sibling") ||
      toldOf.has(relative.id)
    )
      continue;
    const category = familyCategory(person, relative, parent);
    const group = familyGroups.get(category) ?? [];
    group.forEach((id) => toldOf.add(id));
    const born = relative.birthDate > bornOn ? relative.birthDate : bornOn;
    moments.push({
      ...base(fact.id, fact.kind === "family:sibling" ? born : bornOn),
      // Several brothers and sisters have their own wordings (plural verbs).
      causeKind:
        group.length > one && category.startsWith("household:sibling-")
          ? category.replace("sibling-", "siblings-")
          : category,
      counterpartIds: group,
      beat: "roots",
    });
  }
  // Their own birth, where the run's record puts their family that day: the
  // story starts there (owner, Oct 27: "written like a story from birth").
  for (const row of history("person.birth", person.id)) {
    const actFacts = placeOf(row.placeId, row.id);
    if (actFacts.place)
      moments.push({
        ...base(row.id, row.date),
        causeKind: "person.birth",
        counterpartIds: [],
        selfNamed: true,
        actFacts,
        beat: "roots",
      });
  }
  // The day they and their partner set up home, where their records put
  // them then.
  for (const row of history(FAMILY_PARTNERED, person.id)) {
    const otherId = row.personIds?.find((id) => id !== person.id);
    const actFacts = placeOf(row.placeId, row.id);
    if (otherId && actFacts.place)
      moments.push({
        ...base(row.id, row.date),
        causeKind: "household:partners-met",
        counterpartIds: [otherId],
        actFacts,
      });
  }
  // The day their parents set up home, told to their child.
  const parents = [...parentIds].filter((id): id is string => !!id);
  const parentsMet = parents.length
    ? history(FAMILY_PARTNERED, parents[zero] as PersonId).find((row) =>
        parents.every((id) => row.personIds?.includes(id as PersonId)),
      )
    : undefined;
  if (parentsMet) {
    const actFacts = placeOf(parentsMet.placeId, parentsMet.id);
    if (actFacts.place)
      moments.push({
        ...base(parentsMet.id, parentsMet.date),
        causeKind: "household:parents-met:where-they-lived",
        counterpartIds: [],
        actFacts,
        beat: "roots",
      });
  }
  // The day they came to the county, from the moves engine's run before the
  // start (told as their own move, to where they live now).
  for (const row of history(PERSON_MOVED_IN, person.id))
    moments.push({
      ...base(row.id, row.date),
      causeKind: "moved",
      counterpartIds: [],
      selfNamed: true,
    });
  return { parents };
}

/**
 * What every step of `householdMoments` shares: the person's history, what they were made with,
 * the relatives told so far and the list of moments the steps add to. The first step.
 */
function householdSetup(core: Readonly<CoreState>, person: PersonState) {
  const history = (kind: string, personId: PersonId) =>
    pastOf(core, personId, [kind]);
  const made = madeWith(core, person.id);
  // Each relative once, from the first family fact that names them.
  const toldOf = new Set<string>();
  const parentIds = new Set(
    made
      .filter((fact) =>
        ["family:parent", "family:other-parent"].includes(fact.kind),
      )
      .map((fact) => fact.facts?.otherPersonId),
  );
  // The parents or siblings of one story, told together as one moment.
  const familyGroups = new Map<string, PersonId[]>();
  for (const fact of made) {
    const id = fact.facts?.otherPersonId as PersonId | undefined;
    const kin = id ? core.people.get(id) : undefined;
    const parent = ["family:parent", "family:other-parent"].includes(fact.kind);
    if (!kin?.alive || !(parent || fact.kind === "family:sibling")) continue;
    const category = familyCategory(person, kin, parent);
    const group = familyGroups.get(category) ?? [];
    if (!group.includes(id!)) group.push(id!);
    familyGroups.set(category, group);
  }
  const bornOn = makeIsoDate(person.birthDate);
  const base = (id: string, date: string) => ({
    id,
    date: date as IsoDate,
    causeId: id,
    causeFactId: id,
    hindsight: zero,
    impact: zero,
    echoes: [] as Moment["echoes"],
  });
  const placeOf = (placeId: string | undefined, recordId: string): Facts => {
    const text = placeLabel(placeId);
    return text ? { place: { text, sourceRecordIds: [recordId] } } : {};
  };
  const moments: JournalMoment[] = [];
  return {
    history,
    made,
    toldOf,
    parentIds,
    familyGroups,
    bornOn,
    base,
    placeOf,
    moments,
  };
}

/**
 * The household's own story, read from the records the engines ran for the
 * years before the start (owner, Oct 28, 2026: "simulate to the birth
 * year"): the day the person and their partner set up home and the day their
 * parents did (`family.partnered`, the people engine), where the family came
 * from (the place of their recorded birth), a parent's new job they were old
 * enough to remember (the working-life run), the first school they attended
 * (the school engine's run), what the household's earners do now (their
 * jobs' records), and each parent and sibling the family records name. Each
 * moment cites its record's id; the place is named from the place records,
 * and a person only the writer knows by name is skipped.
 */
function householdMoments(
  core: Readonly<CoreState>,
  person: PersonState,
): JournalMoment[] {
  const s = householdSetup(core, person);
  const { parents } = familyMoments(core, person, s);
  const { remembers, grown, first } = schoolMoments(core, person, s);
  earnerMoments(core, person, s, { parents, remembers, grown, first });
  return s.moments;
}

/**
 * The working life before the start, from the pre-start run's own records
 * (`src/core2/past-work.ts`): the first job after school, each job lost and
 * the time out of work after it, each move to another employer, and the
 * reason on record someone stopped. The job held on day one is told by the
 * line that leads into it.
 */
function pastWorkMoments(
  core: Readonly<CoreState>,
  person: PersonState,
): JournalMoment[] {
  const records = pastOf(core, person.id, [PAST_WORK_SPELL, PAST_WORK_OUT]);
  const employer = (row: (typeof records)[number] | undefined) => {
    return row?.facts.organizationId
      ? employerName(core, String(row.facts.organizationId), row.id)
      : undefined;
  };
  const spells = records
    .filter((row) => row.kind === PAST_WORK_SPELL)
    .sort((a, b) =>
      String(a.facts.startedAt).localeCompare(String(b.facts.startedAt)),
    );
  const outAfter = new Map(
    records
      .filter((row) => row.kind === PAST_WORK_OUT && row.facts.causeRecordId)
      .map((row) => [String(row.facts.causeRecordId), row]),
  );
  // What a job paid an hour, as people round it, from the spell's own record.
  const paid = (row: (typeof records)[number]): Facts =>
    Number(row.facts.hourlyMinor) > zero
      ? {
          wage: {
            text: moneySaid(Number(row.facts.hourlyMinor)),
            sourceRecordIds: [row.id],
          },
        }
      : {};
  // How the pay compares with the job before, said only when the two round
  // to different sums: the old pay is named as the one it rose from or fell to.
  const against = (
    now: (typeof records)[number],
    before: (typeof records)[number] | undefined,
  ): Facts => {
    if (!before) return {};
    const was = moneySaid(Number(before.facts.hourlyMinor));
    if (was === moneySaid(Number(now.facts.hourlyMinor))) return {};
    const key =
      Number(now.facts.hourlyMinor) > Number(before.facts.hourlyMinor)
        ? "paid-more-than"
        : "paid-less-than";
    return { [key]: { text: was, sourceRecordIds: [before.id] } };
  };
  // How long a job lasted, from the dates on its own record.
  const held = (row: (typeof records)[number]): Facts =>
    row.facts.endedAt
      ? {
          held: {
            text: spanSaid(
              daysBetween(
                makeIsoDate(String(row.facts.startedAt)),
                makeIsoDate(String(row.facts.endedAt)),
              ),
            ),
            sourceRecordIds: [row.id],
          },
        }
      : {};
  const moment = (
    row: (typeof records)[number],
    date: string,
    causeKind: string,
    actFacts: Facts,
    counterpartIds: PersonId[] = [],
  ): JournalMoment => ({
    id: `${row.id}:${causeKind}`,
    date: date as IsoDate,
    causeId: row.id,
    causeKind,
    counterpartIds,
    selfNamed: true,
    hindsight: zero,
    impact: zero,
    echoes: [],
    actFacts,
  });
  return spells.flatMap((row, at): JournalMoment[] => {
    const moments: JournalMoment[] = [];
    const facts = row.facts;
    const where = employer(row);
    // Where they lived when they held it, from the spell's own record: a job
    // held before a move keeps no employer the town knows, and is told by
    // its place (words-journal-work-line-without-employer).
    const placeText = placeLabel(row.placeId);
    const own: Facts = {
      ...(where ? { employer: where } : {}),
      ...(placeText
        ? { place: { text: placeText, sourceRecordIds: [row.id] } }
        : {}),
    };
    if (facts.how === "first-job")
      moments.push(
        moment(row, String(facts.startedAt), "job-started:first", {
          ...own,
          ...paid(row),
        }),
      );
    if (facts.how === "after-out-of-work") {
      const out = [...outAfter.values()].find(
        (entry) => entry.facts.endedAt === facts.startedAt,
      );
      // The job whose loss began the time out of work.
      const lost = out
        ? spells.find((entry) => entry.id === String(out.facts.causeRecordId))
        : undefined;
      const days = out
        ? daysBetween(
            makeIsoDate(String(out.facts.startedAt)),
            makeIsoDate(String(facts.startedAt)),
          )
        : undefined;
      moments.push(
        moment(row, String(facts.startedAt), "job-started:again", {
          ...own,
          ...(out && days !== undefined
            ? { span: { text: spanSaid(days), sourceRecordIds: [out.id] } }
            : {}),
          ...paid(row),
          ...(lost
            ? {
                ...against(row, lost),
                ...(employer(lost) ? { "last-employer": employer(lost)! } : {}),
              }
            : {}),
        }),
      );
    }
    const ended = facts.endedAt ? String(facts.endedAt) : undefined;
    if (!ended) return moments;
    if (facts.end === "let-go")
      moments.push(
        moment(row, ended, "job-ended:let-go", {
          ...own,
          ...held(row),
          ...paid(row),
        }),
      );
    else if (facts.end === "moved-on") {
      const next = spells.find((_, i) => i > at);
      const nextAt = employer(next);
      moments.push(
        moment(row, ended, "job-ended:moved-on", {
          ...own,
          ...(nextAt ? { next: nextAt } : {}),
          ...held(row),
          ...(next ? { ...paid(next), ...against(next, row) } : {}),
        }),
      );
    } else if (facts.end === "child-born") {
      const child = madeWith(core, person.id).find(
        (fact) => fact.id === facts.causeRecordId,
      );
      const childId = child?.facts?.otherPersonId as PersonId | undefined;
      moments.push(
        moment(row, ended, "job-ended:child", own, childId ? [childId] : []),
      );
    } else if (facts.end === "retired")
      moments.push(moment(row, ended, "job-ended:retired", own));
    return moments;
  });
}

/**
 * Each school year's end the school engine wrote a graduation result for, as
 * the person's own moment. The result is a row of the engine's table, not a
 * logged event, so no other source brings it to the journal.
 */
function schoolFinishedMoments(
  core: Readonly<CoreState>,
  person: PersonState,
): JournalMoment[] {
  return graduationResults(core, person.id).map((row) => ({
    id: row.id,
    date: row.date as IsoDate,
    causeId: row.id,
    causeKind: SCHOOL_FINISHED,
    counterpartIds: [],
    selfNamed: true,
    hindsight: zero,
    impact: zero,
    echoes: [],
  }));
}

/**
 * The day the person comes of voting age, told once it has come, for a life
 * the player began before it (golden-path step one). It cites the person's
 * own record, whose birth date sets the day.
 */
function comingOfAgeMoments(
  core: Readonly<CoreState>,
  person: PersonState,
): JournalMoment[] {
  const date = comingOfAgeOn(person.birthDate);
  if (date < core.startedAt) return [];
  return [
    {
      id: `came-of-age:${person.id}`,
      date,
      causeId: person.id,
      causeFactId: person.id,
      causeKind: "life:came-of-age",
      counterpartIds: [],
      hindsight: zero,
      impact: zero,
      echoes: [],
    },
  ];
}

/** The office a scene's cause record kept when it was written, said as the scene says it. */
function petitionOffice(
  core: Readonly<CoreState>,
  reply: { facts?: Record<string, unknown> },
): string | undefined {
  return causeRecordFacts(core, String(reply.facts?.causeId)).office?.text;
}

/** Who told the petition was short, from the scene's own record. */
function petitionTeller(
  core: Readonly<CoreState>,
  reply: { facts?: Record<string, unknown> },
): unknown {
  return core.durableLog.get(String(reply.facts?.causeId))?.facts?.tellerKind;
}

/**
 * What a scene the person answered kept, from the reply record it wrote: a
 * promise made, a favor owed, a tie strained, a lie caught, a meeting set or
 * words on the record, each told with the other person in it. An ending that
 * keeps nothing is not told.
 */
function sceneEndingMoments(
  core: Readonly<CoreState>,
  book: { schedule: readonly { replies?: string[] }[] },
  personId: PersonId,
): JournalMoment[] {
  return book.schedule.flatMap((entry) =>
    (entry.replies ?? []).flatMap((id): JournalMoment[] => {
      const reply = core.durableLog.get(id);
      const keeps = reply?.facts?.keeps;
      const otherId = reply?.personIds.find((row) => row !== personId);
      if (!reply || typeof keeps !== "string" || keeps === "none" || !otherId)
        return [];
      return [
        {
          id,
          date: reply.date as IsoDate,
          causeId: id,
          // A promise made on someone's own question is told by its name
          // (ruling 72, a door); one given only as "I'll look at it" is told
          // as that.
          causeKind:
            // A word given on a side (the price of a yes to serve,
            // hold-question) is told as that side, never as a soft promise
            // to keep a subject in mind (Words lead, Nov 15 10:58Z).
            keeps === "promise" &&
            typeof reply.facts?.about === "string" &&
            reply.facts?.promise === "hold-question"
              ? "scene-ending:side-word-for"
              : keeps === "promise" && typeof reply.facts?.about === "string"
                ? "scene-ending:view-promise"
                : keeps === "promise" && reply.facts?.firmness === "vague"
                  ? "scene-ending:vague-promise"
                  : `scene-ending:${keeps}`,
          ...(keeps === "promise" && typeof reply.facts?.about === "string"
            ? {
                actFacts: {
                  about: { text: reply.facts.about, sourceRecordIds: [id] },
                },
              }
            : {}),
          // A petition ending says which office the petition is for, from the
          // office the scene's own record kept when it was written.
          ...(keeps.startsWith("petition-") && petitionOffice(core, reply)
            ? {
                actFacts: {
                  office: {
                    text: petitionOffice(core, reply)!,
                    sourceRecordIds: [id, String(reply.facts?.causeId)],
                  },
                  ...(petitionTeller(core, reply) === "clerk"
                    ? {
                        clerk: {
                          text: "the clerk",
                          sourceRecordIds: [id, String(reply.facts?.causeId)],
                        },
                      }
                    : {}),
                },
              }
            : {}),
          counterpartIds: [otherId as PersonId],
          selfNamed: true,
          hindsight: zero,
          impact: zero,
          echoes: [],
        },
      ];
    }),
  );
}

/**
 * What the history says about the moments the Journal makes from records
 * (owner, Nov 25: "THE JOURNAL, DIRECTOR, PERSON CARDS, ETC ALL PULL FROM THE
 * SAME HISTORY"): how much each mattered, the history reader's one score for a
 * record in the person's own history (src/core2/data/history/mattered.json),
 * which the ledger reads for the same past; and what it echoes, an earlier
 * moment whose record the reader names among this one's causes. A moment its
 * history gives no score keeps none.
 */
function withWhatMattered(
  core: Readonly<CoreState>,
  personId: PersonId,
  moments: readonly JournalMoment[],
): JournalMoment[] {
  const scores = new Map<string, number>();
  for (const from of ["built", "past"] as const)
    for (const event of historyOf(
      core as CoreState,
      { person: personId },
      { from },
    ))
      if (event.mattered !== undefined) scores.set(event.id, event.mattered);
  const recordOf = (moment: JournalMoment) =>
    moment.causeFactId ?? moment.causeId;
  const scored = moments.map((moment) => {
    const score = scores.get(recordOf(moment));
    return score === undefined
      ? moment
      : // A recorded past weighs then what it weighs now, as the ledger's does.
        { ...moment, impact: score, hindsight: score };
  });
  const byRecord = new Map(scored.map((moment) => [recordOf(moment), moment]));
  return scored.map((moment) => {
    const event = historyEvent(core as CoreState, recordOf(moment));
    if (!event) return moment;
    const echoes = [...event.causeIds]
      .flatMap((id) => {
        const earlier = byRecord.get(id);
        return earlier && earlier !== moment && earlier.date <= moment.date
          ? [earlier]
          : [];
      })
      .map((earlier): CallbackLink => ({
        earlierId: earlier.id,
        earlierKind: "moment",
        otherId: earlier.counterpartIds[zero] ?? personId,
        reason: "caused",
        strength: earlier.impact,
      }));
    return echoes.length
      ? { ...moment, echoes: [...moment.echoes, ...echoes] }
      : moment;
  });
}

/**
 * What the person did in office, read from the one history reader (the
 * office-day engine's acts, `office-act`: a vote, a town hall, an
 * interview): each is a moment the journal tells, citing the act's own
 * record and, for a vote, the bill.
 */
function officeActMoments(
  core: Readonly<CoreState>,
  personId: PersonId,
  words: JournalWords | undefined,
  told: ReadonlySet<string>,
): JournalMoment[] {
  if (!core.modules.has(OFFICE_DAY_MODULE_ID)) return [];
  const bills = coreAPI(core as CoreState)
    .moduleState(LEGISLATURE_MODULE_ID)
    .table("bills");
  return historyOf(
    core as CoreState,
    { person: personId },
    { kinds: [OFFICE_ACT] },
  )
    .flatMap((event) => {
      // The office day's own acts name their kind; an act a state office
      // logged as its own record is told by that office's scenes.
      const facts = event.facts;
      return facts?.kind
        ? [
            {
              id: event.id,
              date: event.date,
              kind: facts.kind,
              detail: facts.detail ?? "",
              recordId: facts.recordId ?? "",
            },
          ]
        : [];
    })
    .flatMap((act): JournalMoment[] => {
      const moment = (causeKind: string, actFacts?: Facts): JournalMoment => ({
        id: act.id,
        date: act.date as IsoDate,
        causeId: act.id,
        causeKind,
        counterpartIds: [],
        hindsight: zero,
        impact: zero,
        echoes: [],
        ...(actFacts ? { actFacts } : {}),
      });
      if (act.kind === "town-hall") return [moment("act:town-hall")];
      if (act.kind === "interview")
        return act.detail.startsWith("declined")
          ? []
          : [moment("act:interview")];
      if (act.kind !== "vote" || !["yes", "no"].includes(act.detail)) return [];
      // The legislature's own record of the vote is told already: one line
      // a vote (the journal printed every vote twice, Oct 29).
      if (told.has(act.recordId)) return [];
      const bill = bills.get(act.recordId) as unknown as BillRow | undefined;
      if (!bill) return [];
      return [
        moment(`act:vote-${act.detail}`, {
          law: {
            text: billNumberName(bill.form.kind, bill.number, words),
            sourceRecordIds: [bill.id],
          },
        }),
      ];
    });
}

/**
 * The key a row's `oncePer` names: one fact's text, or several facts' joined
 * ("other+office"), a fact the record lacks counting as empty. A moment with
 * none of them is not held to once.
 */
function onceKey(oncePer: string, facts: Facts): string | undefined {
  const texts = oncePer.split("+").map((name) => facts[name]?.text);
  return texts.some((text) => text !== undefined)
    ? texts.map((text) => text ?? "").join("|")
    : undefined;
}

/** What composeJournal reads besides the person: the page's last day, its words, who holds which office. */
export interface JournalOptions {
  through?: IsoDate;
  /** The words the English engine writes it with; the mined bank's by default. */
  words?: JournalWords;
  /** Who holds which office now; the offices engine's serving terms by default. */
  officeOf?: (personId: PersonId) => Fact | undefined;
}

export function composeJournal(
  core: Readonly<CoreState>,
  director: Director,
  personId: PersonId,
  options: JournalOptions = {},
): JournalChapter[] {
  return journalTold(core, director, personId, options).chapters;
}

/**
 * The outline planner's inputs for the sentences that opened the Journal's
 * chapters (`chapterOpenTelling`), one per chapter the planner told, in
 * order: what the sameness gate measures the row by
 * (scripts/sameness/record-journal-chapter-inputs.mts).
 */
export function journalChapterOpeners(
  core: Readonly<CoreState>,
  director: Director,
  personId: PersonId,
  options: JournalOptions = {},
): TellingInput[] {
  return journalTold(core, director, personId, options).openers;
}

function journalTold(
  core: Readonly<CoreState>,
  director: Director,
  personId: PersonId,
  options: JournalOptions,
): { chapters: JournalChapter[]; openers: TellingInput[] } {
  const words = options.words;
  const rows = journalRows(words);
  const person = core.people.get(personId);
  const book = director.ledger.people.get(personId);
  if (!person || !book) return { chapters: [], openers: [] };
  const kin = familyFactsOf(person);
  const named = new Set<PersonId>();
  // Whose moment it is, when it is someone else's: a relative first, then
  // someone the person knows, else the first on record. A moment's people
  // are kept sorted by id, so a rival a relative lost to can come first
  // (Wayne Heights, Pennsylvania, seed je-2: "a stranger won" for a
  // daughter's lost race, which no line could tell).
  const subjectOf = (moment: {
    counterpartIds: readonly PersonId[];
  }): PersonId | undefined =>
    moment.counterpartIds.find((id) => kin.has(id)) ??
    moment.counterpartIds.find((id) => person.knownIds.has(id)) ??
    moment.counterpartIds[zero];

  const made = madeWith(core, personId);
  const factsById = new Map(made.map((f) => [f.id, f]));

  // How the person refers to someone: a relative by relation, anyone else by
  // name, and only someone whose name they know.
  const other = (id: PersonId): Fact | undefined => {
    const row = core.people.get(id);
    if (!row) return undefined;
    const relation = kin.get(id);
    if (relation) {
      const text = relationPhrase(
        relation.relation,
        row.looks?.gender ?? "other",
        "journal",
        words,
      );
      if (text) {
        // Two relatives with one relation (two daughters, a father and a
        // stepfather both "my father") are each named: "my father Ray", "my
        // father Matthew" (batch 11: "My daughter was born." twice in one
        // chapter; Nov 11: "My father went to work somewhere new." twice).
        const shared = [...kin].some(([otherId, fact]) => {
          if (otherId === id) return false;
          const twin = core.people.get(otherId as PersonId);
          return (
            !!twin &&
            relationPhrase(
              fact.relation,
              twin.looks?.gender ?? "other",
              "journal",
              words,
            ) === text
          );
        });
        return shared
          ? {
              text: `${text} ${row.givenName}`,
              sourceRecordIds: [relation.factId, id],
            }
          : { text, sourceRecordIds: [relation.factId] };
      }
    }
    const known = person.knownIdSources?.[id];
    if (!person.knownIds.has(id)) return undefined;
    const first = !named.has(id);
    named.add(id);
    return {
      text: first ? `${row.givenName} ${row.familyName}` : row.givenName,
      sourceRecordIds: [known?.sourceFactId ?? id],
    };
  };
  const employerOf = (jobId: string | undefined) => {
    const job = jobId ? core.jobs.get(jobId) : undefined;
    return (job && employerName(core, job.organizationId, job.id)) ?? null;
  };
  const placeName = (placeId: string | undefined) => {
    const text = placeLabel(placeId);
    return text ? { text, sourceRecordIds: [placeId!] } : null;
  };
  // Where a record happened, from the record itself: the log's row of play,
  // or the simulated past's. Read once, the first time a chapter is titled.
  let placesOfPast: Map<string, string> | undefined;
  const placeOfRecord = (recordId: string): string | undefined => {
    const played = core.durableLog.get(recordId)?.placeId;
    if (played) return played;
    placesOfPast ??= new Map(
      historyOf(
        core as CoreState,
        { person: personId },
        { from: "past" },
      ).flatMap((event) =>
        event.placeId ? [[event.id, event.placeId] as const] : [],
      ),
    );
    return placesOfPast.get(recordId);
  };

  // The run's work records before the start: each names its own employer.
  const pastWorkIds = new Set(
    pastOf(core, personId, [PAST_WORK_SPELL, PAST_WORK_OUT]).map(
      (row) => row.id,
    ),
  );
  /** The recorded facts a moment can be told with. */
  const baseFactsFor = (moment: JournalMoment): Facts | null => {
    const facts: Facts = { ...moment.actFacts };
    const fact = moment.causeFactId
      ? factsById.get(moment.causeFactId)
      : undefined;
    // A school the person started, named from the school's own record.
    if (moment.causeKind === SCHOOL_STARTED && !facts.school) {
      const school = schoolsAttended(core, personId).find(
        (row) => row.recordId === moment.causeFactId,
      );
      if (school?.name)
        facts.school = {
          text: properName(school.name),
          sourceRecordIds: [school.recordId, school.schoolId],
        };
    }
    // The school year's end, from the school engine's result: a diploma or
    // none, and the school they finished at (one line for the record, though
    // the last day and the day after are both moments of it).
    if (moment.causeKind === SCHOOL_FINISHED) {
      const result = schoolResult(core, moment.causeId);
      if (!result) return null;
      // Whether they graduated is the line's stage (the row's stageFact).
      facts.passed = {
        text: String(result.passed),
        sourceRecordIds: [moment.causeId],
      };
      facts.finished = {
        text: moment.causeId,
        sourceRecordIds: [moment.causeId],
      };
      const school = schoolsAttended(core, personId).find(
        (row) => row.schoolId === result.schoolId,
      );
      if (school?.name)
        facts.school = {
          text: properName(school.name),
          sourceRecordIds: [moment.causeId, school.schoolId],
        };
    }
    // A relative's letters, told a season at a time (the row's oncePer is
    // the relative and the season): the first from them as a letter, and
    // each later season as one line that sums up that season's letters
    // without counting them (journal-writer, rule 3: "Repeated things are
    // summarized, never counted"; Tice, Florida, seed 1751af4b: eight
    // letters in ten months and no line of them; Deerfield, Massachusetts,
    // seed jy-1751: one line in March, then nothing until October).
    if (moment.causeKind === KIN_LETTER) {
      const from = moment.counterpartIds.join(",");
      const through = options.through ?? core.date;
      // One season table for every place (SG-DIRECTOR-journal-seasons-one-table).
      const seasons = (words ?? JOURNAL_WORDS).seasonWords ?? [];
      // The season a day falls in, by its month's word; a season that runs
      // over the new year (December into January) is the next year's.
      const seasonOf = (date: string) => {
        const [yearText, monthText] = date.split("-");
        const month = Number(monthText);
        const year =
          Number(yearText) +
          (month === seasons.length && seasons.at(-one) === seasons[zero]
            ? one
            : zero);
        return { word: seasons[month - one], key: `${year}` };
      };
      const season = seasonOf(moment.date);
      const letters = book.moments.filter(
        (letter) =>
          letter.causeKind === KIN_LETTER &&
          letter.date <= through &&
          letter.counterpartIds.join(",") === from,
      );
      const first = !letters.some((letter) => letter.date < moment.date);
      const thisSeason = letters.filter((letter) => {
        const other = seasonOf(letter.date);
        return other.word === season.word && other.key === season.key;
      });
      if (season.word) {
        facts.season = {
          text: season.word,
          sourceRecordIds: [moment.causeId],
        };
        facts["season-of"] = {
          text: `${season.word} ${season.key}`,
          sourceRecordIds: [moment.causeId],
        };
      }
      // A season still running when the Journal is read is not yet a
      // season of letters, however many have come.
      const now = seasonOf(through);
      const running = now.word === season.word && now.key === season.key;
      facts.kept = {
        text: first
          ? "first"
          : thisSeason.length > one && !running
            ? "through"
            : "again",
        sourceRecordIds: first
          ? [moment.causeId]
          : thisSeason.map((letter) => letter.causeId),
      };
    }
    if (moment.causeKind === "work:opening") {
      const employer = employerOf(person.jobId);
      if (employer) facts.employer = employer;
    }
    // A job of the run before the start names its own employer; a spell with
    // none on record (work in another place before a move) names none.
    if (
      moment.causeKind.startsWith("job-") &&
      !facts.employer &&
      !pastWorkIds.has(moment.causeId)
    ) {
      const job =
        core.jobs.get(moment.causeId) ??
        [...core.jobs.values()].find(
          (row) =>
            row.personId === personId &&
            (row.endsAt === moment.date || row.id === person.jobId),
        );
      const employer = employerOf(job?.id);
      if (employer) facts.employer = employer;
    }
    if (moment.causeKind === "moved") {
      const place = placeName(person.placeId);
      if (place) facts.place = place;
    }
    // How old they were on the day, from the birth record they stand on.
    const ageThen = (born: string, recordId: string): Fact => ({
      text: String(ageOnDate(makeIsoDate(born), makeIsoDate(moment.date))),
      sourceRecordIds: [recordId],
    });
    // A move into the county: where they came from, and the children born
    // before it, who came with them (the moves engine holds a mover back for
    // children at home).
    if (moment.causeKind === "moved") {
      const move = pastOf(core, personId, [PERSON_MOVED_IN]).find(
        (entry) => entry.id === moment.causeId,
      );
      const from = placeLabel(String(move?.facts.fromPlaceId ?? ""));
      // Only a place that is not the one they moved to (a county and its
      // seat are one answer).
      if (
        move &&
        from &&
        !(placeName(person.placeId)?.text ?? "").endsWith(from)
      )
        facts["moved-from"] = { text: from, sourceRecordIds: [move.id] };
      // Who came is what the move's own record says (the moves engine names
      // the children at home that day, in its people or its `childIds`), not
      // every child born before it: a grown child living elsewhere stayed.
      const cameWith = new Set<string>([
        ...(move?.personIds ?? []),
        ...String(move?.facts.childIds ?? "")
          .split(" ")
          .filter(Boolean),
      ]);
      const children = made.flatMap((entry) => {
        const child =
          entry.kind === "family:child" &&
          entry.date < moment.date &&
          cameWith.has(String(entry.facts?.otherPersonId))
            ? core.people.get(entry.facts?.otherPersonId as PersonId)
            : undefined;
        const relation = child ? kin.get(child.id) : undefined;
        const phrase =
          child && relation
            ? relationPhrase(
                relation.relation,
                child.looks?.gender ?? "other",
                "journal",
                words,
              )
            : undefined;
        return child && phrase
          ? [
              {
                text: `${phrase} ${child.givenName}`,
                phrase,
                name: child.givenName,
                id: child.id,
                fact: entry.id,
              },
            ]
          : [];
      });
      if (children.length)
        facts["moved-with"] = {
          text:
            new Set(children.map((child) => child.phrase)).size === one
              ? `${children[zero]!.phrase}${children.length > one ? "s" : ""} ${listOf(children.map((child) => child.name))}`
              : listOf(children.map((child) => child.text)),
          sourceRecordIds: children.flatMap((child) => [child.fact, child.id]),
        };
      facts["age-then"] = ageThen(person.birthDate, person.id);
    }
    // A child born to them: how old they were, and whether the first.
    if (moment.causeKind === "family:child") {
      facts["age-then"] = ageThen(person.birthDate, person.id);
      const earlier = made.some(
        (entry) => entry.kind === "family:child" && entry.date < moment.date,
      );
      if (!earlier)
        facts.firstborn = {
          text:
            core.people.get(
              made.find((entry) => entry.id === moment.causeFactId)?.facts
                ?.otherPersonId as PersonId,
            )?.givenName ?? "yes",
          sourceRecordIds: [moment.causeFactId ?? moment.causeId],
        };
    }
    // A partnership: how long they have been together, to the day told.
    if (moment.causeKind === "household:partners-met") {
      const days = daysBetween(
        makeIsoDate(moment.date),
        makeIsoDate(core.date),
      );
      if (days > zero)
        facts.together = {
          text: spanSaid(days),
          sourceRecordIds: [moment.causeId],
        };
    }
    // A death in the family: how old they were, and whether it followed an illness the record names.
    if (moment.causeKind === "event:life.death") {
      const deadId = subjectOf(moment);
      const dead = deadId ? core.people.get(deadId) : undefined;
      if (dead) facts["death-age"] = ageThen(dead.birthDate, dead.id);
      if (
        core.durableLog
          .get(moment.causeId)
          ?.topic?.startsWith("health:serious-illness")
      )
        facts["after-illness"] = {
          text: "seriously ill",
          sourceRecordIds: [moment.causeId],
        };
    }
    // A school year's end: how long they had been at the school.
    if (moment.causeKind === SCHOOL_FINISHED) {
      const result = schoolResult(core, moment.causeId);
      const attended = schoolsAttended(core, personId).find(
        (entry) => entry.schoolId === result?.schoolId,
      );
      if (attended && attended.date < moment.date) {
        facts["school-for"] = {
          text: spanSaid(
            daysBetween(makeIsoDate(attended.date), makeIsoDate(moment.date)),
          ),
          sourceRecordIds: [attended.recordId, moment.causeId],
        };
        facts["age-then"] = ageThen(person.birthDate, person.id);
      }
    }
    // An age of 0 is never said ("I was 0 when we moved"): the fact is left
    // out, so the lines that need it don't play.
    if (facts["age-then"]?.text === "0") delete facts["age-then"];
    const row = rows.find((entry) =>
      moment.causeKind.startsWith(entry.kindPrefix),
    );
    const logged = core.durableLog.get(moment.causeId);
    for (const [key, spec] of Object.entries(row?.eventFacts ?? {})) {
      // How far a count fell ("before" an official's answer to the count
      // after it), told only where it fell, citing the records that moved it.
      if (spec.format === "drop") {
        const fell =
          Number(logged?.facts?.[spec.fact]) -
          Number(logged?.facts?.[spec.less ?? ""]);
        if (fell > zero)
          facts[key] = {
            text: fell.toLocaleString("en-US"),
            sourceRecordIds: [
              moment.causeId,
              ...String(logged?.facts?.[spec.cites ?? ""] ?? "")
                .split(" ")
                .filter(Boolean),
            ],
          };
        continue;
      }
      // A law is named from the bill that enacted it, citing both.
      const law =
        spec.format === "lawName"
          ? lawName(core, logged?.facts?.[spec.fact])
          : undefined;
      // A law no bill enacted is told by what it is about.
      if (spec.format === "lawName" && !law) {
        const about = lawTopic(core, logged?.facts?.[spec.fact]);
        if (!about) return null;
        facts.topic = {
          text: about.text,
          sourceRecordIds: [moment.causeId, ...about.recordIds],
        };
        continue;
      }
      // An organization the event is about is named from its own record.
      const value =
        spec.format === "organization"
          ? (() => {
              const org = core.organizations.get(logged?.topic ?? "");
              return org ? organizationName(org) : undefined;
            })()
          : spec.format === "billName" || spec.format === "billNumberAndName"
            ? billName(
                core,
                logged?.facts?.[spec.fact],
                spec.format === "billNumberAndName",
              )
            : spec.format === "lawName"
              ? law?.text
              : logged?.facts?.[spec.fact];
      // A fact the row marks optional leaves its lines out when the record
      // lacks it; any other missing fact leaves the moment untold.
      if (value === undefined) {
        if ("optional" in spec && spec.optional) continue;
        return null;
      }
      facts[key] = {
        text:
          spec.format === "money"
            ? new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
              }).format(Number(value) / P.minorPerDollar)
            : spec.format === "count"
              ? Number(value).toLocaleString("en-US")
              : spec.format === "date"
                ? // As people say a date, from the day the line tells:
                  // the year only when it differs.
                  spokenDate(String(value), moment.date)
                : value,
        sourceRecordIds:
          spec.format === "organization"
            ? [moment.causeId, logged!.topic!]
            : [moment.causeId, ...(law?.recordIds ?? [])],
      };
    }
    const hasOwnLine = Boolean(row?.hasOwnLine);
    const toldWithoutOther = Boolean(row?.toldWithoutOther);
    const otherId =
      subjectOf(moment) ??
      (moment.causeKind === "family:child"
        ? fact?.facts?.otherPersonId
        : undefined);
    if (otherId) {
      const said = other(otherId);
      // One's own race is told without a rival the person never knew by
      // name: its own lines say only how it went.
      if (!said)
        return moment.selfNamed && (hasOwnLine || toldWithoutOther)
          ? facts
          : null;
      const row = core.people.get(otherId);
      // A child is born with a name: "My daughter Jane was born." (owner,
      // Oct 15). A second child already said by name keeps it alone.
      facts.other =
        moment.causeKind === "family:child" &&
        row &&
        !said.text.endsWith(row.givenName)
          ? {
              text: `${said.text} ${row.givenName}`,
              sourceRecordIds: [...said.sourceRecordIds, otherId],
            }
          : said;
      // Their recorded gender picks the possessive, as it picks "father".
      facts.their = {
        text: possessivePronoun(row?.looks?.gender ?? "other", words),
        sourceRecordIds: said.sourceRecordIds,
      };
      if (row) {
        facts.name = {
          text: row.givenName,
          sourceRecordIds: said.sourceRecordIds,
        };
        // A relative with their name, so a line carries its subject ("My
        // daughter Jane was born."; owner, Oct 15, evening).
        // With the name said, two daughters are each "my daughter ...".
        const relation = kin.get(otherId);
        const phrase = relation
          ? relationPhrase(
              relation.relation,
              row.looks?.gender ?? "other",
              "journal",
              words,
            )
          : undefined;
        facts.named =
          relation && phrase
            ? {
                text: `${phrase} ${row.givenName}`,
                sourceRecordIds: [relation.factId, otherId],
              }
            : said;
      }
    }
    // Several relatives of one story ("my brothers Daniel and George") are
    // named together, each by their recorded relation and given name.
    if (moment.counterpartIds.length > one && facts.named) {
      const members = moment.counterpartIds.flatMap((id) => {
        const row = core.people.get(id);
        const relation = kin.get(id);
        const phrase =
          row && relation
            ? relationPhrase(
                relation.relation,
                row.looks?.gender ?? "other",
                "journal",
                words,
              )
            : undefined;
        return row && relation && phrase
          ? [{ phrase, name: row.givenName, factId: relation.factId, id }]
          : [];
      });
      const phrases = new Set(members.map((member) => member.phrase));
      const names = members.map((member) => member.name);
      facts.named = {
        text:
          phrases.size === one
            ? `${members[zero]!.phrase}s ${listOf(names)}`
            : listOf(members.map((m) => `${m.phrase} ${m.name}`)),
        sourceRecordIds: members.flatMap((m) => [m.factId, m.id]),
      };
    }
    return facts;
  };

  // An entry is told looking back (owner, Nov 24, page 1): beside the facts of
  // its own day it carries what the person's later records say, with their
  // ids, as of the page's last day (journal-later.ts).
  const laterOf = laterRecordsOf(core, personId, options.through ?? core.date);
  const factsFor = (moment: JournalMoment): Facts | null => {
    const own = baseFactsFor(moment);
    return own ? { ...laterOf(moment.date), ...own } : own;
  };

  // Each line is the English engine's: the director says which line it is,
  // what the records give it and the stage they put it in.
  const render = (
    move: JournalMove,
    facts: Facts,
    momentKey: string,
    sourceIds: readonly string[],
    stage?: string,
  ) =>
    wordJournalLine({
      seed: core.seed,
      personId,
      move,
      facts,
      momentKey,
      sourceIds,
      ...(stage !== undefined ? { stage } : {}),
      ...(words ? { words } : {}),
    });

  // The stage a line is worded in: the record's own fact (a vote's yes or
  // no, a petition's outcome), marked where the moment holds the row's mark
  // (a count the official's answer lowered: "on-ballot:moved").
  const stageOf = (
    row: (typeof rows)[number],
    moment: JournalMoment,
    facts: Facts,
  ): string | undefined => {
    const logged = core.durableLog.get(moment.causeId)?.facts;
    // A record the log does not keep (a school's result) gives its stage
    // through the moment's own facts.
    const stage = row.stageFact
      ? (logged?.[row.stageFact] ?? facts[row.stageFact]?.text)
      : undefined;
    if (stage !== undefined && row.stageMark && facts[row.stageMark.fact])
      return `${stage}:${row.stageMark.mark}`;
    // The one the record names in a fact (the executive who signed) tells
    // it in their own words, apart from the others it names (the sponsor).
    return stage !== undefined &&
      row.stageSelf &&
      logged?.[row.stageSelf.fact] === personId
      ? `${stage}:${row.stageSelf.mark}`
      : stage;
  };

  const through = options.through ?? core.date;
  // Moments of one day are told in the order the rows give: where the family
  // came from, then who raised the person, then their brothers and sisters.
  // A moment ranks with the most general row it matches, so the kinds of one
  // story ("household:livelihood", ":since", ":moved") keep their own order.
  const rank = (moment: JournalMoment) => {
    let at = -one;
    for (const [index, entry] of rows.entries())
      if (
        moment.causeKind.startsWith(entry.kindPrefix) &&
        (at < zero || entry.kindPrefix.length < rows[at]!.kindPrefix.length)
      )
        at = index;
    return at < zero ? rows.length : at;
  };
  const moments: JournalMoment[] = [
    // A race is the person's own when its record names them as a candidate,
    // whoever else the moment is with (Storrs, Connecticut, replay
    // storrs-1: a father who walked doors was told as the one who lost).
    ...book.moments.map((moment) =>
      !moment.selfNamed &&
      rows.some(
        (row) => row.hasOwnLine && moment.causeKind.startsWith(row.kindPrefix),
      ) &&
      core.durableLog.get(moment.causeId)?.personIds.includes(personId)
        ? { ...moment, selfNamed: true as const }
        : moment,
    ),
    ...officeActMoments(
      core,
      personId,
      words,
      new Set(
        book.moments
          .filter((moment) => moment.causeKind === "event:office.voted")
          .map((moment) =>
            String(core.durableLog.get(moment.causeId)?.facts?.billId ?? ""),
          ),
      ),
    ),
    ...withWhatMattered(core, personId, [
      ...sceneEndingMoments(core, book, personId),
      ...householdMoments(core, person),
      ...pastWorkMoments(core, person),
      ...comingOfAgeMoments(core, person),
      ...schoolFinishedMoments(core, person),
    ]),
  ]
    .filter((moment) => moment.date <= through)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        rank(a) - rank(b) ||
        a.id.localeCompare(b.id),
    );
  const rowOf = (moment: JournalMoment) =>
    rows.find((entry) => moment.causeKind.startsWith(entry.kindPrefix));
  const turnOf = (
    row: { turn?: boolean; turnFor?: "self" | "self-or-kin" },
    moment: JournalMoment,
  ) =>
    !!row.turn &&
    (row.turnFor === undefined ||
      moment.selfNamed === true ||
      (row.turnFor === "self-or-kin" &&
        moment.counterpartIds.some((id) => kin.has(id))));
  const ageAt = (date: IsoDate) =>
    ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(date));
  const interrupt =
    DEFAULT_DIRECTOR_DATA.parameters.directorInterruptImpact!.value;
  const monthSpan =
    core.data.parameters.yearSpanDays!.value / (P.two * P.two * P.two);

  const chapters: JournalChapter[] = [];
  // The planner's inputs for the sentences that opened a chapter.
  const openers: TellingInput[] = [];
  // Where life happened (a school, a job): never a chapter or an entry, only
  // where the person knew someone who matters later.
  const employerIds: string[] = [];
  let chapter: (typeof chapters)[number] | undefined;
  // The chapter a race's turn opened, by contest record id: the race's result
  // is told there, never under whatever chapter another person's race (a
  // relative's, on the same day) opened last.
  const chapterOfContest = new Map<string, (typeof chapters)[number]>();
  let chapterKind: string | undefined;
  // The town the first chapter is titled by when no record names where it
  // was lived (born elsewhere, the birthplace not on record).
  let rootsTitledBy: Facts[string] | undefined;
  const toldOnce = new Set<string>();
  const beatEntries = new Map<string, JournalLine>();
  // The wordings a run's row has told each person in (row.wordOnce).
  const wordings = new Map<string, Set<string>>();
  // What each beat has told already, by its facts: the same parent going to
  // the same employer is told once.
  const beatTold = new Map<string, Set<string>>();
  // Each told line's facts, and the lines an age frame already opens, for
  // the words that join a line to the one before it.
  const lineFacts = new Map<string, Facts>();
  const framed = new Set<string>();
  // Every moment of the person's so far, told or not, and those a later
  // entry has already revised.
  const momentsById = new Map(moments.map((moment) => [moment.id, moment]));
  const revisedAlready = new Set<string>();
  // How each closing line (a hard time, a look-back) ends, its last two
  // words, so none is said twice in one journal.
  const closedWith = new Set<string>();
  const open = (key: string, title: string, date: IsoDate) => {
    chapter = {
      key,
      title,
      from: date,
      through: date,
      lines: [],
    };
    chapters.push(chapter);
  };
  const stories = moments.filter(
    (moment) => rowOf(moment)?.entry !== "setting",
  );
  let wonBefore = false;
  let lostBefore = false;
  // The events that name the person among their own people (a household
  // move), by kind and date, with how many people each names.
  const selfNamed = (moment: JournalMoment) =>
    rowOf(moment)?.selfWhenNamed && moment.selfNamed
      ? moment.counterpartIds.length + one
      : undefined;
  const ownEvents = new Map<string, number>();
  for (const moment of moments) {
    const selfCount = selfNamed(moment);
    if (selfCount)
      ownEvents.set(`${rowOf(moment)!.kindPrefix}|${moment.date}`, selfCount);
  }
  // Only a line that can be written tells the event (a destination with no
  // place name leaves the event's own line to tell the move).
  const toldSameDay = new Set(
    moments.flatMap((moment) => {
      const row = rowOf(moment);
      const key = `${row?.sameDay}|${moment.date}`;
      if (!row?.sameDay || !ownEvents.has(key)) return [];
      const facts = factsFor(moment);
      const told =
        facts &&
        render(
          { part: "check", kindPrefix: row.kindPrefix },
          facts,
          moment.id,
          [moment.causeId],
        );
      return told ? [key] : [];
    }),
  );

  for (const moment of moments) {
    const row = rowOf(moment);
    if (!row) continue;
    const selfCount = selfNamed(moment);
    // The person's own event already told by the line of its day.
    if (selfCount && toldSameDay.has(`${row.kindPrefix}|${moment.date}`))
      continue;
    const facts = factsFor(moment);
    if (!facts) continue;
    // A row told once per a fact, or per several joined by "+" (a volunteer's
    // evenings in one race, "other+office"), holds that key once a line of it
    // is told: a moment that finds no line leaves it for the next (Tice,
    // Florida, seed 1751af4b: the school year's last day had no line and
    // kept the next day's graduation untold; Tumalo, Oregon, seed road-1:
    // "a volunteer knocked on 37 doors" told nine times in one race).
    const key = row.oncePer ? onceKey(row.oncePer, facts) : undefined;
    const once = key === undefined ? undefined : `${row.kindPrefix}|${key}`;
    if (once !== undefined && toldOnce.has(once)) continue;
    const sourceIds = [moment.causeId];
    // A setting is where life happened, not something that happened: it
    // neither opens a chapter nor titles one.
    if (row.entry === "setting") {
      if (once !== undefined) toldOnce.add(once);
      const employer = facts.employer?.sourceRecordIds.at(-one);
      if (employer) employerIds.push(employer);
      continue;
    }
    // A turn opens a chapter titled by its record (a race, a child), unless
    // the chapter began with the same kind of turn.
    // A turn of the same kind about someone else opens its own chapter: a
    // daughter's birth is never told under "My son".
    // Whose moment opens a chapter, by the row: another person's oath or race
    // is a line in the chapter one is living, and a stranger's birth or death
    // is no chapter of this life (lane 3, path 9: no chapter titled after
    // someone else).
    // A turn is titled by its record ("My son", "Ordinance 2025-4"); a title
    // that would be a bare person's name (a relative whose relation has no
    // word to say them by) is no chapter of this life: it is told inside the
    // chapter being lived (lane 3, path 9: no chapter titled after someone
    // else).
    const titledByName = (): boolean => {
      const text = render(
        { part: "title", kindPrefix: row.kindPrefix },
        facts,
        `${moment.id}:title`,
        sourceIds,
      )?.text;
      return (
        !!text &&
        moment.counterpartIds.some((other) => {
          const row = core.people.get(other);
          return (
            !!row &&
            (text === row.givenName ||
              text === `${row.givenName} ${row.familyName}`)
          );
        })
      );
    };
    const turn = turnOf(row, moment) && !titledByName();
    const ownTitle =
      turn && chapterKind === row.kindPrefix
        ? render(
            { part: "title", kindPrefix: row.kindPrefix },
            facts,
            `${moment.id}:title`,
            sourceIds,
          )
        : null;
    if (
      !chapter ||
      (turn && chapterKind !== row.kindPrefix) ||
      (ownTitle && ownTitle.text !== chapter.title)
    ) {
      chapterKind = turn ? row.kindPrefix : undefined;
      // The chapter is titled by where its own first record happened (a
      // birth in Haskins opens "Haskins"), and by where they live now only
      // when that record names no place.
      const place =
        placeName(placeOfRecord(moment.causeId)) ?? placeName(person.placeId);
      if (!chapters.length && !ownTitle && !facts.place && place)
        rootsTitledBy = place;
      const title =
        ownTitle ??
        render(
          { part: "title", kindPrefix: row.kindPrefix },
          facts,
          `${moment.id}:title`,
          sourceIds,
        ) ??
        render(
          { part: "first-title" },
          // The chapter is titled by where its stretch of life was lived:
          // the moment's own place where it names one (where they were
          // born), else where they live now (CTO, Nov 24: two chapters both
          // named for the town, the first opening on another).
          place ? { place, ...facts } : facts,
          `${moment.id}:title`,
          sourceIds,
        );
      open(moment.id, title?.text ?? "", moment.date);
    }
    const contestId = core.durableLog.get(moment.causeId)?.facts?.contestId;
    if (typeof contestId === "string" && turn)
      chapterOfContest.set(contestId, chapter!);
    const told =
      (typeof contestId === "string" && !turn
        ? chapterOfContest.get(contestId)
        : undefined) ?? chapter!;
    // The scene: the event itself, worded for whose it was.
    const own =
      !!selfCount ||
      !!moment.selfNamed ||
      !facts.other ||
      moment.causeKind === "family:child" ||
      // The school year's end is the person's own result, whoever the
      // scene of it was with.
      moment.causeKind === SCHOOL_FINISHED;
    // A move the household made together is "we".
    const age = ageAt(moment.date);
    const young = age < P.votingAge;
    // A child's own move is the household's: the moves engine moves a
    // household and holds a mover back for the children at home, so a child
    // never moves alone. The player's own ledger holds only their own move,
    // so the same-day count never sees the others (W3, Nov 24: no drawn
    // opener held a household move).
    const together =
      (own && young && moment.causeKind === "moved") ||
      (selfCount ??
        (row.sameDay
          ? ownEvents.get(`${row.sameDay}|${moment.date}`)
          : undefined) ??
        one) > one;
    let event: ReturnType<typeof render> = null;
    if (row.hasOwnLine && own) {
      const won = facts.winner?.text === personId;
      const stage = `${won ? "won" : "lost"}:${raceMargin(core, moment.causeId)}`;
      // Losing a first race is the start of a story, not its end.
      const first = !won && !wonBefore && !lostBefore;
      event =
        (first
          ? render(
              { part: "memoir", field: "lost" },
              facts,
              `${moment.id}:first`,
              sourceIds,
            )
          : null) ??
        render(
          { part: "race", kindPrefix: row.kindPrefix },
          facts,
          moment.id,
          sourceIds,
          stage,
        );
      if (won) wonBefore = true;
      else lostBefore = true;
    } else if (row.kindPrefix === "event:candidate-filed" && own)
      // Running begins with deciding to.
      event =
        render(
          { part: "memoir", field: "decided" },
          facts,
          moment.id,
          sourceIds,
        ) ??
        render(
          { part: "line", kindPrefix: row.kindPrefix, whose: "own" },
          facts,
          moment.id,
          sourceIds,
        );
    else {
      const wordedFor = row.wordOnce
        ? `${row.kindPrefix}|${subjectOf(moment) ?? ""}`
        : undefined;
      // A run's first told line is told as its start, though it began
      // before the Journal does (Tumalo, Oregon, seed road-1: "My
      // grandmother wrote again in the winter." with no letter before it).
      if (
        wordedFor !== undefined &&
        row.firstToldStage &&
        row.stageFact &&
        facts[row.stageFact] &&
        !wordings.has(wordedFor)
      )
        facts[row.stageFact] = {
          text: row.firstToldStage,
          sourceRecordIds: [moment.causeId],
        };
      // The sentence that opens a chapter is told by the one outline planner
      // (journal-chapter-open.ts) where its row tells the moment; where the
      // planner's bank cannot say it, the row composer stands in
      // (SG-WORDS-chapter-opener-awaits-outline).
      const opens = chapter!.key === moment.id;
      const opened: { by?: TellingInput } = {};
      const planned = (key: string) => {
        const input = opens
          ? chapterOpenTelling(
              core,
              personId,
              moment,
              row,
              facts,
              { own, together, young, named: !!facts.other },
              key,
            )
          : null;
        delete opened.by;
        if (!input) return null;
        const said = tell(input);
        if (!said) {
          // stopgapId: SG-WORDS-chapter-opener-awaits-outline
          markWordsStopgap("SG-WORDS-chapter-opener-awaits-outline");
          return null;
        }
        opened.by = input;
        const text = said.paragraphs.join(" ");
        return {
          text: text.charAt(zero).toUpperCase() + text.slice(one),
          sourceRecordIds: [
            ...new Set(said.sentences.flatMap((row) => row.sourceRecordIds)),
          ] as string[],
        };
      };
      const wordLine = (key: string) =>
        planned(key) ??
        render(
          {
            part: "line",
            kindPrefix: row.kindPrefix,
            whose: own ? "own" : "other",
            together,
            named: !!facts.other,
          },
          facts,
          key,
          sourceIds,
          // Someone else's race is told by the record's result for them; a
          // line worded by an event fact (a vote's yes or no) by that fact.
          !own && row.hasOwnLine
            ? facts.winner?.text === subjectOf(moment)
              ? "won"
              : "lost"
            : stageOf(row, moment, facts),
        );
      event = wordLine(moment.id);
      // Two tellings in one entry never read the same: a sentence the beat
      // has said already takes another wording. A row that sums up a run
      // (a relative's letters, a season at a time) never tells one person
      // in a wording it used for them before, whatever its facts: once its
      // wordings are spent the run has been told (Goochland, Virginia, seed
      // c69da5e842: "My sister kept writing to me all summer." then "... all
      // fall.").
      const said = moment.beat
        ? beatEntries.get(moment.beat)?.text.toLowerCase()
        : undefined;

      const shapeOf = (text: string) =>
        Object.entries(facts).reduce(
          (shape, [key, fact]) =>
            fact.text
              ? shape.split(fact.text.toLowerCase()).join(`{${key}}`)
              : shape,
          text.toLowerCase(),
        );
      const repeats = (text: string) =>
        !!said?.includes(text.toLowerCase()) ||
        (wordedFor !== undefined &&
          !!wordings.get(wordedFor)?.has(shapeOf(text)));
      for (
        let again = one;
        event && repeats(event.text) && again <= rewordings;
        again += one
      )
        event = wordLine(`${moment.id}:again:${again}`);
      if (event && repeats(event.text)) event = null;
      if (event && wordedFor !== undefined)
        wordings.set(
          wordedFor,
          (wordings.get(wordedFor) ?? new Set()).add(shapeOf(event.text)),
        );
      if (event && opened.by) openers.push(opened.by);
    }
    if (!event) continue;
    if (once !== undefined) toldOnce.add(once);
    // The same thing is told once in a beat: the same kind, the same people
    // and the same facts, whenever it happened.
    if (moment.beat) {
      const told = beatTold.get(moment.beat) ?? new Set<string>();
      beatTold.set(moment.beat, told);
      const sign = [
        moment.causeKind,
        moment.counterpartIds.join(","),
        ...Object.entries(facts)
          .filter(([key]) => !TIME_FACTS.has(key))
          .map(([key, fact]) => `${key}=${fact.text}`)
          .sort(),
      ].join("|");
      if (told.has(sign)) continue;
      told.add(sign);
    }
    const parts = [event];
    // When they were young, the age frames it: "When I was 7, my father died."
    // Only what happened around a young person (a death, a move, an
    // illness), as the row says; never a race or their own child's birth.
    // Never "When I was 0": a moment in the first year of life is told
    // without its age (Oakwood, seed d3e8d77bc357f92b, W3 on Nov 24).
    if (young && row.framesAge && age > zero) {
      const frame = render(
        { part: "memoir", field: "whenAge" },
        {
          ...facts,
          age: { text: String(age), sourceRecordIds: [person.id] },
        },
        `${moment.id}:age`,
        sourceIds,
      );
      // A mined opening clause leads into the event.
      if (frame) {
        parts[zero] = framedByAge(frame, event, facts);
        framed.add(moment.id);
      }
    }
    // A death in the family or a lost job is a hard time.
    if (
      (moment.causeKind === "event:life.death" &&
        !!facts.other &&
        kin.has(subjectOf(moment)!)) ||
      ((moment.causeKind === "job-ended" ||
        moment.causeKind === "job-ended:let-go") &&
        own)
    ) {
      // A lost job names the employer it was lost at; a
      // death is told by the lines that follow it (the age, the illness).
      const lostJob =
        moment.causeKind === "job-ended" ||
        moment.causeKind === "job-ended:let-go";
      const hard = render(
        { part: "memoir", field: "hard", closedWith },
        lostJob && facts.employer
          ? { ...facts, "lost-employer": facts.employer }
          : facts,
        `${moment.id}:hard`,
        sourceIds,
      );
      if (hard) {
        closedWith.add(journalClosing(hard));
        parts.push(hard);
      }
    }
    // The event told as a small story: each field the row names follows it,
    // when the record gives the facts that field's sentences name.
    // A field may name alternatives ("a|b|c"): the first that the facts let
    // be worded is told, so one sentence that names two facts is not followed
    // by two that name the same person again.
    // A moment the age framed has said the age: what follows is told
    // without it, so the age is said once ("When I was 15 years old, we moved
    // back to Highland, Kansas." and never "I was 15 that year." after it;
    // Highland, Kansas, seed aa73e37ebdc41b538771fe51249d8514cb45eea4).
    const followFacts = framed.has(moment.id)
      ? Object.fromEntries(
          Object.entries(facts).filter(([key]) => !AGE_FACTS.has(key)),
        )
      : facts;
    for (const named of row.follow ?? []) {
      for (const field of named.split("|")) {
        const told = render(
          { part: "memoir", field: field as MemoirField },
          followFacts,
          `${moment.id}:${field}`,
          sourceIds,
        );
        if (!told) continue;
        parts.push(told);
        break;
      }
    }
    // Looking back: a moment whose weight grew with the people in it, when
    // life went on after it.
    // The consequence is on record: a later story involves the same person.
    const later = stories.some(
      (row) =>
        row.date > moment.date &&
        row.counterpartIds.some((id) => moment.counterpartIds.includes(id)),
    );
    // "That was a turning point" only when the record shows one: a later
    // chapter of another kind opened in this life.
    const turned =
      turn &&
      stories.some((story) => {
        const next = rowOf(story);
        return (
          story.date > moment.date &&
          !!next &&
          turnOf(next, story) &&
          next.kindPrefix !== row.kindPrefix
        );
      });
    // Revised by what came after, as a memoir with hindsight: a moment that
    // weighed little then, told or not ("an uneventful high school chapter
    // gains 'except for one person' twenty years on"), and since grown by the
    // same person coming back, is looked back on in the entry that echoes it.
    // Only when the record shows it: the earlier moment's weight then, against
    // its weight now. Time has passed since: an eighth of a year at least,
    // never the same season's moments revising each other.
    const changed = moment.echoes
      .filter((link) => link.earlierKind === "moment")
      .map((link) => momentsById.get(link.earlierId))
      .filter(
        (earlier): earlier is JournalMoment =>
          !!earlier &&
          !revisedAlready.has(earlier.id) &&
          earlier.impact < interrupt &&
          earlier.hindsight >= interrupt &&
          daysBetween(makeIsoDate(earlier.date), makeIsoDate(moment.date)) >=
            monthSpan &&
          earlier.counterpartIds.includes(subjectOf(moment)!),
      )
      .sort((a, b) => b.hindsight - a.hindsight || a.id.localeCompare(b.id))[
      zero
    ];
    // A look-back that names someone ("Susan mattered more than I knew",
    // "Susan would come back into my life") is about a person met, never a
    // relative one was born to or raised: "My mother took office. Susan
    // mattered more than I knew." named a mother as a stranger.
    const counterpart = subjectOf(moment);
    const relation = counterpart ? kin.get(counterpart)?.relation : undefined;
    const looked =
      relation && !metRelation(relation, words)
        ? Object.fromEntries(
            Object.entries(facts).filter(([key]) => key !== "name"),
          )
        : facts;
    const revision =
      changed && looked.name
        ? render(
            { part: "memoir", field: "revise" },
            looked,
            `${moment.id}:revise`,
            [changed.causeId, moment.causeId],
          )
        : null;
    if (changed && revision) {
      revisedAlready.add(changed.id);
      parts.push(revision);
    }
    if (!revision && later && moment.hindsight >= interrupt) {
      // A look-back is said once: no two end the same way ("at the time").
      const hook = render(
        {
          part: "memoir",
          field: "hook",
          closedWith,
          lookBack: {
            memorableOnly: row.lookBack === "memorable",
            young,
            turned,
          },
        },
        looked,
        `${moment.id}:hook`,
        sourceIds,
      );
      if (hook) {
        closedWith.add(journalClosing(hook));
        parts.push(hook);
      }
    }
    // Another's turn in public life (their filing, their oath, a race they
    // won) is told as what it meant to the person, from their tie: a friend's
    // is the friendship, a rival's is doubt; anyone else's is only the line.
    const governing = row.turnFor === "self" || row.hasOwnLine;
    const theirWin =
      !row.hasOwnLine || facts.winner?.text === subjectOf(moment);
    if (!own && governing && theirWin && parts.length === one && counterpart) {
      const side = tieSide(core, personId, counterpart);
      const meant = side
        ? render(
            {
              part: "memoir",
              field: side.side === "friend" ? "meantFriend" : "meantRival",
            },
            {},
            `${moment.id}:meant`,
            [side.tieId, moment.causeId],
          )
        : null;
      if (meant) parts.push(meant);
    }
    lineFacts.set(moment.id, facts);
    // A line that says its own time ("Today I turned eighteen.") opens on
    // no other.
    if (row.ownTime) framed.add(moment.id);
    // The note on the family's work is one sentence per person, each standing
    // on its own: it never opens on the time since the line before.
    if (moment.beat === "work") framed.add(moment.id);
    const entry = {
      id: moment.id,
      date: moment.date,
      text: journalEntry(parts),
      momentIds: [moment.id],
      sourceRecordIds: [
        ...new Set(parts.flatMap((part) => part.sourceRecordIds)),
      ],
      ...(changed && revision ? { revises: [changed.id] } : {}),
    };
    // A beat of the household's story (where the family came from, who
    // raised the person, what they did for a living) is one memoir entry, its
    // sentences told in the order the records give them.
    const joined = moment.beat ? beatEntries.get(moment.beat) : undefined;
    if (joined) {
      joined.text = `${joined.text} ${entry.text}`;
      joined.momentIds = [...joined.momentIds, moment.id];
      joined.sourceRecordIds = [
        ...new Set([...joined.sourceRecordIds, ...entry.sourceRecordIds]),
      ];
    } else {
      told.lines.push(entry);
      if (moment.beat) beatEntries.set(moment.beat, entry);
    }
    if (moment.date > told.through) told.through = moment.date;
  }

  // Revised as life goes on: a schoolmate or a co-worker who now holds office
  // is remembered in the latest chapter, as the story of that person.
  const offices = options.officeOf ?? officeHolding(core);
  {
    // The employer's and the school's records say who they were; only
    // someone they know by name is remembered.
    const mates = [...person.knownIds]
      .sort()
      .filter((mateId) => offices(mateId))
      .flatMap((mateId) =>
        sharedHistory(core, personId, mateId)
          .filter(
            (row) =>
              row.kind === "schoolmate" ||
              (row.kind === "coworker" && employerIds.includes(row.recordId)),
          )
          .map((row) => ({
            mateId,
            key: `${row.kind}:${row.recordId}:${mateId}`,
            recordId: row.recordId,
            school:
              row.kind === "schoolmate"
                ? (() => {
                    const org = core.organizations.get(row.recordId);
                    return org ? organizationName(org) : undefined;
                  })()
                : undefined,
          })),
      );
    for (const { mateId, key, recordId, school } of mates) {
      const office = offices(mateId);
      const said = other(mateId);
      if (!office || !said) continue;
      const facts: Facts = {
        name: said,
        other: said,
        office: { ...office, text: office.text.toLowerCase() },
        ...(school
          ? {
              school: {
                text: properName(school),
                sourceRecordIds: [recordId],
              },
            }
          : {}),
      };
      const ids = [recordId, ...office.sourceRecordIds];
      const said2 = [
        render(
          { part: "memoir", field: "remember" },
          facts,
          `${key}:remember`,
          ids,
        ),
        render(
          // "He became mayor.": the pronoun follows their recorded gender.
          {
            part: "memoir",
            field: "became",
            gender: core.people.get(mateId)?.looks?.gender,
          },
          facts,
          `${key}:became`,
          ids,
        ),
      ].filter(Boolean) as NonNullable<ReturnType<typeof render>>[];
      // Remembering needs saying who they became; a bare name tells nothing.
      if (!saysOffice(said2, office)) continue;
      // The latest chapter, or the first one when nothing else is told yet,
      // titled as every first chapter is (never by the school).
      if (!chapters.length) {
        const place = placeName(person.placeId);
        const title = render(
          { part: "first-title" },
          place ? { place } : {},
          `${key}:title`,
          ids,
        );
        open(`${key}:remember`, title?.text ?? "", through);
      }
      const row = chapters.at(-one)!;
      row.lines.push({
        id: `${row.key}:remember:${mateId}`,
        date: row.through,
        text: journalEntry(said2),
        momentIds: [],
        sourceRecordIds: [
          ...new Set(said2.flatMap((part) => part.sourceRecordIds)),
        ],
      });
      break;
    }
  }

  // A law or a broad event is told only when the person had a part in it.
  for (const entry of book.backdrop) {
    if (entry.date > through) continue;
    const rule = journalBackdrop(entry.kind, words);
    const event = rule ? core.durableLog.get(entry.sourceId) : undefined;
    const stage = rule ? event?.facts?.[rule.stageFact] : undefined;
    if (!rule || !stage || !event?.personIds.includes(personId)) continue;
    const rendered = render(
      { part: "backdrop", kind: rule.kind },
      {},
      entry.id,
      [entry.sourceId],
      stage,
    );
    const home = [...chapters].reverse().find((row) => row.from <= entry.date);
    if (!rendered || !home) continue;
    home.lines.push({
      id: entry.id,
      date: entry.date,
      text: rendered.text,
      momentIds: [],
      sourceRecordIds: rendered.sourceRecordIds,
    });
    home.lines.sort((a, b) => a.date.localeCompare(b.date));
  }
  // A first chapter titled by the town only for want of a birthplace, where
  // a later chapter is titled by the town too, is titled by where that
  // stretch was lived: the place the move into town came from (pre-grade
  // and the CTO, Nov 24: "Whitmore Village, Hawaii" twice, then "Before
  // Whitmore Village, Hawaii", "a chapter name no person would write").
  // With no such place on record, the two chapters are one.
  const roots = chapters[zero];
  const twin =
    roots && rootsTitledBy
      ? chapters.find((row) => row !== roots && row.title === roots.title)
      : undefined;
  if (roots && twin) {
    const movedIn = pastOf(core, personId, [PERSON_MOVED_IN]).find((entry) =>
      placeLabel(String(entry.facts.fromPlaceId ?? "")),
    );
    const from = movedIn ? placeLabel(String(movedIn.facts.fromPlaceId)) : null;
    const title =
      movedIn && from
        ? render(
            { part: "first-title" },
            { place: { text: from, sourceRecordIds: [movedIn.id] } },
            `${roots.key}:title`,
            [movedIn.id],
          )
        : null;
    if (title) roots.title = title.text;
    else {
      twin.lines.unshift(...roots.lines);
      twin.from = roots.from;
      roots.lines.length = zero;
    }
  }
  // The opening evening, told as one diary entry (journal-evening.ts).
  const evening = eveningChapter(core, director, personId, through);
  if (evening) chapters.push(evening);
  const kept = chapters.filter((row) => row.lines.length > zero);
  // Every moment the entries tell, the ledger's and the history's, so a
  // line whose record the one before caused is joined by that cause.
  linkLines(
    core,
    momentsById,
    kept,
    director.ledger.opening?.date ?? core.startedAt,
  );
  // A line its records say came of the one before opens on that ("Because
  // of that, ..."); one after a month or more, on the time that passed
  // ("Three months later, ..."). Feeling and a short wait need no words.
  for (const line of kept.flatMap((chapter) => chapter.lines)) {
    const link = line.link;
    const facts = lineFacts.get(line.id);
    if (!link || !facts || framed.has(line.id)) continue;
    const span = spanSaid(link.days);
    // A line that already says its season ("... again that fall") has its
    // time: the span before it would be a second time marker in one
    // sentence (Fort Novosel, Alabama: "Three months afterward, I heard from
    // my brother again that fall.").
    const season = facts.season?.text;
    const saysSeason =
      season !== undefined &&
      new RegExp(`\\b${season}\\b`, "i").test(line.text);
    const later = link.by === "time" && span !== spanSaid(zero) && !saysSeason;
    if (link.by !== "cause" && !later) continue;
    const frame = render(
      {
        part: "memoir",
        field: link.by === "cause" ? "joinCause" : "joinLater",
      },
      later ? { span: { text: span, sourceRecordIds: link.recordIds } } : {},
      `${line.id}:join`,
      link.recordIds,
    );
    if (!frame) continue;
    const joined = framedByAge(frame, line, facts);
    line.plain = line.text;
    line.text = joined.text;
    line.sourceRecordIds = joined.sourceRecordIds;
  }
  return { chapters: kept, openers };
}

/** The names a record carries: its own id, its people and its facts' ids. */
function namesOf(core: Readonly<CoreState>, recordId: string): Set<string> {
  const record = core.durableLog.get(recordId as never);
  const names = new Set<string>([recordId]);
  for (const value of Object.values(record?.facts ?? {}))
    if (typeof value === "string" && value.includes(":")) names.add(value);
  return names;
}

/** The person's mood in a moment, by the sign of its channels' sum. */
function moodOf(
  moment: { readonly channels?: Moment["channels"] } | undefined,
): number {
  const sum = (moment?.channels ?? []).reduce(
    (total, row) => total + row.contribution,
    zero,
  );
  return Math.sign(sum);
}

/**
 * Links each line to the line told before it, across chapters, by cause,
 * feeling or time (see JournalLink).
 */
function linkLines(
  core: Readonly<CoreState>,
  moments: ReadonlyMap<
    string,
    {
      readonly echoes: Moment["echoes"];
      readonly channels?: Moment["channels"];
    }
  >,
  chapters: JournalChapter[],
  playBegins: string,
): void {
  let before: JournalLine | undefined;
  for (const line of chapters.flatMap((chapter) => chapter.lines)) {
    // The first line of the life as it is played follows nothing: the line
    // before it is the history before the first day of play (the years before
    // the start, and the days the warm-up ran), a gap the player did not
    // live, and "that" would have nothing the player saw to point at
    // (Portis, Kansas, seed f924381a: "Seventeen years after that, I got a
    // letter from my brother.").
    if (before && !(before.date < playBegins && line.date >= playBegins)) {
      const earlier = before;
      const days = daysBetween(
        makeIsoDate(earlier.date),
        makeIsoDate(line.date),
      );
      // A person or a place both lines name (the player, their town) is
      // who and where, never a cause.
      const theirs = new Map<string, string>();
      for (const id of earlier.sourceRecordIds)
        for (const name of namesOf(core, id))
          if (
            !core.people.has(name as never) &&
            !corePlaceByJurisdictionId(name as never) &&
            !core.households.has(name)
          )
            theirs.set(name, id);
      // Two lines of a working life (both told from the past-work records)
      // are one life, never one causing the other: a hire does not cause the
      // layoff from that job, and a layoff does not cause the next hire. They
      // are joined by the time between them.
      const work = (ids: readonly string[]) =>
        ids.some((id) => id.startsWith(PAST_WORK_PREFIX));
      const letters = (ids: readonly string[]) =>
        ids.some((id) => id.startsWith(KIN_LETTER_RECORD));
      const working =
        work(line.sourceRecordIds) && work(earlier.sourceRecordIds);
      // Two lines of letters are one correspondence: a letter does not
      // cause the next season's, whatever the ledger links (Bradford, New
      // Hampshire, seed jy-1751: "As a result, my uncle wrote to me again
      // that fall"). They are joined by the time between them.
      const writing =
        letters(line.sourceRecordIds) && letters(earlier.sourceRecordIds);
      // A record the line before already cites as its own reason ("when my
      // daughter was born, I left ...") is the same event told twice, never
      // its effect: the later telling joins by time.
      const toldBefore = (name: string) =>
        line.sourceRecordIds.includes(name) &&
        earlier.sourceRecordIds.includes(name);
      const shared =
        working || writing
          ? []
          : line.sourceRecordIds.flatMap((id) =>
              [...namesOf(core, id)]
                .filter((name) => theirs.has(name) && !toldBefore(name))
                .flatMap((name) => [theirs.get(name)!, id]),
            );
      const echoed =
        !writing &&
        line.momentIds.some((id) =>
          moments
            .get(id)
            ?.echoes.some((echo) => earlier.momentIds.includes(echo.earlierId)),
        );
      const mood = moodOf(moments.get(line.momentIds[zero] ?? ""));
      const felt =
        mood !== zero &&
        mood === moodOf(moments.get(earlier.momentIds[zero] ?? ""));
      line.link =
        shared.length || echoed
          ? {
              by: "cause",
              earlierId: earlier.id,
              recordIds: shared.length
                ? [...new Set(shared)]
                : [
                    ...new Set([
                      ...earlier.sourceRecordIds.slice(zero, one),
                      ...line.sourceRecordIds.slice(zero, one),
                    ]),
                  ],
              days,
            }
          : {
              by: felt ? "feeling" : "time",
              earlierId: earlier.id,
              recordIds: [
                ...new Set([
                  ...earlier.sourceRecordIds.slice(zero, one),
                  ...line.sourceRecordIds.slice(zero, one),
                ]),
              ],
              days,
            };
    }
    before = line;
  }
}

/**
 * The office a person holds now, from the offices engine's serving terms,
 * as a fact the journal can name: "{name} became {office}."
 */
function officeHolding(
  core: Readonly<CoreState>,
): (personId: PersonId) => Fact | undefined {
  if (!core.modules.has(OFFICES_MODULE_ID)) return () => undefined;
  const api = coreAPI(core as CoreState);
  const terms = api.moduleState(OFFICES_MODULE_ID).table("terms");
  const offices = api.moduleState(OFFICES_MODULE_ID).table("offices");
  return (personId: PersonId): Fact | undefined => {
    const term = (
      terms.query("byPerson", [personId]) as unknown as {
        id: string;
        officeId: string;
        status: string;
      }[]
    ).find((row) => row.status === "serving");
    const office = term
      ? (offices.get(term.officeId) as unknown as
          { title?: string; seats?: number } | undefined)
      : undefined;
    const said = office ? officePhrase(office) : undefined;
    if (!said) return undefined;
    return { text: said, sourceRecordIds: [term!.id] };
  };
}

/**
 * The look-back when a life ends (owner, Sept 28): each chapter's opening
 * line, in order, from the same records. The death itself is not worded: no
 * mined sentence says it from these records, so it is left out.
 */
export function composeLookBack(
  core: Readonly<CoreState>,
  director: Director,
  personId: PersonId,
  words?: JournalWords,
): JournalLine[] {
  const person = core.people.get(personId);
  if (!person || person.alive) return [];
  const lines = composeJournal(core, director, personId, {
    ...(words ? { words } : {}),
  }).map((chapter) => chapter.lines[zero]!);
  return lines;
}
