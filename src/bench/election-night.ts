/**
 * Election day and night as the player lives them (owner, Oct 26, 2026:
 * "about five minutes of scenes"). On election morning a candidate's
 * volunteer comes by to canvass, and the day asks whether the player goes to
 * vote: going opens the ballot at the polling place, staying home casts
 * nothing (the engine never votes for the player). That night the returns
 * come in place by place from the count's own records, smallest place first,
 * as a small place's tally is done first, until the race is called; a race
 * inside one town is one count. The
 * narrator's words are the director's (`src/director/election-day.ts`);
 * the screen shows the count's numbers and names as record data.
 */
import type { PollingVisit } from "../director/polling-place";
import { electionDayLine, type DayFact } from "../director/election-day";
import { purposeScene } from "../director/purpose-scene";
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
import { closenessBetween } from "../core2/closeness";
import { familyFactsOf } from "../core2/closeness";
import { lawChain } from "../core2/modules/laws";
import {
  candidateIdentity,
  pollingPlaceOf,
  recountOf,
  resultOf,
  returnsOf,
} from "../core2/modules/voting";
import { corePlaceByJurisdictionId } from "../core2/place-lookup";
import { coreAPI } from "../core2/state";
import { addDays, ageOnDate, makeIsoDate } from "../core2/kernel/dates";
import { ageOfMajority } from "../core2/age-of-majority";
import type { EntityId } from "../core2/kernel/brands";
import type { CoreAPI, CoreState, PersonId } from "../core2/types";
import type { Director } from "../director/ledger";
import { nameList } from "./race-words";
import { faceOf } from "./scene";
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
 * Who reads the night to the player: of the people in the room with them, the
 * one they are closest to; if they came alone, the closest person they know
 * calls. Null for someone who knows nobody.
 */
function readerOf(
  core: CoreState,
  personId: string,
  room: readonly { personId: string }[],
) {
  const me = personId as PersonId;
  const near = (id: string) => closenessBetween(core, me, id as PersonId);
  const known = [...(core.relationshipsByPerson.get(me) ?? [])].flatMap(
    (id) => {
      const row = core.relationships.get(id);
      return row ? [row.actorId === me ? row.otherId : row.actorId] : [];
    },
  );
  const present = room.map((row) => row.personId);
  const [closest] = (present.length ? present : known)
    .flatMap((id) => {
      const person = core.people.get(id as PersonId);
      return person?.alive &&
        ageOnDate(person.birthDate, core.date) >= ageOfMajority(person.placeId)
        ? [{ person, near: near(id) }]
        : [];
    })
    .sort((a, b) => b.near - a.near || a.person.id.localeCompare(b.person.id));
  return closest
    ? { person: closest.person, calls: present.length === 0 }
    : null;
}

/** The most times the board moves before the call: more places than this come in several at once. */
const NIGHT_STEPS = 7;
/** The rows of places the board holds at once. */
const NIGHT_ROWS = 7;

/**
 * Election night for the player: the newest night's race they ran in, else
 * the first race on their ballot, its returns as the places report, the call,
 * the night's other races here, the governors elsewhere and who is with them.
 * Null when the newest night is not theirs (they neither ran nor voted).
 */
