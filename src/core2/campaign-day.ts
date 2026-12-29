/**
 * A campaign day for the player (owner, Oct 14, 2026): a handful of choices,
 * each an act read from the records, no more than that. Knock on doors in a
 * neighborhood, hold an event, host a forum, give an interview, raise money,
 * meet donors at a supporter's house party, rest.
 *
 * Nothing here is a new mechanic. Each choice runs an engine's own act
 * (`knockDoors`, `holdEvent`, the meetings engine's `holdTownHall`,
 * `requestInterview`, `askForDonation`, `holdDonorMeeting`) with the player's
 * own hours; availability is read from the records the engines keep (doors
 * knocked, the campaign's cash, the town halls held, the press desk's week, the gifts
 * already given). No choice is decided by a roll. Choices carry ids and
 * numbers only; the English engine words them.
 */
import { daysBetweenText as daysBetween } from "./kernel/dates";
import { campaignParameter } from "./campaign-data";
import {
  CAMPAIGNS_MODULE_ID,
  CANVASS_MESSAGE_KIND,
  type MessageRow,
  causeSummariesOf,
  donationAnswer,
  askPlayerForMoney,
  type DonationWhy,
  unitPrice,
  askCircleToSign,
  askToSign,
  campaignFor,
  doorsKnockedOf,
  endorsementsOf,
  eveningMoneyMinor,
  townDoorCount,
  giftOf,
  donorMeetingHost,
  holdDonorMeeting,
  hostCircle,
  holdEvent,
  knockDoors,
  reachablePeople,
  rentVenue,
  type CampaignRow,
  type CauseRow,
  type PollRow,
  raceContestIds,
} from "./modules/campaigns";
import type { ContestRow, FilingRow } from "./modules/elections";
import {
  ELECTIONS_MODULE_ID,
  petitionCirculating,
  campaigning,
  raceAhead,
} from "./elections-reads";
import { VOTING_MODULE_ID, resultOf } from "./modules/voting";
import {
  answerInterview,
  interviewsFor,
  newsworthiness,
  raceAudienceShare,
  outletsHere,
  pressParameter,
  requestInterview,
  weekCount,
  type InterviewAnswer,
  type InterviewRow,
} from "./modules/press";
import {
  MEETINGS_MODULE_ID,
  holdTownHall,
  townHallId,
  type TownHallRow,
} from "./modules/meetings";
import type { CoreAPI, CoreState } from "./types";
import type { ModuleRow } from "./module-data";

export type CampaignDayKind =
  | "canvass"
  | "event"
  | "forum"
  | "interview"
  | "raise-money"
  | "donor-meeting"
  | "rest";

interface DayChoiceBase {
  readonly filingId: string;
  /** The player's hours the choice takes (a parameter, not a roll). */
  readonly hours: number;
  /** Whether the records let the player take it today. */
  readonly available: boolean;
}

export type CampaignDayChoice =
  | (DayChoiceBase & {
      readonly kind: "canvass";
      readonly facts: {
        /** The town's households, full and counted. */
        readonly households: number;
        /** Households whose door the campaign has not knocked yet. */
        readonly doorsLeft: number;
        /** Every door knocked so far, a second pass included. */
        readonly doorsKnocked: number;
        readonly doorsThisShift: number;
      };
    })
  | (DayChoiceBase & {
      readonly kind: "event";
      readonly facts: {
        readonly venuePriceMinor: number;
        readonly cashMinor: number;
        readonly platformStances: number;
      };
    })
  | (DayChoiceBase & {
      readonly kind: "forum";
      readonly facts: {
        /** The evening's venue, the same hall an event rents. */
        readonly venuePriceMinor: number;
        readonly cashMinor: number;
        /** Whether the town's public meetings are kept (the meetings engine). */
        readonly meetingsKept: boolean;
        /** The stances the candidate answers from; a question it does not hold is declined. */
        readonly platformStances: number;
        /** The town hall the candidate already hosted today, if any: one a day. */
        readonly heldTodayId: string | null;
      };
    })
  | (DayChoiceBase & {
      readonly kind: "interview";
      readonly facts: {
        /** Interviews an outlet has invited the player to answer. */
        readonly invitedInterviewIds: readonly string[];
        /** Outlets with room this week that would take the ask. */
        readonly outlets: readonly {
          readonly outletId: string;
          readonly roomLeft: number;
        }[];
        /** Outlets here; of them, those that already interviewed the candidate and those with no room left this week. */
        readonly outletsHere: number;
        readonly outletsDone: number;
        readonly outletsFull: number;
      };
    })
  | (DayChoiceBase & {
      readonly kind: "raise-money";
      readonly facts: {
        readonly peopleLeft: number;
        readonly reachable: number;
        readonly giftsSoFar: number;
        readonly asksThisSession: number;
      };
    })
  | (DayChoiceBase & {
      readonly kind: "donor-meeting";
      readonly facts: {
        /** The candidate's warmest backer who would host, or null when nobody would. */
        readonly hostId: string | null;
        /** The adults of the host's own circle who could come (the campaign's own list is invited beside them). */
        readonly hostCircle: number;
        /** Donor meetings already held for the campaign. */
        readonly heldSoFar: number;
      };
    })
  | (DayChoiceBase & {
      readonly kind: "rest";
      readonly facts: Record<string, never>;
    });

