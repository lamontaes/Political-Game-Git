/**
 * What a story the press printed during play says, as facts for the English
 * engine. The press keeps the record it printed from (a law taking effect, a
 * vote, a charge); this reads that record and the records it names (the bill,
 * the person, the office, the law in force) and hands the English engine the
 * facts its news banks word. Every fact cites the printed story and the record
 * it came from. A record whose facts can't be said is left unworded here.
 */
import { governmentProperName } from "../core2/government-proper-name";
import { rememberedOf, saidOf } from "../director/address-render";
import billNames from "../../data/english/bill-names.json" with { type: "json" };
import businessBooks from "../core2/data/business-books.json" with { type: "json" };
import type { EntityId } from "../core2/kernel/brands";
import { addDays, makeIsoDate, spokenDate } from "../core2/kernel/dates";
import { partyName } from "../core2/party-sides";
import board from "../core2/data/macro/board.json" with { type: "json" };
import { BUDGETS_MODULE_ID, type BudgetRow } from "../core2/modules/budgets";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
  partyOf,
} from "../core2/modules/elections";
import { HOUSING_MODULE_ID } from "../core2/modules/housing";
import { BUSINESS_MODULE_ID } from "../core2/modules/business";
import { lawChain, lawInForce, stateLawInForce } from "../core2/modules/laws";
import {
  LEGISLATURE_MODULE_ID,
  type BillRow,
  bodyOf,
  chambersOf,
} from "../core2/modules/legislature";
import { MACRO_MODULE_ID } from "../core2/modules/macro";
import {
  federalOffices,
  OFFICES_MODULE_ID,
  stateOffices,
  type TermRow,
  type VacancyRow,
} from "../core2/modules/offices";
import { OFFICE_DAY_MODULE_ID } from "../core2/modules/office-day";
import { officialOf } from "../core2/modules/officials";
import {
  commentOn,
  PRESS_MODULE_ID,
  printedStoryOf,
  type InterviewRow,
  interviewOf,
} from "../core2/modules/press";
import { placeNameSaid, coreStateName } from "../core2/place-lookup";
import { familyFactsOf, SPEECH_MODULE_ID } from "../core2/modules/people";
import { historyOf } from "../core2/past";

/** The fact a person is made with that names where they were born (the people engine's own kind). */
const BIRTHPLACE = "birthplace";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId, PersonState } from "../core2/types";
import {
  billNameFor,
  billNameOf,
  spokenDesignation,
} from "../english/bill-names";
import type { StoryKind } from "../english/english-newscast";
import { joinList } from "../english/bill-names";
import { JOURNAL_WORDS, seatSaid } from "../english/journal-words";
import { raceMemberTitle } from "../director/cause-facts";
import { storyTopicName } from "../english/policy-names";
import { questionAbout, questionPlainWords } from "../english/question-names";
import { reachScopeOf } from "../core2/law-reach/applied";
import {
  causeGroupForm,
  causeGroupName,
  stanceGroupForm,
  stanceGroupAmong,
} from "../english/group-names";
import { areaName } from "../english/area-names";
import { lineName } from "./budget";
import { measureSaid, policyNames } from "./words";
import { placeLabel } from "../director/journal";
import { isOutsideMarket, stateInSentence } from "../director/words";
import { beatenRunnerUp, VOTING_MODULE_ID } from "../core2/modules/voting";
import { lawRowById } from "../core2/modules/laws-reads";

/**
 * The ids of the modules whose tables a story is told from, named here by
 * their string as the world panels do (these engines' files are not this
 * family's to import).
 */
const CRIME_MODULE_ID = "core2-crime-v1";
const SCHOOL_MODULE_ID = "core2-school-days-v1";
const WORLD_METRICS_MODULE_ID = "world-metrics";

/** A printed story as the news engine keeps it. */
export interface PrintedStory {
  readonly id: string;
  readonly kind: string;
  readonly date: string;
  /** What the story is about: a policy question, a person, an organization. */
  readonly topic?: string;
  readonly facts: Readonly<Record<string, unknown>>;
}

type Fact = { text: string; sourceRecordIds: EntityId[] };
type Facts = Record<string, Fact>;
/** What a printed story says: its kind of story, who it is about and its facts. */
export interface PrintedFacts {
  readonly kind: StoryKind;
  readonly speaker: string;
  readonly facts: Facts;
  /** Which of the outlets that printed the same record this story is: each takes its own wordings. */
  readonly turn?: number;
}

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
const dollars = (minor: number, cents = false) => {
  // A paper rounds a large sum: "$228.7 million", never "$228,722,690".
  const whole = Math.abs(minor / 100);
  for (const [size, word] of [
    [1e9, "billion"],
    [1e6, "million"],
  ] as const)
    if (whole >= size)
      return `${minor < 0 ? "-" : ""}$${Math.round((whole / size) * 10) / 10} ${word}`;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(minor / 100);
};
/** A rate as a paper prints it, to a tenth: "4.1%". */
const percent = (value: number) => `${Math.round(value * 10) / 10}%`;
const SMALL = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];
/** A count as a paper prints it: one through nine in words, then "1,250". */
export const count = (value: number) =>
  SMALL[Math.round(value)] ??
  new Intl.NumberFormat("en-US").format(Math.round(value));
const ORDINALS = [
  "zeroth",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
];
/** A place in a count as a paper prints it: "first" through "ninth", then "10th". */
const ordinal = (value: number) =>
  ORDINALS[value] ??
  `${value}${
    value % 100 >= 11 && value % 100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][value % 10] ?? "th")
  }`;
