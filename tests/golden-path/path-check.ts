/* global process, console */
// The golden path as the play screen plays it, headless, in the place the
// golden-path runner draws: file at the real office, campaign, have the votes
// counted with the player's name among them, then write a bill a body votes
// on. The player runs one race. Won, the same life takes the seat and writes
// the bill; otherwise a second life does, a sitting member picked the way
// Advanced's "Play as" picks one, and the output says so.
//
// It exits 0 only when all four of `asked` (below) hold a record and every
// count of the player's race kept its votes, and names what was not reached. Usage: node --import tsx tests/golden-path/path-check.ts
import { createHash } from "node:crypto";
import { coreAPI, personOrFillIn } from "../../src/core2/state";
import { LAWS_MODULE_ID } from "../../src/core2/modules/laws";
import {
  petitionAskedOf,
  placesOf,
  resultOf,
  VOTING_MODULE_ID,
  type BallotRow,
  type ResultRow,
} from "../../src/core2/modules/voting";
import { committeeRecords } from "../../src/core2/modules/legislature";
import { billTally } from "../support/bill-tally";
import { buildBenchWorld } from "../../src/bench/world";
import { gameStartDate } from "../../src/core2/game-start";
import { BenchPlayer } from "../../src/bench/player";
import { governmentView, joinPartyAs } from "../../src/bench/government";
import { chooseAtCounter, openBenchFilingVisit } from "../../src/bench/filing";
import {
  campaignAct,
  campaignDay,
  petitionView,
} from "../../src/bench/campaign";
import { officeholders } from "../../src/bench/officeholders";
import { drawPlace } from "./place";
import { campaignDayChoices } from "../../src/core2/modules/campaigns";
import {
  CAMPAIGNS_MODULE_ID,
  campaignFor,
  candidatePlatform,
  contestPositions,
  freeMinor,
  signaturesToGather,
} from "../../src/core2/modules/campaigns";
import { electionResults } from "../../src/bench/results";
import { seatAct, seatView } from "../../src/bench/legislature";
import {
  officeHost,
  upcomingMeeting,
} from "../../src/core2/modules/office-day";
import {
  colleagueDeal,
  leaveHoldsToCharacter,
  officeView,
} from "../../src/bench/office";
import { officeActHandlers } from "../../src/core2/office-day-acts";
import { askLeaderForHearing } from "../../src/core2/office-day-state";
import { reachedSteps } from "../../src/bench/reached";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { benchScene } from "../../src/bench/scene";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import {
  allContests,
  atLargeGroup,
  ballot,
  checkEligibility,
  filingOf,
  filingsInContest,
  incumbentOf,
  petitionCirculating,
  petitionOf,
  playerRaceReachable,
  type ContestRow,
} from "../../src/core2/modules/elections";
import { decisionOf } from "../../src/core2/modules/candidacy";

const seed = process.env.GOLDEN_PATH_SEED ?? "path-check";

/**
 * Whether a contest's office is a seat on the body that governs the player's
 * town, from its office row's kind: a council, or the board a township or a
 * New England town elects (Wyoming, Rhode Island's town council is one).
 */
function isCouncil(officeId: string): boolean {
  const office = coreAPI(w.core)
    .moduleState("core2-offices-v1")
    .table("offices")
    .get(officeId) as { kind?: string } | undefined;
  return office?.kind === "council" || office?.kind === "township-board";
}

/** A race the player may enter: governmentView's contests, which come through playerContests. */
type Enterable = ReturnType<typeof governmentView>["contests"][number];

/**
 * Whether a race's seat is open, as the player could know it on the day they
 * file: no holder, a holder who has not filed and whose stand-again decision
 * on record says they will not run, or a holder with no filing in the race by
 * its filing deadline. A holder who has filed, or has neither decided on
 * record nor filed, holds it. The deadline branch is a guard only: the
 * player's list (playerContests over openContests) holds no race whose
 * filing deadline has passed.
 */
function seatOpen(contest: ContestRow): { open: boolean; why: string } {
  const api = coreAPI(w.core);
  const today = w.core.date;
  const term = incumbentOf(api, contest.id);
  if (!term) return { open: true, why: "holder none" };
  const holderId = term.personId;
  const holder = `holder ${holderId ?? `term ${term.id}`}`;
  const recorded = holderId ? decisionOf(api, contest.id, holderId) : null;
  // Only the holder's own stand-again choice, as the engine reads a
  // stand-down (candidacy.ts: reasons.standAgain set); a decision the holder
  // made before they held the seat is not one.
  const decision =
    recorded &&
    recorded.date <= today &&
    recorded.reasons.standAgain !== undefined
      ? recorded
      : null;
  const decided = decision
    ? `decision ${decision.id} run ${decision.run}`
    : "no decision on record";
  const filed = holderId
    ? ballot(api, contest.id).find(
        (row) => row.personId === holderId && row.filedOn <= today,
      )
    : undefined;
  if (filed)
    return { open: false, why: `${holder}, filing ${filed.id}, ${decided}` };
  if (decision && !decision.run)
    return { open: true, why: `${holder}, ${decided}, no filing` };
  if (contest.filingDeadline < today)
    return {
      open: true,
      why: `${holder}, ${decided}, no filing by ${contest.filingDeadline}`,
    };
  return { open: false, why: `${holder}, ${decided}, no filing yet` };
}

