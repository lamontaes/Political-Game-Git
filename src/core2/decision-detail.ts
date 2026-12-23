/**
 * Memory stays small (owner, Oct 12): act records keep their full reasons
 * (every option's score) for `circleDecisionDetailDays`; after that a circle
 * member's act keeps only what the "why" view needs to name the choice. The
 * player's own routine acts and weighed choices keep everything for
 * `playerDecisionDetailDays` (after a year only the summary and the reasons,
 * not every option's score: the Oct 20 decision-detail ruling); their public
 * records and news keep everything. A circle member's weighed choice keeps
 * its full record for the same detail window and then goes; their other
 * entries go after `circleActRetentionMonths`.
 * Writers
 * queue each record as they keep it, so condensing visits each record once
 * and never scans the log.
 */
import { parameter } from "./parameters";
import { isExplicitlyControlledPersonV1 } from "./player-control-state-v1";
import retention from "./data/log-retention.json" with { type: "json" };
import type { CoreState, DecisionResult, LogRecord } from "./types";
import { registerWorldMapPart } from "./snapshot";
import { forgetOldExperiences } from "./knowledge-retention";
import { forgetOldEventIds } from "./event-id-retention";
import { foldCashJournalDetail } from "./journal-state";

const queues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart("core2-decision-detail-queue", queues);
/** Condensed circle decisions, to drop once older than circleActRetentionMonths. */
const dropQueues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart("core2-decision-detail-drop-queue", dropQueues);
/** The circle's other routine entries (no decision to condense), dropped on the same schedule. */
const entryQueues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart("core2-decision-detail-entry-queue", entryQueues);

/** Circle relationships whose latest change keeps a full decision, to condense on the log's schedule. */
const relationshipQueues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart(
  "core2-decision-detail-relationship-queue",
  relationshipQueues,
);

/**
 * A circle member's routine entries of the kinds in `log-retention.json`
 * (a drive strengthened by one more speech), dropped after
 * `circleDecisionDetailDays` like their weighed choices.
 */
const shortQueues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart("core2-decision-detail-short-queue", shortQueues);
const SHORT_KINDS: ReadonlySet<string> = new Set(retention.shortDetailKinds);

/** Kinds nothing clears, whoever is played now. */
const KEPT_KINDS: ReadonlySet<string> = new Set(retention.keptKinds);

/** True for a routine kind that keeps the short detail window. */
export function isShortDetailKind(kind: string): boolean {
  return SHORT_KINDS.has(kind);
}

/** A circle member's short-detail entry, to drop after the detail window. */
export function queueShortEntry(
  core: CoreState,
  date: string,
  id: string,
): void {
  let queue = shortQueues.get(core);
  if (!queue) shortQueues.set(core, (queue = []));
  queue.push([date, id]);
}

/**
 * The log rows of campaign gifts and endorsements (public, or seen by the
 * player's circle), dropped `campaignRecordRetentionMonths` after the day. The money and the answers
 * stay in the campaigns engine's own tables (`money`, `gifts`, `endorsements`);
 * the news printed the day it happened and a scene reads the row within days.
 */
const campaignQueues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart("core2-decision-detail-campaign-queue", campaignQueues);

/** The public campaign record kinds whose log rows go after a year. */
export const CAMPAIGN_RECORD_KINDS: ReadonlySet<string> = new Set([
  "campaign-gift",
  "campaign-endorsed",
]);

/** A campaign gift or endorsement row, to drop when a year old (the player's own stay). */
export function queueCampaignRecord(
  core: CoreState,
  date: string,
  id: string,
): void {
  let queue = campaignQueues.get(core);
  if (!queue) campaignQueues.set(core, (queue = []));
  queue.push([date, id]);
}

/** The player's own routine acts and weighed choices, with their full scores, to condense once a year old. */
const playerQueues = new WeakMap<CoreState, [string, string][]>();
registerWorldMapPart("core2-decision-detail-player-queue", playerQueues);

/**
 * Whether a person is the player's own: the entrant the world was made around
 * (`core.playerId`) or the character the player controls (the bench plays
 * whoever the player chose, who need not be the entrant). The one test the log
 * write and every condensing pass use, so a played character's choices keep
 * their scores for as long as the player's do.
 */
export function isPlayersOwn(core: CoreState, personId: string): boolean {
  return (
    personId === core.playerId || isExplicitlyControlledPersonV1(core, personId)
  );
}