export interface CampaignDayResult {
  readonly kind: CampaignDayKind;
  readonly filingId: string;
  readonly date: string;
  readonly hours: number;
  /** Cause rows (record ids) the act wrote: doors answered, an event's audience. */
  readonly causeIds: readonly string[];
  readonly doorsKnocked: number;
  /** People asked for money (raise-money). */
  readonly asked: number;
  /** Gift rows (`filingId|donorId`) that grew, and the minor units they added. */
  readonly giftIds: readonly string[];
  /** Each person asked for money, with what they gave or why not (raise-money, donor-meeting). */
  readonly answers: readonly {
    readonly personId: string;
    readonly givenMinor: number;
    readonly why: DonationWhy;
  }[];
  readonly raisedMinor: number;
  /** The id the journal entry for the event's or forum's venue names as its source (`sourceRef.id`, kind `campaigns:purchase`). */
  readonly eventMoneyId: string | null;
  /** The forum's town hall row (meetings engine): who came, what they asked, what the host answered. */
  readonly townHall: TownHallRow | null;
  readonly interview: InterviewRow | null;
  /** The donor meeting held (donor-meeting): its event id, the host and the guests who came. */
  readonly donorMeeting: {
    readonly id: string;
    readonly hostId: string;
    readonly guestIds: readonly string[];
  } | null;
}

export interface CampaignDayOptions {
  readonly callMinute?: number;
  /** For `raise-money`: the one person the player picked to ask. */
  readonly askPersonId?: string;
  /** For `interview`: which outlet to ask (default: the first with room). */
  readonly outletId?: string;
  /** For `interview`: the player's answers; leave out to answer later with `answerInterview`. */
  readonly answers?: readonly InterviewAnswer[];
  /** For `interview`: answer an invitation already waiting. */
  readonly interviewId?: string;
  /**
   * For `forum`: the player's answers by question (questions left out are
   * declined); leave out to answer from the platform, declining what it does
   * not hold.
   */
  readonly forumAnswers?: Readonly<Record<string, number | null>>;
  /**
   * A world candidate's day (rivals take the same choices as
   * the player): the same acts for any living candidate on the ballot, whose
   * money and doors the campaign engine runs, never the controlled person's.
   */
  readonly world?: boolean;
  /** The hours this day takes, where a candidate's own day leaves fewer or more than the player's. */
  readonly hours?: number;
}

const HOURS_PARAMETER: Readonly<Record<CampaignDayKind, string>> = {
  canvass: "playerCanvassHours",
  event: "playerEventHours",
  forum: "playerForumHours",
  interview: "playerInterviewHours",
  "raise-money": "playerCallTimeHours",
  "donor-meeting": "playerDonorMeetingHours",
  rest: "playerRestHours",
};

const elections = (api: CoreAPI, name: string) =>
  api.moduleState(ELECTIONS_MODULE_ID).table(name);
const ageOn = (birthDate: string, date: string) =>
  Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4));

/** The doors the campaign engine's canvass walks: the town's households, full and counted, less rooms in institutions. */
function townHouseholdCount(api: CoreAPI): number {
  return api.moduleState(CAMPAIGNS_MODULE_ID).table("town").get("town")
    ? townDoorCount(api)
    : 0;
}

/** Whether the town has a door to knock: `townHouseholdCount` above zero. */
function townHasDoor(api: CoreAPI): boolean {
  return townHouseholdCount(api) > 0;
}

/**
 * Whether a filing's race is live for campaigning: it is ahead (`raceAhead`)
 * and its count is not yet recorded. The general's count is the contest's
 * `result:` row; a primary keeps its own `primary-result:` record, so a
 * primary's winner stays live for the general after the primary is counted.
 */
export function raceLive(
  api: CoreAPI,
  filing: Readonly<Pick<FilingRow, "status" | "contestId">>,
): boolean {
  // A world without the voting module has no counts to read.
  return (
    raceAhead(api, filing) &&
    !(
      api.state.modules.has(VOTING_MODULE_ID) && resultOf(api, filing.contestId)
    )
  );
}

function contextOf(api: CoreAPI, filingId: string, world = false) {
  const filing = elections(api, "filings").get(filingId) as unknown as
    FilingRow | undefined;
  if (!filing) throw new Error(`No filing ${filingId}`);
  const contest = elections(api, "contests").get(
    filing.contestId,
  ) as unknown as ContestRow;
  const open =
    campaigning(filing) &&
    raceLive(api, filing) &&
    (world
      ? !!api.state.people.get(filing.personId)?.alive &&
        filing.personId !== (api.state as CoreState).playerId
      : filing.personId === (api.state as CoreState).playerId) &&
    filing.filedOn <= api.state.date &&
    api.state.date <= contest.electionDate;
  return { filing, contest, open };
}

/** The room an outlet has left this week, by the press desk's own count. */
function weekRoom(api: CoreAPI, outletId: string): number {
  return Math.max(
    0,
    pressParameter("interviewsPerWeek") - weekCount(api, outletId),
  );
}

