import { carriersOf } from "../module-fields";
import {
  standingPool,
  partyOf,
  seatParty,
  raceScope,
  poolFactsFor,
  appointedHolders,
  ambitionOf,
  type PoolFacts,
  type RaceScope,
} from "../candidate-pool";
/**
 * Who runs for office (M2-04). When a contest opens, each adult it reaches
 * weighs running against staying out through the core's one chooser, from
 * their own record: how closely they follow politics (views), the strongest
 * cause they carry (drives), their temperament, their work hours, their
 * age, how they stand with the incumbent, how many people in town know them
 * and, for a county seat,
 * the wider ground a countywide race covers. The decision and every
 * reason behind it are kept, so each candidate on a ballot filed through a
 * choice that can be explained. Filing itself is GOV's (`fileCandidacy`).
 *
 * In play (PW-3), the day a local contest's filing window opens every named
 * adult who lives in town weighs it; an officeholder also weighs the seat
 * any level in the jurisdiction. Whoever decides to run files with the place's filing office,
 * on a platform from their own views.
 */
import { voteCountOf, votesCast } from "./record";
import { registerDerivedCache } from "../snapshot";
import { answerByReply, NO_STANDS_WORK } from "../later-yes";
import { leanOf } from "./legislature";
import {
  groupsHere,
  groupStance,
  INTEREST_GROUPS_MODULE_ID,
  type GroupRow,
} from "./interest-group-rows";
import { viewOn } from "./views";
import { bookkeeping } from "../bookkeeping";
import {
  ageOnDate,
  daysBetweenText,
  addDaysText as addDays,
} from "../kernel/dates";
import { scoreOffers, decisionFromScores } from "../choice";
import rows from "../data/candidacy/parameters.json" with { type: "json" };
import playerAsks from "../data/candidacy/player-asks.json" with { type: "json" };
import { neighborsKnownOf } from "../opening-ties";
import type { Parameter } from "../parameters";
import type { ModuleRow } from "../module-data";
import type {
  ActionDefinition,
  ActOffer,
  CoreAPI,
  CoreEventInput,
  CoreModule,
  CoreState,
  PersonId,
  PersonState,
} from "../types";
import { decisionKinds } from "../trait-decision-table";
import { leanedYes } from "../trait-decisions";
import { closenessBetween } from "../closeness";
import { CAMPAIGNS_MODULE_ID } from "./campaigns";
import { candidatePlatform } from "../campaign-stances";
import { contestPositions, standReasons } from "../contest-positions";
import { isExplicitlyControlledPersonV1 } from "../player-control-state-v1";
import type { OfficeInput } from "./offices";
import { candidatesFor } from "../elections-reads";
import {
  announceCandidacy,
  withdrawFiling,
  pendingFilingsOf,
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  filingRulesFor,
  filledByTickets,
  checkEligibility,
  livesWhereSeatServes,
  localResidencePlaces,
  filingWindowOpens as electionsFilingWindowOpens,
  officeFamily,
  type ContestRow,
  type FilingRow,
  type OfficeFamily,
  atLargeGroup,
} from "./elections";
import { filingOfficerIds } from "./filing-clerk";
import {
  OFFICES_MODULE_ID,
  servingTermsOf,
  type TermRow,
  officeById,
  servingTermsOnSeat,
  termById,
  servingTermsOfOffice,
  servingTerms,
} from "./offices";
import {
  PARTIES_MODULE_ID,
  partiesHere,
  partyMeetings,
  joinParty,
  partyTie,
  tieBeforeFiling,
  type PartyRow,
  type TieRow,
} from "./parties";
import { countedEngagement, viewOf } from "./views";
import { DEFAULT_DRIVES_DATA } from "./drives";
import { countedChildrenOf, residentFacts } from "./residents";
import { countedResidents, type CountedVoter } from "../electorate";
import { presidentSide, tideAgainstPresident } from "../electorate-inputs";
import { partySide } from "./offices";
import { approvalGapPoints } from "./national-opinion";
import { revolvingDoorFor } from "../laws-in-force";
import { countedVoters, seatLastMargin } from "./voting";
import { normalCdf } from "../kernel/normal";
import { fillInPerson } from "../state";
import { campaignParameter } from "../campaign-data";
import { CANDIDACY_MODULE_ID } from "./candidacy-constants";
export { CANDIDACY_MODULE_ID };
export const CANDIDACY_PARAMETERS = rows as Readonly<Record<string, Parameter>>;
const STOPGAP = "SG-P15-candidacy-weights";

/** What a person knows about a contest when deciding (GOV's records). */
export interface OpenContest {
  contestId: string;
  officeName: string;
  filingDeadline: string;
  /** The seat's government is the county's: a countywide campaign. */
  countywide?: boolean;
  /** Who holds the seat now, if anyone (GOV's term record). */
  incumbentId?: PersonId;
  /** The seat the contest fills: where its last race's lead is read. */
  seatId?: string;
  /** How many have already decided to run for it. */
  runners?: number;
  poolFacts?: ReadonlyMap<PersonId, PoolFacts>;
  wideScope?: RaceScope;
  /** The party asked them to run for it: the ask's record and the chair who made it. */
  askedBy?: { readonly recordId: string; readonly chairId: PersonId };
  sourceIds: readonly string[];
}

export interface CandidacyDecision {
  id: string;
  personId: PersonId;
  contestId: string;
  date: string;
  run: boolean;
  reasons: Readonly<Record<string, number>>;
  scores: readonly { actionId: string; score: number }[];
  sourceIds: readonly string[];
  /** A runner who announced before filing opened: the day, the announcement and why then. */
  announced?: {
    readonly date: string;
    readonly filingId: string;
    readonly reasons: Readonly<Record<string, number>>;
  };
  /** What came of a decision to run: the filing, or the rules it didn't meet. */
  filing?: {
    readonly status: FilingRow["status"] | "refused";
    readonly filingId: string | null;
    readonly unmet: readonly string[];
  };
}

function c(api: CoreAPI, key: string): number {
  const row = CANDIDACY_PARAMETERS[key];
  if (!row) return api.parameter(key);
  if (row.stopgapId) api.stopgap(row.stopgapId);
  return row.value;
}

// Read on first use, not at load: drives.ts and this module sit in one
// import cycle (drives -> life -> counted-demotion -> candidacy), entered at
// drives once campaigns.ts imports causeGroupsIn from it.
let causeKindsRead: ReadonlySet<string> | undefined;
function causeKinds(): ReadonlySet<string> {
  causeKindsRead ??= new Set(
    DEFAULT_DRIVES_DATA.driveKinds
      .filter((kind) => kind.shareable)
      .map((kind) => kind.id),
  );
  return causeKindsRead;
}

/** What a person's record says that bears on running. */
interface RunFacts {
  readonly id: PersonId;
  readonly birthDate: string;
  readonly traits: Readonly<Record<string, number>>;
  /** Recorded work hours a day. */
  readonly workHoursDaily: number;
  /** How many people know them. */
  readonly known: number;
  /** How closely they follow politics, 0 to 1. */
  readonly engagement: number;
  /** Their strongest recorded cause, 0 to 1. */
  readonly cause: number;
  /** Their recorded relationship with the incumbent, -1 to 1. */
  readonly incumbentTie: number;
  /** How far the incumbent's recorded votes go against their own views, 0 to 1. */
  readonly recordGap: number;
  /** How active they are in a party, 0 to 1. */
  readonly partyActivity: number;
  /** Whether they own an employer in the place. */
  readonly owner: boolean;
  /** How many civic roles they hold (a board, a party committee). */
  readonly civicRoles: number;
  /** How many children live in their household. */
  readonly dependents: number;
  /** Whether they hold a job a run could cost them. */
  readonly employed: boolean;
  /** Cash on hand against the runway a run costs, 0 to 1. */
  readonly cashShare: number;
}

/** A person's cash against the runway of living costs a run asks, 0 to 1. */
function cashShareOf(
  api: CoreAPI,
  liquidMinor: number,
  livingCostDailyMinor: number,
): number {
  const runway = livingCostDailyMinor * c(api, "candidacyMeansRunwayDays");
  return runway > 0
    ? Math.max(0, Math.min(1, liquidMinor / runway))
    : api.parameter("one");
}

/** A named person's roles, read from the same record a counted resident's are (opening-roles.ts). */
function rolesOfNamed(api: CoreAPI, person: Readonly<PersonState>) {
  const looks = person.looks ?? {};
  return {
    partyActivity: Number(looks.partyActivity ?? 0) || 0,
    owner: Boolean(looks.ownedEmployerId),
    civicRoles: civicRolesOf(api, person.id),
  };
}

/**
 * How many civic roles a person holds, read from the records that name them:
 * a party's chair here, and a seat at a party's committee meetings in the
 * last year (the meeting's own attendance). The same rule for a counted
 * resident, whom no such record names. Read once a day for the whole town.
 */
export function civicRolesOf(api: CoreAPI, personId: string): number {
  const date = api.state.date;
  const kept = civicRoleCounts.get(api.state);
  if (kept?.date === date) return kept.counts.get(personId) ?? 0;
  const counts = new Map<string, number>();
  const add = (id: string) => counts.set(id, (counts.get(id) ?? 0) + 1);
  if (api.state.modules.has(PARTIES_MODULE_ID)) {
    const year = api.parameter("daysPerMeanYear");
    const committee = new Set<string>();
    for (const party of partiesHere(api)) {
      if (party.leaderId) add(party.leaderId);
      for (const meeting of partyMeetings(api, party.id))
        if (daysBetweenText(meeting.date, date) <= year)
          for (const id of meeting.attendeeIds)
            if (id !== meeting.leaderId) committee.add(id);
    }
    for (const id of committee) add(id);
  }
  civicRoleCounts.set(api.state, { date, counts });
  return counts.get(personId) ?? 0;
}
const civicRoleCounts = new WeakMap<
  object,
  { readonly date: string; readonly counts: ReadonlyMap<string, number> }
>();

/** Each recorded reason for running, as a signed pull. */
export function candidacyReasons(
  api: CoreAPI,
  person: Readonly<PersonState>,
  contest: OpenContest,
): Record<string, number> {
  const zero = api.parameter("zero");
  const one = api.parameter("one");
  const view = viewOf(api, person.id);
  let cause = zero;
  // Only drives about a question the town faces (the shareable kinds in the
  // drives data: a cause, a calling) are reasons to run. A grudge, family or
  // status drive is about a person or oneself and gives filing no push.
  for (const drive of person.drives.values())
    if (drive.kind && causeKinds().has(drive.kind))
      cause = Math.max(cause, Math.min(one, drive.strength));
  const job = person.jobId ? api.state.jobs.get(person.jobId) : undefined;
  // How they stand with the incumbent: someone close to the officeholder
  // doesn't run against them; someone at odds with them is drawn to.
  let incumbentTie = zero;
  if (contest.incumbentId && contest.incumbentId !== person.id)
    incumbentTie = Math.min(
      one,
      closenessBetween(api.state, person.id, contest.incumbentId),
    );
  const recordGap = recordGapOf(api, person, contest);
  const reasons = reasonsFrom(
    api,
    {
      id: person.id,
      birthDate: person.birthDate,
      traits: person.traits,
      workHoursDaily: job?.hoursDaily ?? zero,
      known: person.knownIds.size,
      engagement: view?.engagement ?? zero,
      cause,
      incumbentTie,
      recordGap,
      ...rolesOfNamed(api, person),
      dependents: (
        api.state.households.get(person.householdId)?.memberIds ?? []
      )
        .map((id) => api.state.people.get(id))
        .filter(
          (row) =>
            row !== undefined &&
            Number(api.state.date.slice(0, 4)) -
              Number(row.birthDate.slice(0, 4)) <
              api.parameter("votingAge"),
        ).length,
      employed: Boolean(person.jobId),
      cashShare: cashShareOf(
        api,
        person.liquidMinor,
        person.livingCostDailyMinor,
      ),
    },
    contest,
  );
  // Being asked by the party draws a person to run, the more so the closer
  // they are to the chair who asked; a group's ask is weighed the same way at
  // its own strength.
  if (contest.askedBy) {
    const kind = askKindOf(contest.askedBy.recordId);
    reasons[ASK_REASON[kind]] =
      c(api, ASK_PULL[kind]) *
      (one + closenessBetween(api.state, person.id, contest.askedBy.chairId));
  }
  // What the household said when the person said they would run again after
  // a loss (the talk at home, docs/lanes/agreements/1-3.md): a relative
  // behind them pulls toward running, one who doubts it pulls away, each the
  // more the closer they are.
  for (const row of backingOf(api, person.id))
    reasons.householdBacking =
      (reasons.householdBacking ?? zero) +
      row.stance *
        c(api, "candidacyHouseholdPull") *
        (one + closenessBetween(api.state, person.id, row.backerId));
  const pool = contest.poolFacts?.get(person.id);
  if (
    !api.state.modules.has(ELECTIONS_MODULE_ID) ||
    !api.state.modules.has(OFFICES_MODULE_ID)
  )
    return withPoolReasons(api, reasons, pool);
  // Changing office costs the authority and unfinished term already held.
  const race = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contest.contestId) as unknown as ContestRow | undefined;
  const held = servingTermsOf(api, person.id);
  const currentRank = held.reduce((highest, term) => {
    const office = officeById(api, term.officeId) as unknown as
      OfficeInput | undefined;
    return office
      ? Math.max(highest, FAMILY_RANK[officeFamily(office)])
      : highest;
  }, -1);
  reasons.officeOpportunity =
    race && currentRank >= 0 && contest.incumbentId !== person.id
      ? -c(api, "candidacyOfficeOpportunityWeight") *
        Math.max(one, currentRank - FAMILY_RANK[race.family] + one)
      : zero;
  // The national tide: where the president's party is expected to lose, its
  // people are less drawn to run for a partisan seat and the other side's
  // more (the one figure the count reads, `tideAgainstPresident`).
  const side = partySide(partyOf(api, person.id));
  const president = presidentSide(api);
  reasons.wave =
    race && side && president && seatParty(api, race)
      ? c(api, "candidacyWaveWeight") *
        waveAgainstPresident(api, race) *
        (side === president ? -one : one)
      : zero;
  return withPoolReasons(api, reasons, pool);
}

