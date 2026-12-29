import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import { fullName } from "../english/said-as";
import { incumbentOf } from "../core2/modules/elections";
import { PAST_RACE_LOST, PRIOR_ELECTION, preStartHistory } from "../core2/past";

/**
 * Who lost the race for a seat held before the game's first day, with both counts, where the
 * loser was a person of the town (the one record that keeps them).
 */
export function lostBefore(api: CoreAPI, seatId: string, date: string) {
  const row = preStartHistory(api.state as CoreState, {
    kind: PAST_RACE_LOST,
  }).find((r) => r.facts.contestId === `${PRIOR_ELECTION}${seatId}:${date}`);
  const loser = api.state.people.get(row?.personIds?.[0] as PersonId);
  if (!row || !loser) return null;
  const votes = Number(row.facts.votes);
  const winnerVotes = Number(row.facts.winnerVotes);
  return {
    loser,
    votes,
    winnerVotes,
    sharePercent: Math.round((votes / (votes + winnerVotes)) * 100),
  };
}

/**
 * The last time a seat was filled by an election, from the term record that holds it: when,
 * who won and the share of the vote the record keeps. One read any screen can use; null where
 * the seat's holder reached it another way (an appointment, a vacancy) or the record keeps no
 * election for it.
 */
export function lastTimeOf(api: CoreAPI, contestId: string) {
  const term = incumbentOf(api, contestId);
  if (!term?.elected) return null;
  const lost = lostBefore(api, term.seatId, term.elected.date);
  return {
    others: lost
      ? [
          {
            id: lost.loser.id,
            name: fullName(lost.loser),
            sharePercent: lost.sharePercent,
          },
        ]
      : [],
    date: term.elected.date,
    winner: `${term.identity.givenName} ${term.identity.familyName}`,
    winnerId: term.personId,
    party: term.party,
    sharePercent: Math.round(term.elected.share * 100),
  };
}