/**
 * The race the player enters, of those whose checks they meet: a council
 * race whose seat is open first (a first-time candidate who means to win runs
 * where no incumbent stands), then the first council race, then the race whose
 * petition asks the fewest signatures, as someone with no name runs first.
 */
function chooseRace(open: readonly Enterable[]): {
  race: Enterable | undefined;
  why: string;
} {
  const council = open
    .filter((c) => isCouncil(c.contest.officeId))
    .map((c) => ({ c, seat: seatOpen(c.contest) }));
  const openSeats = council.filter((row) => row.seat.open);
  const chosen = openSeats[0] ?? council[0];
  const race =
    chosen?.c ??
    [...open].sort((a, b) => a.signaturesAsked - b.signaturesAsked)[0];
  const why = !race
    ? ""
    : `chose ${race.contest.title} (${race.contest.id}): ${chosen ? `${chosen.seat.open ? "open seat" : "no open seat, first council race"}, ${chosen.seat.why}` : `no council race, ${race.signaturesAsked} signatures asked`}; ${openSeats.length} of ${council.length} council races open`;
  return { race, why };
}

/** What the check asks for. Each must hold the record that shows it, or the run fails. */
const asked = [
  "filed",
  "campaigned",
  "votes counted",
  "bill voted on",
] as const;
const proof = new Map<(typeof asked)[number], string>();

/**
 * How far ahead, in weeks, a filing window may open before the place is passed
 * over. Waiting is most of a long run's time (La Plata, Maryland: 357 s for 73
 * weeks), and nothing is checked while it lasts. The nightly run
 * (played-path-late.yml sets GOLDEN_PATH_LATE) plays the places this passes
 * over for opening later, up to a year and a half out.
 */
const SOON_WEEKS = 45;
const LATE = process.env.GOLDEN_PATH_LATE === "1";
const WAIT_WEEKS = LATE ? 78 : SOON_WEEKS;
/** How many places are drawn, at most, to find one: each passed over costs only its opening. */
const DRAWS = 30;

const started = performance.now();
let w!: ReturnType<typeof buildBenchWorld>;
let player!: BenchPlayer;
let me!: string;

/** Start a life in a place: the world built and its new player at the first scene. */
function startLife(placeKey: string) {
  w = buildBenchWorld(seed, gameStartDate(), {
    twoLevel: true,
    placeKey,
  });
  player = new BenchPlayer(w.core, w.director);
  me = w.playerId!;
  player.select(me);
  benchScene(w.core, me, player.packet);
  tell(`a new life in ${w.place.displayName ?? w.place.key} (${w.place.key})`);
  // The runner's result table names this place, not the first one drawn.
  console.log(
    `golden-path place: ${w.place.key} ${w.place.displayName ?? w.place.key}`,
  );
}

/**
 * What the path has done so far. Each line is also printed the moment it
 * happens, with the seconds spent and the world's date, so a run that is cut
 * off or throws still says how far it got and where its time went.
 */
const log: string[] = [];
function tell(...lines: string[]) {
  for (const line of lines) {
    log.push(line);
    console.log(
      `path-check [${((performance.now() - started) / 1000).toFixed(0)} s, ${w.core.date}] ${line}`,
    );
  }
}
/** Steps seen along the way, since a later step can forget what an earlier one saw. */
const seen = new Set<number>();
/** The day the check drafts its own bill: the steps after it are this bill's, not the town's own legislating before. */
let since: string | undefined;
/** The contest the player is running in, whose ballot they mark for themselves. */
let running: string | undefined;

/** Leave the polls, a meeting or the desk to the character, until the clock runs again. */
function settle() {
  for (let guard = 0; guard < 400; guard++) {
    // At the polls the player marks their own race for themselves and casts the
    // ballot (the engine never casts it); with no race of their own there, they
    // leave without voting.
    if (player.pollingPlace && running)
      try {
        const race = player.pollingPlace.contests.find((c) =>
          c.seatIds.includes(running!),
        );
        player.markBallot(race?.id ?? running, me);
        player.castVotes();
      } catch (error) {
        tell(`no ballot of their own: ${(error as Error).message}`);
      }
    if (player.pollingPlace) player.leavePolls();
    const packet = player.packet;
    if (packet?.kind !== "stop") return;
    // A meeting or the desk holds the clock: the player votes their own
    // bill and leaves the rest, and the desk, to the character.
    // A state legislator's own hearing or session day holds the clock too:
    // the character does it on their own choice.
    leaveHoldsToCharacter(
      w.core,
      (packet as { controlledPersonId?: string }).controlledPersonId,
    );
    player.resume({ kind: "stop", pauseId: packet.pauseId });
  }
}

/** Live until the date, a week's jump at most at a time, the character answering its own choices. */
function liveUntil(date: string) {
  for (let guard = 0; w.core.date < date && guard < 400; guard++) {
    settle();
    const week = addDays(makeIsoDate(player.packet?.at.date ?? w.core.date), 7);
    player.advance("calendar", week < date ? week : makeIsoDate(date));
    settle();
  }
  if (w.core.date < date)
    throw new Error(
      `The day stopped at ${w.core.date}, before ${date}: ${JSON.stringify((player.packet as { stop?: unknown } | undefined)?.stop).slice(0, 700)}`,
    );
}

/** The player's id at every step: one life files, runs and is counted. */
const lives = new Set<string>();
const stillMe = () => lives.add(player.personId ?? me);

/**
 * One outing on the campaign, where the records offer it, its hours off
 * the same clock the play screen spends them from. Null where it is not offered.
 */