const waves = new WeakMap<object, Map<string, number>>();
/** The share the president's party is expected to lose in a contest's cycle, kept for the day. */
function waveAgainstPresident(api: CoreAPI, race: ContestRow): number {
  const key = `${api.state.date}|${race.electionDate}|${race.level}`;
  const held = waves.get(api.state) ?? new Map<string, number>();
  waves.set(api.state, held);
  const hit = held.get(key);
  if (hit !== undefined) return hit;
  const year = Number(race.electionDate.slice(0, 4));
  const cycle =
    race.electionDate.slice(5, 7) !== "11" || year % 2
      ? "off-cycle"
      : year % 4
        ? "midterm"
        : "presidential";
  const tide = tideAgainstPresident(
    approvalGapPoints(api, race.electionDate),
    race.level === "federal",
    cycle,
  );
  const value = tide.economy + tide.midterm;
  if (held.size > 64) held.clear();
  held.set(key, value);
  return value;
}

/**
 * How far the incumbent's recorded votes go against what a person thinks,
 * 0 to 1: each vote on the record, by how strongly their current view on its
 * question opposes it. A resident still in the counts reads their view by the
 * same rule, from their counted record's lean.
 */
function recordGapOf(
  api: CoreAPI,
  person: Readonly<Pick<PersonState, "id" | "traits">>,
  contest: OpenContest,
  counted = false,
): number {
  const zero = api.parameter("zero");
  if (!contest.incumbentId || contest.incumbentId === person.id) return zero;
  const votes = incumbentVotes(api, contest.incumbentId);
  if (!votes.length) return zero;
  const lean = leanOf(api, person.id, counted ? person : undefined);
  return Math.min(
    api.parameter("one"),
    votes.reduce(
      (sum, vote) =>
        sum +
        Math.max(
          zero,
          -viewOn(api, person.id, vote.question, lean) * vote.sign,
        ),
      zero,
    ) / votes.length,
  );
}

/**
 * An incumbent's votes as the gap reads them (the question and the side), read
 * once for the day and kept while their count on the record stays the same: every
 * resident weighing the seat reads the same votes, and a vote's stance never
 * changes once it is cast.
 */
const incumbentVoteReads = new WeakMap<
  object,
  Map<
    string,
    {
      date: string;
      count: number;
      votes: readonly { question: string; sign: number }[];
    }
  >
>();
registerDerivedCache(incumbentVoteReads);

function incumbentVotes(
  api: CoreAPI,
  incumbentId: string,
): readonly { question: string; sign: number }[] {
  const count = voteCountOf(api, incumbentId);
  let held = incumbentVoteReads.get(api.state);
  if (!held) {
    held = new Map();
    incumbentVoteReads.set(api.state, held);
  }
  const kept = held.get(incumbentId);
  if (kept && kept.date === api.state.date && kept.count === count)
    return kept.votes;
  const votes = votesCast(api.state as CoreState, incumbentId).map((vote) => ({
    question: vote.stance.question,
    sign: Math.sign(vote.stance.position),
  }));
  held.set(incumbentId, { date: api.state.date, count, votes });
  return votes;
}

/**
 * How many people know a resident still in the counts: those the opening's
 * acquaintance rule gives everyone, filled in or not (deep-past.ts, the same
 * rule that builds their circle when they are filled in): a workgroup at
 * their employer where they work, and the neighbors their years in place have
 * given them. No school peer group is counted: nobody opens knowing a
 * schoolmate (SG-WIRE-PEOPLE-SCHOOLMATES), so a count that included one
 * drew people the filled-in decision then turned away.
 */
function countedKnown(api: CoreAPI, voter: CountedVoter): number {
  const one = api.parameter("one");
  const zero = api.parameter("zero");
  const work =
    voter.weeklyMinutes > zero || voter.employerId
      ? api.parameter("openingCoworkerGroupSize") - one
      : zero;
  // The neighbors their years in one place have given them: of the world's
  // households within a short walk, the share their own contacts reach.
  // stopgapId: SG-P8-neighbors-town-density
  api.stopgap("SG-P8-neighbors-town-density");
  const neighbors =
    voter.yearsInPlace === undefined
      ? zero
      : neighborsKnownOf(
          api.state as CoreState,
          voter.traits,
          voter.yearsInPlace,
        );
  return work + neighbors;
}

function withPoolReasons(
  api: CoreAPI,
  reasons: Record<string, number>,
  pool?: PoolFacts,
): Record<string, number> {
  const zero = api.parameter("zero");
  if (pool) {
    reasons.standing = Math.max(
      reasons.standing ?? zero,
      c(api, "candidacyStandingWeight") * pool.standing,
    );
    reasons.ambition = c(api, "candidacyAmbitionWeight") * pool.ambition;
    reasons.backing = c(api, "candidacyBackingWeight") * pool.backing;
    reasons.means = c(api, "candidacyMeansWeight") * pool.means;
    reasons.wideCampaign = -c(api, "candidacyStatewideWeight");
  }
  return reasons;
}

/**
 * The same reasons for a counted resident, from what their counted record
 * holds: their traits, age, scheduled work and the people who know
 * them. How closely they follow politics is the average for their state and
 * age (CES 2024, the cell their own view will be read from once they are
 * filled in); no cause is recorded for them yet.
 */
export function countedCandidacyReasons(
  api: CoreAPI,
  voter: CountedVoter,
  contest: OpenContest,
): Record<string, number> {
  const zero = api.parameter("zero");
  const record = residentFacts(api.state as CoreState, voter.id);
  const reasons = reasonsFrom(
    api,
    {
      id: voter.id,
      birthDate: voter.birthDate,
      traits: voter.traits,
      workHoursDaily:
        voter.weeklyMinutes /
        api.parameter("minutesPerHour") /
        c(api, "candidacyWorkDaysPerWeek"),
      known: countedKnown(api, voter),
      engagement: countedEngagement(api, voter, record),
      cause: zero,
      incumbentTie: zero,
      recordGap: recordGapOf(api, voter, contest, true),
      partyActivity: voter.partyActivity ?? zero,
      owner: Boolean(voter.ownedEmployerId),
      civicRoles: civicRolesOf(api, voter.id),
      dependents: countedChildrenOf(
        api.state as CoreState,
        voter.id,
        api.parameter("votingAge"),
      ),
      employed: Boolean(record?.jobId) || voter.weeklyMinutes > zero,
      cashShare: record
        ? cashShareOf(api, record.liquidMinor, record.livingCostDailyMinor)
        : api.parameter("one"),
    },
    contest,
  );
  return withPoolReasons(
    api,
    reasons,
    contest.wideScope && record
      ? poolFactsFor(api, record, contest.wideScope)
      : undefined,
  );
}

/**
 * Whether a party stands a nominee in a race: its chance of taking the seat,
 * the normal curve at the seat's Republican two-party lean over the swing
 * spread, covers what standing one costs (`candidacyPartyStandingCost`). A
 * seat one side cannot realistically win is left to the other uncontested;
 * a competitive seat draws both. `side` is 1 for the right and -1 for the
 * left; `rightShare` the seat's two-party right share.
 */
export function partyFieldsNominee(
  api: CoreAPI,
  side: number,
  rightShare: number,
): boolean {
  const one = api.parameter("one");
  const two = api.parameter("two");
  const rightWins = normalCdf(
    (rightShare - one / two) / c(api, "candidacySwingSpread"),
    one,
    two,
  );
  return (
    (side > 0 ? rightWins : one - rightWins) >=
    c(api, "candidacyPartyStandingCost")
  );
}

/**
 * A challenger's odds against the sitting holder: the chance a swing as large
 * as the holder's last winning lead happens, from the seat's own last race
 * (`seatLastMargin`) and the world's swing spread. An open seat has no holder
 * to beat (one); a holder with no counted race (a seat no one has been
 * counted for) leads by nothing, so the contest is even.
 */
export function challengerOdds(api: CoreAPI, contest: OpenContest): number {
  const one = api.parameter("one");
  if (!contest.incumbentId) return one;
  const lead = contest.seatId ? seatLastMargin(api, contest.seatId) : 0;
  return (
    one -
    normalCdf(lead / c(api, "candidacySwingSpread"), one, api.parameter("two"))
  );
}

function reasonsFrom(
  api: CoreAPI,
  person: RunFacts,
  contest: OpenContest,
): Record<string, number> {
  const zero = api.parameter("zero");
  const one = api.parameter("one");
  const two = api.parameter("two");
  // Personality enters through the chooser's trait term on the two options'
  // act kinds and, for their own read of their chance, through the hope an
  // enterprising, risk-taking person adds to it (below).
  const hours = person.workHoursDaily / c(api, "candidacyFullShiftHours");
  const age = ageOnDate(person.birthDate, api.state.date);
  const distance =
    (age - c(api, "candidacyAgeCenter")) / c(api, "candidacyAgeSpread");
  // Standing in town: how many people know them, against the circle a local
  // campaign starts from.
  const standing = Math.min(
    one,
    person.known / c(api, "candidacyStandingCircle"),
  );
  // Their own read of their chance: the odds they would have (their standing
  // against a sitting incumbent's, shared with everyone already running)
  // and the hope an enterprising, risk-taking person adds to them. A long
  // shot who files anyway is realistic (owner, Nov 8).
  const odds =
    (standing * challengerOdds(api, contest)) /
    (one + (contest.runners ?? zero));
  const hope =
    Math.min(one, ambitionOf(person)) * c(api, "candidacyOverconfidenceShare");
  return {
    // perception: a person's own read of their chance, their real odds plus the hope an enterprising, risk-taking person adds, read once for this one decision (owner, Nov 8, 10:20 a.m.: candidates run because they think they have a chance).
    chance: c(api, "candidacyChanceWeight") * (odds + hope * (one - odds)),
    engagement: c(api, "candidacyEngagementWeight") * person.engagement,
    cause: c(api, "candidacyCauseWeight") * person.cause,
    time: -c(api, "candidacyTimeWeight") * Math.min(one, hours),
    incumbentTie: -c(api, "candidacyIncumbentTieWeight") * person.incumbentTie,
    // A seat no one holds draws people in; an incumbent whose record goes
    // against one's views draws a challenge.
    openSeat: contest.incumbentId ? zero : c(api, "candidacyOpenSeatWeight"),
    recordGap: c(api, "candidacyRecordGapWeight") * person.recordGap,
    standing: c(api, "candidacyStandingWeight") * standing,
    // The roles that make people run for the seats near them (the owner's
    // ruling, Nov 8: party activity, owning a business, civic roles are
    // reasons to want the seat): each a sliding pull, zero for one who has
    // none, scaled by how much of it the record shows.
    partyRole: c(api, "candidacyPartyRoleWeight") * person.partyActivity,
    ownerRole: person.owner ? c(api, "candidacyOwnerRoleWeight") : zero,
    civicRole:
      c(api, "candidacyCivicRoleWeight") * Math.min(one, person.civicRoles),
    // What a run costs the person's own life (the Coordinator's ruling, Nov
    // 8): the children at home, a sliding pull that grows with each child and
    // flattens, and the job and pay a run could endanger, less the more cash
    // they have to carry a bad stretch.
    family:
      -c(api, "candidacyDependentsWeight") *
      (person.dependents /
        (person.dependents + c(api, "candidacyDependentsHalf"))),
    jobRisk: person.employed
      ? -c(api, "candidacyJobRiskWeight") * (one - person.cashShare)
      : zero,
    // A crowded race: each person already running lowers the pull.
    field: -c(api, "candidacyFieldWeight") * (contest.runners ?? zero),
    age:
      c(api, "candidacyAgeWeight") *
      (two * Math.exp(-distance * distance) - one),
    // A countywide race: more ground and more voters to reach than a town seat.
    reach: contest.countywide ? -c(api, "candidacyCountywideWeight") : zero,
    // A revolving-door law in force: a legislative seat is worth less to a
    // newcomer who could not lobby for a time after leaving it.
    afterOffice:
      contest.incumbentId !== person.id &&
      revolvingDoorFor(api, contest.contestId)
        ? -c(api, "candidacyRevolvingDoorWeight")
        : zero,
  };
}

/** What staying out is worth against running: a wide race (a state's whole pool) has its own bar. */
function stayOutPull(api: CoreAPI, contest: OpenContest): number {
  return c(
    api,
    contest.wideScope ? "candidacyWideStayOutPull" : "candidacyStayOutPull",
  );
}

function action(id: string, running: boolean): ActionDefinition {
  return {
    id,
    actKinds: decisionKinds("candidacy.run", id),
    goalKinds: [],
    need: "time",
    effortParameter: "zero",
    effectParameter: "one",
    targetKind: "contest",
    effect: "candidacy",
    reasonBindings: [
      {
        id: "circumstances",
        provider: "candidacy-circumstances",
        weightParameter: "one",
        arguments: { running: String(running) },
        stopgapId: STOPGAP,
      },
    ],
  };
}
export const RUN = action("candidacy-run", true);
export const STAY_OUT = action("candidacy-stay-out", false);

const pending = new WeakMap<object, OpenContest>();

function table(api: CoreAPI) {
  return api.moduleState(CANDIDACY_MODULE_ID).table("decisions");
}

