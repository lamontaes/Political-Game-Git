/**
 * Election day at the polls (owner, Oct 14, 2026): election day is a scene,
 * and the ballot is the scene's choice. Going is the player's choice (owner,
 * Oct 26): on the eve of an election the day offers the polls, and a voter
 * who goes marks a ballot there, one who stays home casts none.
 *
 * The one polling-place path (engine map line 25): at the close of the eve,
 * the director stages the polls for each watched person the voting engine
 * counts as a voter the next day (`mayVoteOn`, the count's own rule), as the
 * director's own visit record; the bench reads that record (`stagedPollingVisit`)
 * and builds the ballot from it. The contests on the ballot are the elections
 * engine's, each candidate as the ballot lists them. Marks stay on the visit's
 * record until the voter casts the ballot, through the voting engine's own
 * `castBallot`, so the count when the polls close reads it. The scene filter decides whether the visit is staged:
 * a voter who leaves the polling place out of the scenes that stop their day
 * votes or stays home on their own reasons, like everyone else. Words come
 * from no hand-written bank: the screen shows the ballot's record data and
 * control names.
 */
import { coreAPI } from "../core2/state";
import {
  ELECTIONS_MODULE_ID,
  atLargeGroup,
  ballot,
  contestsOnDate,
  runningMateOf,
  ticketGovernorContest,
  ticketOfficeContest,
  type ContestRow,
} from "../core2/modules/elections";
import {
  VOTING_MODULE_ID,
  castBallot,
  mayVoteOn,
  pollingPlaceOf,
} from "../core2/modules/voting";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import type { IsoDate } from "../core2/kernel/brands";
import type { Ledger, PollingVisitRecord } from "./types";
import pollingData from "./data/polling-place.json" with { type: "json" };

const DATA = pollingData as unknown as {
  situationKey: string;
  place: string;
};

export interface PollingCandidate {
  readonly personId: PersonId;
  readonly name: string;
  /** The party label on the ballot, or null for one running without one. */
  readonly party: string | null;
  readonly filingId: string;
  /** A governor candidate's running mate, on one line of the ballot with them: one mark counts both. */
  readonly runningMate?: { readonly personId: PersonId; readonly name: string };
}

export interface PollingContest {
  /** The race's first contest; an at-large race's other seats are `seatIds`. */
  readonly id: string;
  /**
   * The contests of the race's seats, in seat order (`atLargeGroup`): one for a race that fills one
   * seat. A voter marks up to this many candidates in one race ("vote for three").
   */
  readonly seatIds: readonly string[];
  readonly title: string;
  readonly level: string;
  /** The office elected on the governor's ticket, where this race carries one ("Lieutenant Governor"). */
  readonly ticketTitle?: string;
  readonly candidates: readonly PollingCandidate[];
  readonly sourceRecordIds: readonly string[];
}

/** The visit as the screen plays it: the ballot, who goes along, what is marked. */
export interface PollingVisit {
  /** Check-in is separate from the ballot and survives a replay of the visit. */
  readonly checkIn?: { workerId: PersonId; step: "ask" | "silent" | number };
  readonly record: PollingVisitRecord;
  /** The situation type the scene is (`polling-place`) and the place's picture. */
  readonly situationKey: string;
  readonly place: string;
  readonly contests: readonly PollingContest[];
  /** Household members who may vote too, who go along. */
  readonly withIds: readonly PersonId[];
  /** The voting engine's polling place for the voter's precinct, and who works it that day. */
  readonly pollingPlaceId: string | null;
  readonly pollWorkerIds: readonly PersonId[];
}

const visitId = (personId: PersonId, date: IsoDate) => `${personId}:${date}`;

