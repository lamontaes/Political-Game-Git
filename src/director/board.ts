/**
 * The director's board (the Story lead's board design, Nov 16; owner, Nov 15,
 * 3:39 PM: read the whole set of scenes that could happen to this player, cut
 * it by who they are and what the records say, pick a few). Each moment's
 * bound cards (scheduling.ts bindMoment) pass the gates here, every one a
 * yes-or-no fact of the records, and each cut keeps the first gate it failed.
 * A card that a record stop rule stages (the person's own record, the
 * household's, a tie met today, a type that stops the day, a moment felt at or
 * over the interrupt line) stops the day whatever else the day holds. Every
 * other card waits on the day's board: once a day, for each watched person,
 * `pickFromBoard` weighs today's waiting moments and every scene from
 * circumstance the producer offered, by the amount each was felt, checks the
 * wordings of the best before it is picked, and picks one while the life has
 * room (its pace over the trailing year, counted in picks made). Ties break
 * by the stable hash; nothing is drawn by chance.
 */
import { stableHash } from "../core2/kernel/ids";
import { lastMetOnRow } from "../core2/closeness";
import { coreAPI } from "../core2/state";
import {
  ELECTIONS_MODULE_ID,
  filingsOfPerson,
} from "../core2/modules/elections";
import { contestOf } from "../core2/elections-reads";
import { lawRowById } from "../core2/modules/laws-reads";
import { billById } from "../core2/modules/bodies-reads";
import { LAWS_MODULE_ID } from "../core2/modules/laws";
import { LEGISLATURE_MODULE_ID, votesOn } from "../core2/modules/legislature";
import { OFFICE_DAY_MODULE_ID, stopsOf } from "../core2/modules/office-day";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import { P } from "../core2/parameters";
import type { CoreState, IsoDate, PersonId } from "../core2/types";
import { LETTER_TYPE, letterFacts, SAID_YES } from "./letter-facts";
import { nextMeetingFacts } from "./meeting-facts";
import {
  bindMoment,
  paceOf,
  paceRank,
  receives,
  serving,
  SITUATION_LIBRARY,
  type CoverageRow,
  type SceneBinding,
  type ScheduleEntry,
  type SituationLibrary,
} from "./scheduling";
import { cardCut, cardWeight, type CardFields } from "./card-facts";
import { CIRCUMSTANCES, seasonShareOf, type HeldCut } from "./circumstance";
import type { Moment, PersonLedger } from "./types";

const zero = P.zero;
const one = P.one;

/** A tie that grew: the friend's ask (situation-types.json). */
const FRIENDS_TYPE = "becoming-friends";

/**
 * The first gate a card or a candidate failed, in the order they are read:
 * a type that yields to another bound for the same cause, a race already
 * decided, a kind the player filtered out, a season full, nothing changed
 * since the same scene, nothing the game can settle to ask, a cast the
 * type's receive rule refuses, a sitting already staged today that took the
 * cause in, an office stop the player switched off; then, on the day's board,
 * no wordings past the opener or no one to speak, a skip that only a scene met
 * where the player is can stop, a life with no room left in its year, and a
 * candidate another outscored.
 */
export type BoardCut =
  | "yields"
  | "contest-passed"
  | "not-allowed"
  | "season-cap"
  | "nothing-changed"
  | "nothing-to-ask"
  | "not-received"
  | "joined"
  | "switched-off"
  | "silent"
  | "nothing-said"
  | "skipping"
  | "no-room"
  | "outscored"
  /** A fact the card requires does not hold (card-facts.ts). */
  | "requires"
  /** A fact the card excludes holds: a no on record (card-facts.ts). */
  | "excludes"
  /** The person told the one who comes no about this scene twice already. */
  | "asked-twice";

/** A scene from circumstance the producer offered and the board never stored. */
export interface BoardOffer {
  rowId: string;
  typeKey: string;
  causeId: string;
  castId: PersonId;
  score: number;
  cut: BoardCut;
  /** The card's own fact that failed, where one did. */
  fact?: string;
}

/** Counts why a scene from circumstance was turned down today, by its row and the reason. */
export function turnDown(
  book: PersonLedger,
  date: IsoDate,
  offer: {
    rowId: string;
    causeId: string;
    castId?: PersonId;
    reason: BoardCut | HeldCut;
    fact?: string;
  },
): void {
  const { rowId, reason, fact, causeId, castId } = offer;
  const counts = (book.turnedDown ??= new Map());
  const key = [rowId, reason, ...(fact ? [fact] : [])].join("|");
  counts.set(key, {
    rowId,
    reason,
    ...(fact ? { fact } : {}),
    days: (counts.get(key)?.days ?? zero) + one,
    last: { date, causeId, ...(castId ? { castId } : {}) },
  });
}