/** One person decides whether to run in an open contest; the decision is kept. */
export function decideToRun(
  api: CoreAPI,
  personId: PersonId,
  contest: OpenContest,
  /** Weigh again from today's record, unless they already chose to run. */
  reconsider = false,
): CandidacyDecision | null {
  const person = api.state.people.get(personId);
  if (!person?.alive) return null;
  // Whoever staffs the filing counter takes the filings of the races, so they
  // never weigh standing in one.
  // stopgapId: SG-GOV-filing-officer-never-runs
  if (filingOfficerIds(api).has(personId)) {
    api.stopgap("SG-GOV-filing-officer-never-runs");
    return null;
  }
  const id = `${contest.contestId}:${personId}`;
  const held = table(api).get(id) as unknown as CandidacyDecision | undefined;
  if (held && (held.run || !reconsider)) return held;
  // A serving incumbent's choice is whether to stand again: their age and
  // temperament, the one rule for it (voting.stand-again, calibrated so about
  // four in five stand), not a newcomer's case for entering the race.
  if (contest.incumbentId === personId) {
    const row: CandidacyDecision = {
      id,
      personId,
      contestId: contest.contestId,
      date: api.state.date,
      run: standsAgain(api, person),
      reasons: { standAgain: standAgainReason(api, person) },
      scores: [],
      sourceIds: [...contest.sourceIds, person.id, person.householdId],
    };
    table(api).put(row as unknown as { id: string });
    return row;
  }
  // A member their party asked for this seat weighs the ask among their
  // reasons, as one asked in the scene does.
  const ask = contest.askedBy
    ? undefined
    : askOf(api, contest.contestId, personId);
  if (ask)
    contest = {
      ...contest,
      askedBy: ask,
      sourceIds: [...contest.sourceIds, ask.recordId],
    };
  pending.set(api.state, contest);
  const offers: ActOffer[] = [STAY_OUT, RUN].map((definition) => ({
    definition,
    targetId: contest.contestId,
    availableHours: api.parameter("hoursPerDay"),
  }));
  const scored = scoreOffers(api.state, personId, offers, {
    needValues: { time: api.parameter("zero") },
  });
  const decision = decisionFromScores(api.state, personId, scored);
  pending.delete(api.state);
  const row: CandidacyDecision = {
    id,
    personId,
    contestId: contest.contestId,
    date: api.state.date,
    run: decision.selected?.definition.id === RUN.id,
    reasons: candidacyReasons(api, person, contest),
    scores: scored.map((entry) => ({
      actionId: entry.offer.definition.id,
      score: entry.score,
    })),
    sourceIds: [
      ...contest.sourceIds,
      person.id,
      person.householdId,
      ...(api.state.modules.has(OFFICES_MODULE_ID)
        ? servingTermsOf(api, person.id).map((term) => term.id)
        : []),
      ...(contest.poolFacts?.get(person.id)?.sourceIds ?? []),
    ],
  };
  table(api).put(row as unknown as { id: string });
  return row;
}

export { candidatesFor };

/** One person's recorded decision in one contest, if they made one. */
export function decisionOf(
  api: CoreAPI,
  contestId: string,
  personId: PersonId,
): CandidacyDecision | null {
  if (!api.state.modules.has(CANDIDACY_MODULE_ID)) return null;
  return (
    (table(api).get(`${contestId}:${personId}`) as unknown as
      CandidacyDecision | undefined) ?? null
  );
}

/** A contest the town's adults weighed, who was asked, who ran and when they filed. */
export interface WeighedContest {
  readonly id: string;
  readonly contestId: string;
  readonly date: string;
  readonly askedIds: readonly PersonId[];
  readonly runIds: readonly PersonId[];
  /** How many counted adults in town weighed it from their counted records. */
  readonly countedWeighed: number;
  /** Counted adults whose records drew them to it, filled in to decide in full. */
  readonly filledInIds: readonly PersonId[];
  /** The day the runners filed, once the filing window opened. */
  readonly filedOn: string | null;
  /** In an at-large race, those already running for its other seats, in each weigher's field. */
  readonly raceRunners?: number;
}

/** How high an office sits, for "the next seat up". */
const FAMILY_RANK: Readonly<Record<OfficeFamily, number>> = {
  municipalOffice: 0,
  countyOffice: 1,
  stateLegislative: 2,
  usHouse: 3,
  statewideExecutive: 3,
};
/** Local contests: every named adult in town weighs them. */
const LOCAL_RANK = FAMILY_RANK.countyOffice;

/** The day a contest's filing window opens: the elections engine's one rule (`elections.ts`). */
export function filingWindowOpens(_api: CoreAPI, contest: ContestRow): string {
  return electionsFilingWindowOpens(contest);
}

/**
 * The day the town's adults weigh a contest: a lead time before its filing
 * deadline (people decide to run well before they file), or the day filing
 * opens if that comes first.
 */
export function weighingDate(api: CoreAPI, contest: ContestRow): string {
  const lead = addDays(
    contest.filingDeadline,
    -c(api, "candidacyDecisionLeadDays"),
  );
  const opens = filingWindowOpens(api, contest);
  return lead < opens ? lead : opens;
}

interface Queues {
  size: number;
  /** The most local office rank on the town's ballots. */
  localRank: number;
  weigh: ContestRow[];
  file: { contest: ContestRow; opens: string }[];
  /** Weighed contests whose filing window is still ahead: their runners weigh announcing. */
  announcing: ContestRow[];
  /** Contests on the town's calendar whose filing closed before the record began. */
  opening: ContestRow[];
}
const queues = new WeakMap<object, Queues>();

/** Contests to weigh and runners to file, soonest first; rebuilt when contests are added. */
function queuesFor(api: CoreAPI): Queues | null {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return null;
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  const held = queues.get(api.state);
  if (held && held.size === contests.size) return held;
  const weighed = api.moduleState(CANDIDACY_MODULE_ID).table("weighed");
  // A running mate's office is filled by the governor candidates' tickets:
  // nobody weighs running for it on their own (`filledByTickets`).
  const own = (contests.rows() as unknown as ContestRow[]).filter(
    (row) => !filledByTickets(api, row),
  );
  const rows = own.filter((row) => row.filingDeadline >= api.state.date);
  const built: Queues = {
    size: contests.size,
    localRank: Math.max(
      LOCAL_RANK,
      Math.min(
        Number.POSITIVE_INFINITY,
        ...(contests.rows() as unknown as ContestRow[]).map(
          (row) => FAMILY_RANK[row.family],
        ),
      ),
    ),
    weigh: rows
      .filter((row) => !weighed.get(row.id))
      .sort(
        (a, b) =>
          weighingDate(api, a).localeCompare(weighingDate(api, b)) ||
          a.id.localeCompare(b.id),
      ),
    // Only on the first day: later contests always open before filing closes
    // (a tie's second election reuses its field).
    opening: held
      ? []
      : own
          .filter(
            (row) =>
              row.filingDeadline < api.state.date &&
              row.electionDate > api.state.date &&
              !weighed.get(row.id),
          )
          .sort((a, b) => a.id.localeCompare(b.id)),
    file: rows
      .filter((row) => {
        const w = weighed.get(row.id) as unknown as WeighedContest | undefined;
        return !w || w.filedOn === null;
      })
      .map((contest) => ({ contest, opens: filingWindowOpens(api, contest) }))
      .sort(
        (a, b) =>
          a.opens.localeCompare(b.opens) ||
          a.contest.id.localeCompare(b.contest.id),
      ),
    announcing: rows
      .filter((row) => {
        const w = weighed.get(row.id) as unknown as WeighedContest | undefined;
        return (
          w !== undefined &&
          w.filedOn === null &&
          filingWindowOpens(api, row) > api.state.date
        );
      })
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
  queues.set(api.state, built);
  return built;
}

/**
 * A filing keeps the same recorded positions and strengths its campaign reads,
 * on the questions the contest's seat takes up (`contestPositions`).
 */
export function platformFromViews(
  api: CoreAPI,
  personId: PersonId,
  party: string | null,
  positions: readonly string[],
): string[] {
  return candidatePlatform(
    api,
    personId,
    party,
    positions,
    c(api, "candidacyPlatformQuestions"),
  ).map(({ question, position }) => `${question}=${position}`);
}

/**
 * The stands a filing for this contest carries when none are handed in: the
 * filer's own views on the questions the seat takes up. The counter files
 * the player this way, as a simulated runner's filing does.
 */
export function platformForContest(
  api: CoreAPI,
  personId: PersonId,
  party: string | null,
  contest: { readonly officeId: string },
): string[] {
  return platformFromViews(
    api,
    personId,
    party,
    contestPositions(api, contest),
  );
}

/** The label and stands a runner files or announces under, from their own party tie and views. */
function runnerPaper(
  api: CoreAPI,
  person: Readonly<PersonState>,
  contest: ContestRow,
  partisan: boolean,
): { party: string | null; platform: string[] } {
  if (partisan && api.state.modules.has(PARTIES_MODULE_ID))
    tieBeforeFiling(api, person.id);
  let party: string | null = partisan ? partyOf(api, person.id) : null;
  if (partisan && api.state.modules.has(PARTIES_MODULE_ID)) {
    const tie = partyTie(api, person.id);
    party =
      partiesHere(api).find((row) => row.id === tie?.partyId)?.name ?? party;
  }
  return {
    party,
    platform: platformFromViews(
      api,
      person.id,
      party,
      contestPositions(api, contest),
    ),
  };
}

/** File for a runner: no fee; the filing's petition circulates until the clerk's check. */
function fileFor(
  api: CoreAPI,
  person: Readonly<PersonState>,
  contest: ContestRow,
  partisan: boolean,
): NonNullable<CandidacyDecision["filing"]> {
  if (partisan) joinIfAsked(api, person.id, contest.id);
  const result = fileCandidacy(api, {
    personId: person.id,
    contestId: contest.id,
    ...runnerPaper(api, person, contest, partisan),
  });
  if (result.status === "refused")
    return {
      status: "refused",
      filingId: null,
      unmet: result.unmet.map((row) => row.rule),
    };
  return {
    status: filingStatus(api, result.filing.id),
    filingId: result.filing.id,
    unmet: [],
  };
}

function filingStatus(api: CoreAPI, filingId: string): FilingRow["status"] {
  return (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .get(filingId) as unknown as FilingRow
  ).status;
}

/**
 * The town's adults weigh a contest: every named adult who lives in town
 * weighs a local seat (where the town has no city or county seats, its most
 * local ones); officeholders weigh races across their jurisdiction;
 * the incumbent weighs keeping theirs. Each decision is kept.
 */
export function weighContest(
  api: CoreAPI,
  contest: ContestRow,
  localRank: number = LOCAL_RANK,
  /** Those who stayed out weigh it again from today's record (filing opens). */
  reconsider = false,
): WeighedContest {
  const incumbent =
    (servingTermsOnSeat(api, contest.seatId) as unknown as TermRow[])[0] ??
    (contest.incumbentTermId
      ? (termById(api, contest.incumbentTermId) as unknown as
          TermRow | undefined)
      : undefined);
  const incumbentId =
    incumbent?.status === "serving"
      ? (incumbent.personId ?? undefined)
      : undefined;
  const rank = FAMILY_RANK[contest.family];
  const wide = contest.level === "state" || contest.level === "federal";
  const scope = wide ? raceScope(api, contest) : null;
  if (wide) {
    // stopgapId: SG-GOV-wide-resident-pool
    api.stopgap("SG-GOV-wide-resident-pool");
  }
  const pool = new Map(
    scope
      ? standingPool(api, scope).map(
          (member) => [member.personId, member] as const,
        )
      : [],
  );
  const appointed = wide ? appointedHolders(api) : new Set<string>();
  const facts = new Map<PersonId, PoolFacts>();
  const rules = filingRulesFor(api, contest, "party");
  const date = api.state.date;
  const asked: PersonId[] = [];
  const running: PersonId[] = [];
  const open: OpenContest = {
    contestId: contest.id,
    officeName: contest.title,
    filingDeadline: rules.deadline ?? contest.filingDeadline,
    ...(contest.family === "countyOffice" ? { countywide: true } : {}),
    ...(incumbentId ? { incumbentId } : {}),
    seatId: contest.seatId,
    ...(scope ? { poolFacts: facts, wideScope: scope } : {}),
    sourceIds: [contest.id, ...(incumbent ? [incumbent.id] : [])],
  };
  // Someone already running on this election day runs for one seat only,
  // and someone whose own seat is up that day defends it.
  const committed = committedOn(api, contest.electionDate, contest.id);
  for (const other of api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as ContestRow[]) {
    if (other.id === contest.id || other.electionDate !== contest.electionDate)
      continue;
    const term = other.incumbentTermId
      ? (termById(api, other.incumbentTermId) as unknown as TermRow | undefined)
      : undefined;
    if (term?.status === "serving" && term.personId)
      committed.add(term.personId);
  }
  // A member serving another seat of the same body past this election (a
  // staggered board's seats take turns) keeps that seat: they don't run
  // for a second seat they could not hold with it.
  for (const term of servingTermsOfOffice(
    api,
    contest.officeId,
  ) as unknown as TermRow[])
    if (
      term.personId &&
      term.seatId !== contest.seatId &&
      (!term.endDate || term.endDate > contest.electionDate)
    )
      committed.add(term.personId);
  // An at-large race is one race: those already running for its other seats
  // are in the field each would-be candidate weighs (the same field term).
  const weighedTable = api.moduleState(CANDIDACY_MODULE_ID).table("weighed");
  const raceRunners = atLargeGroup(api, contest)
    .filter((other) => other.id !== contest.id)
    .reduce(
      (n, other) =>
        n +
        ((weighedTable.get(other.id) as unknown as WeighedContest | undefined)
          ?.runIds.length ?? 0),
      0,
    );
  // A seat's serving holder weighs standing again wherever they live: a
  // county officeholder from outside the town still holds the county's seat.
  const residence = localResidencePlaces(api, contest);
  const weighs = (p: PersonState) =>
    p.alive &&
    (residence.includes(p.placeId) || pool.has(p.id) || p.id === incumbentId) &&
    !appointed.has(p.id) &&
    ageOnDate(p.birthDate, date) >= rules.minimumAge &&
    !isExplicitlyControlledPersonV1(api.state, p.id) &&
    !committed.has(p.id) &&
    livesWhereSeatServes(api, contest, p);
  // The incumbent weighs standing again first: one who stands down leaves
  // the seat open, and everyone else weighs it as an open seat, citing the
  // decision that opened it.
  const holder = incumbentId ? api.state.people.get(incumbentId) : undefined;
  let field = open;
  if (holder && weighs(holder)) {
    const decision = decideToRun(
      api,
      holder.id,
      { ...open, runners: 0 },
      reconsider,
    );
    if (decision) {
      asked.push(holder.id);
      if (decision.run) running.push(holder.id);
      else field = openSeatOf(open, decision.id);
    }
  }
  // A local seat: the town's counted adults weigh it from their counted
  // records; those it draws are filled in and decide in full like anyone.
  let countedWeighed = 0;
  const filledInIds: PersonId[] = [];
  if (rank <= localRank || wide) {
    const screen = countedScreen(
      api,
      { ...field, runners: raceRunners },
      residence,
      rules.minimumAge,
    );
    countedWeighed = screen.weighed;
    // The field limits itself: each runner lowers the next one's pull
    // (`candidacyFieldWeight`), so the counted adults it draws are weighed
    // from their counted records one at a time, strongest pull first, and
    // run only while the pull with the field as it stands still clears the
    // bar. A counted adult who wants to run is a decision on their counted
    // record; they are made a full person on the day they file.
    const bar = stayOutPull(api, field);
    const decisions = table(api);
    for (const voter of screen.drawn) {
      if (committed.has(voter.id)) continue;
      const id = `${field.contestId}:${voter.id}`;
      const held = decisions.get(id) as unknown as
        CandidacyDecision | undefined;
      if (held) {
        asked.push(voter.id);
        if (held.run) running.push(voter.id);
        continue;
      }
      const seat = { ...field, runners: running.length + raceRunners };
      const reasons = countedCandidacyReasons(api, voter, seat);
      let pull = api.parameter("zero");
      for (const value of Object.values(reasons)) pull += value;
      if (pull <= bar) continue;
      decisions.put({
        id,
        personId: voter.id,
        contestId: field.contestId,
        date,
        run: true,
        reasons,
        scores: [],
        sourceIds: [...field.sourceIds, voter.id, voter.householdId],
      } as unknown as { id: string });
      asked.push(voter.id);
      running.push(voter.id);
    }
    // Filing opens: a counted adult who decided to run but whose pull no
    // longer clears the bar today (the field grew) is not drawn, so they
    // decide again by the same rule as the first time, on today's date, as a
    // full person does. Still over the bar, they run and file; under it, the
    // decision reads run false with its reasons.
    if (reconsider) {
      const drawnIds = new Set(screen.drawn.map((voter) => voter.id));
      const stranded = new Set(
        candidatesFor(api, field.contestId)
          .map((decision) => decision.personId)
          .filter(
            (id) =>
              !drawnIds.has(id) &&
              !asked.includes(id) &&
              !committed.has(id) &&
              !api.state.people.has(id),
          ),
      );
      const voters = stranded.size
        ? countedResidents(api.state as CoreState).filter(
            (voter) =>
              stranded.has(voter.id) && residence.includes(voter.placeId),
          )
        : [];
      for (const voter of voters.sort((a, b) => a.id.localeCompare(b.id))) {
        const id = `${field.contestId}:${voter.id}`;
        const held = decisions.get(id) as unknown as CandidacyDecision;
        const seat = { ...field, runners: running.length + raceRunners };
        const reasons = countedCandidacyReasons(api, voter, seat);
        let pull = api.parameter("zero");
        for (const value of Object.values(reasons)) pull += value;
        const run = pull > bar;
        decisions.put({ ...held, date, run, reasons } as unknown as {
          id: string;
        });
        asked.push(voter.id);
        if (run) running.push(voter.id);
      }
    }
  }
  const people = [...api.state.people.values()]
    .filter((p) => !asked.includes(p.id) && weighs(p))
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const person of people) {
    if (scope)
      facts.set(
        person.id,
        poolFactsFor(api, person, scope, pool.get(person.id)),
      );
    const decision = decideToRun(
      api,
      person.id,
      { ...field, runners: running.length + raceRunners },
      reconsider,
    );
    if (!decision) continue;
    asked.push(person.id);
    if (decision.run) running.push(person.id);
  }
  const row: WeighedContest = {
    id: contest.id,
    contestId: contest.id,
    date,
    askedIds: asked,
    runIds: running,
    countedWeighed,
    filledInIds,
    filedOn: null,
    ...(raceRunners ? { raceRunners } : {}),
  };
  api
    .moduleState(CANDIDACY_MODULE_ID)
    .table("weighed")
    .put(row as unknown as { id: string });
  return row;
}

