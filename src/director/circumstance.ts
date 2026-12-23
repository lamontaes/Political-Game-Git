/**
 * Scenes from circumstance (owner, Oct 27, 2026, 01:30 Eastern: "if the
 * circumstances are right in the simulation, they should be callable, and
 * the English engine handles the words"). A record written anywhere in the
 * world can call a scene for the player when they are at a kind of place
 * that day and someone there has a reason from the record to bring it to
 * them: a resident who read about a vote the player cast stops them in the
 * street, a coworker brings up the national news, a colleague catches them
 * in the capitol's hallway after a committee hearing.
 *
 * The rows (`src/director/data/circumstances.json`) hold the structure and no sentence.
 * This file is pure over the core: it reads only the records written today
 * (each kept as it is recorded, `CircumstanceQueue`), never history or the
 * whole world, and casts the person with the highest score; the record id
 * breaks a tie, so nothing is drawn by chance. The ledger writes the moment
 * it returns and the ordinary scheduler stages the situation type whose
 * cause carries the row's label.
 */
import type { CardFields } from "./card-facts";
import { lawRowById } from "../core2/modules/laws-reads";
import { receives, SITUATION_LIBRARY, type ReceiveRule } from "./scheduling";
import { cardsByString, rowsOnRecord, type StringIndex } from "./strings";
import {
  INTEREST_GROUPS_MODULE_ID,
  meetingsOn,
  contestOf,
  filingsOfPerson,
} from "../core2/modules/elections";
import {
  LEGISLATURE_MODULE_ID,
  reachesTown,
  type StudyRow,
} from "../core2/modules/legislature";
import { LAWS_MODULE_ID } from "../core2/modules/laws";
import { NEWS_MODULE_ID, storyOfReadEvent } from "../core2/modules/news";
import { PRESS_MODULE_ID, outletsHere } from "../core2/modules/press";
import {
  OFFICES_MODULE_ID,
  type TermRow,
  termsOfPerson,
} from "../core2/modules/offices";
import { ELECTIONS_MODULE_ID } from "../core2/modules/elections";
import { addDays, ageOnDate, makeIsoDate } from "../core2/kernel/dates";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import { historyOf } from "../core2/past";
import { partyMentorOf } from "../core2/modules/candidacy";
import type {
  CoreEventInput,
  CoreState,
  IsoDate,
  PersonId,
} from "../core2/types";
import rowsJson from "./data/circumstances.json" with { type: "json" };
import { civicFill } from "./civic-roles";
import { classmatesOf } from "./school";
import type { Moment, PersonLedger } from "./types";
import { billById, studyById } from "../core2/modules/bodies-reads";

const zero = P.zero;
const one = P.one;

export interface CircumstanceRow extends CardFields {
  id: string;
  /** Who may receive the row's scene (scheduling.ts `receives`); a cast that breaks it is not made. */
  receive?: ReceiveRule;
  /** Trigger record kinds ("job" is a job record started today). */
  recordKinds: readonly string[];
  /** Facts the record must carry. */
  recordFacts?: readonly string[];
  /** Facts the record must carry with one of the listed values. */
  recordFactEquals?: Readonly<Record<string, readonly string[]>>;
  /**
   * The record's id begins with this: one producer's records among a kind
   * several write (an interest group's lobbying case among the cases made).
   */
  recordIdPrefix?: string;
  /** For a story read: the tier of the outlet that printed it ("national"). */
  outletTier?: string;
  /**
   * The record may name the player (a meeting names every member): the
   * circumstance is what follows it, with someone else it names.
   */
  playerNamed?: boolean;
  /**
   * Days after the record that the circumstance comes (the morning after a
   * count): the record waits on the director's ledger until then.
   */
  afterDays?: number;
  /**
   * The news keeps: the most days after the record that the circumstance may
   * still come, where the day it was due went to another scene. The record
   * is offered again each day from `afterDays` until the row has staged its
   * scene for it or the news is stale (a committee formed is news for a
   * week or two). A row without it comes on its one day or not at all.
   */
  keepsDays?: number;
  /**
   * The row follows a record of the player's own life (their school year
   * ending, a door on their own canvass, the floor of their own chamber): it
   * is met as the player's own record, staged whatever else the day's board
   * holds (board.ts), the best of them one a day.
   */
  lived?: boolean;
  /**
   * The cast may be someone the director cast in another scene from
   * circumstance lately: the record is the player's own and the household has
   * few to tell it (a home a disaster damaged is talked over by the one other
   * person who lives there, however lately the news came to them).
   */
  recast?: boolean;
  /**
   * The row's news is one a child can know (their own school year, a newcomer
   * at home, a goodbye): it may cast someone under the news teller's age.
   * Every other row is news of politics, money, law or work, which a child
   * under that age is never cast to tell (Fable A, Nov 13, rule 28).
   */
  childMayTell?: boolean;
  /**
   * The scene comes ahead of the day's other candidates on the board (the
   * floor before the roll comes before the word in the hallway after the
   * sitting): the board reads it first (board.ts pickFromBoard).
   */
  before?: boolean;
  /** The kind of place it happens at: the situation type's setting. */
  place: string;
  pool: readonly string[];
  where: string;
  player: string;
  /** The cast rule, as the scene web reads it. */
  cast: string;
  typeKey: string;
  impactParameter: string;
  everyParameter: string;
  /** The spacing this row shares with others, by name: a scene from any of them holds the rest back too, and counts to one season's cap. Its own where absent. */
  spacedAs?: string;
}

