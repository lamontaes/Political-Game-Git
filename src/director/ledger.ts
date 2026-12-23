/**
 * The story director on the new core: a read-only module that turns what
 * happens to a watched person into moments, threads, kept facts and
 * background entries (docs/design/director-on-core2.md).
 *
 * It reads the core through its module callbacks and its state, and calls no
 * world writer but one: the President's address to Congress, recorded as a
 * public event on the day the calendar sets it (`yearly-address.ts`). Its
 * other write is a core player stop for an interrupting moment of the person
 * the player controls, which changes no world field. Impact is measured from the change itself on each channel, sized by
 * the person's own traits; there is no list of moment kinds. Nothing here
 * draws by chance.
 */
import { recordLocalAddresses } from "./local-address";
import { tellFederalAddress } from "./opening-story";
import { SCHOOL_STARTED, historyOf as theHistory } from "../core2/past";
import { addDays, daysBetween, makeIsoDate } from "../core2/kernel/dates";
import type { EventAppraisal } from "../core2/emotion";
import { familyFactsOf, formerKin, lastMetOnRow } from "../core2/closeness";
import { sharedHistory, type SharedHistoryKind } from "../core2/shared-history";

/** Where a contact was made, by the record that says so: never a stranger's scene. */
const MADE_AT: readonly SharedHistoryKind[] = [
  "campaign",
  "coworker",
  "schoolmate",
];
import { P } from "../core2/parameters";
import { isExplicitlyControlledPersonV1 } from "../core2/player-control-state-v1";
import {
  playerClockFrontierV1,
  playerNowV1,
  registerModuleStopV1,
  releaseModuleStopV1,
  type ModuleStopTokenV1,
} from "../core2/player-stops-v1";
import type {
  CoreEventInput,
  CoreModule,
  CoreState,
  IsoDate,
  PersonId,
  PersonState,
  WorkResult,
} from "../core2/types";
import directorJson from "./data/director.json" with { type: "json" };
import {
  CIRCUMSTANCES,
  circumstanceLabel,
  circumstancePicks,
  queuedOf,
  spacingAllows,
  type CircumstanceRow,
  type QueuedRecord,
} from "./circumstance";
import { stagePollingVisits } from "./polling-place";
import { doorsKnocked, doorsRanked } from "./doors";
import { schoolFinished } from "./school";
import { SITUATION_LIBRARY } from "./scheduling";
import { pickFromBoard, scheduleMoment, type BoardOfferInput } from "./board";
import { cardsByString, rowsOnRecord } from "./strings";
import { saidOf } from "./address-render";
import type { ScheduleEntry } from "./scheduling";
import { stopgap } from "../core2/stopgaps";
import { promisesBetween } from "../core2/modules/promises";
import { coreAPI } from "../core2/state";
import type {
  BackdropEntry,
  CallbackLink,
  ChannelContribution,
  DirectorData,
  KeptFact,
  Ledger,
  Moment,
  PersonLedger,
  SceneFilter,
  Thread,
} from "./types";

export const DEFAULT_DIRECTOR_DATA = directorJson as unknown as DirectorData;

const zero = P.zero;
const one = P.one;
/** The donor's own ask after a gift (situation-types.json). */
const DONOR_ASK = "donor-ask";
const GIFT_CAUSE = "event:campaign-gift";
/** The rows a door of the player's own canvass can call for. */
const DOOR_ROWS = CIRCUMSTANCES.rows.filter((row) =>
  row.recordKinds.includes("campaign.door"),
);

interface Snapshot {
  cash: number;
  householdId: string;
  placeId: string;
  alive: boolean;
  householdPay: number;
  memberJobs: Map<PersonId, string | undefined>;
  ties: Map<
    string,
    { otherId: PersonId; level: number; lastContact?: IsoDate }
  >;
  drives: Map<string, number>;
}

interface Pending {
  events: {
    event: CoreEventInput;
    reach: string;
    mood: number;
    stress: number;
  }[];
  work: WorkResult[];
}

interface Change {
  causeId: string;
  causeKind: string;
  counterparts: Set<PersonId>;
  raw: Map<string, number>;
  broadEventId?: string;
  placeId?: string;
  /** The causing event names the person among its own people. */
  selfNamed?: true;
  /** Counterparts whose faded thread this change renewed. */
  renewals: Set<PersonId>;
  /** The player's own press put them there (a day at the doors): no season cap. */
  pressed?: true;
}

/**
 * How a printed story is said: its headline, as the screen that prints the
 * paper words it, citing the story and the record it was printed from. Given
 * by whoever builds the director; a director without it raises no story by
 * its headline.
 */
export type StoryWords = (
  core: CoreState,
  story: {
    readonly id: string;
    readonly kind: string;
    readonly date: string;
    readonly facts: Readonly<Record<string, unknown>>;
  },
) => {
  readonly headline?: string;
  /** The headline as a person says it in talk (a bill by what it does). */
  readonly spoken?: string;
  readonly sourceRecordIds: readonly string[];
} | null;

export interface Director {
  module: CoreModule;
  ledger: Ledger;
  /** How a printed story is said, when the director was given it. */
  storyWords?: StoryWords;
  /** Snapshot every watched person; call once after the core is created. */
  start(core: Readonly<CoreState>): void;
  /**
   * Runs the opening's warm-up (src/core2/player-warm-up.ts) before the director starts: its days watch
   * no one, make no scene, stop or journal line, and are not an error.
   */
  whileWarming(run: () => void): void;
  /** Begin watching another person, such as someone the player clicks into. */
  watch(core: Readonly<CoreState>, personId: PersonId): void;
  /** "live" or "skipping": while skipping, waiting scenes become journal lines. */
  setMode(mode: "live" | "skipping"): void;
  /**
   * Stages the doors the player just knocked, so the porch talk comes on Go
   * and not a day later. The doors' spacing and the season's cap decide
   * whether this outing has scenes at all; one that does has one or two: the
   * first stops the clock, and the second opens when the player walks up to
   * that resident (`meet`).
   */
  stageDoors(core: CoreState, outingPlayerId?: PersonId): void;
  /**
   * After an evening of calls to `met`: each donor whose gift comes with an
   * ask of their own is kept on the line for the player to talk to (`meet`).
   * One the player leaves takes its turn on the day's board as any gift's
   * does, and so does a gift that did not come by phone.
   */
  stageCalls(core: CoreState, personId: PersonId, met: readonly string[]): void;
  /**
   * The player whose story goes on while dev mode runs the world's clock
   * without them (undefined when the run ends): their scenes from
   * circumstance stage as on the player's own clock.
   */
  runningFor(personId: PersonId | undefined): void;
  /**
   * The player's interrupt setting: the scene kinds allowed to stop their
   * day (situation-type keys), or null for every kind. Read by scheduling.
   */
  setSceneFilter(
    personId: PersonId,
    allowedKinds: readonly string[] | null,
    date: IsoDate,
  ): SceneFilter | null;
  /**
   * Dev mode's force-scene: the kind of place (one of the type's own settings)
   * tried first for a situation type from now on, or null to take it back.
   * Not part of a save.
   */
  preferSetting(typeKey: string, kind: string | null): void;
  /**
   * A record the controlled person made by their own press (asking someone
   * to serve): rated now, so the press opens its own scene at once instead
   * of at the day's close. No stop is registered for it, since the press
   * shows it. Returns the schedule entry staged for the record, if any.
   */
  stageOwnPress(
    core: CoreState,
    personId: PersonId,
    causeId: string,
  ): ScheduleEntry | undefined;
  /**
   * Why the record the person is about to make by their own press would stage
   * no scene that can be worded; undefined when it would. The record is not
   * kept: it is read through the same binding and the same composer as one on
   * the log, then taken away before this returns.
   */
  pressUnworded(
    core: CoreState,
    personId: PersonId,
    record: CoreEventInput,
  ): string | undefined;
  /** A thread's importance on a date: the tie plus faded moment impacts. Pure. */
  importance(personId: PersonId, otherId: PersonId, date: IsoDate): number;
  /** How far a thread has faded on a date, from 0 to 1. Pure. */
  fading(personId: PersonId, otherId: PersonId, date: IsoDate): number;
  /**
   * Everything the director remembers across days, as plain data (Maps, Sets
   * and objects) a save of the world can hold beside it
   * (agreements/3-5.md). Rebuilt tables (the circumstance rows) are not in it.
   */
  save(): DirectorSave;
  /** Takes back a save from `save()`: the director continues as it was. */
  restore(data: DirectorSave): void;
  /**
   * What opens a game: the player's scene of the President's address, staged
   * when they are first watched. The one answer to which scene a new life
   * starts on; it throws when there is none.
   */
  openingScene(personId: PersonId): ScheduleEntry;
  /**
   * A watched person's scenes that wait for them, highest rank first, as
   * dev mode lists them: type, rank against the life's pace, the day it was
   * staged, the last day it may open and whether it is due on this date.
   */
  waitingScenes(
    personId: PersonId,
    date: IsoDate,
  ): readonly {
    momentId: string;
    typeKey: string;
    rank: number;
    pace: number;
    date: IsoDate;
    openUntil: IsoDate;
    due: boolean;
    /** Who a scene that waits for the two to be in one place waits on. */
    withIds: readonly PersonId[];
  }[];
  /**
   * The player meets someone (a talk opened with them, a place visited where
   * they are): the highest-ranked waiting scene that waits for the two of
   * them to be in one place (`next-together`) opens now, in place of whatever
   * else that meeting would show, and is marked opened. Undefined when none
   * waits on any of them. Reads only that person's list.
   */
  meetWaiting(
    personId: PersonId,
    otherIds: readonly PersonId[],
    at: { date: IsoDate; minuteOfDay: number },
  ): string | undefined;
  /**
   * The scene that is the reason the player and this person are face to face,
   * or undefined: a door they opened today or a call they took, a scene
   * waiting on the two of them to be in one place, or one that is due and set
   * in the room the two are in now (`room`). Read only.
   */
  reasonToMeet(
    personId: PersonId,
    otherId: PersonId,
    at: MeetingAt,
  ): string | undefined;
  /** Opens `reasonToMeet`'s scene now, so the clock does not stop for it again. */
  meet(
    personId: PersonId,
    otherId: PersonId,
    at: MeetingAt,
  ): string | undefined;
}

/** When, and in which room, the player and someone are together. */
export interface MeetingAt {
  readonly date: IsoDate;
  readonly minuteOfDay: number;
  /** Left out: wherever the scene is set. */
  readonly room?: {
    /** The home or place whose room it is; none for a street or anywhere no scene is set. */
    readonly recordId: string | undefined;
  };
}

/** What `Director.save` holds: the ledger and the memory kept between days. */
export interface DirectorSave {
  readonly version: number;
  readonly ledger: Ledger;
  readonly circumstanceQueue: readonly unknown[];
  readonly circumstanceLater: ReadonlyMap<string, readonly unknown[]>;
  readonly employerJobs: ReadonlyMap<
    PersonId,
    { orgId: string; jobs: Set<string> }
  >;
  readonly housemates: ReadonlyMap<
    PersonId,
    { householdId: string; ids: Set<PersonId> }
  >;
  readonly snapshots: ReadonlyMap<PersonId, unknown>;
  readonly pending: ReadonlyMap<PersonId, unknown>;
  readonly interrupts: readonly unknown[];
  readonly started: boolean;
  readonly mode: "live" | "skipping";
}

/** The shape of a director save; a different number is refused, not guessed at. */
const SAVE_VERSION = one;