function outing(filingId: string, kind: string) {
  const offered = campaignDayChoices(coreAPI(w.core), filingId).find(
    (c) => c.kind === kind,
  );
  if (!offered?.available) return null;
  const out = campaignDay(w.core, me, { filingId, kind });
  player.spend(out.hours);
  settle();
  return out;
}

/** A race's votes in all, then each candidate's and their share, the player's marked. */
function votesSaid(votes: Readonly<Record<string, number>>): string {
  const rows = Object.entries(votes).sort((a, b) => b[1] - a[1]);
  const all = sum(votes);
  return `${all} votes${rows
    .map(
      ([id, v], i) =>
        `${i ? ", " : ": "}${id === me ? "player" : id} ${v}${all ? ` (${((100 * v) / all).toFixed(1)}%)` : ""}`,
    )
    .join("")}`;
}

const sum = (votes: Readonly<Record<string, number>>) =>
  Object.values(votes).reduce((n, v) => n + v, 0);

/** Counts whose record breaks the count's own rule: any one fails the check. */
const miscounted: string[] = [];

/** The parts of an election's count: each one's votes, beside the ballots it came from. */
const partsOf = (result: ResultRow) => [
  {
    part: "people the world names",
    votes: sum(result.namedVotes),
    ballots: result.namedTurnout,
  },
  {
    part: "counted residents",
    votes: sum(result.countedVotes),
    ballots: Math.round(result.countedTurnout),
  },
  {
    part: "other places",
    votes: sum(result.placeVotes),
    ballots: result.placesCast ?? 0,
  },
];

/**
 * Why a part of a count may hold ballots and no vote, by the game's own rule,
 * or nothing where it may not. A voter leaves a lone name blank unless they are
 * for it (`countedChoice` in electorate.ts), and so does a person the world
 * names where there are no more names than seats (`countedChoices`). With two or
 * more names every counted ballot goes to one of them (`countedShareRule`), so
 * only rounding can hide it: where a count has fewer ballots than names, each
 * name's part of them can be under half a vote.
 */
function blankBecause(
  part: string,
  ballots: number,
  names: number,
  seats: number,
): string | undefined {
  if (names <= 1)
    return "left blank: a voter who is not for the only name leaves it blank";
  if (part === "people the world names" && names <= seats)
    return "left blank: there are no more names than seats, and a voter marks only those they are for";
  if (ballots < names)
    return `too few to round to a whole vote among ${names} names`;
  return undefined;
}

/**
 * An election's record against the rule its writer keeps (`keepCount` and
 * `countTotals` in voting.ts): every candidate's total is their votes from the
 * three parts of the count added together, and each part keeps the ballots its
 * votes came from. Ballots are never compared with votes one for one: an
 * at-large ballot holds several. A part with ballots and no vote has lost them,
 * unless the game's own rule lets them be blank, and then the output says why.
 */
function countFaults(result: ResultRow, seats: number): string[] {
  const faults: string[] = [];
  const names = Object.keys(result.totals).length;
  const places = placesOf(coreAPI(w.core), result.contestId);
  for (const { part, votes, ballots } of partsOf(result)) {
    const outlying = part === "other places";
    // Each outlying place's count is kept in its own row (`recordPlaces`).
    if (outlying && ballots && !places.length) {
      faults.push(
        `${part} cast ${ballots} ballots and no place's count is on record`,
      );
      continue;
    }
    if (!ballots || votes) continue;
    // Each outlying place is counted, and rounded, by itself.
    const together = outlying
      ? Math.max(...places.map((place) => place.cast))
      : ballots;
    const blank = blankBecause(part, together, names, seats);
    if (blank) tell(`${part}: ${ballots} ballots, no vote (${blank})`);
    else
      faults.push(
        `${part} cast ${ballots} ballots and no candidate got a vote from them`,
      );
  }
  for (const [id, total] of Object.entries(result.totals)) {
    const parts =
      (result.namedVotes[id] ?? 0) +
      (result.countedVotes[id] ?? 0) +
      (result.placeVotes[id] ?? 0);
    if (total !== parts)
      faults.push(
        `${id === me ? "the player" : id} has ${total} votes, and the parts of the count add up to ${parts}`,
      );
  }
  if (sum(result.totals) === 0) faults.push("no candidate got a vote");
  return faults;
}

/**
 * Step 3's race: a contest the player can enter, a council seat first where
 * the place has one, an open seat first of those (the golden path is a
 * council race; owner, Oct 29: the player runs for six offices). A race takes
 * filings only while its window is open (the clerk's answer,
 * `playerMayFileFor`): with none open today, the character lives on a week at
 * a time until one opens, as a player waits for it.
 */