export function electionNight(
  core: CoreState,
  personId: string,
  /** The room of the player's own result, once the director has staged it (`resultsScene`). */
  roomOf?: (recordId: string) => Parameters<typeof resultsScene>[2],
) {
  const api = coreAPI(core);
  const races = electionResults(core, personId);
  const night = races.filter((race) => race.date === races[0]?.date);
  const race =
    night.find((row) => row.mine) ??
    // The race they marked, before one they left blank.
    night.find((row) => row.ballot?.voted && row.ballot.choices.length) ??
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
  // The town's own ballots, named and counted, with the rest of its people: one place. The other
  // places report in the order the count kept, smallest first, and the town comes in last.
  const reports = race.unopposed
    ? []
    : (returnsOf(api, race.contestId)?.reports ?? []).filter(
        (row) => !row.placeId.startsWith("town:"),
      );
  const elsewhereCast = reports.reduce((sum, row) => sum + row.cast, 0);
  const townCast = race.electorate - elsewhereCast;
  // One place besides the town is the town's own county or district, and one count.
  const places =
    reports.length > 1
      ? [
          ...reports.map((row) => ({
            id: row.placeId,
            name: placeWords(row.placeId, row.name, race.district),
            cast: row.cast,
            votes: row.votes,
          })),
          ...(townCast > 0 && place
            ? [
                {
                  id: `town:${lawChain(api).townPlaceId}`,
                  name: place,
                  cast: townCast,
                  votes: Object.fromEntries(
                    race.candidates.map((row) => [
                      row.id,
                      row.votes - (reports.at(-1)!.running[row.id] ?? 0),
                    ]),
                  ),
                },
              ]
            : []),
        ]
      : [];
  // Before the call nobody knows the order: the player first, then the rest by name.
  const order = [...race.candidates].sort(
    (a, b) =>
      Number(b.id === personId) - Number(a.id === personId) ||
      a.name.localeCompare(b.name),
  );
  const scene = resultsScene(core, personId, roomOf?.(recordId));
  const reader = readerOf(core, personId, scene?.people ?? []);
  const reads = (move: string, facts: Record<string, DayFact>, step: string) =>
    reader
      ? electionDayLine(
          move,
          {
            ...facts,
            // Who is reading, for the words: family, one of the campaign's people, or on the phone.
            ...(reader.calls
              ? { "by-phone": fact("yes", reader.person.id) }
              : {}),
            ...(scene?.people.some(
              (row) =>
                row.personId === reader.person.id && row.reason === "campaign",
            )
              ? { "from-campaign": fact("yes", reader.person.id) }
              : {}),
            ...(familyFactsOf(core.people.get(personId as PersonId)!).has(
              reader.person.id,
            )
              ? { "from-family": fact("yes", reader.person.id) }
              : {}),
          },
          moment(step),
          { id: reader.person.id, traits: reader.person.traits ?? {} },
        )
      : null;
  const steps: NightStep[] = [];
  const open = reads(
    "returns-open",
    { office, ...(place ? { place: fact(place) } : {}) },
    "open",
  );
  const size = Math.ceil(places.length / NIGHT_STEPS);
  // The last places in are the call itself, so the board moves for all but them.
  for (let at = 0; places.length && at < places.length; at += size) {
    const report = at ? reports[at - 1] : undefined;
    const running = report?.running ?? {};
    const lines: Line[] = [];
    if (!report) {
      if (open) lines.push(open);
    } else {
      const lead = reads(
        "returns-lead",
        {
          in: fact(count(at)),
          all: fact(count(places.length)),
          ...(report.leaderId && names.has(report.leaderId)
            ? {
                ahead: fact("yes"),
                leader: fact(names.get(report.leaderId)!, report.leaderId),
                margin: fact(count(report.margin)),
              }
            : { even: fact("yes") }),
          // The player's own place in it, for a reader who says "you".
          ...(race.mine && report.leaderId && race.candidates.length > 1
            ? report.leaderId === personId
              ? { "you-ahead": fact("yes"), by: fact(count(report.margin)) }
              : {
                  "you-behind": fact("yes"),
                  by: fact(
                    count(running[report.leaderId]! - (running[personId] ?? 0)),
                  ),
                }
            : {}),
        },
        `lead:${report.placeId}`,
      );
      if (lead) lines.push(lead);
    }
    // Few places: all of them, in or waiting. Many: the biggest of those that just came in.
    const few = places.length <= NIGHT_ROWS;
    const came = few
      ? places.slice(0, at)
      : places.slice(Math.max(0, at - size), at).slice(-NIGHT_ROWS);
    steps.push({
      lines,
      in: at,
      totals: order.map((row) => ({
        id: row.id,
        votes: running[row.id] ?? 0,
        ...(report?.leaderId === row.id ? { ahead: report.margin } : {}),
      })),
      places: came.map((row) => ({
        name: row.name,
        cast: row.cast,
        votes: row.votes,
      })),
      waiting: few ? places.slice(at).map((row) => row.name) : [],
    });
  }
  // The call: the count's own totals, every ballot in the race.
  const callLines: Line[] = [];
  // A race for several seats has several winners, and no line may name one of them as the winner:
  // its pieces read `winners` and `seats` instead (S50).
  const seatedNames = race.winners.map((row) => fact(row.name, row.id));
  const several = seatedNames.length > 1;
  const winnerName =
    result.winnerId && !several ? nameOf(api, result.winnerId) : null;
  const won: Record<string, DayFact> | null = several
    ? {
        seats: fact(count(seatedNames.length), recordId),
        winners: fact(nameList(seatedNames.map((row) => row.text)), recordId),
        several: fact("yes", recordId),
      }
    : winnerName
      ? { winner: fact(winnerName, recordId) }
      : null;
  const call = won
    ? reads(
        race.unopposed ? "returns-unopposed" : "returns-call",
        {
          ...won,
          office,
          cast: fact(count(race.electorate), recordId),
        },
        "call",
      )
    : null;
  const margin = marginOf(race);
  const mine =
    race.mine && !race.mine.tied
      ? reads(
          "returns-mine",
          {
            [race.mine.won ? "won" : "lost"]: fact("yes", recordId),
            ...(won ?? {}),
            ...(margin > 0 ? { by: fact(count(margin), recordId) } : {}),
          },
          "mine",
        )
      : null;
  if (mine ?? call) callLines.push((mine ?? call)!);
  steps.push({
    lines: callLines,
    in: places.length,
    totals: outcomeOf(api, race),
    places: [],
    waiting: [],
  });
  const nation = governorRacesTonight(core).filter(
    (row) => row.date === race.date,
  );
  return {
    contestId: race.contestId,
    recordId,
    title: race.title,
    date: race.date,
    mine: race.mine,
    voted: race.electorate,
    places: places.length,
    people: Object.fromEntries(
      race.candidates.map((row) => [
        row.id,
        { name: row.name, face: faceOf(core, row.id, "") },
      ]),
    ),
    steps,
    /** The other races the town counted that night, most votes first in each. */
    others: night
      .filter((row) => row !== race)
      .map((row) => ({
        title: row.title,
        candidates: outcomeOf(api, row).map((entry) => ({
          ...entry,
          name: row.candidates.find((c) => c.id === entry.id)!.name,
          face: faceOf(core, entry.id, ""),
        })),
      })),
    /** Around the country: the other states' governor races that night. */
    nation: nation.map((row) => ({
      state: row.state,
      winnerParty: row.winnerParty,
      // Whole points, as a night's returns are read; a race closer than
      // one point keeps its tenth so it never reads "by 0".
      marginPoints:
        row.marginPoints < 1
          ? Math.round(row.marginPoints * 10) / 10
          : Math.round(row.marginPoints),
    })),
    /** The room, and who is in it: the reader first, then whoever is closest to the player. */
    scene: scene && {
      ...scene,
      people: scene.people
        .map((row) => ({
          row,
          reads: row.personId === reader?.person.id,
          near: closenessBetween(
            core,
            personId as PersonId,
            row.personId as PersonId,
          ),
        }))
        .sort((a, b) => Number(b.reads) - Number(a.reads) || b.near - a.near)
        .map(({ row }) => row),
    },
    /** Who reads the count to the player, there or by phone. */
    reader: reader && {
      personId: reader.person.id,
      name: nameOf(api, reader.person.id)!,
      face: faceOf(core, reader.person.id, ""),
      calls: reader.calls,
    },
  };
}

