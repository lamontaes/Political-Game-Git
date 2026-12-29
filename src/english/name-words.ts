/**
 * The words people, offices, jobs and employers go by, each from its record: "your mother", "the
 * council", "a county clerk", "the City of Woonsocket". Names and titles only; no sentence is here.
 */
import relationWords from "../../data/english/relation-words.json" with { type: "json" };
import articleSounds from "../../data/english/article-sounds.json" with { type: "json" };
import { ordinalDay } from "./day-words";
import seatWords from "../../data/english/seat-words.json" with { type: "json" };
import { P } from "../core2/parameters";

const one = P.one;

/** The word a relation goes by, by the relative's gender ("mother"); undefined when it has none. */
export function relationWord(
  relation: string,
  gender: string,
): string | undefined {
  const forms = (
    relationWords.relationWords as Readonly<
      Record<string, Readonly<Record<string, string>>>
    >
  )[relation];
  return forms?.[gender] ?? forms?.other;
}

/** A relative as a scene names them to the player: "your daughter". */
export function relationPhrase(
  relation: string,
  gender: string,
): string | undefined {
  const word = relationWord(relation, gender);
  return word ? `${relationWords.possessive} ${word}` : undefined;
}

/**
 * How two relatives speak of a relative they share: "Dad" when he is father
 * to both. Their shared sibling goes by first name (undefined here); a
 * relation or gender the words hold no address for, undefined as well.
 */
export function kinAddress(
  relation: string,
  gender: string,
): string | undefined {
  const forms = (relationWords.kinAddress as Readonly<Record<string, unknown>>)[
    relation
  ];
  return typeof forms === "object" && forms
    ? (forms as Readonly<Record<string, string>>)[gender]
    : undefined;
}

/** Every relation word, so a sentence naming one fits only that relative. */
export const RELATION_WORDS: ReadonlySet<string> = new Set(
  Object.values(relationWords.relationWords).flatMap((forms) =>
    Object.values(forms),
  ),
);

/**
 * A job title as people say it inside a sentence: lower case, each word, as
 * "chief administrative officer" (the records spell it "Chief Administrative
 * Officer"); a run of capitals (an initialism such as "IT") keeps them.
 */
export function jobSaid(title: string): string {
  return title
    .split(/(\s+)/)
    .map((word) =>
      /^[A-Z]{2,}[a-z]?$/.test(word.replace(/[^A-Za-z]/g, ""))
        ? word
        : word.toLowerCase(),
    )
    .join("");
}

/** "a" or "an" by the word's first sound ("a union", "an hour"), from data/english/article-sounds.json. */
export function articleFor(word: string): "a" | "an" {
  const start = word.toLowerCase();
  if (articleSounds.a.some((prefix) => start.startsWith(prefix))) return "a";
  if (articleSounds.an.some((prefix) => start.startsWith(prefix))) return "an";
  return /^[aeiou]/.test(start) ? "an" : "a";
}

/** What an office's record says about its seat, enough to say it in a sentence. */
export interface SeatRecord {
  /** The office's title as its record spells it ("Council member", "Mayor"). */
  readonly title: string;
  /** How many seats the office has: more than one is a seat on a body. */
  readonly seats?: number;
  /** The body the seat sits on, by its record's name ("Mutual Village Council"). */
  readonly bodyName?: string | null;
  /** The district the seat is for, as its record codes it ("2", "038"). */
  readonly district?: string | null;
  /**
   * The level of government the office belongs to, as its record names it
   * ("city", "township", "county", "state", "federal"). Only a town's own
   * body is said short after the first time ("the council"); a county's,
   * state's or federal body is always said whole, so "the senate" never
   * stands for a body that covers more than the town.
   */
  readonly level?: string | null;
}

/**
 * The one member of a body named for its members ("alderman" for the Board
 * of Aldermen, "trustee" for the Board of Trustees), or null for a body named
 * as a body ("City Council"). The same table `seatSaid` reads for a candidate's
 * own seat (data/english/seat-words.json), so a paper that names the race and
 * a screen that names the seat say the same word.
 */
