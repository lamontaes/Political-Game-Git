import { drawing, townArt } from "./placement";
import { coreAPI } from "../core2/state";
import {
  ballotOf,
  candidateIdentity,
  placesOf,
  racesOf,
  raceVotes,
  resultOf,
  type ResultRow,
  worldRacesOpen,
} from "../core2/modules/voting";
import {
  atLargeGroup,
  type ContestRow,
  type FilingRow,
  contestOf,
  filingsInContest,
} from "../core2/modules/elections";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import { historyOf } from "../core2/past";
import { corePlaceStateIdentities } from "../core2/place-lookup";
import { backdropFor, peopleHere } from "./scene";
import { hasBackdrop } from "./backdrop-places";
import { districtWords, raceTitle } from "./race-words";
import scenePlaces from "./data/scene-places.json" with { type: "json" };
import controls from "./data/controls.json" with { type: "json" };

const ELECTIONS = "core2-elections-v1";

/** A candidate's name from the records: a resident, an official's term, or a drawn challenger. */
function candidateName(api: CoreAPI, id: string): string {
  const who = candidateIdentity(api, id);
  return who ? `${who.givenName} ${who.familyName}` : id;
}

/**
 * A counted place as the player reads it. The electorate engine keys a
 * district's place by its seat or district code (`seat:US-NV:upper:014:0`,
 * `NV-02`) and a state's by its postal code; the screen says "District 14"
 * (controls) or the state's name. Counties keep their own names.
 */
export function placeWords(
  placeId: string,
  name: string,
  district: string | null,
): string {
  const stateName = (usps: string) =>
    corePlaceStateIdentities().find(
      (row) => row.jurisdictionKey === `US-${usps}`,
    )?.name ?? usps;
  if (placeId.startsWith("legislative:") || placeId.startsWith("district:")) {
    // The race's district in words (race-words.ts); a seat elected at large
    // (`ND-00`) is the whole state.
    const code =
      district ?? (placeId.startsWith("district:") ? name.slice(3) : null);
    if (code === null) return name;
    return districtWords(code) ?? stateName(name.slice(0, 2));
  }
  if (placeId.startsWith("state:")) return stateName(name);
  return name;
}

/** An exit-poll answer that names nobody: a blank ballot or a refusal, worded by controls. */
const EXIT_POLL_WORDS: Readonly<Record<string, string>> = {
  "left-blank": controls.results.leftBlank,
  declined: controls.results.declined,
};

type SeatCount = Pick<
  ResultRow,
  "winnerId" | "winnerCandidateId" | "recountId" | "certifiedOn"
>;

/** The count assigns seats, including a tie settled by local law. A missing
 * decision at the cutoff or an open recount holds the call for the group.
 * Keys on the tally can be ballot aliases for the people actually seated. */
export function settledSeats(
  counts: readonly (SeatCount | null)[],
  totals: ResultRow["totals"],
) {
  const winners = new Map<string, string>();
  for (const row of counts) {
    if (!row || (row.recountId && !row.certifiedOn)) return null;
    if (!row.winnerId) continue;
    const key = row.winnerCandidateId ?? row.winnerId;
    if (!(key in totals) || winners.has(key)) return null;
    winners.set(key, row.winnerId);
  }
  // An unopposed single-seat candidate can be returned without a poll.
  // At large, a seat with no candidate receiving votes can stay vacant.
  const votes = Object.values(totals);
  const eligible =
    counts.length === 1 && votes.length === 1
      ? 1
      : votes.filter((n) => n > 0).length;
  const needed = Math.min(counts.length, eligible);
  if (
    !needed ||
    winners.size !== needed ||
    new Set(winners.values()).size !== needed
  )
    return null;
  return winners;
}

/**
 * In a race for several seats, the seats whose own count is final, by ballot
 * key. A recount on one seat leaves the others decided.
 */
export function declaredSeats(
  counts: readonly (SeatCount | null)[],
  totals: ResultRow["totals"],
) {
  const winners = new Map<string, string>();
  for (const row of counts) {
    if (!row?.winnerId || (row.recountId && !row.certifiedOn)) continue;
    const key = row.winnerCandidateId ?? row.winnerId;
    if (key in totals) winners.set(key, row.winnerId);
  }
  return winners;
}

/**
 * Election night: every race held so far, newest night first and, within a
 * night, the player's own race first, then the races on their ballot, and
 * whether they won it.
 */