/** What the board did with one moment, on its schedule entry (dev mode reads it). */
export interface EntryBoard {
  /** Each type the moment bound, with the first gate it failed (none: it staged). */
  cards: { typeKey: string; cut?: BoardCut }[];
  /** The amounts the score read: how strongly the moment was felt. */
  reads: { impact: number } & Record<string, number>;
  /** The records the card's weights read (card-facts.ts cardWeight), for the trace box. */
  readIds?: string[];
  score: number;
  /** On the day's board, waiting for the day's pick. */
  pending?: true;
  /** The day's pick. */
  picked?: true;
  /** Its cause is the person's own record: weighed outside the pace's room, and not spending it. */
  own?: true;
  /** Why the moment was not the day's pick. */
  cut?: BoardCut;
  /** The day's scenes from circumstance weighed beside it and never stored. */
  offers?: BoardOffer[];
  /** The life's room on the day's board, as the pick read it (kept on the same entry as the offers). */
  room?: BoardRoom;
}

/**
 * The life's room as the day's pick read it: the pace over the trailing year,
 * times the standing's multiplier, less the picks made this year whose cause
 * was not the person's own record. A candidate whose cause is their own record
 * is weighed outside it (its entry's board says `own`).
 */
export interface BoardRoom {
  pace: number;
  standing: number;
  picks: number;
  left: number;
}

/**
 * A card's own gates and weights: its situation type's row, joined with the
 * row of the scene from circumstance that called it, where one did.
 */
export function cardFieldsOf(
  library: SituationLibrary,
  typeKey: string,
  circumstanceRowId?: string,
): CardFields {
  const type = library.types.find((row) => row.key === typeKey);
  const circ = circumstanceRowId
    ? CIRCUMSTANCES.rows.find((row) => row.id === circumstanceRowId)
    : undefined;
  const join = <T>(a?: readonly T[], b?: readonly T[]) =>
    a || b ? [...(a ?? []), ...(b ?? [])] : undefined;
  const requires = join(type?.requires, circ?.requires);
  const excludes = join(type?.excludes, circ?.excludes);
  const weights = join(type?.weights, circ?.weights);
  const pull = join(type?.pull, circ?.pull);
  return {
    ...(requires ? { requires } : {}),
    ...(excludes ? { excludes } : {}),
    ...(weights ? { weights } : {}),
    ...(pull ? { pull } : {}),
  };
}

const CIRCUMSTANCE_LABEL = "circumstance:";

/**
 * Weighs one stored moment as it arrives: its cards through the gates, and
 * whether a record stop rule stages it now. Pure over the core and the
 * ledger; the caller stores the entry. A moment no stop rule stages waits on
 * the day's board (`pending`) for `pickFromBoard`.
 */