/** Whether one reachable person could be asked for money today: a living adult who hasn't given. */
function askableFor(api: CoreAPI, campaign: CampaignRow) {
  const adultAge = api.parameter("votingAge");
  return (id: string) => {
    const person = api.state.people.get(id);
    return (
      !!person?.alive &&
      person.tier !== "husk" &&
      ageOn(person.birthDate, api.state.date) >= adultAge &&
      !giftOf(api, campaign.filingId, id)
    );
  };
}

/** The people the player can pick to call today: reachable adults who haven't given. */
export function peopleToCall(api: CoreAPI, filingId: string): string[] {
  return peopleToAsk(api, campaignFor(api, filingId)).askable;
}

/** Who the player could ask for money today: reachable adults who haven't given. */
function peopleToAsk(api: CoreAPI, campaign: CampaignRow, world = false) {
  // The controlled person's money moves only by their own choice, so a world
  // candidate's asks skip them.
  const playerId = (api.state as CoreState).playerId;
  const askableId = askableFor(api, campaign);
  const pool = reachablePeople(api, campaign).filter(
    (id) => !world || id !== playerId,
  );
  const askable = pool.filter((id) => askableId(id));
  return { pool, askable };
}

/** Whether anyone is left to ask: `peopleToAsk`'s askable list not empty, read to the first one. */
function anyoneToAsk(api: CoreAPI, campaign: CampaignRow, world: boolean) {
  const playerId = (api.state as CoreState).playerId;
  const askableId = askableFor(api, campaign);
  return reachablePeople(api, campaign).some(
    (id) => (!world || id !== playerId) && askableId(id),
  );
}

/**
 * The interview choice's facts: the invitations waiting and the outlets with
 * room this week that would take the ask. The candidate's interviews for this
 * race are read once, from their own index, and television's bar
 * (`newsworthiness`) once, at the first station.
 */
function interviewFacts(api: CoreAPI, filing: FilingRow) {
  const theirs = interviewsFor(api, filing.personId, filing.id);
  const invitedInterviewIds = theirs
    .filter((i) => i.status === "invited")
    .map((i) => i.id);
  let worth: number | undefined;
  const newsworth = () => (worth ??= newsworthiness(api, filing));
  let outletsDone = 0,
    outletsFull = 0;
  const here = outletsHere(api);
  const outlets = here.flatMap((outlet) => {
    const roomLeft = weekRoom(api, outlet.id);
    const done = theirs.some(
      (i) => i.outletId === outlet.id && i.status !== "declined",
    );
    if (done) outletsDone += 1;
    else if (roomLeft <= 0) outletsFull += 1;
    // A station weighs the candidate against its own audience.
    const bar =
      outlet.kind !== "television" ||
      newsworth() * raceAudienceShare(api, outlet, filing.contestId) >=
        pressParameter("televisionBar");
    return roomLeft > 0 && !done && bar
      ? [{ outletId: outlet.id, roomLeft }]
      : [];
  });
  return {
    invitedInterviewIds,
    outlets,
    outletsHere: here.length,
    outletsDone,
    outletsFull,
  };
}

/**
 * Whether an interview is open today: an invitation waiting, else an outlet
 * with room that has not had the candidate and (television) finds them known
 * enough, read to the first one. Television's bar is read only for a station
 * that would otherwise take the ask.
 */
function interviewOpen(api: CoreAPI, filing: FilingRow): boolean {
  const theirs = interviewsFor(api, filing.personId, filing.id);
  if (theirs.some((i) => i.status === "invited")) return true;
  let worth: number | undefined;
  for (const outlet of outletsHere(api)) {
    if (weekRoom(api, outlet.id) <= 0) continue;
    if (theirs.some((i) => i.outletId === outlet.id && i.status !== "declined"))
      continue;
    if (outlet.kind !== "television") return true;
    if (
      (worth ??= newsworthiness(api, filing)) *
        raceAudienceShare(api, outlet, filing.contestId) >=
      pressParameter("televisionBar")
    )
      return true;
  }
  return false;
}

/**
 * The donor meeting's host for the day's choices: the player's own day names
 * one (`donorMeetingHost`, which reads the circle's views and keeps their
 * opening records); a world candidate's day reads none.
 */
function dayHost(
  api: CoreAPI,
  campaign: CampaignRow,
  world: boolean,
): string | null {
  // A world candidate's day (`rivalDay`) never takes the donor meeting, so
  // their turn reads no host: the choice stands unavailable for them.
  // stopgapId: SG-GOV-rival-donor-meeting
  return !!api.state.people.get(campaign.candidateId)?.alive && !world
    ? donorMeetingHost(api, campaign)
    : null;
}

/** The town hall the candidate already hosted today, read by its id (no scan), or null. */
function forumHeldToday(api: CoreAPI, campaign: CampaignRow): string | null {
  return api.state.modules.has(MEETINGS_MODULE_ID) &&
    api
      .moduleState(MEETINGS_MODULE_ID)
      .table("townHalls")
      .get(townHallId(campaign.candidateId, api.state.date))
    ? townHallId(campaign.candidateId, api.state.date)
    : null;
}

/**
 * Whether the records let the candidate take one choice today, by the test
 * `campaignDayChoices` makes for it, each read to its first yes and building
 * none of the facts the screen alone shows. Every read it skips writes
 * nothing. The donor meeting's is the host read (`dayHost`).
 */