export interface CircumstanceLibrary {
  version: string;
  rows: readonly CircumstanceRow[];
}

export const CIRCUMSTANCES = rowsJson as unknown as CircumstanceLibrary;

const SHARED_BY_TYPE: ReadonlyMap<string, string> = new Map(
  CIRCUMSTANCES.rows.flatMap((row) =>
    row.spacedAs ? [[row.typeKey, row.spacedAs] as const] : [],
  ),
);

/** What a scene of this type counts as in a season: the spacing its circumstances share (every door), else the type itself. */
export const seasonShareOf = (typeKey: string): string =>
  SHARED_BY_TYPE.get(typeKey) ?? typeKey;

/** The label a circumstance moment carries, which the situation type's cause matches. */
export const circumstanceLabel = (rowId: string) => `circumstance:${rowId}`;

/**
 * Why a record held for a row brings no one on a day the row waits for: one of
 * its scenes came too lately, the player is no longer who it is for, or no one
 * it names could come (they died, moved away or already came about it).
 */
export type HeldCut = "too-soon" | "not-received" | "no-one-to-come";

/** The days after its record a row may come: its one day, or each day until the news is stale. */
export const daysWaited = (row: CircumstanceRow): readonly number[] =>
  row.afterDays
    ? Array.from(
        { length: (row.keepsDays ?? row.afterDays) - row.afterDays + one },
        (_, step) => row.afterDays! + step,
      )
    : [];

/** How far through the days a row waits this one is, from none on its first to one on its last. */
export function waitedShare(row: CircumstanceRow, waited: number): number {
  const days = daysWaited(row);
  return days.length > one
    ? (waited - days[zero]!) / (days[days.length - one]! - days[zero]!)
    : one;
}

/** Whether a record carries what the row reads of it: its producer's id prefix, its facts and their values. */
export function rowReads(
  row: CircumstanceRow,
  record: { id: string; facts?: Readonly<Record<string, string>> },
): boolean {
  return (
    (!row.recordIdPrefix || record.id.startsWith(row.recordIdPrefix)) &&
    !row.recordFacts?.some((key) => !record.facts?.[key]) &&
    !Object.entries(row.recordFactEquals ?? {}).some(
      ([key, values]) => !values.includes(record.facts?.[key] ?? ""),
    )
  );
}

/** A record written today that some row could stage, kept as it was recorded. */
export interface QueuedRecord {
  id: string;
  kind: string;
  personIds: readonly PersonId[];
  witnessIds: readonly PersonId[];
  facts: Readonly<Record<string, string>>;
  /** Where the record happened, when it says. */
  placeId?: string;
  /**
   * A core record read directly (a job, a household's member), not a logged
   * event: it is cited by its own id.
   */
  direct?: true;
  /** Held from an earlier day for a row that comes days after its record. */
  later?: true;
  /** The day a held record comes: its own day and the row's days after. */
  dueOn?: IsoDate;
  /** How many days after its own day it was held for. */
  waited?: number;
}