function waitForRace(): Enterable | undefined {
  // The path starts at 18: the player is the resident who turns 18 soonest, so
  // the check lives to the day after their birthday before it walks in to file.
  const born = w.core.people.get(me)!.birthDate;
  const eighteenth = `${Number(born.slice(0, 4)) + 18}${born.slice(4)}`;
  const enterableNow = () =>
    chooseRace(
      governmentView(w.core, me).contests.filter((c) =>
        c.checks.every((k) => k.met),
      ),
    );
  const from = w.core.date;
  // Whether any race here is one this player can enter in time is on the
  // elections calendar from the first day, by the clerk's own rules: a place
  // with none is not lived through to learn it.
  const api = coreAPI(w.core);
  const last = addDays(makeIsoDate(from), WAIT_WEEKS * 7);
  const ahead = allContests(api).filter(
    (c) =>
      c.filingDeadline >= from &&
      (c.filingOpens ?? from) <= last &&
      playerRaceReachable(api, c.id),
  );
  // What no wait inside the window changes: not the window opening, not the birthday.
  const barred = (c: ContestRow) =>
    checkEligibility(api, me, c.id)
      .filter(
        (k) =>
          !k.met &&
          k.window !== "before-open" &&
          !(k.metOn !== undefined && k.metOn <= c.filingDeadline),
      )
      .map((k) => k.rule);
  const mine = ahead.filter((c) => !barred(c).length);
  if (!mine.length) {
    tell(
      ahead.length
        ? `races open to residents by ${last}, none to this player: ${ahead
            .map((c) => `${c.title} (${barred(c).join(", ")})`)
            .join("; ")}`
        : `no race here takes filings by ${last}`,
    );
    return undefined;
  }
  const soon = addDays(makeIsoDate(from), SOON_WEEKS * 7);
  if (LATE && mine.some((c) => (c.filingOpens ?? from) <= soon)) {
    tell(`a race opens by ${soon}: a pull request plays this place`);
    return undefined;
  }
  if (w.core.date <= eighteenth) liveUntil(addDays(makeIsoDate(eighteenth), 1));
  let choice = enterableNow();
  while (w.core.date < last && !choice.race) {
    liveUntil(addDays(makeIsoDate(w.core.date), 7));
    choice = enterableNow();
  }
  if (choice.race) {
    if (w.core.date > from)
      tell(`no race open on ${from}; filing opened by ${w.core.date}`);
    tell(choice.why);
    return choice.race;
  }
  // What stood in the way, race by race: the checks the clerk's answer
  // found unmet.
  const unmet = governmentView(w.core, me)
    .contests.map(
      (c) =>
        `${c.contest.id}: ${c.checks
          .filter((k) => !k.met)
          .map((k) => k.rule)
          .join("+")}`,
    )
    .slice(0, 6);
  tell(
    `no contest the player can enter by ${w.core.date} (${unmet.join("; ") || "no contests listed"})`,
  );
  return undefined;
}

/**
 * A player in no party joins one first, from the Party menu, where its line on
 * the ballot asks fewer signatures than running alone does (a North Carolina
 * county seat asks an unaffiliated candidate for 336 and a party's for none).
 */
function joinToFile(enterable: Enterable): void {
  const api = coreAPI(w.core);
  const party = governmentView(w.core, me).party;
  if (!party || party.member) return;
  const asks = (name: string | null) =>
    petitionAskedOf(api, enterable.contest.id, name) ?? 0;
  const alone = asks(null);
  const least = party.parties
    .map((row) => ({ ...row, asks: asks(row.name) }))
    .sort((a, b) => a.asks - b.asks)[0];
  if (!least || least.asks >= alone) return;
  joinPartyAs(w.core, me, least.id);
  tell(
    `joined the ${least.name}: ${least.asks} signatures asked of its line, ${alone} of a candidate alone`,
  );
}