/** The seat as the rest of the town weighs it once its incumbent stands down. */
function openSeatOf(open: OpenContest, stoodDown: string): OpenContest {
  const seat: OpenContest = {
    ...open,
    sourceIds: [...open.sourceIds, stoodDown],
  };
  delete seat.incumbentId;
  return seat;
}

/** Everyone who decided to run in a contest held on this election day. */
function committedOn(
  api: CoreAPI,
  electionDate: string,
  /** The contest being weighed: its own earlier runners are not committed elsewhere. */
  exceptContestId?: string,
): Set<PersonId> {
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  const weighed = api.moduleState(CANDIDACY_MODULE_ID).table("weighed");
  const out = new Set<PersonId>();
  // Everyone who decided to run, or filed (even if asked to run by a party or
  // a retiring holder: those asks file without a weighed row), for another
  // seat that day.
  for (const other of contests.query("byDate", [
    electionDate,
  ]) as unknown as ContestRow[]) {
    if (other.id === exceptContestId) continue;
    for (const id of (
      weighed.get(other.id) as unknown as WeighedContest | undefined
    )?.runIds ?? [])
      out.add(id);
    for (const filing of filings.query("byContest", [
      other.id,
    ]) as unknown as FilingRow[])
      if (filing.status !== "withdrawn") out.add(filing.personId as PersonId);
  }
  return out;
}

/** Each counted adult's pull to run apart from the seat itself, cached for the year. */
const countedBases = new WeakMap<
  object,
  {
    year: string;
    places: readonly (string | null)[];
    rows: { voter: CountedVoter; base: number }[];
  }
>();

/**
 * The town's counted adults weigh a local seat from their counted records:
 * every reason the record holds, against the same pull of staying out.
 * Returns how many weighed it and those it draws, strongest pull first.
 */
function countedScreen(
  api: CoreAPI,
  open: OpenContest,
  placeIds: readonly (string | null)[],
  minimumAge: number,
): { weighed: number; drawn: CountedVoter[] } {
  const year = api.state.date.slice(0, 4);
  let held = countedBases.get(api.state);
  if (
    !held ||
    held.year !== year ||
    !placeIds.every((id) => held!.places.includes(id))
  ) {
    // Only the counted residents who vote are drawn to run (`countedVoters`,
    // which leaves out the rooms of people the state bars while held in
    // prison).
    const places = [
      ...new Set([...(held?.year === year ? held.places : []), ...placeIds]),
    ];
    held = {
      year,
      places,
      rows: countedVoters(api)
        .filter((voter) => places.includes(voter.placeId))
        .map((voter) => {
          // The pull apart from the seat: an open town seat with no one
          // running yet, which bounds every seat's pull from above but for
          // the incumbent's record, which only a seat with one can add.
          const reasons = countedCandidacyReasons(api, voter, {
            contestId: open.contestId,
            officeName: open.officeName,
            filingDeadline: open.filingDeadline,
            sourceIds: open.sourceIds,
          });
          // A seat's own law (a revolving-door law) only lowers the pull,
          // so it is left out of the bound.
          let base = -(reasons.afterOffice ?? api.parameter("zero"));
          for (const value of Object.values(reasons)) base += value;
          return { voter, base };
        })
        .sort(
          (a, b) => b.base - a.base || a.voter.id.localeCompare(b.voter.id),
        ),
    };
    countedBases.set(api.state, held);
  }
  const bar = stayOutPull(api, open);
  // The most an incumbent's record can add to the cached pull.
  const record = open.incumbentId
    ? c(api, "candidacyRecordGapWeight")
    : api.parameter("zero");
  // Old enough to file: born on or before this day minus the minimum age.
  const today = api.state.date;
  const bornBy = `${Number(today.slice(0, 4)) - minimumAge}${today.slice(4)}`;
  let weighed = api.parameter("zero");
  // The year's pulls are kept, but only those still in the town's counts
  // today weigh the seat: someone who has died, moved or been filled in since
  // is not drawn from them.
  const counted = new Set(
    countedResidents(api.state as CoreState).map((voter) => voter.id),
  );
  const here = (voter: CountedVoter) =>
    voter.birthDate <= bornBy &&
    counted.has(voter.id) &&
    !api.state.people.has(voter.id);
  const wanted = (voter: CountedVoter) => placeIds.includes(voter.placeId);
  for (const { voter } of held.rows)
    if (wanted(voter) && here(voter)) weighed += voter.weight;
  const drawn: CountedVoter[] = [];
  for (const { voter, base } of held.rows) {
    // Sorted by pull: past here no one clears the bar.
    if (!open.wideScope && base + record <= bar) break;
    if (!wanted(voter) || !here(voter)) continue;
    const reasons = countedCandidacyReasons(api, voter, open);
    let pull = api.parameter("zero");
    for (const value of Object.values(reasons)) pull += value;
    if (pull > bar) drawn.push(voter);
  }
  return { weighed, drawn };
}

/**
 * Filing opens: the town's adults who stayed out weigh the seat again from
 * what has happened since they first did (a cause taken up, the incumbent's
 * votes), then each runner files with the place's filing office.
 */
export function fileRunners(
  api: CoreAPI,
  contest: ContestRow,
  localRank: number = LOCAL_RANK,
): void {
  const weighed = api.moduleState(CANDIDACY_MODULE_ID).table("weighed");
  const first = weighed.get(contest.id) as unknown as
    WeighedContest | undefined;
  if (!first || first.filedOn !== null) return;
  // Filing opens: each party asks first, so the day's weighing counts the ask.
  const askedFirst = askBeforeWeighing(api, contest);
  // Weighed again when time has passed, or when an ask came after a weighing
  // the same day (a special election weighed the day filing opens): the asked
  // weigh the seat with the ask, never on an earlier day's "no".
  const row =
    first.date < api.state.date || askedFirst.length
      ? weighContest(api, contest, localRank, true)
      : first;
  // Every drawn counted runner is filled in before any platform is read, so
  // the electorate the platforms weigh is rebuilt once for the contest, not
  // once per runner (a fill-in changes the people it is keyed on).
  for (const personId of row.runIds)
    if (
      decisionOf(api, contest.id, personId) &&
      !api.state.people.has(personId)
    )
      fillInPerson(api.state as CoreState, personId);
  for (const personId of row.runIds) {
    const decision = decisionOf(api, contest.id, personId);
    const person = api.state.people.get(personId);
    if (!decision || !person) continue;
    const filing: NonNullable<CandidacyDecision["filing"]> = person.alive
      ? fileFor(api, person, contest, Boolean(seatParty(api, contest)))
      : { status: "refused", filingId: null, unmet: ["not-available"] };
    table(api).put({ ...decision, filing } as unknown as { id: string });
    if (filing.status === "refused")
      withdrawFiling(api, contest.id, personId, "announced");
  }
  // A runner the filing day's weighing no longer holds (gone from the town,
  // dead) is refused for the rules they no longer meet, so every decision to
  // run ends with a filing or a refusal.
  for (const decision of candidatesFor(api, contest.id)) {
    if (decision.filing || row.runIds.includes(decision.personId)) continue;
    const person = api.state.people.get(decision.personId);
    const unmet = person?.alive
      ? checkEligibility(api, decision.personId, contest.id, null)
          .filter((check) => !check.met)
          .map((check) => check.rule)
      : [];
    const refused: NonNullable<CandidacyDecision["filing"]> = {
      status: "refused",
      filingId: null,
      unmet: unmet.length ? unmet : ["not-available"],
    };
    table(api).put({ ...decision, filing: refused } as unknown as {
      id: string;
    });
    withdrawFiling(api, contest.id, decision.personId, "announced");
  }
  weighed.put({ ...row, filedOn: api.state.date } as unknown as {
    id: string;
  });
  // A member the day's weighing did not reach (it weighs only some of a
  // wide seat's people) still weighs the ask they were given.
  for (const { person, chairId, recordId } of askedFirst)
    if (!decisionOf(api, contest.id, person.id))
      decideAsked(api, contest, person, chairId, recordId);
  askForCandidates(api, contest);
  askForGroupCandidates(api, contest);
  askForSuccessor(api, contest);
}

/**
 * Announcing before filing opens (owner, Nov 17: "Of course, other people
 * should be able to do it early"; CTO on #9995: each candidate decides when to
 * announce from their own record, the way the town's candidates decide to
 * file). A runner who has decided to run weighs, the day they decided and
 * every candidacyAnnounceEveryDays after until the window opens, announcing
 * now against waiting to file, through the core's one chooser: their ambition,
 * how many people know them, whether the seat is open, the party and civic
 * roles they already hold, and how near the window is pull toward announcing;
 * what waiting is worth pulls the other way. One who announces does it through
 * the elections engine's one announcement (`announceCandidacy`), the same row
 * and record the player's announcement makes, and files it when the window
 * opens (`fileRunners`).
 */
function announceAction(id: string, announcing: boolean): ActionDefinition {
  return {
    id,
    actKinds: decisionKinds("candidacy.announce", id),
    goalKinds: [],
    need: "time",
    effortParameter: "zero",
    effectParameter: "one",
    targetKind: "contest",
    effect: "candidacy",
    reasonBindings: [
      {
        id: "announce-circumstances",
        provider: "candidacy-announce-circumstances",
        weightParameter: "one",
        arguments: { announcing: String(announcing) },
      },
    ],
  };
}
export const ANNOUNCE = announceAction("candidacy-announce", true);
export const WAIT_TO_FILE = announceAction("candidacy-wait-to-file", false);

const pendingAnnounce = new WeakMap<object, ContestRow>();

/** Whoever serves the contest's seat today, as the weighing reads its incumbent. */
function seatHolderOf(api: CoreAPI, contest: ContestRow): string | null {
  const serving = (
    servingTermsOnSeat(api, contest.seatId) as unknown as TermRow[]
  )[0];
  return serving?.personId ?? null;
}

