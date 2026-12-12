/**
 * Election day and night as the player lives them (owner, Oct 26, 2026:
 * "about five minutes of scenes"). On election morning a candidate's
 * volunteer comes by to canvass, and the day asks whether the player goes to
 * vote: going opens the ballot at the polling place, staying home casts
 * nothing (the engine never votes for the player). That night the returns
 * come in place by place from the count's own records, smallest place first,
 * as a small place's tally is done first, until the race is called. The
 * narrator's words are the director's (`src/director/election-day.ts`);
 * the screen shows the count's numbers and names as record data.
 */
import type { PollingVisit } from "../director/polling-place";
import { electionDayLine, type DayFact } from "../director/election-day";
import {
  CAMPAIGNS_MODULE_ID,
  type CampaignRow,
} from "../core2/modules/campaigns";
import {
  ELECTIONS_MODULE_ID,
  atLargeGroup,
  ballot,
  contestOf,
  filingsOfPerson,
  type ContestRow,
  type FilingRow,
} from "../core2/modules/elections";
import { lawChain } from "../core2/modules/laws";
import {
  candidateIdentity,
  pollingPlaceOf,
  resultOf,
  returnsOf,
} from "../core2/modules/voting";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import type { EntityId } from "../core2/kernel/brands";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import type { Director } from "../director/ledger";
import { nameList } from "./race-words";
import { spokenDate } from "../director/words";
import {
  electionResults,
  governorRacesTonight,
  placeWords,
  resultsScene,
} from "./results";

type Line = { text: string; sourceRecordIds: string[] };

const fact = (text: string | number, ...ids: string[]): DayFact => ({
  text: String(text),
  sourceRecordIds: ids.filter(Boolean),
});
const count = (n: number) => n.toLocaleString("en-US");

function townName(api: CoreAPI): string | null {
  const town = corePlaceByJurisdictionId(lawChain(api).townPlaceId as EntityId);
  return town ? (town.formalName ?? town.displayName.split(",")[0]!) : null;
}

function nameOf(api: CoreAPI, id: string): string | null {
  const who = candidateIdentity(api, id);
  return who ? `${who.givenName} ${who.familyName}` : null;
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
 * Election morning: what the narrator says, and whether the player, as a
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
  const moment = {
    key: `${personId}:${date}`,
    worldSeed: core.seed,
    recordIds: visit
      ? visit.contests.map((row) => row.id)
      : own
        ? [own.contest.id]
        : [],
  };
  const place = townName(api);
  const lines: Line[] = [];
  const say = (role: string, facts: Record<string, DayFact>) => {
    const line = electionDayLine(role, facts, moment);
    if (line) lines.push(line);
  };
  say("morning", place ? { place: fact(place) } : {});
  if (own) {
    // "Against" one name is true only of a one-seat race with one other
    // name on its ballot; a race for several seats or many names has no
    // single rival to name (Whitehall: nine names, one "against").
    const others = atLargeGroup(api, own.contest)
      .flatMap((seat) => ballot(api, seat.id))
      .filter((row) => row.personId !== personId);
    const rival =
      atLargeGroup(api, own.contest).length === 1 && others.length === 1
        ? others[0]
        : undefined;
    const rivalName = rival ? nameOf(api, rival.personId) : null;
    say("ballot", {
      candidate: fact("yes", own.filing.id),
      office: fact(own.contest.title, own.contest.id),
      ...(rival && rivalName ? { opponent: fact(rivalName, rival.id) } : {}),
    });
  } else if (visit) {
    const races = visit.contests.length;
    say("ballot", {
      number: fact(count(races), ...visit.contests.map((row) => row.id)),
      [races === 1 ? "one" : "several"]: fact("yes"),
      ...(races === 1
        ? { office: fact(visit.contests[0]!.title, visit.contests[0]!.id) }
        : {}),
    });
  }
  // Where the voter votes, from the voting engine's polling place record: the
  // building (the town government's own), the precinct where the town has
  // more than one, and one of the people who work it that day.
  const polls = visit?.pollingPlaceId
    ? pollingPlaceOf(api, personId, date)
    : null;
  const building = polls?.buildingId
    ? core.organizations.get(polls.buildingId as EntityId)
    : undefined;
  if (polls) {
    const cited = [polls.id, ...(polls.buildingId ? [polls.buildingId] : [])];
    say("polls", {
      ...(building ? { building: fact(building.name, ...cited) } : {}),
      ...(polls.precincts > 1
        ? { precinct: fact(polls.precinct, ...cited) }
        : {}),
    });
  }
  const workerId = polls?.pollWorkers?.ids.find((id) => id !== personId);
  const worker = workerId ? nameOf(api, workerId) : null;
  if (polls && workerId && worker)
    say("poll-worker", { worker: fact(worker, polls.id, workerId) });
  const helper = own ? canvasser(api, own.filing.id, personId) : null;
  if (own && !canvassed)
    say("canvass", {
      ...(helper ? { helper: fact("yes", helper) } : {}),
      ...(helper ? { name: fact(nameOf(api, helper) ?? "", helper) } : {}),
    });
  const withId = visit?.withIds[0];
  const withName = withId ? nameOf(api, withId) : null;
  return {
    date,
    /** Where the day is spent: the polling building where the player votes, else the town. */
    where: building?.name ?? place ?? null,
    contestIds: moment.recordIds,
    lines,
    canvass:
      own && !canvassed ? { filingId: own.filing.id, helperId: helper } : null,
    // No polling visit: someone who lives outside the town the count reads (an
    // eviction, a move) has no ballot here, so the day offers no vote.
    away: !visit,
    // The choice itself is asked after the canvass, or at once, and only of a player
    // who can vote here: with no polling visit nothing is asked and the day goes on
    // to the count (owner, Nov 9: "It just shouldn't let you do it if you can't vote.").
    ask: visit
      ? [
          electionDayLine(
            "vote-ask",
            withName && withId
              ? { with: fact("yes"), companion: fact(withName, withId) }
              : {},
            moment,
          ),
        ].filter((line): line is Line => line !== null)
      : [],
  };
}

