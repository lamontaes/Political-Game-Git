/**
 * The record follows you (golden path step 11, M4-06): every officeholder's
 * votes, promises and what came of them stay on the record, and the next
 * election reads it.
 *
 * - Promises come from campaign speeches (`campaigns.ts` records them).
 * - Votes come from the bodies that vote: councils, legislatures and their
 *   committees call `recordVote` (M3 wires councils; until then nothing else
 *   writes votes).
 * - A promise is kept when a later vote on the same question goes the
 *   promised way, broken when it goes the other way, open otherwise.
 *
 * A voter who knows an incumbent weighs the record for their own reasons: how
 * close each vote sits to their own view of that question, and, for a promise
 * they heard and agreed with, whether it was kept. Each part of that is kept
 * on the voter's ballot as a reason. An attack ad carries a rival's record to
 * the people it reaches.
 */
import { votesAreTownNews } from "./officials";
import { coreAPI } from "../state";
import { registerDerivedCache } from "../snapshot";
import type {
  CoreAPI,
  CoreModule,
  CoreState,
  IsoDate,
  PersonId,
  PersonState,
} from "../types";
import {
  historyOf,
  type HistoryRow,
  type HistorySource,
} from "../past-history";
import type { ModuleRow } from "../module-data";
import { campaignParameter } from "../campaign-data";
import { viewOn } from "./views";
import { CAMPAIGNS_MODULE_ID, type PromiseRow } from "./campaigns";
import { RECORD_MODULE_ID, voteRecordId } from "./record-writes";
import { type VoteRecordRow } from "./record-writes";
export { type VoteRecordRow } from "./record-writes";
export {
  RECORD_MODULE_ID,
  recordPastVote,
  voteRecordId,
} from "./record-writes";

export interface PromiseStatus {
  readonly promise: PromiseRow;
  readonly status: "kept" | "broken" | "open";
  readonly voteId: string | null;
}

/** One record item as one voter weighs it. */
export interface RecordReason {
  readonly kind: "vote" | "kept-promise" | "broken-promise";
  readonly itemId: string;
  readonly question: string;
  readonly effect: number;
}

/** The record kind of a member's vote on a measure, as the one history reader tells it. */
export const VOTE_CAST = "record.vote";

/** A member's vote, told on the day they cast it: the body, the measure and the question. */
function voteHistory(core: CoreState, row: VoteRecordRow): HistoryRow {
  return {
    id: row.id,
    date: row.date as IsoDate,
    life: "politics",
    what: "voted",
    record: VOTE_CAST,
    from: row.date < core.startedAt ? "past" : "played",
    personIds: [row.personId as PersonId],
    withIds: [row.personId as PersonId],
    facts: {
      body: row.body,
      billId: row.billId,
      measureId: row.measureId,
      question: row.question,
      ...(row.passed === null ? {} : { passed: String(row.passed) }),
    },
    publicRecord: true,
  };
}

/**
 * The record engine's votes are history: a member's (by person), a body's or
 * a measure's (by the reader's `about`), or every vote, read by kind.
 */
const RECORD_HISTORY: HistorySource = {
  id: RECORD_MODULE_ID,
  rows(core, scope, ask) {
    if (!ask.kinds?.includes(VOTE_CAST) || !core.modules.has(RECORD_MODULE_ID))
      return [];
    if ("household" in scope || "employer" in scope) return [];
    const votes = coreAPI(core).moduleState(RECORD_MODULE_ID).table("votes");
    return (
      ("person" in scope
        ? votes.query("byPerson", [scope.person])
        : votes.rows()) as unknown as VoteRecordRow[]
    )
      .filter(
        (row) =>
          !ask.about || row.body === ask.about || row.billId === ask.about,
      )
      .map((row) => voteHistory(core, row));
  },
  row(core, id) {
    if (!core.modules.has(RECORD_MODULE_ID)) return undefined;
    const row = voteById(coreAPI(core), id);
    return row ? voteHistory(core, row) : undefined;
  },
};

/**
 * A person's votes as the one history reader tells them, oldest first (by
 * day, then id, as `votesOf` orders them): what a screen, scene or story reads.
 * The engines read their own table (`votesOf`).
 */