export function scheduleMoment(
  core: Readonly<CoreState>,
  book: PersonLedger,
  moment: Moment,
  options: {
    mode: string;
    interruptImpact: number;
    /**
     * The scene kinds the player allows to interrupt (their filter record);
     * absent means every kind. A moment whose scenes are all filtered out
     * becomes a journal line and stops nothing.
     */
    allowedKinds?: ReadonlySet<string>;
    /**
     * A kind of place tried first for a type (situation-type key to setting
     * kind), set by dev mode's force-scene; the type's own order follows.
     */
    preferredSettings?: ReadonlyMap<string, string>;
    /** The player's own press put them there: outside the season's cap, and never folded into a scene already played today. */
    pressed?: true;
    /**
     * The game starts with this moment's scene (the President's address): it
     * is no pick of the day. It never waits on the board or spends the
     * life's room, and it owes the clock no stop.
     */
    opensTheGame?: boolean;
  },
  library: SituationLibrary = SITUATION_LIBRARY,
): ScheduleEntry {
  const person = core.people.get(moment.personId);
  if (!person) throw new Error(`Scheduled moment has no person: ${moment.id}`);
  const pace = paceOf(library, person.birthDate, moment.date);
  const rank = paceRank(library, book, moment);
  const { found, staged, cuts, ...bound } = bindMoment(
    core,
    book,
    moment,
    options,
    library,
  );
  let coverage: CoverageRow | undefined = bound.coverage;
  // The player's filter: only the scene kinds they allow stage or interrupt.
  const allowed = options.allowedKinds;
  // One sitting covers a day: a scene of the same kind with the same people
  // already staged today takes this cause in (five bills signed in one
  // afternoon are one press availability, not five). A later day is a new
  // cause with its own record: what holds a repeat back is the record, below.
  const castOf = (row: SceneBinding) =>
    `${row.typeKey}|${row.roles
      .flatMap((role) => role.personIds)
      .sort()
      .join(",")}`;
  const sittingToday = new Set(
    book.schedule
      .filter(
        (entry) =>
          entry.date === moment.date &&
          entry.momentId !== moment.id &&
          // A moment waiting on today's board is the day's sitting too.
          (entry.outcome !== "journal-line" || !!entry.board?.pending),
      )
      .flatMap((entry) => entry.bindings.map((row) => castOf(row))),
  );
  const wanted = allowed
    ? staged.filter((row) => allowed.has(row.typeKey))
    : staged;
  const eachCause = (row: SceneBinding) =>
    library.types.find((type) => type.key === row.typeKey)?.eachCause ?? false;
  // One type cannot take a season: past its cap of scenes in the season's
  // window, its causes go to the journal (the plan of Oct 28, section 3: the
  // floor vote fired 121 times in one played year). Types that share a spacing
  // share the cap: an ask and a signature at the door are both doors.
  const seasonStart = addDays(
    makeIsoDate(moment.date),
    -library.scheduling.seasonCap.days,
  );
  const inSeason = new Map<string, number>();
  for (const entry of book.schedule)
    if (
      entry.date > seasonStart &&
      entry.date <= moment.date &&
      entry.momentId !== moment.id &&
      entry.outcome !== "journal-line" &&
      // An outing's two doors count once.
      !entry.secondOf
    )
      for (const share of new Set(
        entry.bindings.map((row) => seasonShareOf(row.typeKey)),
      ))
        inSeason.set(share, (inSeason.get(share) ?? zero) + one);
  // A cast the type's receive rule refuses goes to the journal: nobody who
  // lives with the person comes to the house, and a seat scene reaches only
  // someone in office.
  const receivable = (row: SceneBinding) => {
    const type = library.types.find((t) => t.key === row.typeKey);
    const askerIds = type?.asker
      ? (row.roles.find((role) => role.role === type.asker)?.personIds ?? [])
      : [];
    return receives(
      core,
      book.personId,
      type?.receive,
      askerIds,
      row.setting.kind,
    );
  };
  // A letter from a writer whose earlier letter was already staged plays
  // again only with something on record since: news of the writer's life, a
  // birthday they missed at the reader's table or their own birthday near
  // (letter-facts.ts). The same ask with nothing changed goes to the journal.
  const lettered = new Set(
    book.schedule
      .filter(
        (entry) =>
          entry.date <= moment.date &&
          entry.momentId !== moment.id &&
          entry.outcome !== "journal-line",
      )
      .flatMap((entry) =>
        entry.bindings
          .filter((row) => row.typeKey === LETTER_TYPE)
          .map((row) => castOf(row)),
      ),
  );
  const sameLetter = (row: SceneBinding) => {
    if (row.typeKey !== LETTER_TYPE || !lettered.has(castOf(row))) return false;
    const writer = row.roles.find((role) => role.role === "writer")?.personIds[
      zero
    ];
    const reader = row.roles.find((role) => role.role === "reader")?.personIds[
      zero
    ];
    if (!writer || !reader) return false;
    const said = letterFacts(
      core,
      LETTER_TYPE,
      moment.causeId,
      writer,
      reader,
      () => null,
    );
    // A yes the reader already wrote back is not news: it changes what the
    // letter asks, never whether it is staged (letter-facts.ts, said-yes).
    return Object.keys(said).filter((key) => key !== SAID_YES).length === zero;
  };
  // The same scene with the same people about the same record again is not
  // staged: an earlier day's scene of this cast was staged for a cause record of
  // the same kind with the same facts, so nothing on record is new. A record
  // with any fact of its own (another bill, another law, another speech) is a
  // new cause and stages. A letter reads what has happened since instead
  // (above), and a scene about each cause keeps every one.
  const factsKey = (id: string) => {
    const record = core.durableLog.get(id);
    return record
      ? `${record.kind}|${JSON.stringify(Object.entries(record.facts ?? {}).sort(([a], [b]) => a.localeCompare(b)))}`
      : "";
  };
  const stagedCauses = new Map<string, Set<string>>();
  for (const entry of book.schedule) {
    if (
      entry.date >= moment.date ||
      entry.momentId === moment.id ||
      entry.outcome === "journal-line"
    )
      continue;
    const cause = book.momentsById.get(entry.momentId)?.causeId;
    const key = cause ? factsKey(cause) : "";
    if (!key) continue;
    for (const row of entry.bindings) {
      const seen = stagedCauses.get(castOf(row)) ?? new Set<string>();
      seen.add(key);
      stagedCauses.set(castOf(row), seen);
    }
  }
  const sameRecordAgain = (row: SceneBinding) =>
    !eachCause(row) &&
    row.typeKey !== LETTER_TYPE &&
    !!stagedCauses.get(castOf(row))?.has(factsKey(moment.causeId));
  // A scene the player pressed for themselves (their own ask to a colleague
  // to sign on, to vote, to serve) is not counted against a season: each one
  // is a record of the player's own act, already limited by what is on the
  // record (one sitting a day with the same person, the same bill asked of
  // the same person once in the repeat window, a person who said no knows it
  // and says so), and the second door of an outing, whose first was counted.
  const pressedByPlayer = (row: SceneBinding) => {
    if (options.pressed) return true;
    const type = library.types.find((t) => t.key === row.typeKey);
    return (
      !!type?.playerAsks &&
      type.causes.every(
        (cause) => cause.match?.label?.startsWith("cause:event:") ?? false,
      )
    );
  };
  // A friend asks only for what the game can settle now (the Words lead,
  // Nov 15; owner's ruling: a colleague asks only for what the game can do):
  // the next posted town meeting the player may come to. With none, the
  // scene is not staged rather than dropped at its request.
  const nothingToAsk = (row: SceneBinding) =>
    row.typeKey === FRIENDS_TYPE && !nextMeetingFacts(core).meeting;
  const seasonFull = (row: SceneBinding) =>
    !pressedByPlayer(row) &&
    !library.types.find((type) => type.key === row.typeKey)?.openDecision &&
    (inSeason.get(seasonShareOf(row.typeKey)) ?? zero) >=
      library.scheduling.seasonCap.value;
  const heldBack = wanted.flatMap(
    (row): NonNullable<ScheduleEntry["heldBack"]> =>
      seasonFull(row)
        ? [{ typeKey: row.typeKey, reason: "season-cap" }]
        : sameLetter(row) || sameRecordAgain(row)
          ? [{ typeKey: row.typeKey, reason: "nothing-changed" }]
          : nothingToAsk(row)
            ? [{ typeKey: row.typeKey, reason: "nothing-to-ask" }]
            : [],
  );
  // The card's own gates and weights (card-facts.ts), read against the one
  // who comes: the type's asker, else the first role the person is not in.
  const circumstanceRow = moment.label.startsWith(CIRCUMSTANCE_LABEL)
    ? moment.label.slice(CIRCUMSTANCE_LABEL.length)
    : undefined;
  const contextOf = (row: SceneBinding) => {
    const type = library.types.find((t) => t.key === row.typeKey);
    const castId = (
      type?.asker
        ? row.roles.find((role) => role.role === type.asker)?.personIds
        : row.roles.find((role) => !role.personIds.includes(moment.personId))
            ?.personIds
    )?.[zero];
    return {
      core,
      personId: moment.personId,
      ...(castId ? { castId } : {}),
      causeId: moment.causeId,
      typeKey: row.typeKey,
      family: type?.purpose ?? row.typeKey,
    };
  };
  const ownGate = (row: SceneBinding): BoardCut | undefined =>
    cardCut(
      cardFieldsOf(library, row.typeKey, circumstanceRow),
      contextOf(row),
      library,
    )?.cut;
  // Each card's first failed gate, in the order the gates are read.
  const firstCut = (row: SceneBinding): BoardCut | undefined =>
    cuts.get(row.typeKey) ??
    (allowed && !allowed.has(row.typeKey)
      ? "not-allowed"
      : // A no on record, or a fact the card needs, is read before the
        // repeat rules: it is why the scene is not staged.
        (ownGate(row) ??
        heldBack.find((held) => held.typeKey === row.typeKey)?.reason ??
        (!receivable(row)
          ? "not-received"
          : !options.pressed && !eachCause(row) && sittingToday.has(castOf(row))
            ? "joined"
            : undefined)));
  const cards = found.map((row) => {
    const cut = firstCut(row);
    return { typeKey: row.typeKey, ...(cut ? { cut } : {}) };
  });
  const bindings = wanted.filter((row) => !firstCut(row));
  // The day's own sitting takes this cause in, so its scene cites both
  // records. A sitting on an earlier day within the repeat window does not:
  // that scene has been played.
  const sittings = new Map(
    book.schedule
      .filter(
        (entry) =>
          entry.date === moment.date &&
          entry.momentId !== moment.id &&
          // A moment waiting on today's board is the day's sitting too.
          (entry.outcome !== "journal-line" || !!entry.board?.pending),
      )
      .flatMap((entry) =>
        entry.bindings.map((row) => [castOf(row), row] as const),
      ),
  );
  for (const row of wanted) {
    if (options.pressed || eachCause(row)) continue;
    const sitting = sittings.get(castOf(row));
    if (!sitting) continue;
    sitting.joined ??= [];
    if (!sitting.joined.some((entry) => entry.momentId === moment.id))
      sitting.joined.push({ momentId: moment.id, causeId: moment.causeId });
  }
  // News from the household's own records (a parent's lost job, a death, a
  // serious illness) is a family scene at home whatever its size (owner,
  // Oct 14, 2026, night: the director picks the family scene the
  // household's records make apply).
  // A record of the whole household (an eviction) is a family scene for
  // each of them, with no one else named.
  // A record of one's own life that names them (a filing, the count of their
  // own race, a story against them) is met where its scene is set that day:
  // at home, or for an officeholder at the office or by phone.
  const household = person.householdId;
  const met = new Set(library.scheduling.ownRecordSettings ?? ["home"]);
  const householdNews =
    ((library.scheduling.householdScenes.includes(moment.label) &&
      moment.counterpartIds.some(
        (id) => core.people.get(id)?.householdId === household,
      )) ||
      (library.scheduling.householdRecordScenes?.includes(moment.label) ??
        false)) &&
    bindings.some((row) => row.setting.kind === "home");
  const ownNews =
    (library.scheduling.ownRecordScenes?.includes(moment.label) ?? false) &&
    moment.selfNamed === true &&
    bindings.some((row) => met.has(row.setting.kind) || row.setting.seat);
  const familyNews = householdNews || ownNews;
  // A tie that turned with someone the person spent time with (a friendship
  // grown over many meetings, a falling-out) is met then, with them: its
  // cause is the relationship record, contacted on the day its change was
  // measured or the day before, as a day's ties are read once it closes.
  const contacted = moment.label.startsWith("tie:")
    ? (() => {
        const row = core.relationships.get(moment.causeId);
        return row ? (lastMetOnRow(row) ?? undefined) : undefined;
      })()
    : undefined;
  const tieMet =
    !!contacted &&
    contacted >= addDays(makeIsoDate(moment.date), -one) &&
    contacted <= moment.date;
  const waits =
    bindings.length > zero &&
    bindings.every(
      (row) => library.types.find((type) => type.key === row.typeKey)?.waits,
    );
  // The one whose record it is: named by the moment, or by the cause record
  // itself (a birth names its parents, though its moment is about the child).
  const ownRecord =
    moment.selfNamed === true ||
    !!core.durableLog.get(moment.causeId)?.personIds.includes(moment.personId);
  // A scene that follows an office stop the player switched off (a desk
  // visit, the desk switch) neither stops the day nor waits for them: the
  // player is away from it, and the moment is the Journal's line.
  const switchedOff = (row: (typeof bindings)[number]) => {
    const type = library.types.find((each) => each.key === row.typeKey);
    return (
      !!type?.stopSwitch &&
      core.modules.has(OFFICE_DAY_MODULE_ID) &&
      stopsOf(coreAPI(core), moment.personId)[type.stopSwitch] === false
    );
  };
  const away =
    bindings.length > zero && bindings.every((row) => switchedOff(row));
  const stopsDay =
    ownRecord &&
    bindings.some(
      (row) =>
        !switchedOff(row) &&
        library.types.find((type) => type.key === row.typeKey)?.stopsDay,
    );
  const stops =
    bindings.length > zero &&
    !options.opensTheGame &&
    !away &&
    (moment.impact >= options.interruptImpact ||
      familyNews ||
      tieMet ||
      stopsDay) &&
    !waits;
  if (!found.length)
    coverage ??= {
      momentId: moment.id,
      personId: moment.personId,
      label: moment.label,
      impact: moment.impact,
      reason: "no-type",
    };
  // Which of the record stop rules stopped the day, kept for dev mode's trace.
  const stopsBecause = stops
    ? (
        [
          ["impact", moment.impact >= options.interruptImpact],
          ["household", householdNews],
          ["own-record", ownNews],
          ["tie", tieMet],
          ["stops-day", stopsDay],
        ] as const
      )
        .filter(([, holds]) => holds)
        .map(([rule]) => rule)
    : [];
  const live = options.mode === "live";
  // The card's weights move its score: the best of the bound cards.
  const weighed = bindings
    .map((row) =>
      cardWeight(
        cardFieldsOf(library, row.typeKey, circumstanceRow),
        contextOf(row),
      ),
    )
    .reduce(
      (best, row) => (row.factor > best.factor ? row : best),
      bindings.length
        ? { factor: -one, reads: {}, recordIds: [] as string[] }
        : { factor: one, reads: {}, recordIds: [] as string[] },
    );
  // Bound and not stopped by a rule: the moment waits on the day's board.
  // The scene the game starts with is staged as it is weighed.
  const opens = bindings.length > zero && !!options.opensTheGame;
  const pending = bindings.length > zero && !away && !stops && !opens;
  return {
    momentId: moment.id,
    date: moment.date,
    outcome: stops || opens ? "scene-now" : "journal-line",
    mode: options.mode,
    interrupt: stops,
    ...(stopsBecause.length ? { stopsBecause } : {}),
    ...(opens ? { opensTheGame: true as const } : {}),
    stopsSkip: !live && stops,
    rank,
    pace,
    bindings,
    ...(heldBack.length ? { heldBack } : {}),
    ...(found.length ? {} : { coverage }),
    board: {
      cards,
      reads: { ...weighed.reads, impact: moment.impact },
      ...(weighed.recordIds.length ? { readIds: weighed.recordIds } : {}),
      score: moment.impact * weighed.factor,
      ...(pending ? { pending: true as const } : {}),
      ...(away ? { cut: "switched-off" as const } : {}),
    },
  };
}