function openToday(
  api: CoreAPI,
  filing: FilingRow,
  campaign: CampaignRow,
  kind: CampaignDayKind,
  world: boolean,
): boolean {
  const candidateAlive = () =>
    !!api.state.people.get(campaign.candidateId)?.alive;
  const affords = () =>
    eveningMoneyMinor(api, campaign) >= unitPrice(api, "event-venue");
  switch (kind) {
    case "canvass":
      return townHasDoor(api);
    case "event":
      return candidateAlive() && campaign.platform.length > 0 && affords();
    case "forum":
      return (
        candidateAlive() &&
        api.state.modules.has(MEETINGS_MODULE_ID) &&
        campaign.platform.length > 0 &&
        !forumHeldToday(api, campaign) &&
        affords()
      );
    case "interview":
      return interviewOpen(api, filing);
    case "raise-money":
      return anyoneToAsk(api, campaign, world);
    case "donor-meeting":
      return dayHost(api, campaign, world) !== null;
    case "rest":
      return true;
  }
}

/** The day's choices in the order `campaignDayChoices` lists them. */
const DAY_KINDS: readonly CampaignDayKind[] = [
  "canvass",
  "event",
  "forum",
  "interview",
  "raise-money",
  "donor-meeting",
  "rest",
];

const asksPerSession = (hours: number) =>
  Math.floor(hours * campaignParameter("playerAsksPerCallHour"));

/**
 * The player's choices for a campaign day, in a fixed order, each with the
 * record facts that make it available or not. Empty outside the window
 * between filing and election day, or for a filing that is not the player's.
 */
/**
 * Why the records keep a campaign outing from the player today, as the key of
 * its words in the screen's controls and the record figures they show.
 */
export function whyNotToday(
  choice: CampaignDayChoice,
): { key: string; priceMinor?: number; cashMinor?: number } | undefined {
  switch (choice.kind) {
    case "canvass":
      return choice.facts.households > 0 ? undefined : { key: "noHouseholds" };
    case "event":
      if (choice.facts.platformStances === 0) return { key: "noPlatform" };
      return choice.facts.cashMinor < choice.facts.venuePriceMinor
        ? {
            key: "eventMoney",
            priceMinor: choice.facts.venuePriceMinor,
            cashMinor: choice.facts.cashMinor,
          }
        : undefined;
    case "forum":
      if (!choice.facts.meetingsKept) return { key: "noMeetings" };
      if (choice.facts.platformStances === 0) return { key: "noPlatform" };
      if (choice.facts.heldTodayId) return { key: "forumHeld" };
      return choice.facts.cashMinor < choice.facts.venuePriceMinor
        ? {
            key: "eventMoney",
            priceMinor: choice.facts.venuePriceMinor,
            cashMinor: choice.facts.cashMinor,
          }
        : undefined;
    case "interview": {
      const { outletsHere, outletsDone, outletsFull } = choice.facts;
      if (outletsHere === 0) return { key: "noOutlet" };
      if (outletsDone === outletsHere) return { key: "interviewed" };
      // The rest have no room this week, or (television) want a better-known candidate.
      return { key: outletsFull > 0 ? "outletsFull" : "notKnown" };
    }
    case "raise-money":
      return {
        key: choice.facts.reachable === 0 ? "nobodyReached" : "allGave",
      };
    case "donor-meeting":
      return choice.facts.hostId ? undefined : { key: "noHost" };
    default:
      return undefined;
  }
}

/** One candidate's standing in a contest, read from the campaign engine's cause rows. */
export interface CandidateStanding {
  readonly filingId: string;
  readonly candidateId: string;
  readonly name: string;
  /** Whether this is the person asking. */
  readonly you: boolean;
  /** Said they are running and has not filed yet: their window is still ahead. */
  readonly announced: boolean;
  readonly acts: readonly {
    readonly act: string;
    readonly reached: number;
    readonly warmer: number;
    readonly cooler: number;
  }[];
  /** Voters reached, each once however many acts reached them. */
  readonly reached: number;
  readonly warmer: number;
  readonly cooler: number;
}

/**
 * The causes a contest turns on: for each candidate on its ballot, the acts
 * that reached voters (doors, speeches, ads, a retelling) with how many were
 * reached and how many came away warmer or cooler, and the same read once per
 * voter (a voter reached by two acts counts once), which is what the race's
 * standing sentences say. Read from the cause rows the campaign engine kept.
 */