/** The contests the town votes in on a date, from the elections engine's date index. */
function contestsOn(api: CoreAPI, date: IsoDate): readonly ContestRow[] {
  // A world without the elections engine holds no elections.
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return [];
  // An office elected on the governor's ticket is marked with the governor:
  // it is not a race of its own on the ballot.
  return [...contestsOnDate(api, date)]
    .filter((row) => !ticketGovernorContest(api, row))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * The director's producer for election day (the polling-place type's
 * cause): at the close of the eve of an election, for each watched person
 * the voting engine counts as a voter the next day, the visit to the polls
 * is staged as the director's own record, unless one is kept already or the
 * person left the polling place out of the scenes that stop their day.
 * Reads the elections engine's date index once, and nothing on a day before
 * no election.
 */
export function stagePollingVisits(core: Readonly<CoreState>, ledger: Ledger) {
  const api = coreAPI(core as CoreState);
  const date = addDays(makeIsoDate(core.date), api.parameter("one"));
  const contests = contestsOn(api, date);
  if (!contests.length) return;
  for (const book of ledger.people.values()) {
    const personId = book.personId;
    if (ledger.pollingVisits.has(visitId(personId, date))) continue;
    if (!mayVoteOn(api, personId, date)) continue;
    const filter = ledger.sceneFilters.get(personId);
    if (filter && !filter.allowedKinds.includes(DATA.situationKey)) continue;
    ledger.pollingVisits.set(visitId(personId, date), {
      id: visitId(personId, date),
      personId,
      electionDate: date,
      contestIds: contests.map((row) => row.id),
      marked: {},
      status: "open",
    });
  }
}

function pollingContest(
  core: Readonly<CoreState>,
  api: CoreAPI,
  seats: readonly ContestRow[],
): PollingContest {
  const [contest] = seats as [ContestRow, ...ContestRow[]];
  // At large the seats up together are one race with one field (`atLargeGroup`); a candidate
  // filed in several seats is listed once.
  const filings = [
    ...new Map(
      seats
        .flatMap((seat) => ballot(api, seat.id))
        .map((filing) => [filing.personId, filing] as const),
    ).values(),
  ];
  const ticket = ticketOfficeContest(api, contest);
  const nameOf = (personId: string) => {
    const person = core.people.get(personId);
    return person ? `${person.givenName} ${person.familyName}` : null;
  };
  const mates = filings.flatMap((filing) => {
    const mate = ticket ? runningMateOf(api, filing, ticket) : null;
    return mate ? [mate] : [];
  });
  return {
    id: contest.id,
    seatIds: seats.map((seat) => seat.id),
    title: contest.title,
    level: contest.level,
    ...(ticket ? { ticketTitle: ticket.title } : {}),
    candidates: filings.flatMap((filing) => {
      const name = nameOf(filing.personId);
      const mate = mates.find((m) => m.ticketWith === filing.id);
      const mateName = mate ? nameOf(mate.personId) : null;
      return name
        ? [
            {
              personId: filing.personId,
              name,
              party: filing.party ?? null,
              filingId: filing.id,
              ...(mate && mateName
                ? {
                    runningMate: {
                      personId: mate.personId as PersonId,
                      name: mateName,
                    },
                  }
                : {}),
            },
          ]
        : [];
    }),
    sourceRecordIds: [
      ...seats.map((seat) => seat.id),
      ...filings.map((filing) => filing.id),
      ...(ticket ? [ticket.id, ...mates.map((m) => m.id)] : []),
    ],
  };
}

/** The races on a date's ballot: each at-large body's seats up together are one race (`atLargeGroup`). */
function racesOf(
  api: CoreAPI,
  rows: readonly ContestRow[],
): readonly (readonly ContestRow[])[] {
  const ids = new Set(rows.map((row) => row.id));
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    if (seen.has(row.id)) return [];
    const seats = atLargeGroup(api, row).filter((seat) => ids.has(seat.id));
    for (const seat of seats) seen.add(seat.id);
    return [seats.length ? seats : [row]];
  });
}

/**
 * The visit the director staged for a voter on an election date, as the
 * screen plays it, or null: none staged (no contest that day, the voter may
 * not vote, or they left the polling place out of their scenes) or they have
 * been already. Reads only.
 */