export function electionResults(core: CoreState, playerId: string) {
  const api = coreAPI(core);
  if (!core.modules.has(ELECTIONS)) return [];
  const contests = racesCounted(core)
    .filter((row) => row.electionDate <= core.date)
    .sort((a, b) => b.electionDate.localeCompare(a.electionDate));
  const out = [];
  for (const contest of contests) {
    const result = resultOf(api, contest.id);
    if (!result) continue;
    const filings = filingsInContest(
      api,
      contest.id,
    ) as unknown as (FilingRow & {
      party?: string | null;
    })[];
    const party = new Map(
      filings.map((row) => [row.personId, row.party ?? null]),
    );
    const name = (id: string) => candidateName(api, id);
    const ballot = ballotOf(api, contest.id, playerId);
    const ran = playerId in result.totals;
    const group = atLargeGroup(api, contest);
    const seated = settledSeats(
      group.map((seat) => resultOf(api, seat.id)),
      result.totals,
    );
    const won = seated ? [...seated.values()].includes(playerId) : null;
    out.push({
      contestId: contest.id,
      title: raceTitle(contest.title, contest.district),
      date: contest.electionDate,
      /** The seat's district, for wording the places counted in it. */
      district: contest.district ?? null,
      /** The player ran in it, and whether they won. */
      mine: ran ? { won } : null,
      seats: group.length,
      settled: seated !== null,
      candidates: Object.entries(result.totals)
        .map(([id, votes]) => ({
          id,
          name: name(id),
          party: party.get(id) ?? null,
          votes,
          named: result.namedVotes[id] ?? 0,
        }))
        .sort((a, b) => b.votes - a.votes),
      /** One name on the ballot: nobody ran against them. */
      unopposed: Object.keys(result.totals).length === 1,
      winner: seated && result.winnerId ? name(result.winnerId) : null,
      /** Everyone the count seated in the race, most votes first. */
      winners: Object.entries(result.totals)
        .filter(([id]) => seated?.has(id))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([id]) => ({ id: seated!.get(id)!, name: name(id) })),
      takesOffice: seated ? result.takesOffice : null,
      /** Every ballot cast in the race: the town's and the rest of its electorate's. */
      electorate: result.electorate,
      /** Where the race was won: each place's leader, with the votes cast there. */
      places: placesOf(api, contest.id)
        .map((place) => {
          const leader = Object.entries(place.votes).sort(
            (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
          )[0];
          return {
            id: place.placeId,
            name: placeWords(place.placeId, place.name, contest.district),
            cast: place.cast,
            leader: leader && leader[1] > 0 ? name(leader[0]) : null,
          };
        })
        .sort((a, b) => b.cast - a.cast || a.id.localeCompare(b.id)),
      exitPoll: Object.fromEntries(
        Object.entries(result.exitPoll).map(([id, n]) => [
          id.startsWith("official:") || core.people.has(id)
            ? name(id)
            : (EXIT_POLL_WORDS[id] ?? id),
          n,
        ]),
      ),
      ballot: ballot && {
        voted: ballot.voted,
        choice: ballot.choice ? name(ballot.choice) : null,
        // At large: everyone the player's ballot picked, in order.
        choices: (ballot.choices ?? (ballot.choice ? [ballot.choice] : [])).map(
          (id) => name(id),
        ),
        turnoutReasons: ballot.turnoutReasons,
      },
    });
  }
  // Within a night: the player's race, then their ballot's, then the rest,
  // each in the records' order (the sort is stable).
  const rank = (race: { mine: unknown; ballot: unknown }) =>
    race.mine ? 0 : race.ballot ? 1 : 2;
  return out.sort((a, b) => b.date.localeCompare(a.date) || rank(a) - rank(b));
}

/** The record kind of a count that settled a race (src/core2/modules/voting.ts). */
const ELECTION_RESULT = "election-result";

/**
 * The races counted so far, by each count's public record as the one history
 * reader tells it (the nation's, or a person's: the counts that named them),
 * in the order the log kept them, each race once.
 */
function racesCounted(core: CoreState, personId?: string): ContestRow[] {
  const out = new Map<string, ContestRow>();
  for (const event of historyOf(
    core,
    personId ? { person: personId as PersonId } : { nation: true },
    { kinds: [ELECTION_RESULT], from: "played" },
  )) {
    const id = event.facts?.contestId;
    const contest = id
      ? (contestOf(coreAPI(core), id) as unknown as ContestRow | undefined)
      : undefined;
    if (contest && !out.has(contest.id)) out.set(contest.id, contest);
  }
  return [...out.values()];
}

/**
 * The newest race the person ran in that has a result: its seat, whether they
 * won, each side's votes and the public result record every screen cites.
 */
