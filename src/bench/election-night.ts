/**
 * Election day and night as the player lives them (owner, Oct 26, 2026:
 * "about five minutes of scenes"). On election morning a candidate's
 * volunteer comes by to canvass, and the day asks whether the player goes to
 * vote: going opens the ballot at the polling place, staying home casts
 * nothing (the engine never votes for the player). That night the returns
 * come in place by place from the count's own records, smallest place first,
 * as a small place's tally is done first, until the race is called. The
 * screen shows the count's numbers and names as record data.
 */
import type { PollingVisit } from "../director/polling-place";
import {
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  atLargeGroup,
  contestOf,
  filingsOfPerson,
  type ContestRow,
  type FilingRow,
} from "../core2/modules/elections";
import { lawChain } from "../core2/modules/laws";
import {
  pollingPlaceOf,
  resultOf,
  recountOf,
  returnsOf,
} from "../core2/modules/voting";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import type { EntityId } from "../core2/kernel/brands";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import type { Director } from "../director/ledger";
import controls from "./data/controls.json" with { type: "json" };
import { faceOf } from "./scene";
import { nameList } from "./race-words";
import {
  electionResults,
  governorRacesTonight,
  placeWords,
  resultsScene,
  settledSeats,
  declaredSeats,
} from "./results";

/** A row of the night's page: what it is, and the record's value. */
interface Row {
  label: string;
  value: string;
}

const count = (n: number) => n.toLocaleString("en-US");

function townName(api: CoreAPI): string | null {
  const town = corePlaceByJurisdictionId(lawChain(api).townPlaceId as EntityId);
  return town ? (town.formalName ?? town.displayName.split(",")[0]!) : null;
}

/** The player's own filing on a ballot that day, if they are a candidate. */
function ownFiling(
  api: CoreAPI,
  personId: string,
  date: string,
): { filing: FilingRow; contest: ContestRow } | null {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return null;
  for (const filing of filingsOfPerson(api, personId)) {
    if (filing.status !== "on-ballot") continue;
    const contest = contestOf(api, filing.contestId);
    if (contest?.electionDate === date) return { filing, contest };
  }
  return null;
}

/** Whether the person is a candidate on the ballot on that date. */
export function onBallotOn(
  core: CoreState,
  personId: string,
  date: string,
): boolean {
  return ownFiling(coreAPI(core), personId, date) !== null;
}

/**
 * Who comes by to canvass: the campaign's first volunteer or staffer, in the
 * order they signed on, who is alive and in town. None, and the candidate
 * goes alone.
 */
function canvasser(api: CoreAPI, filingId: string, personId: string) {
  const row = (api.state.modules.has(CAMPAIGNS_MODULE_ID)
    ? api.moduleState(CAMPAIGNS_MODULE_ID).table("campaigns").get(filingId)
    : undefined) as unknown as CampaignRow | undefined;
  const town = lawChain(api).townPlaceId;
  return (
    [...(row?.staffIds ?? []), ...(row?.volunteerIds ?? [])].find((id) => {
      const person = api.state.people.get(id as EntityId);
      return id !== personId && person?.alive && person.placeId === town;
    }) ?? null
  );
}

/**
 * Election morning: where the day is spent, and whether the player, as a
 * candidate, can canvass before going (or not going) to vote.
 */
export function electionDay(
  core: CoreState,
  personId: string,
  visit: PollingVisit | null,
  canvassed: boolean,
  awayDate?: string,
) {
  const api = coreAPI(core);
  const date = visit?.record.electionDate ?? awayDate ?? "";
  const own = ownFiling(api, personId, date);
  // Where the voter votes, from the voting engine's polling place record: the
  // building (the town government's own).
  const polls = visit?.pollingPlaceId
    ? pollingPlaceOf(api, personId, date)
    : null;
  const building = polls?.buildingId
    ? core.organizations.get(polls.buildingId as EntityId)
    : undefined;
  const helper = own ? canvasser(api, own.filing.id, personId) : null;
  return {
    date,
    /** Where the day is spent: the polling building where the player votes, else the town. */
    where: building?.name ?? townName(api) ?? null,
    canvass:
      own && !canvassed ? { filingId: own.filing.id, helperId: helper } : null,
    // No polling visit: someone who lives outside the town the count reads (an
    // eviction, a move) has no ballot here, so the day offers no vote and goes on to the
    // count (owner, Nov 9: "It just shouldn't let you do it if you can't vote.").
    away: !visit,
  };
}

/** What the canvass came to: the doors knocked and the people who answered. */
export function canvassedRows(result: {
  doorsKnocked: number;
  reached: number;
}): Row[] {
  return [
    {
      label: controls.electionDay.doors,
      value: count(result.doorsKnocked),
    },
    { label: controls.electionDay.talked, value: count(result.reached) },
  ];
}

/**
 * Election night for the player: the newest night's race they ran in, else
 * the first race on their ballot, its returns place by place, and the call.
 * Null when the newest night is not theirs (they neither ran nor voted).
 */