export function contestStanding(
  api: CoreAPI,
  contestId: string,
  personId: string,
): readonly CandidateStanding[] {
  // One race is its whole at-large group (`atLargeGroup`): a candidate who filed for another of the
  // group's seats is standing in this race too, so the standing names them all.
  const raceIds = raceContestIds(api, contestId);
  const filings = raceIds
    .flatMap(
      (id) =>
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("filings")
          .query("byContest", [id]) as unknown as FilingRow[],
    )
    .filter(campaigning);
  const electionDate = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .get(contestId) as unknown as { electionDate: string } | undefined
  )?.electionDate;
  return filings.map((filing) => {
    // This contest's own campaign: from the day the candidate filed for it to
    // its election day. A race they ran before reaches this one only through
    // what people remember of them (their warmth), never as this race's
    // standing.
    const inCampaign = (date: string) =>
      date >= (filing.announcedOn ?? filing.filedOn) &&
      (!electionDate || date <= electionDate);
    const rows = (
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("causes")
        .query("byCandidate", [filing.personId]) as unknown as CauseRow[]
    ).filter((row) => inCampaign(row.date));
    const acts = new Map<
      string,
      { act: string; reached: number; warmer: number; cooler: number }
    >();
    // Each voter's warmth moved by the sum of what every act did to it.
    const moved = new Map<string, number>();
    // Closed races' causes, folded with the same sums in the same order:
    // only what fell inside this campaign's window, as for the rows above.
    for (const summary of causeSummariesOf(api, filing.personId)) {
      const sums = summary.byFiling?.[filing.id];
      if (!sums) continue;
      for (const [act, count] of Object.entries(sums.acts)) {
        const entry = acts.get(act) ?? {
          act,
          reached: 0,
          warmer: 0,
          cooler: 0,
        };
        entry.reached += count.reached;
        entry.warmer += count.warmer;
        entry.cooler += count.cooler;
        acts.set(act, entry);
      }
      moved.set(summary.voterId, sums.moved);
    }
    for (const row of rows) {
      const entry = acts.get(row.act) ?? {
        act: row.act,
        reached: 0,
        warmer: 0,
        cooler: 0,
      };
      entry.reached += 1;
      if (row.warmthAfter > row.warmthBefore) entry.warmer += 1;
      else if (row.warmthAfter < row.warmthBefore) entry.cooler += 1;
      acts.set(row.act, entry);
      moved.set(
        row.voterId,
        (moved.get(row.voterId) ?? 0) + (row.warmthAfter - row.warmthBefore),
      );
    }
    const person = api.state.people.get(filing.personId);
    return {
      filingId: filing.id,
      candidateId: filing.personId,
      name: person
        ? `${person.givenName} ${person.familyName}`
        : filing.personId,
      you: filing.personId === personId,
      announced: filing.status === "announced",
      acts: [...acts.values()].sort((a, b) => a.act.localeCompare(b.act)),
      reached: moved.size,
      warmer: [...moved.values()].filter((d) => d > 0).length,
      cooler: [...moved.values()].filter((d) => d < 0).length,
    };
  });
}

/** One day's one kind of act on the board's log, read from the records it left. */
export interface CampaignLogEntry {
  readonly date: string;
  readonly act: string;
  /** Distinct named residents plus recorded unnamed doorstep contacts that day. */
  readonly reached: number;
  /** An ask's yes answers (endorsements); absent for an act that reached people. */
  readonly yes?: number;
  readonly warmer: number;
  readonly cooler: number;
}

/**
 * Acts that are a voter's or a group's, not the candidate's own: a retelling
 * passed along and a group's backing. The log lists what the campaign did.
 */
const NOT_THE_CAMPAIGNS_OWN = new Set([
  "retold",
  "group-endorsement",
  "endorsement",
]);

/**
 * The campaign board's log (owner, Dec 1: the board keeps a log of each action,
 * its date and what it did): the acts this candidate's campaign took in this
 * race, a line for each day and kind of act, newest first. Read from the
 * records the campaign engine keeps: the cause rows (doors, speeches, ads,
 * calls, an event: who they reached and how many came away warmer or cooler),
 * the endorsement asks (who was asked and how many said yes) and the polls
 * commissioned. An ask answered no that leaves no record (a volunteer ask) has
 * no line. The race's own window, as `contestStanding` reads it; a closed
 * race's rows are folded, so its log goes with the race.
 */