/** Steps 3 to 5: file for a contest the player can enter, campaign, live to the election and read it. */
function stand(enterable: Enterable): {
  held: boolean;
  takesOffice: string | null;
} {
  joinToFile(enterable);
  let visit = openBenchFilingVisit(
    w.core,
    me,
    enterable.filingOffice.filedWith,
    0,
  );
  const pick = visit.visit.choices.find(
    (row) =>
      row.action.kind === "pick" &&
      row.action.contestId === enterable.contest.id,
  );
  if (pick) visit = chooseAtCounter(w.core, visit, pick.key);
  const file = visit.visit.choices.find((row) => row.action.kind === "file");
  // A window that is open, with every rule met, and a counter that offers no
  // way to file is a world nobody can get on a ballot in: the check fails here
  // rather than reading as one more lost race (E8, Dec 3: since about Nov 17
  // the counter had no lines and no player could file).
  if (!file)
    throw new Error(
      `The counter offered no filing choice for ${enterable.contest.title} on ${w.core.date}, with its window open and every rule met: the clerk's counter is silent.`,
    );
  // The player files on a platform, as the counter asks: their own views on
  // the questions the office decides (the stances a world candidate of their
  // views would run on), so their doors, events and forums have something to
  // say.
  const platform = candidatePlatform(
    coreAPI(w.core),
    me,
    null,
    contestPositions(coreAPI(w.core), enterable.contest),
  ).map((stance) => `${stance.question}=${stance.position}`);
  // The party the player belongs to goes on the papers, as the counter's screen sends it.
  visit = chooseAtCounter(w.core, visit, file.key, {
    platform,
    party: visit.overlay?.party ?? null,
  });
  tell(`platform ${platform.join(", ") || "none"}`);
  tell(
    `filed ${enterable.contest.title} with ${enterable.filingOffice.filedWith}: ${(visit.result as { status?: string } | undefined)?.status ?? "no filing"}`,
  );
  if (!visit.result)
    throw new Error(`The counter took the filing and gave no answer.`);
  running = enterable.contest.id;
  stillMe();
  const filing = governmentView(w.core, me).filings.find(
    (row) => row.contestId === enterable.contest.id,
  );
  if (!filing)
    throw new Error(
      `The clerk took the filing for ${enterable.contest.title}, and the player has no filing in the race.`,
    );
  proof.set("filed", filing.id);
  const week = {
    doors: 0,
    reached: 0,
    raised: 0,
    events: 0,
    forums: 0,
    donorMeetings: 0,
    weeks: 0,
  };
  // An outing the game would not let the player take, by kind and how often.
  const refused = new Map<string, number>();
  const go = (kind: string) => {
    const out = outing(filing.id, kind);
    if (!out) {
      refused.set(kind, (refused.get(kind) ?? 0) + 1);
      return false;
    }
    week.doors += out.doorsKnocked;
    week.reached += out.reached;
    week.raised += out.raisedMinor;
    if (kind === "event") week.events += 1;
    if (kind === "forum") week.forums += 1;
    if (kind === "donor-meeting") week.donorMeetings += 1;
    return true;
  };
  // Step 4: campaign. Filing is a petition: the player asks at the doors
  // three evenings a week until it holds the signatures the law asks or the
  // deadline comes. Where the race's voters live outside the town as well,
  // the doors alone can't reach enough of them, so the player raises money
  // and pays circulators, as the campaign screen offers.
  const api = coreAPI(w.core);
  const filingNow = () => filingOf(api, filing.id)!;
  // It is minded to the last day: a signer who leaves the roll is struck by the
  // clerk, and the campaign's target rises by one for each (Watertown,
  // Massachusetts: 20 of 20 held in August, 19 good in October).
  while (petitionCirculating(api, filing.id)) {
    const due = petitionOf(api, filing.id)!.due;
    const short = () =>
      petitionCirculating(api, filing.id) &&
      petitionOf(api, filing.id)!.signed < signaturesToGather(api, filing.id);
    const gathering = short();
    for (let evening = 0; evening < 3 && short(); evening++)
      // A petition is out and its candidate can't knock on a door: nobody
      // could gather the names, so the check fails here.
      if (!go("canvass"))
        throw new Error(
          `The petition for ${enterable.contest.title} is out until ${due} and on ${w.core.date} no door can be knocked.`,
        );
    if (gathering && petitionView(api, filing.id)?.outside) {
      go("raise-money");
      go("donor-meeting");
      const free = freeMinor(campaignFor(api, filing.id));
      if (free > 0 && petitionCirculating(api, filing.id))
        campaignAct(
          w.core,
          me,
          {
            filingId: filing.id,
            kind: "circulators",
            amountMinor: free,
          },
          12 * 60,
        );
    }
    if (w.core.date >= due) {
      liveUntil(addDays(makeIsoDate(due), 1));
      break;
    }
    const next = addDays(makeIsoDate(w.core.date), gathering ? 4 : 7);
    liveUntil(next <= due ? next : makeIsoDate(due));
  }
  const petition = petitionOf(api, filing.id);
  if (petition) {
    tell(
      `petition: ${petition.signed} of ${petition.needed} signatures by ${w.core.date}; doors knocked ${week.doors}, reached ${week.reached}, raised $${Math.round(week.raised / 100)}`,
    );
    // The clerk checks it the morning after it is due.
    if (filingNow().status === "petitioning")
      liveUntil(addDays(makeIsoDate(petition.due), 2));
  }
  tell(`the clerk's answer: ${filingNow().status}`);
  stillMe();
  // Then the campaign itself, every week to election day, as a player who
  // means to win spends it: three evenings at the doors (each one asking
  // for the vote now the petition is in), an evening of calls to donors, an
  // event, and a forum one week and a donor meeting the next, where the
  // campaign can hold them. It ends early for a name off the ballot.
  const day = enterable.contest.electionDate;
  while (
    addDays(makeIsoDate(w.core.date), 7) <= day &&
    filingNow().status === "on-ballot"
  ) {
    for (const kind of [
      "canvass",
      "canvass",
      "raise-money",
      "canvass",
      "event",
      week.weeks % 2 ? "donor-meeting" : "forum",
    ])
      go(kind);
    week.weeks += 1;
    const next = addDays(makeIsoDate(w.core.date), 7);
    liveUntil(next <= day ? next : makeIsoDate(day));
  }
  const pledged = api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("pledges")
    .query("byCandidate", [me]) as unknown as {
    contestId: string;
    voterId: string;
  }[];
  // Who said yes at a door, read now: the race's first campaign turn after election day drops them.
  const yesVoters = new Set(
    pledged
      .filter((p) => p.contestId === enterable.contest.id)
      .map((p) => p.voterId),
  );
  tell(
    `campaign ${week.weeks} weeks: doors ${week.doors}, reached ${week.reached}, raised $${Math.round(week.raised / 100)}, events ${week.events}, forums ${week.forums}, donor meetings ${week.donorMeetings}, door yes ${yesVoters.size}`,
  );
  if (refused.size)
    tell(
      `outings the game refused: ${[...refused].map(([kind, n]) => `${kind} ${n}`).join(", ")}`,
    );
  // The player's own doors, not the campaign's count: volunteers' doors are in
  // that one, and it grows for a candidate who never leaves home.
  if (week.doors > 0)
    proof.set("campaigned", `${filing.id}, ${week.doors} doors of their own`);
  // Step 5: live to the election day, then read election night.
  // A primary that ended the player's race is their election, and the wait
  // for the general is somebody else's.
  // A body's at-large seats up on one day hold one primary, kept under the
  // group's first seat (`holdPrimary` in voting.ts), whichever seat the player
  // filed for.
  const group = atLargeGroup(api, enterable.contest);
  const primaryId = `primary-result:${group[0]!.id}`;
  const primary = (
    w.core.durableLog.get(primaryId as never) as unknown as
      | {
          facts: {
            votes: string;
            namedVotes: string;
            method: string;
            outIds: string;
          };
        }
      | undefined
  )?.facts;
  const party = filingNow().party ?? null;
  const everybody = primary?.method.startsWith("top-") ?? false;
  // A party's primary holds its own candidates; a top-two or top-four one holds everybody.
  if (primary && (party || everybody)) {
    const votes = JSON.parse(primary.votes) as Record<string, number>;
    const filings = group.flatMap((row) => filingsInContest(api, row.id));
    // The record holds every party's votes together: the player's race is
    // their own party's names, and only those can put them out.
    const field = Object.fromEntries(
      filings
        .filter((row) => everybody || row.party === party)
        // On the ballot that day: still on it, put out by this primary, or voted for.
        .filter(
          (row) =>
            row.status === "on-ballot" ||
            row.personId in votes ||
            (JSON.parse(primary.outIds) as string[]).includes(row.personId),
        )
        .map((row) => [row.personId, votes[row.personId] ?? 0]),
    );
    tell(
      `the primary (${primary.method}${everybody ? "" : `, ${party}`}; ${group.length} seat${group.length > 1 ? `s, kept under ${group[0]!.id === enterable.contest.id ? "the player's" : "another seat"}` : ""}): ${votesSaid(field)}; ${sum(votes)} votes in every party's, ${primary.namedVotes} of them from people the world names`,
    );
    const names = Object.keys(field).length;
    const among = everybody ? "it" : `the ${party} primary`;
    // Every counted voter who takes part in a party's own primary gives each of
    // its names a share (`countedShareRule`), so there a name with no entry has
    // lost its votes. People the world names pick one name each, so they alone
    // can leave a name out; so can a top-two primary's party labels.
    const counted = sum(field) > Number(primary.namedVotes);
    if (sum(field) === 0 && names > 1)
      miscounted.push(`${primaryId}: nobody got a vote in ${among}`);
    else if (!(me in votes) && names > 1 && counted && !everybody)
      miscounted.push(
        `${primaryId}: the player has no votes on record in ${among}, and its other names have ${sum(field)}`,
      );
    else if ((votes[me] ?? 0) > 0) proof.set("votes counted", primaryId);
    else tell(`the player got no vote in ${among}`);
  }
  if (filingNow().status !== "on-ballot")
    return { held: false, takesOffice: null };
  liveUntil(day);
  liveUntil(addDays(makeIsoDate(day), 1));
  const races = electionResults(w.core, me);
  // A body's at-large seats up on one day are one race (`atLargeGroup`): the
  // count seats the top finishers, each holder keeping their own seat first,
  // so a player who tops the field can be seated in another seat's contest
  // than the one they filed in. They won if any seat of the race is theirs.
  const race = group.map((c) => resultOf(api, c.id));
  const seated = race.find((row) => row?.winnerId === me);
  const result = seated ?? resultOf(api, enterable.contest.id);
  const won = !!seated;
  tell(
    `election night ${day}: ${races.length} races, ${won ? "the player won" : "the player did not win"}; ${result ? votesSaid(result.totals) : "no result on record"}`,
  );
  if (result && me in result.totals) {
    const faults = countFaults(result, group.length);
    tell(
      `the count by part: ${partsOf(result)
        .map(
          (row) => `${row.part} ${row.votes} votes of ${row.ballots} ballots`,
        )
        .join(", ")}`,
    );
    if (faults.length)
      miscounted.push(...faults.map((fault) => `${result.id}: ${fault}`));
    else if (result.totals[me]! > 0) proof.set("votes counted", result.id);
    else {
      // A primary the player came through does not speak for this count.
      proof.delete("votes counted");
      tell("the player got no vote");
    }
  }
  // Whether the door yeses voted more than their neighbors, read from the race's own ballots.
  if (yesVoters.size) {
    const ballots = (
      coreAPI(w.core)
        .moduleState(VOTING_MODULE_ID)
        .table("ballots")
        .query("byContest", [enterable.contest.id]) as unknown as BallotRow[]
    ).filter((b) => b.voterId !== me);
    const share = (rows: readonly BallotRow[]) =>
      rows.length
        ? `${Math.round((100 * rows.filter((b) => b.voted).length) / rows.length)}% of ${rows.length} voted`
        : "none on the ballots";
    tell(
      `door yes turnout: those who said yes at a door ${share(ballots.filter((b) => yesVoters.has(b.voterId)))}; the other adults on the race's ballots ${share(ballots.filter((b) => !yesVoters.has(b.voterId)))}`,
    );
  }
  stillMe();
  return { held: won, takesOffice: won ? (result?.takesOffice ?? null) : null };
}