export function electionNight(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const races = electionResults(core, personId);
  const night = races.filter((race) => race.date === races[0]?.date);
  type Race = (typeof night)[number];
  const group = (r: Race) => {
    const contest = contestOf(api, r.contestId);
    return contest
      ? atLargeGroup(api, contest).map((seat) => seat.id)
      : [r.contestId];
  };
  const key = (r: Race) => group(r)[0] ?? r.contestId;
  let race =
    night.find((row) => row.mine) ??
    night.find((row) => row.ballot?.voted) ??
    null;
  // At large, the totals include every candidate on every seat. Only the
  // seat whose result names this person carries their victory or loss.
  // Keep the shared returns if the count has no personal result yet.
  if (race?.mine && race.seats > 1) {
    const record = (id: string) => core.durableLog.get(`election-result:${id}`);
    const group = record(race.contestId)?.facts?.race;
    if (group) {
      const personal = night.find((row) => {
        if (!row.mine) return false;
        const result = record(row.contestId);
        return (
          result?.facts?.race === group &&
          result.personIds.includes(personId as PersonId)
        );
      });
      if (personal) race = personal;
    }
  }
  if (!race) return null;
  // Election night is the night of the count and the day after: a night counted earlier is the
  // record's, not news, so no reload or restart reopens it weeks later.
  if (addDays(makeIsoDate(race.date), 1) < core.date) return null;
  const result = resultOf(api, race.contestId);
  if (!result) return null;
  const recordId = `election-result:${race.contestId}`;
  // Reuse the 135 group decision and keep the ballot key separate from the person.
  const outcome = (r: Race) => {
    const current = resultOf(api, r.contestId);
    const seated =
      r.settled && current
        ? settledSeats(
            group(r).map((id) => resultOf(api, id)),
            current.totals,
          )
        : null;
    const declared =
      !seated && current && r.seats > 1
        ? declaredSeats(
            group(r).map((id) => resultOf(api, id)),
            current.totals,
          )
        : null;
    const winner = seated ?? declared;
    const cut = r.candidates[r.seats - 1]?.votes ?? 0;
    const tied = !seated && cut > 0 && r.candidates[r.seats]?.votes === cut;
    const by =
      r.seats === 1 && r.candidates.length > 1
        ? r.candidates[0]!.votes - r.candidates[1]!.votes
        : 0;
    return r.candidates.map(({ id, name, votes }) => {
      const person = winner?.get(id) ?? id;
      const cardId = core.people.has(person)
        ? person
        : core.people.has(id)
          ? id
          : null;
      return {
        id,
        name,
        votes,
        cardId,
        face: cardId ? faceOf(core, cardId, "") : null,
        won: winner?.has(id) || undefined,
        // The player's own name, marked where a long list could hide it.
        mine: (r.seats > 1 && person === personId) || undefined,
        by: seated?.has(id) && by > 0 ? by : undefined,
        tied: (tied && votes === cut) || undefined,
      };
    });
  };
  const final = outcome(race);
  const reach = (r: Race) => {
    const level = contestOf(api, r.contestId)?.level;
    return level === "federal"
      ? 3
      : level === "state"
        ? 2
        : level === "county"
          ? 1
          : 0;
  };
  const order = [...race.candidates].sort(
    (a, b) =>
      Number(b.id === personId) - Number(a.id === personId) ||
      a.name.localeCompare(b.name),
  );
  const reports = race.unopposed
    ? []
    : (returnsOf(api, race.contestId)?.reports ?? []);
  // A municipal roll can count the remaining residents in its own place record.
  const rest = reports.find(
    (p) => p.placeId === "town:" + lawChain(api).townPlaceId + ":rest",
  );
  const places = reports
    .filter((p) => p !== rest && p.cast > 0)
    .map((row) => ({
      name: placeWords(row.placeId, row.name, race.district),
      cast: row.cast,
      votes: row.votes,
    }));
  // Merge the town's three components once. Turnout is ballots, not marks.
  const town = townName(api);
  const local = result.namedTurnout + result.countedTurnout + (rest?.cast ?? 0);
  if (!race.unopposed && town && local > 0)
    places.push({
      name: town,
      cast: local,
      votes: Object.fromEntries(
        order.map(({ id }) => [
          id,
          (result.namedVotes[id] ?? 0) +
            (result.countedVotes[id] ?? 0) +
            (rest?.votes[id] ?? 0),
        ]),
      ),
    });
  // If old per-place records have gone, give only the retained count.
  if (
    places.reduce((s, p) => s + p.cast, 0) !== race.electorate ||
    order.some(
      ({ id, votes }) =>
        places.reduce((s, p) => s + (p.votes[id] ?? 0), 0) !== votes,
    )
  )
    places.length = 0;
  const running: Record<string, number> = {};
  const steps: {
    rows: Row[];
    lines: never[];
    in: number;
    totals: {
      id: string;
      name: string;
      votes: number;
      won?: boolean;
      by?: number;
      tied?: boolean;
      ahead?: number;
    }[];
    places: typeof places;
    waiting: string[];
  }[] = [];
  const stride = Math.min(7, Math.max(1, Math.ceil(places.length / 7)));
  for (let at = 0, before = 0; ;) {
    const totals = order.map(({ id, name }) => ({
      id,
      name,
      votes: running[id] ?? 0,
    }));
    const ranked = [...totals].sort((a, b) => b.votes - a.votes);
    const lead = ranked[0],
      by = (lead?.votes ?? 0) - (ranked[1]?.votes ?? 0);
    steps.push({
      rows: [],
      lines: [],
      in: at,
      totals: totals.map((row) =>
        row === lead && by > 0 ? { ...row, ahead: by } : row,
      ),
      places: places.slice(places.length <= 7 ? 0 : before, at),
      waiting: places.length <= 7 ? places.slice(at).map((p) => p.name) : [],
    });
    if (at === places.length) break;
    const end = Math.min(at + stride, places.length);
    for (const p of places.slice(at, end))
      for (const { id } of order)
        running[id] = (running[id] ?? 0) + (p.votes[id] ?? 0);
    before = at;
    at = end;
  }
  // The call: the count's own totals, every ballot in the race.
  const called: Row[] = [];
  if (race.settled && race.winners.length) {
    if (race.seats > 1)
      called.push({
        label: controls.localRaces.seats,
        value: count(race.seats),
      });
    called.push({
      label: controls.results.won,
      value: nameList(race.winners.map((row) => row.name)),
    });
    if (race.mine)
      called.push({
        label: controls.results.yourRace,
        value: race.mine.won ? controls.results.won : controls.results.lost,
      });
  }
  // While a seat is being recounted, the player's own result is read from the
  // records: a decided seat is theirs, or every seat has its count and no open
  // recount names them.
  if (!race.settled && race.mine && race.seats > 1) {
    const own = final.find((row) => row.mine);
    const ids = group(race);
    const out =
      own &&
      ids.every((id) => {
        const count = resultOf(api, id);
        if (!count) return false;
        if (!count.recountId || count.certifiedOn) return true;
        const recount = recountOf(api, id);
        return (
          recount !== null &&
          recount.leaderId !== own.id &&
          recount.trailingId !== own.id
        );
      });
    if (own?.won || out) {
      called.push({
        label: controls.localRaces.seats,
        value: count(race.seats),
      });
      called.push({
        label: controls.results.yourRace,
        value: own.won ? controls.results.won : controls.results.lost,
      });
    }
  }
  // Around the country: the other states' governor races that night.
  const nation = governorRacesTonight(core).filter(
    (row) => row.date === race.date,
  );
  steps.push({
    rows: called,
    lines: [],
    in: places.length,
    places: [],
    waiting: [],
    totals: final.map(({ id, name, votes, won, by, tied, mine }) => ({
      id,
      name,
      votes,
      ...(mine ? { mine } : {}),
      ...(won ? { won } : {}),
      ...(by ? { by } : {}),
      ...(tied ? { tied } : {}),
    })),
  });
  const unique = new Map(night.map((r) => [key(r), r] as const));
  unique.delete(key(race));
  return {
    contestId: race.contestId,
    recordId,
    title: race.title,
    date: race.date,
    mine: race.mine,
    settled: race.settled,
    seats: race.seats,
    steps,
    places: places.length,
    voted: race.electorate,
    people: Object.fromEntries(
      final.map(({ id, name, face, cardId }) => [id, { name, face, cardId }]),
    ),
    // The town's own races first, as the night was drawn, then the county's,
    // the state's and the country's. A race nobody stood in is not a race.
    others: [...unique.values()]
      .filter((r) => r.candidates.length > 0)
      .sort((a, b) => reach(a) - reach(b))
      .map((r) => ({
        title: r.title,
        settled: r.settled,
        candidates: outcome(r),
      })),
    nation: {
      races: nation.map((row) => ({
        state: row.state,
        winnerParty: row.winnerParty,
        // Whole points, as a night's returns are read; a race closer than
        // one point keeps its tenth so it never reads "by 0 points".
        marginPoints:
          row.marginPoints < 1
            ? Math.round(row.marginPoints * 10) / 10
            : Math.round(row.marginPoints),
      })),
    },
    scene: resultsScene(core, personId),
  };
}

/**
 * The director's scene of a person's own result (the concession call, the
 * victory) for the race's result record, staged the night of the count once
 * the returns close (Lane 3, `words-venue-speeches-delivered`): the moment
 * the result record caused, with a scene bound to it. Null when the director
 * staged none.
 */
export function resultMomentOf(
  director: Director,
  personId: string,
  recordId: string,
): string | null {
  const book = director.ledger.people.get(personId as PersonId);
  return (
    book?.schedule.find(
      (row) =>
        row.outcome.startsWith("scene") &&
        row.bindings.length > 0 &&
        (row.momentId.includes(recordId) ||
          book.momentsById.get(row.momentId)?.causeId === recordId),
    )?.momentId ?? null
  );
}