/** A candidate on the day's board: a waiting moment, or a scene from circumstance offered. */
interface Candidate {
  /** The waiting moment's entry, for a moment already stored. */
  entry?: ScheduleEntry;
  /** The offer, for a scene from circumstance not stored until it is weighed. */
  offer?: BoardOfferInput;
  /** The row says its scene comes ahead of the day's others (circumstances.json `before`). */
  before: boolean;
  score: number;
  /** The cause is a record of the person's own (their vote, bill, law or act): it outranks an equal amount about someone else. */
  own: boolean;
  key: string;
}

/** A scene from circumstance the producer offers the day's board (ledger.ts produceCircumstances). */
export interface BoardOfferInput {
  rowId: string;
  typeKey: string;
  causeId: string;
  castId: PersonId;
  /** How far through the days its row waits its record is, from none to one. */
  waited?: number;
  /** The amount it would be felt, on the same scale as a moment's impact. */
  score: number;
  before: boolean;
  /** The row follows a record of the player's own life: met as their own record, whatever the score. */
  lived: boolean;
  /** Stores its moment, as any moment is stored and weighed, and returns its entry. */
  stage: () => ScheduleEntry | undefined;
}

/** Whether the person has filed in a contest whose election day is still ahead. */
function filedAhead(core: Readonly<CoreState>, personId: PersonId): boolean {
  const api = coreAPI(core as CoreState);
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return false;
  // Through the elections engine's own reads, never its tables.
  return filingsOfPerson(api, personId).some((filing) => {
    if (filing.status === "withdrawn") return false;
    const contest = contestOf(api, filing.contestId);
    return !contest?.electionDate || contest.electionDate >= core.date;
  });
}