/**
 * Steps 6 to 8: a member of a body writes a bill and the body votes. `own` is
 * the life that won the seat, which also lives on to see its law in force.
 */
function legislate(holder: string, own: boolean) {
  const seat = seatView(w.core, holder);
  const votesOnBills = seat.bodies.filter(
    (row) => !("byRequest" in row && row.byRequest),
  );
  const body =
    votesOnBills.find((row) =>
      upcomingMeeting(coreAPI(w.core), row.officeId),
    ) ?? votesOnBills[0]!;
  const wage = seat.amounts.find((a) => a.series === "minimum-wage");
  since = w.core.date;
  let bill = seatAct(w.core, holder, {
    kind: "draft",
    officeId: body.officeId,
    series: "minimum-wage",
    value: (wage?.current ?? 0) + 200,
  }) as { id: string; number: string; status: string };
  // Where the state rules a local wage out, a cataloged policy instead.
  for (const question of seat.questions) {
    if (bill.status !== "blocked") break;
    bill = seatAct(w.core, holder, {
      kind: "draft",
      officeId: body.officeId,
      question,
      value: 1,
    }) as { id: string; number: string; status: string };
  }
  // Step 7: the member sets a favor to offer a colleague and talks to them
  // about the bill; the colleague decides it from their own position.
  const colleague = officeView(w.core, holder).deals.find(
    (row) => row.billId === bill.id,
  )?.colleagues[0]?.key;
  if (colleague) {
    colleagueDeal(w.core, holder, colleague, "favor");
    officeActHandlers(officeHost)["talk-to-colleague"](
      coreAPI(w.core),
      holder,
      { targetId: colleague } as never,
    );
  }
  // Drafting puts the bill on the body's next agenda (office-day).
  // A legislature sits in session windows, with no agenda to be put on: the
  // member asks the majority leader to schedule the bill, who answers from
  // their party, their tie to the member and their own traits.
  let leaderDate: string | undefined;
  if (
    !(bill as { agendaDate?: string }).agendaDate &&
    bill.status === "drafted"
  )
    try {
      let request = askLeaderForHearing(coreAPI(w.core), holder, bill.id);
      tell(
        `the majority leader ${request.granted ? `put it on the floor for ${request.scheduledFor}` : "left it off the floor"}`,
      );
      // A refused member goes back to the leader with something to offer: the
      // talk carries the deal, and an accepted one is read in the new answer.
      for (const deal of request.granted ? [] : ["favor", "back-their-item"]) {
        try {
          colleagueDeal(w.core, holder, request.leaderId, deal);
          officeActHandlers(officeHost)["talk-to-colleague"](
            coreAPI(w.core),
            holder,
            { targetId: request.leaderId } as never,
          );
        } catch (error) {
          tell(`no offer to the leader: ${(error as Error).message}`);
          break;
        }
        request = askLeaderForHearing(coreAPI(w.core), holder, bill.id);
        if (request.offer) {
          tell(
            `the leader accepted ${request.offer.kind} (${request.offer.obligationId}) and ${request.granted ? `put it on the floor for ${request.scheduledFor}` : "still left it off the floor"}`,
          );
          break;
        }
      }
      leaderDate = request.scheduledFor ?? undefined;
    } catch (error) {
      tell(`no leader to ask: ${(error as Error).message}`);
    }
  const date =
    (bill as { agendaDate?: string }).agendaDate ?? leaderDate ?? w.core.date;
  liveUntil(addDays(makeIsoDate(date), 2));
  const vote = () => {
    const floor = votesNow();
    const heard = committeeRecords(coreAPI(w.core), bill.id).at(-1);
    return floor.length || (heard?.heard && heard.yes + heard.no > 0);
  };
  const votesNow = () =>
    seatView(w.core, holder).bills.find((b) => b.bill.id === bill.id)?.votes ??
    [];
  // A body can carry a bill over to a later meeting: live on up to half a year for its vote.
  for (let week = 0; week < 26 && !vote(); week++)
    liveUntil(addDays(makeIsoDate(w.core.date), 7));
  if (vote())
    proof.set(
      "bill voted on",
      `${bill.id}${votesNow().length ? "" : " (a committee's vote, not the whole body's)"}`,
    );
  // A law it made takes effect on its own date: live until then (step 9).
  const lawEffective = () =>
    (
      coreAPI(w.core)
        .moduleState(LAWS_MODULE_ID)
        .table("laws")
        .rows() as unknown as {
        effectiveDate: string;
        terms?: { enactedBy?: string; enactedByBill?: string };
      }[]
    )
      // The bill's own law: numbers repeat across years, its id does not.
      .filter((law) => law.terms?.enactedByBill === bill.id)
      .map((law) => law.effectiveDate)
      .sort()
      .at(-1);
  // A passed bill waits on its executive (a mayor or governor has days to
  // sign), and an enacted law is recorded on its own date: live on a week at
  // a time, up to five months, until its law exists.
  let effective = lawEffective();
  for (let week = 0; own && week < 22 && !effective; week++) {
    const status = seatView(w.core, holder).bills.find(
      (b) => b.bill.id === bill.id,
    )?.bill.status;
    if (status !== "passed" && status !== "enacted") break;
    liveUntil(addDays(makeIsoDate(w.core.date), 7));
    effective = lawEffective();
  }
  if (own)
    tell(
      `its law takes effect ${effective ?? "never"} (checked ${w.core.date})`,
    );
  // Step 10 needs the press to print the law and its readers to take it in:
  // live three months past the day it took effect.
  // A reader forgets a story's key after the news's retention days (30), so
  // the check looks every week at first, keeps the steps it has seen, and stops
  // living on once it has seen this one.
  if (own && effective)
    for (const days of [7, 14, 21, 28, 35, 42, 60, 90]) {
      if (seen.has(10)) break;
      liveUntil(addDays(makeIsoDate(effective), days));
      for (const row of reachedSteps(w.core, me, since)) seen.add(row.step);
    }
  // Step 11 (behind GOLDEN_PATH_TO_NEXT_ELECTION=1, since it lives years on):
  // live through the next election for the seat, the ballots keeping why.
  if (own && effective && process.env.GOLDEN_PATH_TO_NEXT_ELECTION === "1") {
    const api = coreAPI(w.core);
    const terms = api
      .moduleState("core2-offices-v1")
      .table("terms")
      .query("byPerson", [holder]) as unknown as {
      seatId: string;
      status: string;
      endDate: string | null;
    }[];
    const term = terms.find((row) => row.status === "serving");
    const next = (
      api
        .moduleState("core2-elections-v1")
        .table("contests")
        .rows() as unknown as ContestRow[]
    )
      .filter((c) => c.seatId === term?.seatId && c.electionDate > w.core.date)
      .map((c) => c.electionDate)
      .sort()[0];
    if (next) {
      setBookkeeping(true);
      liveUntil(next);
      liveUntil(addDays(makeIsoDate(next), 1));
      tell(`lived through the ${next} election for the seat`);
    } else tell("no later election for the seat");
  }
  const after = seatView(w.core, holder).bills.find(
    (b) => b.bill.id === bill.id,
  );
  const committee = committeeRecords(coreAPI(w.core), bill.id).at(-1);
  const tally = billTally(after?.votes ?? [], committee);
  tell(`${body.title} bill ${bill.number}: ${after?.bill.status} (${tally})`);
}