export function campaignLog(
  api: CoreAPI,
  filingId: string,
): readonly CampaignLogEntry[] {
  const filing = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .get(filingId) as unknown as FilingRow | undefined;
  if (!filing) return [];
  const electionDate = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .get(filing.contestId) as unknown as { electionDate: string } | undefined
  )?.electionDate;
  const from = filing.announcedOn ?? filing.filedOn;
  const inWindow = (date: string) =>
    date >= from && (!electionDate || date <= electionDate);
  const days = new Map<
    string,
    { date: string; act: string; voters: Map<string, number> }
  >();
  for (const row of api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("causes")
    .query("byCandidate", [filing.personId]) as unknown as CauseRow[]) {
    if (!inWindow(row.date) || NOT_THE_CAMPAIGNS_OWN.has(row.act)) continue;
    const key = `${row.date}:${row.act}`;
    const day = days.get(key) ?? {
      date: row.date,
      act: row.act,
      voters: new Map<string, number>(),
    };
    day.voters.set(
      row.voterId,
      (day.voters.get(row.voterId) ?? 0) + (row.warmthAfter - row.warmthBefore),
    );
    days.set(key, day);
  }
  const campaignId = campaignFor(api, filingId).id;
  // Only a retained candidate canvass can assign an unnamed count to this date.
  // The campaign-wide counter also includes other acts and volunteer shifts.
  const counted = new Map<string, number>();
  for (const row of api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("messages")
    .query("byContest", [filing.contestId]) as unknown as MessageRow[]) {
    const n = row.countedWitnesses ?? 0;
    if (
      n <= 0 ||
      row.kind !== CANVASS_MESSAGE_KIND ||
      row.candidateId !== filing.personId ||
      !inWindow(row.date) ||
      !row.id.startsWith(`${CANVASS_MESSAGE_KIND}:${campaignId}:${row.date}:`)
    )
      continue;
    counted.set(row.date, (counted.get(row.date) ?? 0) + n);
    const key = `${row.date}:door`;
    if (!days.has(key))
      days.set(key, { date: row.date, act: "door", voters: new Map() });
  }
  const entries: CampaignLogEntry[] = [...days.values()].map(
    ({ date, act, voters }) => ({
      date,
      act,
      reached: voters.size + (act === "door" ? (counted.get(date) ?? 0) : 0),
      warmer: [...voters.values()].filter((d) => d > 0).length,
      cooler: [...voters.values()].filter((d) => d < 0).length,
    }),
  );
  // The endorsement asks the candidate made: each person asked, and who said yes.
  const asks = new Map<string, { asked: number; yes: number }>();
  for (const row of endorsementsOf(api, filingId)) {
    if (row.askerId !== filing.personId || !inWindow(row.date)) continue;
    const day = asks.get(row.date) ?? { asked: 0, yes: 0 };
    day.asked += 1;
    if (row.answer === "yes" || row.answer === "withdrawn") day.yes += 1;
    asks.set(row.date, day);
  }
  for (const [date, day] of asks)
    entries.push({
      date,
      act: "endorsement-ask",
      reached: day.asked,
      yes: day.yes,
      warmer: 0,
      cooler: 0,
    });
  // The polls the campaign paid for: the people the poll reached.
  for (const poll of api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("polls")
    .query("byContest", [filing.contestId]) as unknown as PollRow[])
    if (poll.campaignId === campaignId && inWindow(poll.date))
      entries.push({
        date: poll.date,
        act: "poll",
        reached: poll.contacted,
        warmer: 0,
        cooler: 0,
      });
  return entries.sort(
    (a, b) => b.date.localeCompare(a.date) || a.act.localeCompare(b.act),
  );
}

export function campaignDayChoices(
  api: CoreAPI,
  filingId: string,
  world = false,
): readonly CampaignDayChoice[] {
  const { filing, open } = contextOf(api, filingId, world);
  if (!open) return [];
  const campaign = campaignFor(api, filingId);
  const hours = (kind: CampaignDayKind) =>
    campaignParameter(HOURS_PARAMETER[kind]);

  const households = townHouseholdCount(api);
  const doorsLeft = Math.max(
    0,
    households - doorsKnockedOf(api, campaign.id).length,
  );

  const cash = eveningMoneyMinor(api, campaign);
  const price = unitPrice(api, "event-venue");
  const candidateAlive = !!api.state.people.get(campaign.candidateId)?.alive;
  // A forum is the meetings engine's town hall, hosted by the candidate: one
  // a day, read by its id (no scan).
  const meetingsKept = api.state.modules.has(MEETINGS_MODULE_ID);
  const heldTodayId = forumHeldToday(api, campaign);

  const interview = interviewFacts(api, filing);

  const { pool, askable } = peopleToAsk(api, campaign, world);
  const gifts = pool.length - askable.length;
  const hostId = dayHost(api, campaign, world);

  return [
    {
      kind: "canvass",
      filingId,
      hours: hours("canvass"),
      // Every door knocked, the canvass goes round again: open while the
      // town has a door.
      available: households > 0,
      facts: {
        households,
        doorsLeft,
        doorsKnocked: campaign.doorsKnockedCount ?? 0,
        doorsThisShift: Math.floor(
          hours("canvass") * campaignParameter("doorsPerCanvasserHour"),
        ),
      },
    },
    {
      kind: "event",
      filingId,
      hours: hours("event"),
      available:
        candidateAlive && campaign.platform.length > 0 && cash >= price,
      facts: {
        venuePriceMinor: price,
        cashMinor: cash,
        platformStances: campaign.platform.length,
      },
    },
    {
      kind: "forum",
      filingId,
      hours: hours("forum"),
      // The residents bring the questions and the candidate answers from
      // their platform, so a forum needs one, as an event does; then the
      // venue's evening and a day the candidate has not hosted one.
      available:
        candidateAlive &&
        meetingsKept &&
        campaign.platform.length > 0 &&
        !heldTodayId &&
        cash >= price,
      facts: {
        venuePriceMinor: price,
        cashMinor: cash,
        meetingsKept,
        platformStances: campaign.platform.length,
        heldTodayId,
      },
    },
    {
      kind: "interview",
      filingId,
      hours: hours("interview"),
      available:
        interview.invitedInterviewIds.length > 0 ||
        interview.outlets.length > 0,
      facts: interview,
    },
    {
      kind: "raise-money",
      filingId,
      hours: hours("raise-money"),
      available: askable.length > 0,
      facts: {
        peopleLeft: askable.length,
        reachable: pool.length,
        giftsSoFar: gifts,
        asksThisSession: Math.min(
          askable.length,
          asksPerSession(hours("raise-money")),
        ),
      },
    },
    {
      kind: "donor-meeting",
      filingId,
      hours: hours("donor-meeting"),
      available: hostId !== null,
      facts: {
        hostId,
        hostCircle: hostId ? hostCircle(api, campaign, hostId).length : 0,
        heldSoFar: campaign.donorMeetingHostIds?.length ?? 0,
      },
    },
    {
      kind: "rest",
      filingId,
      hours: hours("rest"),
      available: true,
      facts: {},
    },
  ];
}