export function stagedPollingVisit(
  core: Readonly<CoreState>,
  ledger: Ledger,
  personId: PersonId,
  date: IsoDate,
): PollingVisit | null {
  const kept = ledger.pollingVisits.get(visitId(personId, date));
  if (!kept || kept.status !== "open") return null;
  const api = coreAPI(core as CoreState);
  const contests = racesOf(
    api,
    contestsOn(api, date).filter((row) => kept.contestIds.includes(row.id)),
  ).map((seats) => pollingContest(core, api, seats));
  if (!contests.length) return null;
  const household = core.households.get(core.people.get(personId)!.householdId);
  const polls = pollingPlaceFields(api, personId, date);
  return {
    record: kept,
    situationKey: DATA.situationKey,
    place: DATA.place,
    contests,
    // A housemate who works that polling place is at work there, not a
    // companion to walk in with: the voting engine's roster decides who works.
    withIds: (household?.memberIds ?? []).filter(
      (id) =>
        id !== personId &&
        mayVoteOn(api, id, date) &&
        !polls.pollWorkerIds.includes(id),
    ),
    ...polls,
  };
}

/** The voting engine's polling place and poll workers, where it keeps them. */
function pollingPlaceFields(api: CoreAPI, personId: PersonId, date: IsoDate) {
  const row = api.state.modules.has(VOTING_MODULE_ID)
    ? pollingPlaceOf(api, personId, date)
    : null;
  return {
    pollingPlaceId: row?.id ?? null,
    pollWorkerIds: (row?.pollWorkers?.ids ?? []).filter(
      (id) => id !== personId,
    ) as PersonId[],
  };
}

/**
 * The voter marks the paper, which counts nothing until the ballot is cast
 * (`castPollingBallot`); only the visit record changes. A marked name picked
 * again comes off. In a race for one seat another name takes its place; in a
 * race for several a name takes the next open place, and one more than the
 * seats is refused.
 */
export function markBallot(
  ledger: Ledger,
  visit: PollingVisit,
  contestId: string,
  candidateId: string,
): PollingVisitRecord {
  const contest = visit.contests.find((row) => row.id === contestId);
  if (!contest) throw new Error("That race isn't on this ballot.");
  if (!contest.candidates.some((row) => row.personId === candidateId))
    throw new Error("That candidate isn't on the ballot for this race.");
  const marked: Record<string, string | null> = { ...visit.record.marked };
  const { seatIds } = contest;
  const held = seatIds.find((id) => marked[id] === candidateId);
  if (held !== undefined) delete marked[held];
  else {
    const [only, ...more] = seatIds;
    const open = more.length ? seatIds.find((id) => !marked[id]) : only;
    if (open === undefined)
      throw new Error("Every place in that race is already marked.");
    marked[open] = candidateId;
  }
  const record: PollingVisitRecord = { ...visit.record, marked };
  ledger.pollingVisits.set(record.id, record);
  return record;
}

/**
 * The voter casts the ballot as marked: every seat of every race goes to the
 * voting engine's own `castBallot`, a place with no name as blank, and the
 * visit is done.
 */
export function castPollingBallot(
  core: CoreState,
  ledger: Ledger,
  visit: PollingVisit,
): PollingVisitRecord {
  const api = coreAPI(core);
  const marked: Record<string, string | null> = { ...visit.record.marked };
  for (const contest of visit.contests)
    for (const seatId of contest.seatIds) {
      const candidateId = marked[seatId] ?? null;
      castBallot(api, visit.record.personId, seatId, candidateId);
      marked[seatId] = candidateId;
    }
  const record: PollingVisitRecord = {
    ...visit.record,
    marked,
    status: "voted",
  };
  ledger.pollingVisits.set(record.id, record);
  return record;
}

/**
 * The voter stays home, or leaves without casting: nothing on the paper is
 * counted. The count casts no vote for the player (voting.ts writes their
 * uncast ballot as not voted).
 */
export function leavePollingPlace(
  ledger: Ledger,
  visit: PollingVisit,
): PollingVisitRecord {
  const record: PollingVisitRecord = { ...visit.record, status: "left" };
  ledger.pollingVisits.set(record.id, record);
  return record;
}