/** What draws a runner to say so now rather than at the filing counter, from their own record. */
export function announceReasons(
  api: CoreAPI,
  person: Readonly<PersonState>,
  contest: ContestRow,
): Record<string, number> {
  const zero = api.parameter("zero");
  const one = api.parameter("one");
  const roles = rolesOfNamed(api, person);
  const toWindow = daysBetweenText(
    api.state.date,
    filingWindowOpens(api, contest),
  );
  const lead = c(api, "candidacyDecisionLeadDays");
  return {
    ambition:
      c(api, "candidacyAnnounceAmbitionWeight") *
      Math.min(one, ambitionOf(person)),
    standing:
      c(api, "candidacyAnnounceStandingWeight") *
      Math.min(one, person.knownIds.size / c(api, "candidacyStandingCircle")),
    openSeat: seatHolderOf(api, contest)
      ? zero
      : c(api, "candidacyAnnounceOpenSeatWeight"),
    built:
      c(api, "candidacyAnnounceBuiltWeight") *
      Math.min(one, roles.partyActivity + roles.civicRoles),
    // The window draws nearer: a sliding pull from nothing a lead's length
    // away to its full weight on the eve of filing.
    near:
      c(api, "candidacyAnnounceNearWeight") *
      Math.min(one, Math.max(zero, one - toWindow / lead)),
  };
}

/** The runners of a weighed contest weigh announcing today; those who choose it announce. */
export function weighAnnouncing(api: CoreAPI, contest: ContestRow): void {
  const weighed = api
    .moduleState(CANDIDACY_MODULE_ID)
    .table("weighed")
    .get(contest.id) as unknown as WeighedContest | undefined;
  if (!weighed || weighed.filedOn !== null) return;
  if (filingWindowOpens(api, contest) <= api.state.date) return;
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  const partisan = Boolean(seatParty(api, contest));
  for (const personId of weighed.runIds) {
    const person = api.state.people.get(personId);
    // A counted runner is filled in when they file (`fileRunners`); until
    // then they have no full record to weigh announcing from.
    // stopgapId: SG-GOV-counted-runner-announces-at-filing
    if (!person) {
      api.stopgap("SG-GOV-counted-runner-announces-at-filing");
      continue;
    }
    if (!person.alive || isExplicitlyControlledPersonV1(api.state, personId))
      continue;
    const decision = decisionOf(api, contest.id, personId);
    if (!decision?.run) continue;
    if (filings.get(`filing:${contest.id}:${personId}`)) continue;
    pendingAnnounce.set(api.state, contest);
    const scored = scoreOffers(
      api.state,
      personId,
      [WAIT_TO_FILE, ANNOUNCE].map((definition) => ({
        definition,
        targetId: contest.id,
        availableHours: api.parameter("hoursPerDay"),
      })),
      { needValues: { time: api.parameter("zero") } },
    );
    const chosen = decisionFromScores(api.state, personId, scored);
    pendingAnnounce.delete(api.state);
    if (chosen.selected?.definition.id !== ANNOUNCE.id) continue;
    const made = announceCandidacy(api, {
      personId,
      contestId: contest.id,
      ...runnerPaper(api, person, contest, partisan),
    });
    if (made.status !== "announced") continue;
    // Why they said so when they did, kept with their decision to run.
    table(api).put({
      ...decision,
      announced: {
        date: api.state.date,
        filingId: made.filing.id,
        reasons: announceReasons(api, person, contest),
      },
    } as unknown as { id: string });
  }
}

/** The kind of a party's ask that someone run for a seat. */
export const PARTY_ASKED_EVENT = "party-asked";
/** An outgoing holder asked a resident to succeed them in a seat no one filed for. */
export const SUCCESSOR_ASKED_EVENT = "successor-asked";
/**
 * A residents' group whose way the seat's holder voted against asked one of
 * its members to run (story pattern A09, "Someone put your name in").
 */
export const GROUP_ASKED_EVENT = "group-asked";
/** The asks to run a person weighs or answers, by who asked. */
type AskKind =
  | typeof PARTY_ASKED_EVENT
  | typeof GROUP_ASKED_EVENT
  | typeof SUCCESSOR_ASKED_EVENT;
/** The reason an ask is weighed as, by its kind, so a decision says who asked. */
const ASK_REASON: Readonly<Record<AskKind, string>> = {
  [PARTY_ASKED_EVENT]: "partyAsked",
  [GROUP_ASKED_EVENT]: "groupAsked",
  [SUCCESSOR_ASKED_EVENT]: "successorAsked",
};
/** The pull of an ask, by its kind; a holder's ask is weighed as a party's is. */
const ASK_PULL: Readonly<Record<AskKind, string>> = {
  [PARTY_ASKED_EVENT]: "candidacyPartyAskPull",
  [GROUP_ASKED_EVENT]: "candidacyGroupAskPull",
  [SUCCESSOR_ASKED_EVENT]: "candidacyPartyAskPull",
};
/** An ask's kind from its record id, which opens with it. */
const askKindOf = (recordId: string): AskKind =>
  recordId.startsWith(`${GROUP_ASKED_EVENT}:`)
    ? GROUP_ASKED_EVENT
    : recordId.startsWith(`${SUCCESSOR_ASKED_EVENT}:`)
      ? SUCCESSOR_ASKED_EVENT
      : PARTY_ASKED_EVENT;
/** The reply in an ask's scene that means not now: the party goes on to its next member, as for a no. */
const NOT_NOW: ReadonlySet<string> = new Set(["stall"]);

/**
 * A party with no one filed for a partisan seat looks for someone to run
 * (owner, Oct 14 and Oct 25: the Pendergast approach). The day filing opens,
 * once the town's runners have filed, its chair asks the party's own members
 * in town who could hold the seat (those who file under its label, by the
 * filing's own membership rule): those the chair is closest to first, then
 * those the most people know (the party's read of who can carry it). Each ask
 * is a record for the member and the chair. The member weighs running again with the ask as a reason; the
 * first who decides to run files, and the party asks no one else. A member
 * whose choices are the player's answers in the scene the ask stages.
 */
/** Members asked today, so a chair asks one member to run for one seat a day. */
const askedOn = new WeakMap<object, { date: string; ids: Set<string> }>();
/**
 * The player asked today by an outgoing holder or a group, in a scene of its
 * own. Their party, finding the player's day taken, calls back on a later day
 * while filing is open (`waitsOnPlayer`), and never passes the player over
 * for a seat because of one day (CTO, Dec 3, on the Story lead's SL14; in
 * Marpi, Northern Mariana Islands, one holder's ask kept the party from
 * asking the player for any of 24 partisan seats).
 */
const playerAskedOn = new WeakMap<object, { date: string; ids: Set<string> }>();
/** The ask kinds the player answers in a scene of their own (data/candidacy/player-asks.json). */
const SEEN_BY_PLAYER: ReadonlySet<string> = new Set(playerAsks.seenByPlayer);
/**
 * An ask of this kind may reach this person: the player only by an ask they
 * see, since an ask the player can't see never reaches them or takes their
 * day (CTO, Dec 3: "Nothing happens to the player off screen").
 */
function mayAsk(api: CoreAPI, personId: PersonId, kind: AskKind): boolean {
  return (
    SEEN_BY_PLAYER.has(kind) ||
    !isExplicitlyControlledPersonV1(api.state, personId)
  );
}
function askedToday(api: CoreAPI, book = askedOn): Set<string> {
  const held = book.get(api.state);
  if (held?.date === api.state.date) return held.ids;
  const today = { date: api.state.date, ids: new Set<string>() };
  book.set(api.state, today);
  return today.ids;
}
/** The day's set an ask that is not the party's marks this person in. */
function askedApartToday(api: CoreAPI, personId: PersonId): Set<string> {
  return isExplicitlyControlledPersonV1(api.state, personId)
    ? askedToday(api, playerAskedOn)
    : askedToday(api);
}

/**
 * A seat's open asks: each party in town with no one filed under its label
 * for a partisan seat, its chair, and the members it would ask in turn (none
 * already asked today for another seat).
 */
export function partyProspects(
  api: CoreAPI,
  contest: ContestRow,
): {
  readonly party: PartyRow;
  readonly chairId: PersonId;
  readonly members: readonly PersonState[];
  /** The player, among those the chair would ask, was asked today by someone else: the party calls back. */
  readonly waitsOnPlayer: boolean;
}[] {
  if (!api.state.modules.has(PARTIES_MODULE_ID) || !seatParty(api, contest))
    return [];
  const date = api.state.date;
  const town = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("town")
    .get("town") as unknown as { townPlaceId: string };
  const filings = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .query("byContest", [contest.id]) as unknown as FilingRow[];
  const committed = committedOn(api, contest.electionDate, contest.id);
  const ties = api.moduleState(PARTIES_MODULE_ID).table("ties");
  const rules = filingRulesFor(api, contest, "party");
  const asked = askedToday(api);
  const playerTaken = askedToday(api, playerAskedOn);
  const out: {
    party: PartyRow;
    chairId: PersonId;
    members: PersonState[];
    waitsOnPlayer: boolean;
  }[] = [];
  for (const party of partiesHere(api)) {
    const chairId = party.leaderId as PersonId | null;
    if (!chairId || !api.state.people.has(chairId)) continue;
    const named = party.name.toLowerCase();
    if (filings.some((row) => row.party?.toLowerCase() === named)) continue;
    const askable = (tie: TieRow) =>
      api.state.people.get(tie.personId as PersonId);
    // Its members and those with no party whose lean is on its side
    // (story pattern A05: "a party member or lean to the party"); a leaner who
    // says yes joins before filing (`joinIfAsked`). A party on neither side
    // has no leaners.
    const leaners =
      party.side === 0
        ? []
        : (["no-party", "independent"] as const).flatMap((kind) =>
            (ties.query("byTie", [kind]) as unknown as TieRow[]).filter(
              (tie) => !tie.partyId,
            ),
          );
    const ranked = (rows: readonly TieRow[], member: boolean) =>
      rows
        .map(askable)
        // Only with some inroads on record (owner, Oct 15: "The party asks
        // someone to run only with some inroads on record"): the member knows
        // the chair or the two have a tie. A stranger is never asked. Read
        // first, so the few with inroads are the only ones weighed further.
        .filter(
          (person): person is PersonState =>
            !!person &&
            (person.knownIds.has(chairId) ||
              api.state.relationships.has(
                person.id < chairId
                  ? `${person.id}:${chairId}`
                  : `${chairId}:${person.id}`,
              )),
        )
        // A leaner's lean is read as it is today, not as their tie wrote it.
        .filter(
          (person) =>
            member || Math.sign(leanOf(api, person.id)) === party.side,
        )
        .filter(
          (person): person is PersonState =>
            !!person?.alive &&
            person.id !== chairId &&
            // The chair recruits from outside their own home: someone who lives
            // with the chair is not visited, so the ask would stage no scene.
            person.householdId !== api.state.people.get(chairId)?.householdId &&
            person.placeId === town.townPlaceId &&
            !asked.has(person.id) &&
            ageOnDate(person.birthDate, date) >= rules.minimumAge &&
            !committed.has(person.id) &&
            !filings.some((row) => row.personId === person.id) &&
            !checkEligibility(api, person.id, contest.id, party.name).some(
              // A leaner joins on a yes, so membership is not yet asked of them.
              (check) =>
                !check.met && (member || check.rule !== "party-member"),
            ),
        )
        // Inroads first, then standing (Oct 14: a high-standing member may be
        // propositioned).
        .map((person) => ({
          person,
          member,
          closeness: closenessBetween(api.state, person.id, chairId),
        }));
    // Everyone with inroads, ranked as a chair picks: those the chair is
    // closest to first, a member before a leaner only where they are as
    // close, then those the most people know (Story lead SL6, Dec 2: a
    // regular at the meetings the chair knows well outranks a member the chair
    // has never met).
    const members = [
      ...ranked(
        (ties.query("byParty", [party.id]) as unknown as TieRow[]).filter(
          (tie) => tie.tie === "party",
        ),
        true,
      ),
      ...ranked(leaners, false),
    ]
      .sort(
        (a, b) =>
          b.closeness - a.closeness ||
          Number(b.member) - Number(a.member) ||
          b.person.knownIds.size - a.person.knownIds.size ||
          a.person.id.localeCompare(b.person.id),
      )
      .map((row) => row.person)
      .slice(0, c(api, "candidacyPartyAskTries"));
    const waitsOnPlayer = members.some((person) => playerTaken.has(person.id));
    out.push({
      party,
      chairId,
      members: members.filter((person) => !playerTaken.has(person.id)),
      waitsOnPlayer,
    });
  }
  return out;
}

/**
 * A seat no one has filed for, whose holder is standing down: the outgoing
 * officeholder asks the people they are closest to, then the best known, to
 * succeed them (being asked by someone you know is among the strongest spurs
 * to run: Lawless and Fox 2010, ch. 5; Broockman 2014). Each ask is a record;
 * the asked person weighs running again with it as a reason, the first who
 * decides to run files, and the holder asks no one else.
 */