export function createDirector(
  options: {
    watch: readonly PersonId[];
    data?: DirectorData;
    storyWords?: StoryWords;
    /**
     * What a purpose scene says: every sentence the one it is with may say, or
     * why the records given cannot word it; null for a moment with no such
     * scene (the bench passes the purpose scene's own composer; the ledger
     * cannot import it without a load-order cycle). A stop opens only when it
     * can be worded. `moment`: one not on the ledger. `keep`: the scene is
     * going to play, so what it says counts as said to the doors after it.
     */
    purposeWords?: (
      core: Readonly<CoreState>,
      director: Director,
      personId: PersonId,
      entry: ScheduleEntry,
      look: { moment?: Moment; keep?: boolean },
    ) => { said: readonly string[] } | { skipped: string } | null;
    /**
     * Whether a scene's talk with the one it opens with says anything past
     * its opener (the bench passes the talk's own composer, looking only;
     * the ledger cannot import it without a load-order cycle). A scene with
     * nothing to say is the Journal's line, closed with why
     * (director-street-news-scene-ends-after-its-opener).
     */
    saysPastOpener?: (
      core: Readonly<CoreState>,
      director: Director,
      personId: PersonId,
      entry: ScheduleEntry,
    ) => boolean;
  } = { watch: [] },
): Director {
  const data = options.data ?? DEFAULT_DIRECTOR_DATA;
  /** Dev mode's preferred kind of place per situation type (not saved). */
  const preferredSettings = new Map<string, string>();
  const ledger: Ledger = {
    people: new Map(),
    broadEvents: new Map(),
    hitBy: new Map(),
    liesByLearner: new Map(),
    stopgapHits: new Set(),
    sceneFilters: new Map(),
    pollingVisits: new Map(),
    circumstanceLast: new Map(),
  };
  /** The cards on each string (strings.ts): a record's circumstance rows by its kind. */
  const strings = cardsByString(SITUATION_LIBRARY, CIRCUMSTANCES);
  /** Today's records some circumstance could stage, as they are recorded. */
  const circumstanceQueue: QueuedRecord[] = [];
  /** Records held for rows that come days after them (the morning after), by the day they come. */
  const circumstanceLater = new Map<string, QueuedRecord[]>();
  /** For each record kind, the days after it that some row waits. */
  const laterDays = new Map<string, number[]>();
  for (const [key, rows] of strings.rows) {
    const kind = key.slice("record:".length);
    const days = [
      ...new Set(
        rows.flatMap((row) =>
          row.afterDays
            ? Array.from(
                {
                  length:
                    (row.keepsDays ?? row.afterDays) - row.afterDays + P.one,
                },
                (_, step) => row.afterDays! + step,
              )
            : [],
        ),
      ),
    ];
    if (days.length) laterDays.set(kind, days);
  }
  /** The open jobs at each controlled person's employer when last measured. */
  const employerJobs = new Map<
    PersonId,
    { orgId: string; jobs: Set<string> }
  >();
  /** Each controlled person's household members when last measured. */
  const housemates = new Map<
    PersonId,
    { householdId: string; ids: Set<PersonId> }
  >();
  const snapshots = new Map<PersonId, Snapshot>();
  const pending = new Map<PersonId, Pending>();
  /** Today's interrupting moments, registered as player stops once the day's measuring ends. */
  const interrupts: { moment: Moment; entry: ScheduleEntry }[] = [];
  /** The gifts just taken on the phone (`stageCalls`), by record: each has its scene, however little the gift moves the player. */
  let calls: ReadonlySet<string> = new Set();
  /**
   * Each watched person's scenes that wait for them (outcome
   * `scene-waiting`), by moment id in the order they were staged: the one
   * list `registerWaiting` and `waitingScenes` read, so nothing scans a
   * schedule. Rebuilt from the schedules on `restore`.
   */
  /** Each watched person's moments waiting on today's board, as they were weighed. */
  const onBoard = new Map<PersonId, ScheduleEntry[]>();
  const onTheBoard = (personId: PersonId) => {
    let list = onBoard.get(personId);
    if (!list) onBoard.set(personId, (list = []));
    return list;
  };

  const waiting = new Map<PersonId, string[]>();
  /**
   * The stops set for a scene later today or tomorrow, by moment: one is taken
   * back when the player meets that person first (`meet`). Not in a save: a
   * restored life plays each at its own hour.
   */
  const stopsAhead = new Map<
    string,
    {
      personId: PersonId;
      at: { date: IsoDate; minuteOfDay: number };
      entry: ScheduleEntry;
      token: ModuleStopTokenV1;
      core: CoreState;
    }
  >();
  /** The people whose interrupt took this day's stop: a waiting scene waits a morning more. */
  const interruptedToday = new Set<PersonId>();
  const initial = [...options.watch];
  let started = false;
  let warming = false;
  let mode: "live" | "skipping" = "live";

  const param = (key: string): number => {
    const row = data.parameters[key];
    if (!row) throw new Error(`Untagged director parameter: ${key}`);
    if (row.stopgapId)
      stopgap(row.stopgapId, { stopgapHits: ledger.stopgapHits });
    if (!Number.isFinite(row.value))
      throw new Error(`Non-finite director parameter: ${key}`);
    return row.value;
  };
  const coreParam = (core: Readonly<CoreState>, key: string): number => {
    const row = core.data.parameters[key];
    if (!row || !Number.isFinite(row.value))
      throw new Error(`Missing core parameter: ${key}`);
    return row.value;
  };
  const channel = (id: string) => {
    const row = data.channels.find((entry) => entry.id === id);
    if (!row) throw new Error(`Unregistered director channel: ${id}`);
    return row;
  };
  // The core's appraisal notices for the watched people, by event and person,
  // held from the notice until the director reads the same event.
  const appraisals = new Map<string, EventAppraisal>();
  // The ties the core sent a change notice for since each watched person was
  // last measured, in the order the notices came.
  const tieNotices = new Map<PersonId, Set<string>>();
  const pendingFor = (id: PersonId): Pending => {
    let row = pending.get(id);
    if (!row) pending.set(id, (row = { events: [], work: [] }));
    return row;
  };

  function householdPay(
    core: Readonly<CoreState>,
    householdId: string,
  ): { total: number; jobs: Map<PersonId, string | undefined> } {
    const jobs = new Map<PersonId, string | undefined>();
    let total = zero;
    for (const memberId of core.households.get(householdId)?.memberIds ?? []) {
      const member = core.people.get(memberId);
      const job = member?.jobId ? core.jobs.get(member.jobId) : undefined;
      jobs.set(memberId, job && job.endsAt === undefined ? job.id : undefined);
      if (job && job.endsAt === undefined) total += job.wageDailyMinor;
    }
    return { total, jobs };
  }

  /**
   * The person's state at the close of a measure. The ties are taken whole
   * when watching begins; after that only the ties the core sent a change
   * notice for are brought up to date (the core's notices name every change).
   */
  function snapshot(
    core: Readonly<CoreState>,
    actor: PersonState,
    carried?: { ties: Snapshot["ties"]; touched: Iterable<string> },
  ): Snapshot {
    const pay = householdPay(core, actor.householdId);
    const ties: Snapshot["ties"] = carried?.ties ?? new Map();
    for (const id of carried
      ? carried.touched
      : (core.relationshipsByPerson.get(actor.id) ?? [])) {
      const row = core.relationships.get(id);
      if (!row) continue;
      ties.set(id, {
        otherId: row.actorId === actor.id ? row.otherId : row.actorId,
        level: row.level,
        lastContact: lastMetOnRow(row) ?? undefined,
      });
    }
    return {
      cash: actor.liquidMinor,
      householdId: actor.householdId,
      placeId: actor.placeId,
      alive: actor.alive,
      householdPay: pay.total,
      memberJobs: pay.jobs,
      ties,
      drives: new Map(
        [...actor.drives.values()].map((drive) => [drive.id, drive.strength]),
      ),
    };
  }

  function ensureThread(
    book: PersonLedger,
    otherId: PersonId,
    kin: string[] = [],
    sharedHome = false,
  ): Thread {
    let thread = book.threads.get(otherId);
    if (!thread) {
      thread = {
        personId: book.personId,
        otherId,
        kin,
        sharedHome,
        tie: tieValue(kin, sharedHome),
        closeness: zero,
        tone: "steady",
        momentIds: [],
        turns: [],
      };
      book.threads.set(otherId, thread);
    }
    return thread;
  }

  function tieValue(kin: readonly string[], sharedHome: boolean): number {
    let tie = zero;
    for (const relation of kin) {
      const row = data.kinTies.find((entry) => entry.relation === relation);
      if (row) tie = Math.max(tie, param(row.parameter));
    }
    return tie + (sharedHome ? param("directorTieSharedHome") : zero);
  }

  function keepFact(book: PersonLedger, fact: KeptFact): void {
    if (book.keptFacts.has(fact.id)) return;
    book.keptFacts.set(fact.id, fact);
    for (const id of [fact.holderId, fact.otherId]) {
      if (id === book.personId) continue;
      let set = book.keptFactsByOther.get(id);
      if (!set) book.keptFactsByOther.set(id, (set = new Set()));
      set.add(fact.id);
    }
  }

  function knewFact(
    book: PersonLedger,
    otherId: PersonId,
    since: IsoDate,
    sinceBasis: string,
    sourceId: string,
  ): void {
    keepFact(book, {
      id: `knew-each-other:${[book.personId, otherId].sort().join(":")}`,
      kind: "knew-each-other",
      holderId: book.personId,
      otherId,
      since,
      sinceBasis,
      sourceId,
    });
  }

  function beginWatching(core: Readonly<CoreState>, personId: PersonId): void {
    if (ledger.people.has(personId)) return;
    const actor = core.people.get(personId);
    if (!actor)
      throw new Error(`Watched person is not a recorded person: ${personId}`);
    const book: PersonLedger = {
      personId,
      watchedSince: core.date,
      moments: [],
      momentsById: new Map(),
      momentsByOther: new Map(),
      threads: new Map(),
      keptFacts: new Map(),
      keptFactsByOther: new Map(),
      backdrop: [],
      summaries: new Map(),
      forgottenBroad: new Map(),
      backdropCounts: new Map(),
      schedule: [],
      boardPicks: [],
      belowFloor: new Map(),
      quietDays: zero,
      observedDays: zero,
    };
    ledger.people.set(personId, book);
    // Someone first followed partway through a day still meets what already
    // happened to them that day (the address given the morning they begin to
    // be followed), read from the log's own index of them.
    for (const today of theHistory(
      core as CoreState,
      { person: personId },
      { from: "played", since: core.date, through: core.date },
    )) {
      const record = core.durableLog.get(today.id);
      if (
        record?.date === core.date &&
        (record.personIds.includes(personId) ||
          record.witnessIds?.includes(personId))
      )
        pendingFor(personId).events.push({
          event: record,
          reach: "named",
          mood: zero,
          stress: zero,
        });
    }
    const home = new Set(
      core.households.get(actor.householdId)?.memberIds ?? [],
    );
    // Each relative by the relation the person's own family facts record
    // (the one reader, familyFactsOf); an ended tie is no longer kin.
    const kin = new Map(
      [...familyFactsOf(actor)]
        .filter(([, fact]) => !formerKin(fact.relation))
        .map(([id, fact]): [PersonId, string[]] => [id, [fact.relation]]),
    );
    for (const id of new Set([...actor.familyIds, ...kin.keys(), ...home])) {
      if (id === personId) continue;
      const other = core.people.get(id);
      ensureThread(book, id, kin.get(id) ?? [], home.has(id));
      // Blood relatives knew each other no later than the younger one's birth.
      // A partner or housemate is known no later than the opening; the
      // records do not say when partners met.
      const blood = (kin.get(id) ?? []).some(
        (relation) => relation !== "partner",
      );
      if (other && blood)
        knewFact(
          book,
          id,
          other.birthDate > actor.birthDate ? other.birthDate : actor.birthDate,
          "no-later-than-birth",
          `family:${personId}:${id}`,
        );
      else if (other)
        knewFact(book, id, core.startedAt, "opening", actor.householdId);
    }
    for (const id of actor.knownIds) {
      if (id === personId) continue;
      ensureThread(book, id, kin.get(id) ?? [], home.has(id));
      const source = actor.knownIdSources?.[id];
      if (source)
        knewFact(book, id, source.learnedAt, "recorded", source.sourceFactId);
      else if (
        !book.keptFacts.has(
          `knew-each-other:${[personId, id].sort().join(":")}`,
        )
      )
        knewFact(book, id, core.startedAt, "opening", actor.householdId);
    }
    // Recorded contact at the opening sets each thread's starting closeness.
    for (const id of core.relationshipsByPerson.get(personId) ?? []) {
      const row = core.relationships.get(id)!;
      const otherId = row.actorId === personId ? row.otherId : row.actorId;
      const thread = ensureThread(
        book,
        otherId,
        kin.get(otherId) ?? [],
        home.has(otherId),
      );
      thread.closeness = row.level;
      thread.lastContact = lastMetOnRow(row) ?? thread.lastContact;
    }
    // The recorded past (owner answer 5): personal facts are moments with an
    // impact estimated from the stress scale. Facts dated at or after the
    // opening describe the life as play starts and score nothing.
    // With the schools the engine ran for the years before the start.
    const past = [
      ...theHistory(core as CoreState, { person: personId }, { from: "built" }),
      ...theHistory(
        core as CoreState,
        { person: personId },
        { kinds: [SCHOOL_STARTED], from: "past" },
      ),
    ]
      .map((event) => ({
        id: event.id,
        date: event.date,
        kind: event.record,
        mattered: event.mattered,
      }))
      .filter((fact) => fact.date < core.startedAt)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    for (const fact of past) {
      // How much it mattered is the reader's one score (src/core2/data/history/mattered.json);
      // a fact the reader gives no score scores nothing.
      if (fact.mattered === undefined) continue;
      const row = data.pastFactMoments.find((entry) =>
        fact.kind.startsWith(entry.kindPrefix),
      );
      const related = [...kin]
        .filter(([otherId, relations]) => {
          const other = core.people.get(otherId);
          if (row?.counterpart === "partner")
            return relations.includes("partner");
          if (row?.counterpart === "child-born-that-day")
            return (
              relations.includes("child") && other?.birthDate === fact.date
            );
          return false;
        })
        .map(([otherId]) => otherId);
      storePastMoment(
        book,
        fact,
        fact.kind,
        fact.mattered,
        related.length === one ? related : [],
      );
    }
    snapshots.set(personId, snapshot(core, actor));
    // What already reached them today (the address they watched that
    // evening) is measured now, so it is staged by the same path as every
    // later moment.
    if (pending.get(personId)?.events.length) measureDay(core, book, false);
  }

  /** A moment scored from the recorded past: journal material, never a scene. */
  function storePastMoment(
    book: PersonLedger,
    fact: { id: string; date: IsoDate },
    kind: string,
    impact: number,
    counterpartIds: PersonId[],
  ): void {
    const moment: Moment = {
      id: `${book.personId}:${fact.date}:past:${fact.id}:${kind}`,
      personId: book.personId,
      date: fact.date,
      label: `past:${kind}`,
      // The core keeps a recorded-past fact on its person record, so the
      // moment cites that record and names the fact inside it.
      causeId: book.personId,
      causeFactId: fact.id,
      causeKind: kind,
      counterpartIds,
      impact,
      channels: [
        {
          channel: "past",
          raw: one,
          scale: impact,
          traitWeight: one,
          traits: [],
          contribution: impact,
        },
      ],
      hindsight: impact,
      hindsightAt: fact.date,
      past: true,
      echoes: [],
    };
    book.moments.push(moment);
    book.momentsById.set(moment.id, moment);
    for (const otherId of counterpartIds) {
      const list = book.momentsByOther.get(otherId) ?? [];
      list.push(moment.id);
      book.momentsByOther.set(otherId, list);
      ensureThread(book, otherId).momentIds.push(moment.id);
      // A dated record naming both people moves their first-known date back to it.
      const knew = book.keptFacts.get(
        `knew-each-other:${[book.personId, otherId].sort().join(":")}`,
      );
      if (knew && fact.date < knew.since) {
        knew.since = fact.date;
        knew.sinceBasis = "recorded";
        knew.sourceId = fact.id;
      }
    }
    book.schedule.push({
      momentId: moment.id,
      date: moment.date,
      outcome: "journal-line",
      mode: "before-opening",
      interrupt: false,
      stopsSkip: false,
      rank: zero,
      pace: zero,
      bindings: [],
    });
  }

  /** How strongly a date sits on a broad event's anniversary: highest on the date, halving every few days, no cut-off. */
  function anniversaryWeight(eventDate: IsoDate, date: IsoDate): number {
    const [year, month, day] = eventDate.split("-").map(Number) as [
      number,
      number,
      number,
    ];
    const now = Number(date.slice(zero, date.indexOf("-")));
    let nearest = Number.POSITIVE_INFINITY;
    for (const target of [now - one, now, now + one]) {
      if (target <= year) continue;
      const anniversary = new Date(Date.UTC(target, month - one, day))
        .toISOString()
        .slice(zero, eventDate.length);
      nearest = Math.min(
        nearest,
        Math.abs(daysBetween(makeIsoDate(anniversary), makeIsoDate(date))),
      );
    }
    if (!Number.isFinite(nearest)) return zero;
    return Math.pow(P.two, -nearest / param("directorAnniversaryHalfDays"));
  }

  /** The last day the pair were in touch, as the thread stands now. */
  function lastSeen(thread: Thread, book: PersonLedger): IsoDate | undefined {
    const fact = book.keptFacts.get(
      `knew-each-other:${[thread.personId, thread.otherId].sort().join(":")}`,
    );
    const known = thread.lastContact ?? fact?.since;
    return thread.renewedAt && (!known || thread.renewedAt > known)
      ? thread.renewedAt
      : known;
  }

  function fadingOf(thread: Thread, book: PersonLedger, date: IsoDate): number {
    // Living in one home is contact, whether or not the core records it.
    if (thread.sharedHome) return zero;
    const last = lastSeen(thread, book);
    if (!last) return one;
    const days = Math.max(
      zero,
      daysBetween(makeIsoDate(last), makeIsoDate(date)),
    );
    const halfLife = thread.kin.length
      ? P.closenessKinHalfLifeDays
      : P.closenessOtherHalfLifeDays;
    return one - Math.pow(P.two, -days / halfLife);
  }

  /** Forgotten broad events that hit both people in the thread. */
  function forgottenBroadFor(book: PersonLedger, thread: Thread): number {
    let sum = zero;
    for (const [eventId, impact] of book.forgottenBroad)
      if (ledger.hitBy.get(eventId)?.has(thread.otherId)) sum += impact;
    return sum;
  }

  /** A moment's impact without its re-entry part. */
  function historyOf(moment: Moment): number {
    return (
      moment.impact -
      moment.channels
        .filter((part) => part.channel === "re-entry")
        .reduce((sum, part) => sum + part.contribution, zero)
    );
  }

  function pairMoments(book: PersonLedger, otherId: PersonId): Moment[] {
    return (book.momentsByOther.get(otherId) ?? []).map((id) =>
      book.momentsById.get(id)!,
    );
  }

  /** The pair's own moments, plus broad events that hit both of them. */
  function pairHistory(book: PersonLedger, otherId: PersonId): Moment[] {
    const shared = book.moments.filter(
      (moment) =>
        moment.broadEventId !== undefined &&
        ledger.hitBy.get(moment.broadEventId)?.has(otherId) === true,
    );
    return [...new Set([...pairMoments(book, otherId), ...shared])];
  }

  function importanceOf(
    book: PersonLedger,
    thread: Thread,
    date: IsoDate,
  ): number {
    const fading = fadingOf(thread, book, date);
    const discount = one - param("directorFadingDiscount") * fading;
    const forgotten =
      (thread.forgotten?.impact ?? zero) + forgottenBroadFor(book, thread);
    return (
      thread.tie +
      (pairHistory(book, thread.otherId).reduce(
        (sum, moment) => sum + moment.impact * discount,
        zero,
      ) +
        forgotten * discount)
    );
  }

  /**
   * Memories keep what matters and summarize the rest (owner, Oct 11). Moments
   * older than the recent window fold into a month's summary by label, except
   * the strongest by hindsight and any scene still waiting. A forgotten
   * moment's impact stays on its pair's thread, so importance is unchanged.
   * The player keeps every moment: the journal is theirs.
   */
  function forget(core: Readonly<CoreState>, book: PersonLedger): void {
    if (book.personId === core.playerId) return;
    const date = makeIsoDate(core.date);
    const window = param("directorMemoryRecentDays");
    const old = (at: string) => daysBetween(makeIsoDate(at), date) > window;
    const waiting = new Set(
      book.schedule
        .filter((entry) => entry.outcome === "scene-waiting")
        .map((entry) => entry.momentId),
    );
    const kept = new Set(
      book.moments
        .filter((moment) => old(moment.date) && !waiting.has(moment.id))
        .sort((a, b) => b.hindsight - a.hindsight || a.id.localeCompare(b.id))
        .slice(param("directorMemoryKeptMoments"))
        .map((moment) => moment.id),
    );
    if (kept.size) {
      for (const id of kept) {
        const moment = book.momentsById.get(id)!;
        const month = moment.date.slice(zero, moment.date.lastIndexOf("-"));
        const key = `${month}|${moment.label}`;
        const row = book.summaries.get(key) ?? {
          month,
          label: moment.label,
          count: zero,
          impact: zero,
          counterpartIds: [],
        };
        row.count += one;
        row.impact += moment.impact;
        for (const otherId of moment.counterpartIds)
          if (!row.counterpartIds.includes(otherId))
            row.counterpartIds.push(otherId);
        book.summaries.set(key, row);
        const broad = moment.broadEventId;
        if (broad)
          book.forgottenBroad.set(
            broad,
            (book.forgottenBroad.get(broad) ?? zero) + moment.impact,
          );
        for (const otherId of moment.counterpartIds) {
          const list = book.momentsByOther.get(otherId);
          if (list) {
            const left = list.filter((entry) => entry !== id);
            if (left.length) book.momentsByOther.set(otherId, left);
            else book.momentsByOther.delete(otherId);
          }
          const thread = book.threads.get(otherId);
          if (!thread) continue;
          thread.momentIds = thread.momentIds.filter((entry) => entry !== id);
          // A broad event that hit both is already counted by the event.
          if (broad && ledger.hitBy.get(broad)?.has(otherId)) continue;
          const sum = thread.forgotten ?? {
            count: zero,
            impact: zero,
            history: zero,
          };
          sum.count += one;
          sum.impact += moment.impact;
          sum.history += historyOf(moment);
          thread.forgotten = sum;
        }
        book.momentsById.delete(id);
      }
      book.moments = book.moments.filter((moment) => !kept.has(moment.id));
      book.schedule = book.schedule.filter(
        (entry) => !kept.has(entry.momentId),
      );
    }
    const backdrop = book.backdrop.filter((entry) => old(entry.date));
    if (backdrop.length) {
      for (const entry of backdrop)
        book.backdropCounts.set(
          entry.kind,
          (book.backdropCounts.get(entry.kind) ?? zero) + one,
        );
      book.backdrop = book.backdrop.filter((entry) => !old(entry.date));
    }
  }

  function rescoreHindsight(
    book: PersonLedger,
    otherId: PersonId,
    date: IsoDate,
  ) {
    // Importance reads impact, never hindsight, so a counterpart's is the
    // same for every moment of the pair: worked out once per rescore.
    const importance = new Map<PersonId, number>();
    const importanceFor = (id: PersonId) => {
      let value = importance.get(id);
      if (value === undefined) {
        const thread = book.threads.get(id);
        value = thread ? importanceOf(book, thread, date) : zero;
        importance.set(id, value);
      }
      return value;
    };
    for (const moment of pairMoments(book, otherId)) {
      moment.hindsight =
        moment.impact *
        (one +
          moment.counterpartIds.reduce(
            (sum, id) => sum + importanceFor(id),
            zero,
          ));
      moment.hindsightAt = date;
    }
  }

  function traitWeight(
    actor: Readonly<PersonState>,
    channelId: string,
    core: Readonly<CoreState>,
  ): { weight: number; traits: ChannelContribution["traits"] } {
    const scale = coreParam(core, "traitScale");
    let weight = one;
    const traits: { traitId: string; recorded: number; weight: number }[] = [];
    for (const row of channel(channelId).traitWeights) {
      const recorded = actor.traits[row.traitId];
      if (recorded === undefined) continue;
      const normalized = Math.min(
        one,
        Math.max(P.negativeOne, recorded / scale),
      );
      const factor = param(row.weightParameter);
      weight *= one + normalized * factor;
      traits.push({ traitId: row.traitId, recorded, weight: factor });
    }
    return { weight, traits };
  }

  // ---------------------------------------------------------------------
  // Daily measurement
  // ---------------------------------------------------------------------

  /**
   * Measures what changed for one watched person since the last measurement.
   * Every watched person is measured when the day closes. The controlled
   * person is also measured when an event reaches them before the day closes,
   * so their moment is rated at the time its event is recorded.
   */
  function measureDay(
    core: Readonly<CoreState>,
    book: PersonLedger,
    closing = true,
  ): void {
    const actor = core.people.get(book.personId);
    const before = snapshots.get(book.personId);
    if (!actor || !before) return;
    const date = core.date;
    const today = pending.get(book.personId) ?? { events: [], work: [] };
    pending.delete(book.personId);
    const changes = new Map<string, Change>();
    const change = (
      causeId: string,
      causeKind: string,
      channelId: string,
      raw: number,
      counterparts: readonly PersonId[] = [],
      broadEventId?: string,
    ): Change => {
      let row = changes.get(causeId);
      if (!row)
        changes.set(
          causeId,
          (row = {
            causeId,
            causeKind,
            counterparts: new Set(),
            raw: new Map(),
            renewals: new Set(),
          }),
        );
      for (const id of counterparts)
        if (id !== book.personId) row.counterparts.add(id);
      row.raw.set(channelId, (row.raw.get(channelId) ?? zero) + raw);
      if (broadEventId) row.broadEventId = broadEventId;
      return row;
    };

    // Feeling: the appraised impulse of each event the person met.
    for (const row of today.events) {
      const raw =
        (Math.abs(row.mood) + Math.max(zero, row.stress)) /
        param("directorFeelingSignals");
      if (raw > zero) {
        const made = change(
          row.event.id,
          `event:${row.event.kind}`,
          "feeling",
          raw,
          row.event.personIds,
        );
        if (row.event.personIds.includes(book.personId)) made.selfNamed = true;
      }
    }

    // Events an engine records without an appraised impact (a raise under a
    // new law) are sized from their own facts by the director's rules.
    // Kinds told at most once in so many days, made a moment earlier today.
    const spacedToday = new Set<string>();
    for (const row of today.events) {
      const rule = data.eventImpacts?.find(
        (entry) => entry.eventKind === row.event.kind,
      );
      if (!rule) continue;
      // A kind told at most once in so many days: the newest moments are at
      // the end, so the look back stops at the first one older than that.
      if (
        rule.minDaysApart &&
        (spacedToday.has(row.event.kind) ||
          recentMoment(
            book,
            `event:${row.event.kind}`,
            date,
            rule.minDaysApart,
          ))
      )
        continue;
      // The person a fact of the event names (the official a recall's count
      // is about) is named by it as surely as its own people: the event is
      // theirs, and its people are who it was with.
      const named = rule.counterpartFact
        ? row.event.facts?.[rule.counterpartFact]
        : undefined;
      const self = named === book.personId;
      let raw = zero;
      if (rule.impactParameter) {
        // The event's own impact reaches the people it names and those who
        // saw it fully, and those who learned of it through a tie by their
        // relation.
        raw = param(rule.impactParameter);
        // A share of it the event's own fact gives, on a sliding scale.
        if (rule.scaleFact) {
          const share = Number(row.event.facts?.[rule.scaleFact]);
          const full = rule.scaleFullParameter
            ? param(rule.scaleFullParameter)
            : one;
          raw *= Number.isFinite(share)
            ? Math.max(zero, Math.min(one, share / full))
            : zero;
        }
        if (
          !self &&
          !row.event.personIds.includes(book.personId) &&
          !row.event.witnessIds?.includes(book.personId)
        ) {
          const thread = row.event.personIds
            .map((id) => book.threads.get(id))
            .find(Boolean);
          if (!thread) continue;
          raw *=
            importanceOf(book, thread, date) /
            (one + importanceOf(book, thread, date));
        }
      } else if (rule.fromFact && rule.toFact) {
        if (!row.event.personIds.includes(book.personId)) continue;
        const before = Number(row.event.facts?.[rule.fromFact]);
        const after = Number(row.event.facts?.[rule.toFact]);
        if (!(before > zero) || !Number.isFinite(after)) continue;
        raw = Math.abs(after - before) / before;
      }
      if (raw <= zero) continue;
      const made = change(
        row.event.id,
        `event:${row.event.kind}`,
        rule.channel,
        raw,
        self
          ? row.event.personIds.filter((id) => id !== book.personId)
          : named
            ? [named]
            : row.event.personIds,
      );
      if (self || (!named && row.event.personIds.includes(book.personId)))
        made.selfNamed = true;
      if (rule.minDaysApart) spacedToday.add(row.event.kind);
    }

    // Ties: each change in closeness, read in the order the core sent its
    // notices (a tie nobody changed is never visited).
    const touchedTies = [...(tieNotices.get(book.personId) ?? [])];
    tieNotices.delete(book.personId);
    const fadedBefore = new Map<PersonId, number>();
    // The last day each pair was in touch before today's change, kept for the
    // turn that renews a faded thread (the reunion scene says how long).
    const lastBefore = new Map<PersonId, IsoDate>();
    for (const id of touchedTies) {
      const row = core.relationships.get(id);
      if (!row) continue;
      const otherId = row.actorId === book.personId ? row.otherId : row.actorId;
      const prior = before.ties.get(id);
      const delta = row.level - (prior?.level ?? zero);
      const contacted =
        lastMetOnRow(row) === date && prior?.lastContact !== date;
      if (delta === zero && !contacted) continue;
      const thread = ensureThread(book, otherId);
      const knew = book.keptFacts.get(
        `knew-each-other:${[book.personId, otherId].sort().join(":")}`,
      );
      const hadHistory =
        thread.lastContact !== undefined ||
        (knew !== undefined && knew.since < date);
      const fadingBefore = hadHistory ? fadingOf(thread, book, date) : zero;
      fadedBefore.set(otherId, fadingBefore);
      const seenBefore = hadHistory ? lastSeen(thread, book) : undefined;
      if (seenBefore) lastBefore.set(otherId, seenBefore);
      // Cites the relationship record; the moment id carries the date.
      const causeId = id;
      // A tie moves a little with each contact; it turns when the change since
      // its last turn adds up, as a friendship grows over many meetings.
      thread.tieDrift = (thread.tieDrift ?? zero) + delta;
      // A tie made working on one's campaign, at one's employer or at school is
      // that history, not chance meetings around town: its label names it
      // (shared-history.ts), so a known volunteer, coworker or schoolmate is
      // never cast in a stranger's scene.
      // The first in MADE_AT's order: a volunteer who is also a coworker
      // was met on the campaign.
      const kinds =
        row.kind === "contact"
          ? new Set(
              sharedHistory(core, book.personId, otherId).map(
                (entry) => entry.kind,
              ),
            )
          : new Set<SharedHistoryKind>();
      const made = MADE_AT.find((kind) => kinds.has(kind)) ?? row.kind;
      change(causeId, `contact:${made}`, "tie", Math.abs(thread.tieDrift), [
        otherId,
      ]);
      if (
        thread.lastContact === undefined &&
        !prior &&
        fadingBefore < param("directorRenewedFading")
      )
        thread.turns.push({
          date,
          turn: "started",
          causeId,
          closeness: row.level,
        });
      thread.tone =
        delta > zero ? "rising" : delta < zero ? "souring" : thread.tone;
      thread.closeness = row.level;
      thread.lastContact = lastMetOnRow(row) ?? thread.lastContact;
      knewFact(book, otherId, date, "recorded", causeId);
    }

    // Causes: a drive forming or growing stronger.
    for (const drive of actor.drives.values()) {
      const prior = before.drives.get(drive.id) ?? zero;
      if (drive.strength > prior)
        change(
          drive.sourceEventId,
          `drive:${drive.kind ?? drive.topic}`,
          "cause",
          drive.strength - prior,
        );
    }

    // Money: the household's pay changing, and unpaid wages.
    const pay = householdPay(core, actor.householdId);
    if (
      pay.total !== before.householdPay &&
      actor.householdId === before.householdId
    ) {
      const base = Math.max(pay.total, before.householdPay);
      const raw = Math.abs(pay.total - before.householdPay) / base;
      for (const [memberId, priorJob] of before.memberJobs) {
        const nowJob = pay.jobs.get(memberId);
        if (priorJob === nowJob) continue;
        // The work or employer record that day naming them (a layoff, a
        // closure), else the job itself; never another event that only
        // mentions them (a cause group's ad named a father whose job ended
        // that day).
        const named = today.events.find(
          (row) =>
            /^(?:work|organization)\./.test(row.event.kind) &&
            [...row.event.personIds, ...(row.event.witnessIds ?? [])].includes(
              memberId,
            ),
        );
        // A job the worker chose to leave (a quit for another job, leaving
        // work) is not a lost job: the worker's own record of the end says
        // which (`job:<id>:status`, its source).
        const endedBy = priorJob
          ? core.knowledgeByPerson.get(memberId)?.get(`job:${priorJob}:status`)
              ?.sourceId
          : undefined;
        const chosen = (data.chosenJobEnds ?? []).some((prefix) =>
          endedBy?.startsWith(prefix),
        );
        const kind =
          priorJob && !nowJob
            ? chosen
              ? "job-left"
              : "job-ended"
            : !priorJob && nowJob
              ? "job-started"
              : "job-changed";
        // The person's own job is sized by their own pay as well as the
        // household's: a first job beside earning parents is a whole change
        // for the one who took it, a small one for the house. Daily pay is
        // read as `householdPay` reads it (`wageDailyMinor`).
        const daily = (id: string | undefined) =>
          (id ? core.jobs.get(id)?.wageDailyMinor : undefined) ?? zero;
        const ownBase = Math.max(daily(priorJob), daily(nowJob));
        const own =
          memberId === book.personId && ownBase > zero
            ? Math.abs(daily(nowJob) - daily(priorJob)) / ownBase
            : zero;
        const made = change(
          named ? named.event.id : (priorJob ?? nowJob)!,
          kind,
          "money",
          Math.max(raw, own),
          memberId === book.personId ? [] : [memberId],
          named && ledger.broadEvents.has(named.event.id)
            ? named.event.id
            : undefined,
        );
        // The person's own job starting or ending is their own record: met
        // where its scene is set (a first day at work stops the day there).
        if (memberId === book.personId) made.selfNamed = true;
        break;
      }
    }
    for (const receipt of today.work) {
      const monthly =
        actor.livingCostDailyMinor * param("directorCostHorizonDays");
      if (receipt.shortfallMinor > zero && monthly > zero)
        change(
          receipt.id,
          "unpaid-wages",
          "money",
          receipt.shortfallMinor / monthly,
        );
    }

    // Home and health.
    if (
      actor.householdId !== before.householdId ||
      actor.placeId !== before.placeId
    )
      change(actor.householdId, "moved", "home", one);
    if (before.alive && !actor.alive)
      change(book.personId, "died", "health", one);

    // Closed threads: a counterpart who died.
    for (const thread of book.threads.values())
      if (
        !thread.closedAt &&
        core.people.get(thread.otherId)?.alive === false
      ) {
        thread.closedAt = date;
        thread.turns.push({
          date,
          turn: "closed",
          causeId: thread.otherId,
          closeness: thread.closeness,
        });
      }

    // Re-entry: a change that names someone whose thread had faded adds the
    // pair's importance from before it faded, shared broad events included
    // (October 8, 2026 design, part 5, rule 1). One renewal per pair a day.
    const renewedToday = new Set<PersonId>();
    for (const row of changes.values())
      for (const otherId of row.counterparts) {
        const thread = book.threads.get(otherId);
        if (!thread || renewedToday.has(otherId)) continue;
        // Only someone with a recorded past can come back; a stranger cannot.
        const knew = book.keptFacts.get(
          `knew-each-other:${[book.personId, otherId].sort().join(":")}`,
        );
        if (
          !fadedBefore.has(otherId) &&
          thread.lastContact === undefined &&
          !(knew && knew.since < date)
        )
          continue;
        const fading = fadedBefore.get(otherId) ?? fadingOf(thread, book, date);
        if (fading < param("directorRenewedFading")) continue;
        renewedToday.add(otherId);
        row.renewals.add(otherId);
        // The history once: an earlier re-entry's own weight already held
        // the history before it, so it is left out rather than compounded.
        const importance =
          thread.tie +
          (thread.forgotten?.history ?? zero) +
          forgottenBroadFor(book, thread) +
          pairHistory(book, otherId).reduce(
            (sum, moment) => sum + historyOf(moment),
            zero,
          );
        if (importance > zero)
          row.raw.set(
            "re-entry",
            (row.raw.get("re-entry") ?? zero) + importance * fading,
          );
        const away = lastBefore.get(otherId) ?? lastSeen(thread, book);
        thread.renewedAt = date;
        thread.turns.push({
          date,
          turn: "renewed",
          causeId: row.causeId,
          closeness: thread.closeness,
          ...(away && away < date ? { since: away } : {}),
        });
        rescoreHindsight(book, otherId, date);
      }

    if (closing) book.observedDays += one;
    let scored = false;
    for (const row of changes.values()) {
      const contributions: ChannelContribution[] = [];
      for (const [channelId, raw] of row.raw) {
        const scale = param(channel(channelId).scaleParameter);
        const trait = traitWeight(actor, channelId, core);
        contributions.push({
          channel: channelId,
          raw,
          scale,
          traitWeight: trait.weight,
          traits: trait.traits,
          contribution: raw * scale * trait.weight,
        });
      }
      const impact = contributions.reduce(
        (sum, entry) => sum + entry.contribution,
        zero,
      );
      if (impact <= zero) continue;
      scored = true;
      const strongest = [...contributions].sort(
        (a, b) => b.contribution - a.contribution,
      )[zero]!;
      const label = `${strongest.channel}:${row.causeKind}`;
      if (impact < param("directorMomentFloor") && !calls.has(row.causeId)) {
        book.belowFloor.set(label, (book.belowFloor.get(label) ?? zero) + one);
        continue;
      }
      const placeId = today.events.find(
        (entry) => entry.event.id === row.causeId,
      )?.event.placeId;
      if (placeId) row.placeId = placeId;
      storeMoment(core, book, row, label, impact, contributions);
    }
    if (closing && !scored) book.quietDays += one;
    snapshots.set(
      book.personId,
      snapshot(core, actor, { ties: before.ties, touched: touchedTies }),
    );
  }

  function storeMoment(
    core: Readonly<CoreState>,
    book: PersonLedger,
    row: Change,
    label: string,
    impact: number,
    contributions: ChannelContribution[],
    /** The day it comes, when that is not its cause's (the morning after). */
    at?: IsoDate,
  ): ScheduleEntry {
    // A cause met only after it happened (someone first followed partway
    // through the day it happened) keeps its own day.
    const causeDate = core.durableLog.get(row.causeId)?.date;
    const date =
      at ??
      (causeDate && causeDate < core.date && causeDate >= book.watchedSince
        ? causeDate
        : core.date);
    const counterpartIds = [...row.counterparts].sort();
    // A cause measured twice in a day (once when its event is recorded, again
    // when the day closes) keeps one id per moment.
    const base = `${book.personId}:${date}:${row.causeId}`;
    let id = base;
    for (let n = P.two; book.momentsById.has(id); n += one) id = `${base}:${n}`;
    const moment: Moment = {
      id,
      personId: book.personId,
      date,
      label,
      causeId: row.causeId,
      causeKind: row.causeKind,
      counterpartIds,
      impact,
      channels: contributions,
      hindsight: impact,
      hindsightAt: date,
      ...(row.broadEventId ? { broadEventId: row.broadEventId } : {}),
      ...(row.placeId ? { placeId: row.placeId } : {}),
      ...(row.selfNamed ? { selfNamed: true as const } : {}),
      echoes: [],
    };
    // The label's channel is the strongest contribution.
    const strongest = label.slice(zero, label.indexOf(":"));
    for (const otherId of counterpartIds) {
      const earlier = pairMoments(book, otherId);
      const sameChannel = earlier
        .filter((entry) =>
          entry.channels.some((part) => part.channel === strongest),
        )
        .sort((a, b) => b.hindsight - a.hindsight)[zero];
      if (sameChannel)
        moment.echoes.push(
          link(
            sameChannel.id,
            "moment",
            otherId,
            "same-pair-channel",
            sameChannel.hindsight,
          ),
        );
      for (const id of book.keptFactsByOther.get(otherId) ?? []) {
        const fact = book.keptFacts.get(id)!;
        if (fact.kind === "knew-each-other") continue;
        moment.echoes.push(
          link(
            fact.id,
            "kept-fact",
            otherId,
            fact.endedAt === date ? "kept-fact-due" : "kept-fact-open",
            impact,
          ),
        );
      }
      // A promise between the two (the promises engine's rows), oldest
      // first: due the day it settled.
      // Due only the day the other broke a promise made to this person: a
      // kept promise, or one this person broke, is not a betrayal of them.
      for (const promise of [
        ...promisesBetween(coreAPI(core as CoreState), book.personId, otherId),
      ].reverse())
        moment.echoes.push(
          link(
            promise.id,
            "kept-fact",
            otherId,
            promise.endedAt === date &&
              promise.outcome === "broken" &&
              promise.holderId === otherId &&
              promise.otherId === book.personId
              ? "kept-fact-due"
              : "kept-fact-open",
            impact,
          ),
        );
      // An anniversary: a broad event that hit both people links back, most
      // strongly near its date (owner answer 7). It never stages a scene.
      for (const shared of pairHistory(book, otherId)) {
        if (!shared.broadEventId || shared.id === moment.id) continue;
        const event = ledger.broadEvents.get(shared.broadEventId);
        // Within half a year of the event it is still recent, not an anniversary.
        const recent =
          !event ||
          daysBetween(makeIsoDate(event.date), makeIsoDate(date)) <
            coreParam(core, "yearSpanDays") / P.two;
        const weight = recent ? zero : anniversaryWeight(event.date, date);
        if (weight > zero)
          moment.echoes.push(
            link(
              shared.id,
              "moment",
              otherId,
              "anniversary",
              shared.hindsight * weight,
            ),
          );
      }
      if (row.renewals.has(otherId)) {
        const best = pairHistory(book, otherId)
          .filter((entry) => entry.id !== moment.id)
          .sort((a, b) => b.hindsight - a.hindsight)[zero];
        const knew = book.keptFacts.get(
          `knew-each-other:${[book.personId, otherId].sort().join(":")}`,
        );
        if (best)
          moment.echoes.push(
            link(best.id, "moment", otherId, "re-entry", best.hindsight),
          );
        else if (knew)
          moment.echoes.push(
            link(knew.id, "kept-fact", otherId, "re-entry", zero),
          );
      }
    }
    book.moments.push(moment);
    book.momentsById.set(moment.id, moment);
    if (moment.broadEventId) {
      let hit = ledger.hitBy.get(moment.broadEventId);
      if (!hit) ledger.hitBy.set(moment.broadEventId, (hit = new Set()));
      hit.add(book.personId);
    }
    for (const otherId of counterpartIds) {
      const list = book.momentsByOther.get(otherId) ?? [];
      list.push(moment.id);
      book.momentsByOther.set(otherId, list);
      const thread = ensureThread(book, otherId);
      thread.momentIds.push(moment.id);
      if (moment.channels.some((part) => part.channel === "tie")) {
        // Which way it turned: the change since its last turn.
        const drift = thread.tieDrift ?? zero;
        thread.turns.push({
          date,
          turn:
            drift < zero || (drift === zero && thread.tone === "souring")
              ? "soured"
              : "grew",
          causeId: row.causeId,
          momentId: moment.id,
          closeness: thread.closeness,
        });
        thread.tieDrift = zero;
      }
      rescoreHindsight(book, otherId, date);
    }
    const entry = weigh(
      core,
      book,
      moment,
      !!row.pressed || calls.has(row.causeId),
    );
    book.schedule.push(entry);
    if (entry.interrupt) interrupts.push({ moment, entry });
    if (entry.board?.pending) onTheBoard(moment.personId).push(entry);
    return entry;
  }

  /** Weighs a moment against the person's schedule: which scenes it stages, and when. */
  function weigh(
    core: Readonly<CoreState>,
    book: PersonLedger,
    moment: Moment,
    pressed: boolean,
  ): ScheduleEntry {
    const filter = ledger.sceneFilters.get(moment.personId);
    // A gift that came by phone is talked about on the phone.
    const settings = calls.has(moment.causeId)
      ? new Map([...preferredSettings, [DONOR_ASK, "phone"] as const])
      : preferredSettings;
    return scheduleMoment(core, book, moment, {
      mode,
      interruptImpact: param("directorInterruptImpact"),
      ...(filter ? { allowedKinds: new Set(filter.allowedKinds) } : {}),
      ...(settings.size ? { preferredSettings: settings } : {}),
      ...(pressed ? { pressed: true as const } : {}),
      // The opening's own record, met by the person the game opens on.
      opensTheGame:
        moment.causeId === ledger.opening?.id &&
        moment.personId === ledger.opening?.home.personId,
    });
  }

  /**
   * Jobs started today at a controlled person's employer, by someone else:
   * each is a record a circumstance can stage (a new coworker). Reads only
   * that one employer's jobs, kept from the last measurement.
   */
  function newCoworkers(
    core: Readonly<CoreState>,
    personId: PersonId,
  ): QueuedRecord[] {
    const person = core.people.get(personId);
    const job = person?.jobId ? core.jobs.get(person.jobId) : undefined;
    if (!job || job.endsAt !== undefined) {
      employerJobs.delete(personId);
      return [];
    }
    const open = new Set(
      [...(core.finance.jobsByOrganization.get(job.organizationId) ?? [])]
        .map((id) => core.jobs.get(id))
        .filter((row) => row && row.endsAt === undefined)
        .map((row) => row!.id),
    );
    const before = employerJobs.get(personId);
    employerJobs.set(personId, { orgId: job.organizationId, jobs: open });
    if (!before || before.orgId !== job.organizationId) return [];
    return [...open]
      .filter((id) => !before.jobs.has(id))
      .sort()
      .map((id) => core.jobs.get(id)!)
      .filter((row) => row.personId !== personId)
      .map((row) => ({
        id: row.id,
        kind: "job",
        direct: true as const,
        personIds: [row.personId],
        witnessIds: [],
        facts: { organizationId: row.organizationId },
      }));
  }

  /**
   * Someone who joined a controlled person's household today, other than a
   * newborn (a birth is its own scene): each is a record a circumstance can
   * stage (a new housemate). Reads only that one household.
   */
  function newHousemates(
    core: Readonly<CoreState>,
    personId: PersonId,
  ): QueuedRecord[] {
    const householdId = core.people.get(personId)?.householdId ?? "";
    const ids = new Set(core.households.get(householdId)?.memberIds ?? []);
    const before = housemates.get(personId);
    housemates.set(personId, { householdId, ids });
    if (!before || before.householdId !== householdId) return [];
    return [...ids]
      .filter((id) => id !== personId && !before.ids.has(id))
      .filter((id) => core.people.get(id)?.birthDate !== core.date)
      .sort()
      .map((id) => ({
        id,
        kind: "household-member",
        direct: true as const,
        personIds: [id],
        witnessIds: [],
        facts: { householdId },
      }));
  }

  /**
   * The player a doors outing is being staged for, set only while `stageDoors`
   * runs: a new life's player is not explicitly controlled until the first
   * advance binds the clock, so the outing's own player counts as controlled
   * for staging its porch scene and registering its stop (P41).
   */
  let outingPlayer: PersonId | undefined;
  /**
   * The player dev mode runs the world's clock for (`runningFor`): dev mode
   * lets go of the player's clock while it runs days, so without this the
   * player's scenes from circumstance (a new coworker, a friend's call) never
   * staged in a dev run.
   */
  let runPlayer: PersonId | undefined;
  const controlled = (core: Readonly<CoreState>, personId: PersonId) =>
    personId === outingPlayer ||
    personId === runPlayer ||
    isExplicitlyControlledPersonV1(core, personId);

  /** Where the day a circumstance last came is kept: one day for every row that shares its spacing. */
  const spacingKey = (book: PersonLedger, row: CircumstanceRow) =>
    `${book.personId}|${row.spacedAs ?? row.id}`;
  /** Whether enough days have passed since the circumstance last came to the person. */
  const spaced = (book: PersonLedger, row: CircumstanceRow, date: IsoDate) =>
    spacingAllows(
      ledger.circumstanceLast.get(spacingKey(book, row)),
      param(row.everyParameter),
      date,
    );

  /**
   * The scenes from circumstance these records can call for the person, each
   * as an offer that stores its moment only when staged. `outing`: the
   * spacing was already read for the whole outing these doors belong to, and
   * `second` is its second scene, which the season's cap does not count.
   */
  function offersOn(
    core: Readonly<CoreState>,
    book: PersonLedger,
    records: readonly QueuedRecord[],
    staged: ReadonlySet<string>,
    outing?: { second: boolean },
  ): BoardOfferInput[] {
    const date = makeIsoDate(core.date);
    const picks = circumstancePicks(
      core,
      book,
      records,
      {
        named: param("directorCircumstanceNamedScore"),
        witnessed: param("directorCircumstanceWitnessedScore"),
        tie: param("directorCircumstanceTieScore"),
        sociability: param("directorCircumstanceSociabilityScore"),
        traitScale: coreParam(core, "traitScale"),
        newsTellerMinAge: param("directorCircumstanceNewsTellerMinAge"),
      },
      {
        importance: (otherId) => {
          const thread = book.threads.get(otherId);
          return thread ? importanceOf(book, thread, core.date) : zero;
        },
        staged,
        due: (row) => !!outing || spaced(book, row, date),
        // The same person does not tell the player the same record twice: a
        // new record is a new cause, so a neighbor who shares another cause
        // is cast again, and the next with a reason is too.
        castDue: (id, row, record) =>
          !!row.recast ||
          !ledger.circumstanceLast.has(
            `${book.personId}|cast|${id}|${record.id}`,
          ),
        strings,
      },
    ).filter(
      // A row whose news keeps stages its scene for a record once: the first
      // morning it wins the day, not the mornings after.
      (pick) =>
        !pick.row.keepsDays ||
        !ledger.circumstanceLast.has(
          `${book.personId}|${pick.row.id}|${pick.record.id}`,
        ),
    );
    return picks.map((pick) => {
      const base = param(pick.row.impactParameter);
      const raw = one + pick.closeness;
      const impact = base * raw;
      return {
        rowId: pick.row.id,
        typeKey: pick.row.typeKey,
        causeId: pick.record.id,
        castId: pick.castId,
        score: impact,
        // What follows a record of the player's own (their race's count)
        // and a row that comes ahead of the day's others are read first.
        before:
          !!pick.row.before || pick.record.personIds.includes(book.personId),
        lived: !!pick.row.lived,
        stage: () => {
          const change: Change = {
            causeId: pick.record.id,
            causeKind:
              pick.record.kind === "job" ||
              pick.record.kind === "household-member"
                ? pick.record.kind
                : `event:${pick.record.kind}`,
            counterparts: new Set([pick.castId]),
            raw: new Map([["circumstance", raw]]),
            renewals: new Set(),
            ...(outing?.second ? { pressed: true as const } : {}),
            ...(pick.record.placeId ? { placeId: pick.record.placeId } : {}),
          };
          const entry = storeMoment(
            core,
            book,
            change,
            circumstanceLabel(pick.row.id),
            impact,
            [
              {
                channel: "circumstance",
                raw,
                scale: base,
                traitWeight: one,
                traits: [],
                contribution: impact,
              },
            ],
            pick.record.dueOn,
          );
          // Spaced from the day it was weighed, staged or not, so a
          // circumstance met as a journal line does not come again the
          // next day.
          ledger.circumstanceLast.set(spacingKey(book, pick.row), date);
          ledger.circumstanceLast.set(
            `${book.personId}|cast|${pick.castId}|${pick.record.id}`,
            date,
          );
          if (pick.row.keepsDays)
            ledger.circumstanceLast.set(
              `${book.personId}|${pick.row.id}|${pick.record.id}`,
              date,
            );
          return entry;
        },
      };
    });
  }

  /** The causes that already staged a scene for the person today: one cause stages one scene. */
  function stagedToday(core: Readonly<CoreState>, book: PersonLedger) {
    const staged = new Set<string>();
    for (let at = book.schedule.length - one; at >= zero; at -= one) {
      const entry = book.schedule[at]!;
      if (entry.date !== core.date) break;
      if (!entry.bindings.length) continue;
      const moment = book.momentsById.get(entry.momentId);
      if (moment) staged.add(moment.causeId);
    }
    return staged;
  }

  /**
   * The scenes of the doors the player just knocked, the strongest first
   * (`doorsRanked`). The spacing and the season's cap are read once, for the
   * outing: held back by either, it has no scene and nobody to walk up to.
   * Otherwise the first door that can be worded stops the clock and plays,
   * and the next that says nothing the first one says is kept for the player
   * to walk up to (`meets`). The two count once toward the cap. Everyone else
   * who opened was part of the outing.
   */
  function stageDoorsMet(core: CoreState, book: PersonLedger): void {
    const date = makeIsoDate(core.date);
    if (!DOOR_ROWS.every((row) => spaced(book, row, date))) return;
    let first: { momentId: string; said: ReadonlySet<string> } | undefined;
    for (const door of doorsRanked(core, book.personId)) {
      const [offer] = offersOn(core, book, [door], stagedToday(core, book), {
        second: !!first,
      });
      const entry = offer?.stage();
      if (entry?.heldBack?.some((row) => row.reason === "season-cap")) return;
      if (!entry?.bindings.length) continue;
      delete entry.board?.pending;
      entry.outcome = "journal-line";
      // Taken off the day's stops until it is known to be the outing's own.
      const queued = interrupts.findIndex((row) => row.entry === entry);
      if (queued >= zero) interrupts.splice(queued, one);
      if (unworded(core, entry, book.personId)) continue;
      const said = doorSays(core, entry, book.personId);
      if (first) {
        if (said.some((text) => first!.said.has(text))) continue;
        entry.secondOf = first.momentId;
        entry.meets = {
          personId: door.personIds[zero]!,
          on: playerNowV1(core, book.personId).date as IsoDate,
        };
        return;
      }
      first = {
        momentId: entry.momentId,
        said: new Set(doorSays(core, entry, book.personId, true)),
      };
      entry.outcome = "scene-now";
      interrupts.push({
        moment: book.momentsById.get(entry.momentId)!,
        entry,
      });
    }
  }

  /** What a resident may say at their door; `keep` when it is the one that plays. */
  function doorSays(
    core: Readonly<CoreState>,
    entry: ScheduleEntry,
    personId: PersonId,
    keep = false,
  ): readonly string[] {
    const words = options.purposeWords?.(core, self, personId, entry, { keep });
    if (words && "skipped" in words)
      throw new Error(`A staged door has no words: ${words.skipped}`);
    return words?.said ?? [];
  }

  /**
   * Scenes from circumstance (circumstance.ts): for each controlled person,
   * the day's records that put someone with a reason where they are, each
   * row's best cast offered to the day's board (board.ts), spaced only by
   * each row's own days. Returns the offers by person; an offer is stored as
   * a moment only when the board weighs it.
   */
  function produceCircumstances(
    core: Readonly<CoreState>,
  ): Map<PersonId, BoardOfferInput[]> {
    const offers = new Map<PersonId, BoardOfferInput[]>();
    // Records held for a later row come on their day; a day's records are
    // written as it closes, so one may already be due when it is recorded.
    // One whose day passed unplayed (the clock jumped over it) is dropped:
    // the morning after comes on that morning or not at all.
    const due: QueuedRecord[] = [];
    for (const [day, held] of circumstanceLater)
      if (day <= core.date) {
        if (day === core.date) due.push(...held);
        circumstanceLater.delete(day);
      }
    const queue = [...circumstanceQueue.splice(zero), ...due];
    for (const book of ledger.people.values()) {
      if (!controlled(core, book.personId)) continue;
      const records = [
        ...queue,
        ...newCoworkers(core, book.personId),
        ...newHousemates(core, book.personId),
        ...schoolFinished(core, book.personId),
        ...doorsKnocked(core, book.personId),
      ];
      // A record read directly today (a school year's end) is held for the
      // rows that come days after it, as a logged event is when recorded.
      for (const record of records)
        if (record.direct && !record.later)
          for (const days of laterDays.get(record.kind) ?? []) {
            const due = addDays(makeIsoDate(core.date), days);
            circumstanceLater.set(due, [
              ...(circumstanceLater.get(due) ?? []),
              { ...record, later: true, dueOn: due },
            ]);
          }
      if (!records.length) continue;
      const offered = offersOn(core, book, records, stagedToday(core, book));
      if (offered.length) offers.set(book.personId, offered);
    }
    return offers;
  }

  /**
   * The day's board for each watched person (board.ts): one pick from the
   * moments waiting since today's weighing and the scenes from circumstance
   * offered. A picked scene that waits joins the person's waiting list.
   */
  function pickTheDay(
    core: CoreState,
    offers: ReadonlyMap<PersonId, readonly BoardOfferInput[]>,
  ): void {
    const date = makeIsoDate(core.date);
    for (const book of ledger.people.values()) {
      const controlled = isExplicitlyControlledPersonV1(core, book.personId);
      const pending = onBoard.get(book.personId) ?? [];
      onBoard.delete(book.personId);
      const { picked, stops } = pickFromBoard(core, book, {
        date,
        mode,
        pending,
        offers: offers.get(book.personId) ?? [],
        // Only the controlled person's scenes open, so only theirs are worded.
        worded: (entry) =>
          controlled ? unworded(core, entry, book.personId) : undefined,
      });
      for (const entry of stops) {
        const moment = book.momentsById.get(entry.momentId);
        if (moment) interrupts.push({ moment, entry });
      }
      if (!picked) continue;
      const moment = book.momentsById.get(picked.momentId);
      if (picked.interrupt && moment)
        interrupts.push({ moment, entry: picked });
      else if (picked.outcome === "scene-waiting")
        waiting.set(book.personId, [
          ...(waiting.get(book.personId) ?? []),
          picked.momentId,
        ]);
    }
  }

  /**
   * The first moment at or after `at` that a scene's setting can hold it: a
   * home from the person's day start to its evening, an office in its hours
   * (settingHours). A moment measured at the day's closing midnight waits for
   * the morning instead of playing in the dark.
   */
  function openedAt(
    core: CoreState,
    at: { date: IsoDate; minuteOfDay: number },
    kind: string | undefined,
  ): { date: IsoDate; minuteOfDay: number } {
    // A setting with no hours of its own keeps the player's day: nothing
    // stops the clock at midnight (owner, Oct 27).
    const row = data.settingHours.rows[kind ?? "home"] ?? {
      opens: null,
      closes:
        coreParam(core, "minutesPerHour") * coreParam(core, "hoursPerDay"),
    };
    const opens = row.opens ?? coreParam(core, "playerDayStartMinute");
    if (at.minuteOfDay >= opens && at.minuteOfDay < row.closes) return at;
    return at.minuteOfDay < opens
      ? { date: at.date, minuteOfDay: opens }
      : { date: addDays(makeIsoDate(at.date), one), minuteOfDay: opens };
  }

  /**
   * When a scene may stop the clock: the next minute its setting is open, and
   * for something that happens at an hour of its own (a party meeting at
   * seven), no sooner than that hour, which its record names (`happensOn`,
   * `happensAtMinute`).
   */
  function playsAt(
    core: CoreState,
    at: { date: IsoDate; minuteOfDay: number },
    kind: string | undefined,
    causeId: string | undefined,
  ): { date: IsoDate; minuteOfDay: number } {
    const facts = core.durableLog.get(causeId ?? "")?.facts;
    const opened = openedAt(core, at, kind);
    if (!facts?.happensOn) return opened;
    const hour = {
      date: makeIsoDate(facts.happensOn),
      minuteOfDay: Number(facts.happensAtMinute),
    };
    return opened.date < hour.date ||
      (opened.date === hour.date && opened.minuteOfDay < hour.minuteOfDay)
      ? hour
      : opened;
  }

  /**
   * Tells the core's player clock that the controlled person's interrupting
   * moment stops it at the moment's own time: the clock's frontier when the
   * moment is measured, or the next minute its setting is open. A moment rated
   * as its event is recorded mid-day stops the clock there; a moment measured
   * as the day closes stops it on the next morning its setting opens.
   * A one-shot stop: the client's acknowledgment consumes it. Moments of
   * anyone not controlled stop nothing.
   */
  /**
   * Whether a staged scene has someone to speak or something for the player
   * to choose: one of its scenes has a purpose (a talk with replies), or casts
   * someone besides the player. A scene with neither is only narration, and
   * goes to the journal rather than stopping the clock (the lead's review of
   * #8812: "the house is quiet" stopped a morning). One rule for interrupting
   * and waiting scenes.
   */
  function speaks(
    core: Readonly<CoreState>,
    entry: ScheduleEntry,
    personId: PersonId,
  ): boolean {
    const cause = core.durableLog.get(
      ledger.people.get(personId)?.momentsById.get(entry.momentId)?.causeId ??
        "",
    );
    const cast = (
      row: ScheduleEntry["bindings"][number],
      role: string | undefined,
    ) => row.roles.find((r) => r.role === role)?.personIds[zero];
    return entry.bindings.some((row) => {
      // The library's rows carry the purpose talk's fields too (PurposeType).
      const type = SITUATION_LIBRARY.types.find(
        (t) => t.key === row.typeKey,
      ) as
        | ((typeof SITUATION_LIBRARY.types)[number] & {
            purpose?: string;
            asked?: string;
          })
        | undefined;
      // A purpose talk speaks when the one who asks, and the one asked, are
      // people on record: the same cast the purpose scene composes from.
      if (type?.purpose) {
        const askerId = cast(row, type.asker);
        return (
          !!askerId &&
          core.people.has(askerId) &&
          core.people.has(cast(row, type.asked) ?? personId) &&
          // and the talk can be worded from the records given: a purpose
          // scene the bank cannot word opens on an empty talk (a constituent
          // stop on a state law, Campanilla, Puerto Rico, Feb 4).
          !(
            "skipped" in
            (options.purposeWords?.(core, self, personId, entry, {}) ?? {})
          )
        );
      }
      return (
        // A speech heard plays only when its record kept the words.
        row.said
          ? saidOf(cause?.facts).length > P.zero
          : row.roles.some((role) =>
              role.personIds.some((id) => id !== personId),
            )
      );
    });
  }

  /**
   * Why a scene cannot be worded for the person, read before it is picked or
   * opened: no one speaks and nothing is chosen (`silent`), or its talk says
   * nothing past its opener (`nothing-said`). Nothing when it can.
   */
  function unworded(
    core: Readonly<CoreState>,
    entry: ScheduleEntry,
    personId: PersonId,
  ): "silent" | "nothing-said" | undefined {
    if (!speaks(core, entry, personId)) return "silent";
    if (options.saysPastOpener?.(core, self, personId, entry) === false)
      return "nothing-said";
    return undefined;
  }

  function registerInterrupts(core: CoreState): void {
    const line = param("directorInterruptImpact");
    for (const { moment, entry } of interrupts.splice(zero)) {
      if (
        !controlled(core, moment.personId) ||
        !core.people.get(moment.personId)?.alive
      )
        continue;
      const cut = unworded(core, entry, moment.personId);
      if (cut) {
        entry.outcome = "journal-line";
        entry.closed =
          cut === "silent"
            ? data.waitingStop.silent
            : data.waitingStop.nothingSaid;
        continue;
      }
      const frontier = playerClockFrontierV1(core, moment.personId);
      const opened = playsAt(
        core,
        frontier ?? {
          date: addDays(makeIsoDate(core.date), one),
          minuteOfDay: zero,
        },
        entry.bindings[zero]?.setting.kind,
        moment.causeId,
      );
      // A moment made while the clock is paused (a reply said in a scene: an
      // offer taken on the call) would stop it at the very minute of that
      // pause, and answering the pause acknowledges every stop there: it
      // stops the clock the next minute instead (a first day lost, Nov 24).
      const atPause =
        frontier !== undefined &&
        opened.date === frontier.date &&
        opened.minuteOfDay === frontier.minuteOfDay;
      const at = atPause
        ? openedAt(
            core,
            { date: opened.date, minuteOfDay: opened.minuteOfDay + one },
            entry.bindings[zero]?.setting.kind,
          )
        : opened;
      const token = registerModuleStopV1(core, {
        moduleId: module.id,
        recordId: moment.id,
        controlledPersonId: moment.personId,
        at,
        kind: "interrupt",
        reasonKey: data.interruptStop.reasonKey,
        source: {
          tag: "ESTIMATED",
          citation: data.interruptStop.citation,
          asOf: core.date,
          estimatedFrom: `Director moment ${moment.id}: impact ${moment.impact} at or over the interrupt line ${line}.`,
        },
        hold: false,
      });
      entry.stop = { recordId: moment.id, at };
      stopsAhead.set(moment.id, {
        personId: moment.personId,
        at,
        entry,
        token,
        core,
      });
      interruptedToday.add(moment.personId);
    }
  }

  /**
   * A watched person's waiting scenes as they stand on a date, highest rank
   * first: each with its type, rank, the life's pace, the last day it may
   * open and whether it is due now. A scene whose timing is the cause or an
   * effective date is due from its own day; one that waits for the two
   * people to be in one place (`next-together`) is not due on the clock.
   * Reads only that person's list.
   */
  function waitingFor(personId: PersonId, date: IsoDate) {
    const book = ledger.people.get(personId);
    const rows: {
      momentId: string;
      typeKey: string;
      rank: number;
      pace: number;
      date: IsoDate;
      openUntil: IsoDate;
      due: boolean;
      together: boolean;
      withIds: PersonId[];
      entry: ScheduleEntry;
    }[] = [];
    for (const momentId of waiting.get(personId) ?? []) {
      let entry: ScheduleEntry | undefined;
      for (let at = (book?.schedule.length ?? zero) - one; at >= zero; at--)
        if (book!.schedule[at]!.momentId === momentId) {
          entry = book!.schedule[at];
          break;
        }
      const first = entry?.bindings[zero];
      if (!entry || !first || entry.outcome !== "scene-waiting" || entry.stop)
        continue;
      const openUntil = entry.bindings
        .map((row) => row.openUntil)
        .reduce((a, b) => (a > b ? a : b));
      rows.push({
        momentId,
        typeKey: first.typeKey,
        rank: entry.rank,
        pace: entry.pace,
        date: entry.date,
        openUntil,
        // A scene that waits for the two people to be in one place is not due
        // on the clock: it opens when the player meets one of them
        // (`meetWaiting`, from the talk and visit routes), or waits out its
        // open days and closes as a journal line.
        due:
          entry.date <= date &&
          entry.bindings.some((row) => row.timing !== "next-together"),
        together: entry.bindings.some((row) => row.timing === "next-together"),
        withIds: first.presentIds.filter((id) => id !== personId),
        entry,
      });
    }
    return rows.sort(
      (a, b) =>
        a.rank - b.rank ||
        a.date.localeCompare(b.date) ||
        a.momentId.localeCompare(b.momentId),
    );
  }

  /** The person who comes to the player with a scene: its asker. Undefined where the player is the one asking. */
  function sceneWith(personId: PersonId, entry: ScheduleEntry) {
    const row = entry.bindings[zero];
    const type = SITUATION_LIBRARY.types.find((t) => t.key === row?.typeKey) as
      { asker?: string; purpose?: string } | undefined;
    if (!type?.purpose) return undefined;
    const askerId = row!.roles.find((r) => r.role === type.asker)?.personIds[
      zero
    ];
    return askerId === personId ? undefined : askerId;
  }

  /** `reasonToMeet`, with what opening it takes back. Reads only that person's list. */
  function reasonWith(personId: PersonId, otherId: PersonId, at: MeetingAt) {
    const book = ledger.people.get(personId);
    if (!book) return undefined;
    for (let n = book.schedule.length - one; n >= zero; n -= one) {
      const entry = book.schedule[n]!;
      // A new life's first day out is staged the evening before its clock starts.
      if (addDays(makeIsoDate(entry.date), one) < at.date) break;
      if (entry.meets?.personId === otherId && entry.meets.on === at.date)
        return { entry };
    }
    const setHere = (entry: ScheduleEntry) =>
      !at.room ||
      (at.room.recordId !== undefined &&
        at.room.recordId === entry.bindings[zero]?.setting.recordId);
    const waits = waitingFor(personId, at.date).find(
      (item) =>
        item.date <= at.date &&
        item.openUntil >= at.date &&
        (item.together
          ? item.withIds.includes(otherId)
          : setHere(item.entry) && sceneWith(personId, item.entry) === otherId),
    );
    if (waits) return { entry: waits.entry };
    // One whose hour is later today opens now that the two are together.
    for (const ahead of stopsAhead.values())
      if (
        ahead.personId === personId &&
        ahead.at.date === at.date &&
        ahead.at.minuteOfDay > at.minuteOfDay &&
        setHere(ahead.entry) &&
        sceneWith(personId, ahead.entry) === otherId
      )
        return { entry: ahead.entry, stop: ahead.token, core: ahead.core };
    return undefined;
  }

  /** A waiting scene shown to the player is opened: the clock does not stop for it again. */
  function markOpened(
    personId: PersonId,
    row: { momentId: string; entry: ScheduleEntry },
    at: { date: IsoDate; minuteOfDay: number },
  ): void {
    row.entry.stop = { recordId: row.momentId, at };
    waiting.set(
      personId,
      (waiting.get(personId) ?? []).filter((id) => id !== row.momentId),
    );
  }

  /**
   * The clock stops for one waiting scene a morning (director-a-waiting-
   * scene-is-never-played; docs/design/story-director.md, part 4, When): for
   * the controlled person, once the day's interrupts are registered and none
   * took the next morning, the highest-ranked waiting scene that is due opens
   * when its setting next opens. A scene past its open days closes as a
   * journal line with its reason. Reads only the controlled person's list.
   */
  function registerWaiting(core: CoreState): void {
    const date = makeIsoDate(core.date);
    for (const personId of waiting.keys()) {
      if (!controlled(core, personId) || !core.people.get(personId)?.alive)
        continue;
      const rows = waitingFor(personId, date);
      for (const row of rows)
        if (row.openUntil < date) {
          row.entry.outcome = "journal-line";
          row.entry.closed = data.waitingStop.notMet;
        } else {
          const cut = unworded(core, row.entry, personId);
          if (cut) {
            row.entry.outcome = "journal-line";
            row.entry.closed =
              cut === "silent"
                ? data.waitingStop.silent
                : data.waitingStop.nothingSaid;
          }
        }
      const open = rows.filter((row) => row.entry.outcome === "scene-waiting");
      waiting.set(
        personId,
        open.map((row) => row.momentId),
      );
      if (interruptedToday.has(personId)) continue;
      const next = open.find((row) => row.due);
      if (!next) continue;
      const at = openedAt(
        core,
        playerClockFrontierV1(core, personId) ?? {
          date: addDays(date, one),
          minuteOfDay: zero,
        },
        next.entry.bindings[zero]?.setting.kind,
      );
      const token = registerModuleStopV1(core, {
        moduleId: module.id,
        recordId: next.momentId,
        controlledPersonId: personId,
        at,
        kind: "interrupt",
        reasonKey: data.waitingStop.reasonKey,
        source: {
          tag: "ESTIMATED",
          citation: data.waitingStop.citation,
          asOf: core.date,
          estimatedFrom: `Director moment ${next.momentId}: a ${next.typeKey} scene ranked ${next.rank} of the life's pace ${next.pace}, waiting since ${next.date}.`,
        },
        hold: false,
      });
      next.entry.stop = { recordId: next.momentId, at };
      stopsAhead.set(next.momentId, {
        personId,
        at,
        entry: next.entry,
        token,
        core,
      });
      waiting.set(
        personId,
        open.filter((row) => row !== next).map((row) => row.momentId),
      );
    }
    interruptedToday.clear();
  }

  /**
   * Rates the controlled person's moment when its record is made. Before the
   * day closes the clock stands at the recording time, so an interrupting
   * moment stops it there. At the close the clock already stands at midnight
   * and the day-end measurement covers the rest of the world's day.
   */
  function rateNow(core: CoreState, personIds: readonly PersonId[]): void {
    for (const id of personIds) {
      const book = ledger.people.get(id);
      if (!book || !isExplicitlyControlledPersonV1(core, id)) continue;
      const now = playerClockFrontierV1(core, id);
      if (!now || now.date !== core.date) continue;
      measureDay(core, book, false);
      registerInterrupts(core);
    }
  }

  function link(
    earlierId: string,
    earlierKind: CallbackLink["earlierKind"],
    otherId: PersonId,
    reason: string,
    strength: number,
  ): CallbackLink {
    return { earlierId, earlierKind, otherId, reason, strength };
  }

  // ---------------------------------------------------------------------
  // Events as they happen
  // ---------------------------------------------------------------------

  /** Returns the watched people the event reached. */
  function onEvent(
    core: Readonly<CoreState>,
    event: CoreEventInput,
    learnedBy: readonly PersonId[],
  ): PersonId[] {
    const reached: PersonId[] = [];
    // The person a fact of the event names (the official a recall's count
    // is about, by the event's counterpart rule) is named by it too.
    const counterpartFact = data.eventImpacts?.find(
      (entry) => entry.eventKind === event.kind,
    )?.counterpartFact;
    const factNamed = counterpartFact
      ? event.facts?.[counterpartFact]
      : undefined;
    const named = new Set([
      ...event.personIds,
      ...(event.witnessIds ?? []),
      ...(typeof factNamed === "string" && factNamed
        ? [factNamed as PersonId]
        : []),
    ]);
    const learned = new Set(learnedBy);
    const broad = data.broadEventFlags.some(
      (flag) => (event as unknown as Record<string, unknown>)[flag] === true,
    );
    for (const book of ledger.people.values()) {
      const id = book.personId;
      const actor = core.people.get(id);
      if (!actor) continue;
      let reach: string | undefined =
        named.has(id) || learned.has(id) ? "named" : undefined;
      if (!reach && broad) {
        const members = core.households.get(actor.householdId)?.memberIds ?? [];
        if (members.some((member) => named.has(member))) reach = "household";
        else if (
          actor.placeId === event.placeId ||
          actor.countyId === event.placeId
        )
          reach = "place";
      }
      if (!reach) continue;
      if (broad) recordBroad(core, event, book, reach);
      let mood = zero;
      let stress = zero;
      // A person who has died feels nothing; their death is the health moment.
      if (
        learned.has(id) &&
        actor.alive &&
        (event.moodImpulse !== undefined || event.stressImpulse !== undefined)
      ) {
        // The feeling the core applied to this person for this event, as the
        // core's appraisal notice reported it (no second computation).
        const appraisal = appraisals.get(`${event.id}|${id}`);
        if (!appraisal)
          throw new Error(
            `No appraisal notice from the core for ${event.id} and ${id}.`,
          );
        mood = appraisal.moodImpulse;
        stress = appraisal.stressImpulse;
      }
      pendingFor(id).events.push({ event, reach, mood, stress });
      reached.push(id);
      if (learned.has(id)) {
        produceKeptFacts(event, book);
        settleLies(core, event, book);
      }
    }
    for (const id of learnedBy) appraisals.delete(`${event.id}|${id}`);
    return reached;
  }

  function recordBroad(
    core: Readonly<CoreState>,
    event: CoreEventInput,
    book: PersonLedger,
    reach: string,
  ): void {
    let record = ledger.broadEvents.get(event.id);
    if (!record)
      ledger.broadEvents.set(
        event.id,
        (record = {
          eventId: event.id,
          date: core.date,
          kind: event.kind,
          placeId: event.placeId,
          reached: [],
        }),
      );
    if (record.reached.some((row) => row.personId === book.personId)) return;
    record.reached.push({ personId: book.personId, reach });
    const entry: BackdropEntry = {
      id: `${book.personId}:broad:${event.id}`,
      personId: book.personId,
      date: core.date,
      sourceId: event.id,
      kind: event.kind,
      reach,
    };
    book.backdrop.push(entry);
  }

  function produceKeptFacts(event: CoreEventInput, book: PersonLedger): void {
    for (const kind of data.keptFactKinds) {
      // A kind is recorded by its event kinds, or by an event kind that
      // carries a fact (a scene reply that keeps a promise or a favor).
      const byFact = kind.producedByFact?.some((row) => {
        if (row.eventKind !== event.kind) return false;
        const value = event.facts?.[row.fact];
        return row.equals === undefined ? !!value : value === row.equals;
      });
      if (!kind.producedBy.includes(event.kind) && !byFact) continue;
      const [holderId, otherId] = event.personIds;
      if (!holderId || !otherId) continue;
      const fact: KeptFact = {
        id: `${kind.id}:${event.id}`,
        kind: kind.id,
        holderId,
        otherId,
        since: event.date,
        sinceBasis: "recorded",
        sourceId: event.id,
        ...(event.topic ? { concernsKey: event.topic } : {}),
      };
      keepFact(book, fact);
      if (kind.endsOn === "contradicting-fact-learned" && fact.concernsKey) {
        const key = `${otherId}|${fact.concernsKey}`;
        let set = ledger.liesByLearner.get(key);
        if (!set) ledger.liesByLearner.set(key, (set = new Set()));
        set.add(fact.id);
      }
    }
  }

  /** A lie ends the day its deceived person first learns the fact it denies. */
  function settleLies(
    core: Readonly<CoreState>,
    event: CoreEventInput,
    book: PersonLedger,
  ): void {
    for (const key of Object.keys(event.facts ?? {})) {
      const ids = ledger.liesByLearner.get(`${book.personId}|${key}`);
      if (!ids) continue;
      for (const factId of ids)
        for (const owner of ledger.people.values()) {
          const fact = owner.keptFacts.get(factId);
          if (fact && !fact.endedAt) {
            fact.endedAt = core.date;
            fact.endedBy = event.id;
          }
        }
      ledger.liesByLearner.delete(`${book.personId}|${key}`);
    }
  }

  const module: CoreModule = {
    id: "p13-story-director",
    eventKinds: data.eventKinds,
    onDay(api) {
      // The governor's and the mayor's addresses, on their days. The
      // President's address to Congress is the federal engine's record, told
      // by `addressTelling` below.
      if (started) recordLocalAddresses(api.state);
    },
    // What the President's address says, composed on the day the federal
    // engine gives it and written on that engine's one record.
    addressTelling(core, _presidentId, recordId) {
      return started ? tellFederalAddress(core, recordId) : null;
    },
    onEvent(api, event, learnedBy) {
      if (!started) return;
      if (rowsOnRecord(strings, event.kind).length) {
        const queued = queuedOf(event);
        circumstanceQueue.push(queued);
        for (const days of laterDays.get(event.kind) ?? []) {
          const due = addDays(makeIsoDate(event.date), days);
          circumstanceLater.set(due, [
            ...(circumstanceLater.get(due) ?? []),
            { ...queued, later: true, dueOn: due },
          ]);
        }
      }
      rateNow(api.state, onEvent(api.state, event, learnedBy));
    },
    appraisalEventKinds: data.eventKinds,
    onEventAppraisal(_api, event, appraisal) {
      if (started && ledger.people.has(appraisal.actorId))
        appraisals.set(`${event.id}|${appraisal.actorId}`, appraisal);
    },
    relationshipKinds: data.relationshipKinds,
    onRelationshipChange(api, notice) {
      if (!started) return;
      for (const id of [notice.actorId, notice.otherId]) {
        if (!ledger.people.has(id)) continue;
        let queue = tieNotices.get(id);
        if (!queue) tieNotices.set(id, (queue = new Set()));
        queue.add(notice.relationshipId);
      }
      rateNow(api.state, [notice.actorId, notice.otherId]);
    },
    onWorkResult(api, receipt) {
      if (!started || !ledger.people.has(receipt.personId)) return;
      if (receipt.shortfallMinor > zero)
        pendingFor(receipt.personId).work.push({ ...receipt });
    },
    onAfterDay(api) {
      if (!started && warming) return;
      if (!started)
        throw new Error("The story director was installed but not started.");
      for (const book of ledger.people.values()) measureDay(api.state, book);
      // The day's board: the moments that wait on it and every scene from
      // circumstance offered, one pick for each watched person.
      pickTheDay(api.state, produceCircumstances(api.state));
      // Election day (the polling-place type's producer): the eve's close
      // stages the polls for each watched voter the count will count.
      stagePollingVisits(api.state, ledger);
      for (const [momentId, ahead] of stopsAhead)
        if (ahead.at.date <= api.state.date) stopsAhead.delete(momentId);
      registerInterrupts(api.state);
      registerWaiting(api.state);
      // Once a month, each watched person forgets what no longer matters.
      if (api.state.date.endsWith("-01")) {
        for (const book of ledger.people.values()) forget(api.state, book);
        // Only the controlled player's waiting scenes are read: the lists of
        // anyone else are dropped, so they never grow.
        for (const personId of [...waiting.keys()])
          if (!isExplicitlyControlledPersonV1(api.state, personId))
            waiting.delete(personId);
      }
    },
  };

  const self: Director = {
    module,
    ledger,
    ...(options.storyWords ? { storyWords: options.storyWords } : {}),
    whileWarming(run) {
      if (started)
        throw new Error("Warm the world before the director starts.");
      warming = true;
      try {
        run();
      } finally {
        warming = false;
      }
    },
    start(core) {
      if (started) return;
      started = true;
      for (const id of initial) beginWatching(core, id);
    },
    watch(core, personId) {
      if (!started)
        throw new Error(
          "Start the story director before watching more people.",
        );
      beginWatching(core, personId);
    },
    setMode(next) {
      mode = next;
    },
    stageDoors(core, outingPlayerId) {
      if (!started) return;
      outingPlayer = outingPlayerId;
      try {
        for (const book of ledger.people.values())
          if (controlled(core, book.personId)) stageDoorsMet(core, book);
        registerInterrupts(core);
      } finally {
        outingPlayer = undefined;
      }
    },
    stageCalls(core, personId, met) {
      const book = ledger.people.get(personId);
      if (!book || !started) return;
      // The gift each call brought in: that donor's latest today, so one they
      // handed over at a house party earlier the same day is not a call.
      const latest = new Map<string, string>();
      for (const { event } of pending.get(personId)?.events ?? [])
        if (
          `event:${event.kind}` === GIFT_CAUSE &&
          event.facts?.candidateId === personId &&
          event.facts.donorId &&
          met.includes(event.facts.donorId)
        )
          latest.set(event.facts.donorId, event.id);
      calls = new Set(latest.values());
      try {
        measureDay(core, book, false);
        for (let n = book.schedule.length - one; n >= zero; n -= one) {
          const entry = book.schedule[n]!;
          if (entry.date !== core.date) break;
          const causeId = book.momentsById.get(entry.momentId)?.causeId;
          if (!causeId || !calls.has(causeId) || entry.answered?.length)
            continue;
          if (entry.bindings[zero]?.typeKey !== DONOR_ASK) continue;
          const donorId = sceneWith(personId, entry);
          if (donorId && !unworded(core, entry, personId))
            entry.meets = {
              personId: donorId,
              on: playerNowV1(core, personId).date as IsoDate,
            };
        }
      } finally {
        calls = new Set();
      }
    },
    runningFor(personId) {
      runPlayer = personId;
    },
    setSceneFilter(personId, allowedKinds, date) {
      if (!allowedKinds) {
        ledger.sceneFilters.delete(personId);
        return null;
      }
      const known = new Set(SITUATION_LIBRARY.types.map((row) => row.key));
      const filter: SceneFilter = {
        id: `scene-filter:${personId}:${date}`,
        personId,
        allowedKinds: [...new Set(allowedKinds)]
          .filter((key) => known.has(key))
          .sort(),
        setOn: date,
      };
      ledger.sceneFilters.set(personId, filter);
      return filter;
    },
    preferSetting(typeKey, kind) {
      if (kind === null) preferredSettings.delete(typeKey);
      else preferredSettings.set(typeKey, kind);
    },
    stageOwnPress(core, personId, causeId) {
      const book = ledger.people.get(personId);
      if (!book || !started) return undefined;
      measureDay(core, book, false);
      // The press shows the scene itself: no stop for it at the day's close.
      for (let i = interrupts.length - one; i >= zero; i -= one)
        if (interrupts[i]!.moment.causeId === causeId)
          interrupts.splice(i, one);
      const entry = book.schedule.find(
        (row) => book.momentsById.get(row.momentId)?.causeId === causeId,
      );
      // It plays now, by the player's own press: off the day's board.
      if (entry?.board?.pending) {
        delete entry.board.pending;
        entry.outcome = "scene-now";
      }
      return entry;
    },
    pressUnworded(core, personId, record) {
      const book = ledger.people.get(personId);
      if (!book || !started) return "the director does not follow them";
      if (core.durableLog.has(record.id))
        throw new Error(`Already on record: ${record.id}`);
      const rule = data.eventImpacts?.find(
        (row) => row.eventKind === record.kind,
      );
      if (!rule) throw new Error(`No rule stages this record: ${record.id}`);
      const date = makeIsoDate(core.date);
      const moment: Moment = {
        id: `${personId}:${date}:${record.id}`,
        personId,
        date,
        label: `${rule.channel}:event:${record.kind}`,
        causeId: record.id,
        causeKind: `event:${record.kind}`,
        counterpartIds: record.personIds.filter((id) => id !== personId),
        impact: zero,
        channels: [],
        hindsight: zero,
        hindsightAt: date,
        selfNamed: true,
        echoes: [],
      };
      core.durableLog.set(record.id, record);
      try {
        const entry = weigh(core, book, moment, true);
        if (!entry.bindings.length)
          return `no scene bound (${entry.board?.cards.map((row) => `${row.typeKey}: ${row.cut ?? "bound"}`).join(", ") || "no card"})`;
        const words = options.purposeWords?.(core, self, personId, entry, {
          moment,
        });
        if (!words) return "the scene has no words of its own";
        return "skipped" in words ? words.skipped : undefined;
      } finally {
        core.durableLog.delete(record.id);
      }
    },
    importance(personId, otherId, date) {
      const book = ledger.people.get(personId);
      const thread = book?.threads.get(otherId);
      return book && thread ? importanceOf(book, thread, date) : zero;
    },
    save() {
      return structuredClone({
        version: SAVE_VERSION,
        ledger,
        circumstanceQueue,
        circumstanceLater,
        employerJobs,
        housemates,
        snapshots,
        pending,
        interrupts,
        started,
        mode,
      }) as DirectorSave;
    },
    restore(saved) {
      if (saved.version !== SAVE_VERSION)
        throw new Error(`Unknown director save version: ${saved.version}`);
      const data = structuredClone(saved) as DirectorSave;
      // The closures hold these very maps: refill them, never replace them.
      const refill = <K, V>(into: Map<K, V>, from: ReadonlyMap<K, V>) => {
        into.clear();
        for (const [key, value] of from) into.set(key, value);
      };
      const fromLedger = data.ledger;
      refill(ledger.people, fromLedger.people);
      refill(ledger.broadEvents, fromLedger.broadEvents);
      refill(ledger.hitBy, fromLedger.hitBy);
      refill(ledger.liesByLearner, fromLedger.liesByLearner);
      ledger.stopgapHits.clear();
      for (const hit of fromLedger.stopgapHits) ledger.stopgapHits.add(hit);
      refill(ledger.sceneFilters, fromLedger.sceneFilters);
      refill(ledger.pollingVisits, fromLedger.pollingVisits);
      refill(ledger.circumstanceLast, fromLedger.circumstanceLast);
      // Moments still waiting on the day's board, from their entries.
      onBoard.clear();
      for (const book of ledger.people.values())
        for (const entry of book.schedule)
          if (entry.board?.pending) onTheBoard(book.personId).push(entry);
      if (fromLedger.opening) ledger.opening = fromLedger.opening;
      else delete ledger.opening;
      circumstanceQueue.splice(
        zero,
        circumstanceQueue.length,
        ...(data.circumstanceQueue as QueuedRecord[]),
      );
      refill(
        circumstanceLater,
        data.circumstanceLater as ReadonlyMap<string, QueuedRecord[]>,
      );
      refill(employerJobs, data.employerJobs);
      refill(housemates, data.housemates);
      refill(snapshots, data.snapshots as ReadonlyMap<PersonId, Snapshot>);
      refill(pending, data.pending as ReadonlyMap<PersonId, Pending>);
      interrupts.splice(
        zero,
        interrupts.length,
        ...(data.interrupts as { moment: Moment; entry: ScheduleEntry }[]),
      );
      started = data.started;
      mode = data.mode;
      // The waiting lists are read from the schedules the save carries.
      waiting.clear();
      stopsAhead.clear();
      for (const [personId, book] of ledger.people) {
        const ids = book.schedule
          .filter((row) => row.outcome === "scene-waiting" && !row.stop)
          .map((row) => row.momentId);
        if (ids.length) waiting.set(personId, ids);
      }
    },
    openingScene(personId) {
      const entry = ledger.people
        .get(personId)
        ?.schedule.find((row) => row.opensTheGame);
      if (!entry)
        throw new Error(
          `A new game has no President's address to open on: ${ledger.opening ? "its scene was not staged" : "none was recorded"} for ${personId}.`,
        );
      return entry;
    },
    waitingScenes(personId, date) {
      return waitingFor(personId, date).map((row) => ({
        momentId: row.momentId,
        typeKey: row.typeKey,
        rank: row.rank,
        pace: row.pace,
        date: row.date,
        openUntil: row.openUntil,
        due: row.due,
        withIds: row.together ? row.withIds : [],
      }));
    },
    meetWaiting(personId, otherIds, at) {
      const row = waitingFor(personId, at.date).find(
        (item) =>
          item.together &&
          item.date <= at.date &&
          item.openUntil >= at.date &&
          item.withIds.some((id) => otherIds.includes(id)),
      );
      if (!row) return undefined;
      markOpened(personId, row, at);
      return row.momentId;
    },
    reasonToMeet(personId, otherId, at) {
      return reasonWith(personId, otherId, at)?.entry.momentId;
    },
    meet(personId, otherId, at) {
      const reason = reasonWith(personId, otherId, at);
      if (!reason) return undefined;
      const { entry } = reason;
      if (reason.stop) {
        releaseModuleStopV1(reason.core, reason.stop);
        stopsAhead.delete(entry.momentId);
      }
      for (let i = interrupts.length - one; i >= zero; i -= one)
        if (interrupts[i]!.entry === entry) interrupts.splice(i, one);
      delete entry.board?.pending;
      delete entry.meets;
      entry.outcome = "scene-now";
      markOpened(personId, { momentId: entry.momentId, entry }, at);
      return entry.momentId;
    },
    fading(personId, otherId, date) {
      const book = ledger.people.get(personId);
      const thread = book?.threads.get(otherId);
      return book && thread ? fadingOf(thread, book, date) : one;
    },
  };
  return self;
}

/** Whether the person has a moment of this kind within the last `days` days. */
function recentMoment(
  book: PersonLedger,
  causeKind: string,
  date: string,
  days: number,
): boolean {
  for (let i = book.moments.length - one; i >= zero; i -= one) {
    const moment = book.moments[i]!;
    if (daysBetween(makeIsoDate(moment.date), makeIsoDate(date)) >= days)
      return false;
    if (moment.causeKind === causeKind) return true;
  }
  return false;
}