export function ownRace(core: CoreState, personId: string) {
  const api = coreAPI(core);
  if (!core.modules.has(ELECTIONS)) return null;
  let newest:
    | { contest: ContestRow; result: NonNullable<ReturnType<typeof resultOf>> }
    | undefined;
  // The counts that named them, as their own history tells them: a count names
  // everyone who filed for its seat (src/core2/modules/voting.ts).
  for (const contest of racesCounted(core, personId)) {
    const result = resultOf(api, contest.id);
    if (!contest || !result || !(personId in result.totals)) continue;
    if (!newest || contest.electionDate > newest.contest.electionDate)
      newest = { contest, result };
  }
  if (!newest) return null;
  // One race, one result: in an at-large race the player won if the count
  // seated them in any of the race's seats, not only the one they filed for.
  const seats = atLargeGroup(api, newest.contest).map((row) => ({
    contest: row,
    result: resultOf(api, row.id),
  }));
  if (
    !settledSeats(
      seats.map((s) => s.result),
      newest.result.totals,
    )
  )
    return null;
  const seated = seats.find((seat) => seat.result?.winnerId === personId);
  const { contest, result } =
    seated && seated.result
      ? { contest: seated.contest, result: seated.result }
      : newest;
  const won = !!seated;
  const winners = new Set(seats.map((seat) => seat.result?.winnerId));
  // Who they ran against: the top finisher when they lost; when they won,
  // the first of those who missed the cut (the other winners were seated).
  const rival = Object.entries(result.totals)
    .filter(([id]) => id !== personId && (!won || !winners.has(id)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {
    contestId: contest.id,
    seatId: contest.seatId,
    level: contest.level,
    title: contest.title,
    date: contest.electionDate,
    won,
    votes: result.totals[personId]!,
    rival: rival
      ? { id: rival[0], name: candidateName(api, rival[0]), votes: rival[1] }
      : null,
    recordId: `election-result:${contest.id}`,
  };
}

/**
 * The governor races the world held on the newest election night so far,
 * every state's by its race record and its count's result: the party that
 * won, each party's votes and the margin. Empty before any governor race has been counted.
 */
export function governorRacesTonight(core: CoreState) {
  const api = coreAPI(core);
  if (!worldRacesOpen(api)) return [];
  const held = racesOf(api).filter(
    (race) =>
      race.office === "governor" &&
      race.date <= core.date &&
      race.votes !== undefined,
  );
  const night = held.reduce(
    (last, race) => (race.date > last ? race.date : last),
    "",
  );
  const names = new Map(
    corePlaceStateIdentities().map((row) => [row.jurisdictionKey, row.name]),
  );
  return held
    .filter((race) => race.date === night)
    .map((race) => {
      const stateKey = race.seatId.split(":")[1] ?? "";
      const { republican, democratic } = raceVotes(api, race);
      const cast = republican + democratic;
      return {
        id: race.id,
        stateKey,
        state: names.get(stateKey) ?? stateKey,
        date: race.date,
        winnerParty: race.winnerParty,
        republican,
        democratic,
        marginPoints: cast
          ? (100 * Math.abs(republican - democratic)) / cast
          : 0,
      };
    })
    .sort((a, b) => a.state.localeCompare(b.state));
}

/**
 * Election night's picture: the returns party if you ran in the newest
 * election, with your household, or the polling place if you voted in it.
 */
export function resultsScene(core: CoreState, playerId: string) {
  const races = electionResults(core, playerId);
  const newest = races.filter((race) => race.date === races[0]?.date);
  const ran = newest.some((race) => race.mine);
  const voted = newest.some((race) => race.ballot?.voted);
  if (!ran && !voted) return null;
  const place = ran
    ? scenePlaces.electionNight.ran
    : scenePlaces.electionNight.voted;
  if (!hasBackdrop(place)) return null;
  const player = core.people.get(playerId)!;
  const ids = ran
    ? [
        playerId,
        ...(core.households.get(player.householdId)?.memberIds ?? []).filter(
          (id) => id !== playerId && core.people.get(id)?.alive,
        ),
      ]
    : [playerId];
  const cast = ids.map((id) => {
    const row = core.people.get(id)!;
    return {
      id,
      name: `${row.givenName} ${row.familyName}`,
      reason: id === playerId ? ("you" as const) : ("household" as const),
    };
  });
  const ownRace = newest.find((race) => race.mine);
  const level = ownRace
    ? contestOf(coreAPI(core), ownRace.contestId)?.level
    : undefined;
  const town = townArt(core);
  // The count is at night, wherever the player watches it.
  const backdrop =
    ran && place === "election-night-venue" && level
      ? ((level === "state" || level === "federal" || town.metro
          ? drawing("Count-Hall")
          : town.small
            ? drawing("Returns")
            : undefined) ?? backdropFor(core, place, 22 * 60))
      : backdropFor(core, place, 22 * 60);
  return {
    place,
    backdrop,
    people: peopleHere(core, backdrop.file, cast).people,
  };
}
