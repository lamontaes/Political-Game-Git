import type { CoreState } from "../core2/types";
import { coreAPI } from "../core2/state";
import { atLargeGroup, contestOf } from "../core2/modules/elections";
import { officeById, pastElections, townSeats } from "../core2/modules/offices";
import { PAST_RACE_LOST, PRIOR_ELECTION, preStartHistory } from "../core2/past";
import { fullName } from "../english/said-as";
import { ballotOf, placesOf, resultOf } from "../core2/modules/voting";
import { electionResults } from "./results";
import { raceTitle } from "./race-words";
import { officeRoom } from "./government-bodies";
import { hasBackdrop } from "./backdrop-places";
import { backdropFor, faceOf } from "./scene";

export function pastRaces(core: CoreState, playerId: string) {
  const api = coreAPI(core);
  const seats = townSeats(api);
  const home = new Map(seats.map(({ seat }) => [seat.id, seat]));
  const counts = electionResults(core, playerId);
  const covered = new Set<string>();
  const history = seats.flatMap(({ seat, office }) =>
    pastElections(api, seat.id).map((e) => ({
      ...e,
      officeId: office.id,
      district: seat.district,
      seatId: seat.id,
    })),
  );
  const picture = (room: string | null) =>
    room && hasBackdrop(room) ? backdropFor(core, room, 720)?.url : null;
  const played = counts.flatMap((race) => {
    const contest = contestOf(api, race.contestId);
    if (!contest || (!home.has(contest.seatId) && !race.mine && !race.ballot))
      return [];
    const group = atLargeGroup(api, contest);
    if (group[0]?.id !== contest.id) return [];
    for (const seat of group) covered.add(seat.seatId + "@" + race.date);
    const won = new Set(
      group.flatMap((seat) => {
        const result = resultOf(api, seat.id);
        return race.settled && result?.winnerId
          ? [result.winnerCandidateId ?? result.winnerId]
          : [];
      }),
    );
    const names = new Map(
      race.candidates.filter((c) => c.id !== c.name).map((c) => [c.id, c.name]),
    );
    const picked = new Set(
      group.flatMap((seat) => {
        const b = ballotOf(api, seat.id, playerId);
        return b?.voted ? (b.choices ?? (b.choice ? [b.choice] : [])) : [];
      }),
    );
    const room = officeRoom(core, contest.officeId);
    const total = race.candidates.reduce((sum, c) => sum + (c.votes ?? 0), 0);
    const places = new Map(
      placesOf(api, contest.id).map((p) => [p.placeId, p]),
    );
    return [
      {
        key: race.contestId,
        title: race.title,
        place: officeById(api, contest.officeId)?.governmentName ?? null,
        district: contest.district ?? null,
        date: race.date,
        image: picture(room),
        choices: [...picked].flatMap((id) => names.get(id) ?? []),
        candidates: race.candidates
          .filter((c) => c.name !== c.id)
          .map((c) => ({
            id: c.id,
            name: c.name,
            party: c.party,
            votes: c.votes,
            share:
              c.votes == null || !total
                ? null
                : Math.round((c.votes / total) * 100),
            won: won.has(c.id),
            face: room ? faceOf(core, c.id, room) : null,
          })),
        places: race.places.map((p) => ({
          name: p.name,
          cast: p.cast,
          votes: places.get(p.id)?.votes,
        })),
        ballots: race.electorate,
        history: history.filter(
          (e) =>
            group.some((seat) => seat.seatId === e.seatId) &&
            e.date < race.date,
        ),
      },
    ];
  });
  // Races before the game's first day keep who lost, with both counts, where the loser was a
  // person of the town.
  const lost = new Map(
    preStartHistory(core, { kind: PAST_RACE_LOST }).map((row) => [
      String(row.facts.contestId),
      row,
    ]),
  );
  // Opening terms provide a dated winner and party, and a count where the loser is on record.
  const earlier = seats.flatMap(({ seat, office, holder }) => {
    if (!holder?.elected || covered.has(seat.id + "@" + holder.elected.date))
      return [];
    const room = officeRoom(core, office.id);
    const race = lost.get(`${PRIOR_ELECTION}${seat.id}:${holder.elected.date}`);
    const loserId = race?.personIds?.[0];
    const loser = loserId ? core.people.get(loserId) : undefined;
    const votes = race ? Number(race.facts.votes) : undefined;
    const winnerVotes = race ? Number(race.facts.winnerVotes) : undefined;
    return [
      {
        key: JSON.stringify([office.id, seat.district, holder.elected.date]),
        title: raceTitle(office.title, seat.district),
        place: office.governmentName ?? null,
        district: seat.district ?? null,
        date: holder.elected.date,
        image: picture(room),
        choices: [],
        candidates: [
          {
            name: holder.identity.givenName + " " + holder.identity.familyName,
            party: holder.party,
            // The winner's share as the term records it; no count of ballots
            // and nobody else who ran is on record before the game's first day.
            share: Math.round(holder.elected.share * 100),
            ...(winnerVotes === undefined ? {} : { votes: winnerVotes }),
            won: true,
            face: room
              ? faceOf(core, holder.personId ?? holder.id, room)
              : null,
          },
          ...(loser && votes !== undefined && winnerVotes !== undefined
            ? [
                {
                  name: fullName(loser),
                  party: null,
                  share: Math.round((votes / (votes + winnerVotes)) * 100),
                  votes,
                  won: false,
                  face: room ? faceOf(core, loser.id, room) : null,
                },
              ]
            : []),
        ],
        places: [],
        history: history.filter(
          (e) => e.seatId === seat.id && e.date < holder.elected!.date,
        ),
      },
    ];
  });
  const opening = new Map<string, (typeof earlier)[number]>();
  for (const record of earlier) {
    const event = opening.get(record.key);
    if (!event) opening.set(record.key, record);
    else {
      event.candidates.push(...record.candidates);
      event.history.push(...record.history);
    }
  }
  return [...played, ...opening.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  );
}