/**
 * A second life, begun the way Advanced's "Play as" begins one in the same
 * town: a sitting member of a body with a meeting ahead, the town's own bodies
 * first, drawn by the seed.
 */
function secondLife(): string {
  const api = coreAPI(w.core);
  const seats = officeholders(w.core)
    .filter((row) => row.personId !== me)
    .flatMap((row) => {
      const body = seatView(w.core, row.personId).bodies.find(
        (b) =>
          !("byRequest" in b && b.byRequest) &&
          upcomingMeeting(api, b.officeId),
      );
      return body ? [{ ...row, body: body.title }] : [];
    });
  const local = seats.filter(
    (row) => row.level !== "state" && row.level !== "federal",
  );
  const from = local.length ? local : seats;
  if (!from.length)
    throw new Error(
      "Nobody in this world sits on a body with a meeting ahead.",
    );
  const drawn = createHash("sha256").update(`${seed}:second life`).digest();
  const pick = from[drawn.readUInt32BE(0) % from.length]!;
  personOrFillIn(w.core, pick.personId);
  running = undefined;
  player.select(pick.personId);
  tell(
    `a second life, by Advanced's Play as: ${pick.title}, ${pick.body} (${pick.personId})`,
  );
  return pick.personId;
}

// The draw: the runner's place first, then this seed's own next draws, each
// place with no race to enter passed over by name.
let race: Enterable | undefined;
for (let draw = 0; draw < DRAWS && !race; draw++) {
  startLife(
    draw
      ? drawPlace(seed, `draw ${draw + 1}`).key
      : (process.env.GOLDEN_PATH_PLACE_KEY ?? drawPlace(seed, "draw 1").key),
  );
  race = waitForRace();
  if (!race) tell(`passed over ${w.place.displayName ?? w.place.key}`);
}
if (!race)
  throw new Error(
    `No race opened for the player in any of ${DRAWS} drawn places within ${WAIT_WEEKS} weeks.`,
  );