/**
 * A circle member's decision as the log keeps it: every alternative keeps
 * its score and reason numbers, but
 * only the chosen and runner-up options keep their reason terms, which the
 * compact choice also holds. The player, anyone a controller drives and the
 * debug observer keep every term. Returns the decision unchanged when
 * nothing is trimmed; never edits the caller's copy.
 */
export function keptDecision(
  core: CoreState,
  decision: DecisionResult,
  controlled: boolean,
): DecisionResult {
  const scores = decision.scores;
  if (
    !scores ||
    core.observer ||
    controlled ||
    isPlayersOwn(core, decision.actorId) ||
    decision.controlledChoice !== undefined
  )
    return decision;
  const compact = decision.compactChoice as
    | {
        chosen?: { actionId: string; targetId: string };
        runnerUp?: { actionId: string; targetId: string };
      }
    | undefined;
  const keep = new Set<string>();
  for (const row of [compact?.chosen, compact?.runnerUp])
    if (row) keep.add(`${row.actionId}\u0000${row.targetId}`);
  if (!compact?.chosen && decision.selected)
    keep.add(
      `${decision.selected.definition.id}\u0000${decision.selected.targetId}`,
    );
  let trimmed = false;
  const kept = scores.map((row) => {
    if (!row.reasonTerms || keep.has(`${row.actionId}\u0000${row.targetId}`))
      return row;
    trimmed = true;
    return {
      actionId: row.actionId,
      targetId: row.targetId,
      score: row.score,
      reasons: row.reasons,
    };
  });
  return trimmed ? { ...decision, scores: kept } : decision;
}

/** A kept act record with full reasons, to condense once it ages out. */
/** A circle member's entry with no decision, kept until circleActRetentionMonths. */
export function queueCircleEntry(
  core: CoreState,
  date: string,
  id: string,
): void {
  let queue = entryQueues.get(core);
  if (!queue) entryQueues.set(core, (queue = []));
  queue.push([date, id]);
}

/** A relationship whose latest change holds a circle member's full decision (`relationship` in state.ts). */
export function queueRelationshipDetail(
  core: CoreState,
  date: string,
  id: string,
): void {
  let queue = relationshipQueues.get(core);
  if (!queue) relationshipQueues.set(core, (queue = []));
  queue.push([date, id]);
}

/**
 * The tie's latest change keeps the circle member's decision with every
 * option's score for the detail window, as their log entry does, then only
 * what the "why" view names (`condenseDecision`). A tie changed since keeps
 * the newer change's own queue entry. The debug observer keeps everything.
 */
function condenseRelationshipDecisions(core: CoreState): void {
  const queue = relationshipQueues.get(core);
  if (!queue?.length || core.observer) return;
  const before = daysAgo(
    core,
    parameter("circleDecisionDetailDays", core.data.parameters),
  );
  let done = 0;
  while (done < queue.length && queue[done]![0] < before) {
    const [date, id] = queue[done]!;
    done++;
    const row = core.relationships.get(id);
    const change = row?.latestChange;
    const decision = change?.decision;
    if (
      !row ||
      !change ||
      !decision?.scores ||
      change.date !== date ||
      isPlayersOwn(core, decision.actorId)
    )
      continue;
    const compact = (decision as { compactChoice?: unknown }).compactChoice;
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries({
      actorId: decision.actorId,
      date: decision.date,
      reasonKey: decision.reasonKey,
      selectedReasons: decision.selectedReasons,
      ...(compact !== undefined
        ? { compactChoice: compact }
        : { selected: decision.selected }),
    }))
      if (value !== undefined) kept[key] = value;
    core.relationships.set(id, {
      ...row,
      latestChange: {
        ...change,
        decision: kept as unknown as DecisionResult,
      },
    });
  }
  if (done) queue.splice(0, done);
}

export function queueDecisionDetail(
  core: CoreState,
  date: string,
  id: string,
): void {
  let queue = queues.get(core);
  if (!queue) queues.set(core, (queue = []));
  queue.push([date, id]);
}

function involvesPlayer(
  core: CoreState,
  row: { actorId?: string; personIds: readonly string[] },
): boolean {
  return (
    (row.actorId !== undefined && isPlayersOwn(core, row.actorId)) ||
    row.personIds.some((id) => isPlayersOwn(core, id))
  );
}

/**
 * The decision with only the chosen reasons: what the "why" view needs to
 * name the choice. Only the fields the decision holds are kept: a two-way
 * weighing (keepWeighing in trait-decisions.ts) has neither a compact choice
 * nor a selected offer, so neither is written as undefined.
 */