/** One look at the board: what is read out, each candidate's votes so far, and the places. */
interface NightStep {
  lines: Line[];
  in: number;
  totals: {
    id: string;
    votes: number;
    ahead?: number;
    won?: boolean;
    by?: number;
    tied?: boolean;
  }[];
  places: {
    name: string;
    cast: number;
    votes: Readonly<Record<string, number>>;
  }[];
  waiting: string[];
}

/** The votes between the winner of a race for one seat and the next; none for several seats, or with nobody else running. */
const marginOf = (race: ReturnType<typeof electionResults>[number]) =>
  race.winners.length === 1 && race.candidates.length > 1
    ? race.candidates[0]!.votes - race.candidates[1]!.votes
    : 0;

/**
 * How a race came out: each candidate's votes, who won, and by how many over
 * the next in a race for one seat. While a recount is open between someone inside the seats and
 * someone outside them, that one is only ahead; the race's other winners have won.
 */
function outcomeOf(
  api: CoreAPI,
  race: ReturnType<typeof electionResults>[number],
): NightStep["totals"] {
  const winners = new Set(race.winners.map((winner) => winner.id));
  const recount = atLargeGroup(api, contestOf(api, race.contestId)!)
    .map((seat) => recountOf(api, seat.id))
    .find((row) => row?.status === "open" && !winners.has(row.trailingId));
  const by = marginOf(race);
  return race.candidates.map((row) => ({
    id: row.id,
    votes: row.votes,
    ...(race.tied.includes(row.id)
      ? { tied: true }
      : recount?.leaderId === row.id
        ? recount.margin
          ? { ahead: recount.margin }
          : { tied: true }
        : winners.has(row.id)
          ? { won: true, ...(by > 0 ? { by } : {}) }
          : {}),
  }));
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

/** Who the player talks to in that scene: the person who asks. */
export function resultAsker(
  core: CoreState,
  director: Director,
  personId: string,
  momentId: string,
): { id: string; name: string } | null {
  const entry = director.ledger.people
    .get(personId as PersonId)
    ?.schedule.find((row) => row.momentId === momentId);
  const played = entry
    ? purposeScene(core, director, personId as PersonId, entry, { next: true })
    : undefined;
  if (played?.kind !== "composed") return null;
  const { askerId } = played.scene;
  if (askerId === personId) return null;
  const asker = core.people.get(askerId as PersonId);
  return asker ? { id: askerId, name: asker.givenName } : null;
}