/**
 * How many times its pace a life's year holds, by who the person is now: an
 * officeholder (serves a term) holds more scored scenes than a filed
 * candidate (a contest still ahead), and theirs more than a life with
 * neither (situation-types.json standingPace, TUNABLE). A flat multiplier
 * until the cards' weights decide what fills the room
 * (SG-DIRECTOR-board-room-by-standing).
 */
export function standingMultiplier(
  library: SituationLibrary,
  core: Readonly<CoreState>,
  personId: PersonId,
): number {
  const row = library.scheduling.standingPace;
  if (!row) return one;
  if (serving(core, personId)) return row.office;
  if (filedAhead(core, personId)) return row.filed;
  return row.none;
}

/** Whether a record is an act of the person's own: of an act kind (situation-types.json ownActKinds) and naming them. */
function actOf(
  library: SituationLibrary,
  personId: PersonId,
  record: { kind: string; personIds: readonly PersonId[] } | undefined,
): boolean {
  return (
    !!record &&
    (library.scheduling.ownActKinds?.kinds ?? []).includes(record.kind) &&
    record.personIds.includes(personId)
  );
}

/** Whether the person passed a law: they sponsored the bill that enacted it, or voted yes on it. */
function lawPassedBy(
  core: Readonly<CoreState>,
  personId: PersonId,
  lawId: string,
): boolean {
  if (
    !core.modules.has(LAWS_MODULE_ID) ||
    !core.modules.has(LEGISLATURE_MODULE_ID)
  )
    return false;
  const api = coreAPI(core as CoreState);
  // Through the laws' and the bills' own reads, never their tables.
  const law = lawRowById(api, lawId) as unknown as
    { terms?: { enactedByBill?: string } } | undefined;
  const billId = law?.terms?.enactedByBill;
  if (!billId) return false;
  const bill = billById(api, billId) as unknown as
    { sponsorId?: string } | undefined;
  if (bill?.sponsorId === personId) return true;
  return votesOn(api, billId).some(
    (row) => row.memberId === personId && row.vote === "yes",
  );
}