export function votesCast(
  core: CoreState,
  personId: string,
): readonly VoteRecordRow[] {
  const api = coreAPI(core);
  return historyOf(
    core,
    { person: personId as PersonId },
    { kinds: [VOTE_CAST] },
  )
    .map((event) => voteById(api, event.id))
    .filter((row): row is VoteRecordRow => !!row);
}

/** One vote by its id, as the record keeps it: what a view opens for an event the reader told. */
export function voteById(api: CoreAPI, id: string): VoteRecordRow | undefined {
  if (!api.state.modules.has(RECORD_MODULE_ID)) return undefined;
  return api.moduleState(RECORD_MODULE_ID).table("votes").get(id) as unknown as
    VoteRecordRow | undefined;
}

export const RECORD_MODULE: CoreModule = {
  id: RECORD_MODULE_ID,
  history: RECORD_HISTORY,
  state: {
    schemaVersion: 1,
    tables: {
      votes: {
        indexes: {
          byPerson: { fields: ["personId"] },
          byPersonQuestion: { fields: ["personId", "question"] },
        },
      },
    },
  },
};

/** A body's vote, on the record: who, on what question, which way. */
export function recordVote(
  api: CoreAPI,
  vote: Omit<VoteRecordRow, "id" | "date" | "question">,
): VoteRecordRow {
  const row: VoteRecordRow = {
    ...vote,
    question: vote.stance.question,
    id: voteRecordId(vote.billId, vote.stance.question, vote.personId),
    date: api.state.date,
  };
  api
    .moduleState(RECORD_MODULE_ID)
    .table("votes")
    .put(row as unknown as ModuleRow);
  // A member from elsewhere (a state legislator or member of Congress whose
  // seat doesn't cover the town, a person or not) is on the record above; the
  // roll call's own story carries the count, so their vote is not a separate
  // story in every town.
  if (
    !api.state.people.has(vote.personId) ||
    !votesAreTownNews(api, vote.personId)
  )
    return row;
  api.emit({
    id: `vote-recorded:${row.id}`,
    date: row.date,
    kind: "vote-recorded",
    personIds: [vote.personId],
    placeId: [...(api.state as CoreState).visiblePlaceIds][0] ?? "",
    source: {
      tag: "SOURCED",
      citation: `${vote.body} vote on ${vote.measureId}`,
      asOf: row.date,
    },
    publicRecord: true,
    facts: {
      billId: vote.billId,
      measureId: vote.measureId,
      question: vote.stance.question,
      position: String(vote.stance.position),
    },
  });
  return row;
}

