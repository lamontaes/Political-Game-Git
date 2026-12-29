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
  contestOf,
  filingsOfPerson,
  type ContestRow,
  type FilingRow,
} from "../core2/modules/elections";
import { lawChain } from "../core2/modules/laws";
import { pollingPlaceOf, resultOf, returnsOf } from "../core2/modules/voting";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import type { EntityId } from "../core2/kernel/brands";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import type { Director } from "../director/ledger";
import controls from "./data/controls.json" with { type: "json" };
import { nameList } from "./race-words";
import {
  electionResults,
  governorRacesTonight,
  placeWords,
  resultsScene,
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
  const names = new Map(race.candidates.map((row) => [row.id, row.name]));
  const steps: {
    /** The place that just reported, on the count's own steps. */
    place?: string;
    rows: Row[];
    totals: { name: string; votes: number }[];
  }[] = [];
  // The places report in the order the count kept: smallest first.
  const places = (returnsOf(api, race.contestId)?.reports ?? []).filter(
    (row) => row.cast > 0 && Object.values(row.votes).some((n) => n > 0),
  );
  const board = (running: Readonly<Record<string, number>>) =>
    race.candidates
      .map((row) => ({
        name: row.name,
        votes: running[row.id] ?? 0,
      }))
      .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  steps.push({ rows: [], totals: board({}) });
  if (!race.unopposed)
    for (const row of places)
      steps.push({
        place: placeWords(row.placeId, row.name, race.district),
        rows: Object.entries(row.votes)
          .filter(([id]) => names.has(id))
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .map(([id, votes]) => ({
            label: names.get(id)!,
            value: count(votes),
          })),
        totals: board(row.running),
      });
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
  // Around the country: the other states' governor races that night.
  const nation = governorRacesTonight(core).filter(
    (row) => row.date === race.date,
  );
  steps.push({
    rows: called,
    totals: race.candidates.map((row) => ({
      name: row.name,
      votes: row.votes,
    })),
  });
  return {
    contestId: race.contestId,
    recordId,
    title: race.title,
    date: race.date,
    mine: race.mine,
    settled: race.settled,
    steps,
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