function askForSuccessor(api: CoreAPI, contest: ContestRow): void {
  const date = api.state.date;
  const filings = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .query("byContest", [contest.id]) as unknown as FilingRow[];
  if (filings.length) return;
  const holder = (
    servingTermsOnSeat(api, contest.seatId) as unknown as TermRow[]
  )[0];
  const holderId = holder?.personId as PersonId | null | undefined;
  if (!holderId || !api.state.people.get(holderId)?.alive) return;
  const stood = decisionOf(api, contest.id, holderId);
  if (!stood || stood.run || stood.reasons.standAgain === undefined) return;
  const town = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("town")
    .get("town") as unknown as { townPlaceId: string };
  const rules = filingRulesFor(api, contest, "party");
  const committed = committedOn(api, contest.electionDate, contest.id);
  const asked = askedToday(api);
  // Those who weighed the seat at filing and stayed out, by the pull their
  // own decision recorded (their reasons before any ask), the closest to the
  // holder first among equals.
  const weighedRow = api
    .moduleState(CANDIDACY_MODULE_ID)
    .table("weighed")
    .get(contest.id) as unknown as WeighedContest | undefined;
  // The player never weighs a seat in the day's weighing, so the holder
  // reaches them only by knowing them (an ask is the holder's own); their
  // pull is the same reasons the weighing would give them, read, not decided.
  const playerId = (api.state as CoreState).playerId as PersonId | undefined;
  const player = playerId ? api.state.people.get(playerId) : undefined;
  const reachesPlayer =
    !!player &&
    mayAsk(api, player.id, SUCCESSOR_ASKED_EVENT) &&
    (player.knownIds.has(holderId) ||
      api.state.relationships.has(
        player.id < holderId
          ? `${player.id}:${holderId}`
          : `${holderId}:${player.id}`,
      ));
  const openSeat: OpenContest = {
    contestId: contest.id,
    officeName: contest.title,
    filingDeadline: rules.deadline ?? contest.filingDeadline,
    seatId: contest.seatId,
    sourceIds: [contest.id, stood.id],
  };
  const pullOf = (person: PersonState) =>
    Object.values(
      isExplicitlyControlledPersonV1(api.state, person.id)
        ? candidacyReasons(api, person, openSeat)
        : (decisionOf(api, contest.id, person.id)?.reasons ?? {}),
    ).reduce((x, y) => x + y, 0);
  const prospects = [
    ...(weighedRow?.askedIds ?? []),
    ...(reachesPlayer && player ? [player.id] : []),
  ]
    .map((id) => api.state.people.get(id))
    .filter(
      (person): person is PersonState =>
        !!person?.alive &&
        person.id !== holderId &&
        person.placeId === town.townPlaceId &&
        !asked.has(person.id) &&
        !askedApartToday(api, person.id).has(person.id) &&
        !committed.has(person.id) &&
        !decisionOf(api, contest.id, person.id)?.run &&
        ageOnDate(person.birthDate, date) >= rules.minimumAge,
    )
    .map((person) => ({ person, pull: pullOf(person) }))
    .sort((x, y) => y.pull - x.pull || x.person.id.localeCompare(y.person.id))
    .filter(
      ({ person }) =>
        !checkEligibility(api, person.id, contest.id, null).some(
          (check) => !check.met,
        ),
    )
    .slice(0, c(api, "candidacyPartyAskTries"));
  for (const { person } of prospects) {
    const recordId = `${SUCCESSOR_ASKED_EVENT}:${contest.id}:${person.id}`;
    if (api.state.eventIds.has(recordId)) continue;
    askedApartToday(api, person.id).add(person.id);
    api.emit({
      id: recordId,
      date,
      kind: SUCCESSOR_ASKED_EVENT,
      personIds: [person.id, holderId],
      placeId: town.townPlaceId,
      source: {
        tag: "SOURCED",
        citation: `The outgoing holder asks a resident to run for ${contest.title}`,
        asOf: date,
      },
      facts: {
        askedId: person.id,
        holderId,
        contestId: contest.id,
        office: contest.title,
        filingDeadline: rules.deadline ?? contest.filingDeadline,
      },
    });
    // The player answers in the scene the ask stages, and the holder waits on
    // that answer (`answerAsk`).
    if (isExplicitlyControlledPersonV1(api.state, person.id)) break;
    const decision = decideToRun(
      api,
      person.id,
      {
        contestId: contest.id,
        officeName: contest.title,
        filingDeadline: rules.deadline ?? contest.filingDeadline,
        askedBy: { recordId, chairId: holderId },
        sourceIds: [contest.id, recordId, stood.id],
      },
      true,
    );
    if (!decision?.run) continue;
    const filing = fileFor(
      api,
      person,
      contest,
      Boolean(seatParty(api, contest)),
    );
    table(api).put({ ...decision, filing } as unknown as { id: string });
    if (filing.status !== "refused") break;
  }
}

/** One party's ask to one member or leaner, kept as the record they and the chair both hold. */
function writeAsk(
  api: CoreAPI,
  contest: ContestRow,
  party: PartyRow,
  chairId: PersonId,
  person: PersonState,
  recordId: string,
): void {
  const town = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("town")
    .get("town") as unknown as { townPlaceId: string };
  const rules = filingRulesFor(api, contest, "party");
  const date = api.state.date;
  askedToday(api).add(person.id);
  api.emit({
    id: recordId,
    date,
    kind: PARTY_ASKED_EVENT,
    personIds: [person.id, chairId],
    placeId: town.townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `The ${party.name} party's chair asks someone to run for ${contest.title}`,
      asOf: date,
    },
    facts: {
      askedId: person.id,
      chairId,
      partyId: party.id,
      party: party.name,
      // Asked as a member, or as someone with no party who leans its way.
      member: partyTie(api, person.id)?.partyId === party.id ? "yes" : "no",
      contestId: contest.id,
      office: contest.title,
      filingDeadline: rules.deadline ?? contest.filingDeadline,
    },
  });
  // A seasoned officeholder of the party takes the member under their wing;
  // the next day's advice scene reads who.
  takeUnderWing(api, person.id, party.id, recordId);
}

/**
 * Filing opens, before the day's weighing: each party asks the member it
 * would ask first for the seat, as a party recruits while the window is open
 * (owner, Oct 14). Being asked is one of the reasons that member weighs the
 * seat that day (`askOf`), so an ask can bring in someone who had not yet
 * decided to run. A party whose member says no, and a party with no one
 * filed after the weighing, goes on to its next member (`askForCandidates`).
 */
function askBeforeWeighing(
  api: CoreAPI,
  contest: ContestRow,
): { person: PersonState; chairId: PersonId; recordId: string }[] {
  const written: {
    person: PersonState;
    chairId: PersonId;
    recordId: string;
  }[] = [];
  for (const { party, chairId, members } of partyProspects(api, contest)) {
    // The first member who has not already decided to run: an ask is for
    // someone who might be brought in.
    // The day's weighing is the member's own; the player answers in the scene
    // their ask stages (after the weighing, for a party with no one filed),
    // never in it.
    const person = members.find(
      (member) =>
        !decisionOf(api, contest.id, member.id)?.run &&
        !isExplicitlyControlledPersonV1(api.state, member.id),
    );
    if (!person) continue;
    const recordId = `${PARTY_ASKED_EVENT}:${contest.id}:${party.id}:${person.id}`;
    if (api.state.eventIds.has(recordId)) continue;
    writeAsk(api, contest, party, chairId, person, recordId);
    written.push({ person, chairId, recordId });
  }
  return written;
}

/**
 * The ask that reached this person for this seat from a party, if one was
 * written: their own party's, or, for someone with no party, the ask of a
 * party they lean toward (`partyProspects`).
 */
function askOf(
  api: CoreAPI,
  contestId: string,
  personId: PersonId,
):
  | {
      readonly recordId: string;
      readonly chairId: PersonId;
      readonly partyId: string;
    }
  | undefined {
  if (!api.state.modules.has(PARTIES_MODULE_ID)) return undefined;
  const tie = partyTie(api, personId);
  for (const party of partiesHere(api)) {
    if (tie?.partyId && party.id !== tie.partyId) continue;
    const recordId = `${PARTY_ASKED_EVENT}:${contestId}:${party.id}:${personId}`;
    if (!api.state.eventIds.has(recordId) || !party.leaderId) continue;
    return { recordId, chairId: party.leaderId as PersonId, partyId: party.id };
  }
  return undefined;
}

/**
 * Someone with no party whom a party asked to run for this seat joins it as
 * they file under its label (American parties take any voter who registers
 * with them: `joinParty`). A member, or someone no party asked, is unchanged.
 */
function joinIfAsked(
  api: CoreAPI,
  personId: PersonId,
  contestId: string,
): void {
  if (partyTie(api, personId)?.partyId) return;
  const ask = askOf(api, contestId, personId);
  if (ask) joinParty(api, personId, ask.partyId);
}

/**
 * A member the party asked weighs running with the ask as a reason: the
 * decision is kept, and one who decides to run files. True when a filing
 * stands.
 */
function decideAsked(
  api: CoreAPI,
  contest: ContestRow,
  person: PersonState,
  chairId: PersonId,
  recordId: string,
  /** A party's ask is for its label; a group's runs under the seat's own rule. */
  partisan = true,
): boolean {
  const rules = filingRulesFor(api, contest, "party");
  const incumbent = (
    servingTermsOnSeat(api, contest.seatId) as unknown as TermRow[]
  )[0];
  // An incumbent who decided to stand down leaves the seat open: a party asks
  // its members to run for an open seat, citing that decision, as everyone
  // else weighs it.
  const incumbentDecision = incumbent?.personId
    ? decisionOf(api, contest.id, incumbent.personId as PersonId)
    : undefined;
  const standDown =
    incumbentDecision &&
    incumbentDecision.reasons.standAgain !== undefined &&
    !incumbentDecision.run
      ? incumbentDecision
      : undefined;
  const decision = decideToRun(
    api,
    person.id,
    {
      contestId: contest.id,
      officeName: contest.title,
      filingDeadline: rules.deadline ?? contest.filingDeadline,
      ...(incumbent?.personId && !standDown
        ? { incumbentId: incumbent.personId as PersonId }
        : {}),
      seatId: contest.seatId,
      askedBy: { recordId, chairId },
      sourceIds: [contest.id, recordId, ...(standDown ? [standDown.id] : [])],
    },
    true,
  );
  if (!decision?.run) return false;
  const filing = fileFor(api, person, contest, partisan);
  table(api).put({ ...decision, filing } as unknown as { id: string });
  return filing.status !== "refused";
}

/**
 * The residents' groups that would ask someone to run for a seat, each with
 * its speaker and the members it would ask in turn (story pattern A09,
 * "Someone put your name in"; recruitment by activists and organizations,
 * Lawless and Fox 2010, ch. 5). A group asks when the seat's holder voted
 * against its way on its own question (the holder's recorded votes, the same
 * read the record gap uses) and none of its members has filed for the seat.
 * It asks the members it has inroads with, as a party does: those closest to
 * its speaker first, then those the most people know.
 */
export function groupProspects(
  api: CoreAPI,
  contest: ContestRow,
): {
  readonly group: GroupRow;
  readonly organizerId: PersonId;
  readonly question: string;
  readonly members: readonly PersonState[];
}[] {
  if (!api.state.modules.has(INTEREST_GROUPS_MODULE_ID)) return [];
  const holderId = (
    servingTermsOnSeat(api, contest.seatId) as unknown as TermRow[]
  )[0]?.personId as PersonId | null | undefined;
  if (!holderId) return [];
  const votes = incumbentVotes(api, holderId);
  if (!votes.length) return [];
  const date = api.state.date;
  const town = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("town")
    .get("town") as unknown as { townPlaceId: string };
  const filings = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .query("byContest", [contest.id]) as unknown as FilingRow[];
  const committed = committedOn(api, contest.electionDate, contest.id);
  const rules = filingRulesFor(api, contest, "party");
  const asked = askedToday(api);
  const partisan = Boolean(seatParty(api, contest));
  const out: {
    group: GroupRow;
    organizerId: PersonId;
    question: string;
    members: PersonState[];
  }[] = [];
  for (const group of groupsHere(api)) {
    const memberIds = group.memberPersonIds ?? [];
    const organizerId = group.lobbyistId as PersonId | null;
    if (!memberIds.length || !organizerId) continue;
    if (!api.state.people.get(organizerId)?.alive) continue;
    const crossed = groupStance(group).find((stand) =>
      votes.some(
        (vote) =>
          vote.question === stand.question &&
          vote.sign === -Math.sign(stand.position),
      ),
    );
    if (!crossed) continue;
    if (filings.some((row) => memberIds.includes(row.personId))) continue;
    const members = memberIds
      .map((id) => api.state.people.get(id as PersonId))
      .filter(
        (person): person is PersonState =>
          !!person?.alive &&
          person.id !== organizerId &&
          person.id !== holderId &&
          person.placeId === town.townPlaceId &&
          mayAsk(api, person.id, GROUP_ASKED_EVENT) &&
          !asked.has(person.id) &&
          ageOnDate(person.birthDate, date) >= rules.minimumAge &&
          !committed.has(person.id) &&
          !decisionOf(api, contest.id, person.id)?.run &&
          !checkEligibility(
            api,
            person.id,
            contest.id,
            partisan ? partyOf(api, person.id) : null,
          ).some((check) => !check.met),
      )
      // Only with some inroads on record, as a party asks (owner, Oct 15).
      .filter(
        (person) =>
          person.knownIds.has(organizerId) ||
          api.state.relationships.has(
            person.id < organizerId
              ? `${person.id}:${organizerId}`
              : `${organizerId}:${person.id}`,
          ),
      )
      .map((person) => ({
        person,
        closeness: closenessBetween(api.state, person.id, organizerId),
      }))
      .sort(
        (a, b) =>
          b.closeness - a.closeness ||
          b.person.knownIds.size - a.person.knownIds.size ||
          a.person.id.localeCompare(b.person.id),
      )
      .slice(0, c(api, "candidacyPartyAskTries"))
      .map(({ person }) => person);
    if (members.length)
      out.push({ group, organizerId, question: crossed.question, members });
  }
  return out;
}

/**
 * Who put the member's name forward: the fellow member they are closest to,
 * by their tie (pattern A09's "close tie"), or none where no tie reaches one.
 */
function nominatorOf(
  api: CoreAPI,
  group: GroupRow,
  personId: PersonId,
  organizerId: PersonId,
): PersonId | undefined {
  let best: { id: PersonId; closeness: number } | undefined;
  for (const id of group.memberPersonIds ?? []) {
    if (id === personId || id === organizerId) continue;
    if (!api.state.people.get(id as PersonId)?.alive) continue;
    const closeness = closenessBetween(api.state, personId, id as PersonId);
    if (closeness <= api.parameter("zero")) continue;
    if (
      !best ||
      closeness > best.closeness ||
      (closeness === best.closeness && id < best.id)
    )
      best = { id: id as PersonId, closeness };
  }
  return best?.id;
}

/** One group's ask to one member, kept as the record the member and its speaker both hold. */
function writeGroupAsk(
  api: CoreAPI,
  contest: ContestRow,
  group: GroupRow,
  organizerId: PersonId,
  question: string,
  person: PersonState,
  recordId: string,
): void {
  const town = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("town")
    .get("town") as unknown as { townPlaceId: string };
  const rules = filingRulesFor(api, contest, "party");
  const date = api.state.date;
  const holderId = (
    servingTermsOnSeat(api, contest.seatId) as unknown as TermRow[]
  )[0]?.personId as PersonId | undefined;
  const nominatedById = nominatorOf(api, group, person.id, organizerId);
  askedApartToday(api, person.id).add(person.id);
  api.emit({
    id: recordId,
    date,
    kind: GROUP_ASKED_EVENT,
    personIds: [
      person.id,
      organizerId,
      ...(nominatedById ? [nominatedById] : []),
    ],
    placeId: town.townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `A residents' group asks a member to run for ${contest.title} against a holder who voted against it`,
      asOf: date,
    },
    facts: {
      askedId: person.id,
      organizerId,
      groupId: group.id,
      question,
      contestId: contest.id,
      office: contest.title,
      filingDeadline: rules.deadline ?? contest.filingDeadline,
      ...(holderId ? { holderId } : {}),
      ...(nominatedById ? { nominatedById } : {}),
    },
  });
}