/**
 * Whether a cause is the person's own record: a record of their own act (a
 * vote cast, a bill they wrote or carried, a filing, an executive act, a
 * speech they gave), a record that reads one (a story of the vote they cast,
 * by its source record), or a law they passed reaching someone (Story lead,
 * Nov 17). Attending a sitting is not one: it is the job, and the household's
 * evening without them is the world reacting to it.
 */
export function ownCause(
  core: Readonly<CoreState>,
  personId: PersonId,
  causeId: string | undefined,
  library: SituationLibrary = SITUATION_LIBRARY,
): boolean {
  const record = causeId ? core.durableLog.get(causeId) : undefined;
  if (!record) return false;
  if (actOf(library, personId, record)) return true;
  const source = record.facts?.sourceRecordId;
  if (source && actOf(library, personId, core.durableLog.get(source)))
    return true;
  const lawId = record.facts?.lawId;
  return !!lawId && lawPassedBy(core, personId, lawId);
}

/**
 * Scenes picked by the board over the trailing year whose cause was not the
 * person's own record: the life's room is its pace less these. A consequence
 * of what the person did is not rationed by the room (Story lead, Nov 17).
 */
export function picksInYear(
  library: SituationLibrary,
  book: PersonLedger,
  date: IsoDate,
): number {
  const since = addDays(makeIsoDate(date), -library.scheduling.trailingDays);
  const days = book.boardPicks ?? [];
  // The days are kept in order: those a year gone are dropped as they are read.
  let gone = zero;
  while (gone < days.length && days[gone]! <= since) gone += one;
  if (gone) days.splice(zero, gone);
  return days.length;
}