function condenseDecision(core: CoreState, id: string): void {
  const row = core.durableLog.get(id);
  const decision = row?.decision;
  if (!row || !decision?.scores) return;
  const compact = (decision as { compactChoice?: unknown }).compactChoice;
  const kept: Record<string, unknown> = {};
  for (const [key, value] of Object.entries({
    actorId: decision.actorId,
    date: decision.date,
    reasonKey: decision.reasonKey,
    selectedReasons: decision.selectedReasons,
    ...(compact !== undefined
      ? { compactChoice: compact }
      : { selected: decision.selected }),
  }))
    if (value !== undefined) kept[key] = value;
  core.durableLog.set(row.id, {
    ...row,
    decision: kept as unknown as DecisionResult,
  });
}

const daysAgo = (core: CoreState, days: number): string => {
  const cutoff = new Date(`${core.date}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  return cutoff.toISOString().slice(0, 10);
};

export function condenseCircleDecisions(core: CoreState): void {
  dropOldReceiptDetail(core);
  if (core.date.endsWith("-01")) foldOldCashJournalDetail(core);
  forgetOldExperiences(core);
  forgetOldEventIds(core);
  condensePlayerDecisions(core);
  condenseRelationshipDecisions(core);
  dropShortEntries(core);
  const queue = queues.get(core);
  if (!queue?.length) {
    dropOldCircleActs(core, dropQueues);
    dropOldCircleActs(core, campaignQueues, "campaignRecordRetentionMonths");
    return dropOldCircleActs(core, entryQueues);
  }
  const before = daysAgo(
    core,
    parameter("circleDecisionDetailDays", core.data.parameters),
  );
  let done = 0;
  while (done < queue.length && queue[done]![0] < before) {
    const row = core.durableLog.get(queue[done]![1]);
    done++;
    if (!row) continue;
    if (involvesPlayer(core, row)) {
      // The player's own routine act or weighed choice keeps its scores a year
      // longer; anything public or in the news, or a decision by someone else,
      // keeps its full record.
      if (
        (row.kind === "person.acted" || row.kind === "person.weighed") &&
        row.actorId !== undefined &&
        isPlayersOwn(core, row.actorId) &&
        !row.publicRecord &&
        !row.news
      ) {
        let waiting = playerQueues.get(core);
        if (!waiting) playerQueues.set(core, (waiting = []));
        waiting.push([row.date, row.id]);
      }
      continue;
    }
    // A choice a circle member weighed is detail: it keeps every option's
    // score for the detail window, then goes. What they did is on their act.
    if (row.kind === "person.weighed" && !row.publicRecord && !row.news) {
      forgetEntry(core, row);
      continue;
    }
    if (row.decision && !isPlayersOwn(core, row.decision.actorId))
      condenseDecision(core, row.id);
    if (!row.publicRecord && !row.news) {
      let drops = dropQueues.get(core);
      if (!drops) dropQueues.set(core, (drops = []));
      drops.push([row.date, row.id]);
    }
  }
  if (done) queue.splice(0, done);
  dropOldCircleActs(core, dropQueues);
  dropOldCircleActs(core, campaignQueues, "campaignRecordRetentionMonths");
  dropOldCircleActs(core, entryQueues);
}

/** The player's own routine decisions keep their summary and reasons after a year, not every option's score. */
function condensePlayerDecisions(core: CoreState): void {
  const waiting = playerQueues.get(core);
  if (!waiting?.length) return;
  const before = daysAgo(
    core,
    parameter("playerDecisionDetailDays", core.data.parameters),
  );
  let done = 0;
  while (done < waiting.length && waiting[done]![0] < before) {
    condenseDecision(core, waiting[done]![1]);
    done++;
  }
  if (done) waiting.splice(0, done);
}

/**
 * A circle member's routine entry (an act, a cause they shared or heard)
 * is dropped after circleActRetentionMonths: the
 * people and relationships it changed keep their state; only the old entry
 * goes (the player's own entries, public records and news stay).
 */
function dropOldCircleActs(
  core: CoreState,
  queues: WeakMap<CoreState, [string, string][]>,
  window = "circleActRetentionMonths",
): void {
  const drops = queues.get(core);
  if (!drops?.length) return;
  const cutoff = new Date(`${core.date}T00:00:00Z`);
  cutoff.setUTCMonth(
    cutoff.getUTCMonth() - parameter(window, core.data.parameters),
  );
  const before = cutoff.toISOString().slice(0, 10);
  let done = 0;
  while (done < drops.length && drops[done]![0] < before) {
    const id = drops[done]![1];
    done++;
    const row = core.durableLog.get(id);
    if (!row || involvesPlayer(core, row)) continue;
    forgetEntry(core, row);
  }
  if (done) drops.splice(0, done);
}

/** Drops short-detail entries older than the detail window, except any that name the player. */
function dropShortEntries(core: CoreState): void {
  const drops = shortQueues.get(core);
  if (!drops?.length) return;
  const before = daysAgo(
    core,
    parameter("circleDecisionDetailDays", core.data.parameters),
  );
  let done = 0;
  while (done < drops.length && drops[done]![0] < before) {
    const row = core.durableLog.get(drops[done]![1]);
    done++;
    if (!row || involvesPlayer(core, row)) continue;
    forgetEntry(core, row);
  }
  if (done) drops.splice(0, done);
}

/** Removes one entry from the log and its indexes. */
function forgetEntry(core: CoreState, row: LogRecord): void {
  core.durableLog.delete(row.id);
  for (const person of new Set([...row.personIds, ...(row.witnessIds ?? [])]))
    core.logByPerson.get(person)?.delete(row.id);
  core.logByKind.get(row.kind)?.delete(row.id);
}

/**
 * The finance engine's detailed receipt for a circle member's payment (who
 * paid what, balances before and after), and each of their shifts' attendance
 * detail, is kept circleDecisionDetailDays,
 * like the circle's decision detail; the player's own stay. The money itself
 * is in the balances and the journal, which the screens read.
 */
function dropOldReceiptDetail(core: CoreState): void {
  const receipts = core.finance.detailedReceipts;
  if (!receipts.size) return;
  const cutoff = new Date(`${core.date}T00:00:00Z`);
  cutoff.setUTCDate(
    cutoff.getUTCDate() -
      parameter("circleDecisionDetailDays", core.data.parameters),
  );
  const before = cutoff.toISOString().slice(0, 10);
  const player = core.playerId;
  // Receipts are kept in the order they were written, so the old ones lead.
  for (const [id, receipt] of receipts) {
    if (receipt.date >= before) break;
    if (
      player &&
      (receipt.payeeId === player ||
        receipt.payments.some((row) => row.payerId === player))
    )
      continue;
    Map.prototype.delete.call(receipts, id);
  }
  // Each shift's attendance detail likewise (the latest per job stays in
  // lastAttendanceByJob, which pay reads).
  const shifts = core.work.detailedAttendance;
  for (const [id, shift] of shifts) {
    if (shift.date >= before) break;
    if (shift.personId === player) continue;
    Map.prototype.delete.call(shifts, id);
  }
  if (core.date.endsWith("-01")) dropOldPayrollSources(core, before);
}

/**
 * Old payroll settlement records go too, monthly, except the ones pay still
 * reads (each ledger's last payroll and each job's latest) and the player's.
 */
function dropOldPayrollSources(core: CoreState, before: string): void {
  const work = core.work;
  const sources = work.payrollCashSources;
  if (!sources.size) return;
  const kept = new Set<string>();
  for (const ledger of work.payrollLedgerByCommitment.values())
    if (ledger.lastPayrollReceiptId) kept.add(ledger.lastPayrollReceiptId);
  for (const latest of work.latestPayrollByJob.values()) {
    kept.add(latest.id);
    const group = (latest as { groupReceiptId?: string }).groupReceiptId;
    if (group) kept.add(group);
  }
  const player = core.playerId;
  for (const [id, source] of sources) {
    if (source.date >= before) break;
    if (kept.has(id)) continue;
    if (player && JSON.stringify(source.result).includes(player)) continue;
    Map.prototype.delete.call(sources, id);
  }
}

/**
 * Kept records that name a cash journal receipt by its id (a coverage row's
 * last premium, `lastJournalId`). An engine that keeps such an id registers
 * its reader here, and the fold keeps every receipt one of them names.
 */
const journalIdReaders: ((core: CoreState) => Iterable<string | null>)[] = [];
export function registerJournalIdReader(
  read: (core: CoreState) => Iterable<string | null>,
): void {
  journalIdReaders.push(read);
}

/** Every journal id the registered readers name today: the receipts the fold keeps for them. */
export function journalIdsNamed(core: CoreState): Set<string> {
  const named = new Set<string>();
  for (const read of journalIdReaders)
    for (const id of read(core)) if (id) named.add(id);
  return named;
}

/**
 * The cash journal's itemized receipts fold past their readers' windows on
 * the 1st of each month (CTO, Nov 1, 21:25): a followed person's after
 * `cashJournalDetailDays` (dev mode's 365-day ledger), the player's and their
 * household's from Jan 1 of the prior year (play-first lane, Nov 1). What
 * folds goes into each person's yearly total by kind; open obligations,
 * observer rows, receipts a kept record names, balances and every total stay
 * (`foldCashJournalDetail`). Returns how many receipts folded.
 */
export function foldOldCashJournalDetail(core: CoreState): number {
  const journal = core.cashJournal;
  const oldest = journal.detailedReceipts.values().next().value;
  const before = daysAgo(
    core,
    parameter("cashJournalDetailDays", core.data.parameters),
  );
  if (!oldest || oldest.date >= before)
    return parameter("zero", core.data.parameters);
  const year = Number(core.date.slice(0, core.date.indexOf("-")));
  const priorYear = `${year - parameter("one", core.data.parameters)}-01-01`;
  const householdIds = new Set<string>();
  const player = core.playerId;
  if (player) {
    householdIds.add(player);
    const home = core.households.get(
      core.people.get(player)?.householdId ?? "",
    );
    for (const id of home?.memberIds ?? []) householdIds.add(id);
  }
  return foldCashJournalDetail(journal, {
    before,
    // The household's window always covers the circle's, whatever its length.
    householdSince: priorYear < before ? priorYear : before,
    householdIds,
    named: journalIdsNamed(core),
  });
}

/**
 * What the log keeps, and the one write to it. An event is kept only when it
 * names someone in the player's circle, is a public record in a place the
 * player can see, or is news; an observer or debug run keeps everything. The
 * condensing and forgetting of what it kept (above) are the same module's.
 */
export function index<K>(map: Map<K, Set<string>>, key: K, id: string): void {
  let ids = map.get(key);
  if (!ids) map.set(key, (ids = new Set()));
  ids.add(id);
}

export function retainLog(
  core: CoreState,
  event: LogRecord,
  /** A debug check (the audit's trait probe, off in play) asks for the record as the observer would keep it. */
  debugKeep = false,
): void {
  const circle = [...event.personIds, ...(event.witnessIds ?? [])].some(
    (id) =>
      core.focusPersonIds.has(id) ||
      id === core.playerId ||
      // The person the player controls is the player however they were
      // chosen (a new life, or an officeholder picked in Advanced): what
      // names them is theirs to keep, as for the generated player.
      isExplicitlyControlledPersonV1(core, id),
  );
  const publicRecord =
    event.publicRecord && core.visiblePlaceIds.has(event.placeId);
  const news = event.news;
  if (!core.observer && !debugKeep && !circle && !publicRecord && !news) return;
  if (core.durableLog.has(event.id)) return;
  const row: LogRecord = {
    ...event,
    ...(event.decision
      ? {
          decision: keptDecision(
            core,
            event.decision,
            isExplicitlyControlledPersonV1(core, event.decision.actorId),
          ),
        }
      : {}),
    visibility:
      core.observer || !(circle || publicRecord || news)
        ? "observer"
        : circle
          ? "circle"
          : publicRecord
            ? "public"
            : "news",
  };
  core.durableLog.set(row.id, row);
  // The circle's reasons are condensed once they're older than the detail
  // window, the player's own routine ones a year later (condenseCircleDecisions).
  if (row.decision) queueDecisionDetail(core, core.date, row.id);
  else if (
    row.visibility === "circle" &&
    !row.publicRecord &&
    !row.news &&
    !KEPT_KINDS.has(row.kind)
  )
    (isShortDetailKind(row.kind) ? queueShortEntry : queueCircleEntry)(
      core,
      core.date,
      row.id,
    );
  // A campaign gift or endorsement goes a year after its day whoever saw it:
  // one the player's circle saw is a public record too, so the circle's own
  // window above does not take it.
  else if (row.visibility !== "observer" && CAMPAIGN_RECORD_KINDS.has(row.kind))
    queueCampaignRecord(core, core.date, row.id);
  for (const id of new Set([...row.personIds, ...(row.witnessIds ?? [])]))
    index(core.logByPerson, id, row.id);
  index(core.logByKind, row.kind, row.id);
}