stillMe();
const { held, takesOffice } = stand(race);
stillMe();

/** The person whose bill the steps after the election are. */
let member: string | undefined;
if (held && takesOffice) {
  liveUntil(addDays(makeIsoDate(takesOffice), 1));
  if (
    seatView(w.core, me).bodies.some((b) => !("byRequest" in b && b.byRequest))
  ) {
    member = me;
    legislate(me, true);
    stillMe();
  } else tell("the player won a seat on no body that votes");
}
if (!proof.has("bill voted on")) {
  member = secondLife();
  legislate(member, false);
}

const steps = [
  ...new Set([
    ...seen,
    ...reachedSteps(w.core, me, since).map((row) => row.step),
    ...(member
      ? reachedSteps(w.core, member, since).map((row) => row.step)
      : []),
  ]),
].sort((a, b) => a - b);
const eleventh = [me, ...(member ? [member] : [])]
  .flatMap((id) => reachedSteps(w.core, id, since))
  .find((row) => row.step === 11);
if (eleventh)
  tell(
    `step 11: ballot ${eleventh.recordIds[0]} weighed ${eleventh.recordIds[1]}`,
  );
const ninth = [me, ...(member ? [member] : [])]
  .flatMap((id) => reachedSteps(w.core, id, since))
  .find((row) => row.step === 9);
if (ninth) tell(`step 9: law read, ${ninth.recordIds[0]}`);
tell(`the character's day ended ${w.core.date}`);
tell(
  lives.size === 1
    ? `one life files, runs and is counted: ${me}`
    : `the player changed: ${[...lives].join(", ")}`,
);
const place = w.place.displayName ?? w.place.key;
console.log(
  `path-check: ${place} (${w.place.key}), seed ${seed}; steps reached ${steps.join(", ") || "none"}; furthest ${steps.at(-1) ?? "none"}. ${log.join("; ")} (${((performance.now() - started) / 1000).toFixed(0)} s)`,
);
for (const step of asked)
  console.log(`path-check: ${step}: ${proof.get(step) ?? "NOT REACHED"}`);
for (const fault of miscounted)
  console.log(`path-check: A COUNT LOST ITS VOTES: ${fault}`);
if (
  asked.some((step) => !proof.has(step)) ||
  miscounted.length ||
  lives.size !== 1
)
  process.exit(1);