/**
 * Which of the day's choices are open and the hours each takes, in
 * `campaignDayChoices`'s order and by its tests, without the facts the
 * screen shows (a world candidate's day, `rivalDay`, reads only these). The
 * interview's test reads television's bar only for a station that would
 * otherwise take the ask, so the town's walk list, which that bar reads
 * through the campaign's recognition, may first be read by the caller's own
 * recognition read (`rivalDay` reads it next, with nothing written between).
 */
export function campaignDayOpen(
  api: CoreAPI,
  filingId: string,
  world = false,
): readonly {
  readonly kind: CampaignDayKind;
  readonly available: boolean;
  readonly hours: number;
}[] {
  const { filing, open } = contextOf(api, filingId, world);
  if (!open) return [];
  const campaign = campaignFor(api, filingId);
  return DAY_KINDS.map((kind) => ({
    kind,
    available: openToday(api, filing, campaign, kind, world),
    hours: campaignParameter(HOURS_PARAMETER[kind]),
  }));
}

/**
 * The one choice a candidate takes, as `takeCampaignDayChoice` reads it:
 * whether it is open and its hours, with the interview's facts and the donor
 * meeting's host, building no other choice's facts. Undefined outside the
 * window. Two reads of the whole list stay where it makes them: television's
 * bar, whenever the town has a station (it reads the town's walk list, which
 * is rebuilt on its first read after a household changes), and the player's
 * donor meeting host, last (it keeps the circle's opening views).
 */
function chosenToday(
  api: CoreAPI,
  filingId: string,
  kind: CampaignDayKind,
  world: boolean,
) {
  const { filing, open } = contextOf(api, filingId, world);
  if (!open) return undefined;
  const campaign = campaignFor(api, filingId);
  const interview = kind === "interview" ? interviewFacts(api, filing) : null;
  if (
    !interview &&
    outletsHere(api).some((outlet) => outlet.kind === "television")
  )
    newsworthiness(api, filing);
  const opens = interview
    ? interview.invitedInterviewIds.length > 0 || interview.outlets.length > 0
    : kind !== "donor-meeting" && openToday(api, filing, campaign, kind, world);
  const hostId = dayHost(api, campaign, world);
  return {
    hours: campaignParameter(HOURS_PARAMETER[kind]),
    available: kind === "donor-meeting" ? hostId !== null : opens,
    interview,
    hostId,
  };
}

/**
 * Take one of the day's choices. Throws when the records say it is not
 * available. Every dollar moves through the engine's journal paths.
 */