export function votesOf(
  api: CoreAPI,
  personId: string,
): readonly VoteRecordRow[] {
  if (!api.state.modules.has(RECORD_MODULE_ID)) return [];
  return (
    api
      .moduleState(RECORD_MODULE_ID)
      .table("votes")
      .query("byPerson", [personId]) as unknown as VoteRecordRow[]
  )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** How many votes the record holds for a person: the cheap check a reader keeps its own copy of their votes by. */
export function voteCountOf(api: CoreAPI, personId: string): number {
  if (!api.state.modules.has(RECORD_MODULE_ID)) return 0;
  return (
    api
      .moduleState(RECORD_MODULE_ID)
      .table("votes")
      .query("byPerson", [personId]) as unknown as VoteRecordRow[]
  ).length;
}

const castCounts = new WeakMap<
  object,
  Map<string, { date: string; rows: number; cast: number }>
>();
registerDerivedCache(castCounts);

/**
 * How many votes `votesCast` returns for a person, read once a day while the
 * record holds the same number of rows for them: a campaign weighing a rival's
 * record asks for the count every day and needs no list.
 */
export function votesCastCountOf(api: CoreAPI, personId: string): number {
  const rows = voteCountOf(api, personId);
  const held = castCounts.get(api.state) ?? new Map();
  castCounts.set(api.state, held);
  const kept = held.get(personId);
  if (kept && kept.date === api.state.date && kept.rows === rows)
    return kept.cast;
  const cast = votesCast(api.state as CoreState, personId).length;
  held.set(personId, { date: api.state.date, rows, cast });
  return cast;
}

/** A person's latest vote on one question (by date, then id), in one pass over their record. */
export function lastVoteOn(
  api: CoreAPI,
  personId: string,
  question: string,
  /** A measure whose own votes are not a past vote on the question (the bill being weighed). */
  exceptBillId?: string,
): VoteRecordRow | undefined {
  if (!api.state.modules.has(RECORD_MODULE_ID)) return undefined;
  let last: VoteRecordRow | undefined;
  for (const vote of api
    .moduleState(RECORD_MODULE_ID)
    .table("votes")
    .query("byPersonQuestion", [
      personId,
      question,
    ]) as unknown as VoteRecordRow[]) {
    if (vote.billId === exceptBillId) continue;
    if (
      !last ||
      vote.date.localeCompare(last.date) > 0 ||
      (vote.date === last.date && vote.id.localeCompare(last.id) > 0)
    )
      last = vote;
  }
  return last;
}

/** Each promise an officeholder made, and whether their votes since kept it. */
export function promisesOf(
  api: CoreAPI,
  personId: string,
): readonly PromiseStatus[] {
  const promises = api.state.modules.has(CAMPAIGNS_MODULE_ID)
    ? (api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("promises")
        .query("byCandidate", [personId]) as unknown as PromiseRow[])
    : [];
  const votes = votesOf(api, personId);
  return promises.map((promise) => {
    const later = votes.filter(
      (v) =>
        v.date >= promise.date && v.stance.question === promise.stance.question,
    );
    const last = later[later.length - 1];
    if (!last) return { promise, status: "open", voteId: null };
    return {
      promise,
      status:
        Math.sign(last.stance.position) === Math.sign(promise.stance.position)
          ? "kept"
          : "broken",
      voteId: last.id,
    };
  });
}

/**
 * How one voter weighs an officeholder's record, if they know the
 * officeholder: each vote by how far it goes their own way on its question
 * (their own stance times the vote's position: a vote they'd have cast counts
 * for, one against their view counts against, and a question they hold no
 * view on barely counts); each promise they heard and agreed with, kept or
 * broken. The record is an average, not a sum: a long record weighs more
 * than a short one only by how much more the voter has to go on, leveling
 * off (`recordFamiliarityItems`), so it stays within the size of a voter's
 * other reasons. Each item's share of the total is kept as a reason.
 */
export function recordAppeal(
  api: CoreAPI,
  voter: Readonly<PersonState>,
  officeholderId: string,
  lean: number,
  knows: boolean,
  /** An ad or news story that puts the public record in front of them, promises included. */
  shown = false,
): { readonly total: number; readonly reasons: readonly RecordReason[] } {
  if (!knows) return { total: 0, reasons: [] };
  const votes = votesOf(api, officeholderId);
  const promises = promisesOf(api, officeholderId).filter((status) => {
    if (status.status === "open") return false;
    // A promise only counts with a voter who heard it made.
    if (!shown && !api.knows(voter.id, status.promise.id)) return false;
    const own = viewOn(api, voter.id, status.promise.stance.question, lean);
    return (
      Math.sign(own) === Math.sign(status.promise.stance.position) && own !== 0
    );
  });
  if (!votes.length && !promises.length) return { total: 0, reasons: [] };
  // Each vote's share: the average over the votes, by how much the record
  // gives the voter to go on. A promise they heard made and saw kept or
  // broken they know in full: promises average among themselves.
  const voteShare =
    1 / (votes.length + campaignParameter("recordFamiliarityItems"));
  const promiseShare = 1 / Math.max(1, promises.length);
  const weight = campaignParameter("recordVoteWeight");
  const reasons: RecordReason[] = [];
  for (const vote of votes)
    reasons.push({
      kind: "vote",
      itemId: vote.id,
      question: vote.stance.question,
      effect:
        weight *
        voteShare *
        viewOn(api, voter.id, vote.stance.question, lean) *
        vote.stance.position,
    });
  for (const status of promises)
    reasons.push({
      kind: status.status === "kept" ? "kept-promise" : "broken-promise",
      itemId: status.promise.id,
      question: status.promise.stance.question,
      effect:
        promiseShare *
        campaignParameter(
          status.status === "kept"
            ? "keptPromiseWeight"
            : "brokenPromiseWeight",
        ),
    });
  return { total: reasons.reduce((sum, r) => sum + r.effect, 0), reasons };
}

export { coreAPI };
