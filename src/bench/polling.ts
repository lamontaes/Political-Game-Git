import { contestOf } from "../core2/modules/elections";
import { coreAPI } from "../core2/state";
import { numberWord } from "../director/words";
import { raceTitle } from "./race-words";
import { backdropFor, peopleHere } from "./scene";
import type { CoreState } from "../core2/types";
import type { PollingVisit } from "../director/polling-place";

/** The picture's hour: the polls in the morning light. A presentation choice. */
const POLLING_MINUTE = 8 * 60;

/**
 * The polling-place scene as the screen plays it: the place's picture, the
 * voter and the household members who go along standing in it, and the
 * ballot, every contest and candidate from the elections engine's records.
 */
export function pollingScene(core: CoreState, visit: PollingVisit) {
  // The voter, and the household members who go along with them.
  const name = (id: string) => {
    const row = core.people.get(id)!;
    return {
      id,
      name: `${row.givenName} ${row.familyName}`,
      reason:
        id === visit.record.personId
          ? ("you" as const)
          : ("household" as const),
    };
  };
  const cast = [visit.record.personId, ...visit.withIds].map(name);
  const backdrop = backdropFor(core, visit.place, POLLING_MINUTE);
  // A race's paper names its district as every other screen does (raceTitle, from the contest row's
  // own district), so three commissioner races on one ballot read as three districts, not three
  // papers with one title.
  const api = coreAPI(core);
  const districtOf = (contestId: string) => contestOf(api, contestId)?.district;
  return {
    id: visit.record.id,
    situationKey: visit.situationKey,
    electionDate: visit.record.electionDate,
    place: visit.place,
    backdrop,
    people: peopleHere(core, backdrop.file, cast).people,
    contests: visit.contests.map((contest) => {
      const seen = contest.seatIds.filter((id) => id in visit.record.marked);
      const seats = contest.seatIds.length;
      const candidateIds = seen.flatMap((id) => {
        const picked = visit.record.marked[id];
        return picked ? [picked] : [];
      });
      return {
        ...contest,
        title: raceTitle(contest.title, districtOf(contest.id)),
        seats,
        // How many names the race takes, as the paper says it ("two").
        seatsSaid: numberWord(seats),
        // What is on the paper: the names marked, whether every place has one,
        // and whether the voter left the whole race blank.
        marked: seen.length
          ? {
              candidateIds,
              full: candidateIds.length === seats,
              blank: seen.length === seats && !candidateIds.length,
            }
          : null,
      };
    }),
    status: visit.record.status,
  };
}