export function memberOfBody(
  bodyName: string | null | undefined,
): string | null {
  const last = (bodyName ?? "").trim().split(/\s+/).at(-1) ?? "";
  return (
    (seatWords.memberBodies as Readonly<Record<string, string>>)[
      last.toLowerCase()
    ] ?? null
  );
}

/**
 * A seat said again in a scene, after its full words (`seat-words.json`
 * `again`: "the council seat", "the mayor's job"): the first row whose words
 * the seat's own words hold, or null where none does.
 */
export function seatAgain(said: string): string | null {
  const lower = said.toLowerCase();
  return (
    (seatWords.again as readonly { has: string; said: string }[]).find((row) =>
      lower.includes(row.has),
    )?.said ?? null
  );
}

/**
 * A seat as people say it in a sentence (words in `data/english/seat-words.json`):
 * a seat on a body by the body, "the Mutual Village Council" the first time a
 * screen says it and "the council" after (`first: false`); a single office by
 * its title in lower case, "mayor"; a district's seat with its district,
 * "state representative in District 38", then "the seat". A county, state or
 * federal body is said whole every time ("the U.S. Senate", "the
 * state Senate"), never by its last word. Nothing here names an office or
 * a place: each comes from the record.
 */
export function seatSaid(
  seat: SeatRecord,
  options: {
    first?: boolean;
    /**
     * Said as the candidate's own seat ("run for alderman", "file for trustee"):
     * a body named for its members is one member, with no article. Left off, a
     * body is said as a body ("the Board of Trustees", #8750).
     */
    asMember?: boolean;
  } = {},
): string {
  const first = options.first ?? true;
  const title = seat.title.trim();
  // A seat for a district (a House or legislative seat) is said by its
  // district, whatever body it sits in.
  const district = (seat.district ?? "").trim().replace(/^0+(?=\w)/, "");
  const districted =
    !!district && !/^0+$/.test(district) && !/^at[- ]large$/i.test(district);
  const level = seat.level ?? "";
  const aboveTown =
    level === "county" || level === "state" || level === "federal";
  const bodied = (seat.seats ?? one) > one;
  // The body by its record's name, or the title without its member word or
  // seat number ("City Council, Seat 2" is a seat on the city council).
  // A body's own name that starts with "the" keeps it once.
  const body =
    seat.bodyName?.trim().replace(/^the\s+/i, "") ||
    title
      .replace(/,.*$/, "")
      .replace(/\s+(?:member|seat)$/i, "")
      .trim();
  const named = seat.bodyName?.trim() ? body : jobSaid(body);
  // A state's chamber as people say it: "the state Senate", "the state House",
  // and where the state calls it by another word ("the Assembly", "the House
  // of Delegates") by that word without "State" before it.
  const chamber = () =>
    seatWords.chambers.find((row) => new RegExp(row.match, "i").test(named))
      ?.said ??
    seatWords.body.replace("{body}", named.replace(/^state\s+/i, ""));
  const congress =
    level === "federal" && /house of representatives/i.test(named);
  // A district is said as an ordinal only where its code is a whole number.
  // A lettered or named district ("A", "5B", "Addison-1") has no ordinal: it
  // is said by its office and its code, as a county's district is, below.
  const numbered = /^\d+$/.test(district);
  if (districted && numbered && aboveTown && bodied && seat.bodyName?.trim()) {
    // Above the town a district's seat is said whole every time, by its body
    // and its district as an ordinal, never as "the seat".
    if (congress)
      return seatWords.federalHouseDistrict.replace(
        "{ordinal}",
        ordinalDay(Number(district)),
      );
    if (level === "state")
      return seatWords.chamberDistrict
        .replace("{chamber}", chamber())
        .replace("{ordinal}", ordinalDay(Number(district)));
  }
  if (districted)
    return first || aboveTown
      ? seatWords.district
          .replace("{office}", jobSaid(title))
          .replace("{n}", district)
      : seatWords.districtAgain;
  if (bodied) {
    if (congress) return seatWords.federalHouse;
    if (level === "federal") return seatWords.federalSenate;
    if (level === "state") return chamber();
    if (level === "county") return seatWords.body.replace("{body}", named);
    const last = body.split(/\s+/).at(-one) ?? body;
    // A body named for its members is one member where a candidate runs for it.
    const member = memberOfBody(body);
    if (member && options.asMember) return member;
    return seatWords.body.replace("{body}", first ? named : jobSaid(last));
  }
  return jobSaid(title);
}