/** What the narrator says after the canvass, from the campaign day's result. */
export function canvassedLine(
  core: CoreState,
  personId: string,
  date: string,
  filingId: string,
  result: { doorsKnocked: number; reached: number },
): Line | null {
  const doors = result.doorsKnocked;
  return electionDayLine(
    "canvassed",
    {
      ...(doors > 0 ? { number: fact(count(doors)) } : {}),
      [doors === 0 ? "none" : doors === 1 ? "one" : "several"]: fact("yes"),
      ...(doors > 0
        ? {
            [result.reached > 0 ? "talked" : "nobody"]: fact("yes"),
            reached: fact(count(result.reached)),
          }
        : {}),
    },
    {
      key: `${personId}:${date}:canvassed`,
      worldSeed: core.seed,
      recordIds: [filingId],
    },
  );
}

/** What the narrator says when the player stays home. */
export function stayedHomeLine(
  core: CoreState,
  personId: string,
  date: string,
  contestIds: readonly string[],
): Line | null {
  return electionDayLine(
    "stayed-home",
    {},
    {
      key: `${personId}:${date}:home`,
      worldSeed: core.seed,
      recordIds: contestIds,
    },
  );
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
  const race =
    night.find((row) => row.mine) ??
    night.find((row) => row.ballot?.voted) ??
    null;
  if (!race) return null;
  // Election night is the night of the count and the day after: a night counted earlier is the
  // record's, not news, so no reload or restart reopens it weeks later.
  if (addDays(makeIsoDate(race.date), 1) < core.date) return null;
  const result = resultOf(api, race.contestId);
  if (!result) return null;
  const recordId = `election-result:${race.contestId}`;
  const moment = (step: string) => ({
    key: `${personId}:${race.contestId}:${step}`,
    worldSeed: core.seed,
    recordIds: [recordId],
  });
  const place = townName(api);
  const office = fact(race.title, race.contestId);
  const names = new Map(race.candidates.map((row) => [row.id, row.name]));
  const steps: { lines: Line[]; totals: { name: string; votes: number }[] }[] =
    [];
  const open = electionDayLine(
    "returns-open",
    { office, ...(place ? { place: fact(place) } : {}) },
    moment("open"),
  );
  // The places report in the order the count kept: smallest first.
  const places = returnsOf(api, race.contestId)?.reports ?? [];
  const board = (running: Readonly<Record<string, number>>) =>
    race.candidates.map((row) => ({
      name: row.name,
      votes: running[row.id] ?? 0,
    }));
  steps.push({ lines: open ? [open] : [], totals: board({}) });
  if (!race.unopposed)
    places.forEach((row, index) => {
      const here = Object.entries(row.votes)
        .filter(([id]) => names.has(id))
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const [first, second] = here;
      const lines: Line[] = [];
      const where = fact(
        placeWords(row.placeId, row.name, race.district),
        recordId,
      );
      const step = electionDayLine(
        "returns-step",
        first && second && first[1] === second[1]
          ? { where, tied: fact("yes"), lead: fact(count(first[1])) }
          : first && second
            ? {
                where,
                contested: fact("yes"),
                leader: fact(names.get(first[0])!, first[0]),
                lead: fact(count(first[1])),
                trail: fact(count(second[1])),
              }
            : { where, uncontested: fact("yes"), cast: fact(count(row.cast)) },
        moment(`place:${row.placeId}`),
      );
      if (step) lines.push(step);
      if (index < places.length - 1) {
        const lead = electionDayLine(
          "returns-lead",
          {
            in: fact(count(index + 1)),
            all: fact(count(places.length)),
            ...(row.leaderId && names.has(row.leaderId)
              ? {
                  ahead: fact("yes"),
                  leader: fact(names.get(row.leaderId)!, row.leaderId),
                  margin: fact(count(row.margin)),
                }
              : { even: fact("yes") }),
          },
          moment(`lead:${row.placeId}`),
        );
        if (lead) lines.push(lead);
      }
      steps.push({ lines, totals: board(row.running) });
    });
  // The call: the count's own totals, every ballot in the race.
  const winnerName = result.winnerId ? nameOf(api, result.winnerId) : null;
  const callLines: Line[] = [];
  const winner = winnerName ? fact(winnerName, recordId) : null;
  // More than one seat in the race: the bank's pieces for it read how many and who (S50).
  const seatedNames = race.winners.map((row) => fact(row.name, row.id));
  const several = seatedNames.length > 1;
  // The list of winners says "you", last, for the one the night is told to, so no line names the
  // player in the third person (SP30, pages 2, 3, 7, 10, 17 and 20).
  const winnersList = nameList([
    ...race.winners.filter((row) => row.id !== personId).map((row) => row.name),
    ...(race.winners.some((row) => row.id === personId) ? ["you"] : []),
  ]);
  const call = winner
    ? electionDayLine(
        race.unopposed ? "returns-unopposed" : "returns-call",
        {
          winner,
          office,
          cast: fact(count(race.electorate), recordId),
          // The player is the winner the call names: the lines say "you", not their name.
          ...(race.mine?.won ? { won: fact("yes", recordId) } : {}),
          ...(several
            ? {
                seats: fact(count(seatedNames.length), recordId),
                winners: fact(winnersList, recordId),
                several: fact("yes", recordId),
              }
            : {}),
        },
        moment("call"),
      )
    : null;
  if (call) callLines.push(call);
  if (race.mine) {
    const mine = electionDayLine(
      "returns-mine",
      {
        [race.mine.won ? "won" : "lost"]: fact("yes", recordId),
        ...(winner ? { winner } : {}),
        office,
        // The day a one-seat winner takes the seat, when it is still ahead.
        ...(race.mine.won &&
        !several &&
        result.takesOffice &&
        result.takesOffice > core.date
          ? {
              "takes-office": fact(
                spokenDate(result.takesOffice, core.date),
                recordId,
              ),
            }
          : {}),
        // A race of several seats: the one name the lines carry is only one of the winners.
        ...(several
          ? {
              several: fact("yes", recordId),
              seats: fact(count(seatedNames.length), recordId),
            }
          : {}),
      },
      moment("mine"),
    );
    if (mine) callLines.push(mine);
  }
  // Around the country: the other states' governor races that night.
  const nation = governorRacesTonight(core).filter(
    (row) => row.date === race.date,
  );
  const elsewhere = nation.length
    ? electionDayLine(
        "returns-nation",
        {
          count: fact(count(nation.length)),
          [nation.length === 1 ? "one" : "several"]: fact("yes"),
        },
        moment("nation"),
      )
    : null;
  steps.push({
    lines: callLines,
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
    steps,
    nation: {
      lines: elsewhere ? [elsewhere] : [],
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