export function queuedOf(event: CoreEventInput): QueuedRecord {
  return {
    id: event.id,
    kind: event.kind,
    personIds: [...event.personIds],
    witnessIds: [...(event.witnessIds ?? [])],
    facts: { ...(event.facts ?? {}) },
    ...(event.placeId ? { placeId: event.placeId } : {}),
  };
}

/** What the producer weighs a cast with: the director's tagged parameters. */
export interface CastWeights {
  named: number;
  witnessed: number;
  tie: number;
  sociability: number;
  traitScale: number;
  /** The youngest age at which a row that is not a child's news may cast someone (rule 28). */
  newsTellerMinAge: number;
}

export interface CircumstancePick {
  row: CircumstanceRow;
  record: QueuedRecord;
  castId: PersonId;
  score: number;
  /** The player's tie to the cast, as the thread reads it, from 0 toward 1. */
  closeness: number;
}

/** The player's serving terms and filings, read once a day. */
interface PlayerStanding {
  officeIds: Set<string>;
  filed: boolean;
}

function standingOf(
  core: Readonly<CoreState>,
  playerId: PersonId,
): PlayerStanding {
  const api = coreAPI(core as CoreState);
  const officeIds = new Set<string>();
  if (api.state.modules.has(OFFICES_MODULE_ID))
    for (const term of termsOfPerson(api, playerId) as unknown as TermRow[])
      if (term.status === "serving") officeIds.add(term.officeId);
  return { officeIds, filed: openContests(core, playerId).length > zero };
}

/** The contests a person has filed in that are still ahead. */
function openContests(core: Readonly<CoreState>, personId: PersonId): string[] {
  const api = coreAPI(core as CoreState);
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return [];
  return (
    filingsOfPerson(api, personId) as unknown as {
      contestId: string;
    }[]
  )
    .filter((filing) => {
      const contest = contestOf(api, filing.contestId) as
        { electionDate?: string } | undefined;
      return !contest?.electionDate || contest.electionDate >= core.date;
    })
    .map((filing) => filing.contestId);
}

/** Both people are filed in the same contest still ahead: rivals. */
function sharesContest(
  core: Readonly<CoreState>,
  playerId: PersonId,
  otherId: PersonId,
): boolean {
  const mine = new Set(openContests(core, playerId));
  return openContests(core, otherId).some((id) => mine.has(id));
}

/** The tier of the outlet that printed the story a read record is about. */
function outletTierOf(
  core: Readonly<CoreState>,
  record: QueuedRecord,
): string | undefined {
  const storyId = storyOfReadEvent(record.id);
  if (!storyId || !core.modules.has(NEWS_MODULE_ID)) return undefined;
  const api = coreAPI(core as CoreState);
  const story = api
    .moduleState(NEWS_MODULE_ID)
    .table("stories")
    .get(storyId) as { outletId?: string } | undefined;
  if (!story?.outletId || !core.modules.has(PRESS_MODULE_ID)) return undefined;
  // A story names its outlet's organization; the town follows a handful.
  const outlet = outletsHere(api).find(
    (row) => row.organizationId === story.outletId,
  );
  return outlet ? (outlet.tier ?? "local") : undefined;
}

/** Record kinds that tell a law reaching someone, by the law they name (`lawId`). */
const LAW_RECORD_KINDS: ReadonlySet<string> = new Set([
  "law.effect-learned",
  "news.read",
]);

/**
 * Whether the law a record names covers the player's place: the nation's,
 * their state's, or their own county's or town's (legislature.ts
 * `reachesTown`). A resident does not stop an officeholder in the street
 * about another state's law (the owner's grade on #9750: "super
 * unrealistic"). A record naming no law, or a law the table does not hold,
 * is not gated here.
 */