/**
 * Each residents' group that would ask asks its members in turn, after the
 * day's weighing: a member weighs the ask among their reasons, and the first
 * who decides to run files. The player answers in the scene the ask stages,
 * and the group waits on that answer (`answerAsk`).
 */
function askForGroupCandidates(
  api: CoreAPI,
  contest: ContestRow,
  /** Only this group asks: its next member, after the player's answer. */
  onlyGroupId?: string,
): void {
  const partisan = Boolean(seatParty(api, contest));
  for (const { group, organizerId, question, members } of groupProspects(
    api,
    contest,
  )) {
    if (onlyGroupId && group.id !== onlyGroupId) continue;
    for (const person of members) {
      const recordId = `${GROUP_ASKED_EVENT}:${contest.id}:${group.id}:${person.id}`;
      // One ask a day: a member of two groups the holder crossed is asked by
      // the first, as a party asks one member a day.
      if (
        api.state.eventIds.has(recordId) ||
        askedToday(api).has(person.id) ||
        askedApartToday(api, person.id).has(person.id)
      )
        continue;
      writeGroupAsk(
        api,
        contest,
        group,
        organizerId,
        question,
        person,
        recordId,
      );
      if (isExplicitlyControlledPersonV1(api.state, person.id)) break;
      if (decideAsked(api, contest, person, organizerId, recordId, partisan))
        break;
    }
  }
}

/** A party's ask for a seat put off because someone else asked the player that day. */
interface CallBackRow {
  readonly id: string;
  readonly contestId: string;
  readonly partyId: string;
  /** The day the party found the player's day taken. */
  readonly since: string;
}

/**
 * The parties that found the player's day taken call back the next day, by
 * the same asking (`askForCandidates`), while the seat's filing is open. A
 * seat filled under the party's label, or past its deadline, is let go.
 */
function callBack(api: CoreAPI): void {
  const calls = api.moduleState(CANDIDACY_MODULE_ID).table("callBacks");
  const waiting = calls.rows() as unknown as CallBackRow[];
  if (!waiting.length) return;
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  for (const row of waiting) {
    if (row.since >= api.state.date) continue;
    calls.remove(row.id);
    const contest = contests.get(row.contestId) as unknown as
      ContestRow | undefined;
    if (!contest) continue;
    const rules = filingRulesFor(api, contest, "party");
    if (api.state.date > (rules.deadline ?? contest.filingDeadline)) continue;
    askForCandidates(api, contest, row.partyId);
  }
}

function askForCandidates(
  api: CoreAPI,
  contest: ContestRow,
  /** Only this party asks: its next member, after the player's answer. */
  onlyPartyId?: string,
): void {
  for (const { party, chairId, members, waitsOnPlayer } of partyProspects(
    api,
    contest,
  )) {
    if (onlyPartyId && party.id !== onlyPartyId) continue;
    // Someone else asked the player today: the chair calls the player back
    // on a later day while filing is open (`callBack`), and asks no one else
    // for the seat meanwhile.
    if (waitsOnPlayer) {
      api
        .moduleState(CANDIDACY_MODULE_ID)
        .table("callBacks")
        .put({
          id: `${contest.id}|${party.id}`,
          contestId: contest.id,
          partyId: party.id,
          since: api.state.date,
        } satisfies CallBackRow as unknown as ModuleRow);
      continue;
    }
    for (const person of members) {
      const recordId = `${PARTY_ASKED_EVENT}:${contest.id}:${party.id}:${person.id}`;
      if (api.state.eventIds.has(recordId)) continue;
      writeAsk(api, contest, party, chairId, person, recordId);
      // The player answers in the scene the ask stages, and the party waits
      // on that answer: a yes is the decision to run (`answerAsk`), a no
      // or a not-now sends the party on to its next member.
      if (isExplicitlyControlledPersonV1(api.state, person.id)) break;
      if (decideAsked(api, contest, person, chairId, recordId)) break;
    }
  }
}

/**
 * The answer to a party's ask, said in its scene: a yes is the decision to
 * run, recorded with the ask and the reply as its reasons, and the filing
 * follows with the office the place's rules name. Any other reply leaves the
 * seat to the party's next ask.
 */
/** One relative's answer to a candidate who said they would run again after a loss. */
interface BackingRow {
  readonly id: string;
  readonly personId: string;
  readonly backerId: string;
  /** 1 behind the run, -1 doubts it. */
  readonly stance: number;
  readonly date: string;
  readonly sourceIds: readonly string[];
}

function backingOf(api: CoreAPI, personId: string): readonly BackingRow[] {
  return api
    .moduleState(CANDIDACY_MODULE_ID)
    .table("backing")
    .query("byPerson", [personId]) as unknown as BackingRow[];
}

/**
 * The talk at home after a lost race (director scene `family-loss`): when the
 * candidate said they would run again and the relative answered, the answer
 * is kept for the next contest the candidate weighs. The scene's reply record
 * names the answer (`backing`); one row per relative, the latest.
 */
function noteHouseholdBacking(
  api: CoreAPI,
  event: Readonly<CoreEventInput>,
): void {
  const facts = event.facts ?? {};
  if (facts.typeKey !== "family-loss" || !facts.backing) return;
  const [personId, backerId] = event.personIds;
  if (!personId || !backerId) return;
  api
    .moduleState(CANDIDACY_MODULE_ID)
    .table("backing")
    .put({
      id: `${personId}|${backerId}`,
      personId,
      backerId,
      stance:
        facts.backing === "behind"
          ? api.parameter("one")
          : -api.parameter("one"),
      date: api.state.date,
      sourceIds: [event.id, String(facts.causeId ?? "")],
    } satisfies BackingRow as unknown as ModuleRow);
}

/**
 * A death ends the runs the dead person still had pending: an announcement,
 * or a filing still gathering signatures, leaves its race that day
 * (`withdrawFiling`), and the decision to run is refused for the rule the dead
 * no longer meet, as a runner already dead when filing opens is. The clerk
 * never checks a dead candidate's petition, so the race records why they are
 * not on its ballot. A filing already on the ballot stays; `ballot` leaves out
 * the dead.
 */
function endRunsOfTheDead(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return;
  for (const personId of event.personIds) {
    if (api.state.people.get(personId)?.alive !== false) continue;
    for (const filing of pendingFilingsOf(api, personId)) {
      withdrawFiling(api, filing.contestId, personId);
      const decision = decisionOf(api, filing.contestId, personId);
      if (!decision?.run) continue;
      table(api).put({
        ...decision,
        filing: {
          status: "refused",
          filingId: filing.id,
          unmet: ["not-available"],
        },
      } as unknown as { id: string });
    }
  }
}

/**
 * The player said no, or not now, to a party's ask: the party goes on to its
 * next member for the seat while filing is open, by the same asking the
 * first round used. The next member weighs it with the new ask as a reason.
 */
function askNextAfterRefusal(
  api: CoreAPI,
  ask: Readonly<CoreEventInput>,
): void {
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(String(ask.facts?.contestId ?? "")) as unknown as
    ContestRow | undefined;
  if (!contest) return;
  const rules = filingRulesFor(api, contest, "party");
  if (api.state.date > (rules.deadline ?? contest.filingDeadline)) return;
  if (ask.kind === GROUP_ASKED_EVENT)
    askForGroupCandidates(api, contest, String(ask.facts?.groupId ?? ""));
  else if (ask.kind === SUCCESSOR_ASKED_EVENT) askForSuccessor(api, contest);
  else askForCandidates(api, contest, String(ask.facts?.partyId ?? ""));
}

function answerAsk(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  const facts = event.facts ?? {};
  const ask = api.state.durableLog.get(String(facts.causeId ?? ""));
  if (
    ask?.kind !== PARTY_ASKED_EVENT &&
    ask?.kind !== GROUP_ASKED_EVENT &&
    ask?.kind !== SUCCESSOR_ASKED_EVENT
  )
    return;
  answerByReply(
    api,
    CANDIDACY_MODULE_ID,
    event,
    String(facts.causeId),
    {
      yes: () => runAsAsked(api, ask, event),
      no: () => askNextAfterRefusal(api, ask),
    },
    NOT_NOW,
  );
}

/** The player's yes to an ask that they run: their decision is kept and they file. */
function runAsAsked(
  api: CoreAPI,
  ask: Readonly<CoreEventInput>,
  event: Readonly<CoreEventInput>,
): void {
  const kind = ask.kind as AskKind;
  const personId = ask.facts?.askedId as PersonId | undefined;
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(String(ask.facts?.contestId ?? "")) as unknown as
    ContestRow | undefined;
  const person = personId ? api.state.people.get(personId) : undefined;
  if (!contest || !person?.alive || !event.personIds.includes(person.id))
    return;
  if (decisionOf(api, contest.id, person.id)?.filing?.filingId) return;
  const row: CandidacyDecision = {
    id: `${contest.id}:${person.id}`,
    personId: person.id,
    contestId: contest.id,
    date: api.state.date,
    run: true,
    reasons: { [ASK_REASON[kind]]: c(api, ASK_PULL[kind]) },
    scores: [],
    sourceIds: [contest.id, ask.id, event.id],
  };
  table(api).put({
    ...row,
    filing: fileFor(
      api,
      person,
      contest,
      kind === PARTY_ASKED_EVENT || Boolean(seatParty(api, contest)),
    ),
  } as unknown as { id: string });
}

/**
 * A race whose filing closed before the record began: the seat's holder and
 * the town's adults weighed it then, and each runner's filing, the holder's
 * among them, is part of the opening record (dated at the deadline). Its
 * petition was checked before the record began, so the filing stands on the
 * ballot.
 */
function weighClosedContest(
  api: CoreAPI,
  contest: ContestRow,
  localRank: number,
): void {
  // The seat's holder weighs standing again like anyone (`standsAgain`):
  // nothing filed for them before the record began.
  const row = weighContest(api, contest, localRank);
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  const positions = contestPositions(api, contest);
  // A counted adult who decided to run on their counted record is made a
  // full person the day they file, all before any platform is read.
  for (const personId of row.runIds)
    if (
      decisionOf(api, contest.id, personId) &&
      !api.state.people.has(personId)
    )
      fillInPerson(api.state as CoreState, personId);
  for (const personId of row.runIds) {
    const decision = decisionOf(api, contest.id, personId);
    if (!decision) continue;
    let party: string | null = seatParty(api, contest)
      ? partyOf(api, personId)
      : null;
    if (seatParty(api, contest) && api.state.modules.has(PARTIES_MODULE_ID)) {
      const tie = partyTie(api, personId);
      party =
        partiesHere(api).find((p) => p.id === tie?.partyId)?.name ?? party;
    }
    const rules = filingRulesFor(api, contest, party ? "party" : "independent");
    const platform = platformFromViews(api, personId, party, positions);
    const filing: FilingRow = {
      id: `filing:${contest.id}:${personId}`,
      contestId: contest.id,
      personId,
      filedOn: contest.filingDeadline,
      filedWith: rules.filedWith,
      platform,
      platformWhy: standReasons(api, contest, platform, personId, party),
      party,
      status: "on-ballot",
    };
    filings.put(filing as unknown as ModuleRow);
    table(api).put({
      ...decision,
      filing: { status: "on-ballot", filingId: filing.id, unmet: [] },
    } as unknown as { id: string });
  }
  api
    .moduleState(CANDIDACY_MODULE_ID)
    .table("weighed")
    .put({ ...row, filedOn: contest.filingDeadline } as unknown as {
      id: string;
    });
}

/**
 * Whether a serving incumbent stands again: the base reason, less what their
 * age takes from it, and their calibrated trait lean toward standing over
 * retiring (voting.stand-again).
 */
export function standsAgain(
  api: CoreAPI,
  incumbent: Readonly<PersonState>,
): boolean {
  return leanedYes(
    api.state,
    incumbent,
    "voting.stand-again",
    "stand",
    "retire",
    standAgainReason(api, incumbent),
  );
}

/**
 * The reasons to stand again before personality: the base, less the time
 * their other work takes (the same time reason a newcomer weighs, read from
 * their recorded job), less the weight of age past the pivot.
 */
export function standAgainReason(
  api: CoreAPI,
  incumbent: Readonly<PersonState>,
): number {
  const job = incumbent.jobId ? api.state.jobs.get(incumbent.jobId) : undefined;
  const hours =
    (job && job.endsAt === undefined ? job.hoursDaily : 0) /
    c(api, "candidacyFullShiftHours");
  return (
    campaignParameter("votingStandAgainBase") -
    c(api, "candidacyTimeWeight") * Math.min(1, hours) -
    campaignParameter("votingStandAgainAgeWeight") *
      Math.min(
        1,
        Math.max(
          0,
          (ageOnDate(incumbent.birthDate, api.state.date) -
            campaignParameter("votingStandAgainAgePivot")) /
            campaignParameter("votingStandAgainAgeSpan"),
        ),
      )
  );
}

/** Each day: weigh the contests whose weighing day has come, then file for those whose window opened. */
/**
 * What the voting engine does with a race closed at the opening once candidacy
 * has weighed it: how it finishes the field of a race whose filing closed
 * before the record began (its stand-in nominees, a primary already past), run
 * after the town's own runners have filed. The voting module carries it as
 * `closedContestWeighed`; every installed engine that does is asked in order.
 */
function finishClosedContest(api: CoreAPI, contest: ContestRow): void {
  for (const module of carriersOf(api.state, "closedContestWeighed"))
    module.closedContestWeighed!(api, contest);
}