/** A month and year as a paper prints them: "August 2024". */
const monthYear = (iso: string) =>
  `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
/** Whole years from one ISO date to a later one. */
const yearsBetween = (from: string, to: string) =>
  Number(to.slice(0, 4)) -
  Number(from.slice(0, 4)) -
  (to.slice(5) < from.slice(5) ? 1 : 0);
/** The industry each business classification works in, as the books name it. */
const INDUSTRIES = new Map<string, string>(
  businessBooks.classifications.flatMap((row) => {
    const kind = businessBooks.kinds.find((k) => k.id === row.kindId);
    return kind ? [[row.classification, kind.industry] as const] : [];
  }),
);
/** The industry of each kind of business, by the kind's id. */
const KIND_INDUSTRIES = new Map<string, string>(
  businessBooks.kinds.map((kind) => [kind.id, kind.industry]),
);
/** An industry as a sentence says it: "retail trade". */
const industryWords = (industry: string | undefined) =>
  industry && industry !== "All active corporations"
    ? industry.charAt(0).toLowerCase() + industry.slice(1)
    : null;
/**
 * Who fills a vacancy, as the rule names them, in a few words: "governor",
 * "county commission". A long or voting-based answer is left out.
 */
const appointerWords = (appointedBy: string | undefined) => {
  const first = (appointedBy ?? "")
    .replace(/\s*\([^)]*\)/g, "")
    .split(/[;,]/)[0]!
    .replace(/-/g, " ")
    .trim()
    // The lines say the article ("The governor appoints a replacement."):
    // "the special election" printed as "The the special election".
    .replace(/^the\s+/i, "");
  return first && !/voter|elected/i.test(first) && first.split(" ").length <= 8
    ? first
    : null;
};
/**
 * What a law's series is about, as a paper says it: the English engine's
 * subject for the series ("maximum monthly food assistance benefit"),
 * without its article, else the key read as words.
 */
const measureName = (series: string) =>
  // A label kept as "what: for whom" ("State campaign contribution limit:
  // governor") is said as a phrase ("campaign contribution limit for
  // governor"); whose law it is the sentence says (Fable A, Nov 13, rule 15).
  measureSaid(storyTopicName(series)?.replace(/^the /i, "") ?? spaced(series));
/** A record key read as words: "finance-director" and "financeDirector" are "finance director". */
const spaced = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_.]+/g, " ")
    .trim()
    .toLowerCase();
const num = (value: string | undefined) => {
  const parsed = Number(value);
  return value !== undefined && value.trim() !== "" && Number.isFinite(parsed)
    ? parsed
    : undefined;
};
const POLICIES = (
  billNames as unknown as {
    policies: Record<string, { purpose: string; repealPurpose: string }>;
  }
).policies;

let ISSUES: Record<string, string> | undefined;
/** Other states' office titles by office id, by state: read once, never stored in the world. */
const ELSEWHERE = new Map<string, Map<string, string>>();

/** The facts for one printed story, or null when its record can't be said. */
export function printedFacts(
  core: CoreState,
  story: PrintedStory,
): PrintedFacts | null {
  if (story.kind !== "press.printed") return null;
  const sourceId = String(story.facts.sourceRecordId ?? "");
  const source = core.durableLog.get(sourceId as EntityId) as
    | {
        kind: string;
        date?: string;
        personIds: readonly string[];
        facts?: Record<string, string>;
      }
    | undefined;
  // A source the durable log doesn't keep (a public record of a place the
  // player can't see, a module's own record, a dated event) is the kind the
  // press desk printed the story as, where a story of that kind is worded;
  // else it is named by its id: "event:<kind>:…" or "<kind>:…". A birth's id
  // begins with the baby's, so only the desk's own row says it was a birth.
  const printedAs = source
    ? undefined
    : printedStoryOf(coreAPI(core), story.id)?.kind;
  const kind =
    source?.kind ??
    (printedAs && BUILDERS[printedAs]
      ? printedAs
      : sourceId.startsWith("event:")
        ? sourceId.split(":")[1]!
        : sourceId.split(":")[0]!);
  const facts: Record<string, string> = { ...(source?.facts ?? {}) };
  for (const [key, value] of Object.entries(story.facts))
    if (typeof value === "string") facts[key] = value;
  // The day the record happened: its own date, else the one its id ends with.
  const happened =
    source?.date ?? /(\d{4}-\d{2}-\d{2})(?::\d+)*$/.exec(sourceId)?.[1] ?? "";
  const read = new Reader(
    core,
    story,
    sourceId,
    kind,
    // A household event the log doesn't keep (a home bought in a place the
    // player can't see) still names its household as the story's topic: its
    // members are who the story is about.
    source?.personIds ??
      (story.topic ? core.households.get(story.topic as EntityId) : undefined)
        ?.memberIds ??
      [],
    happened,
  );
  const built = BUILDERS[kind]?.(read, facts) ?? null;
  if (!built) return null;
  // What the person told a reporter who asked about this record, or that
  // they declined (press.ts keepComment), by the day the story is read.
  const comment = commentOn(read.api, sourceId);
  if (!comment || comment.date > story.date) return built;
  const who = read.who(comment.personId, "commenter", false);
  if (!who.commenter) return built;
  return {
    ...built,
    facts: {
      ...built.facts,
      ...who,
      ...(comment.quote
        ? { quote: read.fact(comment.quote, comment.replyId) }
        : { declined: read.fact("comment", comment.replyId) }),
    },
  };
}

/** What a builder reads with: names, offices, bills and places, each cited by record. */
class Reader {
  readonly api;
  constructor(
    readonly core: CoreState,
    readonly story: PrintedStory,
    readonly sourceId: string,
    readonly kind: string,
    readonly people: readonly string[],
    /** The day the printed record happened (the story's date is the day it ran). */
    readonly happened: string = "",
  ) {
    this.api = coreAPI(core);
  }
  fact(text: string, ...more: readonly string[]): Fact {
    return {
      text,
      sourceRecordIds: [
        this.story.id,
        ...(this.sourceId ? [this.sourceId] : []),
        ...more.filter(Boolean),
      ] as EntityId[],
    };
  }
  yes(): Fact {
    return this.fact("yes");
  }
  /** The day the record happened, as people say it (the story's own day when the record keeps none). */
  date(): Fact {
    return this.fact(spokenDate(this.happened || this.story.date));
  }
  private table(module: string, name: string) {
    return this.core.modules.has(module)
      ? this.api.moduleState(module).table(name)
      : undefined;
  }
  term(id: string) {
    return this.table(OFFICES_MODULE_ID, "terms")?.get(
      id.replace(/^official:/, ""),
    ) as unknown as
      | {
          officeId: string;
          identity: { givenName: string; familyName: string };
        }
      | undefined;
  }
  /** A bill's recorded floor votes in one chamber: who voted which way. */
  billVotes(
    billId: string | undefined,
    chamber: string | undefined,
  ): readonly { memberId: string; vote: string }[] {
    if (!billId) return [];
    return (
      (this.table(LEGISLATURE_MODULE_ID, "votes")?.query("byBill", [billId]) ??
        []) as unknown as {
        memberId: string;
        vote: string;
        chamber?: string;
      }[]
    ).filter((row) => !chamber || !row.chamber || row.chamber === chamber);
  }
  /** A full person's or a named official's name; null for anyone else. */
  name(id: string | undefined): string | null {
    if (!id) return null;
    const person = this.core.people.get(id as EntityId);
    if (person) return `${person.givenName} ${person.familyName}`;
    const term = this.term(id);
    return term
      ? `${term.identity.givenName} ${term.identity.familyName}`
      : null;
  }
  /** An office's title ("Governor", "Council member"); null when unknown. */
  officeTitle(officeId: string | undefined): string | null {
    if (!officeId) return null;
    const office = this.table(OFFICES_MODULE_ID, "offices")?.get(
      officeId,
    ) as unknown as { title?: string } | undefined;
    return office?.title ?? null;
  }
  /**
   * Another state's office (a U.S. Senate seat from Minnesota), which this
   * world's office table does not keep: its title from that state's own
   * offices, read without creating them, and the state's name.
   */
  officeElsewhere(
    officeId: string | undefined,
  ): { title: string; state: string } | null {
    const jurisdiction = (officeId ?? "").split(":")[1] ?? "";
    const state = this.place(jurisdiction);
    let titles = ELSEWHERE.get(jurisdiction);
    if (!titles) {
      titles = new Map(
        [
          ...federalOffices(jurisdiction, "", this.core.date),
          ...stateOffices(jurisdiction, "", this.core.date),
        ].map((row) => [row.office.id, row.office.title]),
      );
      ELSEWHERE.set(jurisdiction, titles);
    }
    const title = titles.get(officeId ?? "");
    return state && title ? { title, state } : null;
  }
  /** The office a person or official holds: by their term, else their serving term. */
  officeOf(id: string): string | null {
    const term = this.term(id);
    if (term) return this.officeTitle(term.officeId);
    const serving = (
      (this.table(OFFICES_MODULE_ID, "terms")?.query("byPerson", [id]) ??
        []) as unknown as { officeId: string; status: string }[]
    ).find((row) => row.status === "serving");
    return serving ? this.officeTitle(serving.officeId) : null;
  }
  /**
   * The office a person serves in, as a title with its realm ("Massachusetts
   * State Representative"): the title from the office's record and the
   * place it is held for, with the term it is read from.
   */
  officeWithRealm(
    id: string,
  ): { text: string; common: string; recordId: string } | null {
    const term = this.termOf(id);
    const office = term
      ? this.row<{ title?: string; jurisdiction?: string }>(
          OFFICES_MODULE_ID,
          "offices",
          term.officeId,
        )
      : undefined;
    const realm = office?.jurisdiction
      ? (this.place(office.jurisdiction) ??
        placeNameSaid(office.jurisdiction as EntityId))
      : null;
    if (!term || !office?.title) return null;
    // A title said as a common noun: its words lower case, an abbreviation
    // ("U.S.") as written.
    const common = office.title
      .split(" ")
      .map((word) => (/[.]|^[A-Z]{2,}$/.test(word) ? word : word.toLowerCase()))
      .join(" ");
    if (realm) {
      const bare = realm.replace(/^the /, "");
      return {
        text: `${realm} ${office.title}`,
        common: `${/^[AEIOU]/.test(bare) ? "an" : "a"} ${bare} ${common}`,
        recordId: term.id,
      };
    }
    // The nation's offices are held for the whole country.
    return office.jurisdiction === "US"
      ? { text: office.title, common: `the ${common}`, recordId: term.id }
      : null;
  }
  /** One row of a module's table, when that module is in this world. */
  row<T>(module: string, name: string, id: string | undefined): T | undefined {
    return id ? (this.table(module, name)?.get(id) as unknown as T) : undefined;
  }
  /** The rows of a module's table under one index key. */
  query<T>(
    module: string,
    name: string,
    index: string,
    key: readonly string[],
  ): T[] {
    return (this.table(module, name)?.query(index, key) ??
      []) as unknown as T[];
  }
  /** The term a person or named official holds: by the official's id, else the person's serving term. */
  termOf(id: string): TermRow | undefined {
    const term = this.term(id) as unknown as TermRow | undefined;
    if (term) return term;
    return this.query<TermRow>(OFFICES_MODULE_ID, "terms", "byPerson", [
      id,
    ]).find((row) => row.status === "serving");
  }
  /**
   * The state official outside the town's own table (a member of Congress, a
   * governor, a legislator elsewhere): the office the officials engine seats
   * them in, as a title and the state that sent them.
   */
  officialPost(id: string): {
    post: string;
    place: string;
    party: string | null;
    since: string;
  } | null {
    const row = officialOf(this.api, id);
    if (!row) return null;
    const there = this.officeElsewhere(
      `office:${row.stateKey}:${row.officeKind}`,
    );
    return there
      ? {
          post: there.title,
          place: there.state,
          party: row.party,
          since: row.serviceStart,
        }
      : null;
  }
  /** A seat on the central bank's board, as a title, and the year the member was appointed to it. */
  boardPost(personId: string): { office: string; since: string } | null {
    const member = (
      (this.table(MACRO_MODULE_ID, "members")?.rows() ?? []) as unknown as {
        personId: string;
        seatKind: string;
        districtId?: string;
        appointedAt: string;
      }[]
    ).find((row) => row.personId === personId);
    if (!member) return null;
    const bank = board.districts.find(
      (district) => district.id === member.districtId,
    )?.institution;
    return {
      office:
        member.seatKind === "governor"
          ? "Federal Reserve governor"
          : bank
            ? `president of the ${bank}`
            : "Federal Reserve Bank president",
      since: member.appointedAt,
    };
  }
  /** What a business does, in a few words ("retail trade"), by its classification. */
  industry(organizationId: string | undefined): string | null {
    const org = organizationId
      ? this.core.organizations.get(organizationId as EntityId)
      : undefined;
    return industryWords(INDUSTRIES.get(org?.classification ?? ""));
  }
  /** The town's own place id (every record of a town's life is filed under it). */
  townPlaceId(): string {
    return lawChain(this.api).townPlaceId;
  }
  /** The town's name for a person who lives in it; null for anyone who lives elsewhere. */
  residence(personId: string | undefined): string | null {
    const person = personId
      ? this.core.people.get(personId as EntityId)
      : undefined;
    return person && person.placeId === this.townPlaceId()
      ? this.place()
      : null;
  }
  bill(id: string | undefined): BillRow | undefined {
    if (!id) return undefined;
    return this.table(LEGISLATURE_MODULE_ID, "bills")?.get(id) as unknown as
      BillRow | undefined;
  }
  /**
   * The body a bill is before, by the body's own record ("Mutual Village
   * Council", "Ohio House of Representatives"): what a committee's, a veto's
   * or an override's next step names.
   */
  billBody(id: string | undefined): Facts {
    const bill = this.bill(id);
    const body = this.body(bill?.bodyOfficeId);
    return body && bill ? { body: this.fact(body, bill.bodyOfficeId) } : {};
  }
  /** A bill's name ("Fair Wage Act"), its purpose and its designation ("HB 2"). */
  billFacts(id: string | undefined, number?: string): Facts {
    const bill = this.bill(id);
    // A bill another chamber's engine keeps is named by the number its record carries.
    if (!bill)
      return number ? { designation: this.fact(number, id ?? "") } : {};
    const named = billNameOf(bill);
    return {
      ...(named
        ? {
            law: this.fact(named.title, bill.id),
            purpose: this.fact(named.purpose, bill.id),
          }
        : {}),
      designation: this.fact(
        spokenDesignation(bill.number, bill.form.kind),
        bill.id,
      ),
    };
  }
  /**
   * A race's seat as a sentence says it ("the city council", "mayor"), through
   * the one seat reader (`seatSaid`, rule 100), from the contest and its
   * office records.
   */
  contestSeat(id: string | undefined): string | null {
    if (!id) return null;
    const contest = this.table(ELECTIONS_MODULE_ID, "contests")?.get(
      id,
    ) as unknown as
      { title?: string; officeId?: string; district?: string } | undefined;
    if (!contest?.title) return null;
    const office = this.table(OFFICES_MODULE_ID, "offices")?.get(
      contest.officeId ?? "",
    ) as unknown as { seats?: number; bodyName?: string | null } | undefined;
    return seatSaid({
      title: contest.title,
      seats: office?.seats ?? 1,
      bodyName: (office?.seats ?? 1) > 1 ? (office?.bodyName ?? null) : null,
      district: contest.district,
    });
  }
  /**
   * The office a race is for as the one who holds it is called in that place:
   * "alderman" where the body is named for its members (the Board of Aldermen),
   * else the title the record gives ("Council member"). Read from the contest's
   * office record through the same member table the seat reader uses, never a
   * second list of titles.
   */
  contestOffice(
    id: string | undefined,
    title: string | undefined,
  ): string | undefined {
    return raceMemberTitle(this.core, id) ?? title;
  }
  /** A race's office, from its contest record ("Town board member"), as that place calls whoever holds it. */
  contestTitle(id: string | undefined): string | null {
    if (!id) return null;
    const contest = this.table(ELECTIONS_MODULE_ID, "contests")?.get(
      id,
    ) as unknown as { title?: string } | undefined;
    return this.contestOffice(id, contest?.title) ?? null;
  }
  /**
   * An organization's name; a founded cause group, which keeps only its key,
   * is named by the English engine from its topic. Null where there is neither.
   */
  organization(id: string | undefined): string | null {
    const org = id ? this.core.organizations.get(id as EntityId) : undefined;
    if (!org) return null;
    if (/[:_]/.test(org.name)) {
      if (org.kind === "cause-group" && org.topic)
        return causeGroupName(org.id, org.topic);
      return org.kind === "interest-group" && org.topic
        ? (this.stanceGroup(org.id as EntityId)?.name ?? null)
        : null;
    }
    return org.name || null;
  }
  /**
   * A group formed over a stance, named from the cause its side would put on
   * a sign (group-names.ts `stanceGroupAmong`, Words lead Nov 14). The town's
   * earlier groups (by the day each was formed, then id) hold their names
   * first, so no two groups of one town share a name and a name never changes
   * when a later group forms.
   */
  stanceGroup(id: EntityId): { name: string; plural: boolean } | null {
    const org = this.core.organizations.get(id);
    const town =
      org?.placeId === lawChain(this.api).townPlaceId ? this.place() : null;
    return stanceGroupAmong(this.core.organizations, id, town);
  }
  /** An outlet's name, from its organization. */
  outlet(id: string | undefined): string | null {
    const row = id
      ? (this.table(PRESS_MODULE_ID, "outlets")?.get(id) as unknown as
          { organizationId: string } | undefined)
      : undefined;
    return this.organization(row?.organizationId);
  }
  /** The body an office sits on ("Legislature of the Virgin Islands"), when its record names one. */
  body(officeId: string | undefined): string | null {
    if (!officeId) return null;
    const office = this.table(OFFICES_MODULE_ID, "offices")?.get(
      officeId,
    ) as unknown as { bodyName?: string; jurisdiction?: string } | undefined;
    // A chamber with no office row of its own (Congress) is named by its
    // body's record, as the legislature engine reads it.
    const name =
      office?.bodyName ?? bodyOf(this.api, officeId)?.bodyName ?? null;
    if (!name) return null;
    // A state's chamber is named with its state ("Connecticut House of Representatives"): the
    // record's body name alone ("House of Representatives") does not say which one voted.
    const usps = /^US-([A-Z]{2})$/.exec(office?.jurisdiction ?? "")?.[1];
    const state = usps ? coreStateName(usps) : null;
    return state &&
      !name.includes(state) &&
      !/^(Legislature|United States)\b/.test(name)
      ? `${state} ${name}`
      : name;
  }
  /**
   * The town's own name ("Stockport"), or a state's ("Ohio") by its key. A
   * plural name or a district takes its article: "the U.S. Virgin Islands".
   */
  place(jurisdiction?: string): string | null {
    const chain = lawChain(this.api);
    const usps = /^US-([A-Z]{2})$/.exec(jurisdiction ?? "")?.[1];
    if (usps) {
      const name = coreStateName(usps);
      return name ? stateInSentence(name) : name;
    }
    if (jurisdiction && jurisdiction !== chain.townPlaceId) return null;
    return placeNameSaid(chain.townPlaceId as EntityId);
  }
  /** The first person the record names who has a name. */
  first(ids: readonly string[] = this.people): string | undefined {
    return ids.find((id) => this.name(id));
  }
  /** Name facts for one person (`name`, or another key) and, for `name`, their office. */
  who(id: string | undefined, key = "name", office = true): Facts {
    const name = this.name(id);
    if (!id || !name) return {};
    const title = office && key === "name" ? this.officeOf(id) : null;
    return {
      [key]: this.fact(name, id),
      ...(title ? { office: this.fact(title, id) } : {}),
    };
  }
  /** A policy question by its name ("stand your ground"), as an issue is talked about. */
  /**
   * What an interview or a check of one was about, said after "about" or
   * "on": a policy by what it is for ("preschool for every child"), a budget
   * line by what it pays for ("public welfare"), else by the policy's name.
   */
  issue(topic: string): Facts {
    ISSUES ??= policyNames();
    const name = topic.startsWith("budget-line:")
      ? lineName(topic.slice("budget-line:".length))
      : (POLICIES[topic]?.purpose ?? ISSUES[topic]);
    return name
      ? { issue: this.fact(name.charAt(0).toLowerCase() + name.slice(1)) }
      : {};
  }
  /** What a policy question is for, as a noun phrase ("a higher minimum wage"). */
  purpose(question: string | undefined, repeal = false): Facts {
    const row = question ? POLICIES[question] : undefined;
    return row
      ? { purpose: this.fact(repeal ? row.repealPurpose : row.purpose) }
      : {};
  }
}

type Builder = (
  read: Reader,
  facts: Record<string, string>,
) => PrintedFacts | null;

/**
 * A story when every needed fact is there. A count says whether it is one or
 * several, so a line that says "people" or "jobs" is said only of several.
 */
function story(
  kind: StoryKind,
  facts: Facts,
  needs: readonly string[],
  speaker = "",
  turn?: number,
): PrintedFacts | null {
  if (!needs.every((key) => facts[key])) return null;
  const said = facts.number?.text.replace(/,/g, "") ?? "";
  const n = SMALL.includes(said) ? SMALL.indexOf(said) : Number(said || NaN);
  const size = n > 1 ? "several" : n === 1 ? "one" : null;
  return {
    kind,
    speaker,
    facts: size ? { ...facts, [size]: facts.number! } : facts,
    ...(turn !== undefined ? { turn } : {}),
  };
}

/** How a law's amount is said, by its unit ("minor/hour" is a wage). */
function amount(unit: string, value: number): string | null {
  if (unit === "minor/hour") return dollars(value, true);
  if (unit === "minor") return dollars(value);
  // A benefit or a limit kept in whole dollars for a period.
  if (/^(?:USD|dollars)\/(?:week|month|year|election)$/i.test(unit))
    return dollars(value * 100);
  if (unit.startsWith("percent")) return percent(value);
  return null;
}

/** A law with no name or amount to tell: what it governs, and that it took effect. */
function rule(
  read: Reader,
  f: Record<string, string>,
  base: Facts,
): PrintedFacts | null {
  return story(
    "law-rule",
    { ...base, measure: read.fact(measureName(f.series ?? ""), f.lawId ?? "") },
    ["measure"],
  );
}

/** A law in force changing: a policy law, or an amount (a wage, a rate). */
const lawTookEffect: Builder = (read, f) => {
  const series = f.series ?? "";
  const ended = Number(f.value) === 0 || f.change === "ended";
  const federal = f.level === "federal";
  const state = f.level === "state";
  const place = federal ? null : read.place(state ? f.jurisdiction : undefined);
  const form = state || federal ? "act" : "ordinance";
  const base: Facts = {
    date: read.date(),
    ...(place ? { place: read.fact(place) } : {}),
    ...(federal ? { federal: read.yes() } : {}),
    // The bill that enacted it, as a clerk reads it: "HB 2", "Ordinance 2025-14".
    // A law another record adopted (`adopt:law:…`, `law:…`) has no bill number.
    ...(f.enactedBy && !f.enactedBy.includes(":")
      ? {
          designation: read.fact(
            spokenDesignation(f.enactedBy, form),
            f.lawId ?? "",
          ),
        }
      : {}),
  };
  if (f.unit && f.unit !== "program") {
    // An amount: the law in force the day before, and now, in the state that
    // passed it (another state's law is read from its own, never the town's).
    const inForce = (date: string) =>
      state && f.jurisdiction
        ? stateLawInForce(read.api, f.jurisdiction, series, date)
        : lawInForce(read.api, series, date);
    const was = inForce(addDays(makeIsoDate(read.story.date), -1)).value;
    const now = inForce(read.story.date).value;
    const to = typeof now === "number" ? amount(f.unit, now) : null;
    const from = typeof was === "number" ? amount(f.unit, was) : null;
    if (!to || !from) return rule(read, f, base);
    // A law that changed nothing is not a story (the owner, Nov 24, P45).
    if (from === to) return null;
    return story(
      "law-amount",
      {
        ...base,
        measure: read.fact(measureName(series), f.lawId ?? ""),
        to: read.fact(to, f.lawId ?? ""),
        from: read.fact(from, f.lawId ?? ""),
        changed: read.yes(),
        ...(Number(now) < Number(was) ? { down: read.yes() } : {}),
        ...(Number(now) > Number(was) ? { up: read.yes() } : {}),
      },
      ["measure", "to"],
    );
  }
  const named = billNameFor(series, form, ended);
  if (!named) return rule(read, f, base);
  return story(
    "law",
    {
      ...base,
      law: read.fact(named.title, f.lawId ?? ""),
      purpose: read.fact(named.purpose, f.lawId ?? ""),
      ...(ended ? { ended: read.yes() } : { effective: read.yes() }),
    },
    ["law"],
  );
};

/**
 * A law that took effect in the year before day one, told as the press tells a law
 * that takes effect in play: from the law's own row (its level, its amount, the bill
 * that enacted it) and the law in force the day before. Null when the row is gone.
 */
export function archivedLawFacts(
  core: CoreState,
  story: PrintedStory,
): PrintedFacts | null {
  const lawId = String(story.facts.lawId ?? "");
  const row = lawRowById(coreAPI(core), lawId) as unknown as
    | {
        series: string;
        level: string;
        jurisdiction: string;
        value?: number;
        unit?: string;
        terms?: { enactedBy?: string };
      }
    | undefined;
  if (!row) return null;
  const read = new Reader(core, story, lawId, "law-took-effect", []);
  return lawTookEffect(read, {
    lawId,
    series: row.series,
    level: row.level,
    jurisdiction: row.jurisdiction,
    value: String(row.value ?? ""),
    unit: row.unit ?? "",
    ...(row.terms?.enactedBy ? { enactedBy: String(row.terms.enactedBy) } : {}),
  });
}

/**
 * A law enacted in the year before day one, told for what it does: the amount
 * it moves from and to, or what the policy is for, where it applies and when it
 * starts, from the law's own row (never the record's kind, series or
 * jurisdiction as written). Null when the row is gone or says too little, and
 * the story keeps its name and date.
 */
export function archivedLawPassedFacts(
  core: CoreState,
  printed: PrintedStory,
): PrintedFacts | null {
  const lawId = String(printed.facts.lawId ?? "");
  const row = lawRowById(coreAPI(core), lawId) as unknown as
    | {
        series: string;
        level: string;
        jurisdiction: string;
        value?: number;
        unit?: string;
        effectiveDate?: string;
      }
    | undefined;
  if (!row) return null;
  const read = new Reader(core, printed, lawId, "law-enacted", []);
  const state = row.level === "state";
  const federal = row.level === "federal";
  const place = federal
    ? null
    : read.place(state ? row.jurisdiction : undefined);
  const form = state || federal ? "act" : "ordinance";
  const base: Facts = {
    date: read.date(),
    // The word "passed" in a piece is said only where the record holds it.
    passed: read.yes(),
    ...(place ? { place: read.fact(place) } : {}),
    ...(federal ? { federal: read.yes() } : {}),
    ...(row.effectiveDate && row.effectiveDate > printed.date
      ? { starts: read.fact(spokenDate(row.effectiveDate), lawId) }
      : {}),
  };
  if (row.unit && row.unit !== "program") {
    // An amount: what the law in force reads the day before the law starts and
    // the day it does, so a state's rate is told as the town's reader meets it.
    const starts = makeIsoDate(row.effectiveDate ?? printed.date);
    const inForce = (date: string) =>
      state
        ? stateLawInForce(read.api, row.jurisdiction, row.series, date)
        : lawInForce(read.api, row.series, date);
    const before = inForce(addDays(starts, -1)).value;
    const after = inForce(starts).value;
    const to = typeof after === "number" ? amount(row.unit, after) : null;
    // With no law before it on the books, the story says what it sets.
    const from = typeof before === "number" ? amount(row.unit, before) : null;
    // The amount is told only when the law's own row is what holds from its
    // start; a rate another level sets on top of it is that level's story.
    if (!to || after !== row.value) return null;
    // A law that changed nothing is not a story (the owner, Nov 24, P45).
    if (from && from === to) return null;
    return story(
      "law-amount-passed",
      {
        ...base,
        measure: read.fact(measureName(row.series), lawId),
        to: read.fact(to, lawId),
        ...(from && from !== to
          ? { from: read.fact(from, lawId), changed: read.yes() }
          : {}),
        ...(from && after! < before! ? { down: read.yes() } : {}),
        ...(from && after! > before! ? { up: read.yes() } : {}),
      },
      ["measure", "to"],
    );
  }
  const ended = Number(row.value) === 0;
  const named = billNameFor(row.series, form, ended);
  if (!named) return null;
  return story(
    "law-passed",
    {
      ...base,
      law: read.fact(named.title, lawId),
      purpose: read.fact(named.purpose, lawId),
      ...(ended ? { ended: read.yes() } : {}),
    },
    ["law"],
  );
}

/**
 * What a vote story's body tells after its lede (W5 and the CTO, Nov 24: a
 * body that follows from the lede, not three fragments), each from the
 * record, named as W5's pieces read them: who brought the bill (`sponsor`);
 * for a bill that carried, the one member who voted against it by name
 * (`voted-against`, `against-alone`), or `against-bloc` with the party's
 * label (`against-party`) where every member against shares one party; the
 * plain reasons people give for and against the bill's question
 * (`reason-for`, `reason-against`, question-names.json); when a bill that
 * carried takes effect (`takes-effect`, the earliest provision's date); and
 * whether the next chamber still takes it up (`next-step`, with that
 * chamber's name in `next-body`); and whom the law applies to by its data
 * (`reaches-<group>`).
 */
function voteBody(
  read: Reader,
  f: Record<string, string>,
  carried: boolean,
): Facts {
  const bill = read.bill(f.billId);
  if (!bill) return {};
  const out: Facts = {};
  const sponsor = read.name(bill.sponsorId);
  if (sponsor) out.sponsor = read.fact(sponsor, bill.sponsorId);
  if (carried) {
    const against = read
      .billVotes(bill.id, f.chamber)
      .filter((row) => row.vote === "no");
    const lone = against.length === 1 ? read.name(against[0]!.memberId) : null;
    const parties = new Set(
      against.map((row) => partyOf(read.api, row.memberId as PersonId)),
    );
    const party = parties.size === 1 ? [...parties][0] : null;
    if (lone) {
      out["voted-against"] = read.fact(lone, against[0]!.memberId);
      out["against-alone"] = read.yes();
    } else if (against.length > 1 && party) {
      out["against-bloc"] = read.yes();
      out["against-party"] = read.fact(
        party,
        ...against.map((row) => row.memberId),
      );
    }
  }
  const question = bill.provisions.find((row) => row.question)?.question;
  if (question)
    for (const [key, text] of Object.entries(questionPlainWords(question)))
      if (key.startsWith("reason-")) out[key] = read.fact(text, bill.id);
  // Whom the law applies to by its data (law-reach/scope.ts), as one fact per
  // group of people it selects (`reaches-tenants`, `reaches-workers`), for
  // the banks to word.
  for (const provision of bill.provisions) {
    const scope = reachScopeOf(
      provision.policyId ??
        provision.question ??
        provision.series ??
        (provision.line ? `budget:${provision.line}` : null),
    );
    const people = Array.isArray(scope?.people)
      ? (scope.people as { id?: string; target?: string }[])
      : [];
    for (const group of people)
      if (group.target === "people" && group.id)
        out[`reaches-${group.id}`] = read.fact("yes", bill.id);
  }
  const starts = bill.provisions
    .map((row) => row.effectiveDate)
    .filter((date): date is string => !!date)
    .sort()[0];
  if (carried && starts)
    out["takes-effect"] = read.fact(spokenDate(starts), bill.id);
  const chambers = chambersOf(read.api, bill);
  const next = chambers[chambers.indexOf(f.chamber ?? "") + 1];
  const nextBody = carried && f.chamber && next ? read.body(next) : null;
  if (nextBody) {
    out["next-step"] = read.yes();
    out["next-body"] = read.fact(nextBody, next!);
  }
  return out;
}

/** A floor vote on a bill: the count and whether it carried. */
const rollCall: Builder = (read, f) => {
  const yes = num(f.yes);
  const no = num(f.no);
  if (yes === undefined || no === undefined) return null;
  const body = read.body(f.chamber);
  // How the count went, for a story that says it in words: by one vote, or
  // with one lone vote on the losing side (the Story lead, Nov 24: a vote
  // story is a lede and a body, not three one-line facts).
  const margin = Math.abs(yes - no);
  const losing = Math.min(yes, no);
  return story(
    "roll-call",
    {
      ...read.billFacts(f.billId, f.number),
      ...voteBody(read, f, yes > no),
      count: read.fact(`${yes} to ${no}`),
      date: read.date(),
      ...(body ? { body: read.fact(body, f.chamber ?? "") } : {}),
      [yes > no ? "passed" : "failed"]: read.yes(),
      ...(margin === 1 ? { "by-one": read.yes() } : {}),
      ...(margin > 1 && losing === 1 ? { "lone-vote": read.yes() } : {}),
      ...(margin > 1 && losing === 0 ? { "no-dissent": read.yes() } : {}),
    },
    ["designation"],
  );
};

/** A committee's vote on a bill, or its holding the bill without one. */
/**
 * The chamber a committee sits in, from the committee's own record (a state
 * or federal bill's chamber, or the town's body): where the bill goes next.
 */
const committeeBody = (read: Reader): Facts => {
  const row = read.row<{ chamber?: string }>(
    LEGISLATURE_MODULE_ID,
    "committees",
    read.sourceId,
  );
  const body = read.body(row?.chamber);
  return body && row?.chamber ? { body: read.fact(body, row.chamber) } : {};
};

const committee: Builder = (read, f) => {
  const yes = num(f.yes) ?? 0;
  const no = num(f.no) ?? 0;
  const held = read.kind === "bill-held-in-committee" || yes + no === 0;
  return story(
    "committee",
    {
      ...read.billFacts(f.billId, f.number),
      ...committeeBody(read),
      ...(f.committee ? { committee: read.fact(spaced(f.committee)) } : {}),
      ...(held
        ? { held: read.yes() }
        : {
            count: read.fact(`${yes} to ${no}`),
            [yes > no ? "passed" : "failed"]: read.yes(),
          }),
    },
    ["designation", "committee"],
  );
};

/**
 * A bill that failed, as its vote: on the floor it is the roll call; in
 * committee the record names no committee, so it is told by the tally alone.
 */
const billFailed: Builder = (read, f) => {
  if (f.stage !== "committee") return rollCall(read, f);
  const yes = num(f.yes);
  const no = num(f.no);
  return story(
    "committee",
    {
      ...read.billFacts(f.billId, f.number),
      ...committeeBody(read),
      ...(yes !== undefined && no !== undefined
        ? { count: read.fact(`${yes} to ${no}`) }
        : {}),
      failed: read.yes(),
    },
    ["designation"],
  );
};

/** A member's amendment to a bill. */
const amendment: Builder = (read, f) =>
  story(
    "amendment",
    { ...read.who(f.movedBy), ...read.billFacts(f.billId) },
    ["name", "designation"],
    f.movedBy,
  );

/** One member's own vote on a bill. */
const memberVote: Builder = (read, f) => {
  // The member is the record's subject, and the last part of its id.
  const id =
    read.first() ??
    read.sourceId.slice(`office.voted:${f.billId ?? ""}:`.length);
  return story(
    "member-vote",
    {
      ...read.who(id),
      ...read.billFacts(f.billId, f.number),
      ...(f.vote === "yes" || f.vote === "no" ? { [f.vote]: read.yes() } : {}),
    },
    ["name", "designation"],
    id,
  );
};

/** A study committee's row, as the legislature engine keeps it. */
type StudyRecord = {
  readonly id: string;
  readonly chairId: string;
  readonly memberIds: readonly string[];
  readonly sunsetOn: string;
  readonly startedAt: Readonly<Record<string, number>>;
  readonly report?: {
    readonly on: string;
    readonly finding: number;
    readonly speechId: string | null;
  };
};

/**
 * A study committee a body formed on a bill that fell short: who chairs it,
 * how many sit on it and when it reports, from the study's own row.
 */
const studyFormed: Builder = (read, f) => {
  const study = read.row<StudyRecord>(
    LEGISLATURE_MODULE_ID,
    "studies",
    f.studyId,
  );
  if (!study) return null;
  return story(
    "study-formed",
    {
      ...read.billFacts(f.billId, f.number),
      ...read.billBody(f.billId),
      ...read.who(study.chairId, "name", false),
      members: read.fact(count(study.memberIds.length), study.id),
      until: read.fact(spokenDate(study.sunsetOn), study.id),
    },
    ["designation", "members"],
    study.chairId,
  );
};

/**
 * A study committee's report: which way its members lean on the bill, on
 * balance (the finding the legislature engine recorded), whether that is a
 * change from where they stood when it was formed, and whether its chair gave
 * it to the body, which is what the members' next votes read. A finding of
 * exactly zero leans neither way and is not printed.
 */
const studyReported: Builder = (read, f) => {
  const study = read.row<StudyRecord>(
    LEGISLATURE_MODULE_ID,
    "studies",
    f.studyId,
  );
  const finding = study?.report?.finding;
  if (
    !study ||
    !finding ||
    (f.direction !== "for" && f.direction !== "against")
  )
    return null;
  const started = Object.values(study.startedAt);
  const before = started.reduce((n, t) => n + t, 0) / (started.length || 1) > 0;
  // The chair gave the findings only when the speech on record is theirs
  // (a member gives it when the chair has died).
  const speech = study.report?.speechId
    ? read.row<{ readonly id: string; readonly speakerId: string }>(
        SPEECH_MODULE_ID,
        "addresses",
        study.report.speechId,
      )
    : undefined;
  return story(
    "study-reported",
    {
      ...read.billFacts(f.billId, f.number),
      ...read.billBody(f.billId),
      ...read.who(study.chairId, "name", false),
      date: read.date(),
      [`members-${f.direction}`]: read.fact("yes", study.id),
      ...(before !== finding > 0
        ? { changed: read.fact("yes", study.id) }
        : {}),
      ...(speech?.speakerId === study.chairId
        ? { presented: read.fact("yes", study.id, speech.id) }
        : {}),
    },
    ["designation"],
    study.chairId,
  );
};

/** Lawmakers' vote to override a veto. */
const override: Builder = (read, f) =>
  story(
    "override",
    {
      ...read.billFacts(f.billId, f.number),
      [f.passed === "true" ? "passed" : "failed"]: read.yes(),
    },
    ["designation"],
  );

/** An executive signing or vetoing a bill. */
const signed: Builder = (read, f) => {
  const vetoed = f.action === "vetoed";
  // A bill left on the desk past its deadline is law without the signature.
  const act = vetoed
    ? "vetoed"
    : f.action === "unsigned"
      ? "unsigned"
      : "signed";
  return story(
    "signed",
    {
      ...read.who(f.executiveId),
      ...read.billFacts(f.billId, f.number),
      ...read.billBody(f.billId),
      date: read.date(),
      // A veto fails the bill; a signature, or the deadline passing, makes it law.
      [act]: read.yes(),
      [vetoed ? "failed" : "passed"]: read.yes(),
    },
    ["name", "designation"],
    f.executiveId,
  );
};

/** Residents speaking for and against a bill at its hearing. */
const hearing: Builder = (read, f) => {
  const pro = num(f.for);
  const con = num(f.against);
  if (pro === undefined || con === undefined || pro + con === 0) return null;
  return story(
    "hearing",
    {
      ...read.billFacts(f.billId, f.number),
      number: read.fact(count(pro + con)),
      for: read.fact(count(pro)),
      against: read.fact(count(con)),
    },
    ["designation"],
  );
};

/** A government's public hearing on its budget bill, and how many spoke. */
const budgetHearing: Builder = (read, f) => {
  const speakers = num(f.speakers) ?? 0;
  // Whose budget it is, said as the budget's own story says it.
  const government = f.governmentId
    ? read.row<{ name: string }>(
        BUDGETS_MODULE_ID,
        "governments",
        f.governmentId,
      )
    : undefined;
  const place =
    f.governmentId === "US"
      ? null
      : (read.place(f.governmentId) ??
        (government
          ? governmentProperName(government.name, f.governmentId ?? "")
          : null));
  return story(
    "hearing",
    {
      ...read.billFacts(f.billId, f.number),
      budget: read.yes(),
      ...(place ? { place: read.fact(place, f.governmentId ?? "") } : {}),
      ...(speakers ? { number: read.fact(count(speakers)) } : {}),
    },
    ["designation"],
  );
};

/** A bill put before a body. */
const introduced: Builder = (read, f) => {
  const bill = read.bill(f.billId);
  return story(
    "introduced",
    {
      ...read.billFacts(f.billId, f.number),
      ...read.who(bill?.sponsorId, "name", false),
    },
    ["designation"],
    bill?.sponsorId,
  );
};

/** A budget line a law changed. */
const budgetLine: Builder = (read, f) => {
  const delta = num(f.deltaMinor);
  // A line the names table lacks is said by its own key ("transit").
  const name = lineName(f.line ?? "") ?? (f.line ? spaced(f.line) : undefined);
  if (delta === undefined || !name || delta === 0) return null;
  const place = read.place(f.level === "state" ? f.governmentId : undefined);
  return story(
    "budget-line",
    {
      purpose: read.fact(name.toLowerCase()),
      money: read.fact(dollars(Math.abs(delta))),
      [delta < 0 ? "cut" : "added"]: read.yes(),
      ...(place ? { place: read.fact(place) } : {}),
    },
    ["purpose", "money"],
  );
};

/** A government's budget for the year, and its largest spending line when kept. */
const budgetAdopted: Builder = (read, f) =>
  budgetStory(
    read,
    read.sourceId.replace(/^budget-adopted:/, ""),
    f.governmentId ?? "",
    f,
  );

/**
 * A government's budget as the paper tells it: where and which year, its
 * largest line, and the totals it plans to spend and take in, read from the
 * budget's own row (the record the press printed it from may keep only the
 * government and the year).
 */
function budgetStory(
  read: Reader,
  budgetId: string,
  governmentId: string,
  f: Record<string, string>,
): PrintedFacts | null {
  const budget = read.row<BudgetRow>(BUDGETS_MODULE_ID, "budgets", budgetId);
  const government = read.row<{ name: string }>(
    BUDGETS_MODULE_ID,
    "governments",
    governmentId,
  );
  const sum = (rows: Readonly<Record<string, number>>) =>
    Object.values(rows).reduce((a, b) => a + b, 0);
  const largest = budget
    ? Object.entries(budget.spendingMinor).sort(
        (x, y) => y[1] - x[1] || x[0].localeCompare(y[0]),
      )[0]
    : undefined;
  const line = largest?.[0] ?? f.largestLine ?? "";
  const minor = largest?.[1] ?? num(f.largestLineMinor);
  const purpose = lineWords(line);
  const spending = budget ? sum(budget.spendingMinor) : num(f.spendingMinor);
  const revenue = budget ? sum(budget.revenueMinor) : num(f.revenueMinor);
  const federal = governmentId === "US";
  const place = federal
    ? null
    : (read.place(governmentId) ??
      (government
        ? governmentProperName(government.name, governmentId)
        : null));
  const year = f.fiscalYear ?? (budget ? String(budget.fiscalYear) : "");
  return story(
    "budget-adopted",
    {
      ...(minor !== undefined && purpose
        ? {
            money: read.fact(dollars(minor), governmentId),
            purpose: read.fact(purpose),
          }
        : {}),
      ...(spending && revenue
        ? {
            spending: read.fact(dollars(spending), budget?.id ?? governmentId),
            revenue: read.fact(dollars(revenue), budget?.id ?? governmentId),
          }
        : {}),
      ...(year ? { year: read.fact(year) } : {}),
      passed: read.yes(),
      ...(place ? { place: read.fact(place, governmentId) } : {}),
      // The nation's budget is Congress's, with no place of its own.
      ...(federal ? { federal: read.yes() } : {}),
    },
    [federal ? "federal" : "place"],
  );
}

/** A federal disaster declared for the town. */
const disaster: Builder = (read, f) => {
  const place = read.place();
  const homes = num(f.damagedHomes);
  return story(
    "hazard",
    {
      ...(place ? { place: read.fact(place) } : {}),
      ...(f.incidentType
        ? { incident: read.fact(f.incidentType.toLowerCase()) }
        : {}),
      ...(homes ? { number: read.fact(count(homes)) } : {}),
      date: read.date(),
    },
    ["place"],
  );
};

/**
 * A disaster elsewhere in the country (the national events engine's record,
 * placed at national:<state>), told with the same hazard bank under the
 * state it struck.
 */
const nationalDisaster: Builder = (read, f) => {
  const state = f.stateKey ? read.place(f.stateKey) : null;
  if (!state) return null;
  return story(
    "hazard",
    {
      place: read.fact(state),
      ...(f.incidentType
        ? { incident: read.fact(f.incidentType.toLowerCase()) }
        : {}),
      date: read.date(),
    },
    ["place"],
  );
};

/** A state's monthly jobs report. */
const jobsReport: Builder = (read, f) => {
  const rate = num(f.unemploymentPct);
  const nation = num(f.nationUnemploymentPct);
  const state = f.state ? read.place(`US-${f.state}`) : null;
  if (rate === undefined || !state) return null;
  return story(
    "jobs-report",
    {
      // The rate is the state's: told under the area it measures, never a town.
      area: read.fact(state),
      percent: read.fact(percent(rate)),
      ...(nation !== undefined ? { nation: read.fact(percent(nation)) } : {}),
      ...(f.month
        ? { month: read.fact(MONTHS[Number(f.month.slice(5, 7)) - 1]!) }
        : {}),
    },
    ["area", "percent"],
  );
};

/** The measures a month's conditions story can tell of, each a flag the banks read. */
const CONDITIONS: Readonly<Record<string, string>> = {
  "labor.unemployment-pct": "unemployment",
  "crime.burglary": "burglary",
  "crime.robbery": "robbery",
  "crime.assault": "assault",
  "crime.vandalism": "vandalism",
};
/** What each measure is called when a second one moved with the first. */
const CONDITION_NOUNS: Readonly<Record<string, string>> = {
  "labor.unemployment-pct": "unemployment",
  "crime.burglary": "burglaries",
  "crime.robbery": "robberies",
  "crime.assault": "assaults",
  "crime.vandalism": "vandalism",
};
/** The town's month: the measure that moved most, and which way, then the next to move. */
const conditions: Builder = (read, f) => {
  // Who is out of work: the town's economic month the rate was taken from
  // (world-metrics writes it the day before the web's record).
  const month = read.row<{
    id: string;
    residentsEmployed: number;
    unemployed: number;
  }>(
    WORLD_METRICS_MODULE_ID,
    "months",
    `metrics:${read.townPlaceId()}:${addDays(makeIsoDate(read.happened || read.story.date), -1)}`,
  );
  // The rate's own labor force: the residents at work wherever the job is, with the jobless.
  const force = month ? month.residentsEmployed + month.unemployed : 0;
  const moved: { measure: string; now: number; was: number; move: number }[] =
    [];
  for (const measure of Object.keys(CONDITIONS)) {
    const now = num(f[`web:${measure}`]);
    const was = num(f[`web:${measure}:was`]);
    if (now === undefined || was === undefined || now === was) continue;
    // A rate that moved by one person's job is that person's news, not the
    // town's: the paper tells the move only where the month's own count
    // says more than one person moved ("fell to 0%, from 0.4%" in Blunt,
    // South Dakota, seed paper-nov1:2, was one job in a town of 350).
    if (
      measure === "labor.unemployment-pct" &&
      month &&
      Math.round((Math.abs(now - was) / 100) * force) < 2
    )
      continue;
    moved.push({
      measure,
      now,
      was,
      move: Math.abs(now - was) / Math.max(Math.abs(was), 1),
    });
  }
  moved.sort((a, b) => b.move - a.move || a.measure.localeCompare(b.measure));
  const [best, next] = moved;
  if (!best) return null;
  const place = read.place();
  const record = f[`web:${best.measure}:record`] ?? f.webRecordId ?? "";
  const jobless =
    best.measure === "labor.unemployment-pct" && month && month.unemployed > 1
      ? month
      : undefined;
  return story(
    "conditions",
    {
      [CONDITIONS[best.measure]!]: read.fact("yes", record),
      [best.now > best.was ? "up" : "down"]: read.yes(),
      // No one out of work is said in words, never "0%".
      ...(best.measure === "labor.unemployment-pct"
        ? {
            ...(best.now > 0
              ? { percent: read.fact(percent(best.now), record) }
              : { nobody: read.fact("yes", record) }),
            ...(best.was > 0
              ? { from: read.fact(percent(best.was), record) }
              : { "from-nobody": read.fact("yes", record) }),
          }
        : {}),
      ...(jobless
        ? { jobless: read.fact(count(jobless.unemployed), jobless.id) }
        : {}),
      ...(next
        ? {
            also: read.fact(
              CONDITION_NOUNS[next.measure]!,
              f[`web:${next.measure}:record`] ?? record,
            ),
            [next.now > next.was ? "also-up" : "also-down"]: read.yes(),
          }
        : {}),
      ...(place ? { place: read.fact(place) } : {}),
    },
    ["place"],
  );
};

/** The central bank's rate decision. */
const rateDecision: Builder = (read) => {
  const meetingId = read.sourceId.replace(/^event:/, "");
  const meeting = (read.core.modules.has(MACRO_MODULE_ID)
    ? read.api.moduleState(MACRO_MODULE_ID).table("meetings").get(meetingId)
    : undefined) as unknown as
    { fromRatePct: number; toRatePct: number } | undefined;
  if (!meeting) return null;
  const move = meeting.toRatePct - meeting.fromRatePct;
  return story(
    "rate",
    {
      percent: read.fact(percent(meeting.toRatePct), meetingId),
      ...(move !== 0
        ? { from: read.fact(percent(meeting.fromRatePct), meetingId) }
        : {}),
      [move > 0 ? "up" : move < 0 ? "down" : "held"]: read.yes(),
      date: read.date(),
    },
    ["percent"],
  );
};

/**
 * The month's poll of the President's approval (national-opinion.ts): the
 * whole percent once, as a poll is reported, whether it rose, fell or held
 * against last month's, and the President by name. The change in points is
 * the record's, for weighing, and is not said.
 */
const approval: Builder = (read, f) => {
  const pct = num(f.pct);
  if (pct === undefined) return null;
  return story(
    "approval",
    {
      ...read.who(f.presidentId),
      percent: read.fact(`${pct}%`, f.approvalId ?? read.sourceId),
      ...(f.direction === "up" || f.direction === "down"
        ? { [f.direction]: read.yes() }
        : f.direction === "steady"
          ? { held: read.yes() }
          : {}),
      ...(f.month
        ? { month: read.fact(MONTHS[Number(f.month.slice(5, 7)) - 1]!) }
        : {}),
      date: read.date(),
    },
    ["percent"],
  );
};

/** An official's town hall. */
const townHall: Builder = (read, f) =>
  story(
    "town-hall",
    {
      ...read.who(f.hostId),
      ...(num(f.attendees)
        ? { number: read.fact(count(num(f.attendees)!)) }
        : {}),
      date: read.date(),
    },
    ["name"],
    f.hostId,
  );

/**
 * A body's sitting that took up business, told by what it took up (CTO,
 * Nov 1: print what the body did, not that it sat). The desk prints one only
 * where none of its votes reached the wire; a sitting that took up nothing
 * is in the week's meetings brief, never a story of its own.
 */
const publicMeeting: Builder = (read, f) => {
  const body = read.body(f.officeId);
  const items = num(f.items) ?? 0;
  if (items < 1) return null;
  // The first bill the body took up, from the meeting's own row.
  const meeting = read.row<{ takenUp: readonly string[] }>(
    OFFICE_DAY_MODULE_ID,
    "meetings",
    f.meetingId,
  );
  const bill = read.billFacts(meeting?.takenUp[0]);
  return story(
    "body-meeting",
    {
      ...(body ? { body: read.fact(body, f.officeId ?? "") } : {}),
      date: read.date(),
      number: read.fact(count(items)),
      ...(bill.designation ? { designation: bill.designation } : {}),
      ...(bill.purpose ? { purpose: bill.purpose } : {}),
      ...(bill.law ? { law: bill.law } : {}),
    },
    ["body"],
  );
};

/**
 * The week's sittings that took up nothing, in one brief: each body named
 * once, in the order it first sat (the desk's meetings-week item).
 */
const meetingsWeek: Builder = (read, f) => {
  const bodies = [
    ...new Set(
      (f.officeIds ?? "")
        .split(",")
        .map((id) => read.body(id))
        .filter((name): name is string => !!name),
    ),
  ];
  if (!bodies.length) return null;
  // "The Town Council, the County Board, and the School Board": the line
  // gives the first article, the list the rest.
  const [first, ...rest] = bodies;
  return story(
    "meetings-week",
    {
      bodies: read.fact(
        joinList([first!, ...rest.map((name) => `the ${name}`)], "and"),
        ...(f.meetingIds ?? "").split(","),
      ),
      number: read.fact(count(bodies.length)),
      ...(f.sittingDate ? { date: read.fact(spokenDate(f.sittingDate)) } : {}),
    },
    ["bodies", "date"],
  );
};

/** A profile of one official or candidate. */
const profile: Builder = (read) => {
  const id = (read.story.topic ?? "").replace(/^person:/, "");
  const subject = read.name(id)
    ? id
    : read.sourceId.match(/(official:term:[^]*?:\d{4}-\d{2}-\d{2})/)?.[1];
  const named = read.who(subject);
  // The office, the party and the year they began: from the seat the town's
  // offices keep, else from the officials engine for a member of Congress or
  // a legislator elsewhere (a title and the state that sent them).
  const term = subject ? read.termOf(subject) : undefined;
  const away = subject && !named.office ? read.officialPost(subject) : null;
  const board =
    subject && !named.office && !away ? read.boardPost(subject) : null;
  const party = partyName(term?.party ?? away?.party ?? null);
  const since =
    term?.serviceStart ?? term?.startDate ?? away?.since ?? board?.since;
  return story(
    "profile",
    {
      ...named,
      ...(board ? { office: read.fact(board.office, subject ?? "") } : {}),
      ...(away
        ? {
            post: read.fact(away.post, subject ?? ""),
            place: read.fact(away.place, subject ?? ""),
          }
        : {}),
      // "The Republican Party" reads for a party that names itself so; an
      // independent is told as one, and any other label is left out.
      ...(party && /^(?:republican|democratic|libertarian|green)$/i.test(party)
        ? { party: read.fact(party, term?.id ?? subject ?? "") }
        : party && /^independent$/i.test(party)
          ? { independent: read.fact("yes", term?.id ?? subject ?? "") }
          : {}),
      ...(since
        ? { year: read.fact(since.slice(0, 4), term?.id ?? subject ?? "") }
        : {}),
    },
    ["name"],
    subject,
  );
};

/**
 * A candidate's interview, printed from the answers they gave at the
 * sitting (the press engine's interview row): which questions they were for,
 * which against, and which they gave no answer on, each named the way the
 * reporter asked it (`questionAbout`, the sitting's own name for it).
 */
const interview: Builder = (read, f) => {
  const key = Object.keys(f).find(
    (k) => k.startsWith("interview:") && k.endsWith(":candidate"),
  );
  const candidate = key ? f[key] : undefined;
  const topic = read.story.topic ?? "";
  const interviewId = key?.slice("interview:".length, -":candidate".length);
  const row = (interviewId && read.core.modules.has(PRESS_MODULE_ID)
    ? interviewOf(read.api, interviewId)
    : undefined) as unknown as InterviewRow | undefined;
  const asked = (question: string) => questionAbout(question);
  // The headline's question is said in the lede with its side; the rest
  // are listed after it.
  const lead = row?.answers.find((answer) => answer.question === topic);
  const said = (side: (position: number | null) => boolean) =>
    joinList(
      (row?.answers ?? [])
        .filter((answer) => answer !== lead && side(answer.position))
        .map((answer) => asked(answer.question))
        .filter((name): name is string => !!name),
      "and",
    );
  const stands = {
    "for-issues": said((position) => position !== null && position > 0),
    "against-issues": said((position) => position !== null && position < 0),
    "declined-issues": said((position) => position === null),
  };
  const subject = asked(topic);
  return story(
    "interview",
    {
      ...read.who(candidate, "name", false),
      // After the lede names them, the story says the candidate by last name.
      ...(candidate && read.name(candidate)
        ? { last: read.fact(familyOf(read, candidate), candidate) }
        : {}),
      ...(subject
        ? { issue: read.fact(subject, interviewId ?? "") }
        : read.issue(topic)),
      ...(lead?.position
        ? {
            [lead.position > 0 ? "issue-for" : "issue-against"]: read.fact(
              "yes",
              interviewId ?? "",
            ),
          }
        : {}),
      ...Object.fromEntries(
        Object.entries(stands)
          .filter(([, text]) => text)
          .map(([slot, text]) => [slot, read.fact(text, interviewId ?? "")]),
      ),
    },
    ["name"],
    candidate,
  );
};

/** A reporter checking a candidate's interview answer against their record. */
const claimCheck: Builder = (read) => {
  const interviewId = read.sourceId.replace(/^claim:/, "").replace(/:\d+$/, "");
  const row = (read.core.modules.has(PRESS_MODULE_ID)
    ? interviewOf(read.api, interviewId)
    : undefined) as unknown as { candidateId?: string } | undefined;
  return story(
    "claim-check",
    {
      ...read.who(row?.candidateId, "name", false),
      ...read.issue(read.story.topic ?? ""),
    },
    ["name", "issue"],
    row?.candidateId,
  );
};

/** A race's debate. */
const debate: Builder = (read, f) => {
  const office = read.contestTitle(f.contestId);
  const outlet = read.outlet(f.outletId);
  const n = num(f.candidates);
  return story(
    "debate",
    {
      ...(office ? { office: read.fact(office, f.contestId ?? "") } : {}),
      ...(outlet ? { outlet: read.fact(outlet, f.outletId ?? "") } : {}),
      ...(n ? { number: read.fact(count(n)) } : {}),
      date: read.date(),
    },
    ["office"],
  );
};

/**
 * An endorsement a campaign kept: the group that backed a candidate (or the
 * person, where no group did), and the race. A group whose record keeps no
 * name (a cause group, a group formed over one policy) is told by the stance
 * its endorsement stood on, the event's own facts (stanceQuestion and
 * stancePosition: "a group working for an end to the clean electricity
 * requirement"); without one it is "a local group".
 */
const endorsement: Builder = (read, f) => {
  const group = read.organization(f.organizationId);
  // A group takes its article ("the Republican Party"), and a name that is
  // no proper name is said in lower case ("the employers' association"). A
  // founded group's name is a proper name, cased whole: it keeps its
  // capitals and takes the verb its number needs (P2, Fruitland, Idaho, Nov
  // 13: "The friends of policing backs Clara Evans", rule 15).
  const form = group ? (causeGroupForm(group) ?? stanceGroupForm(group)) : null;
  // A founded group's name is said as its record names it, with no article
  // added ("Friends of Transportation back ..."; Fable A, Nov 13).
  const said = group
    ? form
      ? group
      : `the ${/\b[a-z][\w']*$/.test(group) ? group.charAt(0).toLowerCase() + group.slice(1) : group}`
    : undefined;
  // The vote the endorsement is for, from the contest's record, so the brief
  // says something its headline does not.
  const vote = read.row<{ electionDate?: string }>(
    ELECTIONS_MODULE_ID,
    "contests",
    f.contestId,
  )?.electionDate;
  const stance = f.stanceQuestion
    ? read.purpose(f.stanceQuestion, Number(f.stancePosition) < 0)
    : {};
  const backer = said
    ? { subject: read.fact(said, f.organizationId ?? "") }
    : f.organizationId
      ? stance.purpose
        ? stance
        : { "unnamed-group": read.fact("yes", f.organizationId) }
      : read.who(f.speakerId, "subject", false);
  // The seat as a sentence says it ("the city council", "mayor"), never the
  // form's title ("Council member"): the one seat reader (rule 100).
  const office = read.contestSeat(f.contestId);
  return story(
    "endorsement",
    {
      ...read.who(f.candidateId, "name", false),
      ...backer,
      ...(said && form?.plural
        ? { "plural-subject": read.fact("yes", f.organizationId ?? "") }
        : {}),
      // What the group works for, from the stance its endorsement stood on
      // (a group told by that stance already says it in its lede).
      ...(said && "purpose" in stance && stance.purpose
        ? { work: stance.purpose }
        : {}),
      ...(office ? { office: read.fact(office, f.contestId ?? "") } : {}),
      ...(vote
        ? {
            when: read.fact(spokenDate(vote), f.contestId ?? ""),
          }
        : {}),
    },
    [
      "name",
      "purpose" in backer
        ? "purpose"
        : f.organizationId && !said
          ? "unnamed-group"
          : "subject",
    ],
    f.candidateId,
  );
};

/** A candidate filing for office. */
const filing: Builder = (read, f) => {
  const filer = f.filingId?.match(/:(person[^:]*(?::[^:]+)*)$/)?.[1];
  const id = read.name(filer) ? filer : read.first();
  return story(
    "filing",
    {
      ...read.who(id, "name", false),
      ...(f.office
        ? {
            office: read.fact(
              read.contestOffice(f.contestId, f.office)!,
              f.contestId ?? "",
            ),
          }
        : {}),
      ...(f.electionDate
        ? { when: read.fact(spokenDate(f.electionDate), f.contestId ?? "") }
        : {}),
    },
    ["name", "office"],
    id,
  );
};

/**
 * A candidate who says they are running before filing opens: the same race and
 * person the filing names, and the day filing opens, read from the
 * announcement's own record.
 */
const announcement: Builder = (read, f) => {
  const filer = f.filingId?.match(/:(person[^:]*(?::[^:]+)*)$/)?.[1];
  const id = read.name(filer) ? filer : read.first();
  return story(
    "announcement",
    {
      ...read.who(id, "name", false),
      ...(f.office
        ? {
            office: read.fact(
              read.contestOffice(f.contestId, f.office)!,
              f.contestId ?? "",
            ),
          }
        : {}),
      ...(f.electionDate
        ? { when: read.fact(spokenDate(f.electionDate), f.contestId ?? "") }
        : {}),
      ...(f.filingOpens
        ? { opens: read.fact(spokenDate(f.filingOpens), f.contestId ?? "") }
        : {}),
    },
    ["name", "office"],
    id,
  );
};

/**
 * A relative's access to someone serving a term in custody, earned by an
 * official's referral: the record names the person in custody first and the
 * relative second.
 */
const visitAccess: Builder = (read, f) => {
  const [held, relative] = read.people;
  return story(
    "visit-access",
    {
      ...read.who(relative, "relative", false),
      ...read.who(held, "name", false),
      ...read.who(f.officialId, "official", false),
    },
    ["name", "relative"],
    relative,
  );
};

/**
 * The notice of election the town's clerk posts before an election day: the
 * place, the day and every office on that ballot, read from the contests the
 * record names (never a copy kept with the notice).
 */
const electionNotice: Builder = (read, f) => {
  let ids: string[] = [];
  try {
    ids = JSON.parse(f.contestIds ?? "[]") as string[];
  } catch {
    ids = [];
  }
  const offices = [
    ...new Set(
      ids
        .map((id) => read.contestTitle(id))
        .filter((title): title is string => !!title),
    ),
  ];
  const place = read.place();
  if (!f.electionDate || !offices.length || !place) return null;
  return story(
    "election-notice",
    {
      place: read.fact(place),
      date: read.fact(spokenDate(f.electionDate), ...ids),
      office: read.fact(joinList(offices, "and"), ...ids),
    },
    ["place", "date", "office"],
  );
};

/** The race's count by person, from the result row's totals (empty where it holds none). */
function totalsOf(f: Record<string, string>): Record<string, number> {
  let totals: Record<string, number> = {};
  try {
    totals = JSON.parse(f.totals ?? "{}") as Record<string, number>;
  } catch {
    totals = {};
  }
  return totals;
}

/**
 * The race's field: who ranked where in its count, how many seats it fills, who won them and whether it
 * had no opposition, and the one the winner beat (read from this race's own count).
 */
function fieldOf(
  read: Reader,
  f: Record<string, string>,
  contest: ContestRow | undefined,
  totals: Record<string, number>,
) {
  const ranked = Object.entries(totals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  // A race that fills several seats at once (vote for N) is one story that
  // names its winners together, from the race's own count: everyone who did
  // not miss the cut (Words lead, Nov 13, rule 30).
  const seats = num(f.seats) ?? 1;
  // A seat's record names as out only those who filed for that seat, so a
  // race for several seats reads its winners from each seat's result (a tie
  // at the cut is settled by the place's law, not by the totals) and the
  // first who missed from the whole race's count.
  const seatWinners =
    seats > 1 && contest
      ? atLargeGroup(read.api, contest).flatMap((seat) => {
          const won = read.row<{ winnerId?: string | null }>(
            VOTING_MODULE_ID,
            "results",
            `result:${seat.id}`,
          )?.winnerId;
          return won ? [won] : [];
        })
      : [];
  const seated =
    seats > 1
      ? ranked.map(([id]) => id).filter((id) => seatWinners.includes(id))
      : [f.winnerId ?? ""];
  // A story told as one winner's own (the player's result, src/bench/
  // archive-words.ts) names that winner first, so "A, B, C and two others"
  // never leaves them among the others.
  const winners =
    f.subjectId && seated.includes(f.subjectId)
      ? [f.subjectId, ...seated.filter((id) => id !== f.subjectId)]
      : seated;
  // No more names on the ballot than seats is a race without opposition,
  // for one seat or several (rules 32 and the Words lead's read, Nov 14).
  const unopposed = ranked.length <= seats;
  // The one the winner beat: first among those who missed the cut, read from
  // this race's own count (in an at-large race the other winners were seated
  // too).
  const beaten = unopposed
    ? null
    : seats > 1
      ? (ranked
          .map(([id]) => ({ id }))
          .find(({ id }) => !winners.includes(id)) ?? null)
      : beatenRunnerUp(f, f.winnerId ?? "");
  const rival = beaten && read.name(beaten.id) ? beaten.id : undefined;
  const cast = ranked.reduce((sum, [, votes]) => sum + votes, 0);
  return { ranked, seats, winners, unopposed, rival, cast };
}

/** How each person in the story is named: by last name, and the headline's shorter or fuller form. */
function namesOf(
  read: Reader,
  contest: ContestRow | undefined,
  winners: readonly string[],
  rival: string | undefined,
) {
  // Each person in the story is named in full once, then by last name; two
  // who share a last name keep their full names (rule 31). A headline also
  // keeps full names where two of the day's winners share a last name.
  const named = [...winners, ...(rival ? [rival] : [])].filter((id) =>
    read.name(id),
  );
  const families = named.map((id) => familyOf(read, id));
  const last = (id: string) => {
    const family = familyOf(read, id);
    return families.filter((other) => other === family).length > 1
      ? read.name(id)!
      : family;
  };
  const dayWinners = contest ? winnersOn(read, contest.electionDate) : [];
  const short = (id: string) => {
    const family = familyOf(read, id);
    return dayWinners.some(
      (other) => other !== id && familyOf(read, other) === family,
    )
      ? read.name(id)!
      : last(id);
  };
  return { last, short };
}

/** Where and when the race was: its office as a person says it, the day of the count, who voted and the town. */
function whereOf(
  read: Reader,
  f: Record<string, string>,
  contest: ContestRow | undefined,
  cite: string,
) {
  const officeId = contest?.officeId;
  const district = seatFacts(read, contest?.seatId).district?.text;
  // The office as a person says it (rule 34): lower case, its district
  // before it where the seat is numbered ("District 5 commissioner").
  const said = f.office
    ? `${district ? `District ${district} ` : ""}${officeWords(read.contestOffice(f.contestId, f.office)!)}`
    : null;
  // The day of the count as the paper says it a few days on: the weekday
  // within the week, the date after.
  const day = read.happened
    ? Number(
        (Date.parse(read.story.date) - Date.parse(read.happened)) / 86_400_000,
      ) < 7
      ? `on ${WEEKDAYS[new Date(`${read.happened}T12:00:00Z`).getUTCDay()]}`
      : `on ${spokenDate(read.happened)}`
    : null;
  // Who voted: the people the count kept as turning out, where the race is
  // the town's own count; a wider race is told by its votes (rule 36). A
  // race without opposition prints no total.
  const result = read.row<{
    namedTurnout?: number;
    countedTurnout?: number;
    placeVotes?: Record<string, number>;
  }>(VOTING_MODULE_ID, "results", `result:${cite}`);
  const voters =
    result && !Object.keys(result.placeVotes ?? {}).length
      ? Math.round((result.namedTurnout ?? 0) + (result.countedTurnout ?? 0))
      : 0;
  const town =
    !district && (contest?.level === "city" || contest?.level === "township")
      ? read.place()
      : null;
  return { officeId, said, day, voters, town };
}

/** How the winner stood: the others seated, how far behind the last winner the rival was, the body and the winner's share. */
function marginOf(
  read: Reader,
  f: Record<string, string>,
  race: {
    totals: Record<string, number>;
    winners: readonly string[];
    rival: string | undefined;
    cast: number;
    ranked: readonly (readonly [string, number])[];
  },
  officeId: string | undefined,
) {
  const { totals, winners, rival, cast } = race;
  const shown = winners.filter((id) => read.name(id));
  const lastWinner = winners.at(-1);
  const behind =
    rival && lastWinner !== undefined
      ? (totals[lastWinner] ?? 0) - (totals[rival] ?? 0)
      : 0;
  const body = read.body(officeId);
  const winnerVotes = f.winnerId ? totals[f.winnerId] : undefined;
  const share =
    cast > 0 && winnerVotes !== undefined ? (winnerVotes / cast) * 100 : null;
  return { shown, behind, body, winnerVotes, share };
}

/** A race's result: the winner and, when one is named, who they beat. */
const electionResult: Builder = (read, f) => {
  const totals = totalsOf(f);
  // Nobody filed: the count names no winner and no votes.
  if (!f.winnerId && !Object.keys(totals).length)
    return story(
      "unfilled",
      f.office
        ? {
            office: read.fact(
              read.contestOffice(f.contestId, f.office)!,
              f.contestId ?? "",
            ),
          }
        : {},
      ["office"],
      f.contestId,
    );
  const contest = read.row<ContestRow>(
    ELECTIONS_MODULE_ID,
    "contests",
    f.contestId,
  );
  const cite = f.contestId ?? "";
  const { ranked, seats, winners, unopposed, rival, cast } = fieldOf(
    read,
    f,
    contest,
    totals,
  );
  const { last, short } = namesOf(read, contest, winners, rival);
  const { officeId, said, day, voters, town } = whereOf(read, f, contest, cite);
  const { shown, behind, body, winnerVotes, share } = marginOf(
    read,
    f,
    { totals, winners, rival, cast, ranked },
    officeId,
  );
  return story(
    "election",
    {
      ...read.who(f.winnerId, "name", false),
      ...(f.winnerId && read.name(f.winnerId)
        ? {
            last: read.fact(last(f.winnerId), f.winnerId),
            short: read.fact(short(f.winnerId), f.winnerId),
          }
        : {}),
      ...read.who(rival, "opponent"),
      ...(rival ? { rival: read.fact(last(rival), rival, cite) } : {}),
      ...(said ? { office: read.fact(said, cite) } : {}),
      ...(town ? { place: read.fact(town, cite) } : {}),
      ...(day ? { day: read.fact(day, cite) } : {}),
      won: read.yes(),
      ...(unopposed ? { unopposed: read.fact("yes", cite) } : {}),
      ...(seats > 1
        ? {
            atLarge: read.fact("yes", cite),
            winners: read.fact(listed(shown.map((id) => read.name(id)!)), cite),
            lasts: read.fact(listed(shown.map(short)), cite),
            seats: read.fact(count(seats), cite),
            ...(body ? { body: read.fact(body, officeId!) } : {}),
            ...(rival && behind > 0
              ? {
                  ordinal: read.fact(ordinal(seats + 1), cite),
                  margin: read.fact(
                    `${count(behind)} ${behind === 1 ? "vote" : "votes"}`,
                    cite,
                  ),
                }
              : {}),
          }
        : unopposed
          ? {}
          : {
              contested: read.fact("yes", cite),
              ...(rival && winnerVotes !== undefined
                ? {
                    count: read.fact(
                      `${figure(winnerVotes)} ${winnerVotes === 1 ? "vote" : "votes"} to ${figure(totals[rival] ?? 0)}`,
                      cite,
                    ),
                  }
                : {}),
              // A share means something only in a race for one seat
              // between two or more (rule 33): a whole number, in words;
              // under half, with the size of the field it led.
              ...(share !== null
                ? {
                    percent: read.fact(`${Math.round(share)} percent`, cite),
                    ...(share < 50
                      ? { field: read.fact(count(ranked.length), cite) }
                      : {}),
                  }
                : {}),
            }),
      ...concessionFacts(read, f.contestId, rival),
      ...(unopposed
        ? {}
        : voters > 0
          ? {
              number: read.fact(count(voters), cite),
              voters: read.fact("yes", cite),
            }
          : cast > 1
            ? {
                number: read.fact(count(cast), cite),
                cast: read.fact("yes", cite),
              }
            : {}),
    },
    ["name"],
    f.winnerId,
    raceTurn(read, contest),
  );
};

/** Who won each race the town counted on one day, from the elections engine's results. */
function winnersOn(read: Reader, date: string): string[] {
  return read
    .query<ContestRow>(ELECTIONS_MODULE_ID, "contests", "byDate", [date])
    .flatMap((row) => {
      const won = read.row<{ winnerId?: string | null }>(
        VOTING_MODULE_ID,
        "results",
        `result:${row.id}`,
      )?.winnerId;
      return won ? [won] : [];
    });
}

/**
 * Which of the town's outlets that printed a race this story is, in the
 * order of their ids: each takes its own wordings (rule 37), and a town with
 * one paper takes none by turn. An at-large race may be printed from any of
 * its seats' records.
 */
function raceTurn(
  read: Reader,
  contest: ContestRow | undefined,
): number | undefined {
  if (!contest || !read.core.modules.has(PRESS_MODULE_ID)) return undefined;
  const outlets = new Set<string>();
  for (const seat of atLargeGroup(read.api, contest))
    for (const row of read.query<{ outletId: string }>(
      PRESS_MODULE_ID,
      "stories",
      "byWire",
      [`election-result:${seat.id}`],
    ))
      outlets.add(row.outletId);
  // A town with one paper has no other outlet's wording to differ from, so
  // its stories take the composer's own pick by story, not all the first.
  if (outlets.size < 2) return undefined;
  const mine = /^printed:(.+?):election-result:/.exec(read.story.id)?.[1];
  return Math.max(0, [...outlets].sort().indexOf(mine ?? ""));
}

/** A vote count as a paper prints it, always in figures: "23 votes to 5". */
const figure = (value: number) =>
  new Intl.NumberFormat("en-US").format(Math.round(value));

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** A person's or a named official's last name, from their record. */
function familyOf(read: Reader, id: string): string {
  const person = read.core.people.get(id as EntityId);
  if (person) return person.familyName;
  return read.term(id)?.identity.familyName ?? read.name(id) ?? "";
}

/**
 * An office title as a sentence says it (rule 34): "Council member" is
 * "council member", "County assessor" "county assessor"; an abbreviation
 * ("U.S.") keeps its capitals.
 */
function officeWords(title: string): string {
  return title
    .split(" ")
    .map((word) =>
      /^[A-Z.]+$/.test(word) && word.length > 1 ? word : word.toLowerCase(),
    )
    .join(" ");
}

/** Up to three names, then how many more (rule 30): "A, B, C and two others". */
function listed(names: readonly string[]): string {
  if (names.length <= 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  const more = names.length - 3;
  return `${names.slice(0, 3).join(", ")} and ${count(more)} ${more === 1 ? "other" : "others"}`;
}

/**
 * Whether the runner-up conceded on the call after the count, or would not
 * that night, from the press's concession record (press.ts,
 * reportConcession): a concession on the record by the day the story is
 * read says so; a refusal says so until a concession follows it.
 */
function concessionFacts(
  read: Reader,
  contestId: string | undefined,
  rival: string | undefined,
): Facts {
  if (!contestId || !rival) return {};
  for (const [said, key] of [
    ["yes", "conceded"],
    ["no", "declined"],
  ] as const) {
    const id = `concession:${contestId}:${rival}:${said}`;
    const record = read.core.durableLog.get(id as EntityId);
    // The fact is the word the sentence turns on, so the paper does not take
    // the sentence for a repeat of the runner-up's name.
    if (record && record.date <= read.story.date)
      return { [key]: read.fact("concede", id) };
  }
  return {};
}

/**
 * Where a race's seat is, as its story says it, from the seat's record: its
 * district's number where the record numbers it ("State Senate District 4",
 * "004" say District 4), or that the seat is at large where the record says
 * so or its office's other seats have districts. A seat its office holds
 * alone (a mayor, a governor, a state's one member of Congress) is the
 * office, and a seat elected by the whole body's voters, all at large, says
 * nothing more. A district the record names by place ("1st Barnstable
 * District") or as a ward is not numbered, and its story names the office
 * only (SG-GOV-named-district-story).
 */
function seatFacts(read: Reader, seatId: string | undefined): Facts {
  type Seat = {
    officeId: string;
    district: string | null;
    districtName?: string;
  };
  const seat = read.row<Seat>(OFFICES_MODULE_ID, "seats", seatId);
  if (!seat) return {};
  const all = read.query<Seat>(OFFICES_MODULE_ID, "seats", "byOffice", [
    seat.officeId,
  ]);
  if (all.length < 2) return {};
  const name = seat.districtName ?? seat.district ?? "";
  if (
    /large/i.test(name) ||
    (!seat.district && all.some((other) => other.district))
  )
    return { atLarge: read.fact("yes", seatId ?? "") };
  if (!seat.district) return {};
  const ward =
    read.row<{ seatTerm?: string }>(OFFICES_MODULE_ID, "offices", seat.officeId)
      ?.seatTerm === "ward";
  const district = ward
    ? null
    : /(?:^|\bDistrict )(\d+[A-Z]?|[A-Z])$/
        .exec(name)?.[1]
        ?.replace(/^0+(?=\w)/, "");
  if (district && district !== "0")
    return { district: read.fact(district, seatId ?? "") };
  // stopgapId: SG-GOV-named-district-story (a district named by place or a ward prints the office only)
  read.api.stopgap("SG-GOV-named-district-story");
  return {};
}

/** A party primary held for a race. */
const primary: Builder = (read, f) => {
  const office = read.contestTitle(f.contestId);
  return story(
    "primary",
    {
      ...(office ? { office: read.fact(office, f.contestId ?? "") } : {}),
      date: read.date(),
    },
    ["office"],
  );
};

/** A winner sworn in. */
const tookOffice: Builder = (read, f) => {
  const named = read.who(f.winnerId, "name", false);
  // A seat whose new holder this world knows by no name (another state's
  // sampled seat) is told by its title and its state: "A new State Senator
  // from Texas took the oath of office."
  const state = named.name ? null : read.place(f.seatId?.split(":")[1]);
  // Who held the seat before (the seat's last ended term, when it was
  // someone else), how the new holder came to it, and how the seat opened.
  const ended = read
    .query<TermRow>(OFFICES_MODULE_ID, "terms", "bySeatStatus", [
      f.seatId ?? "",
      "ended",
    ])
    .filter((term) => term.endDate && term.endDate <= read.happened)
    .sort((a, b) => (b.endDate ?? "").localeCompare(a.endDate ?? ""))[0];
  // With no term ended in play, the seat's last holder before day one, from
  // the seat's history (each seat reached before the start; the offices
  // table holds those terms only once someone opens them).
  const reached = ended
    ? undefined
    : historyOf(
        read.core,
        { nation: true },
        { kinds: ["office.seat-reached"], through: read.happened },
      )
        .filter((event) => event.facts?.seatId === f.seatId)
        .at(-1);
  const holder = reached?.personIds[0]
    ? read.core.people.get(reached.personIds[0])
    : undefined;
  const earlier = ended
    ? {
        personId: ended.personId,
        name: `${ended.identity.givenName} ${ended.identity.familyName}`,
        recordId: ended.id,
      }
    : holder && reached
      ? {
          personId: holder.id,
          name: `${holder.givenName} ${holder.familyName}`,
          recordId: reached.id,
        }
      : undefined;
  const before =
    earlier &&
    earlier.personId !== f.winnerId &&
    earlier.name !== named.name?.text
      ? earlier.name
      : null;
  const vacancy = read.row<VacancyRow>(
    OFFICES_MODULE_ID,
    "vacancies",
    f.vacancyId,
  );
  const by = appointerWords(/^appointed by (.+)$/i.exec(f.how ?? "")?.[1]);
  return story(
    "took-office",
    {
      ...named,
      ...(before ? { before: read.fact(before, earlier!.recordId) } : {}),
      ...(by ? { by: read.fact(by, f.vacancyId ?? "") } : {}),
      ...(vacancy?.cause === "death"
        ? { died: read.fact("yes", vacancy.id) }
        : vacancy?.cause === "moved away"
          ? { moved: read.fact("yes", vacancy.id) }
          : {}),
      // The day the seat fell empty, from the vacancy's own row.
      ...(vacancy?.since
        ? { vacated: read.fact(spokenDate(vacancy.since), vacancy.id) }
        : {}),
      ...(f.office ? { office: read.fact(f.office, f.seatId ?? "") } : {}),
      ...(state && f.office
        ? {
            post: read.fact(f.office, f.seatId ?? ""),
            place: read.fact(state, f.seatId ?? ""),
          }
        : {}),
    },
    named.name ? ["name", "office"] : ["post", "place"],
    f.winnerId,
  );
};

/** A seat left empty, and why. */
const vacancy: Builder = (read, f) => {
  const office = read.officeTitle(f.officeId);
  // Another state's seat is told by its title and its state ("A U.S.
  // Senator from Minnesota"), never by a bare title a reader here would take
  // for their own.
  const elsewhere = office ? null : read.officeElsewhere(f.officeId);
  const holder = read.first();
  const cause = f.cause === "death" ? "died" : f.cause ? "left" : "";
  // How the seat is filled: the vacancy's own row keeps the rule that applied
  // (who appoints, the date of a special election).
  const row = read.row<VacancyRow>(
    OFFICES_MODULE_ID,
    "vacancies",
    read.sourceId.replace(/^seat-vacated:/, "vacancy:"),
  );
  const method = row?.rule.method;
  const by = appointerWords(row?.rule.appointedBy);
  const successor = appointerWords(row?.rule.successor);
  const election =
    row?.electionDate &&
    (method === "special-election" || method === "appointment-then-special")
      ? row.electionDate
      : undefined;
  return story(
    "vacancy",
    {
      ...read.who(holder, "name", false),
      ...(by &&
      (method === "appointment" || method === "appointment-then-special")
        ? {
            appointed: read.fact("yes", row?.id ?? ""),
            by: read.fact(by, row?.id ?? ""),
            ...(method === "appointment-then-special"
              ? { "then-special": read.yes() }
              : {}),
          }
        : {}),
      ...(method === "successor" && successor
        ? { successor: read.fact(successor, row?.id ?? "") }
        : {}),
      ...(method === "remains-vacant"
        ? {
            empty: read.yes(),
            ...(row?.since
              ? { since: read.fact(spokenDate(row.since), row.id) }
              : {}),
          }
        : {}),
      ...(election
        ? { when: read.fact(spokenDate(election), row?.id ?? "") }
        : {}),
      ...(office ? { office: read.fact(office, f.officeId ?? "") } : {}),
      ...(elsewhere
        ? {
            post: read.fact(elsewhere.title, f.officeId ?? ""),
            place: read.fact(elsewhere.state, f.officeId ?? ""),
          }
        : {}),
      ...(cause ? { [cause]: read.yes() } : {}),
      ...(f.rule === "special-election" ? { special: read.yes() } : {}),
    },
    office ? ["office"] : ["post", "place"],
    holder,
  );
};

/**
 * A reporter's story exposing an official's act: a bribe the corruption
 * engine recorded them taking, or a vote to award a contract to a firm they
 * or their family own.
 */
const exposed: Builder = (read, f) => {
  const id = read.first();
  const acts = Object.values(f);
  const office = id ? read.officeOf(id) : null;
  const conflict = acts.includes("conflict-of-interest");
  const firm = conflict ? read.organization(f.organizationId) : null;
  // The same official's earlier votes for the same firm that a paper
  // exposed, each award once however many outlets ran it: a repeat is told
  // as the time it is, not in the first story's words (one council member's
  // six votes for a family firm, six times in the same words in one paper,
  // Cogswell, North Dakota, seed paper-nov1:1).
  const award = (facts: Readonly<Record<string, string>> | undefined) =>
    Object.keys(facts ?? {}).find((key) => key.startsWith("award:"));
  const mine = award(f);
  const earlier = new Set<string>();
  const when = read.happened || read.story.date;
  const exposures =
    conflict && firm && id && mine
      ? historyOf(
          read.core,
          { person: id as PersonId },
          { kinds: ["press.exposed"] },
        ).filter((row) => row.personIds[0] === id)
      : [];
  // This story's own finding: two found the same day are told in award
  // order, so the first is not called the second (Wall, South Dakota, seed
  // conflict-scan-1).
  const found =
    exposures.find((row) => award(row?.facts) === mine)?.date ?? when;
  for (const row of exposures) {
    const theirs = award(row?.facts);
    if (
      row &&
      theirs &&
      theirs !== mine &&
      row.personIds[0] === id &&
      row.facts?.organizationId === f.organizationId &&
      row.date <= when &&
      (row.date < found || (row.date === found && theirs < (mine ?? "")))
    )
      earlier.add(theirs);
  }
  const time = earlier.size + 1;
  return story(
    "exposed",
    {
      ...read.who(id, "name", false),
      ...(office ? { office: read.fact(office) } : {}),
      ...(acts.includes("bribe-taken") ? { bribe: read.yes() } : {}),
      ...(acts.includes("bribe-offered") ? { offered: read.yes() } : {}),
      ...(conflict && firm
        ? { firm: read.fact(firm, f.organizationId ?? "") }
        : {}),
      ...(conflict && time > 1 && firm
        ? {
            again: read.yes(),
            ordinal: read.fact(TIMES[time] ?? `${ordinalOf(time)}`),
          }
        : conflict
          ? { conflict: read.yes() }
          : {}),
    },
    ["name"],
    id,
  );
};

/** The time something happened, as a paper says it ("second", "fifth"). */
const TIMES: readonly (string | undefined)[] = [
  undefined,
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
];

/**
 * A recorded bribe that someone who learned of it took to the press, or an
 * offer an official turned down and told the press of: told as the exposure
 * it is.
 */
const scandalReported: Builder = (read, f) =>
  exposed(read, {
    ...f,
    // An official told the press of an offer they turned down: the offer is the story.
    crime: f.attempt ? "bribe-offered" : "bribe-taken",
  });

/** An appointment to a public post. */
const appointed: Builder = (read, f) => {
  const id = read.first();
  return story(
    "appointed",
    {
      ...read.who(id, "name", false),
      ...(f.post ? { post: read.fact(spaced(f.post)) } : {}),
      ...read.who(f.appointedBy, "by"),
    },
    ["name", "post"],
    id,
  );
};

/** A chamber choosing who leads it: its presiding post first, else any post filled. */
const chamber: Builder = (read, f) => {
  const officeId = read.sourceId.match(
    /^chamber-organized:(.+):\d{4}-\d{2}-\d{2}$/,
  )?.[1];
  const body = read.body(officeId);
  const posts = Object.entries(f).filter(
    ([post, holder]) =>
      post !== "level" && post !== "mid-term" && read.name(holder),
  );
  const [post, holder] =
    posts.find(([key]) => /^(?:speaker|president)$/.test(key)) ??
    posts[0] ??
    [];
  // The party leaders chosen with the presiding officer.
  const leader = (key: string) =>
    f[key] && f[key] !== holder && read.name(f[key])
      ? { text: read.name(f[key])!, id: f[key]! }
      : null;
  const majority = leader("majority-leader");
  const minority = leader("minority-leader");
  return story(
    "chamber",
    {
      ...read.who(holder, "name", false),
      ...(majority ? { majority: read.fact(majority.text, majority.id) } : {}),
      ...(minority ? { minority: read.fact(minority.text, minority.id) } : {}),
      ...(post ? { post: read.fact(spaced(post)) } : {}),
      ...(post && /^(?:speaker|president)$/.test(post)
        ? { presides: read.yes() }
        : {}),
      ...(f["mid-term"] ? { "mid-term": read.yes() } : {}),
      ...(body ? { body: read.fact(body, officeId ?? "") } : {}),
    },
    ["name", "post"],
    holder,
  );
};

/** A probate court closing an estate. */
const estate: Builder = (read, f) =>
  story(
    "estate",
    { ...read.who(f.decedentId, "name", false), date: read.date() },
    ["name"],
    f.decedentId,
  );

/** A recall petition filed, or a recall's outcome. */
const recall: Builder = (read, f) => {
  const outcome = f.outcome;
  // The petition's count on its due day: how many signed and how many the
  // law required, and, where the member's answer moved it, how many fewer
  // signed than would have without it (the count's reasons cite the answer).
  const signed = num(f.signatures);
  const required = num(f.required);
  const before = num(f.before);
  const answers = (f.answerIds ?? "").split(" ").filter(Boolean);
  const moved =
    signed !== undefined && before !== undefined && before > signed
      ? before - signed
      : undefined;
  return story(
    read.kind === "recall-petition" ? "recall-petition" : "recall",
    {
      ...read.who(f.memberId),
      ...(outcome === "removed" || outcome === "kept" || outcome === "on-ballot"
        ? { [outcome]: read.yes() }
        : outcome === "failed"
          ? { short: read.yes() }
          : {}),
      ...(num(f.remove) !== undefined && num(f.keep) !== undefined
        ? {
            count: read.fact(
              `${count(num(f.keep)!)} to ${count(num(f.remove)!)}`,
            ),
          }
        : {}),
      ...(signed !== undefined && required !== undefined
        ? {
            signatures: read.fact(count(signed)),
            required: read.fact(count(required)),
          }
        : {}),
      ...(moved !== undefined && answers.length
        ? {
            "answer-moved": read.fact("yes", ...answers),
            fewer: read.fact(count(moved), ...answers),
          }
        : {}),
    },
    ["name"],
    f.memberId,
  );
};

/** A party choosing its chair. */
const partyChair: Builder = (read, f) => {
  const label = f.partyId?.split(":").at(-1);
  const party = label
    ? partyName(spaced(label).replace(/^./, (c) => c.toUpperCase()))
    : null;
  return story(
    "party-chair",
    {
      ...read.who(f.chosenId, "name", false),
      ...(party ? { party: read.fact(party, f.partyId ?? "") } : {}),
    },
    ["name", "party"],
    f.chosenId,
  );
};

/** A step in a criminal case: charged, held or released, convicted, sentenced. */
const court: Builder = (read, f) => {
  const id = read.first();
  const months = num(f.custodyMonths);
  const stage = read.kind.slice("justice.".length);
  const bail =
    stage === "bail-set" ||
    stage === "pretrial" ||
    stage === "held-before-trial";
  return story(
    bail ? "bail" : (stage as StoryKind),
    {
      ...read.who(id, "name", false),
      ...(f.offense ? { crime: read.fact(spaced(f.offense)) } : {}),
      ...(months ? { term: read.fact(`${count(months)} months`) } : {}),
      ...(bail
        ? /released/.test(f.decision ?? "")
          ? { released: read.yes() }
          : f.decision === "held"
            ? { held: read.yes() }
            : num(f.bailMinor)
              ? { money: read.fact(dollars(num(f.bailMinor)!)) }
              : {}
        : {}),
    },
    ["name"],
    id,
  );
};

/** An officeholder's act in office: a session attended, an order, an address, clemency. */
const officeAct: Builder = (read, f) => {
  const id = read.first();
  let choice: Record<string, unknown> = {};
  try {
    choice = JSON.parse(f.choice ?? "{}") as Record<string, unknown>;
  } catch {
    choice = {};
  }
  const flags: Record<string, boolean> = {
    [f.entry ?? "act"]: true,
    attended: choice.attend === true,
    missed: choice.attend === false,
    granted: choice.grant === true,
    denied: choice.grant === false,
    revoked: choice.revoke === true,
    issued: choice.kind === "order" && choice.revoke === false,
  };
  return story(
    "office-act",
    {
      ...read.who(id),
      ...Object.fromEntries(
        Object.entries(flags)
          .filter(([, on]) => on)
          .map(([key]) => [key, read.yes()]),
      ),
    },
    ["name"],
    id,
  );
};

/** A business's record: closed, cut staff, changed hands, opened. */
const business =
  (kind: StoryKind): Builder =>
  (read, f) => {
    const id =
      f.organizationId ??
      Object.keys(f)
        .find((k) => k.startsWith("organization:organization_"))
        ?.split(":")[1] ??
      read.story.topic ??
      "";
    const name = read.organization(id);
    const jobs = num(f.jobsLost);
    return story(
      kind,
      {
        ...(name ? { subject: read.fact(name, id) } : {}),
        ...(jobs ? { number: read.fact(count(jobs)) } : {}),
        year: read.fact(read.story.date.slice(0, 4)),
        ...businessExtras(read, kind, id, f),
      },
      ["subject"],
    );
  };

/** Why a business closed, as a flag the banks read, from the reason its books kept. */
function closingWhy(reason: string | undefined): string | null {
  if (reason === "owner-retiring") return "retiring";
  if (reason === "no-successor") return "no-successor";
  if (reason === "losses-kept") return "losses";
  return reason?.startsWith("finance.unfunded") ? "broke" : null;
}

/**
 * What else the books say of a business, by the kind of story: what it does,
 * how many still work there, who owns it now, how long it was open.
 */
function businessExtras(
  read: Reader,
  kind: StoryKind,
  id: string,
  f: Record<string, string>,
): Facts {
  const industry = read.industry(id);
  const extras: Facts = industry ? { industry: read.fact(industry, id) } : {};
  if (kind === "staff-cut") {
    // The staff the business has after the cut, which its jobs engine kept on
    // the record with the event (the staff it has changes day to day).
    const staff = Math.round(num(f.staffAfter) ?? 0);
    if (staff > 1) extras.staff = read.fact(count(staff), id);
  }
  if (kind === "owner-changed") {
    const handover = read.row<{
      fromId: string;
      toId: string;
      cause: string;
    }>(BUSINESS_MODULE_ID, "successions", `succession:${id}:${read.happened}`);
    const owner = read.name(handover?.toId);
    const previous = read.name(handover?.fromId);
    if (handover && owner) extras.owner = read.fact(owner, handover.toId);
    if (handover && previous) {
      extras.previous = read.fact(previous, handover.fromId);
      if (handover.cause === "died") extras.died = read.yes();
    }
  }
  if (kind === "closing") {
    const founded =
      read.row<{ foundedAt: string }>(BUSINESS_MODULE_ID, "ages", id)
        ?.foundedAt ??
      read.row<{ date: string }>(BUSINESS_MODULE_ID, "foundings", id)?.date;
    const years = founded
      ? yearsBetween(founded, read.happened || read.story.date)
      : 0;
    if (years >= 2) extras.years = read.fact(count(years), id);
    // A business open less than two years: the month it opened.
    else if (founded) extras.opened = read.fact(monthYear(founded), id);
    // Why it closed, as the business's books recorded it, and who owned it.
    const why = closingWhy(
      read.core.finance.businesses.get(id)?.closingReasonKey,
    );
    if (why) extras[why] = read.yes();
    const owner = read.name(
      read.row<{ ownerId: string }>(
        BUSINESS_MODULE_ID,
        "closures",
        `closure:${id}`,
      )?.ownerId,
    );
    if (owner) extras.owner = read.fact(owner, id);
  }
  if (kind === "opening") {
    const founding = read.row<{ staff: number; founderId?: string }>(
      BUSINESS_MODULE_ID,
      "foundings",
      id,
    );
    const staff = founding?.staff;
    if (staff && staff > 1) extras.staff = read.fact(count(staff), id);
    // Who started it, when the founder is a person the records name.
    const founder = read.name(founding?.founderId);
    if (founder) extras.owner = read.fact(founder, founding!.founderId!);
    const where = read.place();
    if (where) extras.place = read.fact(where);
  }
  return extras;
}

/**
 * A public employer's staffing that a law's budget changed (a school system
 * posting teaching jobs, or laying staff off): told as a layoff where it
 * laid people off, else as hiring.
 */
const staffing: Builder = (read, f) => {
  const name = read.organization(f.organizationId);
  const laidOff = num(f.laidOff) ?? 0;
  const posted = num(f.posted) ?? 0;
  const jobs = laidOff > 0 ? laidOff : posted;
  if (!(jobs > 0)) return null;
  return story(
    laidOff > 0 ? "staff-cut" : "hiring",
    {
      ...(name ? { subject: read.fact(name, f.organizationId ?? "") } : {}),
      number: read.fact(count(jobs), f.lawId ?? ""),
    },
    ["subject"],
  );
};

/** The clerk's check of a candidate's petition: on the ballot, or short of it. */
const petitionChecked: Builder = (read, f) => {
  const id = read.first();
  const valid = num(f.valid);
  const needed = num(f.needed);
  return story(
    "petition-check",
    {
      ...read.who(id, "name", false),
      ...(f.office
        ? {
            office: read.fact(
              read.contestOffice(f.contestId, f.office)!,
              f.contestId ?? "",
            ),
          }
        : {}),
      ...(f.status === "on-ballot" || f.status === "short"
        ? { [f.status]: read.yes() }
        : {}),
      ...(valid !== undefined && needed !== undefined
        ? {
            signatures: read.fact(count(valid), f.petitionId ?? ""),
            required: read.fact(count(needed), f.petitionId ?? ""),
          }
        : {}),
    },
    ["name", "office"],
    id,
  );
};

/** A budget line's name as a sentence says it ("public welfare"). */
const lineWords = (line: string) => {
  const name = lineName(line);
  return name ? name.charAt(0).toLowerCase() + name.slice(1) : undefined;
};

/** The President's budget request: the line it changes most, by its sign. */
const budgetRequest: Builder = (read, f) => {
  const id = read.first();
  const [line, delta] =
    Object.entries(f)
      .map(([key, value]) => [key, num(value)] as const)
      .filter(([key, value]) => lineWords(key) && value)
      .sort((a, b) => Math.abs(b[1]!) - Math.abs(a[1]!))[0] ?? [];
  return story(
    "budget-request",
    {
      ...read.who(id, "name", false),
      ...(line && delta
        ? {
            purpose: read.fact(lineWords(line)!),
            [delta < 0 ? "cut" : "added"]: read.yes(),
          }
        : {}),
    },
    ["name"],
    id,
  );
};

/** The President's address to Congress: the stand it takes most firmly. */
const jointAddress: Builder = (read, f) => {
  // The calendar's address is the federal engine's one record; the story
  // director's telling is written on it, and a record that carries what was
  // said is told as the address (Reader R1b).
  if (f["address:president"]) return address(read, f);
  const id = read.first();
  const [question, position] =
    Object.entries(f)
      .map(([key, value]) => [key, num(value)] as const)
      .filter(([key, value]) => POLICIES[key] && value)
      .sort((a, b) => Math.abs(b[1]!) - Math.abs(a[1]!))[0] ?? [];
  return story(
    "joint-address",
    {
      ...read.who(id, "name", false),
      ...(question && position
        ? {
            purpose: read.fact(
              position > 0
                ? POLICIES[question]!.purpose
                : POLICIES[question]!.repealPurpose,
            ),
          }
        : {}),
    },
    ["name"],
    id,
  );
};

/** An official's trip to a town, and whether they met people there. */
const officialTrip: Builder = (read, f) => {
  const id = f.travelerId;
  const state = read.place(f.state);
  const town = f.town?.split(",")[0];
  return story(
    "trip",
    {
      ...read.who(id, "name", false),
      ...(town ? { place: read.fact(state ? `${town}, ${state}` : town) } : {}),
      ...(read.people.length > 1 ? { met: read.yes() } : {}),
    },
    ["name", "place"],
    id,
  );
};

/** A public works project finished: what it was for, who built it, what it cost. */
const ribbonCut: Builder = (read, f) => {
  const purpose = lineWords(f.line ?? "");
  const builder = read.organization(f.contractorId);
  const paid = num(f.paidMinor);
  return story(
    "ribbon-cut",
    {
      ...(purpose ? { purpose: read.fact(purpose, f.projectId ?? "") } : {}),
      ...(builder ? { subject: read.fact(builder, f.contractorId ?? "") } : {}),
      ...(paid ? { money: read.fact(dollars(paid)) } : {}),
    },
    ["purpose"],
  );
};

/** A governor's emergency declaration: the hazard, and the money moved. */
const emergency: Builder = (read, f) => {
  const id = read.first();
  const title = f.title ?? "";
  // A federal disaster title is kept in capitals ("SEVERE STORMS").
  const incident = title === title.toUpperCase() ? title.toLowerCase() : title;
  const moved = num(f.deltaMinor);
  return story(
    "emergency",
    {
      ...read.who(id, "name", false),
      ...(incident
        ? { incident: read.fact(incident, f.hazardRecordId ?? "") }
        : {}),
      ...(moved ? { money: read.fact(dollars(Math.abs(moved))) } : {}),
    },
    ["name"],
    id,
  );
};

/** A governor's disaster window closing with nothing declared: the act not taken, and the disaster it was about. */
const emergencyLapsed: Builder = (read, f) => {
  const id = read.first();
  // The disaster as the room says it ("the flood"), from the incident type on the record.
  const kind = f.incidentType?.toLowerCase().replace(/\//g, " or ");
  return story(
    "emergency-lapsed",
    {
      ...read.who(id, "name", false),
      ...(kind ? { disaster: read.fact(kind, f.hazardRecordId ?? "") } : {}),
    },
    ["disaster"],
    id,
  );
};

/** Who took an office by the line of succession, whether as acting, and whose place they took. */
const succession: Builder = (read, f) => {
  const id = read.first();
  const vacancy = read.row<VacancyRow>(
    OFFICES_MODULE_ID,
    "vacancies",
    (f.vacatedBy ?? "").replace(/^seat-vacated:/, "vacancy:"),
  );
  const left = read.row<TermRow>(OFFICES_MODULE_ID, "terms", f.previousTermId);
  return story(
    "succession",
    {
      ...read.who(id, "name", false),
      ...(f.title ? { office: read.fact(f.title, f.seatId ?? "") } : {}),
      ...(f.acting === "true" ? { acting: read.yes() } : {}),
      ...(left && vacancy
        ? {
            before: read.fact(
              `${left.identity.givenName} ${left.identity.familyName}`,
              left.id,
            ),
            vacated: read.fact(spokenDate(vacancy.since), vacancy.id),
            // One elected who died before the term began never held the office.
            ...(vacancy.cause === "death" && left.startDate <= vacancy.since
              ? { died: read.fact("yes", vacancy.id) }
              : {}),
          }
        : {}),
    },
    ["name", "office"],
    id,
  );
};

/** An official's answer to the people behind a recall petition. */
const recallReply: Builder = (read, f) =>
  story(
    "recall-reply",
    {
      ...read.who(f.memberId, "name", false),
      ...(f.answer === "answered" || f.answer === "dismissed"
        ? { [f.answer]: read.yes() }
        : {}),
    },
    ["name"],
    f.memberId,
  );

/** A ballot measure's count: approved or turned down, and the yes share. */
const measureResult: Builder = (read, f) => {
  const purpose = POLICIES[f.question ?? ""]?.purpose;
  const share = num(f.yesShare);
  const approved = f.approved === "true";
  return story(
    "measure-result",
    {
      ...(purpose ? { purpose: read.fact(purpose, f.measureId ?? "") } : {}),
      ...(share !== undefined
        ? { percent: read.fact(percent(share * 100)) }
        : {}),
      ...(approved
        ? { approved: read.yes(), passed: read.yes() }
        : { rejected: read.yes(), failed: read.yes() }),
    },
    ["purpose"],
  );
};

/** A bill sent to the executive's desk, and the day a decision is due. */
const presented: Builder = (read, f) =>
  story(
    "presented",
    {
      ...read.billFacts(f.billId, f.number),
      ...read.who(f.executiveId, "name", false),
      ...(f.signBy ? { date: read.fact(spokenDate(f.signBy)) } : {}),
    },
    ["designation", "name"],
    f.executiveId,
  );

/** An executive's line-item veto: how many items struck from which bill. */
const itemVeto: Builder = (read, f) => {
  const id = read.first();
  const items = (f.items ?? "").split(",").filter(Boolean).length;
  return story(
    "item-veto",
    {
      ...read.who(id, "name", false),
      ...read.billFacts(f.billId),
      ...(items ? { number: read.fact(count(items)) } : {}),
    },
    ["name", "designation"],
    id,
  );
};

/** A cause group's ad on a question: the group by its name, else by who formed it. */
const causeAd: Builder = (read, f) => {
  const name = read.organization(f.organizationId);
  const founder = f.organizationId?.match(
    /^organization:cause-group:([^:]+):/,
  )?.[1];
  // A group whose topic is no policy question is told by who paid.
  const facts = {
    ...(name ? { subject: read.fact(name, f.organizationId ?? "") } : {}),
    ...(name ? {} : read.who(founder, "name", false)),
    ...read.purpose(read.story.topic ?? ""),
  };
  return story("ad", facts, [facts.subject ? "subject" : "name"]);
};

/** What the project row says of homes finished: what kind, who built them, when work began, how many are below market. */
function builtExtras(
  read: Reader,
  f: Record<string, string>,
  units: number | undefined,
): Facts {
  const project = read.row<{
    id: string;
    kind: string;
    startedAt: string;
    builderId: string;
  }>(
    HOUSING_MODULE_ID,
    "projects",
    read.sourceId.replace(/^event:housing\.completed:/, ""),
  );
  const builder = read.organization(project?.builderId);
  const below = num(f.affordableUnits) ?? 0;
  const cite = project?.id ?? "";
  return {
    ...(project?.kind === "multi" && units && units > 1
      ? { apartments: read.fact("yes", cite) }
      : {}),
    ...(builder
      ? { subject: read.fact(builder, project?.builderId ?? "") }
      : {}),
    ...(project?.startedAt
      ? { began: read.fact(monthYear(project.startedAt), cite) }
      : {}),
    ...(units && below > 0 && below < units
      ? { affordable: read.fact(count(below), cite) }
      : {}),
    ...(units && units > 1 && below === units
      ? { "all-affordable": read.fact("yes", cite) }
      : {}),
  };
}

/** What the purchase row says of a home sold: the price, the down payment, the mortgage rate, and that the family had been renting. */
function saleExtras(read: Reader): Facts {
  const bought = /^event:housing\.purchase:(.+):(\d{4}-\d{2}-\d{2})$/.exec(
    read.sourceId,
  );
  const purchase = bought
    ? read.row<{
        id: string;
        priceMinor: number;
        downMinor: number;
        loanMinor: number;
        rate: number;
        rentBeforeMinor: number;
      }>(HOUSING_MODULE_ID, "purchases", `purchase:${bought[1]}:${bought[2]}`)
    : undefined;
  if (!purchase) return {};
  return {
    ...(purchase.priceMinor > 0
      ? { money: read.fact(dollars(purchase.priceMinor), purchase.id) }
      : {}),
    ...(purchase.downMinor > 0
      ? { down: read.fact(dollars(purchase.downMinor), purchase.id) }
      : {}),
    ...(purchase.loanMinor > 0 && purchase.rate > 0
      ? { percent: read.fact(percent(purchase.rate * 100), purchase.id) }
      : {}),
    ...(purchase.rentBeforeMinor > 0
      ? { renting: read.fact("yes", purchase.id) }
      : {}),
  };
}

/** A town's housing record: an eviction, a sale, homes built, a homeless count. */
const housing =
  (kind: StoryKind): Builder =>
  (read, f) => {
    const place = read.place();
    const family = read.first();
    const person = family
      ? read.core.people.get(family as EntityId)
      : undefined;
    const units = num(f.units);
    const homeless = num(f.homeless);
    return story(
      kind,
      {
        ...(place ? { place: read.fact(place) } : {}),
        date: read.date(),
        ...(kind === "home-sale" && person
          ? { family: read.fact(person.familyName, person.id) }
          : {}),
        ...(units ? { number: read.fact(count(units)) } : {}),
        ...(units && units > 1 ? { several: read.yes() } : {}),
        ...(homeless !== undefined
          ? { number: read.fact(count(homeless)) }
          : {}),
        ...(kind === "homes-built" ? builtExtras(read, f, units) : {}),
        ...(kind === "home-sale" ? saleExtras(read) : {}),
      },
      kind === "home-sale"
        ? ["family"]
        : kind === "eviction"
          ? ["place"]
          : ["number"],
    );
  };

/** A gift to a campaign, a public record: who gave how much, to whom. */
const campaignGift: Builder = (read, f) => {
  const amount = num(f.amountMinor);
  if (!amount) return null;
  // The race, what the campaign has raised in all, and the donor's own total.
  const office = read.contestTitle(f.contestId);
  const raised = num(f.raisedMinor);
  const given = num(f.totalMinor);
  return story(
    "campaign-gift",
    {
      ...read.who(f.donorId, "name", false),
      ...read.who(f.candidateId, "candidate", false),
      money: read.fact(dollars(amount)),
      ...(office ? { office: read.fact(office, f.contestId ?? "") } : {}),
      ...(raised && raised > amount
        ? { raised: read.fact(dollars(raised)) }
        : {}),
      ...(given && given > amount ? { total: read.fact(dollars(given)) } : {}),
    },
    ["name", "candidate", "money"],
  );
};

/**
 * A birth. One the town does not keep a record of (a birth in a place the
 * player can't see) reaches its papers only because a parent holds an office
 * there (press-topics.ts wireItem), so its story says who that parent is,
 * from their term (Words lead, Nov 16: a story printed because of who someone
 * is says who they are); without such a parent it is not printed here.
 */
const birth: Builder = (read, f) => {
  if (!read.core.durableLog.has(read.sourceId as EntityId)) {
    const holder = [f.motherId, f.otherParentId].find(
      (id) => id && read.officeWithRealm(id),
    );
    const office = holder ? read.officeWithRealm(holder) : null;
    if (!holder || !office) return null;
    const other = [f.motherId, f.otherParentId].find(
      (id) => id && id !== holder,
    );
    return story(
      "birth-elsewhere",
      {
        ...read.who(f.childId, "child", false),
        ...read.who(holder, "parent", false),
        ...read.who(other, "other-parent", false),
        // Before a name the title keeps its capitals; in a sentence it is a
        // common noun with its article (Words lead, Nov 16).
        office: read.fact(office.text, office.recordId),
        "office-a": read.fact(office.common, office.recordId),
        date: read.date(),
      },
      ["child", "parent", "office"],
      f.childId,
    );
  }
  const town = read.residence(f.childId);
  return story(
    "birth",
    {
      ...read.who(f.childId, "name", false),
      ...read.who(f.motherId, "parent"),
      ...read.who(f.otherParentId, "other"),
      ...(town ? { place: read.fact(town, f.childId ?? "") } : {}),
      date: read.date(),
    },
    ["name", "parent"],
    f.childId,
  );
};

/**
 * A government's treasury, which pays its public workers, named as the
 * government people say they worked for ("the government of Arizona", "the
 * federal government"), never as the account ("Arizona treasury"). Null for
 * any other employer.
 */
function governmentEmployer(
  read: Reader,
  organizationId: string | undefined,
): string | null {
  const org = organizationId
    ? read.core.organizations.get(organizationId as EntityId)
    : undefined;
  if (org?.kind !== "government-treasury") return null;
  const row = read.row<{ level: string; name: string }>(
    BUDGETS_MODULE_ID,
    "governments",
    organizationId!.replace(/^organization:treasury:/, ""),
  );
  if (!row) return null;
  if (row.level === "federal") return "the federal government";
  return `the government of ${row.level === "state" ? stateInSentence(row.name) : row.name}`;
}

/**
 * An obituary: who died, the age they reached and the town they lived in,
 * then the life's facts the records hold (words-paper-and-journal-everyday-
 * life; owner, Nov 1: "real ones with some good fluff"): where they were
 * born (the run's birth record, as the Journal reads it), the office they
 * served in (their term), where they last worked and for how long (their
 * latest work record), and the partner and
 * children who survive them (their family records, by name). A fact the
 * records do not hold is left out, never guessed.
 */
/** What a relative's own record calls someone, and what that makes the relative to them. */
const SURVIVOR_BY_THEIR_RECORD: Readonly<Record<string, "partner" | "child">> =
  { partner: "partner", parent: "child" };

/**
 * Someone's partner and children, partner first and then the children oldest
 * first, from the family records: the person's own, else each relative's
 * record of them (a relative who records them as a parent is their child).
 * A person filled in from the wider population can carry the family ties
 * with only the relatives holding the facts.
 */
export function survivorsOf(
  core: Readonly<CoreState>,
  person: Readonly<PersonState>,
): readonly {
  kinId: PersonId;
  relation: "partner" | "child";
  factId: string;
}[] {
  const own = familyFactsOf(person);
  const rows: {
    kinId: PersonId;
    relation: "partner" | "child";
    factId: string;
  }[] = [];
  for (const [kinId, row] of own)
    if (row.relation === "partner" || row.relation === "child")
      rows.push({ kinId, relation: row.relation, factId: row.factId });
  for (const kinId of [...person.familyIds].sort()) {
    if (own.has(kinId)) continue;
    const theirs = familyFactsOf(core.people.get(kinId)).get(person.id);
    const relation = theirs && SURVIVOR_BY_THEIR_RECORD[theirs.relation];
    if (relation) rows.push({ kinId, relation, factId: theirs.factId });
  }
  const born = (id: PersonId) => core.people.get(id)?.birthDate ?? "";
  return rows.sort(
    (a, b) =>
      (a.relation === b.relation ? 0 : a.relation === "partner" ? -1 : 1) ||
      born(a.kinId).localeCompare(born(b.kinId)) ||
      a.kinId.localeCompare(b.kinId),
  );
}

const death: Builder = (read) => {
  const id = read.first();
  const person = id ? read.core.people.get(id as EntityId) : undefined;
  const town = read.residence(id);
  const age =
    person && read.happened
      ? yearsBetween(person.birthDate, read.happened)
      : undefined;
  // Where they were born, from their history: the birth the run recorded,
  // else the birthplace their record was made with (a life that began before
  // the run's window has no birth record of its own, and the obituary of
  // anyone born before it said nothing of where they came from).
  const birth = person
    ? historyOf(
        read.core,
        { person: person.id },
        { kinds: ["person.birth", BIRTHPLACE] },
      )
    : [];
  const born =
    birth.find((event) => event.record === "person.birth") ??
    birth.find((event) => event.record === BIRTHPLACE && event.placeId);
  const bornIn = placeLabel(born?.placeId);
  // Their latest work: the commitment that started last, and its employer.
  const work = person
    ? [...(read.core.work.commitmentsByPerson.get(person.id) ?? [])]
        .flatMap((cid) => read.core.work.commitments.get(cid) ?? [])
        .sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0]
    : undefined;
  // The office they held, from their latest term's own record, serving or
  // ended at their death (an official's obituary says what they served as).
  // The table's own rows are read-only: sort a copy.
  const lastTerm = id
    ? [
        ...read.query<{ officeId: string; startDate: string }>(
          OFFICES_MODULE_ID,
          "terms",
          "byPerson",
          [id],
        ),
      ].sort((a, b) => b.startDate.localeCompare(a.startDate))[0]
    : undefined;
  const office = id
    ? (read.officeOf(id) ??
      (lastTerm ? read.officeTitle(lastTerm.officeId) : null))
    : null;
  // Work for the outside account (buyers and sellers outside the town) is
  // work out of town, not an employer the paper can name.
  const away =
    !!work &&
    isOutsideMarket(
      read.core.organizations.get(work.organizationId as EntityId) ?? {},
    );
  // A government that pays for the office they held is told by the office.
  const government = away
    ? null
    : governmentEmployer(read, work?.organizationId);
  const paidBy = office ? null : government;
  const employer =
    away || government ? null : read.organization(work?.organizationId);
  const tenure =
    work && read.happened
      ? yearsBetween(work.heldSince ?? work.startsAt, read.happened)
      : 0;
  // The partner first, then the children, oldest first: each living and
  // named in the records, theirs or the person's own.
  const survivors = person
    ? survivorsOf(read.core, person).filter(
        (row) => read.core.people.get(row.kinId)?.alive && read.name(row.kinId),
      )
    : [];
  return story(
    "death",
    {
      ...read.who(id, "name", false),
      date: read.date(),
      ...(age !== undefined && age > 0
        ? { age: read.fact(String(age), id ?? "") }
        : {}),
      ...(town ? { place: read.fact(town, id ?? "") } : {}),
      ...(bornIn && born
        ? {
            born: read.fact(bornIn, born.id),
            ...(town && born.placeId === person?.placeId
              ? { native: read.yes() }
              : { elsewhere: read.yes() }),
          }
        : {}),
      ...(office ? { office: read.fact(office, id ?? "") } : {}),
      ...(away && town ? { away: read.fact("yes", work!.id) } : {}),
      ...(paidBy && work
        ? {
            government: read.fact(paidBy, work.id),
            ...(tenure > 1
              ? { years: read.fact(String(tenure), work.id) }
              : {}),
          }
        : {}),
      ...(employer && work
        ? {
            employer: read.fact(employer, work.id),
            ...(tenure > 1
              ? { years: read.fact(String(tenure), work.id) }
              : {}),
          }
        : {}),
      ...(survivors.length
        ? {
            survivors: read.fact(
              joinList(
                survivors.map((row) => read.name(row.kinId)!),
                "and",
              ),
              ...survivors.map((row) => row.factId),
            ),
          }
        : {}),
    },
    ["name"],
    id,
  );
};

/** An age as an ordinal ("80th", "101st"), for a birthday brief. */
function ordinalOf(n: number): string {
  const tens = n % 100;
  const suffix =
    tens >= 11 && tens <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** A resident's round birthday, from the press's week of milestones. */
const milestoneBirthday: Builder = (read, f) => {
  const age = num(f.age);
  const town = read.residence(f.personId);
  if (!age) return null;
  return story(
    "birthday",
    {
      ...read.who(f.personId, "name", false),
      age: read.fact(String(age), f.personId ?? ""),
      ordinal: read.fact(ordinalOf(age), f.personId ?? ""),
      ...(town ? { place: read.fact(town, f.personId ?? "") } : {}),
      date: read.date(),
    },
    ["name", "age"],
    f.personId,
  );
};

/**
 * A resident's retirement, from the press's week of milestones: who, from
 * which employer and after how many years, from the jobs engine's record of
 * their leaving and their work record. Work for the outside account is not
 * named as an employer.
 */
const retirement: Builder = (read, f) => {
  const org = f.organizationId
    ? read.core.organizations.get(f.organizationId as EntityId)
    : undefined;
  // A government's treasury is said as the government they worked for.
  const government = governmentEmployer(read, f.organizationId);
  const employer =
    org && !isOutsideMarket(org) && !government
      ? read.organization(f.organizationId)
      : null;
  const years =
    f.since && read.happened ? yearsBetween(f.since, read.happened) : 0;
  const town = read.residence(f.personId);
  return story(
    "retirement",
    {
      ...read.who(f.personId, "name", false),
      date: read.date(),
      ...(employer
        ? { employer: read.fact(employer, f.organizationId ?? "") }
        : {}),
      ...(government
        ? { government: read.fact(government, f.organizationId ?? "") }
        : {}),
      ...(years > 1 ? { years: read.fact(count(years), f.jobId ?? "") } : {}),
      ...(town ? { place: read.fact(town, f.personId ?? "") } : {}),
    },
    ["name"],
    f.personId,
  );
};

/**
 * A reader's letter to the editor, from the press's weekly letters step: who
 * wrote, from where, and for or against which policy, from the stance the
 * story they read last moved (cited by that story).
 */
const letter: Builder = (read, f) => {
  // The bill the story reported, by its name or its number; or the law that
  // took effect, by the name its policy goes by.
  const bill = f.billId ? read.billFacts(f.billId) : {};
  const form =
    f.level === "state" || f.level === "federal" ? "act" : "ordinance";
  const named =
    !f.billId && f.series
      ? billNameFor(f.series, form, f.change === "ended")
      : null;
  const law =
    bill.law ?? (named ? read.fact(named.title, f.lawId ?? "") : null);
  const designation = bill.designation;
  const town = read.residence(f.personId);
  if ((!law && !designation) || (f.side !== "for" && f.side !== "against"))
    return null;
  return story(
    "letter",
    {
      ...read.who(f.personId, "name", false),
      ...(law ? { law } : { designation: designation! }),
      ...(f.side === "for"
        ? { supports: read.yes() }
        : { opposes: read.yes() }),
      ...(town ? { place: read.fact(town, f.personId ?? "") } : {}),
    },
    ["name"],
    f.personId,
  );
};

/** A business's round year since its founding, from the press's week of milestones. */
const anniversary: Builder = (read, f) => {
  const id = f.organizationId ?? "";
  const name = read.organization(id);
  const years = num(f.years);
  const place = read.place();
  if (!name || !years) return null;
  return story(
    "anniversary",
    {
      subject: read.fact(name, id),
      years: read.fact(String(years), id),
      ...(f.since ? { year: read.fact(f.since.slice(0, 4), id) } : {}),
      ...(place ? { place: read.fact(place) } : {}),
      ...businessExtras(read, "anniversary", id, f),
    },
    ["subject", "years"],
  );
};

/** A member agreeing to carry a bill a citizen asked for (an ask turned down stays private). */
const carry: Builder = (read, f) => {
  if (f.carried !== "yes") return null;
  return story(
    "carry",
    {
      ...read.who(f.memberId),
      ...read.who(f.askerId, "asker", false),
      ...read.billFacts(f.billId, f.number),
    },
    ["name", "asker", "designation"],
    f.memberId,
  );
};

/** The crimes the victimization records name, each a flag the banks read. */
const CRIME_FLAGS: Readonly<Record<string, string>> = {
  burglary: "burglary",
  "other-property": "property",
  vandalism: "vandalism",
  robbery: "robbery",
  assault: "assault",
};
/** One victimization the town's records hold: what kind, where, which of the month's it was. */
const crime: Builder = (read) => {
  // The household's id can hold colons (a household that moved is
  // `<household>:moved:<person>:<date>`), so it is read up to the date.
  const hit =
    /^(?:event:)?crime\.victimized:([a-z-]+):.+:\d{4}-\d{2}-\d{2}(?::\d+)?$/.exec(
      read.sourceId,
    );
  const flag = hit ? CRIME_FLAGS[hit[1]!] : undefined;
  const place = read.place();
  if (!hit || !flag || !place || !read.happened) return null;
  // Which one it was among the month's records of its kind, as the crime
  // engine listed them (a counted household's are tallied, not listed).
  const month = read.row<{
    id: string;
    victims: readonly { type: string; eventId: string }[];
    types: Record<string, { count: number }>;
  }>(
    CRIME_MODULE_ID,
    "months",
    `${read.townPlaceId()}:${read.happened.slice(0, 7)}`,
  );
  const same = month?.victims.filter((v) => v.type === hit[1]) ?? [];
  const at = same.findIndex(
    (v) => v.eventId === read.sourceId.replace(/^event:/, ""),
  );
  return story(
    "crime",
    {
      [flag]: read.yes(),
      place: read.fact(place),
      date: read.date(),
      ...(month && at >= 0
        ? { ordinal: read.fact(ordinal(at + 1), month.id) }
        : {}),
    },
    ["place"],
  );
};

/** What each school honor is, a flag the banks read. */
const HONOR_FLAGS: Readonly<Record<string, string>> = {
  "spelling-bee-local": "bee-local",
  "spelling-bee-regional": "bee-regional",
  "division-one-signing": "signing",
};
/** A school honor: the town's spelling bee, a regional bee, seniors signing to play Division I. */
const honor: Builder = (read, f) => {
  const flag = HONOR_FLAGS[f.honor ?? ""];
  const place = read.place();
  const honored = num(f.count);
  if (!flag || !place || !honored) return null;
  // A full student is named; counted students are only counted.
  const winner = honored === 1 ? read.first() : undefined;
  const named = winner ? read.who(winner, "name", false) : {};
  // The body (brief M): the school the honor row names, the winner's grade
  // that school year, the family the records hold, and what the honor leads
  // to next. A fact the records do not hold is left out.
  const person = winner ? read.core.people.get(winner as EntityId) : undefined;
  const grade = winner && f.grade ? num(f.grade) : undefined;
  // The regional bee is said as "later this month" in a paper printed in its
  // month, and not at all once its month has passed.
  const printedMonth = Number(read.story.date.slice(5, 7));
  const nextMonth =
    f.nextMonth && Number(f.nextMonth) >= printedMonth
      ? f.nextMonth
      : undefined;
  const thisMonth =
    nextMonth !== undefined && Number(nextMonth) === printedMonth;
  const family = person && winner ? parentsOf(read, person) : undefined;
  const kid =
    family?.length && person
      ? (JOURNAL_WORDS.relationWords.child?.[person.looks?.gender ?? "other"] ??
        JOURNAL_WORDS.relationWords.child?.other)
      : undefined;
  return story(
    "honor",
    {
      [flag]: read.yes(),
      place: read.fact(place),
      number: read.fact(count(honored), f.record ?? ""),
      ...named,
      ...(flag === "signing" ? {} : { won: read.yes() }),
      ...(flag !== "signing" && f.school
        ? { school: read.fact(f.school, f.record ?? "") }
        : {}),
      ...(flag !== "signing" && grade && grade >= 1 && grade <= 12
        ? {
            grade: read.fact(ordinal(grade), winner ?? ""),
            // "a seventh grader", "an eighth grader".
            "a-grade": read.fact(
              `${/^[aeiou]/i.test(ordinal(grade)) ? "an" : "a"} ${ordinal(grade)}`,
              winner ?? "",
            ),
          }
        : {}),
      ...(flag === "bee-local" && thisMonth
        ? { soon: read.fact("later this month", f.record ?? "") }
        : {}),
      ...(flag === "bee-local" && nextMonth && !thisMonth
        ? { month: read.fact(MONTHS[Number(nextMonth) - 1]!, f.record ?? "") }
        : {}),
      ...(family?.length && kid
        ? {
            kin: read.fact(kid, winner ?? ""),
            parents: read.fact(
              joinList(
                family.map((id) => read.name(id)!),
                "and",
              ),
              ...family,
            ),
          }
        : {}),
    },
    ["place"],
    read.first(),
  );
};

/**
 * A student's parents, named, from the family records: the student's own
 * record of a parent, else each relative's record of them as a child.
 */
function parentsOf(read: Reader, person: Readonly<PersonState>): string[] {
  const own = familyFactsOf(person);
  const ids = new Set<string>();
  for (const [kinId, row] of own) if (row.relation === "parent") ids.add(kinId);
  for (const kinId of [...person.familyIds].sort()) {
    if (own.has(kinId)) continue;
    const theirs = familyFactsOf(read.core.people.get(kinId)).get(person.id);
    if (theirs?.relation === "child") ids.add(kinId);
  }
  return [...ids]
    .filter(
      (id) => read.core.people.get(id as EntityId)?.alive && read.name(id),
    )
    .sort()
    .slice(0, 2);
}

/** What a month's police reports were called, by the crime engine's type. */
const REPORT_NOUNS: Readonly<Record<string, string>> = {
  burglary: "burglaries",
  "other-property": "thefts",
  vandalism: "vandalism cases",
  robbery: "robberies",
  assault: "assaults",
};
/** What a kind of report is called when one kind rose, as people say it. */
const RISING_NOUNS: Readonly<Record<string, string>> = {
  burglary: "break-ins",
  "other-property": "thefts",
  vandalism: "vandalism",
  robbery: "robberies",
  assault: "assaults",
};
/** The town's usual month of police reports, from the wire item's record. */
const usualOf = (f: Record<string, unknown>): number | undefined => {
  const value = Number(f.usual);
  return Number.isFinite(value) && value > 0 ? value : undefined;
};
/** The month's police log: how many crimes residents reported, and what most were. */
const policeLog: Builder = (read, f) => {
  const month = /^police-log:(\d{4}-\d{2})$/.exec(read.sourceId)?.[1];
  const place = read.place();
  const row = month
    ? read.row<{
        id: string;
        types: Record<string, { reported?: number }>;
      }>(CRIME_MODULE_ID, "months", `${read.townPlaceId()}:${month}`)
    : undefined;
  if (!month || !place || !row) return null;
  const reported = Object.entries(row.types)
    .map(([type, tally]) => ({ type, n: Math.round(tally.reported ?? 0) }))
    .filter((entry) => entry.n > 0 && REPORT_NOUNS[entry.type]);
  const total = reported.reduce((sum, entry) => sum + entry.n, 0);
  if (!total) return null;
  const top = [...reported].sort(
    (a, b) => b.n - a.n || a.type.localeCompare(b.type),
  )[0]!;
  const rising = f.rising ? RISING_NOUNS[String(f.rising)] : undefined;
  // The town's usual month, rounded once; the extra is the month's count over
  // that figure (a town whose usual rounds to none has the whole count over).
  const usualRounded = Math.round(usualOf(f) ?? 0);
  const over = usualOf(f) ? total - usualRounded : 0;
  // Said only when the month stands off the usual by more than the town's
  // own months do from their mean (a month one over a usual of twelve is
  // not news).
  const spread = Number(f.spread);
  const extra =
    over >= 1 && over >= (Number.isFinite(spread) ? spread : 1)
      ? over
      : undefined;
  return story(
    "police-log",
    {
      place: read.fact(place),
      month: read.fact(MONTHS[Number(month.slice(5, 7)) - 1]!, row.id),
      number: read.fact(count(total), row.id),
      crimes: read.fact(REPORT_NOUNS[top.type]!, row.id),
      ...(reported.length === 1 ? { "one-kind": read.yes() } : {}),
      // How the month stands against the town's own usual, from the wire
      // item's record: said only when the month is over it. The usual is
      // rounded once and the extra taken from it, so the figures add up.
      ...(extra !== undefined
        ? {
            extra: read.fact(count(extra), row.id),
            ...(usualRounded >= 1
              ? { usual: read.fact(count(usualRounded), row.id) }
              : {}),
          }
        : {}),
      ...(extra !== undefined && rising
        ? { rising: read.fact(rising, row.id) }
        : {}),
    },
    ["place", "number"],
  );
};

/** The year's graduation: how many seniors there were and how many graduated. */
const graduation: Builder = (read) => {
  const year = /^graduation:(\d{4})$/.exec(read.sourceId)?.[1];
  const place = read.place();
  const row = read.row<{
    id: string;
    value: number;
    students: number;
    passed: number;
  }>(
    SCHOOL_MODULE_ID,
    "measures",
    `${read.townPlaceId()}:school.graduation-pct:${year}`,
  );
  if (!row || !place || row.students < 1) return null;
  const graduates = Math.round(row.passed);
  return story(
    "graduation",
    {
      place: read.fact(place),
      number: read.fact(count(row.students), row.id),
      ...(graduates > 0
        ? {
            graduates: read.fact(count(graduates), row.id),
            percent: read.fact(percent(row.value), row.id),
          }
        : { none: read.fact("yes", row.id) }),
    },
    ["place", "number"],
  );
};

/** The spring tests: how many tested students were proficient in math and in reading. */
const schoolTests: Builder = (read) => {
  const year = /^tests:(\d{4})$/.exec(read.sourceId)?.[1];
  const place = read.place();
  const measure = (name: string) =>
    read.row<{ id: string; value: number; students: number }>(
      SCHOOL_MODULE_ID,
      "measures",
      `${read.townPlaceId()}:school.${name}-proficient-pct:${year}`,
    );
  const math = measure("math");
  const reading = measure("reading");
  if (!place || !math || !reading || math.students < 1) return null;
  return story(
    "school-tests",
    {
      place: read.fact(place),
      number: read.fact(count(math.students), math.id),
      math: read.fact(percent(math.value), math.id),
      reading: read.fact(percent(reading.value), reading.id),
      // The lines say how many "passed": the news engine says a pass only
      // when the story's record carries one, and a test result is that record.
      passed: read.fact("yes", math.id, reading.id),
    },
    ["place", "math", "reading"],
  );
};

/** The president's address. */
const address: Builder = (read, f) => {
  const id = f["address:president"];
  // What the address stood on and the line a reader can quote, from the
  // address's own record of what was said (the Story lead, Nov 24: a news
  // story has a lede and a body).
  const said = saidOf(f);
  // The sentence that takes the stand, where one does; else the first on the subject.
  const stood =
    said.find(
      (row) =>
        row.values.about &&
        (row.values["stance-for"] || row.values["stance-against"]),
    ) ?? said.find((row) => row.values.about);
  const quote = rememberedOf(f);
  const named = read.who(id, "name", false);
  const surname = named.name?.text.split(" ").at(-1);
  // The President's party, and whom the stance's policy applies to by its
  // data (law-reach/scope.ts), so a lede can lead with either (W5, Nov 24).
  const party = id ? partyOf(read.api, id as PersonId) : null;
  const question = stood?.sources
    ?.find((ref) => ref.startsWith("question:"))
    ?.slice("question:".length);
  const scope = reachScopeOf(question ?? null);
  const reaches = Array.isArray(scope?.people)
    ? (scope.people as { id?: string; target?: string }[])
    : [];
  return story(
    "address",
    {
      ...named,
      ...(surname && id ? { surname: read.fact(surname, id) } : {}),
      ...(stood?.values.about
        ? { about: read.fact(stood.values.about, id ?? "") }
        : {}),
      ...(stood?.values["stance-against"]
        ? { "president-against": read.yes() }
        : stood?.values["stance-for"]
          ? { "president-for": read.yes() }
          : {}),
      ...(quote ? { quote: read.fact(quote, id ?? "") } : {}),
      ...(party && id ? { "president-party": read.fact(party, id) } : {}),
      ...Object.fromEntries(
        reaches
          .filter((group) => group.target === "people" && group.id)
          .map((group) => [`reaches-${group.id}`, read.yes()]),
      ),
      // An inaugural is told as the taking of office, citing the offices
      // engine's inauguration record the address was given at.
      ...(f["address:kind"] === "inaugural"
        ? {
            inaugural: f["address:inauguration"]
              ? read.fact("yes", f["address:inauguration"])
              : read.yes(),
          }
        : { "joint-session": read.yes() }),
      date: read.date(),
    },
    ["name"],
    id,
  );
};

/**
 * A strike, protest or rally in the town (src/core2/modules/public-action.ts):
 * where, when, how many and what it was over, from the record the engine kept.
 * A protest or strike with no named demand is not told.
 */
const publicAction =
  (kind: "protest" | "strike" | "rally" | "movement"): Builder =>
  (read, f) => {
    const place = read.place();
    if (!place) return null;
    // A protest or strike is told by its demand, a rally by the area that went well.
    const issue = kind !== "rally" && f.question ? read.issue(f.question) : {};
    const area = kind === "rally" && f.area ? areaName(f.area) : null;
    return story(
      "public-action",
      {
        place: read.fact(place, f.actionId ?? ""),
        date: read.date(),
        ...(f.size
          ? {
              number: read.fact(
                new Intl.NumberFormat("en-US").format(Number(f.size)),
                f.actionId ?? "",
              ),
            }
          : {}),
        // A turnout that looks like a crowd, as the record kept it when the
        // action formed (the same fact a scene reads), is the one a story calls one.
        ...(f.turnout === "crowd"
          ? { crowd: read.fact("yes", f.actionId ?? "") }
          : {}),
        ...issue,
        ...(area ? { area: read.fact(area, f.actionId ?? "") } : {}),
        [kind]: read.fact("yes", f.actionId ?? ""),
      },
      kind === "rally" ? ["place", "area"] : ["place", "issue"],
    );
  };

/** A cabinet nominee told: the president's pick, the Senate's vote that confirmed or rejected them (office-day-federal-president.ts). */
const cabinet =
  (
    kind: "cabinet-nominated" | "cabinet-confirmed" | "cabinet-rejected",
  ): Builder =>
  (read, f) => {
    const yeas = num(f.yes);
    const nays = num(f.no);
    return story(
      kind,
      {
        ...read.who(f.nomineeId, "name", false),
        ...read.who(
          read.people.find((id) => id !== f.nomineeId),
          "by",
          false,
        ),
        ...(f.title ? { office: read.fact(f.title, f.postId ?? "") } : {}),
        ...(kind !== "cabinet-nominated" &&
        yeas !== undefined &&
        nays !== undefined
          ? {
              yeas: read.fact(count(yeas), f.postId ?? ""),
              nays: read.fact(count(nays), f.postId ?? ""),
            }
          : {}),
      },
      ["name", "office"],
    );
  };

/** The other side's answer to a governor's address (director/address-response.ts): who answered, whom, and the ask they objected to. */
const addressResponse: Builder = (read, f) =>
  story(
    "address-response",
    {
      ...read.who(f.responderId, "name", false),
      ...read.who(f.governorId, "opponent", false),
      ...(f.question ? read.issue(f.question) : {}),
    },
    ["name", "opponent", "issue"],
    f.responderId,
  );

/** The floor before a roll call (legislature.ts recordFloorDebate): who spoke for the bill and who against. */
const floorDebate: Builder = (read, f) => {
  const bill = read.billFacts(f.billId, f.number);
  return story(
    "floor-debate",
    {
      ...read.who(f.forId, "name", false),
      ...read.who(f.againstId, "opponent", false),
      ...(bill.designation ? { designation: bill.designation } : {}),
    },
    ["name", "opponent", "designation"],
    f.forId,
  );
};

/** A governor's or mayor's yearly address, told by its kind and one line they said. */
const localAddress =
  (level: "state" | "town"): Builder =>
  (read, f) => {
    const id = f["address:speaker"];
    const style = f["address:style"];
    const quote = rememberedOf(f);
    return story(
      "local-address",
      {
        ...read.who(id, "name", false),
        date: read.date(),
        [level]: read.yes(),
        ...(style ? { [`style-${style}`]: read.yes() } : {}),
        ...(quote ? { quote: read.fact(quote, id ?? "") } : {}),
      },
      ["name"],
      id,
    );
  };

/**
 * The stories the press archived from the year before day one, told from the
 * record each was kept from: the same facts the paper's stories in play are
 * told with, so an archived story has the body a printed one has.
 */
const ARCHIVED: Readonly<Record<string, Builder>> = {
  "election-result": (read, f) => {
    const office = read.officeTitle(f.officeId);
    const seat = seatFacts(read, f.seatId);
    const body = read.body(f.officeId);
    const won = num(f.winnerVotes);
    const cast = num(f.totalVotes);
    const cite = f.recordId ?? "";
    // The archive keeps the winner's votes and all votes cast, not the
    // field: one name on the ballot took every vote; an at-large seat is a
    // seat on its body, told without a share (rules 32 to 34).
    const counted = won !== undefined && cast !== undefined && cast > 1;
    return story(
      "election",
      {
        ...read.who(f.winnerId, "name", false),
        ...(f.winnerId && read.name(f.winnerId)
          ? {
              last: read.fact(familyOf(read, f.winnerId), f.winnerId),
              short: read.fact(familyOf(read, f.winnerId), f.winnerId),
            }
          : {}),
        ...(seat.atLarge && body
          ? {
              office: read.fact(`a seat on the ${body}`, f.officeId ?? ""),
              seat: read.yes(),
            }
          : office
            ? {
                office: read.fact(
                  `${seat.district ? `District ${seat.district.text} ` : ""}${officeWords(office)}`,
                  f.officeId ?? "",
                ),
              }
            : {}),
        ...(read.happened
          ? { day: read.fact(`on ${spokenDate(read.happened)}`, cite) }
          : {}),
        won: read.yes(),
        ...(seat.atLarge || !counted
          ? {}
          : won >= cast
            ? { unopposed: read.yes() }
            : {
                contested: read.yes(),
                // The archive keeps no field, so a share under half (which
                // needs its field said) is left out.
                ...(won * 2 >= cast
                  ? {
                      percent: read.fact(
                        `${Math.round((won / cast) * 100)} percent`,
                        cite,
                      ),
                    }
                  : {}),
              }),
        ...(counted && !(won >= cast)
          ? { number: read.fact(count(cast), cite), cast: read.yes() }
          : {}),
      },
      ["name"],
      f.winnerId,
    );
  },
  "budget-adopted": (read, f) =>
    budgetStory(read, f.recordId ?? "", f.governmentId ?? "", f),
  "legislative-vote": (read, f) => {
    const yes = num(f.yes);
    const no = num(f.no);
    const body = read.body(f.body);
    ISSUES ??= policyNames();
    // The measure is told by what it is for ("protection of farmland from
    // development"), which reads after "approves"; the catalog's name is the
    // fallback.
    const measure =
      POLICIES[f.question ?? ""]?.purpose ?? ISSUES[f.question ?? ""];
    if (yes === undefined || no === undefined || !body || !measure) return null;
    const margin = Math.abs(yes - no);
    // A bill that failed fell short by the votes it lacked for a majority of
    // those cast (the engine passes a bill when its yeas outnumber its nays),
    // never by the margin (Fable A, Nov 13, rule 15: 61 to 89 is 15 short).
    const shortBy = Math.floor((yes + no) / 2) + 1 - yes;
    return story(
      "vote-or-law",
      {
        body: read.fact(body, f.body ?? ""),
        measure: read.fact(measure),
        count: read.fact(`${yes} to ${no}`),
        date: read.date(),
        [f.passed === "true" ? "passed" : "failed"]: read.yes(),
        ...(margin === 1
          ? { "one-vote": read.yes() }
          : margin > 1
            ? { margin: read.fact(count(margin)) }
            : {}),
        ...(f.passed !== "true" && shortBy > 1
          ? { "short-by": read.fact(count(shortBy)) }
          : {}),
      },
      ["body", "measure"],
    );
  },
  "business.closed": (read, f) => {
    const name = f.name;
    const workers = num(f.workers) ?? 0;
    const industry = industryWords(KIND_INDUSTRIES.get(f.kindId ?? ""));
    const why = closingWhy(f[`organization:${f.recordId}:closing-reason`]);
    const owner = read.name(f.ownerId);
    return story(
      "closing",
      {
        ...(name ? { subject: read.fact(name, f.recordId ?? "") } : {}),
        year: read.fact(read.story.date.slice(0, 4)),
        ...(industry
          ? { industry: read.fact(industry, f.recordId ?? "") }
          : {}),
        ...(workers > 1 ? { number: read.fact(count(workers)) } : {}),
        ...(why ? { [why]: read.yes() } : {}),
        ...(owner ? { owner: read.fact(owner, f.ownerId ?? "") } : {}),
      },
      ["subject"],
    );
  },
  // Reported once, to the survivor: the parent is named from the fact's own
  // names, and survived by the resident whose record holds the death, said as
  // an obituary says its survivors.
  "parent-died": (read, f) => {
    const name = [f.givenName, f.familyName].filter(Boolean).join(" ");
    const survivor = read.name(f.survivorId);
    return story(
      "death",
      {
        ...(name ? { name: read.fact(name, f.survivorId ?? "") } : {}),
        date: read.date(),
        ...(survivor
          ? {
              survivors: read.fact(
                survivor,
                f.survivorId ?? "",
                f.recordId ?? "",
              ),
            }
          : {}),
      },
      ["name"],
      f.survivorId,
    );
  },
};

/** The facts for a story archived from the year before day one, or null when its record can't be said. */
export function archivedFacts(
  core: CoreState,
  story: PrintedStory,
): PrintedFacts | null {
  const f: Record<string, string> = {};
  for (const [key, value] of Object.entries(story.facts))
    if (typeof value === "string") f[key] = value;
  const read = new Reader(
    core,
    story,
    f.recordId ?? "",
    f.recordKind ?? "",
    [],
    story.date,
  );
  return ARCHIVED[f.recordKind ?? ""]?.(read, f) ?? null;
}

const BUILDERS: Readonly<Record<string, Builder>> = {
  "law-took-effect": lawTookEffect,
  "legislative-vote": rollCall,
  "bill-vote": rollCall,
  "committee-hearing": committee,
  "bill-held-in-committee": committee,
  "study-formed": studyFormed,
  "study-reported": studyReported,
  committee,
  "veto-override": override,
  "bill-amendment": amendment,
  "office.voted": memberVote,
  "justice.held-before-trial": court,
  "executive-action": signed,
  "public-comment": hearing,
  "budget-hearing": budgetHearing,
  "office.introduced": introduced,
  "budget-line-changed": budgetLine,
  "budget-adopted": budgetAdopted,
  "hazard.disaster": disaster,
  "national.disaster": nationalDisaster,
  "economy.state-jobs-report": jobsReport,
  "outcome-web.month": conditions,
  "central-bank-rate-decision": rateDecision,
  "national.approval": approval,
  meeting: rateDecision,
  "town-hall": townHall,
  "public-meeting": publicMeeting,
  "meeting-held": publicMeeting,
  "meetings-week": meetingsWeek,
  birthday: milestoneBirthday,
  anniversary,
  retirement,
  letter,
  profile,
  interview,
  claim: claimCheck,
  "claim-checked": claimCheck,
  debate,
  "candidate-filed": filing,
  "candidate-announced": announcement,
  "justice.visiting-access": visitAccess,
  "election-notice": electionNotice,
  "election-result": electionResult,
  "primary-result": primary,
  "took-office": tookOffice,
  "seat-vacated": vacancy,
  "press.exposed": exposed,
  "scandal.reported": scandalReported,
  "bill-failed": billFailed,
  "public-staffing-changed": staffing,
  "petition-checked": petitionChecked,
  "budget-request": budgetRequest,
  "joint-address": jointAddress,
  "official-trip": officialTrip,
  "ribbon-cut": ribbonCut,
  "emergency-declared": emergency,
  "executive.emergency-lapsed": emergencyLapsed,
  succession,
  "recall-answer": recallReply,
  "ballot-measure-result": measureResult,
  "bill-presented": presented,
  "item-veto": itemVeto,
  "campaign-gift": campaignGift,
  "official-appointed": appointed,
  appointed,
  "chamber-organized": chamber,
  "recall-petition": recall,
  "recall-outcome": recall,
  "party-chair-chosen": partyChair,
  "party-chair": partyChair,
  "justice.charged": court,
  "justice.bail-set": court,
  "justice.pretrial": court,
  "justice.convicted": court,
  "justice.imprisoned": court,
  "office-act": officeAct,
  "organization.closed": business("closing"),
  "business.closed": business("closing"),
  "employer-closed": business("closing"),
  "business.staff-reduced": business("staff-cut"),
  "organization.owner-changed": business("owner-changed"),
  "organization.founded": (read, f) => {
    // A business too new for its own name is told by who started it, and
    // what kind of business the founding record says it is.
    const kind = read.row<{ kindId: string }>(
      BUSINESS_MODULE_ID,
      "foundings",
      read.story.topic,
    )?.kindId;
    const industry = industryWords(KIND_INDUSTRIES.get(kind ?? ""));
    return (
      business("opening")(read, f) ??
      story(
        "founded",
        {
          ...read.who(read.first(), "name", false),
          date: read.date(),
          ...(read.place() ? { place: read.fact(read.place()!) } : {}),
          ...(industry
            ? { industry: read.fact(industry, read.story.topic ?? "") }
            : {}),
        },
        ["name"],
        read.first(),
      )
    );
  },
  "cause-group.ad-ran": causeAd,
  "cause-group.ad": causeAd,
  "housing.eviction": housing("eviction"),
  "housing.purchase": housing("home-sale"),
  "housing.completed": housing("homes-built"),
  "housing.homeless-count": housing("homeless-count"),
  "person-birth": birth,
  "life.death": death,
  "president.address": address,
  "governor.address": localAddress("state"),
  "mayor.address": localAddress("town"),
  "governor.response": addressResponse,
  "cabinet-nominated": cabinet("cabinet-nominated"),
  "cabinet-confirmed": cabinet("cabinet-confirmed"),
  "cabinet-rejected": cabinet("cabinet-rejected"),
  "floor-debate": floorDebate,
  "civic.protest": publicAction("protest"),
  "civic.strike": publicAction("strike"),
  "civic.rally": publicAction("rally"),
  "civic.movement": publicAction("movement"),
  "estate.settled": estate,
  "carry-asked": carry,
  "campaign-endorsed": endorsement,
  "crime.victimized": crime,
  "police-log": policeLog,
  "school.honor": honor,
  graduation,
  tests: schoolTests,
};