function lawReachesPlace(
  core: Readonly<CoreState>,
  record: QueuedRecord,
): boolean {
  const lawId = record.facts.lawId;
  if (!lawId || !LAW_RECORD_KINDS.has(record.kind)) return true;
  if (!core.modules.has(LAWS_MODULE_ID)) return true;
  const api = coreAPI(core as CoreState);
  const law = lawRowById(api, lawId) as unknown as
    { jurisdiction?: string } | undefined;
  return !law?.jurisdiction || reachesTown(api, law.jurisdiction);
}

/** The office a record's body is (a meeting's), or its bill's, or undefined. */
function bodyOfRecord(
  core: Readonly<CoreState>,
  record: QueuedRecord,
): string | undefined {
  if (record.facts.officeId && !record.facts.billId)
    return record.facts.officeId;
  // A debate on the floor is the chamber it was heard in: a House member does
  // not hear the Senate's floor.
  if (record.facts.chamber) return record.facts.chamber;
  const billId = record.facts.billId;
  if (!billId || !core.modules.has(LEGISLATURE_MODULE_ID)) return undefined;
  const bill = billById(coreAPI(core as CoreState), billId) as unknown as
    { bodyOfficeId?: string } | undefined;
  return bill?.bodyOfficeId;
}

/** The study committee a record names (legislature.ts referToStudy), or undefined. */
function studyOf(
  core: Readonly<CoreState>,
  record: Pick<QueuedRecord, "facts">,
): StudyRow | undefined {
  const studyId = record.facts.studyId;
  if (!studyId || !core.modules.has(LEGISLATURE_MODULE_ID)) return undefined;
  return studyById(coreAPI(core as CoreState), studyId) as unknown as
    StudyRow | undefined;
}

/** Whether the player filed in the contest and someone else won it. */
function ranAndLost(
  core: Readonly<CoreState>,
  playerId: PersonId,
  contestId: string | undefined,
  winnerId: string | undefined,
): boolean {
  if (!contestId || !winnerId || winnerId === playerId) return false;
  if (!core.modules.has(ELECTIONS_MODULE_ID)) return false;
  return (
    filingsOfPerson(coreAPI(core as CoreState), playerId) as unknown as {
      contestId: string;
    }[]
  ).some((filing) => filing.contestId === contestId);
}

/**
 * How many contests the player filed in and lost on an earlier day than the
 * count at hand (the count's record names someone else). The races settled
 * on the same ballot are one election, not a habit of losing.
 */
export function earlierLosses(
  core: Readonly<CoreState>,
  playerId: PersonId,
  contestId: string | undefined,
): number {
  if (!core.modules.has(ELECTIONS_MODULE_ID)) return zero;
  const settled = core.durableLog.get(`election-result:${contestId}` as never);
  if (!settled) return zero;
  const beforeDate = settled.date;
  // The counts that named the player, as their history tells them: a count
  // names everyone who filed for its seat (src/core2/modules/voting.ts).
  return historyOf(
    core as CoreState,
    { person: playerId },
    { kinds: [ELECTION_RESULT], from: "played" },
  ).filter((result) => {
    if (result.facts?.contestId === contestId) return false;
    const winner = result.facts?.winnerId;
    // Lost: among those who missed the cut (an at-large race seats several,
    // and a winner of another seat lost nothing); a record kept before
    // `outIds` reads the winner.
    const out = result.facts?.outIds;
    const lost = out
      ? (JSON.parse(out) as string[]).includes(playerId)
      : !!winner && winner !== playerId;
    return lost && result.date < beforeDate;
  }).length;
}

/** The record kind of a count that settled a race (src/core2/modules/voting.ts). */
const ELECTION_RESULT = "election-result";

