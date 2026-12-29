import { drawing, townArt } from "./placement";
import { pollingPlaceOf } from "../core2/modules/voting";
import {
  contestOf,
  filingOf,
  type FilingRow,
} from "../core2/modules/elections";
import { endorsementsOf } from "../core2/modules/campaigns";
import { officeInSentence } from "../core2/person-work";
import { townNameOf } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import { numberWord } from "../director/words";
import { dateWords } from "../english/plain-words.mjs";
import { filedStands } from "./government";
import { raceTitle } from "./race-words";
import { backdropFor, peopleHere } from "./scene";
import type { CoreState } from "../core2/types";
import type { PollingContest, PollingVisit } from "../director/polling-place";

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
  // The voting engine records a municipal building, not a school gym.
  const site = visit.pollingPlaceId
    ? pollingPlaceOf(
        coreAPI(core),
        visit.record.personId,
        visit.record.electionDate,
      )
    : null;
  const backdrop =
    site &&
    site.id === visit.pollingPlaceId &&
    site.buildingId &&
    townArt(core).small &&
    core.organizations.get(site.buildingId)?.classification ===
      "service:municipal-government"
      ? drawing("Stamps-Hall")
      : backdropFor(core, visit.place, POLLING_MINUTE);
  // A race's paper names its district as every other screen does (raceTitle, from the contest row's
  // own district), so three commissioner races on one ballot read as three districts, not three
  // papers with one title.
  const api = coreAPI(core);
  const districtOf = (contestId: string) => contestOf(api, contestId)?.district;
  const voterId = visit.record.personId;
  const filed = visit.contests.flatMap((contest) =>
    contest.candidates.map((row) => ({ contest, row })),
  );
  /** Whether one person said yes when asked to back another in a race on this ballot. */
  const backs = (speakerId: string, candidateId: string) =>
    filed.find(
      ({ row }) =>
        row.personId === candidateId &&
        endorsementsOf(api, row.filingId).some(
          (said) =>
            said.speakerId === speakerId &&
            said.organizationId === null &&
            said.answer === "yes",
        ),
    )?.contest;
  const titleIn = (contest: PollingContest | undefined) =>
    contest
      ? officeInSentence(raceTitle(contest.title, districtOf(contest.id)))
      : null;
  return {
    id: visit.record.id,
    situationKey: visit.situationKey,
    electionDate: visit.record.electionDate,
    // Where and when, as the paper is headed ("Latimer, November 4").
    heading: `${townNameOf(core)}, ${dateWords(visit.record.electionDate, { year: false })}`,
    place: visit.place,
    backdrop,
    people: peopleHere(core, backdrop.file, cast).people,
    contests: visit.contests.map((contest) => {
      const seats = contest.seatIds.length;
      const marked = contest.seatIds.flatMap((id) => {
        const picked = visit.record.marked[id];
        return picked ? [picked] : [];
      });
      return {
        ...contest,
        title: raceTitle(contest.title, districtOf(contest.id)),
        seats,
        // How many names the race takes, as the paper says it ("two").
        seatsSaid: numberWord(seats),
        // The names marked on the paper.
        marked,
        candidates: contest.candidates.map((row) => ({
          ...row,
          me: row.personId === voterId,
          // Where they stand, as they filed: the Government page's own reader.
          stands: filedStands(
            (filingOf(api, row.filingId) as unknown as FilingRow).platform,
          ),
          // The race on this ballot they back the voter in, and the voter's word for them.
          backsMeFor: titleIn(backs(row.personId, voterId)),
          iBack: backs(voterId, row.personId) !== undefined,
        })),
      };
    }),
    status: visit.record.status,
  };
}