export function takeCampaignDayChoice(
  api: CoreAPI,
  filingId: string,
  choice: CampaignDayKind,
  options: CampaignDayOptions = {},
): CampaignDayResult {
  const world = options.world ?? false;
  const offered = chosenToday(api, filingId, choice, world);
  if (!offered?.available)
    throw new Error(`Campaign day choice not available: ${choice}`);
  // While the petition circulates, the candidate's day starts with asking
  // the people closest to them to sign.
  askCircleToSign(api, filingId);
  const campaign = campaignFor(api, filingId);
  const player = campaign.candidateId;
  const hours = options.hours ?? offered.hours;
  const date = api.state.date;
  const spendTime = () =>
    api.recordActivityTime(player, "campaign", hours * 60, {
      tag: "SOURCED",
      citation: `Campaign ${campaign.id}`,
      asOf: date,
    });
  const base: CampaignDayResult = {
    kind: choice,
    filingId,
    date,
    hours,
    causeIds: [],
    doorsKnocked: 0,
    asked: 0,
    giftIds: [],
    answers: [],
    raisedMinor: 0,
    eventMoneyId: null,
    townHall: null,
    interview: null,
    donorMeeting: null,
  };

  if (choice === "canvass") {
    const before = campaign.doorsKnockedCount ?? 0;
    // knockDoors records the player's hours itself.
    const met = knockDoors(api, {
      filingId,
      canvasserId: player,
      hours,
      // A door touches the counted group (two-level population): a world
      // candidate's door reaches residents as a count, and the player's own
      // evening fills in only the residents its porch scene could cast.
      fillCounted: world ? false : campaignParameter("playerDoorFillIns"),
    });
    return {
      ...base,
      causeIds: met.map((c) => c.id),
      doorsKnocked:
        (campaignFor(api, filingId).doorsKnockedCount ?? 0) - before,
    };
  }

  if (choice === "event") {
    const moneyId = `event:${filingId}:${date}:${campaign.spentMinor}`;
    const causes = holdEvent(api, filingId);
    spendTime();
    return {
      ...base,
      causeIds: causes.map((c) => c.id),
      eventMoneyId: moneyId,
    };
  }

  if (choice === "forum") {
    // The campaign rents the evening as it does an event's; the room is the
    // meetings engine's town hall, filled by each resident's own drive to
    // come (`townHallDrives`), whether or not the campaign had reached them.
    const { moneyId } = rentVenue(api, filingId, "forum");
    const hall = holdTownHall(api, {
      hostId: player,
      filingId,
      ...(options.forumAnswers ? { answers: options.forumAnswers } : {}),
    });
    spendTime();
    // While the petition circulates, those who came are asked to sign, as
    // at an event.
    if (petitionCirculating(api, filingId))
      for (const id of hall.attendeeIds) {
        const person = api.state.people.get(id);
        if (person) askToSign(api, filingId, person, "event");
      }
    return {
      ...base,
      causeIds: hall.causeIds,
      eventMoneyId: moneyId,
      townHall: hall,
    };
  }

  if (choice === "interview") {
    const waiting =
      options.interviewId ??
      (options.outletId
        ? undefined
        : offered.interview?.invitedInterviewIds[0]);
    let row: InterviewRow | undefined = waiting
      ? interviewsFor(api, player).find((i) => i.id === waiting)
      : undefined;
    if (!row || row.status !== "invited") {
      const outletId =
        options.outletId ?? offered.interview?.outlets[0]?.outletId;
      if (!outletId) throw new Error("No outlet to ask for an interview");
      row = requestInterview(api, { filingId, outletId });
    }
    if (row.status === "invited") {
      spendTime();
      if (options.answers) row = answerInterview(api, row.id, options.answers);
    }
    return { ...base, interview: row };
  }

  if (choice === "raise-money") {
    // A world candidate whose list reaches the controlled person asks them as a
    // request they answer (play-campaign-ask-reaches-player); their money moves
    // only by that answer, so they stay out of the asks below.
    const playerId = (api.state as CoreState).playerId;
    if (
      world &&
      playerId &&
      reachablePeople(api, campaign).includes(playerId) &&
      askableFor(api, campaign)(playerId)
    )
      askPlayerForMoney(api, filingId, playerId);
    const { pool, askable } = peopleToAsk(api, campaign, world);
    const picked = options.askPersonId;
    if (picked && !askable.includes(picked))
      throw new Error("That person cannot be asked today.");
    const asks = Math.min(askable.length, asksPerSession(hours));
    // Walk the list from where the last session stopped (the campaign's own
    // cursor), skipping those who have already given.
    const start = pool.length ? (campaign.askCursor ?? 0) % pool.length : 0;
    const askedIds: string[] = [];
    let steps = 0;
    if (picked) askedIds.push(picked);
    for (
      ;
      !picked && steps < pool.length && askedIds.length < asks;
      steps += 1
    ) {
      const id = pool[(start + steps) % pool.length]!;
      if (askable.includes(id)) askedIds.push(id);
    }
    spendTime();
    let raised = 0;
    const giftIds: string[] = [];
    const answers: {
      personId: string;
      givenMinor: number;
      why: DonationWhy;
    }[] = [];
    for (const id of askedIds) {
      const { givenMinor: amount, why } = donationAnswer(api, filingId, id);
      answers.push({ personId: id, givenMinor: amount, why });
      if (amount > 0) {
        raised += amount;
        giftIds.push(`${filingId}|${id}`);
      }
    }
    const latest = campaignFor(api, filingId);
    api
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("campaigns")
      .put({
        ...latest,
        ...(!world && answers.length
          ? {
              callHistory: [
                ...(latest.callHistory ?? []),
                ...answers.map((a) => ({
                  ...a,
                  date,
                  // A sitting with no clock time records none.
                  ...(options.callMinute === undefined
                    ? {}
                    : { minute: options.callMinute }),
                  single: options.callMinute !== undefined,
                  ...(a.givenMinor
                    ? {
                        recordId: `campaign-gift:${filingId}:${a.personId}:${date}:${a.givenMinor}`,
                      }
                    : {}),
                })),
              ],
            }
          : {}),
        // A picked call leaves the list's own place where it was.
        ...(picked
          ? {}
          : { askCursor: pool.length ? (start + steps) % pool.length : 0 }),
      } as unknown as ModuleRow);
    return {
      ...base,
      asked: askedIds.length,
      giftIds,
      answers,
      raisedMinor: raised,
    };
  }

  if (choice === "donor-meeting") {
    const hostId = offered.hostId;
    const meeting = hostId ? holdDonorMeeting(api, filingId, hostId) : null;
    if (!meeting) throw new Error("No donor meeting could be held");
    spendTime();
    return {
      ...base,
      causeIds: meeting.causes.map((c) => c.id),
      asked: meeting.answers.length,
      giftIds: meeting.answers
        .filter((a) => a.givenMinor > 0)
        .map((a) => `${filingId}|${a.personId}`),
      answers: meeting.answers,
      raisedMinor: meeting.raisedMinor,
      donorMeeting: {
        id: meeting.id,
        hostId: meeting.hostId,
        guestIds: meeting.guestIds,
      },
    };
  }

  // rest: no campaign act and no activity record; the day is the player's own.
  return base;
}

/** Days left before the election, for a screen's header. */
export function campaignDaysLeft(api: CoreAPI, filingId: string): number {
  const { contest } = contextOf(api, filingId);
  return Math.max(0, daysBetween(api.state.date, contest.electionDate));
}