function playerHolds(
  rule: string,
  core: Readonly<CoreState>,
  playerId: PersonId,
  standing: PlayerStanding,
  record: QueuedRecord,
): boolean {
  const serving = standing.officeIds.size > zero;
  switch (rule) {
    case "anyone":
      return true;
    case "resident":
      return !serving && !standing.filed;
    case "public-figure":
      return serving || standing.filed;
    case "serving":
      return serving;
    case "working-or-public": {
      // Someone who could put in a word: they work somewhere, or hold or seek office.
      const job = core.people.get(playerId)?.jobId;
      return (
        serving ||
        standing.filed ||
        (!!job && core.jobs.get(job)?.endsAt === undefined)
      );
    }
    case "heard-it":
      // The player is among those who saw or heard the record (a case made to them).
      return record.witnessIds.includes(playerId);
    case "voted-on-it": {
      const source = record.facts.sourceRecordId;
      return (
        !!source &&
        core.durableLog.get(source)?.personIds.includes(playerId) === true
      );
    }
    case "ran-in-it": {
      // The player filed in the contest the record settled.
      const contestId = record.facts.contestId;
      if (!contestId || !core.modules.has(ELECTIONS_MODULE_ID)) return false;
      return (
        filingsOfPerson(coreAPI(core as CoreState), playerId) as unknown as {
          contestId: string;
        }[]
      ).some((filing) => filing.contestId === contestId);
    }
    case "lost-again":
      // The player ran in the contest the record settled, lost it, and has
      // lost another before.
      return (
        ranAndLost(
          core,
          playerId,
          record.facts.contestId,
          record.facts.winnerId,
        ) && earlierLosses(core, playerId, record.facts.contestId) > zero
      );
    case "official-in-it":
      // A story of a bribe the player took (the report names the official).
      return record.facts.officialId === playerId;
    case "named-in-it":
      // The record is the player's own (their school year's end).
      return record.personIds.includes(playerId);
    case "same-body": {
      const body = bodyOfRecord(core, record);
      return !!body && standing.officeIds.has(body);
    }
    case "on-study": {
      // The player chairs the study committee the record names or sits on it.
      const study = studyOf(core, record);
      return (
        !!study &&
        (study.chairId === playerId || study.memberIds.includes(playerId))
      );
    }
    default:
      if (rule.startsWith("listed:"))
        // The record's fact lists the player (the members an override's
        // sponsor could still move).
        return (record.facts[rule.slice("listed:".length)] ?? "")
          .split(",")
          .includes(playerId);
      throw new Error(`Unknown circumstance player rule: ${rule}`);
  }
}

/**
 * The member's mentor in the party that asked them to run: the seated
 * officeholder who took them under their wing on the ask (`takeUnderWing`,
 * the party mentorship record), while they are alive and in the member's
 * town. None where no seasoned officeholder of the party lives there.
 */
export function partyMentor(
  core: Readonly<CoreState>,
  record: Pick<QueuedRecord, "personIds" | "facts">,
): PersonId[] {
  const askedId = record.personIds[zero];
  const partyId = record.facts.partyId;
  if (!askedId || !partyId) return [];
  const mentor = partyMentorOf(coreAPI(core as CoreState), askedId, partyId);
  return mentor ? [mentor] : [];
}