/** A job title as a sentence says it after "works as": "a county clerk", "an electrician". */
export function withArticle(title: string): string {
  const said = jobSaid(title);
  // A title that already has its article keeps it; a plural ("election
  // workers") takes none.
  if (/^(?:the|a|an)\s/i.test(said) || /[^su]s$/.test(said)) return said;
  // An acronym said letter by letter takes the article of its first
  // letter's sound ("an RN", "a CPA").
  const first = said.split(" ")[0]!;
  if (/^[A-Z]{2,}$/.test(first))
    return `${/^[AEFHILMNORSX]/.test(first) ? "an" : "a"} ${said}`;
  return `${articleFor(said)} ${said}`;
}

/** A county's own name ("McDowell County"), said with no "the"; never one named by its body ("Board of Supervisors of Orange County"). */
const COUNTY_NAME = /^(?!.*\bof\b).*\s(?:County|Parish|Borough)$/;

/** What an employer's record says it is, enough to say its name in a sentence. */
export interface EmployerRecord {
  readonly kind: string;
  readonly classification?: string;
  readonly governmentFacts?: Readonly<Record<string, unknown>>;
}

/**
 * Whether an organization is a government's payroll body (its treasury, or an
 * outside government's account): the employer on an official's job record, and
 * neither a place anyone goes to nor a room anyone meets in.
 */
export function isPayrollOrganization(record: {
  readonly kind?: string;
}): boolean {
  return (
    record.kind === "government-outside" ||
    record.kind === "government-treasury"
  );
}

/**
 * Whether the employer is a government or one of its offices (a treasury, an
 * outside government, a government's own record): a person works for it,
 * never at it. A business or a school system is not.
 */
export function employerIsGovernment(record: EmployerRecord): boolean {
  if (isPayrollOrganization(record)) return true;
  const business = !!record.classification?.startsWith("enterprise:");
  const government =
    !!record.governmentFacts?.governmentKind ||
    !!record.governmentFacts?.governmentKey;
  return government && !business && record.classification !== "service:school";
}

/**
 * An employer's name as people say it in a sentence, from the kind of its
 * record, never a list of names: a government or one of its offices takes
 * "the" ("the Island Falls Police Department"), by the government it belongs
 * to on record; a government's treasury is not an employer, so the government
 * is said ("the Village of Athens", "the government of Maine", "the federal
 * government"; skill words-engine). A school system ("Island Falls Public
 * Schools"), a business or any other employer keeps its name as it stands.
 * `name` is the name as the reader already spells it (`properName`).
 */
export function employerSaid(name: string, record: EmployerRecord): string {
  if (record.kind === "government-outside")
    return name === "US"
      ? "the federal government"
      : `the government of ${name}`;
  if (record.kind === "government-treasury") {
    const government = name.replace(/\s+treasury$/i, "");
    // A county is said by its own name ("McDowell County"); any other
    // government by its kind ("the City of Woonsocket").
    return COUNTY_NAME.test(government)
      ? government
      : /\bof\b/.test(government)
        ? `the ${government}`
        : `the government of ${government}`;
  }
  // A business keeps its name, whatever public contracts its record lists.
  const business = !!record.classification?.startsWith("enterprise:");
  const government =
    !!record.governmentFacts?.governmentKind ||
    !!record.governmentFacts?.governmentKey;
  const schools = record.classification === "service:school";
  // A county is said by its own name, with no "the" ("McDowell County").
  const county = COUNTY_NAME.test(name);
  return government && !business && !schools && !county && !/^the\s/i.test(name)
    ? `the ${name}`
    : name;
}

/** How a race was decided, as talk says it (`src/director/race-margin.ts`). */
export type RaceMargin = "close" | "wide" | "middle" | "alone";