/**
 * The day's one pick for a watched person, from every candidate on their
 * board: the moments waiting since today's weighing and the scenes from
 * circumstance offered. The best by the amount felt is read first (a row that
 * comes ahead of the day's others first of all; of equal amounts, a cause
 * that is the person's own record before one about someone else, then the
 * stable hash), its wordings checked, and the first whose wordings hold is picked
 * while the life has room, or whatever the room when its cause is the
 * person's own record. A scene met where the person is plays now; any
 * other waits for them, and while time is skipped only a scene met where they
 * are can stop the skip. Every candidate not picked keeps why on its entry.
 * Returns the pick, and the scene from circumstance staged first as the
 * person's own record.
 */
export function pickFromBoard(
  core: Readonly<CoreState>,
  book: PersonLedger,
  input: {
    date: IsoDate;
    mode: string;
    /** The moments weighed since the last pick that no stop rule staged. */
    pending: readonly ScheduleEntry[];
    offers: readonly BoardOfferInput[];
    /** Why the entry's scene cannot be worded (no one speaks, nothing past its opener), or nothing. */
    worded: (entry: ScheduleEntry) => "silent" | "nothing-said" | undefined;
  },
  library: SituationLibrary = SITUATION_LIBRARY,
): { picked?: ScheduleEntry; stops: ScheduleEntry[] } {
  const stops: ScheduleEntry[] = [];
  const candidates: Candidate[] = [];
  for (const entry of input.pending) {
    if (!entry.board?.pending) continue;
    delete entry.board.pending;
    candidates.push({
      entry,
      before: false,
      score: entry.board.score,
      own: ownCause(
        core,
        book.personId,
        book.momentsById.get(entry.momentId)?.causeId,
        library,
      ),
      key: entry.momentId,
    });
  }
  // An offer whose card's own gate fails is cut before it is weighed; the
  // rest are weighed by their card's weights.
  const offered: BoardOffer[] = [];
  for (const offer of input.offers) {
    const fields = cardFieldsOf(library, offer.typeKey, offer.rowId);
    const type = library.types.find((row) => row.key === offer.typeKey);
    const context = {
      core,
      personId: book.personId,
      castId: offer.castId,
      causeId: offer.causeId,
      ...(offer.waited === undefined ? {} : { waited: offer.waited }),
      typeKey: offer.typeKey,
      family: type?.purpose ?? offer.typeKey,
    };
    const cut = cardCut(fields, context, library);
    if (cut) {
      offered.push({
        rowId: offer.rowId,
        typeKey: offer.typeKey,
        causeId: offer.causeId,
        castId: offer.castId,
        score: offer.score,
        ...cut,
      });
      turnDown(book, input.date, {
        ...offer,
        reason: cut.cut,
        ...(cut.fact ? { fact: cut.fact } : {}),
      });
      continue;
    }
    candidates.push({
      offer,
      before: offer.before,
      score: offer.score * cardWeight(fields, context).factor,
      own: ownCause(core, book.personId, offer.causeId, library),
      key: `${offer.rowId}|${offer.causeId}|${offer.castId}`,
    });
  }
  if (!candidates.length) return { stops };
  const tie = (candidate: Candidate) =>
    stableHash(`${book.personId}:${input.date}:${candidate.key}`);
  candidates.sort(
    (a, b) =>
      Number(b.before) - Number(a.before) ||
      b.score - a.score ||
      Number(b.own) - Number(a.own) ||
      tie(a).localeCompare(tie(b)),
  );
  const person = core.people.get(book.personId);
  const pace = person ? paceOf(library, person.birthDate, input.date) : zero;
  const standing = person
    ? standingMultiplier(library, core, book.personId)
    : zero;
  const picks = person ? picksInYear(library, book, input.date) : zero;
  const room = pace * standing - picks;
  const live = input.mode === "live";
  // The best scene from circumstance that follows a record of the person's
  // own life (a door on their canvass, their own chamber's floor) is met as
  // their own record: a stop rule, whatever the score and the room. The
  // rest of them weigh like any other candidate.
  const lived = candidates.find((row) => row.offer?.lived);
  if (lived) {
    candidates.splice(candidates.indexOf(lived), one);
    const entry = lived.offer!.stage();
    if (entry?.board?.pending) {
      delete entry.board.pending;
      const unworded = input.worded(entry);
      if (unworded) {
        entry.board.cut = unworded;
        turnDown(book, input.date, { ...lived.offer!, reason: unworded });
      } else {
        entry.outcome = "scene-now";
        entry.interrupt = true;
        entry.stopsBecause = ["own-record"];
        entry.stopsSkip = !live;
        stops.push(entry);
      }
    }
  }
  const metWhereYouAre = library.scheduling.metWhereYouAre ?? [];
  const passed: ScheduleEntry[] = [];
  let picked: ScheduleEntry | undefined;
  for (const candidate of candidates) {
    const cutOffer = (cut: BoardCut) => {
      turnDown(book, input.date, { ...candidate.offer!, reason: cut });
      offered.push({
        rowId: candidate.offer!.rowId,
        typeKey: candidate.offer!.typeKey,
        causeId: candidate.offer!.causeId,
        castId: candidate.offer!.castId,
        score: candidate.score,
        cut,
      });
    };
    // The room is for the world coming to the person unbidden: a candidate
    // whose cause is their own record (a story of their vote, a law they
    // passed reaching someone, an act of theirs) is weighed outside it.
    if (picked || (room <= zero && !candidate.own)) {
      const cut = picked ? "outscored" : "no-room";
      if (candidate.entry) candidate.entry.board!.cut = cut;
      else cutOffer(cut);
      continue;
    }
    // A scene from circumstance is stored and weighed like any moment once
    // it is the best left on the board.
    const entry = candidate.entry ?? candidate.offer!.stage();
    if (!entry?.board) continue;
    passed.push(entry);
    // Its own weighing staged it (a record stop rule), or bound nothing.
    if (!candidate.entry && !entry.board.pending) {
      const cut = entry.board.cards.find((card) => card.cut)?.cut;
      if (cut) turnDown(book, input.date, { ...candidate.offer!, reason: cut });
      continue;
    }
    delete entry.board.pending;
    const moment = book.momentsById.get(entry.momentId);
    const metHere =
      !!moment &&
      metWhereYouAre.some((prefix) => moment.label.startsWith(prefix));
    const waits = entry.bindings.every(
      (row) => library.types.find((type) => type.key === row.typeKey)?.waits,
    );
    const now = metHere && !waits;
    if (!live && !now) {
      entry.board.cut = "skipping";
      if (candidate.offer)
        turnDown(book, input.date, { ...candidate.offer, reason: "skipping" });
      continue;
    }
    const unworded = input.worded(entry);
    if (unworded) {
      entry.board.cut = unworded;
      if (candidate.offer)
        turnDown(book, input.date, { ...candidate.offer, reason: unworded });
      continue;
    }
    entry.board.picked = true;
    if (candidate.own) entry.board.own = true;
    else (book.boardPicks ??= []).push(input.date);
    entry.outcome = now ? "scene-now" : "scene-waiting";
    entry.interrupt = now;
    if (now) entry.stopsBecause = ["met-here"];
    entry.stopsSkip = !live && now;
    picked = entry;
  }
  // The offers never stored are kept on the day's pick, else on the last
  // entry the board weighed, so dev mode can show what the day held.
  const holder =
    picked ??
    passed[passed.length - one] ??
    candidates.find((row) => row.entry)?.entry;
  if (offered.length && holder?.board) holder.board.offers = offered;
  // The room the pick read, on the same entry, so dev mode shows it as read.
  if (holder?.board) holder.board.room = { pace, standing, picks, left: room };
  return { ...(picked ? { picked } : {}), stops };
}