/** Who has a reason from the record to be there, before where is checked. */
function poolOf(
  source: string,
  core: Readonly<CoreState>,
  playerId: PersonId,
  record: QueuedRecord,
): { id: PersonId; named: boolean }[] {
  if (source === "named")
    return record.personIds.map((id) => ({ id, named: true }));
  if (source === "witnessed")
    return record.witnessIds.map((id) => ({ id, named: false }));
  if (source === "own-household") {
    // The people the player lives with.
    const player = core.people.get(playerId);
    return [
      ...(core.households.get(player?.householdId ?? "")?.memberIds ?? []),
    ]
      .filter((id) => id !== playerId)
      .sort()
      .map((id) => ({ id, named: false }));
  }
  if (source === "household-of-named") {
    const first = core.people.get(record.personIds[zero] ?? ("" as PersonId));
    return [...(core.households.get(first?.householdId ?? "")?.memberIds ?? [])]
      .filter((id) => id !== first?.id)
      .map((id) => ({ id, named: false }));
  }
  if (source === "ties-of-each-named") {
    // The people tied to anyone the record names (each candidate a count
    // settled): their family on record, their household, the people they knew.
    const ids = new Set<PersonId>();
    for (const namedId of record.personIds) {
      const named = core.people.get(namedId);
      if (!named) continue;
      for (const id of [
        namedId,
        ...named.familyIds,
        ...(core.households.get(named.householdId)?.memberIds ?? []),
        ...named.knownIds,
      ])
        ids.add(id);
    }
    return [...ids].sort().map((id) => ({
      id,
      named: record.personIds.includes(id),
    }));
  }
  if (source === "party-mentor")
    return partyMentor(core, record).map((id) => ({ id, named: false }));
  if (source === "classmates")
    // The others at the player's school that year.
    return classmatesOf(core, playerId).map((id) => ({ id, named: false }));
  if (source === "new-coworker")
    return record.personIds.map((id) => ({ id, named: true }));
  if (source === "lobbied-against") {
    // stopgapId: SG-WORDS-lobby-remembers-writeback
    // The lobbyists of the groups that met the voter on this bill and whose
    // way on it the voter's vote went against (an employers' group is against
    // the bill unless the meeting says otherwise).
    const billId = record.facts.billId;
    const vote = record.facts.vote;
    const voterId = record.personIds[zero];
    if (
      !billId ||
      !voterId ||
      (vote !== "yes" && vote !== "no") ||
      !core.modules.has(INTEREST_GROUPS_MODULE_ID)
    )
      return [];
    const cast = vote === "yes" ? P.one : P.negativeOne;
    return meetingsOn(coreAPI(core as CoreState), billId)
      .filter(
        (meeting) =>
          meeting.memberId === voterId &&
          meeting.lobbyistId !== null &&
          (meeting.side ?? P.negativeOne) * cast < zero,
      )
      .map((meeting) => ({ id: meeting.lobbyistId as PersonId, named: false }));
  }
  if (source === "study-members") {
    // The study committee's chair first, then its members: whoever sits on it
    // with the player (legislature.ts referToStudy, from the closest opponents).
    const study = studyOf(core, record);
    return study
      ? [
          { id: study.chairId as PersonId, named: true },
          ...study.memberIds.map((id) => ({
            id: id as PersonId,
            named: false,
          })),
        ]
      : [];
  }
  if (source.startsWith("fact:")) {
    // The people a fact of the record names (a message's candidate), or the
    // list it names in order, comma-joined (a hearing's witnesses).
    return (record.facts[source.slice("fact:".length)] ?? "")
      .split(",")
      .filter((id) => id && core.people.has(id as PersonId))
      .map((id) => ({ id: id as PersonId, named: true }));
  }
  if (source.startsWith("civic:")) {
    // A civic role the record's bill or body names (the press corps that
    // covers the body): the role's own fill, read as for any scene.
    const moment = {
      personId: playerId,
      causeId: record.id,
      date: core.date,
    } as unknown as Moment;
    return civicFill(
      source.slice("civic:".length),
      core,
      moment,
      new Set(),
    ).map((id) => ({ id, named: false }));
  }
  throw new Error(`Unknown circumstance pool: ${source}`);
}

function placedWith(
  rule: string,
  core: Readonly<CoreState>,
  playerId: PersonId,
  id: PersonId,
): boolean {
  const player = core.people.get(playerId)!;
  const other = core.people.get(id);
  if (!other) return false;
  switch (rule) {
    case "pool":
      return true;
    case "same-town":
      return other.placeId === player.placeId;
    case "same-household":
      return other.householdId === player.householdId;
    case "same-employer": {
      const mine = player.jobId ? core.jobs.get(player.jobId) : undefined;
      const theirs = other.jobId ? core.jobs.get(other.jobId) : undefined;
      return (
        !!mine &&
        !!theirs &&
        mine.endsAt === undefined &&
        theirs.endsAt === undefined &&
        mine.organizationId === theirs.organizationId
      );
    }
    case "known":
      return player.knownIds.has(id);
    case "rival":
      return sharesContest(core, playerId, id);
    default:
      throw new Error(`Unknown circumstance place rule: ${rule}`);
  }
}

/**
 * Today's best cast for each row, at most one scene per row, for the player
 * whose ledger this is. `importance` is the director's thread importance;
 * `staged` holds the records that already gave the player a moment today (a
 * record that names them is met the ordinary way, not twice). `due` says
 * whether the row's spacing allows a scene today.
 */