function candidacyDay(api: CoreAPI, played: boolean): void {
  const held = queuesFor(api);
  if (!held) return;
  const today = api.state.date;
  while (held.opening.length) {
    const contest = held.opening.shift()!;
    weighClosedContest(api, contest, held.localRank);
    // The voting engine finishes the race's field once its own runners have filed.
    finishClosedContest(api, contest);
  }
  while (held.weigh[0] && weighingDate(api, held.weigh[0]) <= today) {
    const contest = held.weigh.shift()!;
    if (contest.filingDeadline >= today) {
      weighContest(api, contest, held.localRank);
      if (filingWindowOpens(api, contest) > today)
        held.announcing.push(contest);
    }
  }
  // Runners say so before filing opens only on played days: a skipped stretch
  // leaves them to file when the window opens.
  if (played) announceDay(api, held);
  while (held.file[0] && held.file[0].opens <= today) {
    const { contest } = held.file.shift()!;
    if (contest.filingDeadline >= today)
      fileRunners(api, contest, held.localRank);
  }
}

/** The weighed contests whose runners weigh announcing today: the weighing day, then every candidacyAnnounceEveryDays. */
function announceDay(api: CoreAPI, held: Queues): void {
  const today = api.state.date;
  const every = c(api, "candidacyAnnounceEveryDays");
  const weighed = api.moduleState(CANDIDACY_MODULE_ID).table("weighed");
  held.announcing = held.announcing.filter(
    (contest) => filingWindowOpens(api, contest) > today,
  );
  for (const contest of held.announcing) {
    const row = weighed.get(contest.id) as unknown as
      WeighedContest | undefined;
    if (!row || row.filedOn !== null) continue;
    if (daysBetweenText(row.date, today) % every === 0)
      weighAnnouncing(api, contest);
  }
}

/**
 * Keep results, not their history (owner, Oct 7, Nov 5, Nov 8): a person's
 * decision not to run in a race decided more than
 * candidacyDecisionRetentionDays ago leaves the table on the first of a
 * month, in play. Every reader asks about a race still being run (who
 * filed, who was asked, the incumbent's own choice) or about those who ran:
 * demotion keeps a runner full until their race, the candidate pool reads
 * past runners from the weighed rows, and the dev path check reads the
 * holder's own decision to run. Those all stay. Kept, the declined decisions
 * were 28,733 of 30,181 rows at Montpelier, Vermont, year 4 (27 MB as JSON).
 * With bookkeeping on (tests, proofs) every decision stays.
 */
function dropPastNonRunners(api: CoreAPI): void {
  if (bookkeeping() || !api.state.date.endsWith("-01")) return;
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return;
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  const before = addDays(
    api.state.date,
    -api.parameter("candidacyDecisionRetentionDays"),
  );
  const decisions = table(api);
  for (const row of [...(decisions.rows() as unknown as CandidacyDecision[])]) {
    if (row.run) continue;
    const contest = contests.get(row.contestId) as unknown as
      { electionDate: string } | undefined;
    if (contest && contest.electionDate < before) decisions.remove(row.id);
  }
}

export const candidacyModule: CoreModule = {
  id: CANDIDACY_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      decisions: {
        indexes: { byContestRun: { fields: ["contestId", "run"] } },
      },
      weighed: {},
      backing: { indexes: { byPerson: { fields: ["personId"] } } },
      callBacks: {},
    },
  },
  onDay: (api) => {
    callBack(api);
    candidacyDay(api, true);
    dropPastNonRunners(api);
  },
  // A skipped day weighs and files the races whose day has come, so a race
  // decided in skipped time has its incumbent and runners on the ballot.
  onResultsDay: (api) => {
    // No campaign is played in skipped time: the count reads the voters'
    // standing views and the candidates' records, with no campaign's effect.
    // stopgapId: SG-SPEED-results-mode-no-campaign-effect
    api.stopgap("SG-SPEED-results-mode-no-campaign-effect");
    candidacyDay(api, false);
    dropPastNonRunners(api);
  },
  eventKinds: ["scene.reply", "election-result", "life.death"],
  onEvent: (api, event) => {
    if (event.kind === "election-result") {
      takeStaffUnderWing(api, event);
      return;
    }
    if (event.kind === "life.death") {
      endRunsOfTheDead(api, event);
      return;
    }
    answerAsk(api, event);
    noteHouseholdBacking(api, event);
  },
  onCalendarWork: (api, work) => {
    const ask = api.state.durableLog.get(work.sourceRecordIds[0] ?? "");
    if (work.kind === NO_STANDS_WORK && ask) askNextAfterRefusal(api, ask);
  },
  reasonProviders: {
    "candidacy-announce-circumstances": (api, actor, offer, binding) => {
      const contest = pendingAnnounce.get(api.state);
      if (!contest || contest.id !== offer.targetId) return undefined;
      return {
        value:
          binding.arguments?.announcing === "true"
            ? Object.values(announceReasons(api, actor, contest)).reduce(
                (sum, value) => sum + value,
                api.parameter("zero"),
              )
            : c(api, "candidacyAnnounceWaitPull"),
        sourceIds: [contest.id, actor.id],
      };
    },
    "candidacy-circumstances": (api, actor, offer, binding) => {
      const contest = pending.get(api.state);
      if (!contest || contest.contestId !== offer.targetId) return undefined;
      return {
        value:
          binding.arguments?.running === "true"
            ? Object.values(candidacyReasons(api, actor, contest)).reduce(
                (sum, value) => sum + value,
                api.parameter("zero"),
              )
            : stayOutPull(api, contest),
        sourceIds: [...contest.sourceIds, actor.id],
      };
    },
  },
};

/** The filing clerk who takes a local race's papers, read by other families through this entry. */
export { localClerkFor } from "./filing-clerk";

export const PARTY_MENTORSHIP = "party.mentorship-formed";
export const CAMPAIGN_MENTORSHIP = "campaign.mentorship-formed";

/** A party member's mentor in politics: who took them under their wing, and the party's ask that brought it about. */
export interface PartyMentorRow {
  readonly id: string;
  readonly partyId: string;
  readonly mentorId: string;
  readonly since: string;
  readonly askId: string;
}

/**
 * When a party asks a member to run, one of its seated officeholders in town
 * who has held a seat for a year or more takes the newcomer under their wing:
 * the one closest to them already, then the longest seated. Written once per
 * member and party, as a tie between the two and a `party.mentorship-formed`
 * record the advice scene reads (`partyMentorOf`). Nothing is rolled; no
 * seasoned officeholder of the party in town, no mentor. Returns the mentor.
 */
export function takeUnderWing(
  api: CoreAPI,
  personId: PersonId,
  partyId: string,
  askId: string,
): PersonId | null {
  const core = api.state as CoreState;
  const mentors = api.moduleState(PARTIES_MODULE_ID).table("mentors");
  const id = `${partyId}:${personId}`;
  const held = mentors.get(id) as unknown as PartyMentorRow | undefined;
  if (held) return held.mentorId as PersonId;
  const person = core.people.get(personId);
  if (!person) return null;
  const mentor = seasonedOfficeholders(api, partyId, person.placeId)
    .filter((held) => held.id !== personId)
    .map((held) => ({
      ...held,
      tie: closenessBetween(core, personId, held.id),
    }))
    .sort(
      (a, b) =>
        b.tie - a.tie ||
        a.since.localeCompare(b.since) ||
        a.id.localeCompare(b.id),
    )[0];
  if (!mentor) return null;
  const recordId = `${PARTY_MENTORSHIP}:${partyId}:${personId}:${mentor.id}`;
  mentors.put({
    id,
    partyId,
    mentorId: mentor.id,
    since: core.date,
    askId,
  } satisfies PartyMentorRow as unknown as ModuleRow);
  api.relationship(
    personId,
    mentor.id,
    "contact",
    api.parameter("mentorFirstHours"),
    undefined,
    { cause: "mentorship", sourceId: recordId },
  );
  const holder = core.people.get(mentor.id)!;
  api.emit({
    id: recordId,
    date: core.date,
    kind: PARTY_MENTORSHIP,
    personIds: [personId, mentor.id],
    placeId: person.placeId,
    publicRecord: false,
    source: {
      tag: "ESTIMATED",
      asOf: core.date,
      citation: `${holder.givenName} ${holder.familyName} took ${person.givenName} ${person.familyName} under their wing when the party asked them to run.`,
      estimatedFrom:
        "The party's ask and its seated officeholders in town of a year or more, the closest to the member first.",
    },
    facts: { partyId, mentorId: mentor.id, askId },
  });
  return mentor.id;
}

/**
 * A campaign worked is shared history: when a candidate wins, the people who
 * were on their campaign staff are taken under their wing, the same record
 * and tie a party's ask makes (`takeUnderWing`), keyed by the campaign instead
 * of the party. Written once per staffer and campaign. Nothing is rolled: no
 * staff, no winner or a staffer who is already the winner, no mentorship.
 */
function takeStaffUnderWing(
  api: CoreAPI,
  event: Readonly<CoreEventInput>,
): void {
  const core = api.state as CoreState;
  const winnerId = String(event.facts?.winnerId ?? "");
  const contestId = String(event.facts?.contestId ?? "");
  if (
    !winnerId ||
    !core.people.get(winnerId as PersonId)?.alive ||
    !core.modules.has(PARTIES_MODULE_ID) ||
    !core.modules.has(ELECTIONS_MODULE_ID) ||
    !core.modules.has(CAMPAIGNS_MODULE_ID)
  )
    return;
  const mentors = api.moduleState(PARTIES_MODULE_ID).table("mentors");
  const filings = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .query("byContest", [contestId]) as unknown as {
    id: string;
    personId: string;
  }[];
  for (const filing of filings) {
    if (filing.personId !== winnerId) continue;
    const campaign = api
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("campaigns")
      .get(filing.id) as unknown as
      { readonly staffIds: readonly string[] } | undefined;
    for (const staffId of campaign?.staffIds ?? []) {
      const staffer = core.people.get(staffId as PersonId);
      if (!staffer?.alive || staffId === winnerId) continue;
      const id = `${CAMPAIGN_MENTORSHIP}:${filing.id}:${staffId}`;
      if (mentors.get(id)) continue;
      const recordId = `${CAMPAIGN_MENTORSHIP}:${filing.id}:${staffId}:${winnerId}`;
      mentors.put({
        id,
        partyId: "",
        mentorId: winnerId,
        since: core.date,
        askId: filing.id,
      } satisfies PartyMentorRow as unknown as ModuleRow);
      api.relationship(
        staffId as PersonId,
        winnerId as PersonId,
        "contact",
        api.parameter("mentorFirstHours"),
        undefined,
        { cause: "mentorship", sourceId: recordId },
      );
      const holder = core.people.get(winnerId as PersonId)!;
      api.emit({
        id: recordId,
        date: core.date,
        kind: CAMPAIGN_MENTORSHIP,
        personIds: [staffId as PersonId, winnerId as PersonId],
        placeId: staffer.placeId,
        publicRecord: false,
        source: {
          tag: "ESTIMATED",
          asOf: core.date,
          citation: `${holder.givenName} ${holder.familyName} took ${staffer.givenName} ${staffer.familyName} under their wing after the campaign they worked won.`,
          estimatedFrom:
            "The staff of the winning campaign, the same first sit-down hours as a party's mentor.",
        },
        facts: { mentorId: winnerId, campaignId: filing.id, contestId },
      });
    }
  }
}

/** The mentor a staffer gained from a campaign they worked, where the winner is alive. */
export function campaignMentorOf(
  api: CoreAPI,
  personId: string,
  filingId: string,
): PersonId | null {
  const core = api.state as CoreState;
  if (!core.modules.has(PARTIES_MODULE_ID)) return null;
  const row = api
    .moduleState(PARTIES_MODULE_ID)
    .table("mentors")
    .get(`${CAMPAIGN_MENTORSHIP}:${filingId}:${personId}`) as unknown as
    PartyMentorRow | undefined;
  const mentor = row ? core.people.get(row.mentorId as PersonId) : undefined;
  return mentor?.alive ? mentor.id : null;
}

/** The member's mentor in a party, where one took them under their wing and is still alive and in their town. */
export function partyMentorOf(
  api: CoreAPI,
  personId: string,
  partyId: string,
): PersonId | null {
  const core = api.state as CoreState;
  if (!core.modules.has(PARTIES_MODULE_ID)) return null;
  const row = api
    .moduleState(PARTIES_MODULE_ID)
    .table("mentors")
    .get(`${partyId}:${personId}`) as unknown as PartyMentorRow | undefined;
  const mentor = row ? core.people.get(row.mentorId as PersonId) : undefined;
  const person = core.people.get(personId as PersonId);
  return mentor?.alive && person && mentor.placeId === person.placeId
    ? mentor.id
    : null;
}

/**
 * A party's seated officeholders living in a place who have held a seat for a
 * year or more, with the day their service began: the veterans who can take a
 * newcomer under their wing. Read from the offices engine's serving terms.
 */
export function seasonedOfficeholders(
  api: CoreAPI,
  partyId: string,
  placeId: string,
): { readonly id: PersonId; readonly since: string }[] {
  const core = api.state as CoreState;
  if (
    !core.modules.has(OFFICES_MODULE_ID) ||
    !core.modules.has(PARTIES_MODULE_ID)
  )
    return [];
  const members = new Set(
    (
      api
        .moduleState(PARTIES_MODULE_ID)
        .table("ties")
        .query("byParty", [partyId]) as unknown as {
        personId: string;
        tie: string;
      }[]
    )
      .filter((tie) => tie.tie === "party")
      .map((tie) => tie.personId),
  );
  const seasoned = addDays(
    core.date,
    -Math.round(api.parameter("daysPerMeanYear")),
  );
  return (servingTerms(api) as unknown as TermRow[])
    .filter((term) => {
      const holder = term.personId
        ? core.people.get(term.personId as PersonId)
        : undefined;
      return (
        !!holder &&
        holder.alive &&
        holder.placeId === placeId &&
        members.has(holder.id) &&
        (term.serviceStart ?? term.startDate) <= seasoned
      );
    })
    .map((term) => ({
      id: term.personId as PersonId,
      since: term.serviceStart ?? term.startDate,
    }));
}