export function circumstancePicks(
  core: Readonly<CoreState>,
  book: PersonLedger,
  queue: readonly QueuedRecord[],
  weights: CastWeights,
  options: {
    importance: (otherId: PersonId) => number;
    staged: ReadonlySet<string>;
    due: (row: CircumstanceRow) => boolean;
    /** Whether a person may be cast for this record (not cast again for a record they already told). */
    castDue?: (
      id: PersonId,
      row: CircumstanceRow,
      record: QueuedRecord,
    ) => boolean;
    /** The cards on each string, built once (strings.ts). */
    strings?: StringIndex;
    /** Told why a record held for a row brings no one today. */
    turnedDown?: (
      row: CircumstanceRow,
      record: QueuedRecord,
      reason: HeldCut,
    ) => void;
  },
): CircumstancePick[] {
  const playerId = book.personId;
  const player = core.people.get(playerId);
  if (!player?.alive || !queue.length) return [];
  const strings =
    options.strings ?? cardsByString(SITUATION_LIBRARY, CIRCUMSTANCES);
  let standing: PlayerStanding | undefined;
  const best = new Map<string, CircumstancePick>();
  for (const record of queue) {
    if (options.staged.has(record.id)) continue;
    // A scene cites its cause: an event the log does not keep cannot call one.
    if (!record.direct && !core.durableLog.has(record.id)) continue;
    // A law story or a law's reach about another state's law calls no scene here.
    if (!lawReachesPlace(core, record)) continue;
    const namesPlayer = record.personIds.includes(playerId);
    for (const row of rowsOnRecord(strings, record.kind)) {
      // A record held for later calls only the rows that wait for it, each
      // on its own days.
      if (!!row.afterDays !== !!record.later) continue;
      if (record.later && !daysWaited(row).includes(record.waited!)) continue;
      if (namesPlayer && !row.playerNamed) continue;
      if (!rowReads(row, record)) continue;
      const turnedDown = (reason: HeldCut) => {
        if (record.later) options.turnedDown?.(row, record, reason);
      };
      if (!options.due(row)) {
        turnedDown("too-soon");
        continue;
      }
      if (row.outletTier && outletTierOf(core, record) !== row.outletTier)
        continue;
      standing ??= standingOf(core, playerId);
      if (!playerHolds(row.player, core, playerId, standing, record)) {
        turnedDown("not-received");
        continue;
      }
      let came = false;
      for (const source of row.pool)
        for (const { id, named } of poolOf(source, core, playerId, record)) {
          const person = core.people.get(id);
          if (id === playerId || person?.alive !== true) continue;
          // A child too young to know of politics, money, law or work is
          // never cast to tell it, by the age on their birth record.
          if (
            !row.childMayTell &&
            ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date)) <
              weights.newsTellerMinAge
          )
            continue;
          if (options.castDue && !options.castDue(id, row, record)) continue;
          if (!placedWith(row.where, core, playerId, id)) continue;
          // The one who comes does not live with the player where the row
          // says apart, and a seat's scene reaches only a player in office.
          if (!receives(core, playerId, row.receive, [id], row.place)) continue;
          came = true;
          const importance = options.importance(id);
          const closeness = importance / (one + importance);
          const sociability =
            core.people.get(id)!.traits["people-mind-v1:sociability"];
          const social =
            sociability === undefined
              ? zero
              : Math.min(
                  one,
                  Math.max(P.negativeOne, sociability / weights.traitScale),
                );
          const score =
            (named ? weights.named : weights.witnessed) +
            weights.tie * closeness +
            weights.sociability * social;
          const held = best.get(row.id);
          if (
            !held ||
            score > held.score ||
            (score === held.score &&
              (record.id < held.record.id ||
                (record.id === held.record.id && id < held.castId)))
          )
            best.set(row.id, { row, record, castId: id, score, closeness });
        }
      if (!came) turnedDown("no-one-to-come");
    }
  }
  return [...best.values()].sort((a, b) => a.row.id.localeCompare(b.row.id));
}

/** Whether a row's spacing allows a scene on `date`, from the day it last staged one. */
export function spacingAllows(
  last: IsoDate | undefined,
  everyDays: number,
  date: IsoDate,
): boolean {
  return !last || addDays(makeIsoDate(last), everyDays) <= date;
}
