/**
 * Elections, part two: election day, the count and taking office (golden path
 * steps 5 and 11).
 *
 * On a contest's election day, every named adult who lives where the seat is
 * elected decides whether to vote, from their own circumstances, and whom to
 * vote for, from what they know and think: their warmth toward each candidate
 * they've heard of (recorded causes), how far each known platform sits from
 * their own views, the candidates' parties and each incumbent's record. The
 * town's counted residents vote from their own records on the one engine for
 * everyone the world doesn't name (`electorate.ts`), each ballot kept with
 * its reasons; the rest of the race's electorate (the rest of the town, the
 * county, district or state) is counted on that same engine at a coarser
 * level (`electorate-places.ts`). Nothing is rolled. The winner takes the
 * seat on the term's start date. Exit polls ask named voters leaving the
 * polls and report what they said.
 *
 * The same engine counts every race the town doesn't vote in, at every level
 * (the end of this file): a state or federal seat elsewhere and each state's
 * electors for the presidency. Every count, here or there, is kept by one
 * writer (`keepCount`) and seated by the one term writer (`seatWinner`).
 */
import { bookkeeping } from "../bookkeeping";
import {
  addDays,
  ageInYears,
  makeIsoDate,
  nthWeekdayOfMonth,
} from "../kernel/dates";
import {
  countMargin,
  insideRecountMargin,
  recountRuleFor,
} from "../recount-rules";
import { isExplicitlyControlledPersonV1 } from "../player-control-state-v1";
import contingentData from "../data/elections/contingent-election.json" with { type: "json" };
import electorsData from "../data/elections/electoral-votes.json" with { type: "json" };
import { contingentElection } from "../contingent-election";
import { lawChain } from "./laws";
import {
  NATIONAL_ENGAGEMENT,
  townEngagementCenter,
  countPlaces,
  requireVotesWithinBallots,
  wholeVotes,
  countedAppeal,
  blockShares,
  countedChoice,
  countedChoices,
  countedResidents,
  countedShareRule,
  customPolitics,
  liftHeldPledges,
  partyStrength,
  engagementOf,
  type CountedAppeal,
  countedEndorsed,
  type CountedFieldEntry,
  type EndorsedBy,
  type CountedVoter,
  type PlaceResult,
  type RacePlace,
  type SampleVoter,
  ownMoves,
  countParties,
  partyFieldEntries,
} from "../electorate";
import { VOTING_MODULE_ID } from "../voting-module-id";
import {
  carryLeans,
  keptPlaces,
  leanRow,
  setOpeningLean as setOpeningLeanRow,
  type LeanRow,
} from "../place-leans";
import {
  applyElectionLaws,
  barredFromVoting,
  prisonPartOfBarredShare,
  prisonersBarredHere,
  recordRedistricting,
  electionLawTurnoutCost,
  automaticRegistrationInForce,
  sameDayRegistrationInForce,
} from "../laws-in-force";
import {
  countedParts,
  ensureKeptOff,
  keptOffOf,
  addressKeyOf,
  onTheList,
  registrationRow,
  reviewRegistrations,
  waitAnchor,
  daysSince,
  type RegistrationDeps,
  type RollEntry,
} from "../electorate-registration";
import { departureRateFor, withinCountyRateFor } from "./moves";
import { dwellingMovedIn } from "./housing";
import { breakElectionTie } from "../election-ties";
import { ageOnElection, turnoutWeb } from "../turnout-web";
import {
  openingVoterCarry,
  habitOf,
  interestOf,
  namedTurnout,
  propensityOf,
  reachOf,
  readinessOf,
  stakesOf,
  type TurnoutParts,
} from "../turnout";
import { coreAPI, fillInIdentity, registerModule } from "../state";
import {
  ambitionOf,
  partyOf,
  raceScope,
  standingPool,
} from "../candidate-pool";
import { workFromHome } from "../places";
import { drawStateHome } from "../places";
import { feelingBetween } from "../closeness";
import { isDemoted } from "../counted-groups";
import {
  decisionLean,
  decisionTraitWeight,
  leanedByKinds,
  leanedYes,
  reportOutcome,
} from "../trait-decisions";
import type {
  CoreAPI,
  CoreModule,
  CoreState,
  PersonId,
  PersonState,
  PlaceId,
} from "../types";
import type { ModuleCalendarWork } from "../module-calendar";
import type { ModuleRow } from "../module-data";
import { groupStance, personLean, type StanceProfile } from "../campaign-views";
import type { LifeStake } from "../life-stake-rule";
import { campaignParameter, platformLead, type Stance } from "../campaign-data";
import { basePlaces, wideElectorate } from "../race-places";
import { shareValue } from "../shares";
import { holdoverRule } from "../office-holdover";
import electionParameters from "../data/elections/parameters.json" with { type: "json" };
import {
  announce,
  contestsOnDate,
  checkEligibility,
  filingRulesFor,
  filingSideFor,
  openNextContest,
  specialContestFor,
  ELECTIONS_MODULE_ID,
  ballot,
  isLocalFamily,
  keepPetitionCheck,
  openPetition,
  resizePetition,
  petitionOf,
  petitionSigners,
  petitionSignatures,
  SCALED_PETITION_ESTIMATE,
  type ContestRow,
  type PetitionRule,
  type FilingRow,
  atLargeGroup,
  filledByTickets,
  runningMateOf,
  ticketGovernorContest,
  ticketOfficeContest,
  ticketStageOf,
} from "./elections";
import {
  CAMPAIGNS_MODULE_ID,
  townLean,
  campaignFor,
  endorsementsOf,
  impressionOf,
  parsePlatform,
  pledgesOf,
  type DoorVisit,
  type PledgeRow,
} from "./campaigns";
import { caseWarmthsOf } from "./constituent-cases";
import {
  isOutsideOffice,
  OFFICES_MODULE_ID,
  seatWinner,
  townSeats,
  endServingTerms,
  unfilledTerm,
  repeatSpecialElection,
  electedWithGovernorOnTicket,
  unheldVacancyWon,
  type TermRow,
  setSeatElectionYear,
  officeById,
  officeSeats,
  servingTermsOnSeat,
  termById,
  seatById,
  termsOfPerson,
  vacancyById,
  endedTermsOnSeat,
  allOffices,
  allSeats,
  partisanBallot,
  senateSeats,
} from "./offices";
import {
  INDEPENDENT,
  lastUnheldParty,
  type WeighedPerson,
  candidateChoices,
  currentOfficial,
  holderOf,
  officialCandidate,
} from "./officials";
import type { OfficeInput, SeatInput } from "./offices";
import {
  novemberGeneralElectionDay,
  termEndAfter,
  termStartAfter,
} from "../elections-calendar";
import { drawOfficialIdentity } from "../officials-identity";
export { candidateIdentity } from "../candidate-identity";
export { citizenShareOf } from "../electorate-places";
import {
  PARTIES_MODULE_ID,
  joinParty,
  partiesHere,
  partyTie,
  stateParties,
} from "./parties";
import { ballotCuesOf, ballotForms, ballotOrderRule } from "../ballot-order";
import { nationalParty, partySide } from "../party-sides";
import {
  promisesOf,
  recordAppeal,
  votesCast,
  type RecordReason,
} from "./record";
import {
  candidacyModule,
  CANDIDACY_MODULE_ID,
  partyFieldsNominee,
} from "./candidacy";
import {
  agreementWith,
  countedStanceProfile,
  VIEWS_DATA,
  VIEWS_MODULE_ID,
  VIEWS_SPEAKER_KEY,
  viewOf,
  viewOn,
  viewsModule,
} from "./views";
import {
  citizenShareOf,
  housePlace,
  legislativePlace,
  statePlaces,
  worldRoster,
  type ElectoratePlace,
  cpsAgeBand,
  cpsRegistered,
  cpsTurnout,
} from "../electorate-places";
import {
  appealOfShare,
  candidateInputs,
  candidateReasons,
  electorateChange,
  electorateParameter,
  presidentSide,
  raceConditions,
  rememberOpeningElectorate,
  type CandidateInputs,
  type CandidateReasons,
} from "../electorate-inputs";
import { residentsRuntime } from "./residents";
import { scandalsOf } from "../laws-in-force";
import { convictionsOf } from "./justice";
import { newsKey, trustWeight } from "./news";
import { keepsWhy } from "../why-kept";

function electionsParameter(key: string): number {
  const row = (
    electionParameters as unknown as {
      parameters: Record<string, { value: number }>;
    }
  ).parameters[key];
  if (!row) throw new Error(`Unknown elections parameter: ${key}`);
  return row.value;
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, "-");

export { VOTING_MODULE_ID };

/** One named person's vote, with its reasons. */
export interface BallotRow {
  readonly id: string;
  readonly contestId: string;
  readonly voterId: string;
  readonly date: string;
  readonly voted: boolean;
  /** Why they did or didn't turn out, as their own numbers. */
  readonly turnoutReasons: {
    readonly duty: number;
    readonly interest: number;
    readonly cost: number;
    /** Their door "yes" as a word to vote, where they gave one. */
    readonly pledge?: number;
  };
  readonly choice: string | null;
  /** In an at-large race with several seats, every candidate the voter picked (the first is `choice`); absent in a one-seat race. */
  readonly choices?: readonly string[];
  /** Each candidate's appeal to this voter, and its parts. */
  readonly appeal: Readonly<
    Record<
      string,
      {
        readonly total: number;
        readonly warmth: number;
        readonly agreement: number | null;
        /** The candidate's party side against the voter's own views. */
        readonly party: number;
        /** The pull of the voter's own party tie. */
        readonly partyTie?: number;
        readonly record: number;
        /** How they stand with the candidate personally, where they know them. */
        readonly relationship?: number;
        /** Their own "yes" at the candidate's door, as far as it still holds. */
        readonly pledge?: number;
        /** How far that "yes" held on the ballot day, 0 to 1 (one less the doubt `pledgeDoubt` read then), kept so a later read of the ties and news cannot differ from it. */
        readonly pledgeHeld?: number;
      }
    >
  >;
  /**
   * What the choice rested on: the platforms the voter heard, or only what
   * the ballot and the town tell them (party, name, incumbency).
   */
  readonly basis?: "platform" | "party-name-incumbency";
  /** The voter's own left-right position the ballot weighed, -1 to 1. */
  readonly lean?: number;
  /** What they told the exit pollster. */
  readonly toldPollster: string | null;
  /** Why they told or declined: how closely they follow politics and how much the day's races mattered to them. */
  readonly pollsterReasons?: {
    readonly engagement: number;
    readonly interest: number;
    /** Their trait lean toward telling, before the decision's weight. */
    readonly lean: number;
  };
  /** Each incumbent's record as this voter weighed it, by candidate. */
  readonly recordReasons?: Readonly<Record<string, readonly RecordReason[]>>;
}

export interface ResultRow {
  readonly id: string;
  readonly contestId: string;
  readonly date: string;
  readonly namedVotes: Readonly<Record<string, number>>;
  /** The counted residents' votes, from their own records (two-level population). */
  readonly countedVotes: Readonly<Record<string, number>>;
  readonly countedTurnout: number;
  readonly countedEligible: number;
  /** Votes the rest of the race's electorate cast, counted coarsely place by place. */
  readonly placeVotes: Readonly<Record<string, number>>;
  readonly totals: Readonly<Record<string, number>>;
  readonly namedTurnout: number;
  readonly namedEligible: number;
  readonly electorate: number;
  readonly winnerId: string | null;
  /** Ballot identity retained for vote totals and filing provenance. */
  readonly winnerCandidateId?: string | null;
  readonly takesOffice: string | null;
  readonly exitPoll: Readonly<Record<string, number>>;
  /** Each candidate's public standing, where the race weighs it (a partisan state or federal race). */
  readonly electorateReasons?: readonly CandidateReasons[];
  /** Ballots the rest of the race's electorate cast. */
  readonly placesCast?: number;
  /**
   * The part of `placeVotes` cast by the town's own people past its named and
   * counted residents (`restOfTown`); absent where the town has none.
   */
  readonly townRest?: {
    readonly votes: Readonly<Record<string, number>>;
    readonly cast: number;
    readonly eligible: number;
  };
  /** The recount the count's margin opened, by the place's rule. */
  readonly recountId?: string;
  /** The day the result was certified, where a recount held it until then. */
  readonly certifiedOn?: string;
}

/**
 * Every counted resident's ballot in one contest, kept by column (a town
 * holds thousands): each voter's own lean, the incumbent side of their
 * traits, their turnout reasons and choice, and the field they saw. A
 * ballot's appeal and its parts are the engine's own reading of these
 * (`countedBallotOf`), the same numbers it decided by.
 */
export interface CountedBallotsRow {
  readonly id: string;
  readonly contestId: string;
  readonly date: string;
  readonly field: readonly CountedFieldEntry[];
  readonly voterIds: readonly string[];
  /** The share of people like them who voted (their turnout propensity). */
  readonly voted: readonly number[];
  readonly lean: readonly number[];
  readonly incumbentLean: readonly number[];
  /** Each voter's trust in the press against the average reader (absent on rows kept before it was). */
  readonly trust?: readonly number[];
  readonly duty: readonly number[];
  readonly interest: readonly number[];
  readonly cost: readonly number[];
  /** Real voters each kept ballot stands for (absent on rows kept before the Census weight; one). */
  readonly weight?: readonly number[];
  /** Each voter's faith and degree against their age band's average (null where none is recorded; absent on rows kept before the loadings). */
  readonly faith?: readonly (number | null)[];
  readonly college?: readonly (number | null)[];
  /** How far what each voter's group has heard or lived has moved them on the field's platform questions, by question (null where nothing has; absent on rows kept before it was read). */
  readonly heard?: readonly (Readonly<Record<string, number>> | null)[];
  /** The world whose country's view of each question the voters' stances carried (`popularity`; absent on rows kept before it was). */
  readonly seed?: string;
  /** Each voter's circumstances and how much they weigh them, as the count read them (`stakeShift`; null where none; absent on rows kept before it was). */
  readonly life?: readonly (LifeStake | null)[];
  /** Each voter's door "yes" as it held on the day (null where they gave none; absent on rows kept before pledges). */
  readonly pledges?: readonly (Readonly<Record<string, number>> | null)[];
  /** What each voter's decided cases left them feeling toward each official on the ballot (null where they brought none; absent on rows kept before cases counted). */
  readonly warmths?: readonly (Readonly<Record<string, number>> | null)[];
  /** What the groups whose cause each voter shares brought them, by candidate (null where none; absent on rows kept before groups reached the counted). */
  readonly endorsed?: readonly (Readonly<Record<string, number>> | null)[];
  /** Where one household of a record's several gave a door "yes", the field index it voted for on its word (-1 otherwise). */
  readonly pledgedChoice?: readonly number[];
  /**
   * Each record's voters for each candidate before turnout, in field order:
   * its unpledged weight divided by the race's rule (`countedShareRule`: each
   * candidate's share of their appeal without party labels, whole to the
   * first with them), plus a pledged household's whole vote
   * (`countedDivision`; CTO, Nov 1). The count is each row times the
   * record's turnout (`voted`), all of it times the share of the town's
   * people who may vote (`countedScale`: citizens, less those barred for a
   * felony conviction).
   */
  readonly split: readonly (readonly number[])[];
}

/** One voter's turnout on a ballot: its parts and the propensity they came to. */
export interface TurnoutReasonsRecord {
  readonly duty: number;
  readonly interest: number;
  readonly cost: number;
  readonly stakes?: number;
  readonly reach?: number;
  readonly habit?: number;
  readonly propensity?: number;
  /** For one on the rolls, the registered share of those like them who stayed home, which raised it (`onTheRolls`). */
  readonly nonVotersRegistered?: number;
  /** Their door "yes" as a word to vote, where they gave one. */
  readonly pledge?: number;
  /** The outcome web's month record that moved the propensity, and the links in it. */
  readonly web?: {
    readonly recordId: string;
    readonly links: readonly string[];
  };
}

/** One counted resident's ballot, with its reasons. */
export interface CountedBallotRow {
  readonly id: string;
  readonly contestId: string;
  readonly voterId: string;
  readonly date: string;
  readonly counted: true;
  /** The share of the town's people like them who voted: their propensity. */
  readonly turnout: number;
  readonly turnoutReasons: TurnoutReasonsRecord;
  /**
   * The record's voters for each candidate before turnout: its weight
   * divided among them by the race's rule (`countedShareRule`), a pledged
   * household whole. Its votes are these times `turnout` and the share who
   * may vote (`countedScale`).
   */
  readonly split: Readonly<Record<string, number>>;
  readonly appeal: Readonly<Record<string, CountedAppeal>>;
  readonly basis: "party-name-incumbency";
  readonly lean: number;
  /** Real voters this ballot stands for. */
  readonly weight: number;
}

const VOTING_MODULE: CoreModule = {
  id: VOTING_MODULE_ID,
  // A vacancy's special election runs as a real race: the town's own seats first,
  // then, where the world's races are open (`openSpecialRace` asks), the seats it counts.
  specialElections: (api, race: Parameters<typeof openSpecialRace>[1]) => {
    const contest = specialContestFor(api, race);
    if (contest) {
      scheduleContest(api, contest);
      return true;
    }
    return openSpecialRace(api, race);
  },
  state: {
    schemaVersion: 1,
    tables: {
      chosen: {},
      ballots: {
        indexes: {
          byContest: { fields: ["contestId"] },
          byVoter: { fields: ["voterId"] },
        },
      },
      /** Each contest's counted residents' ballots, with their reasons. */
      countedBallots: {},
      /** Each named voter's record of election days: habit and carry. */
      turnout: {},
      /** The town's polling places, one per precinct, and who works each. */
      pollingPlaces: {},
      /** Each named adult's voter registration: on the rolls or not, at which address, since when. */
      registrations: {},
      /** The share of each age band that keeps off the rolls, found at the opening. */
      registrationBase: {},
      /** The precinct each household votes in, kept until a move on record changes it. */
      householdPrecincts: {},
      /** What an election day did to people not on the rolls: turned away, or registered at the polls. */
      pollDays: {},
      emptyRaces: { indexes: { byContest: { fields: ["contestId"] } } },
      results: { indexes: { byContest: { fields: ["contestId"] } } },
      /** Each primary's count and the town's part of it. */
      primaries: {},
      /** A close count's recount, by the place's own rule (recount-rules-2026). */
      recounts: {},
      /** Each place's votes in a contest, counted coarsely. */
      places: { indexes: { byContest: { fields: ["contestId"] } } },
      /** Where each counted place's people stand now: one row a place, moved by its own last result (place-leans.ts). */
      leans: {},
      /** Each contest's returns as the night reports them, place by place. */
      returns: {},
      /** The races the town doesn't vote in: each seat's race and the presidency's electors. */
      races: {
        indexes: {
          byDate: { fields: ["date"] },
          bySeat: { fields: ["seatId"] },
        },
      },
      /** Congress seats outside the town's state: who holds them now. */
      seats: {},
      /** A presidential election the electors left to the House and the Senate: every vote, with its parts. */
      contingent: {},
      /** Whether the world counts the races the town doesn't vote in. */
      world: {},
    },
  },
  onCalendarWork: votingCalendarWork,
  // What the voting engine gives the engines that cannot import it (they are
  // read by it): see `CoreModule` (doorChoice, petitionRoll,
  // closedContestWeighed, wardResidency). Each is read through the installed
  // modules, so they are in force wherever this engine is installed.
  doorChoice: doorChoiceOf,
  petitionRoll: onRollToday,
  closedContestWeighed: closeAtOpening,
  wardResidency: candidateInWard,
  // A filing's petition opens the day it is filed, or the day its candidate
  // announced, and the clerk's check of it goes on the calendar once it is
  // filed (`openFilingPetition`).
  eventKinds: ["candidate-filed", "candidate-announced", "concession"],
  onEvent: (api, event) => {
    if (event.kind === "concession") {
      answerRecountOffer(api, event);
      return;
    }
    const filingId = event.facts?.filingId;
    if (typeof filingId !== "string") return;
    openFilingPetition(api, filingId);
    if (event.kind === "candidate-announced") return;
    // A governor candidate whose state's law joins the ticket at filing
    // files with a running mate.
    const contestId = event.facts?.contestId;
    if (typeof contestId === "string") {
      const contest = api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .get(contestId) as unknown as ContestRow | undefined;
      if (contest) formTickets(api, contest, "filing");
    }
  },
};

function table(api: CoreAPI, name: string) {
  return api.moduleState(VOTING_MODULE_ID).table(name);
}
const ageOn = (p: Readonly<Pick<PersonState, "birthDate">>, date: string) =>
  ageInYears(p.birthDate, date);

/** Put every contest's election day and the winner's first day on the calendar. */
export function openVoting(core: CoreState): void {
  if (!core.modules.has(VOTING_MODULE_ID)) registerModule(core, VOTING_MODULE);
  // Who runs is decided by people from their own records in every world
  // (engine map line 23): candidacy is the one way onto a ballot besides the
  // player's own filing and a party's statewide nominee. It weighs what each
  // person thinks, so a world that votes keeps its people's views.
  if (!core.modules.has(VIEWS_MODULE_ID)) registerModule(core, viewsModule);
  if (!core.modules.has(CANDIDACY_MODULE_ID))
    registerModule(core, candidacyModule);
  const api = coreAPI(core);
  rememberOpeningElectorate(api);
  pollingPlaces(api);
  // The world opens already in motion: who is registered, and who moved
  // lately and has not yet registered at the new address.
  registrations(api);
  scheduleRegistrationReview(api);
  for (const contest of api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as ContestRow[])
    scheduleContest(api, contest, true);
}

/**
 * A race closed before the record began, after candidacy has weighed it: the
 * parties with no runner of their own get their nominees, and a primary whose
 * day has already come is held now by the engine's own count, its losers
 * leaving the general ballot, so November never carries two runners of one
 * party where the state's primary would have chosen one.
 */
function closeAtOpening(api: CoreAPI, contest: ContestRow): void {
  if (contest.electionDate <= api.state.date) return;
  fileStandingCandidates(api, contest.id);
  if (contest.primaryDate && contest.primaryDate <= api.state.date)
    holdPrimary(api, contest.id);
}

/** Put a contest's filing close, primary and election day on the calendar. */
function scheduleContest(
  api: CoreAPI,
  contest: ContestRow,
  /** At the opening: a race closed before it waits for candidacy (`closeAtOpening`). */
  opening = false,
): void {
  const date = api.state.date;
  const calendar = api.moduleCalendar(VOTING_MODULE_ID);
  if (contest.electionDate <= date) return;
  const source = {
    tag: "SOURCED" as const,
    citation: contest.sources.join(" ; ") || "election calendar",
    asOf: date,
  };
  if (contest.filingDeadline > date)
    calendar.schedule({
      key: `filing-closes:${contest.id}`,
      date: contest.filingDeadline,
      kind: "filing-closes",
      source,
      sourceRecordIds: [contest.id],
    });
  // Closed before the record began: candidacy weighs the town's runners
  // first, then the field is finished (`closeAtOpening`). A deadline today,
  // or a race opened in play, is finished now.
  else if (
    !opening ||
    contest.filingDeadline >= date ||
    !api.state.modules.has(CANDIDACY_MODULE_ID)
  )
    fileStandingCandidates(api, contest.id);
  if (contest.primaryDate && contest.primaryDate > date)
    calendar.schedule({
      key: `primary:${contest.id}`,
      date: contest.primaryDate,
      kind: "primary",
      source,
      sourceRecordIds: [contest.id],
    });
  // The town's clerk posts one notice of election for each election day, some
  // days ahead, naming every office on that ballot (`postElectionNotice`).
  const noticeOn = addDays(
    makeIsoDate(contest.electionDate),
    -api.parameter("electionNoticeLeadDays"),
  );
  if (
    noticeOn > date &&
    !calendar.get(`election-notice:${contest.electionDate}`)
  )
    calendar.schedule({
      key: `election-notice:${contest.electionDate}`,
      date: noticeOn,
      kind: "election-notice",
      source: {
        tag: "ESTIMATED",
        citation: "electionNoticeLeadDays",
        asOf: date,
        estimatedFrom:
          "Places post the notice of election weeks ahead; the lead is a tagged parameter (electionNoticeLeadDays)",
      },
      sourceRecordIds: [contest.electionDate],
    });
  calendar.schedule({
    key: `election:${contest.id}`,
    date: contest.electionDate,
    kind: "election-day",
    source:
      contest.basis === "read"
        ? source
        : { ...source, tag: "ESTIMATED", estimatedFrom: source.citation },
    sourceRecordIds: [contest.id],
  });
}

/**
 * Open a petitioning filing's petition: the signatures its side's law asks,
 * the count this world's clerk checks (`petitionNeededHere`) and its
 * deadline, with the clerk's check on the calendar the morning after it.
 */
function openFilingPetition(api: CoreAPI, filingId: string): void {
  const filing = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("filings")
    .get(filingId) as unknown as FilingRow | undefined;
  if (filing?.status !== "petitioning" && filing?.status !== "announced")
    return;
  const held = petitionOf(api, filingId);
  // The petition an announced candidate circulated is the one they file:
  // its signatures stand, and the law of the side they file on sizes it.
  const carried =
    !!held &&
    !held.check &&
    !!filing.announcedOn &&
    held.opened === filing.announcedOn;
  if (held && !held.check && held.opened === filing.filedOn && !carried) return;
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(filing.contestId) as unknown as ContestRow;
  const rule = filingRulesFor(
    api,
    contest,
    filingSideFor(api, contest, filing.party),
  ).petition;
  const needed = petitionNeededHere(api, contest, rule, filing.party ?? null);
  const petition = carried
    ? resizePetition(api, held!, { rule, needed })
    : openPetition(api, filing, { rule, needed });
  // The clerk checks a petition only once it is filed.
  if (filing.status === "announced") return;
  // Where the law asks no signatures, the clerk takes the filing at the
  // counter: nothing to circulate.
  if (petition.needed === 0) {
    keepPetitionCheck(api, filing.id, { valid: 0, struckIds: [] });
    return;
  }
  const key = `petition-check:${filing.id}:${petition.opened}`;
  const calendar = api.moduleCalendar(VOTING_MODULE_ID);
  if (calendar.get(key)) return;
  calendar.schedule({
    key,
    date: dayAfter(petition.due),
    kind: "petition-check",
    source: {
      tag: rule.scale ? "ESTIMATED" : "SOURCED",
      citation: rule.source,
      asOf: api.state.date,
      ...(rule.scale ? { estimatedFrom: SCALED_PETITION_ESTIMATE } : {}),
    },
    sourceRecordIds: [petition.id],
  });
}

/**
 * The votes cast for an office at its most recent recorded election in this
 * world, with the result record they came from; none where no election for it
 * has been held in the run. Read by the recall engine's signature base and by
 * a scaled petition's "votes" base.
 */
export function lastVotesForOffice(
  api: CoreAPI,
  officeId: string,
): { readonly votes: number; readonly recordId: string } | undefined {
  if (!api.state.modules.has(VOTING_MODULE_ID)) return undefined;
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  let best: { votes: number; recordId: string; date: string } | undefined;
  for (const result of api
    .moduleState(VOTING_MODULE_ID)
    .table("results")
    .rows() as unknown as ResultRow[]) {
    const contest = contests.get(result.contestId) as unknown as
      ContestRow | undefined;
    const votes = Object.values(result.totals).reduce((n, v) => n + v, 0);
    if (contest?.officeId !== officeId || votes <= 0) continue;
    if (
      !best ||
      result.date > best.date ||
      (result.date === best.date && result.id < best.recordId)
    )
      best = { votes, recordId: result.id, date: result.date };
  }
  return best && { votes: best.votes, recordId: best.recordId };
}

/** How the player's town voted in a race, beside everywhere else that votes in it. */
export interface TownReturn {
  /** The race's record these came from. */
  readonly recordId: string;
  readonly town: {
    readonly votes: Readonly<Record<string, number>>;
    readonly ballots: number;
  };
  readonly elsewhere: {
    readonly votes: Readonly<Record<string, number>>;
    readonly ballots: number;
  };
}

/** One count split into the town's part and the rest, which add up to it. */
function splitCount(
  recordId: string,
  whole: TownReturn["town"],
  town: TownReturn["town"],
): TownReturn {
  return {
    recordId,
    town: {
      votes: Object.fromEntries(
        Object.keys(whole.votes).map((id) => [id, town.votes[id] ?? 0]),
      ),
      ballots: town.ballots,
    },
    elsewhere: {
      votes: Object.fromEntries(
        Object.entries(whole.votes).map(([id, n]) => [
          id,
          n - (town.votes[id] ?? 0),
        ]),
      ),
      ballots: whole.ballots - town.ballots,
    },
  };
}

/**
 * How the town voted in a race it votes in, by candidate, and how everywhere
 * else did: the two add up to the race's count. Null for a race the town has
 * no vote in or that this world has not counted (every race before it began:
 * those were counted without the town's people, so nobody knows the town's
 * part).
 */
export function townReturnOf(
  api: CoreAPI,
  contestId: string,
): TownReturn | null {
  const result = resultOf(api, contestId);
  if (!result || result.namedEligible + result.countedEligible === 0)
    return null;
  return splitCount(
    result.id,
    { votes: result.totals, ballots: result.electorate },
    {
      votes: countTotals(
        Object.keys(result.totals),
        result.namedVotes,
        result.countedVotes,
        result.townRest?.votes ?? {},
      ),
      ballots:
        result.namedTurnout +
        result.countedTurnout +
        (result.townRest?.cast ?? 0),
    },
  );
}

/** A primary's count, all its fields together, and the town's part of it. */
interface PrimaryRow {
  readonly id: string;
  readonly contestId: string;
  readonly date: string;
  readonly count: TownReturn["town"];
  readonly town: TownReturn["town"];
}

/** The same for a race's primary. */
export function townPrimaryReturnOf(
  api: CoreAPI,
  contestId: string,
): TownReturn | null {
  const row = table(api, "primaries").get(`primary:${contestId}`) as unknown as
    PrimaryRow | undefined;
  return row ? splitCount(row.id, row.count, row.town) : null;
}

/**
 * The votes of the town's own residents for one kind of office at its most
 * recent recorded election in this world, with the result record they came
 * from; none where no such race has been held in the run or the world seats
 * no such office for the town.
 */
export function lastTownVotesForKind(
  api: CoreAPI,
  officeKind: string,
): { readonly votes: number; readonly recordId: string } | undefined {
  if (!api.state.modules.has(VOTING_MODULE_ID)) return undefined;
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  let best: { votes: number; recordId: string; date: string } | undefined;
  for (const result of api
    .moduleState(VOTING_MODULE_ID)
    .table("results")
    .rows() as unknown as ResultRow[]) {
    const contest = contests.get(result.contestId) as unknown as
      ContestRow | undefined;
    const office = contest
      ? (officeById(api, contest.officeId) as unknown as
          { kind?: string } | undefined)
      : undefined;
    if (office?.kind !== officeKind) continue;
    const votes = Object.values(
      townReturnOf(api, result.contestId)?.town.votes ?? {},
    ).reduce((n, v) => n + v, 0);
    if (votes <= 0) continue;
    if (
      !best ||
      result.date > best.date ||
      (result.date === best.date && result.id < best.recordId)
    )
      best = { votes, recordId: result.id, date: result.date };
  }
  return best && { votes: best.votes, recordId: best.recordId };
}

/**
 * The votes cast at the most recent recorded election of one level in this
 * world: the most cast in any one of its contests that day, with the result
 * record they came from. None where no election of that level has been held
 * in the run.
 */
export function lastVotesAtLevel(
  api: CoreAPI,
  level: string,
): { readonly votes: number; readonly recordId: string } | undefined {
  if (!api.state.modules.has(VOTING_MODULE_ID)) return undefined;
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  const rows = (
    api
      .moduleState(VOTING_MODULE_ID)
      .table("results")
      .rows() as unknown as ResultRow[]
  ).flatMap((result) => {
    const contest = contests.get(result.contestId) as unknown as
      ContestRow | undefined;
    const votes = Object.values(result.totals).reduce((n, v) => n + v, 0);
    return contest?.level === level && votes > 0
      ? [{ votes, recordId: result.id, date: result.date }]
      : [];
  });
  const date = rows.reduce((d, r) => (r.date > d ? r.date : d), "");
  const top = rows
    .filter((r) => r.date === date)
    .sort(
      (a, b) => b.votes - a.votes || a.recordId.localeCompare(b.recordId),
    )[0];
  return top && { votes: top.votes, recordId: top.recordId };
}

/**
 * The recorded votes a scaled petition's base names, read from the voting
 * records: this office's last election ("office"), the last election of the
 * same level ("level"), or the town's own votes for another kind of office
 * the law counts (governor, secretary of state, lower chamber). None before
 * that race has been held in the run, or where the world seats no such
 * office for the town; the caller then sizes the base from the town's people.
 */
export function recordedBase(
  api: CoreAPI,
  contest: ContestRow,
  scale: PetitionRule["scale"] & object,
): number | undefined {
  if (scale.base !== "votes") return undefined;
  if (scale.election === "office")
    return lastVotesForOffice(api, contest.officeId)?.votes;
  if (scale.election === "level")
    return lastVotesAtLevel(api, contest.level)?.votes;
  return scale.election
    ? lastTownVotesForKind(api, scale.election)?.votes
    : undefined;
}

/**
 * The part of its county a district seat's petition is sized to: one over the
 * body's districts for a county board elected by district, the whole county
 * (one) for any other race. No district map is read for local bodies, so the
 * districts are taken as even shares of the county's voters.
 */
// stopgapId: SG-GOV-county-petition-even-districts
function districtPartOfCounty(api: CoreAPI, contest: ContestRow): number {
  if (contest.family !== "countyOffice") return 1;
  const office = officeById(api, contest.officeId) as unknown as
    { districted?: boolean } | undefined;
  if (!office?.districted) return 1;
  const districts = new Set(
    (
      officeSeats(api, contest.officeId) as unknown as {
        district?: string | null;
      }[]
    ).map((seat) => seat.district ?? ""),
  ).size;
  if (districts <= 1) return 1;
  api.stopgap("SG-GOV-county-petition-even-districts");
  return 1 / districts;
}

/**
 * What a candidate's petition for a contest will be asked, before anyone files:
 * the count this world's clerk checks (`petitionNeededHere`) by the law of the
 * side they would file on (`filingSideFor`), the same read `openFilingPetition`
 * makes when the filing opens. Zero where the law asks no signatures. The
 * clerk's counter and the board read it, so neither keeps its own count.
 */
export function petitionAskedOf(
  api: CoreAPI,
  contestId: string,
  party: string | null,
): number | null {
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow | undefined;
  if (!contest) return null;
  const rule = filingRulesFor(
    api,
    contest,
    filingSideFor(api, contest, party),
  ).petition;
  return petitionNeededHere(api, contest, rule, party);
}

/**
 * The signatures a petition needs in this world: the number the race's own
 * law sets for the race's own electorate (owner, Nov 14). A town race reads
 * the town's voters, and its petition asks no more names than the town has.
 * A county, district, state or federal race reads its whole electorate
 * (`wideElectorate`): the law's count, or its formula computed from those
 * voters (the votes the world recorded for the office, else the two-party
 * votes the race's places last cast), gathered in the town and, outside it,
 * by the campaign's paid circulators (`circulatorShift`).
 */
export function petitionNeededHere(
  api: CoreAPI,
  contest: ContestRow,
  rule: PetitionRule,
  party: string | null,
): number {
  const voters = electorateRoll(api).reduce((n, v) => n + v.count, 0);
  const population = Number(api.state.placeMetadata.referencePopulation) || 0;
  const wide = wideElectorate(api, contest, { voters, population });
  // A county board seat chosen by district asks the law's count of its
  // district's voters ("5% of registered voters in the county or district"),
  // not the whole county's.
  const part = wide ? districtPartOfCounty(api, contest) : 1;
  if (rule.basis === "scaled" && rule.scale) {
    if (!wide)
      return petitionSignatures(rule.scale, {
        eligible: voters,
        votesCast: recordedBase(api, contest, rule.scale),
        population,
      });
    const side = partySide(party);
    const recorded =
      rule.scale.election === "office"
        ? lastVotesForOffice(api, contest.officeId)?.votes
        : undefined;
    return petitionSignatures(rule.scale, {
      eligible: wide.eligible * part,
      population: voters > 0 ? (wide.eligible * part * population) / voters : 0,
      votesCast:
        recorded !== undefined
          ? recorded * part
          : wide.votes > 0
            ? wide.votes *
              part *
              namedElectionTurnout(api, contest, rule.scale.election)
            : undefined,
      aligned:
        side > 0
          ? wide.rightShare
          : side < 0
            ? 1 - wide.rightShare
            : shareValue("evenSplit"),
      winnerShare: Math.max(wide.rightShare, 1 - wide.rightShare),
    });
  }
  const count = rule.count;
  if (count <= 0) return 0;
  // No petition asks more names than its electorate has voters.
  const most = Math.floor(wide ? wide.eligible * part : voters);
  return most > 0 ? Math.max(1, Math.min(count, most)) : count;
}

/**
 * The turnout of the election a petition's law names, against the
 * presidential year whose votes the race's places last cast: a president's
 * race whole; a U.S. House race at the last even-year November before the
 * contest; a governor's or secretary of state's at their own race's cycle
 * where the world has one open, else a midterm's; the office's own (and any
 * other) at the contest's own cycle (`cycleTurnout`).
 */
function namedElectionTurnout(
  api: CoreAPI,
  contest: ContestRow,
  election: string | undefined,
): number {
  if (election === "president") return 1;
  if (election === "us-house") {
    const year = Number(contest.electionDate.slice(0, 4));
    const last = year % 2 ? year - 1 : year - 2;
    return cycleTurnout(`${last}-11-03`).share;
  }
  if (election === "governor" || election === "secretary-of-state") {
    const theirs = (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]
    ).find(
      (c) =>
        (
          officeById(api, c.officeId) as unknown as
            { kind?: string } | undefined
        )?.kind === election,
    );
    return theirs
      ? cycleTurnout(theirs.electionDate).share
      : campaignParameter("midtermShareOfPresidential");
  }
  return cycleTurnout(contest.electionDate).share;
}

/**
 * Whether a person is on the count's roll today, the roll the clerk checks a
 * petition against and a campaign reads to size its target. The roll's ids
 * are held for the day.
 */
function onRollToday(api: CoreAPI, personId: string): boolean {
  const held = rollIdsByDay.get(api.state);
  if (held?.date === api.state.date && held.size === api.state.people.size)
    return held.ids.has(personId);
  const ids = new Set(electorateRoll(api).map((v) => v.id));
  rollIdsByDay.set(api.state, {
    date: api.state.date,
    size: api.state.people.size,
    ids,
  });
  return ids.has(personId);
}
const rollIdsByDay = new WeakMap<
  object,
  { date: string; size: number; ids: ReadonlySet<string> }
>();

/**
 * The clerk's check of a petition, the morning after its deadline: each
 * signature stands where its signer is on the count's roll that day (alive,
 * living in the town, of voting age, not barred), and is struck otherwise.
 * Enough standing puts the filing on the ballot; too few leave it short.
 */
function checkPetition(api: CoreAPI, petitionId: string): void {
  const filingId = petitionId.slice("petition:".length);
  const petition = petitionOf(api, filingId);
  if (!petition || petition.check) return;
  // One standing signature row is one signature, a counted resident's as a
  // full person's (pool item elections-petition-check-miscount): the clerk
  // counts names on paper, so every row ends up counted or struck.
  const signers = petitionSigners(api, filingId);
  const struckIds = signers
    .filter((s) => !onRollToday(api, s.personId))
    .map((s) => s.personId);
  // The signatures circulators gathered outside the town are the counted
  // voters of the race's places beyond it, on that place's roll.
  const outside = Object.values(petition.outsideSigned ?? {}).reduce(
    (n, k) => n + k,
    0,
  );
  keepPetitionCheck(api, filingId, {
    valid: signers.length - struckIds.length + outside,
    struckIds,
  });
}

/** Once a seat's contest is decided, its next cycle's contest opens. */
export function openNextCycle(api: CoreAPI, seatId: string): void {
  const next = openNextContest(api, seatId);
  if (next) scheduleContest(api, next);
}

/**
 * The notice of election: a public record the town's paper prints, naming the
 * election day and every office the town votes on that day. Its offices are
 * read from the contests when the paper prints it (the record keeps their ids).
 */
function postElectionNotice(api: CoreAPI, electionDate: string): void {
  const contests = contestsOnDate(api, electionDate).filter(
    (c) => c.electionDate === electionDate,
  );
  if (!contests.length) return;
  const { townPlaceId } = town(api);
  api.emit({
    id: `election-notice:${townPlaceId}:${electionDate}`,
    date: api.state.date,
    kind: "election-notice",
    personIds: [],
    placeId: townPlaceId,
    topic: `election-notice:${electionDate}`,
    source: {
      tag: "ESTIMATED",
      citation: "electionNoticeLeadDays",
      asOf: api.state.date,
      estimatedFrom:
        "The lead before election day is a tagged parameter (electionNoticeLeadDays)",
    },
    publicRecord: true,
    news: true,
    facts: {
      electionDate,
      contestIds: JSON.stringify(contests.map((c) => c.id).sort()),
    },
  });
}

function votingCalendarWork(
  api: CoreAPI,
  work: Readonly<ModuleCalendarWork>,
): void {
  if (work.kind === "filing-closes")
    fileStandingCandidates(api, work.sourceRecordIds[0]!);
  if (work.kind === "petition-check")
    checkPetition(api, work.sourceRecordIds[0]!);
  if (work.kind === REGISTRATION_REVIEW) {
    registrations(api);
    scheduleRegistrationReview(api);
  }
  if (work.kind === "primary") holdPrimary(api, work.sourceRecordIds[0]!);
  // A ticket office's count is the governor race's (`decideTicket`).
  if (work.kind === "election-day" && !decidedWithGovernor(api, work))
    holdElection(api, work.sourceRecordIds[0]!);
  if (work.kind === "election-notice")
    postElectionNotice(api, work.sourceRecordIds[0]!);
  if (work.kind === "take-office") takeOffice(api, work.sourceRecordIds[0]!);
  if (work.kind === "recount-ends") endRecount(api, work.sourceRecordIds[0]!);
  if (work.kind === "empty-term")
    resolveEmptyRace(api, work.sourceRecordIds[0]!);
  raceWork(api, work);
}

/** Whether a contest's election day is its governor race's: a ticket office decided with it. */
function decidedWithGovernor(
  api: CoreAPI,
  work: Readonly<ModuleCalendarWork>,
): boolean {
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(work.sourceRecordIds[0]!) as unknown as ContestRow | undefined;
  return !!contest && ticketGovernorContest(api, contest) !== null;
}

function town(api: CoreAPI) {
  return api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("town")
    .get("town") as unknown as {
    stateKey: string;
    geoid: string;
    townPlaceId: string;
  };
}

/**
 * Who holds a contest's seat today: the term serving on it, read from the
 * record (a winner, an appointee to a vacancy), never a term the contest
 * stored when it opened. Both tiers of voters read incumbency from here.
 */
export function seatHolder(
  api: CoreAPI,
  contest: Pick<ContestRow, "seatId">,
): TermRow | undefined {
  return servingTermsOnSeat(api, contest.seatId)[0] as unknown as
    TermRow | undefined;
}

/** Whether a candidate id is a term's holder. */
function holds(term: TermRow | undefined, candidateId: string): boolean {
  return !!term && term.personId === candidateId;
}

/**
 * What a candidate stands for, as the voter can know it: the stated platform
 * of a filing, their party, and whether they hold the seat now.
 */
function candidateFacts(api: CoreAPI, filing: FilingRow, contest: ContestRow) {
  const campaign = api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("campaigns")
    .get(filing.id);
  const platform: readonly Stance[] = campaign
    ? (campaign as unknown as { platform: Stance[] }).platform
    : parsePlatform(filing.platform);
  // The holder of the seat the filing is for (in an at-large race, each
  // candidate's own seat's contest).
  const own =
    filing.contestId === contest.id
      ? contest
      : ((api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .get(filing.contestId) as unknown as ContestRow | undefined) ??
        contest);
  const isIncumbent = holds(seatHolder(api, own), filing.personId);
  return { platform, party: filing.party ?? null, isIncumbent };
}

/**
 * A full person's own left-right position, -1 to 1: their recorded views
 * (the views engine's lean, -2 very liberal to +2 very conservative, scaled);
 * someone the views engine doesn't hold yet stands where their record ranks
 * them in town (`personLean`).
 */
export function voterLean(api: CoreAPI, voter: Readonly<PersonState>): number {
  if (api.state.modules.has(VIEWS_MODULE_ID)) {
    const view = viewOf(api, voter.id);
    if (view) return view.lean / VIEWS_DATA.parameters.leanMax!.value;
  }
  return personLean(api.state.people, voter, townLean(api));
}

/**
 * The candidates a named voter told at the door they would vote for in this
 * contest, each with how far that word still holds: 1 as given, less by
 * what heavy they learned since (`pledgeDoubt`). Nothing is rolled.
 */
function namedPledges(
  api: CoreAPI,
  voter: Readonly<PersonState>,
  lean: number,
  contestId: string,
  field: readonly CountedFieldEntry[],
): Readonly<Record<string, number>> | undefined {
  // Only a "yes" to a candidate on this ballot counts.
  const pledges = pledgesOf(api, voter.id).filter(
    (p) =>
      p.contestId === contestId && field.some((f) => f.id === p.candidateId),
  );
  if (!pledges.length) return undefined;
  const held: Record<string, number> = {};
  for (const pledge of pledges)
    held[pledge.candidateId] = 1 - pledgeDoubt(api, voter, lean, pledge, field);
  return held;
}

/**
 * How far something heavy the voter learned since their "yes" at the door
 * undoes it, 0 to 1, read from their own records (owner, Oct 29: near-binding
 * unless something heavy changes their mind): a scandal story about the
 * candidate that reached them after they said it, by how far they trust the
 * press; a rival in the race they are closer to than the candidate; and the
 * candidate's promises they heard made that the candidate's votes have broken
 * since. Each slides; none flips.
 */
export function pledgeDoubt(
  api: CoreAPI,
  voter: Readonly<PersonState>,
  lean: number,
  pledge: PledgeRow,
  field: readonly { readonly id: string }[],
): number {
  const scandal = scandalStoriesOf(
    api,
    pledge.candidateId,
    api.state.date,
  ).some(
    (storyId) =>
      (api.knows(voter.id, newsKey(storyId))?.learnedAt ?? "") > pledge.date,
  )
    ? trustWeight(api, lean)
    : 0;
  const own = relationshipWith(api, voter, pledge.candidateId);
  let rival = 0;
  for (const entry of field)
    if (entry.id !== pledge.candidateId)
      rival = Math.max(rival, relationshipWith(api, voter, entry.id) - own);
  const heard = promisesOf(api, pledge.candidateId).filter(
    (status) =>
      status.status !== "open" && api.knows(voter.id, status.promise.id),
  );
  const votes = heard.length
    ? votesCast(api.state as CoreState, pledge.candidateId)
    : [];
  const broken = heard.filter(
    (status) =>
      status.status === "broken" &&
      (votes.find((v) => v.id === status.voteId)?.date ?? "") > pledge.date,
  ).length;
  const brokenShare = heard.length ? broken / heard.length : 0;
  return Math.min(1, Math.max(0, scandal + rival + brokenShare));
}

/**
 * What a counted voter's decided cases left them feeling toward the officials
 * on this ballot (one model, two tiers): the warmth a full person's impression
 * would hold, at the share of the record who brought the case.
 */
function countedWarmths(
  api: CoreAPI,
  voter: { readonly id: string; readonly weight?: number },
  field: readonly CountedFieldEntry[],
): Readonly<Record<string, number>> | undefined {
  const kept = caseWarmthsOf(api, voter.id);
  const share = 1 / Math.max(1, voter.weight ?? 1);
  let out: Record<string, number> | undefined;
  for (const entry of field) {
    const w = kept[entry.id];
    if (w) (out ??= {})[entry.id] = w * share;
  }
  return out;
}

/**
 * A counted voter's door "yes" in this contest, each held by how far the
 * town's scandal story about the candidate reached the town's people and the
 * voter trusts it: the one heavy reason a counted record can know (it has no
 * ties and hears no promises), times its count like every other term.
 */
function countedPledges(
  api: CoreAPI,
  voterId: string,
  trust: number,
  contestId: string,
  field: readonly CountedFieldEntry[],
): Readonly<Record<string, number>> | undefined {
  // Only a "yes" to a candidate on this ballot counts.
  const pledges = pledgesOf(api, voterId).filter(
    (p) =>
      p.contestId === contestId && field.some((f) => f.id === p.candidateId),
  );
  if (!pledges.length) return undefined;
  const scandalFull = appealOfShare(electorateParameter("scandalShare"));
  const held: Record<string, number> = {};
  for (const pledge of pledges) {
    const entry = field.find((f) => f.id === pledge.candidateId);
    const reached = scandalFull > 0 ? (entry?.scandal ?? 0) / scandalFull : 0;
    held[pledge.candidateId] = 1 - Math.min(1, Math.max(0, reached * trust));
  }
  return held;
}

/** How a counted record's voters divide among the candidates, before turnout. */
export interface CountedDivision {
  /** The candidate a household that gave its word at a door votes for on it (null where none did, or its word backs no one now). */
  readonly pledged: string | null;
  /** Whether the whole record is that household (it stands for one or fewer). */
  readonly wholePledged: boolean;
  /** Each candidate's voters from the record, pledged household included. */
  readonly votes: Readonly<Record<string, number>>;
}

/**
 * How a counted record's voters divide (one model, two tiers): the record
 * stands for `weight` different residents, so its unpledged voters split by
 * the race's rule (`shares`, from `countedShareRule` once per count; CTO,
 * Nov 1): each candidate's share of their appeal on a ballot without party
 * labels, whole to the first on one with them. A door reaches one household,
 * never the whole record, and its "yes" is near-binding (owner, Oct 29):
 * that household votes whole on its word (first place, `countedChoice`), and
 * where the record stands for several, the others split as they would have
 * without it. A word that something heavy has wholly undone (nothing of it
 * still holds) binds no one: that household divides with the rest.
 */
export function countedDivision(
  appeal: Readonly<Record<string, CountedAppeal>>,
  pledges: Readonly<Record<string, number>> | undefined,
  weight: number,
  without: () => Readonly<Record<string, CountedAppeal>>,
  shares: (
    appeal: Readonly<Record<string, { readonly total: number }>>,
  ) => Readonly<Record<string, number>>,
): CountedDivision {
  const held =
    pledges && Object.values(pledges).some((still) => still > 0)
      ? pledges
      : undefined;
  if (held && weight <= 1) {
    const pledged = countedChoice(appeal);
    return {
      pledged,
      wholePledged: true,
      votes: pledged ? { [pledged]: weight } : {},
    };
  }
  const pledged = held ? countedChoice(appeal) : null;
  const rest = held ? without() : appeal;
  const restWeight = held ? weight - 1 : weight;
  const votes: Record<string, number> = {};
  const parts = shares(rest);
  for (const id of Object.keys(parts)) votes[id] = parts[id]! * restWeight;
  if (pledged) votes[pledged] = (votes[pledged] ?? 0) + 1;
  return { pledged, wholePledged: false, votes };
}

/** How a voter stands with a candidate they know personally, -1 to 1. */
function relationshipWith(
  api: CoreAPI,
  voter: Readonly<PersonState>,
  candidateId: string,
): number {
  if (!voter.knownIds.has(candidateId)) return 0;
  return feelingBetween(api.state, voter.id, candidateId);
}

/** One candidate's appeal to a named voter: the parts every voter weighs, and what only they know. */
export interface NamedAppeal extends CountedAppeal {
  /** Warmth from what reached them (campaign contacts, retellings). */
  readonly warmth: number;
  /** Their agreement with the platform, where a campaign told it to them. */
  readonly agreement: number | null;
  /** The pull of their own party tie, by its strength. */
  readonly partyTie: number;
  /** How they stand with a candidate they know personally. */
  readonly relationship: number;
  /** The incumbent's record as they weigh it, where they know the officeholder. */
  readonly record: number;
  /** How far their door "yes" to this candidate held on the ballot day, where they gave one. */
  readonly pledgeHeld?: number;
}

/**
 * One named voter's appeal for each candidate, on the one appeal function
 * every voter uses (`countedAppeal`): the candidate's party against their own
 * lean, the candidate's public standing, the incumbent side of their traits
 * and what being known brings. A named voter's knowledge is their own, not
 * the town's share: whether they have heard of the candidate and, where a
 * campaign told them the platform, how they agree with it. Only a named voter
 * adds what they personally know: warmth from what reached them, their party
 * tie by its strength, how they stand with a candidate they know, and the
 * incumbent's record as they weigh it in place of the record as the town
 * knows it.
 */
function appealFor(
  api: CoreAPI,
  voter: Readonly<PersonState>,
  contest: ContestRow,
  filings: readonly FilingRow[],
) {
  const lean = voterLean(api, voter);
  const view = contestView(api, contest, filings);
  const pledgesHeld = namedPledges(api, voter, lean, contest.id, view.field);
  const base = countedAppeal(lean, view.field, {
    inTown: true,
    local: true,
    incumbentLean: incumbentLeanOf(api, voter),
    // The form of the ballot their own precinct prints.
    ballotForm: precinctIndexOf(api, voter),
    // Their faith and degree, where the views engine runs in this world.
    profile: api.state.modules.has(VIEWS_MODULE_ID)
      ? viewOf(api, voter.id)
      : undefined,
    pledges: pledgesHeld,
  });
  const tie = partyTie(api, voter.id);
  let heardPlatform = false;
  const recordReasons: Record<string, readonly RecordReason[]> = {};
  const appeal: Record<string, NamedAppeal> = {};
  for (const entry of view.field) {
    const parts = base[entry.id]!;
    const filing = filings.find((f) => f.personId === entry.id)!;
    const impression = impressionOf(api, voter.id, entry.id);
    const heard =
      entry.id === voter.id ||
      voter.knownIds.has(entry.id) ||
      (impression?.heardOf ?? false);
    const agreement = impression?.knowsPlatform
      ? agreementWith(api, voter.id, lean, entry.platform)
      : null;
    if (agreement !== null) heardPlatform = true;
    // Their own knowledge in place of the town's share of it.
    const recognition = heard
      ? campaignParameter("countedRecognitionWeight") + (agreement ?? 0)
      : 0;
    const warmth = impression?.warmth ?? 0;
    // A party tie pulls toward its own candidate by how firmly it is held.
    const partyTieTerm =
      tie?.tie === "party" &&
      tie.partyId &&
      filing.party &&
      tie.partyId.endsWith(slug(filing.party))
        ? campaignParameter("partyLoyaltyWeight") *
          Math.min(1, Math.abs(tie.lean))
        : 0;
    // The incumbent's record (votes, promises kept or broken), weighed by a
    // voter who knows the officeholder (golden path step 11), in place of
    // the record as the town knows it.
    const weighed =
      entry.isIncumbent && heard
        ? recordAppeal(api, voter, entry.id, lean, true)
        : null;
    recordReasons[entry.id] = weighed?.reasons ?? [];
    const record = weighed ? weighed.total : 0;
    const standing = weighed
      ? parts.standing - (view.publicRecord[entry.id] ?? 0)
      : parts.standing;
    const relationship =
      campaignParameter("ballotRelationshipWeight") *
      relationshipWith(api, voter, entry.id);
    // Their own knowledge of a scandal in place of the town's share of it,
    // weighed by how far they trust the press.
    const scandal = scandalTerm(api, voter.id, entry.id, lean);
    appeal[entry.id] = {
      total:
        parts.party +
        standing +
        parts.incumbent +
        recognition +
        warmth +
        partyTieTerm +
        relationship +
        record +
        parts.ballot +
        scandal +
        parts.pledge,
      party: parts.party,
      standing,
      incumbent: parts.incumbent,
      recognition,
      warmth,
      agreement,
      partyTie: partyTieTerm,
      relationship,
      record,
      ballot: parts.ballot,
      scandal,
      pledge: parts.pledge,
      ...(pledgesHeld?.[entry.id] !== undefined
        ? { pledgeHeld: pledgesHeld[entry.id] }
        : {}),
    };
  }
  // A held door yes keeps its candidate ahead, in proportion to how far it
  // holds: the one rule a counted voter's appeal reads too (`liftHeldPledges`).
  liftHeldPledges(
    appeal as unknown as Record<
      string,
      { total: number; pledge?: number; pledgeLift?: number }
    >,
  );
  const basis: "platform" | "party-name-incumbency" = heardPlatform
    ? "platform"
    : "party-name-incumbency";
  return { appeal, lean, recordReasons, basis };
}

/**
 * What each candidate's place on the printed ballot brings every voter, in
 * appeal units, on each form of the ballot: the first-listed edge, sliding to
 * nothing at the bottom, in the order the place's law sets
 * (`ballot-order.ts`): a primary's ballot on the primary date, the general
 * election's otherwise.
 */
function ballotCues(
  api: CoreAPI,
  contest: ContestRow,
  field: readonly FilingRow[],
): Map<string, number[]> {
  const holder = seatHolder(api, contest);
  const shares = api.state.modules.has(PARTIES_MODULE_ID)
    ? new Map(partiesHere(api).map((p) => [p.name, p.share]))
    : new Map<string, number>();
  const stateKey = town(api).stateKey;
  // Until the race's primary is held, its ballot is the primary's.
  const stage =
    contest.primaryDate && api.state.date <= contest.primaryDate
      ? "primary"
      : "general";
  if (ballotOrderRule(stateKey, stage)?.estimate) {
    // stopgapId: SG-GOV-ballot-order-estimates
    api.stopgap("SG-GOV-ballot-order-estimates");
  }
  const forms = ballotForms({
    stateKey,
    stage,
    contestId: contest.id,
    year: contest.electionDate.slice(0, 4),
    candidates: field.map((f) => ({
      id: f.personId,
      surname: api.state.people.get(f.personId)?.familyName ?? f.personId,
      party: f.party ?? null,
      isIncumbent: holds(holder, f.personId),
      filedOn: f.filedOn,
      filingId: f.id,
    })),
    partyShare: (party) => shares.get(party) ?? 0,
  });
  if (!forms) throw new Error(`No ballot-order law for ${town(api).stateKey}.`);
  return ballotCuesOf(
    forms,
    appealOfShare(electionsParameter("ballotFirstPositionShare")),
  );
}

/**
 * What every voter can know of a contest's ballot, for the day: each
 * candidate as the one appeal function reads them, and the incumbent's record
 * as the town knows it (inside their standing), which a named voter who knows
 * the officeholder replaces with their own weighing.
 */
interface ContestView {
  readonly field: readonly CountedFieldEntry[];
  readonly publicRecord: Readonly<Record<string, number>>;
}

const contestViews = new WeakMap<object, Map<string, ContestView>>();

/** Someone the town's common knowledge of a record is weighed for: no promise heard. */
const TOWN_KNOWLEDGE = { id: "electorate:town" } as unknown as PersonState;

/**
 * What a counted voter can know of each candidate on a contest's ballot: the
 * party label; the candidate's public standing where the race weighs one (a
 * partisan state or federal race), else the incumbent's name and record as
 * the town knows it; and how well known each candidate is in town, for the
 * town's own people.
 */
function contestView(
  api: CoreAPI,
  contest: ContestRow,
  field: readonly FilingRow[],
): ContestView {
  const byKey = contestViews.get(api.state) ?? new Map<string, ContestView>();
  contestViews.set(api.state, byKey);
  const key = `${api.state.date}|${contest.id}|${field.map((f) => f.id).join(",")}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const named = townAdults(api);
  const reasons = publicReasons(api, contest, field);
  const holder = seatHolder(api, contest);
  const publicRecord: Record<string, number> = {};
  const cues = ballotCues(api, contest, field);
  const rows = field.map((f) => {
    const facts = candidateFacts(api, f, contest);
    const heard = named.filter(
      (p) => p.id === f.personId || hasHeardOf(api, p, f.personId),
    ).length;
    const standing = reasons?.find((r) => r.id === f.personId);
    // The record as the town knows it: in a partisan race, the part of the
    // candidate's public standing the record makes; in a local race, the
    // incumbent's votes as a voter at the town's own lean weighs them.
    publicRecord[f.personId] = standing
      ? appealOfShare(standing.record)
      : facts.isIncumbent && holder?.personId
        ? recordAppeal(
            api,
            TOWN_KNOWLEDGE,
            holder.personId,
            townLean(api),
            true,
          ).total
        : 0;
    return {
      id: f.personId,
      // A custom world's party strength scales how hard the label pulls.
      side: partySide(facts.party) * partyStrength(api.state, facts.party),
      isIncumbent: facts.isIncumbent,
      standing: standing
        ? appealOfShare(standing.total)
        : facts.isIncumbent
          ? campaignParameter("incumbentRecognition") +
            publicRecord[f.personId]!
          : 0,
      localStanding: standing ? appealOfShare(standing.local) : 0,
      // The town's share who know the candidate: the named adults who have
      // heard of them and the counted adults the campaign's doors and mail
      // reached, over all the town's adults.
      recognition: townShareKnowing(api, named.length, heard, f.id),
      platform: facts.platform,
      ballotCues: cues.get(f.personId) ?? [],
      // The race's standing carries the average incumbency advantage: the
      // town's average incumbent lean is what each voter's own is read against.
      ...(standing && facts.isIncumbent
        ? { incumbentLeanCenter: townIncumbentLean(api) }
        : {}),
      // A reported scandal as far as its story reached the town's people.
      scandal: scandalAppeal(api, f.personId, named),
      // The groups that backed them, as far as each reached those who share its cause.
      endorsed: endorsedOn(api, f.id),
    };
  });
  const view = { field: rows, publicRecord };
  byKey.set(key, view);
  return view;
}

/**
 * The groups that backed a candidate, each by the stance it stood on and the
 * warmth its word brings a counted voter who holds that stance fully: what it
 * brought each member it reached (`endorsementHeard`: the endorsement weight
 * toward the group's backing), times the share of the town's holders of the
 * stance it reached (its members, among everyone who holds it, by how firmly).
 * A counted voter reads it by how firmly they hold the stance themselves
 * (`countedAppeal`), so the counted share of a cause's people hears it by the
 * same rule as its members, times their count (one model, two tiers).
 */
export function endorsedOn(
  api: CoreAPI,
  filingId: string,
): readonly EndorsedBy[] {
  const out: EndorsedBy[] = [];
  for (const row of endorsementsOf(api, filingId)) {
    if (
      row.answer !== "yes" ||
      !row.organizationId ||
      !row.stance ||
      !row.reached ||
      // A paper's word reaches its readers, not the holders of a cause.
      api.state.organizations.get(row.organizationId as never)?.kind === "media"
    )
      continue;
    const sides = electorateSides(api, row.stance.question);
    const holders = row.stance.position > 0 ? sides.heldYes : sides.heldNo;
    if (holders <= 0) continue;
    out.push({
      question: row.stance.question,
      position: Math.sign(row.stance.position),
      warmth:
        campaignParameter("endorsementWeight") *
        Math.max(-1, Math.min(1, row.score)) *
        Math.min(1, row.reached / holders),
    });
  }
  return out;
}

/**
 * A reported scandal in appeal units, times the share of the town's named
 * adults whose news reached them (the counted adults are read at the same
 * share; a named voter reads their own knowledge). Zero where none was
 * reported or none of it reached anyone.
 */
function scandalAppeal(
  api: CoreAPI,
  candidateId: string,
  named: readonly Readonly<PersonState>[],
): number {
  const stories = scandalStoriesOf(api, candidateId, api.state.date);
  if (!stories.length || !named.length) return 0;
  const reached = named.filter((p) => heardScandal(api, p.id, stories)).length;
  return (
    appealOfShare(electorateParameter("scandalShare")) *
    (reached / named.length)
  );
}

/**
 * The news stories that make a candidate's scandal, by the date: a taken
 * bribe someone reported to the press, and a conviction the court made
 * public. Voters read only the ones that reached them.
 */
export function scandalStoriesOf(
  api: CoreAPI,
  candidateId: string,
  date: string,
): readonly string[] {
  return [
    ...scandalsOf(api, candidateId, date),
    ...convictionsOf(api, candidateId, date).map(
      (row) => `justice.convicted:${row.id}`,
    ),
  ];
}

/**
 * What a voter's own knowledge of a candidate's scandal does to the candidate's
 * appeal with them: negative, weighed by how far they trust the press, only
 * when a story about it reached them (never a flag); zero for everyone else.
 */
export function scandalTerm(
  api: CoreAPI,
  voterId: string,
  candidateId: string,
  lean: number,
): number {
  return heardScandal(
    api,
    voterId,
    scandalStoriesOf(api, candidateId, api.state.date),
  )
    ? -appealOfShare(electorateParameter("scandalShare")) *
        trustWeight(api, lean)
    : 0;
}

/** Whether a scandal story about the candidate reached this person. */
function heardScandal(
  api: CoreAPI,
  personId: string,
  stories: readonly string[],
): boolean {
  return stories.some((storyId) => api.knows(personId, newsKey(storyId)));
}

export function countedField(
  api: CoreAPI,
  contest: ContestRow,
  field: readonly FilingRow[],
): readonly CountedFieldEntry[] {
  return contestView(api, contest, field).field;
}

/** A candidate's recognition in town: the share of the named adults who heard of them, or of all adults counting those the campaign reached, whichever is wider. */
function townShareKnowing(
  api: CoreAPI,
  namedAdults: number,
  namedHeard: number,
  filingId: string,
): number {
  const counted = countedAdultsToday(api);
  const reached = api.state.modules.has(CAMPAIGNS_MODULE_ID)
    ? ((
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("campaigns")
          .get(filingId) as unknown as { countedReached?: number } | undefined
      )?.countedReached ?? 0)
    : 0;
  // The named adults stand for the town as its sample; the counted adults a
  // campaign's doors and mail reached raise that where they reach further.
  const sample = namedAdults ? namedHeard / namedAdults : 0;
  const all = namedAdults + counted;
  const reach = all ? (namedHeard + Math.min(counted, reached)) / all : 0;
  return Math.min(1, Math.max(sample, reach));
}

/** The town's counted adults today. */
function countedAdultsToday(api: CoreAPI): number {
  const held = countedByDay.get(api.state);
  if (held?.date === api.state.date) return held.n;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  const date = api.state.date;
  let n = 0;
  for (const v of countedVoters(api))
    if (v.placeId === townPlaceId && ageOn(v, date) >= adultAge) n += v.weight;
  countedByDay.set(api.state, { date, n });
  return n;
}
const countedByDay = new WeakMap<object, { date: string; n: number }>();

/** The town's named adults today, from the place index. */
/**
 * Whether a named person votes in the town's contests on a date, by the
 * count's own rule (the one rule every reader of it uses: the count, the
 * director's polling place, the household who go along): alive, living in
 * the town, of voting age that day, and not barred by the law in force.
 */
export function mayVoteOn(
  api: CoreAPI,
  personId: string,
  date: string,
): boolean {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return false;
  const person = api.state.people.get(personId);
  return Boolean(
    person?.alive &&
    person.placeId === town(api).townPlaceId &&
    ageOn(person, date) >= api.parameter("votingAge") &&
    !barredFromVoting(api, person.id),
  );
}

/** Whether a voter knows a candidate or has heard of them: the town's recognition reads it. */
function hasHeardOf(
  api: CoreAPI,
  voter: PersonState,
  candidateId: string,
): boolean {
  return (
    voter.knownIds.has(candidateId) ||
    (impressionOf(api, voter.id, candidateId)?.heardOf ?? false)
  );
}

/**
 * How many of the town's voters other than the candidate know them or have
 * heard of them, by the same record the town's recognition reads (playtest
 * sitting P34: a race's standing said no one had heard of a player whom
 * people in town knew).
 */
export function votersWhoHeardOf(api: CoreAPI, candidateId: string): number {
  return townAdults(api).filter(
    (voter) => voter.id !== candidateId && hasHeardOf(api, voter, candidateId),
  ).length;
}

function townAdults(api: CoreAPI): readonly PersonState[] {
  const held = adultsByDay.get(api.state);
  if (held?.date === api.state.date && held.size === api.state.people.size)
    return held.rows;
  const { townPlaceId } = town(api);
  const date = api.state.date;
  const rows = [...(api.state.peopleByPlace.get(townPlaceId) ?? [])]
    .map((id) => api.state.people.get(id))
    .filter((p): p is PersonState => !!p && mayVoteOn(api, p.id, date))
    .sort((a, b) => a.id.localeCompare(b.id));
  adultsByDay.set(api.state, {
    date,
    size: api.state.people.size,
    rows,
  });
  return rows;
}
const adultsByDay = new WeakMap<
  object,
  { date: string; size: number; rows: readonly PersonState[] }
>();

const incumbentLeanByDay = new WeakMap<
  object,
  { readonly date: string; readonly mean: number }
>();

/** The town's adults' average incumbent side of their traits, each counted record weighed by the people it stands for. */
function townIncumbentLean(api: CoreAPI): number {
  const held = incumbentLeanByDay.get(api.state);
  if (held?.date === api.state.date) return held.mean;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  let sum = 0,
    weight = 0;
  for (const voter of countedVoters(api)) {
    if (
      voter.placeId !== townPlaceId ||
      ageOn(voter, api.state.date) < adultAge
    )
      continue;
    sum += incumbentLeanOf(api, voter) * voter.weight;
    weight += voter.weight;
  }
  const mean = weight > 0 ? sum / weight : 0;
  incumbentLeanByDay.set(api.state, { date: api.state.date, mean });
  return mean;
}

/** Each day's counted residents by id, for a door's answer (one map a day). */
const countedById = new WeakMap<
  object,
  { key: string; byId: Map<string, CountedVoter> }
>();

/**
 * Each candidate's appeal to a voter in this contest today, by the same rule
 * the ballot uses (their earlier word at a door included), for a campaign's
 * door to read as the resident's answer (`campaigns.ts` answerAtDoor): a full
 * person's own appeal; a counted resident's by their record, with a door
 * visit just now read as a full person's knowledge is (`appealFor`): they
 * know the candidate and the platform in person, in place of the town's share
 * of it, and the visit's warmth. Null where they are not of voting age or the
 * contest is not on a ballot; undefined where the world counts no ballots.
 */
export function doorAppealOf(
  api: CoreAPI,
  voterId: string,
  contestId: string,
  visit?: DoorVisit,
): Readonly<Record<string, CountedAppeal>> | null | undefined {
  if (!api.state.modules.has(VOTING_MODULE_ID)) return undefined;
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow | undefined;
  if (!contest) return null;
  const filings = ballot(api, contestId);
  if (!filings.length) return null;
  const adultAge = api.parameter("votingAge");
  const named = api.state.people.get(voterId);
  if (named) {
    if (!named.alive || ageOn(named, api.state.date) < adultAge) return null;
    return appealFor(api, named, contest, filings).appeal;
  }
  const core = api.state as CoreState;
  const all = countedResidents(core);
  const key = `${core.date}|${all.length}`;
  let held = countedById.get(core);
  if (held?.key !== key) {
    held = { key, byId: new Map(all.map((v) => [v.id, v])) };
    countedById.set(core, held);
  }
  const voter = held.byId.get(voterId);
  if (!voter || ageOn(voter, api.state.date) < adultAge) return null;
  const lean = personLean(api.state.people, voter, townLean(api));
  const field = countedField(api, contest, filings);
  const appeal: Record<string, CountedAppeal> = countedAppeal(lean, field, {
    inTown: true,
    local: true,
    incumbentLean: incumbentLeanOf(api, voter),
    trust: trustWeight(api, lean),
    profile: countedStanceProfile(api, voter),
    pledges: countedPledges(
      api,
      voter.id,
      trustWeight(api, lean),
      contestId,
      field,
    ),
    warmths: countedWarmths(api, voter, field),
    endorsed: countedEndorsed(lean, field, countedStanceProfile(api, voter)),
  });
  const met = visit ? appeal[visit.candidateId] : undefined;
  if (visit && met) {
    const recognition =
      campaignParameter("countedRecognitionWeight") + visit.agreement;
    appeal[visit.candidateId] = {
      ...met,
      recognition,
      total: met.total - met.recognition + recognition + visit.warmth,
    };
  }
  return appeal;
}

/** Who a voter would vote for in this contest today (`doorAppealOf`'s first choice), or null for nobody; undefined where the world counts no ballots. */
export function doorChoiceOf(
  api: CoreAPI,
  voterId: string,
  contestId: string,
  visit?: DoorVisit,
): string | null | undefined {
  const appeal = doorAppealOf(api, voterId, contestId, visit);
  return appeal ? countedChoice(appeal) : appeal;
}

/** The incumbent's side of a voter's traits: stay with the known or try someone new. */
export function incumbentLeanOf(
  api: CoreAPI,
  voter: Readonly<Pick<PersonState, "id" | "traits">>,
): number {
  return (
    decisionTraitWeight(api.state, "voting.back-incumbent") *
    decisionLean(
      api.state,
      voter,
      "voting.back-incumbent",
      "incumbent",
      "challenger",
    )
  );
}

/** A named person's scheduled weekly work, from their commitments. */
export function weeklyWorkOf(state: CoreState, personId: string): number {
  return [...(state.work.commitmentsByPerson.get(personId) ?? [])].reduce(
    (sum, id) =>
      sum + (state.work.commitments.get(id)?.expectedWeeklyMinutes ?? 0),
    0,
  );
}

/** One voter on the roll the election laws are applied to: a named person, or a counted group. */
export interface RollVoter {
  readonly id: string;
  readonly target: "person" | "group";
  /** The people it stands for (a counted group's weight times its citizen scale). */
  readonly count: number;
  readonly birthDate: string;
  readonly traits: Readonly<Record<string, number>>;
  readonly weeklyMinutes: number;
}

/**
 * The town's adults the election laws apply to today: its named adults the
 * state does not bar, and its counted adults, each standing for the people
 * like them who are citizens and not barred.
 */
export function electorateRoll(api: CoreAPI): readonly RollVoter[] {
  const state = api.state as CoreState;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  const date = state.date;
  const rows: RollVoter[] = townAdults(api).map((p) => ({
    id: p.id,
    target: "person",
    count: 1,
    birthDate: p.birthDate,
    traits: p.traits,
    weeklyMinutes: weeklyWorkOf(state, p.id),
  }));
  const scale = countedScale(api);
  for (const v of countedVoters(api))
    if (v.placeId === townPlaceId && ageOn(v, date) >= adultAge)
      rows.push({
        id: v.id,
        target: "group",
        count: v.weight * scale,
        birthDate: v.birthDate,
        traits: v.traits,
        weeklyMinutes: v.weeklyMinutes,
      });
  return rows;
}

/** Where the town's electorate stands on a policy question. */
export interface ElectorateSides {
  /** The share whose own stance favors the question's "yes". */
  readonly yes: number;
  /** The share whose own stance opposes it. */
  readonly no: number;
  /** The mean of their stances, -1 to 1, each counted record by the people it stands for. */
  readonly mean: number;
  /**
   * How firmly the electorate holds each side, in people: each voter's
   * stance toward it (0 to 1) times the people they stand for, so the
   * reach of a group's word among those who share its cause reads as a
   * share of them (`endorsedOn`).
   */
  readonly heldYes: number;
  readonly heldNo: number;
}

interface SideVoter {
  readonly id: string;
  readonly named: boolean;
  readonly lean: number;
  readonly profile: StanceProfile | null;
  readonly count: number;
}

const sidesByDay = new WeakMap<
  object,
  {
    /** The day, the people's count and the counted store's members version it was read at. */
    readonly key: string;
    readonly voters: readonly SideVoter[];
    readonly total: number;
    readonly byQuestion: Map<string, ElectorateSides>;
  }
>();

/**
 * Where the town's electorate (`electorateRoll`) stands on a policy question,
 * by the stance the ballot reads a voter's agreement with a platform from: a
 * named adult at their own current view of it (`viewOn`, from `voterLean`,
 * as `appealFor` passes it to `agreementWith`), a counted record at the
 * stance its record gives (`groupStance` from its place in the town's lean
 * order, `personLean`, and its faith and degree, `countedStanceProfile`, as
 * the counted ballot reads it), as many times as the people it stands for
 * (one model, two tiers). The shares on each side and the mean. The policy's
 * national popularity is not added: a voter weighs a platform by their own
 * view alone. The one reader of where the town stands on a question: a
 * candidate's platform weighs the shares (`platformScores`) and an interview
 * answer is shaded toward the mean (`townStand`). Read once a day, until
 * someone is filled in or the people change (as `countedResidents` is kept),
 * and each question once.
 */
export function electorateSides(
  api: CoreAPI,
  question: string,
): ElectorateSides {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID))
    return { yes: 0, no: 0, mean: 0, heldYes: 0, heldNo: 0 };
  const core = api.state as CoreState;
  const key = `${core.date}|${core.people.size}|${residentsRuntime(core)?.store.membersVersion ?? 0}`;
  let held = sidesByDay.get(core);
  if (!held || held.key !== key) {
    const records = new Map(countedResidents(core).map((row) => [row.id, row]));
    const lean0 = townLean(api);
    const voters: SideVoter[] = [];
    let total = 0;
    for (const row of electorateRoll(api)) {
      if (row.target === "person") {
        const person = core.people.get(row.id);
        if (!person) continue;
        voters.push({
          id: row.id,
          named: true,
          lean: voterLean(api, person),
          profile: null,
          count: row.count,
        });
      } else {
        const record = records.get(row.id);
        if (!record) continue;
        voters.push({
          id: row.id,
          named: false,
          lean: personLean(core.people, record, lean0),
          profile: countedStanceProfile(api, record),
          count: row.count,
        });
      }
      total += row.count;
    }
    held = { key, voters, total, byQuestion: new Map() };
    sidesByDay.set(core, held);
  }
  const kept = held.byQuestion.get(question);
  if (kept) return kept;
  let yes = 0,
    no = 0,
    sum = 0,
    heldYes = 0,
    heldNo = 0;
  for (const voter of held.voters) {
    const stance = voter.named
      ? viewOn(api, voter.id, question, voter.lean)
      : groupStance(voter.lean, question, voter.profile);
    if (stance > 0) {
      yes += voter.count;
      heldYes += stance * voter.count;
    } else if (stance < 0) {
      no += voter.count;
      heldNo -= stance * voter.count;
    }
    sum += stance * voter.count;
  }
  const sides: ElectorateSides = held.total
    ? {
        yes: yes / held.total,
        no: no / held.total,
        mean: sum / held.total,
        heldYes,
        heldNo,
      }
    : { yes: 0, no: 0, mean: 0, heldYes: 0, heldNo: 0 };
  held.byQuestion.set(question, sides);
  return sides;
}

/**
 * A voter's reasons to vote apart from the race: every trait's lean between
 * voting and staying home (one term, weighted from the personality and civic
 * engagement study: duty and reliability reach it through the same lean),
 * how closely they follow politics (where PEOPLE's views engine runs; younger
 * people follow less, CES 2024), against what voting costs them that day
 * (their work hours, the election laws in force, a custom world's turnout
 * setting, and what the election adds: a midterm's, an off-cycle date's or a
 * primary's lower salience).
 */
export function turnoutReasons(
  api: CoreAPI,
  voter: Readonly<Pick<PersonState, "id" | "traits">>,
  /** A counted resident's scheduled weekly work, from their record. */
  recordedWeeklyMinutes?: number,
  /** What this election adds to the cost of voting. */
  extraCost = 0,
  /**
   * Whether the voter's registration is a record the turnout rule reads
   * (the town's own voters), so the flat parts of automatic and same-day
   * registration are left out of their cost.
   */
  registrationIsRecord = false,
): {
  readonly duty: number;
  readonly cost: number;
  /** The trait term inside the duty (the decision's weight times the lean), and the lean. */
  readonly trait: number;
  readonly lean: number;
} {
  const engagement = engagementOf(api.state as CoreState, voter);
  const lean = decisionLean(
    api.state,
    voter,
    "voting.turnout",
    "vote",
    "stay-home",
  );
  const trait = decisionTraitWeight(api.state, "voting.turnout") * lean;
  const duty =
    trait +
    (engagement === null
      ? 0
      : campaignParameter("turnoutEngagementWeight") *
        (engagement - townEngagementCenter(api.state as CoreState)));
  const state = api.state as CoreState;
  const weeklyWork = recordedWeeklyMinutes ?? weeklyWorkOf(state, voter.id);
  const cost =
    (weeklyWork / campaignParameter("turnoutWorkWeekMinutes") +
      electionLawTurnoutCost(api, voter, weeklyWork, registrationIsRecord) -
      (registrationIsRecord
        ? campaignParameter("registrationCalibrationRelief")
        : 0)) /
      customPolitics(state).turnout +
    extraCost;
  return { duty, cost, trait, lean };
}

/**
 * A counted adult's habit: the same rule a named voter's own record feeds
 * (`habitOf`), given the record people like them have: their state's CPS
 * citizen turnout in November 2024 at their age band, over the November
 * elections their adult years held. It is their history before the start,
 * what they did then, not a figure the count is held to.
 */
export function countedHabit(
  api: CoreAPI,
  voter: { readonly birthDate?: string },
  date: string,
): number {
  if (!voter.birthDate) return 0;
  const age = ageOnElection(voter.birthDate, date);
  const rate = cpsTurnout(
    town(api).stateKey.slice(3),
    cpsAgeBand(age),
  )?.turnout;
  if (rate === undefined) return 0;
  const elections = Math.max(
    0,
    Math.floor(
      (age - api.parameter("votingAge")) /
        campaignParameter("turnoutElectionYears"),
    ),
  );
  return habitOf(rate * elections, elections);
}

/** One voter's turnout on one day: its parts, the propensity, and (a named voter) the act. */
export interface TurnoutDecision extends TurnoutParts {
  /** The gap between the candidates in their own eyes, across the day's races. */
  readonly interest: number;
  readonly propensity: number;
  /** The web record behind the propensity's factor (absent where it did not move it). */
  readonly web?: {
    readonly recordId: string;
    readonly links: readonly string[];
  };
  /** A named voter's act; a counted voter votes at their propensity. */
  readonly votes: boolean;
  /** The share of the voter's people on the rolls for the election (1 or 0 for a named person). */
  readonly registered: number;
  /** The registered share of the people like them who stay home that day, which raises their propensity on the rolls (`onTheRolls`). */
  readonly nonVotersRegistered: number;
  /** The share of them who registered at the polls and voted. */
  readonly atPolls: number;
  /** The share of them who would have voted and were turned away for not being on the rolls. */
  readonly turnedAway: number;
}

/** A named voter's record of election days: what their habit reads, and their carry. */
interface TurnoutRecordRow {
  readonly id: string;
  readonly elections: number;
  readonly voted: number;
  readonly carry: number;
  readonly lastDate: string;
}

const decisions = new WeakMap<object, Map<string, TurnoutDecision>>();

/** A voter the count asks: a named person, or a counted record standing for `weight` people. */
type AskedVoter = Readonly<Pick<PersonState, "id" | "traits" | "birthDate">> & {
  readonly placeId?: string;
  readonly weight?: number;
};

/** What a day at the polls puts to one voter. */
interface PollDayInput {
  readonly date: string;
  readonly interest: number;
  readonly extraCost: number;
  readonly contacts: number;
  readonly recordedWeeklyMinutes?: number;
  /** Whether the day's ballot carries a local race (the web's local-turnout links move it). */
  readonly local?: boolean;
  /** How far their door "yes" to a candidate on the day's ballot still holds, 0 to 1 (a word to vote as well as how). */
  readonly pledged?: number;
}

/** One voter's reasons on a day, before what being on the rolls does to them. */
interface PollDayReasons {
  readonly voter: AskedVoter;
  readonly input: PollDayInput;
  readonly named: boolean;
  readonly record: TurnoutRecordRow | undefined;
  readonly parts: TurnoutParts;
  readonly trait: number;
  readonly lean: number;
  readonly web: ReturnType<typeof turnoutWeb> | null;
  /** The propensity of the whole population of people like them, the unregistered among it. */
  readonly base: number;
  readonly registration: RegistrationReading;
}

/** The registered share, among the people like a voter who stay home that day. */
type NonVotersRegistered = (voter: AskedVoter, date: string) => number;

/**
 * Of the people who stay home on a day, the share who are registered, by age
 * group. The turnout calibration is of everyone, the unregistered among them.
 * Everyone who votes is registered, so where a share V of a group votes and a
 * share S of it is registered, those at home are registered at
 * (S - V) / (1 - V). V is what the voters the count asks would do between
 * them, so it is read from all of them before any one is decided.
 *
 * S is the survey's, from an election where a share T of the group voted.
 * Where more of a group votes than did then, more of it is registered too, so
 * its people at home stay as registered as the survey's were,
 * (S - T) / (1 - T): V is read no higher than T. The two are the same share at
 * V = T, and every survey row holds more registered people than voters, so
 * the share is always above nothing.
 */
function nonVotersRegistered(
  asked: Iterable<PollDayReasons>,
): NonVotersRegistered {
  const groups = new Map<
    string,
    { people: number; voting: number; registered: number; voted: number }
  >();
  for (const row of asked) {
    const key = ageGroupOf(row.voter, row.input.date);
    const weight = row.named ? 1 : (row.voter.weight ?? 1);
    const group = groups.get(key) ?? {
      people: 0,
      voting: 0,
      registered: 0,
      voted: 0,
    };
    group.people += weight;
    group.voting += weight * row.base;
    group.registered += weight * row.registration.surveyShare;
    group.voted += weight * row.registration.surveyVoted;
    groups.set(key, group);
  }
  return (voter, date) => {
    const key = ageGroupOf(voter, date);
    const group = groups.get(key);
    if (!group)
      throw new Error(
        `turnout: ${voter.id} (${key}) was not among the voters asked on ${date}`,
      );
    const voting = Math.min(group.voting, group.voted);
    return (group.registered - voting) / (group.people - voting);
  };
}

function ageGroupOf(voter: AskedVoter, date: string): string {
  const group = cpsAgeBand(ageOn(voter, date));
  if (!group) throw new Error(`turnout: ${voter.id} is no adult on ${date}`);
  return group;
}

/**
 * A voter's propensity on the rolls. The people like them who vote are all on
 * the rolls and the ones at home are at `atHome`, so everyone is on the rolls
 * but those who stay home unregistered, (1 - p) x (1 - atHome), and the voting
 * part of the rolls is p over the rest. It slides between never and
 * always: at any share above nothing, no one who might stay home is certain
 * to go.
 */
function onTheRolls(base: number, atHome: number): number {
  const homeUnregistered = (1 - base) * (1 - atHome);
  return base / (1 - homeUnregistered);
}

/** One voter's reasons to vote on a day. Decides nothing and keeps nothing. */
function pollDayReasons(
  api: CoreAPI,
  voter: AskedVoter,
  input: PollDayInput,
): PollDayReasons {
  // A person returned to the counts keeps their record but votes as one of
  // the counted residents: their day is kept in the counted poll-day total,
  // not as a named voter's row with no registration behind it.
  const known = api.state.people.get(voter.id);
  const named = !!known && !isDemoted(known);
  const { duty, cost, trait, lean } = turnoutReasons(
    api,
    voter,
    input.recordedWeeklyMinutes,
    input.extraCost,
    true,
  );
  const record = named
    ? (turnoutRecords(api)?.get(voter.id) as unknown as
        TurnoutRecordRow | undefined)
    : undefined;
  const parts: TurnoutParts = {
    duty,
    stakes: stakesOf(input.interest),
    reach: reachOf(input.contacts),
    habit: record
      ? habitOf(record.voted, record.elections)
      : named
        ? 0
        : countedHabit(api, voter, input.date),
    cost,
    pledge: campaignParameter("doorPledgeTurnoutWeight") * (input.pledged ?? 0),
  };
  // The web's links the engine does not read itself, by this voter's age and place.
  const who = known ?? voter;
  const web = who.placeId
    ? turnoutWeb(
        api,
        who.placeId,
        ageOnElection(who.birthDate, input.date),
        undefined,
        input.local ?? false,
      )
    : null;
  return {
    voter,
    input,
    named,
    record,
    parts,
    trait,
    lean,
    web,
    base: Math.min(1, propensityOf(parts) * (web ? web.factor : 1)),
    registration: registrationReading(api, voter, input.date, duty),
  };
}

/** The voters' records of election days, kept where the voting engine runs (a measure or recall can be counted without it, with no record kept). */
const turnoutRecords = (api: CoreAPI) =>
  api.state.modules.has(VOTING_MODULE_ID) ? table(api, "turnout") : null;

/** The voter's turnout on a day where it is already decided. */
function decidedTurnout(
  api: CoreAPI,
  voterId: string,
  date: string,
): TurnoutDecision | undefined {
  return decisions.get(api.state)?.get(`${date}|${voterId}`);
}

/**
 * Decide one voter's turnout for a day, once: a named voter from their own
 * record (habit, the carry their past elections left, the campaigns that
 * reached them), a counted voter from theirs (no individual record kept:
 * habit is the record of people like them, which their duty already carries;
 * the campaigns' reach is the town's).
 */
function decideTurnout(
  api: CoreAPI,
  reasons: PollDayReasons,
  atHome: NonVotersRegistered,
): TurnoutDecision {
  const { voter, input, named, record, parts, trait, lean, web, base } =
    reasons;
  const hit = decidedTurnout(api, voter.id, input.date);
  if (hit) return hit;
  const map = decisions.get(api.state) ?? new Map<string, TurnoutDecision>();
  decisions.set(api.state, map);
  // A voter on the rolls turns out at their propensity there (`onTheRolls`),
  // and one not on them (an old address, never registered, after the
  // deadline) only where the state registers people at the polls, at a cost.
  const reg = reasons.registration;
  const webFactor = web ? web.factor : 1;
  const share = atHome(voter, input.date);
  const onRolls = onTheRolls(base, share);
  const atPolls = reg.sameDay
    ? Math.min(
        1,
        propensityOf({
          ...parts,
          cost: parts.cost + campaignParameter("sameDayPollRegistrationCost"),
        }) * webFactor,
      )
    : 0;
  const propensity = reg.share * onRolls + (1 - reg.share) * atPolls;
  // The audit's probe (off in play) sees the propensity with and without the trait term.
  reportOutcome("voting.turnout", voter.id, lean, "probability", (withTerm) =>
    withTerm
      ? propensity
      : Math.min(
          1,
          propensityOf({ ...parts, duty: parts.duty - trait }) *
            (web ? web.factor : 1),
        ),
  );
  let votes = false;
  let registeredAtPolls = 0;
  let turnedAway = 0;
  if (named) {
    const carry = record?.carry ?? openingVoterCarry(voter.id);
    const act = namedTurnout(carry, propensity);
    votes = act.votes;
    // Not on the rolls: where they would have gone to vote, the day keeps
    // that they registered at the polls or were turned away.
    // The player's own day is the player's to act: the engine keeps no
    // poll-day row for a guess about them.
    if (reg.share < 1 && voter.id !== (api.state as CoreState).playerId) {
      const person = api.state.people.get(voter.id)!;
      if (reg.sameDay && votes) {
        registeredAtPolls = 1;
        keepPollDay(api, person, input.date, "registers-at-polls", reg.why);
      } else if (!reg.sameDay && namedTurnout(carry, onRolls).votes) {
        turnedAway = 1;
        keepPollDay(api, person, input.date, "not-on-the-list", reg.why);
      }
    }
    turnoutRecords(api)?.put({
      id: voter.id,
      elections: (record?.elections ?? 0) + 1,
      voted: (record?.voted ?? 0) + (votes ? 1 : 0),
      carry: act.carry,
      lastDate: input.date,
    } as unknown as ModuleRow);
  }
  const decision = {
    ...parts,
    interest: input.interest,
    propensity,
    votes,
    registered: reg.share,
    nonVotersRegistered: share,
    atPolls: named ? registeredAtPolls : (1 - reg.share) * atPolls,
    turnedAway: named
      ? turnedAway
      : reg.sameDay
        ? 0
        : (1 - reg.share) * onRolls,
    ...(web?.recordId && web.links.length
      ? { web: { recordId: web.recordId, links: web.links } }
      : {}),
  };
  map.set(`${input.date}|${voter.id}`, decision);
  return decision;
}

/** Everyone one count asks at once, each decided on what all of them would do. */
function decideTogether(
  api: CoreAPI,
  asked: readonly {
    readonly voter: AskedVoter;
    readonly input: PollDayInput;
  }[],
): readonly TurnoutDecision[] {
  const reasons = asked.map(({ voter, input }) =>
    pollDayReasons(api, voter, input),
  );
  const atHome = nonVotersRegistered(reasons);
  return reasons.map((row) => decideTurnout(api, row, atHome));
}

/**
 * When filing closes: who runs is candidacy's, from people's own records
 * (installed in every world by `openVoting`). A statewide partisan race (no
 * district) still draws each major party's nominee where no one of that side
 * filed, since parties field statewide tickets: a named official, or a person
 * filled in to run for the party (SG-GOV-who-runs-stand-in).
 */
export function fileStandingCandidates(api: CoreAPI, contestId: string): void {
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow;
  // A running mate's office is filled by the governor candidates' tickets.
  if (filledByTickets(api, contest)) return;
  fileNominees(api, contest);
  formTickets(api, contest, "filing");
}

/** A contest's right two-party share: its places' votes-weighted lean, the town's own where none is counted. */
export function contestRightShare(api: CoreAPI, contest: ContestRow): number {
  const { places } = basePlaces(api, contest);
  const votes = places.reduce((s, p) => s + p.votes2024, 0);
  return votes
    ? places.reduce((s, p) => s + p.votes2024 * p.rightShare, 0) / votes
    : (1 + townLean(api)) / 2;
}

/** Each major party's nominee for a statewide partisan race where none of that side filed. */
function fileNominees(api: CoreAPI, contest: ContestRow): void {
  const contestId = contest.id;
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  // Whoever holds the seat when filing closes: an appointee to a vacancy,
  // never a holder who died or moved away.
  const incumbent =
    (servingTermsOnSeat(api, contest.seatId)[0] as unknown as
      TermRow | undefined) ??
    (contest.incumbentTermId
      ? (termById(api, contest.incumbentTermId) as unknown as
          TermRow | undefined)
      : undefined);
  // Each nominee stands where the place's records say filings go, on the
  // same rules any candidate meets, and the filing is announced. A full
  // person who doesn't meet the rules isn't put on the ballot. The party's
  // nomination is made when filing closes, so its filing counts as on time.
  const refused = (
    personId: string,
    party: string,
    skipped: readonly string[],
  ) =>
    checkEligibility(api, personId, contestId, party).filter(
      (c) => !c.met && !skipped.includes(c.rule),
    );
  const put = (personId: string, party: string) => {
    if (ballot(api, contestId).some((f) => f.personId === personId)) return;
    if (
      api.state.people.has(personId) &&
      refused(personId, party, ["filing-deadline"]).length
    )
      return;
    // stopgapId: SG-GOV-who-runs-stand-in
    api.stopgap("SG-GOV-who-runs-stand-in");
    const filing: FilingRow = {
      id: `filing:${contestId}:${personId}`,
      contestId,
      personId,
      filedOn: api.state.date,
      filedWith: filingRulesFor(api, contest, "party").filedWith,
      platform: [],
      party,
      status: "on-ballot",
      how: "party nominee",
    };
    filings.put(filing as unknown as ModuleRow);
    announce(api, filing, contest);
  };
  const partisan =
    incumbent?.party ??
    (
      seatById(api, contest.seatId) as unknown as
        { party?: string | null } | undefined
    )?.party;
  if (
    (contest.level !== "federal" && contest.level !== "state") ||
    contest.district ||
    !partisan
  )
    return;
  // A party stands its nominee only where its chance in the seat covers what
  // standing one costs (`partyFieldsNominee`).
  const right = contestRightShare(api, contest);
  for (const party of [-1, 1].map((side) => partyOnSide(api, side)))
    if (
      partyFieldsNominee(api, partySide(party), right) &&
      !ballot(api, contestId).some(
        (f) => partySide(f.party ?? null) === partySide(party),
      )
    ) {
      const nominee =
        // The party passes over anyone who already stands for another of the
        // body's seats, or whom the rules refuse, for its next choice. A
        // nominee joins the party on being picked, so that rule waits.
        officialCandidate(
          api,
          contest,
          party,
          undefined,
          undefined,
          undefined,
          (id) =>
            !refused(id, party, ["filing-deadline", "party-member"]).length,
        ) ?? officialCandidateId(`nominee:${party}:${contest.id}`);
      // The party's nominee is its member: a person filled in to run for it
      // joins it the day they file.
      const partyHere = api.state.modules.has(PARTIES_MODULE_ID)
        ? partiesHere(api).find((row) => row.name === party)
        : undefined;
      if (partyHere && api.state.people.has(nominee) && !partyTie(api, nominee))
        joinParty(api, nominee, partyHere.id);
      put(nominee, party);
    }
}

/**
 * The party that stands for a side of the scale in the town's state: the
 * largest party on that side in the state's own record (its 2024 ballot or
 * legislature), else the national party of that side (party-sides data).
 */
function partyOnSide(api: CoreAPI, side: number): string {
  const best = partiesHere(api)
    .filter((p) => p.side === side)
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name))[0];
  return best?.name ?? nationalParty(side);
}

/** A named official on the ballot who isn't a full person in the world yet. */
export function officialCandidateId(key: string): string {
  return `official:${key}`;
}

/**
 * The primary, by the state's method. A party primary picks one nominee per
 * party from that party's voters (and independents where the state lets
 * them in); a top-two or top-four primary puts every candidate before every
 * voter and sends the top finishers on. Candidates who don't advance leave
 * the November ballot. Counted from the named voters, the sample of the
 * party's electorate the world names.
 */
export function holdPrimary(
  api: CoreAPI,
  contestId: string,
): {
  /** Every candidate's votes, named, counted and wider electorate together. */
  readonly votes: Readonly<Record<string, number>>;
  /** The named voters' share of them. */
  readonly namedVotes: number;
} {
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow;
  // A running mate's office is nominated with its governor's ticket.
  if (filledByTickets(api, contest)) return { votes: {}, namedVotes: 0 };
  // A district that elects several members holds one primary for them all
  // (`atLargeGroup`), counted once as its first seat's contest.
  if (atLargeGroup(api, contest)[0]!.id !== contest.id)
    return { votes: {}, namedVotes: 0 };
  const counted = countPrimary(api, contest);
  formTickets(api, contest, "primary");
  return counted;
}

function countPrimary(
  api: CoreAPI,
  contest: ContestRow,
): {
  readonly votes: Readonly<Record<string, number>>;
  readonly namedVotes: number;
} {
  const contestId = contest.id;
  // A district that elects several members: one primary, one field, each
  // party nominating as many as the district has seats (`atLargeGroup`).
  const group = atLargeGroup(api, contest);
  const seats = group.length;
  if (seats > 1) api.stopgap("SG-GOV-seat-designation-block");
  const filings = group.flatMap((row) => ballot(api, row.id));
  const parties = partiesHere(api);
  const method = parties[0]?.nominationMethod ?? "party-primary";
  const access = parties[0]?.voterAccess ?? "";
  const date = api.state.date;
  // One trip to the polls covers the whole ballot: a local race on it counts.
  const localDay = localOnBallot(api, date);
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  const lean0 = townLean(api);
  const named = [...api.state.people.values()]
    .filter(
      (p) =>
        p.alive &&
        p.placeId === townPlaceId &&
        ageOn(p, date) >= adultAge &&
        !barredFromVoting(api, p.id),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const counted = countedVoters(api).filter(
    (v) => v.placeId === townPlaceId && ageOn(v, date) >= adultAge,
  );
  // Who identifies with a party: the firmest leans in town, at the real
  // identifier share (the same rule the parties engine ties named people by).
  const leanOf = new Map<string, number>(
    [...named, ...counted].map((v) => [
      v.id,
      personLean(api.state.people, v, lean0),
    ]),
  );
  const firm = [...leanOf.values()].map(Math.abs).sort((a, b) => b - a);
  const cut =
    firm[
      Math.max(
        0,
        Math.round(firm.length * campaignParameter("partyIdentifierShare")) - 1,
      )
    ] ?? 0;
  const extraCost = campaignParameter("primaryTurnoutCost");
  const votes: Record<string, number> = {};
  let namedVotes = 0;
  // The ballots cast in the field being counted, and in every field.
  let fieldBallots = 0;
  let ballots = 0;
  // The town's own part of them all.
  const townVotes: Record<string, number> = {};
  let townBallots = 0;
  // The wider electorate sees the field as the town's counted voters do: the
  // candidates' public standing, the incumbent's name and record, and their
  // places on the ballot (CTO, Oct 14: a race is never left blank by most
  // voters for want of a platform to tell candidates apart).
  const primaryField = (field: readonly FilingRow[]) =>
    countedField(api, contest, field);
  // The town's part of one field: its named and counted voters, asked
  // together so each is decided on what all of them would do.
  const countTown = (
    field: readonly FilingRow[],
    namedWho: readonly PersonState[],
    countedWho: readonly CountedVoter[],
  ) => {
    const candidates = new Set(field.map((f) => f.personId));
    fieldBallots = 0;
    // The player's ballot is the player's own (`castBallot`): counted only
    // where they chose a candidate in this field.
    const playerId = (api.state as CoreState).playerId;
    for (const voter of namedWho)
      if (voter.id === playerId) {
        let marked = false;
        for (const row of group) {
          const chosen = (
            table(api, "chosen").get(`${row.id}|${voter.id}`) as unknown as
              { candidateId: string | null } | undefined
          )?.candidateId;
          if (chosen && field.some((f) => f.personId === chosen)) {
            votes[chosen] = (votes[chosen] ?? 0) + 1;
            namedVotes += 1;
            marked = true;
          }
        }
        if (marked) fieldBallots += 1;
      }
    // Named voters: what reached them, as on election day.
    const people = namedWho
      .filter((voter) => voter.id !== playerId)
      .map((voter) => {
        const { appeal } = appealFor(api, voter, contest, field);
        const input: PollDayInput = {
          date,
          interest: interestOf(appeal),
          extraCost,
          contacts: contactsOf(api, voter.id, candidates),
          local: localDay,
          pledged: heldPledge(appeal),
        };
        return { voter, input, appeal };
      });
    // The same view of the field the town's named voters have.
    const entries = countedField(api, contest, field);
    const reached = townContacts(api, date, candidates);
    // How a record's people divide in this race, read once for the count.
    const shares = countedShareRule(entries);
    const records = countedWho.map((voter, form) => {
      const lean = leanOf.get(voter.id)!;
      const trust = trustWeight(api, lean);
      const profile = countedStanceProfile(api, voter);
      const where = {
        inTown: true,
        local: true,
        incumbentLean: incumbentLeanOf(api, voter),
        trust,
        // The town's people hold each form of a rotated ballot in turn.
        ballotForm: form,
        profile,
        warmths: countedWarmths(api, voter, entries),
        endorsed: countedEndorsed(lean, entries, profile),
        divides: true,
      };
      const pledges = countedPledges(api, voter.id, trust, contest.id, entries);
      const appeal = countedAppeal(lean, entries, { ...where, pledges });
      const input: PollDayInput = {
        date,
        interest: interestOf(appeal),
        extraCost,
        contacts: reached,
        pledged: heldPledge(appeal) / Math.max(1, voter.weight),
        recordedWeeklyMinutes: voter.weeklyMinutes,
        local: localDay,
      };
      return { voter, input, appeal, pledges, lean, where };
    });
    const decided = decideTogether(api, [...people, ...records]);
    people.forEach(({ voter, appeal }, i) => {
      if (!decided[i]!.votes) return;
      fieldBallots += 1;
      const choice = candidates.has(voter.id)
        ? voter.id
        : countedChoice(appeal);
      if (choice) {
        votes[choice] = (votes[choice] ?? 0) + 1;
        namedVotes += 1;
      }
    });
    const countedVotes: Record<string, number> = {};
    let countedBallots = 0;
    records.forEach(({ voter, appeal, pledges, lean, where }, i) => {
      // Each counted voter stands for the town's people like them: their
      // vote counts at the share of them who turn out. A record stands for
      // `weight` real voters like it, who divide by the race's rule (one
      // model, two tiers).
      const { propensity } = decided[people.length + i]!;
      const division = countedDivision(
        appeal,
        pledges,
        voter.weight,
        () => countedAppeal(lean, entries, where),
        shares,
      );
      countedBallots += propensity * voter.weight;
      for (const [backed, weight] of Object.entries(division.votes))
        countedVotes[backed] =
          (countedVotes[backed] ?? 0) + propensity * weight;
    });
    const whole = wholeVotes(
      countedVotes,
      countedBallots,
      seats,
      `The town's part of the primary for ${contestId}`,
    );
    fieldBallots += whole.ballots;
    for (const [id, n] of Object.entries(whole.votes))
      votes[id] = (votes[id] ?? 0) + n;
    townBallots += fieldBallots;
    for (const id of candidates) townVotes[id] = votes[id] ?? 0;
  };
  // The primary's wider electorate (the rest of the town, county, district
  // or state) on the same engine: its places' party identifiers (and others
  // where the primary is open) at primary turnout.
  const townEligible = {
    named: named.length,
    counted: counted.reduce((n, v) => n + v.weight, 0),
  };
  const addWider = (field: readonly FilingRow[], side: number | null) => {
    const places = racePlaces(api, contest, filings, townEligible);
    if (!places.length) return;
    const wider = countPlaces(
      electorateSample(api, date, extraCost),
      places,
      primaryField(field),
      {
        side,
        cut,
        open: side === null || /open|unaffiliated|independ/i.test(access),
      },
    );
    fieldBallots += wider.cast;
    for (const [id, n] of Object.entries(wider.votes))
      votes[id] = (votes[id] ?? 0) + n;
    const rest = townRestOf(api, wider.places);
    townBallots += rest?.cast ?? 0;
    for (const [id, n] of Object.entries(rest?.votes ?? {}))
      townVotes[id] = (townVotes[id] ?? 0) + n;
  };
  const requireFieldCounted = (field: readonly FilingRow[]) => {
    ballots += fieldBallots;
    requireVotesWithinBallots(
      Object.fromEntries(
        field.map((f) => [f.personId, votes[f.personId] ?? 0]),
      ),
      fieldBallots,
      seats,
      `The primary for ${contestId}`,
    );
  };
  // Who the primary puts out, named on its record so each hears it.
  const out: string[] = [];
  const lose = (filing: FilingRow) => {
    out.push(filing.personId);
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .put({ ...filing, status: "withdrawn" } as unknown as ModuleRow);
  };
  const advancing =
    (method === "top-two" ? 2 : method === "top-four" ? 4 : 0) * seats;
  if (advancing) {
    countTown(filings, named, counted);
    addWider(filings, null);
    requireFieldCounted(filings);
    filings
      .slice()
      .sort(
        (a, b) =>
          (votes[b.personId] ?? 0) - (votes[a.personId] ?? 0) ||
          a.personId.localeCompare(b.personId),
      )
      .slice(advancing)
      .forEach(lose);
  } else {
    const byParty = new Map<string, FilingRow[]>();
    for (const f of filings)
      if (f.party) byParty.set(f.party, [...(byParty.get(f.party) ?? []), f]);
    for (const [party, field] of byParty) {
      // A party's one name is counted like any other field: the nominee
      // stands unopposed with the votes that came out for them.
      const open = /open|unaffiliated|independ/i.test(access);
      const side = partySide(party);
      countTown(
        field,
        named.filter((v) => {
          const tie = partyTie(api, v.id);
          return (
            (tie?.partyId?.endsWith(slug(party)) ?? false) ||
            (open && tie?.tie !== "party")
          );
        }),
        counted.filter((v) => {
          const lean = leanOf.get(v.id) ?? 0;
          const identifies = Math.abs(lean) >= cut && lean !== 0;
          return (
            (identifies && side !== 0 && Math.sign(lean) === side) ||
            (open && !identifies)
          );
        }),
      );
      addWider(field, side);
      requireFieldCounted(field);
      const ranked = field
        .slice()
        .sort(
          (a, b) =>
            (votes[b.personId] ?? 0) - (votes[a.personId] ?? 0) ||
            a.personId.localeCompare(b.personId),
        );
      // An exact tie at the cut eliminates no one (the law's tie rule is
      // applied by the officials, not modeled yet); a party with no more names
      // than seats has no one to eliminate. The party nominates one per seat.
      if (
        ranked.length <= seats ||
        (votes[ranked[seats - 1]!.personId] ?? 0) ===
          (votes[ranked[seats]!.personId] ?? 0)
      )
        continue;
      ranked.slice(seats).forEach(lose);
    }
  }
  const kept: PrimaryRow = {
    id: `primary:${contestId}`,
    contestId,
    date,
    count: { votes, ballots },
    town: { votes: townVotes, ballots: townBallots },
  };
  table(api, "primaries").put(kept as unknown as ModuleRow);
  api.emit({
    id: `primary-result:${contestId}`,
    date,
    kind: "primary-result",
    personIds: filings
      .map((f) => winningPersonId(api, f.personId))
      .filter((id) => api.state.people.has(id)),
    placeId: townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `Primary count of ${contestId}`,
      asOf: date,
    },
    publicRecord: true,
    news: true,
    facts: {
      contestId,
      office: contest.title,
      method,
      // The primary's own day: a race closed before the record began holds a
      // past primary on its first day (`closeAtOpening`).
      ...(contest.primaryDate ? { primaryDate: contest.primaryDate } : {}),
      votes: JSON.stringify(votes),
      namedVotes: String(namedVotes),
      outIds: JSON.stringify(
        out
          .map((id) => winningPersonId(api, id))
          .filter((id) => api.state.people.has(id))
          .sort(),
      ),
    },
  });
  return { votes, namedVotes };
}

/**
 * Whether each voter goes to the polls today for a question on the ballot (a
 * measure, a recall), on the one turnout rule: what is at stake for them in
 * it (the gap between their choices), their own record and what voting costs
 * them. A voter who already went today for a race keeps that trip. The voters
 * are asked together, in order.
 */
export function turnoutsOn(
  api: CoreAPI,
  asked: readonly {
    readonly voter: AskedVoter;
    readonly appeal: Readonly<Record<string, { readonly total: number }>>;
  }[],
  /** Whether the question is a local one (a recall of a town seat), which the web's local-turnout links move. */
  local = false,
): readonly TurnoutDecision[] {
  const date = api.state.date;
  const extraCost = cycleTurnout(date).cost;
  return decideTogether(
    api,
    asked.map(({ voter, appeal }) => ({
      voter,
      input: {
        date,
        interest: interestOf(appeal),
        extraCost,
        contacts: 0,
        local,
      },
    })),
  );
}

/** A voter's turnout as their ballot keeps it. */
function turnoutRecord(t: TurnoutDecision): TurnoutReasonsRecord {
  return {
    duty: t.duty,
    interest: t.interest,
    cost: t.cost,
    stakes: t.stakes,
    reach: t.reach,
    habit: t.habit,
    propensity: t.propensity,
    ...(t.registered === 1
      ? { nonVotersRegistered: t.nonVotersRegistered }
      : {}),
    ...(t.pledge ? { pledge: t.pledge } : {}),
    ...(t.web ? { web: t.web } : {}),
  };
}

/** A voter who cast their own ballot by hand voted: their record says so. */
function recordChosenVote(api: CoreAPI, voterId: string): void {
  const records = table(api, "turnout");
  const row = records.get(voterId) as unknown as TurnoutRecordRow | undefined;
  if (row)
    records.put({ ...row, voted: row.voted + 1 } as unknown as ModuleRow);
}

/** The contests on the ballot on a date, with their fields, read once a day. */
/**
 * Whether the day's ballot carries a local race with candidates, a primary
 * or a general: a voter decides once a day whether to go, and one trip to the
 * polls covers the whole ballot, so a local race anywhere on it lets the web's
 * local-turnout links move them. Read once a day.
 */
function localOnBallot(api: CoreAPI, date: string): boolean {
  const key = `${api.state.date}|${date}`;
  const hit = localBallotByDay.get(api.state);
  if (hit?.key === key) return hit.local;
  const local = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  ).some(
    (c) =>
      (c.electionDate === date || c.primaryDate === date) &&
      isLocalFamily(c.family) &&
      ballot(api, c.id).length > 0,
  );
  localBallotByDay.set(api.state, { key, local });
  return local;
}
const localBallotByDay = new WeakMap<object, { key: string; local: boolean }>();

function contestsOn(
  api: CoreAPI,
  date: string,
): readonly {
  readonly contest: ContestRow;
  readonly field: readonly FilingRow[];
}[] {
  const byKey = ballotsByDay.get(api.state) ?? new Map();
  ballotsByDay.set(api.state, byKey);
  const key = `${api.state.date}|${date}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const races = contestsOnDate(api, date)
    .map((contest) => ({ contest, field: ballot(api, contest.id) }))
    .filter((race) => race.field.length > 0);
  byKey.clear();
  byKey.set(key, races);
  return races;
}
const ballotsByDay = new WeakMap<
  object,
  Map<
    string,
    readonly {
      readonly contest: ContestRow;
      readonly field: readonly FilingRow[];
    }[]
  >
>();

/** How many times the campaigns of a day's candidates reached a named voter. */
function contactsOf(
  api: CoreAPI,
  voterId: string,
  candidateIds: ReadonlySet<string>,
): number {
  if (!api.state.modules.has(CAMPAIGNS_MODULE_ID)) return 0;
  // Each impression carries its running count of contacts (every cause adds one).
  let n = 0;
  for (const row of api
    .moduleState(CAMPAIGNS_MODULE_ID)
    .table("impressions")
    .query("byVoter", [voterId]) as unknown as {
    candidateId: string;
    causes: number;
  }[])
    if (candidateIds.has(row.candidateId)) n += row.causes;
  return n;
}

/**
 * The campaigns' reach in town on a day's races: the contacts the town's
 * named adults received, per adult. A counted resident stands for the
 * town's people like them, reached as the town was.
 */
function townContacts(
  api: CoreAPI,
  date: string,
  candidateIds: ReadonlySet<string>,
): number {
  const key = `${api.state.date}|${date}`;
  const held = townReach.get(api.state);
  if (held?.key === key) return held.contacts;
  const adults = townAdults(api);
  let n = 0;
  for (const p of adults) n += contactsOf(api, p.id, candidateIds);
  const contacts = adults.length ? n / adults.length : 0;
  townReach.set(api.state, { key, contacts });
  return contacts;
}
const townReach = new WeakMap<object, { key: string; contacts: number }>();

/**
 * Whether a voter goes to the polls on an election day: once for the whole
 * ballot, by how much the day's races matter to them (a voter who turns out
 * for governor also sees the county races; with no preference in one, they
 * leave it blank), how often the campaigns reached them, their own record and
 * what voting costs them that day.
 */
/**
 * A voter's reasons to tell the exit pollster how they voted, before
 * temperament: a base reluctance to stop for a stranger's questionnaire, more
 * readiness the more closely they follow politics (engaged people are the
 * ones surveys over-reach, Pew Research Center 2017) and the more the day's
 * races mattered to them (their own gap between the candidates).
 */
function pollsterCase(
  api: CoreAPI,
  voter: {
    readonly id: string;
    readonly birthDate?: string;
    readonly placeId?: string;
  },
  interest: number,
): {
  readonly case: number;
  readonly engagement: number;
  readonly interest: number;
} {
  const engagement =
    engagementOf(api.state as CoreState, voter) ?? NATIONAL_ENGAGEMENT;
  return {
    case:
      electionsParameter("exitPollBase") +
      electionsParameter("exitPollEngagementWeight") *
        (engagement - NATIONAL_ENGAGEMENT) +
      electionsParameter("exitPollInterestWeight") * interest,
    engagement,
    interest,
  };
}

function atThePolls(
  api: CoreAPI,
  voter: AskedVoter,
  date: string,
  cycleCost: number,
): TurnoutDecision {
  const hit = decidedTurnout(api, voter.id, date);
  if (hit) return hit;
  const day = pollDay(api, date, cycleCost);
  return decideTurnout(
    api,
    day.reasons.get(voter.id) ??
      pollDayReasons(api, voter, pollDayInput(api, voter, date, cycleCost)),
    day.atHome,
  );
}

/**
 * The whole town's reasons on an election day, read once before any one of
 * them is decided, whichever race or ward is counted first.
 */
function pollDay(
  api: CoreAPI,
  date: string,
  cycleCost: number,
): {
  readonly reasons: ReadonlyMap<string, PollDayReasons>;
  readonly atHome: NonVotersRegistered;
} {
  const held = pollDays.get(api.state);
  if (held?.date === date) return held;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  const reasons = new Map<string, PollDayReasons>();
  for (const voter of [
    ...townAdults(api),
    ...countedVoters(api).filter(
      (v) => v.placeId === townPlaceId && ageOn(v, date) >= adultAge,
    ),
  ])
    reasons.set(
      voter.id,
      pollDayReasons(api, voter, pollDayInput(api, voter, date, cycleCost)),
    );
  const day = { date, reasons, atHome: nonVotersRegistered(reasons.values()) };
  pollDays.set(api.state, day);
  return day;
}
const pollDays = new WeakMap<
  object,
  {
    readonly date: string;
    readonly reasons: ReadonlyMap<string, PollDayReasons>;
    readonly atHome: NonVotersRegistered;
  }
>();

/** What an election day puts to one voter, over every race on their ballot. */
function pollDayInput(
  api: CoreAPI,
  voter: AskedVoter & { readonly weeklyMinutes?: number },
  date: string,
  cycleCost: number,
): PollDayInput {
  const named = api.state.people.get(voter.id);
  const races = contestsOn(api, date);
  const candidates = new Set(
    races.flatMap((race) => race.field.map((f) => f.personId)),
  );
  let interest = 0;
  // Their door "yes" to a candidate on the day's ballot is also their word
  // that they will vote, as far as it holds (the pledge part of the appeal).
  let pledged = 0;
  if (named)
    for (const race of races) {
      const { appeal } = appealFor(api, named, race.contest, race.field);
      interest = Math.max(interest, interestOf(appeal));
      pledged = Math.max(pledged, heldPledge(appeal));
    }
  else {
    const lean = personLean(api.state.people, voter, townLean(api));
    const incumbentLean = incumbentLeanOf(api, voter);
    for (const race of races) {
      const appeal = countedAppeal(
        lean,
        countedField(api, race.contest, race.field),
        {
          inTown: true,
          local: true,
          incumbentLean,
          warmths: countedWarmths(
            api,
            voter,
            countedField(api, race.contest, race.field),
          ),
          endorsed: countedEndorsed(
            lean,
            countedField(api, race.contest, race.field),
            null,
          ),
          pledges: countedPledges(
            api,
            voter.id,
            1,
            race.contest.id,
            countedField(api, race.contest, race.field),
          ),
          divides: true,
        },
      );
      interest = Math.max(interest, interestOf(appeal));
      // A door reached one of the households a counted record stands for:
      // its word to vote moves that share of the record (one model, two tiers).
      const weight = (voter as { readonly weight?: number }).weight ?? 1;
      pledged = Math.max(pledged, heldPledge(appeal) / Math.max(1, weight));
    }
  }
  return {
    date,
    interest,
    extraCost: cycleCost,
    contacts: named
      ? contactsOf(api, voter.id, candidates)
      : townContacts(api, date, candidates),
    ...(voter.weeklyMinutes === undefined
      ? {}
      : { recordedWeeklyMinutes: voter.weeklyMinutes }),
    // One trip to the polls covers the whole ballot: a local race on it counts.
    local: localOnBallot(api, date),
    pledged,
  };
}

/** How far a voter's door "yes" in one race still holds, 0 to 1, read from the pledge part of their appeal. */
function heldPledge(
  appeal: Readonly<Record<string, { readonly pledge?: number }>>,
): number {
  const weight = campaignParameter("doorPledgeWeight");
  let held = 0;
  for (const a of Object.values(appeal))
    held = Math.max(held, weight > 0 ? (a.pledge ?? 0) / weight : 0);
  return Math.min(1, held);
}

/** A second election between the tied candidates, a tunable number of weeks on. */
export function secondElection(
  api: CoreAPI,
  contest: ContestRow,
  tied: readonly string[],
): void {
  const date = new Date(
    Date.parse(`${api.state.date}T00:00:00Z`) +
      campaignParameter("tieElectionDays") * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  const next: ContestRow = {
    ...contest,
    id: `${contest.id}:second`,
    electionDate: date,
    primaryDate: null,
    filingDeadline: api.state.date,
  };
  api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .put(next as unknown as ModuleRow);
  for (const f of ballot(api, contest.id).filter((f) =>
    tied.includes(f.personId),
  ))
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("filings")
      .put({
        ...f,
        id: `${f.id}:second`,
        contestId: next.id,
      } as unknown as ModuleRow);
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `election:${next.id}`,
    date,
    kind: "election-day",
    source: {
      tag: "ESTIMATED",
      citation: "second election after a tie",
      asOf: api.state.date,
      estimatedFrom: "tieElectionDays",
    },
    sourceRecordIds: [next.id],
  });
}

/** Where a precinct's voters cast their ballots on election day, and who works it. */
export interface PollingPlaceRow {
  readonly id: string;
  readonly placeId: string;
  /** The precinct, numbered from 1 in the order of the town's households. */
  readonly precinct: number;
  readonly precincts: number;
  /** The building: the town government's own, where the records hold one. */
  readonly buildingId: string | null;
  readonly kind: "government-building" | "unread";
  /** Who works the polls on the day asked (read, never stored). */
  readonly pollWorkers: {
    readonly date: string;
    readonly ids: readonly string[];
  } | null;
  readonly source: string;
}

const PLACES_SOURCE =
  "EAC 2022 EAVS Data Brief (United States): 203,660,564 active registered voters, 94,793 voting locations and 645,219 poll workers";

/**
 * The town's polling places, one per precinct: as many as its registered
 * voters need at the national count of voters per voting location, each in
 * the town government's building where the records hold one.
 */
/** The classification a town's own government is recorded under. */
const MUNICIPAL_GOVERNMENT = "service:municipal-government";

export function pollingPlaces(api: CoreAPI): readonly PollingPlaceRow[] {
  const rows = table(api, "pollingPlaces");
  if (rows.size)
    return (rows.rows() as unknown as PollingPlaceRow[])
      .slice()
      .sort((a, b) => a.precinct - b.precinct);
  const { townPlaceId } = town(api);
  const voters =
    (townAdults(api).length + countedAdultsToday(api)) * countedScale(api);
  const precincts = Math.max(
    1,
    Math.ceil(voters / electionsParameter("votersPerVotingLocation")),
  );
  const core = api.state as CoreState;
  // The town's own government, recorded as the disasters engine and the law
  // reach read it; a place with none on record has no building yet.
  const building =
    [...core.organizations.values()]
      .filter(
        (o) =>
          o.placeId === townPlaceId &&
          o.classification === MUNICIPAL_GOVERNMENT,
      )
      .map((o) => o.id)
      .sort()[0] ?? null;
  if (!building) {
    // stopgapId: SG-GOV-polling-place-kind
    api.stopgap("SG-GOV-polling-place-kind");
  }
  const out: PollingPlaceRow[] = [];
  for (let precinct = 1; precinct <= precincts; precinct += 1) {
    const row: PollingPlaceRow = {
      id: `polling-place:${townPlaceId}:${precinct}`,
      placeId: townPlaceId,
      precinct,
      precincts,
      buildingId: building,
      kind: building ? "government-building" : "unread",
      pollWorkers: null,
      source: PLACES_SOURCE,
    };
    rows.put(row as unknown as ModuleRow);
    out.push(row);
  }
  return out;
}

/**
 * The precinct a household votes in, assigned once and kept: the precinct
 * with the fewest households when the household first votes here (ties to the
 * lowest number), and changed only by a move on record (its home's start day
 * changes). Other households coming and going never move it.
 */
function precinctOfHousehold(
  api: CoreAPI,
  householdId: string,
  precincts: number,
): number {
  const rows = table(api, "householdPrecincts");
  const dwelt = dwellingMovedIn(api, householdId) ?? "";
  const held = rows.get(`household-precinct:${householdId}`) as unknown as
    { precinct: number; movedIn: string } | undefined;
  if (held && held.movedIn === dwelt && held.precinct <= precincts)
    return held.precinct;
  const fill = precinctFill(api, precincts);
  let precinct = 1;
  for (let i = 2; i <= precincts; i += 1)
    if (fill[i - 1]! < fill[precinct - 1]!) precinct = i;
  if (held && held.precinct <= precincts) fill[held.precinct - 1]! -= 1;
  fill[precinct - 1]! += 1;
  rows.put({
    id: `household-precinct:${householdId}`,
    householdId,
    precinct,
    movedIn: dwelt,
    since: api.state.date,
  } as unknown as ModuleRow);
  return precinct;
}

/** How many households each precinct holds, read from the kept assignments once and then kept in step. */
function precinctFill(api: CoreAPI, precincts: number): number[] {
  const held = precinctFills.get(api.state);
  if (held && held.length === precincts) return held;
  const fill = new Array<number>(precincts).fill(0);
  for (const row of table(api, "householdPrecincts").rows() as unknown as {
    precinct: number;
  }[])
    if (row.precinct <= precincts) fill[row.precinct - 1]! += 1;
  precinctFills.set(api.state, fill);
  return fill;
}
const precinctFills = new WeakMap<object, number[]>();

/**
 * How many wards a council contest's seat is one of: the seats its office
 * elects by part of town. 0 for an at-large seat or any other office.
 */
function wardsOf(api: CoreAPI, contest: ContestRow): number {
  if (contest.family !== "municipalOffice" || contest.district === null)
    return 0;
  return (officeSeats(api, contest.officeId) as unknown as SeatInput[]).filter(
    (s) => s.district !== null,
  ).length;
}

/**
 * Whether a named voter's household is in the ward a contest's seat
 * represents. Wards are drawn to near equal population: the town's
 * households in their recorded order are cut where each ward has its share
 * of the town's adults, a household falling in the ward its middle adult
 * does. The town has no street map, so no ward has a boundary
 * (SG-GOV-ward-map).
 */
function inWard(
  api: CoreAPI,
  voter: Readonly<PersonState>,
  wards: number,
  ward: number,
): boolean {
  const home = (voter as { householdId?: string }).householdId ?? voter.id;
  const memo = wardMemo.get(api.state);
  const map =
    memo?.date === api.state.date && memo.wards === wards
      ? memo.map
      : wardMap(api, wards);
  return (map.get(home) ?? 1) === ward;
}

/**
 * The ward a contest's seat represents and the ward a would-be candidate's
 * household lives in; null for an at-large seat, or for a person whose
 * household the town's wards do not place.
 */
function candidateInWard(
  api: CoreAPI,
  contest: ContestRow,
  person: Readonly<PersonState>,
): { readonly seatWard: number; readonly homeWard: number } | null {
  const wards = wardsOf(api, contest);
  if (!wards) return null;
  const home = (person as { householdId?: string }).householdId ?? person.id;
  const memo = wardMemo.get(api.state);
  const map =
    memo?.date === api.state.date && memo.wards === wards
      ? memo.map
      : wardMap(api, wards);
  const ward = map.get(home);
  return ward === undefined
    ? null
    : { seatWard: Number(contest.district), homeWard: ward };
}

/** Every town household's ward, once a day. */
function wardMap(api: CoreAPI, wards: number): Map<string, number> {
  const adults = new Map<string, number>();
  for (const p of townAdults(api)) {
    const home = (p as { householdId?: string }).householdId ?? p.id;
    adults.set(home, (adults.get(home) ?? 0) + 1);
  }
  const total = [...adults.values()].reduce((a, b) => a + b, 0);
  const map = new Map<string, number>();
  let before = 0;
  for (const home of [...adults.keys()].sort()) {
    const n = adults.get(home)!;
    map.set(
      home,
      Math.min(
        wards - 1,
        Math.floor(((before + n / 2) * wards) / Math.max(1, total)),
      ) + 1,
    );
    before += n;
  }
  wardMemo.set(api.state, { date: api.state.date, wards, map });
  recordRedistricting(api, wards);
  return map;
}
const wardMemo = new WeakMap<
  object,
  { date: string; wards: number; map: Map<string, number> }
>();

/** A named voter's precinct, from 0: which form of a rotated ballot they hold. */
function precinctIndexOf(api: CoreAPI, voter: Readonly<PersonState>): number {
  const precincts = pollingPlaces(api).length;
  if (!precincts) return 0;
  const home = (voter as { householdId?: string }).householdId ?? voter.id;
  return precinctOfHousehold(api, home, precincts) - 1;
}

/**
 * A voter's polling place on an election day, with who works it that day
 * (a reading of the records; nothing is written):
 * the precinct's named adults who rank first by their own sense of duty, how
 * closely they follow politics and the hours their work leaves free that
 * day, as many as the national count of poll workers per voting location.
 * Null for someone who doesn't live in town.
 */
export function pollingPlaceOf(
  api: CoreAPI,
  personId: string,
  date: string,
): PollingPlaceRow | null {
  const person = api.state.people.get(personId);
  const { townPlaceId } = town(api);
  if (!person || person.placeId !== townPlaceId) return null;
  const places = pollingPlaces(api);
  if (!places.length) return null;
  const home = (person as { householdId?: string }).householdId ?? person.id;
  const place = places[precinctOfHousehold(api, home, places.length) - 1]!;
  const precinctOf = new Map<string, number>();
  const ranked = townAdults(api)
    .filter((p) => {
      const h = (p as { householdId?: string }).householdId ?? p.id;
      if (!precinctOf.has(h))
        precinctOf.set(h, precinctOfHousehold(api, h, places.length));
      return (
        precinctOf.get(h) === place.precinct && !barredFromVoting(api, p.id)
      );
    })
    .map((p) => {
      const { duty, cost } = turnoutReasons(api, p, undefined, 0);
      return { id: p.id, score: duty - cost };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, Math.round(electionsParameter("pollWorkersPerVotingLocation")));
  // Read only: who works it is the reading of the records on the day asked.
  return { ...place, pollWorkers: { date, ids: ranked.map((r) => r.id) } };
}

// --- voter registration ----------------------------------------------------

/** What the registration records need from this engine (`electorate-registration.ts`). */
function registrationDeps(api: CoreAPI): RegistrationDeps {
  return {
    api,
    table: (name) => table(api, name),
    adults: () => townAdults(api),
    dutyOf: (person) => turnoutReasons(api, person, undefined, 0, true).duty,
    usps: town(api).stateKey.slice(3),
    automatic: () => automaticRegistrationInForce(api),
  };
}

/** The opening roll's people, for the part of each age band that keeps off the rolls. */
function registrationRoll(api: CoreAPI): readonly RollEntry[] {
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  const automatic = automaticRegistrationInForce(api);
  const deadlineDays = campaignParameter("registrationDeadlineDays");
  const { townPlaceId } = town(api);
  const named = townAdults(api).map((person): RollEntry => {
    const { anchor, grown } = waitAnchor(api, person);
    const age = ageOn(person, date);
    return {
      age,
      weight: 1,
      inputs: {
        duty: turnoutReasons(api, person, undefined, 0, true).duty,
        yearsInPlace: Math.floor(daysSince(anchor, date) / 365),
        yearsAdult: Math.floor(daysSince(grown, date) / 365),
        moveRate: 0,
        automatic,
        deadlineDays,
      },
    };
  });
  const scale = countedScale(api);
  const counted = countedVoters(api)
    .filter((v) => v.placeId === townPlaceId && ageOn(v, date) >= adultAge)
    .map((v): RollEntry => {
      const age = ageOn(v, date);
      return {
        age,
        weight: v.weight * scale,
        inputs: {
          duty: turnoutReasons(api, v, v.weeklyMinutes, 0, true).duty,
          yearsInPlace: v.yearsInPlace,
          yearsAdult: age - adultAge,
          moveRate:
            departureRateFor(townPlaceId, age) +
            withinCountyRateFor(townPlaceId, age),
          automatic,
          deadlineDays,
        },
      };
    });
  return [...named, ...counted];
}

/** The registration records, found at the opening and brought up to the day. */
function registrations(api: CoreAPI): RegistrationDeps {
  const deps = registrationDeps(api);
  ensureKeptOff(deps, () => registrationRoll(api));
  reviewRegistrations(deps);
  assignPrecincts(api);
  return deps;
}

/** Every household that votes here has its precinct, assigned the day it is first seen (so a reading writes nothing). */
function assignPrecincts(api: CoreAPI): void {
  if (assigned.get(api.state) === api.state.date) return;
  assigned.set(api.state, api.state.date);
  const precincts = pollingPlaces(api).length;
  if (!precincts) return;
  for (const home of new Set(townAdults(api).map((p) => p.householdId)))
    precinctOfHousehold(api, home, precincts);
}
const assigned = new WeakMap<object, string>();

/**
 * The registration records brought up to today (a review of who moved and
 * who finished registering), for the engines and tests that read them.
 */
export function reviewVoterRegistrations(api: CoreAPI): RegistrationDeps {
  return registrations(api);
}

/**
 * The share of the town's adult citizens on the rolls today: a named person
 * by their record, a counted record by the same rule at its weight.
 */
export function registeredShareOfRoll(api: CoreAPI): number {
  registrations(api);
  const date = api.state.date;
  const counted = new Map(countedVoters(api).map((c) => [c.id, c]));
  let people = 0,
    registered = 0;
  for (const v of electorateRoll(api)) {
    const voter = api.state.people.get(v.id) ?? counted.get(v.id)!;
    const { duty } = turnoutReasons(api, voter, v.weeklyMinutes, 0, true);
    const reading = registrationReading(api, voter, date, duty);
    people += v.count;
    registered += v.count * reading.share;
  }
  return people ? registered / people : 0;
}

const REGISTRATION_REVIEW = "registration-review";

/** Books the next month's review of who has registered or moved, on its first day. */
function scheduleRegistrationReview(api: CoreAPI): void {
  const date = addDays(makeIsoDate(api.state.date), 30);
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `${REGISTRATION_REVIEW}:${date}`,
    date,
    kind: REGISTRATION_REVIEW,
    source: {
      tag: "ESTIMATED",
      citation:
        "Each month the voting engine sees who moved and who finished registering (registrationLagMedianDays).",
      asOf: api.state.date,
      estimatedFrom: "src/core2/data/campaigns/parameters.json",
    },
    sourceRecordIds: ["registration-base"],
  });
}

/** What an election day found about one voter's registration, as the turnout rule reads it. */
interface RegistrationReading {
  /** The share of the voter's people who are on the rolls in time: 1 or 0 for a named person. */
  readonly share: number;
  /** Why a named person is not on the rolls. */
  readonly why: "on" | "old-address" | "not-registered" | "after-deadline";
  /** The survey's registered share of citizens like them (the turnout calibration's), 0 to 1. */
  readonly surveyShare: number;
  /** The share of those same citizens who voted in the survey's election, 0 to 1. */
  readonly surveyVoted: number;
  readonly sameDay: boolean;
}

/** One voter's registration on a day: the record for a named person, the same rule's share for a counted record. */
function registrationReading(
  api: CoreAPI,
  voter: Readonly<Pick<PersonState, "id" | "traits">>,
  date: string,
  duty: number,
): RegistrationReading {
  const deps = registrations(api);
  const sameDay = sameDayRegistrationInForce(api);
  const deadlineDays = sameDay
    ? 0
    : campaignParameter("registrationDeadlineDays");
  const person = api.state.people.get(voter.id);
  const birthDate =
    (voter as { birthDate?: string }).birthDate ?? person?.birthDate;
  const age = birthDate ? ageOn({ birthDate }, date) : 40;
  const usps = deps.usps;
  // Both shares come from one row of the survey.
  const surveyShare = cpsRegistered(usps, cpsAgeBand(age));
  const surveyVoted = cpsTurnout(usps, cpsAgeBand(age))?.turnout;
  if (surveyShare === null || surveyVoted === undefined)
    throw new Error(
      `registration: the survey has no row for ${usps} at age ${age}`,
    );
  const survey = { surveyShare, surveyVoted, sameDay };
  if (person) {
    const deadline = sameDay ? null : addDays(makeIsoDate(date), -deadlineDays);
    const why = onTheList(deps, person, deadline);
    return { share: why === "on" ? 1 : 0, why, ...survey };
  }
  const counted = voter as {
    readonly weight?: number;
    readonly yearsInPlace?: number;
    readonly placeId?: string;
  };
  const placeId = counted.placeId ?? town(api).townPlaceId;
  const adultAge = api.parameter("votingAge");
  const { a, b } = countedParts({
    duty,
    yearsInPlace: counted.yearsInPlace,
    yearsAdult: age - adultAge,
    moveRate:
      departureRateFor(placeId, age) + withinCountyRateFor(placeId, age),
    automatic: automaticRegistrationInForce(api),
    deadlineDays,
  });
  const share = Math.min(1, Math.max(0, (1 - keptOffOf(deps, age)) * a + b));
  return { share, why: "on", ...survey };
}

/**
 * A named person who goes to the polls and is not on the rolls: where the
 * state registers people there they register and vote; elsewhere they are
 * turned away. The day keeps what happened.
 */
function keepPollDay(
  api: CoreAPI,
  person: PersonState,
  date: string,
  outcome: "registers-at-polls" | "not-on-the-list",
  why: string,
): void {
  const precincts = pollingPlaces(api).length;
  table(api, "pollDays").put({
    id: `poll-day:${date}:${person.id}`,
    date,
    personId: person.id,
    outcome,
    why,
    precinct: precincts
      ? precinctOfHousehold(api, person.householdId, precincts)
      : 1,
    addressKey: `${person.householdId}@${dwellingMovedIn(api, person.householdId) ?? ""}`,
  } as unknown as ModuleRow);
  if (outcome !== "registers-at-polls") return;
  const rows = table(api, "registrations");
  const row = rows.get(`registration:${person.id}`) as unknown as
    Record<string, unknown> | undefined;
  if (row)
    rows.put({
      ...row,
      registered: true,
      addressKey: `${person.householdId}@${dwellingMovedIn(api, person.householdId) ?? ""}`,
      since: date,
      how: "at-the-polls",
      staleSince: null,
      lastAddress: `${person.householdId}@${dwellingMovedIn(api, person.householdId) ?? ""}`,
    } as unknown as ModuleRow);
}

/**
 * What the election day did to the counted residents not on the rolls, as
 * the one record of the day's count (the named people's are one row each):
 * how many of them registered at the polls and voted, and how many who
 * would have voted were not on the list.
 */
function keepCountedPollDay(api: CoreAPI, date: string): void {
  const held = decisions.get(api.state);
  if (!held) return;
  const scale = countedScale(api);
  let registeredAtPolls = 0,
    notOnTheList = 0;
  for (const v of countedVoters(api)) {
    const d = held.get(`${date}|${v.id}`);
    if (!d) continue;
    const people = v.weight * scale;
    registeredAtPolls += people * d.atPolls;
    notOnTheList += people * d.turnedAway;
  }
  if (registeredAtPolls < 0.5 && notOnTheList < 0.5) return;
  table(api, "pollDays").put({
    id: `poll-day:${date}:counted`,
    date,
    registeredAtPolls: Math.round(registeredAtPolls),
    notOnTheList: Math.round(notOnTheList),
  } as unknown as ModuleRow);
}

/** The share of a voter's people who registered at the polls and voted on the day (named: 1 or 0), for the law's record. */
export function registeredAtPollsShare(
  api: CoreAPI,
  voterId: string,
  date: string,
): number {
  return decisions.get(api.state)?.get(`${date}|${voterId}`)?.atPolls ?? 0;
}

/** Where a named person stands with the rolls for an election day: on them, able to register at the polls (a state that does), or why not. */
export type PollingStatus =
  "on" | "same-day" | "old-address" | "not-registered" | "after-deadline";

/** The one read of a named person's standing for a day's election, from their registration record and the state's laws in force. */
export function pollingStatus(
  api: CoreAPI,
  personId: string,
  date: string,
): PollingStatus {
  const person = api.state.people.get(personId);
  if (!person) return "not-registered";
  const reading = registrationReading(api, person, date, 0);
  return reading.why === "on"
    ? "on"
    : reading.sameDay
      ? "same-day"
      : reading.why;
}

/**
 * A person registers to vote at the address they live at, today, by their
 * own act (a form, in a state that has one). It counts for an election whose
 * deadline is still ahead; the record names who acted. False where they are
 * on the rolls at this address already or may not vote here.
 */
export function registerToVote(api: CoreAPI, personId: string): boolean {
  const person = api.state.people.get(personId);
  if (!person || !mayVoteOn(api, personId, api.state.date)) return false;
  const deps = registrations(api);
  const row = registrationRow(deps, personId);
  if (!row) return false;
  const key = addressKeyOf(api, person);
  if (row.registered && row.addressKey === key) return false;
  table(api, "registrations").put({
    ...row,
    registered: true,
    addressKey: key,
    since: api.state.date,
    how: "by-the-player",
    staleSince: null,
    lastAddress: key,
    willing: true,
  } as unknown as ModuleRow);
  return true;
}

/**
 * A named voter's own ballot in a race, cast before election day (the
 * player's): a candidate, or null to leave the race blank.
 */
export function castBallot(
  api: CoreAPI,
  voterId: string,
  contestId: string,
  candidateId: string | null,
): void {
  // A body's at-large seats up together are one race, one field (`atLargeGroup`): a voter's
  // mark in any of its seats is for anyone filed for any of them.
  const seat = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow | undefined;
  const field = (seat ? atLargeGroup(api, seat) : [{ id: contestId }]).flatMap(
    (row) => ballot(api, row.id),
  );
  if (candidateId !== null && !field.some((f) => f.personId === candidateId))
    throw new Error(`${candidateId} isn't on the ballot for ${contestId}`);
  table(api, "chosen").put({
    id: `${contestId}|${voterId}`,
    candidateId,
  } as unknown as ModuleRow);
}

/** Resolve a ballot's term alias before publishing a winner or taking office.
 * A person whose actual id starts with official: is already canonical.
 */
export function winningPersonId(api: CoreAPI, candidateId: string): string {
  if (api.state.people.has(candidateId)) return candidateId;
  const key = candidateId.startsWith("official:")
    ? candidateId.slice("official:".length)
    : candidateId;
  const term = termById(api, key) as unknown as TermRow | undefined;
  return term ? (holderOf(api, term).personId ?? candidateId) : candidateId;
}

/**
 * Who an at-large race's count put inside its seats: the top finishers, as
 * many as there are seats with a candidate ranked, each above the next, and
 * the names tied across the last seat (the place's tie law decides those).
 * Everyone else on the ballot missed the cut. With one seat, the cut is the
 * first finisher, or the names tied for first.
 */
function atLargeCut(
  ranked: readonly (readonly [string, number])[],
  seats: number,
): { top: string[]; straddled: string[] } {
  const live = ranked.filter(([, votes]) => votes > 0);
  const top: string[] = [];
  let straddled: string[] = [];
  for (const [n, [id, votes]] of live.entries()) {
    if (top.length >= seats) break;
    // A tie straddling the last seat decides none of the tied by the count.
    const next = live[n + 1];
    if (top.length === seats - 1 && next && next[1] === votes) {
      straddled = live.filter(([, v]) => v === votes).map(([tied]) => tied);
      break;
    }
    top.push(id);
  }
  return { top, straddled };
}

/**
 * The candidate a race's winner beat: the first finisher among those who
 * missed the cut, by the result record's `outIds` and `totals` (in an
 * at-large race the other winners are not beaten, they were seated too). A
 * record kept before `outIds` reads everyone but the winner. Ties go by id.
 */
export function beatenRunnerUp(
  facts: Readonly<Record<string, unknown>> | undefined,
  winnerId: string,
): { id: string; votes: number } | null {
  const totals = parseTally(facts?.totals);
  const out = facts?.outIds
    ? (JSON.parse(String(facts.outIds)) as string[])
    : Object.keys(totals).filter((id) => id !== winnerId);
  const best = out
    .filter((id) => id !== winnerId)
    .map((id) => ({ id, votes: totals[id] ?? 0 }))
    .sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id))[0];
  return best ?? null;
}

function parseTally(raw: unknown): Record<string, number> {
  try {
    return JSON.parse(String(raw ?? "{}")) as Record<string, number>;
  } catch {
    return {};
  }
}

/**
 * The winner an at-large race gives one of its seats: the top finishers, as
 * many as there are seats with a candidate ranked, each above the next; a
 * holder among them keeps their own seat, and the rest take the other seats
 * in seat order, by their place in the count. A seat no one is ranked for
 * stays with its holder or vacant until the next contest; a tie at the last
 * place goes to the place's tie law (`breakElectionTie`), as a single seat's.
 */
function atLargeWinner(
  api: CoreAPI,
  group: readonly ContestRow[],
  contest: ContestRow,
  ranked: readonly (readonly [string, number])[],
  electorate?: number,
): string | null {
  const seats = group.length;
  const { top, straddled } = atLargeCut(ranked, seats);
  const assigned = new Map<string, string>();
  const placed = new Set<string>();
  for (const row of group) {
    const holder = seatHolder(api, row);
    const keeps = top.find((id) => !placed.has(id) && holds(holder, id));
    if (keeps) {
      assigned.set(row.id, keeps);
      placed.add(keeps);
    }
  }
  const rest = top.filter((id) => !placed.has(id));
  for (const row of group)
    if (!assigned.has(row.id)) {
      const next = rest.shift();
      if (next) assigned.set(row.id, next);
    }
  const seated = assigned.get(contest.id);
  if (seated) return seated;
  // The last seat is the one nobody was assigned: the same tie law as a
  // single seat's decides it (a second election, a lot or the body).
  const lastSeat = group.filter((row) => !assigned.has(row.id))[0];
  return straddled.length && lastSeat?.id === contest.id
    ? breakElectionTie(api, contest, straddled, secondElection, electorate)
    : null;
}

/** Count a contest: named ballots, then the wider electorate's groups. */
export function holdElection(api: CoreAPI, contestId: string): ResultRow {
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow;
  // A midterm or off-cycle election draws fewer voters (audit 2, item 5).
  const cycleCost = cycleTurnout(contest.electionDate).cost;
  // A body's at-large seats up on one day are one race: one field, each
  // voter voting for up to as many as there are seats, the top finishers
  // seated (`atLargeGroup`). Each seat's contest counts the same race and
  // keeps the winner the ranking gives its seat.
  const group = atLargeGroup(api, contest);
  const seats = group.length;
  const filings =
    seats > 1
      ? group.flatMap((other) => ballot(api, other.id))
      : ballot(api, contestId);
  // The race is counted once, as its first seat's contest sees it, so every
  // seat's count reads the same appeal, pledges and chosen ballots.
  const counting = group[0]!;
  const date = api.state.date;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  // A ward seat is chosen by the voters of its ward alone; an at-large seat
  // by the whole town. A named adult the state's law bars for a felony
  // conviction can't vote.
  const wards = wardsOf(api, contest);
  const ward = wards > 0 ? Number(contest.district) : 0;
  // stopgapId: SG-GOV-ward-map
  if (wards > 0) api.stopgap("SG-GOV-ward-map");
  const named = townAdults(api).filter(
    (p) => !wards || inWard(api, p, wards, ward),
  );
  const playerId = (api.state as CoreState).playerId ?? null;
  const namedVotes: Record<string, number> = {};
  const exitPoll: Record<string, number> = {};
  let voted = 0;
  for (const voter of named) {
    const { appeal, lean, recordReasons, basis } = appealFor(
      api,
      voter,
      counting,
      filings,
    );
    // A voter who chose their ballot (the player, by hand) votes as they
    // chose; with none chosen (a player skipping past election day), they
    // vote or stay home on their own reasons like everyone else.
    // The player's chosen ballot, kept on whichever seat's contest they
    // marked it in.
    // At large, the voter marks up to as many candidates as there are seats, one in each seat's
    // contest: every one marked counts (`choices`), a blank in a seat counts for no one.
    const marks = group
      .map(
        (row) =>
          table(api, "chosen").get(`${row.id}|${voter.id}`) as unknown as
            { candidateId: string | null } | undefined,
      )
      .filter((row) => row !== undefined);
    const chosen = marks[0];
    // The player's ballot is the player's own: the engine never casts it.
    // With none chosen, the player didn't vote in this race.
    if (voter.id === playerId && !chosen) {
      table(api, "ballots").put({
        id: `ballot:${contestId}:${voter.id}`,
        contestId,
        voterId: voter.id,
        date,
        voted: false,
        turnoutReasons: { duty: 0, interest: 0, cost: 0 },
        choice: null,
        appeal: {},
        basis: "party-name-incumbency",
        toldPollster: null,
      } as unknown as ModuleRow);
      continue;
    }
    const decided = atThePolls(api, voter, contest.electionDate, cycleCost);
    // A ballot the player marked still counts. In a state that registers at
    // the polls, a player who was not on the rolls registers there, the way
    // any named voter does, and the day keeps it. (Where the state would turn
    // them away the ballot is not yet refused: the player has no way to see
    // their standing or register until the polling-place scenes and the
    // register act's screen are built; `elections-player-registration-
    // shown-and-acted` holds that step.)
    const standing = chosen
      ? registrationReading(api, voter, contest.electionDate, 0)
      : null;
    if (chosen && standing && standing.why !== "on" && standing.sameDay)
      keepPollDay(
        api,
        voter,
        contest.electionDate,
        "registers-at-polls",
        standing.why,
      );
    if (chosen && !decided.votes) recordChosenVote(api, voter.id);
    const t = chosen ? { ...decided, votes: true } : decided;
    // The same choice rule as every voter's: the one they rank first where
    // something separates them from the next; a lone candidate only where
    // they are for them; else they leave the race blank.
    // A candidate in the race backs themselves; anyone else by the one
    // choice rule.
    // At large, a voter votes for up to as many as there are seats, by the
    // same choice rule (their first places); the first is kept as their choice.
    const choices: readonly string[] = chosen
      ? [
          ...new Set(
            marks.flatMap((row) => (row.candidateId ? [row.candidateId] : [])),
          ),
        ].slice(0, seats)
      : !t.votes
        ? []
        : filings.some((f) => f.personId === voter.id)
          ? [
              voter.id,
              ...countedChoices(appeal, seats).filter((id) => id !== voter.id),
            ].slice(0, seats)
          : countedChoices(appeal, seats);
    const choice = choices[0] ?? null;
    const pollster =
      t.votes && choice !== null ? pollsterCase(api, voter, t.interest) : null;
    const told = !t.votes
      ? null
      : choice === null
        ? "left-blank"
        : !leanedYes(
              api.state,
              voter,
              "voting.exit-poll",
              "tell",
              "decline",
              pollster!.case,
            )
          ? "declined"
          : choice;
    if (t.votes) {
      voted += 1;
      exitPoll[told!] = (exitPoll[told!] ?? 0) + 1;
    }
    for (const id of choices) namedVotes[id] = (namedVotes[id] ?? 0) + 1;
    // The reasons behind a ballot (each candidate's appeal terms, the record
    // reasons, why they turned out) are kept for the player's circle (and
    // everyone's under the keep-everyone's-why switch); everyone else's ballot
    // keeps who voted and the choice,
    // which is all the turnout and results reads take.
    const why = keepsWhy(api.state as CoreState, voter.id);
    table(api, "ballots").put({
      id: `ballot:${contestId}:${voter.id}`,
      contestId,
      voterId: voter.id,
      date,
      voted: t.votes,
      choice,
      // At large, every candidate the voter picked, the first being `choice`.
      ...(choices.length > 1 ? { choices } : {}),
      toldPollster: told,
      ...(why
        ? {
            turnoutReasons: turnoutRecord(t),
            appeal,
            basis,
            lean,
            recordReasons,
            ...(pollster
              ? {
                  pollsterReasons: {
                    engagement: pollster.engagement,
                    interest: pollster.interest,
                    lean: decisionLean(
                      api.state,
                      voter,
                      "voting.exit-poll",
                      "tell",
                      "decline",
                    ),
                  },
                }
              : {}),
          }
        : {}),
    } as unknown as ModuleRow);
  }
  // The counted residents vote from their own records on the same appeal
  // and turnout rules: they see each candidate's name and party on the
  // ballot, each candidate's public standing, and know what the town knows
  // (the incumbent, who is well known and for what, the record as the town
  // knows it), but no campaign reached them personally. Each stands for the
  // town's people like them, so their vote counts at the share of them who
  // turn out. Each ballot is kept with its reasons, like a named voter's.
  const countedShares: Record<string, number> = {};
  // What the counted voters tell the exit pollster, by the named voters'
  // rule (pollsterCase and the trait lean), at their turnout share.
  const countedExitPoll: Record<string, number> = {};
  let countedTurnout = 0;
  let countedEligible = 0;
  const field = countedField(api, counting, filings);
  // The questions the field's platforms take a side on: what a counted
  // voter's group has heard of them is kept with the ballot.
  const questions = [
    ...new Set(field.flatMap((f) => f.platform.map((p) => p.question))),
  ];
  const kept = {
    voterIds: [] as string[],
    voted: [] as number[],
    lean: [] as number[],
    incumbentLean: [] as number[],
    trust: [] as number[],
    duty: [] as number[],
    interest: [] as number[],
    cost: [] as number[],
    weight: [] as number[],
    faith: [] as (number | null)[],
    college: [] as (number | null)[],
    heard: [] as (Readonly<Record<string, number>> | null)[],
    life: [] as (LifeStake | null)[],
    /** Each voter's door "yes" as it held on the day (null where they gave none, or where it held for one household of several). */
    pledges: [] as (Readonly<Record<string, number>> | null)[],
    warmths: [] as (Readonly<Record<string, number>> | null)[],
    /** What the groups whose cause each voter shares brought them, by candidate (null where none). */
    endorsed: [] as (Readonly<Record<string, number>> | null)[],
    /** Where one household of a record's several gave a door "yes": the field index it voted for on its word (-1 otherwise). */
    pledgedChoice: [] as number[],
    /** Each record's voters for each candidate before turnout, in field order (`countedDivision`). */
    split: [] as number[][],
  };
  const countedAdults = wards > 0 ? countedAdultsToday(api) : 0;
  let countedAdultIndex = 0;
  // How a record's people divide in this race, read once for the count.
  const oneSeat = countedShareRule(field);
  const shares =
    seats > 1
      ? (appeal: Parameters<typeof oneSeat>[0]) =>
          blockShares(oneSeat(appeal), seats)
      : oneSeat;
  for (const voter of countedVoters(api)) {
    if (voter.placeId !== townPlaceId) continue;
    const age = ageOn(voter, date);
    if (age < adultAge) continue;
    // Wards are drawn to equal population: the counted residents divide
    // among them in equal runs of the voters each stands for, as the named
    // households do.
    if (wards > 0) {
      const mine =
        Math.min(
          wards - 1,
          Math.floor((countedAdultIndex * wards) / Math.max(1, countedAdults)),
        ) + 1;
      countedAdultIndex += voter.weight;
      if (mine !== ward) continue;
    }
    countedEligible += voter.weight;
    const lean = personLean(api.state.people, voter, townLean(api));
    const incumbentLean = incumbentLeanOf(api, voter);
    const pledges = countedPledges(
      api,
      voter.id,
      trustWeight(api, lean),
      counting.id,
      field,
    );
    const warmths = countedWarmths(api, voter, field);
    const profile = countedStanceProfile(api, voter);
    const endorsed = countedEndorsed(lean, field, profile);
    // What the voter's group has heard, read once for each question the
    // field's platforms take a side on, for every candidate on the ballot,
    // and kept with it: the ballot reads exactly what its reasons keep.
    const heard = heardOn(profile, questions);
    const where = {
      inTown: true,
      local: true,
      incumbentLean,
      trust: trustWeight(api, lean),
      // The town's people hold each form of a rotated ballot in turn.
      ballotForm: kept.voterIds.length,
      profile: keptHeard(profile, heard),
      warmths,
      endorsed,
      divides: true,
    };
    const appeal = countedAppeal(lean, field, { ...where, pledges });
    const t = atThePolls(api, voter, contest.electionDate, cycleCost);
    // The record's voters divide by the race's rule; a door reached one of
    // the households it stands for, whose word holds for that one
    // (`countedDivision`).
    const division = countedDivision(
      appeal,
      pledges,
      voter.weight,
      () => countedAppeal(lean, field, where),
      shares,
    );
    kept.voterIds.push(voter.id);
    kept.voted.push(t.propensity);
    kept.split.push(field.map((f) => division.votes[f.id] ?? 0));
    kept.lean.push(lean);
    kept.incumbentLean.push(incumbentLean);
    kept.trust.push(trustWeight(api, lean));
    kept.duty.push(t.duty);
    kept.interest.push(t.interest);
    kept.cost.push(t.cost);
    kept.weight.push(voter.weight);
    // Module data holds JSON: a missing distance is kept as null.
    kept.faith.push(profile.faithFromAverage ?? null);
    kept.college.push(profile.collegeFromAverage ?? null);
    kept.heard.push(heard);
    kept.life.push(profile.life ?? null);
    kept.pledges.push(division.wholePledged ? (pledges ?? null) : null);
    kept.warmths.push(warmths ?? null);
    kept.endorsed.push(endorsed ?? null);
    kept.pledgedChoice.push(
      !division.wholePledged && division.pledged
        ? field.findIndex((f) => f.id === division.pledged)
        : -1,
    );
    countedTurnout += t.propensity * voter.weight;
    for (const [backed, weight] of Object.entries(division.votes))
      countedShares[backed] =
        (countedShares[backed] ?? 0) + t.propensity * weight;
    // The record tells the pollster as a named voter would: a reluctant one
    // declines, so its whole turnout share counts as declined.
    const tells = leanedYes(
      api.state,
      voter,
      "voting.exit-poll",
      "tell",
      "decline",
      pollsterCase(api, voter, t.interest).case,
    );
    // An at-large ballot divides several votes; the poll asks for the first
    // choice, so the record's turnout share divides in proportion.
    const cast = Object.values(division.votes).reduce((a, b) => a + b, 0);
    if (tells && cast > 0)
      for (const [backed, weight] of Object.entries(division.votes))
        countedExitPoll[backed] =
          (countedExitPoll[backed] ?? 0) +
          (t.propensity * voter.weight * weight) / cast;
    else if (!tells)
      countedExitPoll.declined =
        (countedExitPoll.declined ?? 0) + t.propensity * voter.weight;
  }
  if (!bookkeeping()) dropOldCountedBallots(api);
  table(api, "countedBallots").put({
    id: `counted:${contestId}`,
    contestId,
    date,
    field,
    // The world whose view of each question every voter's stance carries.
    seed: api.state.seed,
    ...kept,
  } as unknown as ModuleRow);
  // Each counted resident stands for the town's people like them; those who
  // aren't citizens (the place's ACS share) and those barred for a felony
  // conviction (the share a restoration law in force returns is counted
  // back) can't vote.
  const scale = countedScale(api);
  const scaled = (exact: Readonly<Record<string, number>>) =>
    Object.fromEntries(Object.entries(exact).map(([id, n]) => [id, n * scale]));
  const { votes: countedVotes, ballots: countedVoted } = wholeVotes(
    scaled(countedShares),
    countedTurnout * scale,
    seats,
    `The town's count of ${contestId}`,
  );
  const told = wholeVotes(
    scaled(countedExitPoll),
    countedTurnout * scale,
    1,
    `The exit poll of ${contestId}`,
  );
  for (const [id, n] of Object.entries(told.votes))
    exitPoll[id] = (exitPoll[id] ?? 0) + n;
  countedEligible = Math.round(countedEligible * scale);
  // The rest of the race's electorate, place by place, on the same engine.
  // The race's wider electorate is read from its first seat's contest, like
  // every other part of the count, so each seat's count agrees.
  const places = racePlaces(api, counting, filings, {
    named: named.length,
    counted: countedEligible,
  });
  const wider = places.length
    ? countPlaces(
        electorateSample(api, contest.electionDate, cycleCost),
        places,
        field,
        undefined,
        seats,
      )
    : null;
  const takesOffice = termStartsOn(api, contest);
  const result = keepCount(api, {
    id: contestId,
    date,
    seats,
    candidates: filings.map((f) => f.personId),
    named: {
      votes: namedVotes,
      turnout: voted,
      eligible: named.length,
      exitPoll,
    },
    counted: {
      votes: countedVotes,
      turnout: countedVoted,
      eligible: countedEligible,
    },
    wider,
    reasons: publicReasons(api, contest, filings),
    // The one with the most votes; a tie for first by the place's law for
    // the office; one name on the ballot wins unopposed, whatever the
    // turnout; no one wins on no votes (the seat stays with its holder, or
    // vacant, until the next contest).
    decide: (ranked, electorate) =>
      seats > 1
        ? atLargeWinner(api, group, contest, ranked, electorate)
        : tiedFirst(ranked)
          ? breakElectionTie(
              api,
              contest,
              ranked.filter((r) => r[1] === ranked[0]![1]).map((r) => r[0]),
              secondElection,
              electorate,
            )
          : ranked.length === 1
            ? ranked[0]![0]
            : ranked.length && ranked[0]![1] > 0
              ? ranked[0]![0]
              : null,
    winnerOf: (candidateId) => winningPersonId(api, candidateId),
    takesOffice,
    stateKey: town(api).stateKey,
    office: contest.title,
  });
  const decided = settleCount(api, {
    contest,
    group,
    filings,
    result,
    takesOffice,
  });
  // The office the law elects on the governor's ticket is decided with it.
  const ticket = ticketOfficeContest(api, contest);
  if (ticket) decideTicket(api, contest, ticket, decided);
  return decided;
}

/**
 * A count's outcome, once kept: the result the town and the press read, and
 * the winner seated on the office's day, or the seat's law for a race no
 * one won. Every count of a town contest ends here, a ticket office's too
 * (`decideTicket`).
 */
function settleCount(
  api: CoreAPI,
  input: {
    readonly contest: ContestRow;
    /** A body's at-large seats up together, else the contest alone. */
    readonly group: readonly ContestRow[];
    readonly filings: readonly FilingRow[];
    readonly result: ResultRow;
    readonly takesOffice: string;
  },
): ResultRow {
  const { contest, group, filings, result, takesOffice } = input;
  const contestId = contest.id;
  const counting = group[0]!;
  const seats = group.length;
  const date = api.state.date;
  const { townPlaceId } = town(api);
  const tied = tiedFirst(rankTotals(result.totals));
  const { winnerId, totals } = result;
  const winnerCandidateId = result.winnerCandidateId ?? null;
  // The election laws in force were applied to this electorate: who was
  // mailed a ballot, who registered at the polls, and what the election's
  // administration cost the government that ran it.
  applyElectionLaws(api, "vote", electorateRoll(api), contestId, {
    pollDate: contest.electionDate,
  });
  keepCountedPollDay(api, contest.electionDate);
  // One race, one result every reader agrees on: those the count put inside
  // the race's seats, and those who missed the cut (`outIds`, on every seat's
  // record). A seat of an at-large race names its own winner, the names tied
  // across the last seat where it is that seat, and those who missed the cut
  // and filed for that seat (their campaign is that seat's): each candidate
  // is named once, so nobody is both elected and beaten by one count.
  // A tie across the last seat that this count settled (a lot, a vote of
  // the body) leaves the other tied names out; one still to be settled (a
  // second election) keeps them in the race.
  const cut = atLargeCut(rankTotals(totals), seats);
  const settledTie =
    !!winnerCandidateId && cut.straddled.includes(winnerCandidateId);
  const inside = new Set([
    ...cut.top,
    ...(settledTie ? [] : cut.straddled),
    ...(winnerCandidateId ? [winnerCandidateId] : []),
  ]);
  const person = (id: string) => winningPersonId(api, id);
  const missed = filings.filter((f) => !inside.has(f.personId));
  const out = missed
    .map((f) => person(f.personId))
    .filter((id) => api.state.people.has(id))
    .sort();
  const undecided = !winnerCandidateId || settledTie;
  const naming =
    seats > 1
      ? [
          ...(winnerCandidateId ? [winnerCandidateId] : []),
          ...(undecided ? cut.straddled : []),
        ].map(person)
      : filings.map((f) => person(f.personId));
  api.emit({
    id: `election-result:${contestId}`,
    date,
    kind: "election-result",
    personIds: [
      ...new Set([
        ...naming,
        ...(seats > 1
          ? missed
              .filter((f) => f.contestId === contestId)
              .map((f) => person(f.personId))
          : []),
      ]),
    ].filter((id) => api.state.people.has(id)),
    placeId: townPlaceId,
    source: { tag: "SOURCED", citation: `Count of ${contestId}`, asOf: date },
    publicRecord: true,
    news: true,
    ...mandate(api, contest, winnerCandidateId),
    facts: {
      contestId,
      office: contest.title,
      winnerId: winnerId ?? "",
      totals: JSON.stringify(totals),
      outIds: JSON.stringify(out),
      // An at-large race: the race (its first seat's contest) and its seats.
      ...(seats > 1 ? { race: counting.id, seats: String(seats) } : {}),
      ...mandateLean(api, winnerId),
      // A recount the margin opened, or the player's to ask for: the
      // election night scene and the paper read it by its id.
      ...(result.recountId
        ? {
            recountId: result.recountId,
            recount:
              recountOf(api, contestId)?.status === "offered"
                ? "offered"
                : (recountOf(api, contestId)?.kind ?? ""),
          }
        : {}),
    },
  });
  // Each person the count left out holds the loss against the one who won:
  // the drives engine reads this record and answers by the loser's own
  // temperament (a grudge, a cause or carrying on), never by a roll.
  const winnerPerson =
    winnerCandidateId && !undecided ? person(winnerCandidateId) : undefined;
  if (winnerPerson && api.state.people.has(winnerPerson))
    for (const loserId of out.filter((id) => id !== winnerPerson))
      api.emit({
        id: `race.lost:${contestId}:${loserId}`,
        date,
        kind: "race.lost",
        personIds: [loserId],
        placeId: townPlaceId,
        publicRecord: false,
        topic: winnerPerson,
        desiredChange: "race.lost",
        facts: { contestId, winnerId: winnerPerson },
        source: {
          tag: "SOURCED",
          citation: `Lost ${contestId}`,
          asOf: date,
        },
      });
  // The presidency is won in the electoral college (`electoralCollege`);
  // this count is the town's state's popular vote.
  if (contest.officeId === "office:US:president") return result;
  const seatedOn = result.takesOffice ?? takesOffice;
  if (winnerId && seatedOn > date)
    api.moduleCalendar(VOTING_MODULE_ID).schedule({
      key: `take-office:${contestId}`,
      date: seatedOn,
      kind: "take-office",
      source: {
        tag: "SOURCED",
        citation: `Result of ${contestId}`,
        asOf: date,
      },
      sourceRecordIds: [result.id],
    });
  else if (winnerId) takeOffice(api, result.id);
  else if (!tied) {
    // The place's law for the office decides: the holder serves on until a
    // successor qualifies, or the seat is vacant and the vacancy rule runs
    // (a repeated special election when this one was already a special).
    // Congressional terms end on a fixed day, so the House row governs both
    // chambers.
    const rule = holdoverRule(
      town(api).stateKey,
      contest.level === "federal" ? "usHouse" : contest.family,
    );
    const reason = rule.citation ?? rule.estimatedFrom ?? "";
    if (rule.tag === "ESTIMATED") {
      // stopgapId: SG-GOV-empty-race-law
      api.stopgap("SG-GOV-empty-race-law");
    }
    table(api, "emptyRaces").put({
      id: `empty:${contest.id}`,
      contestId: contest.id,
      resultId: result.id,
      seatId: contest.seatId,
      date,
      due: takesOffice,
      method: contest.special
        ? "repeat-special"
        : rule.rule === "holds-over"
          ? "holdover"
          : "vacancy",
      rule: rule.rule,
      ruleBasis: rule.basis,
      source: reason,
      status: "pending",
    });
    if (takesOffice > date)
      api.moduleCalendar(VOTING_MODULE_ID).schedule({
        key: `empty-term:${contest.id}`,
        date: takesOffice,
        kind: "empty-term",
        source: {
          tag: rule.tag as "SOURCED" | "ESTIMATED",
          citation: reason,
          asOf: date,
          ...(rule.tag === "ESTIMATED"
            ? { estimatedFrom: "SG-GOV-empty-race-law" }
            : {}),
        },
        sourceRecordIds: [contest.id],
      });
    else resolveEmptyRace(api, contest.id);
  }
  return result;
}

/**
 * The day a contest's winner takes office: at once for a special election;
 * otherwise the office's own start day after the regular election (a second
 * election after a tie keeps the regular one's term).
 */
function termStartsOn(api: CoreAPI, contest: ContestRow): string {
  const date = api.state.date;
  const incumbent = contest.incumbentTermId
    ? (termById(api, contest.incumbentTermId) as unknown as TermRow | undefined)
    : undefined;
  const office = officeById(api, contest.officeId) as unknown as
    OfficeInput | undefined;
  return contest.special
    ? date
    : office
      ? termStartAfter(office, regularElectionDate(contest))
      : (incumbent?.endDate ??
        `${Number(contest.electionDate.slice(0, 4)) + 1}-01-01`);
}

/** Apply failure-to-elect law at the term boundary, never on election night. */
export function resolveEmptyRace(api: CoreAPI, contestId: string): void {
  const row = table(api, "emptyRaces").get(`empty:${contestId}`);
  if (!row || row.status !== "pending" || String(row.due) > api.state.date)
    return;
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(contestId) as unknown as ContestRow;
  const office = officeById(api, contest.officeId) as unknown as OfficeInput;
  // A holdover needs someone to hold over: a seat no one holds (an office
  // its law created since the last election) is vacant.
  const method =
    row.method === "holdover" && !servingTermsOnSeat(api, contest.seatId).length
      ? "vacancy"
      : row.method;
  const vacancy =
    method === "vacancy"
      ? unfilledTerm(
          api,
          contest.seatId,
          String(row.resultId),
          contestTermEnd(office, contest),
        )
      : null;
  // An empty special leaves its vacancy open: the next special is dated now.
  const repeated =
    row.method === "repeat-special" && contest.special
      ? repeatSpecialElection(
          api,
          contest.special.vacancyId,
          contest.special.termEnd,
        )
      : null;
  table(api, "emptyRaces").put({
    ...row,
    method,
    status: "resolved",
    resolvedOn: api.state.date,
    vacancyId: vacancy?.id ?? repeated?.id ?? null,
    nextSpecialOn: repeated?.electionDate ?? null,
  });
  if (!contest.special) openNextCycle(api, contest.seatId);
}

/**
 * What a result tells the people who learn it about where the town is
 * going: the question the winner's campaign led with (`platformLead`: what
 * those who learn the result heard them make the race about), and which
 * way. The views engine reads it like a speech: it moves the stance on that question
 * of those who learn the result, most for those whose lean sits near the
 * winner's. None when no one won or the winner stated nothing.
 */
function mandate(
  api: CoreAPI,
  contest: ContestRow,
  winnerId: string | null,
): { topic?: string; desiredChange?: "enact" | "repeal" } {
  if (!winnerId) return {};
  const filing = ballot(api, contest.id).find((f) => f.personId === winnerId);
  if (!filing) return {};
  const top = platformLead(candidateFacts(api, filing, contest).platform);
  if (!top || top.position === 0) return {};
  return {
    topic: top.question,
    desiredChange: top.position > 0 ? "enact" : "repeal",
  };
}

/** The winner makes the case the result carries: the views engine weighs it by how each person stands with them. */
function mandateLean(
  api: CoreAPI,
  winnerId: string | null,
): Record<string, string> {
  if (!winnerId || !api.state.modules.has(VIEWS_MODULE_ID)) return {};
  return { [VIEWS_SPEAKER_KEY]: winnerId };
}

/**
 * Which kind of election a date is: a presidential November, a midterm
 * November, or an off-cycle date (an odd year, or a spring or summer local
 * election), whose turnout runs far lower.
 */
export function electionCycle(
  date: string,
): "presidential" | "midterm" | "off-cycle" {
  const year = Number(date.slice(0, 4));
  const november = date.slice(5, 7) === "11";
  if (!november || year % 2) return "off-cycle";
  return year % 4 === 0 ? "presidential" : "midterm";
}

/** The cycle's turnout against a presidential year's, and what it adds to the cost of voting. */
export function cycleTurnout(date: string): { share: number; cost: number } {
  const cycle = electionCycle(date);
  if (cycle === "presidential") return { share: 1, cost: 0 };
  if (cycle === "midterm")
    return {
      share: campaignParameter("midtermShareOfPresidential"),
      cost: campaignParameter("midtermTurnoutCost"),
    };
  return {
    share: campaignParameter("offCycleShareOfPresidential"),
    cost: campaignParameter("offCycleTurnoutCost"),
  };
}

/**
 * What one counted resident's vote stands for: the town's people like them
 * who are citizens (the place's ACS share, blended with its state's), less
 * the share barred for a felony conviction.
 */
function countedScale(api: CoreAPI): number {
  const usps = town(api).stateKey.slice(3);
  // The prison part of the barred share is left out: those rooms are not in
  // the counted electorate where the state bars them (`countedVoters`).
  return (
    citizenShareOf(
      api.state.placeMetadata.placeKey as string | undefined,
      usps,
      api.state.seed,
    ) *
    (1 - (electorateChange(api).barred - prisonPartOfBarredShare(api)))
  );
}

/**
 * The counted residents who vote: every counted resident but those of adult
 * correctional rooms where the state's law bars people held in prison
 * (`incarceratedMayVote`, through `prisonersBarredHere`). The one list every
 * counted voter loop reads.
 */
export function countedVoters(api: CoreAPI): readonly CountedVoter[] {
  const all = countedResidents(api.state as CoreState);
  if (!prisonersBarredHere(api)) return all;
  // Kept for as long as `countedResidents` keeps the list (a day).
  const held = votersOfList.get(all);
  if (held) return held;
  const voters = all.filter((v) => v.quarters !== "adultCorrectional");
  votersOfList.set(all, voters);
  return voters;
}
const votersOfList = new WeakMap<readonly CountedVoter[], CountedVoter[]>();

/**
 * The town's eligible voters past its named and counted adults: its
 * population at the adult and citizen shares its counted residents and
 * named people show. None where the counted residents are the whole town.
 */
function restOfTown(
  api: CoreAPI,
  known: { readonly named: number; readonly counted: number },
): number {
  const population = Number(api.state.placeMetadata.referencePopulation);
  if (!Number.isFinite(population) || population <= 0) return 0;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  const date = api.state.date;
  let people = 0,
    adults = 0;
  for (const p of api.state.people.values())
    if (p.alive && p.placeId === townPlaceId) {
      people += 1;
      if (ageOn(p, date) >= adultAge) adults += 1;
    }
  for (const v of countedResidents(api.state as CoreState))
    if (v.placeId === townPlaceId) {
      people += v.weight;
      if (ageOn(v, date) >= adultAge) adults += v.weight;
    }
  if (!people || population <= people) return 0;
  const eligible =
    (population - people) * (adults / people) * countedScale(api);
  void known;
  return Math.round(eligible);
}

/** The families whose races weigh each candidate's public standing. */
const STANDING_FAMILIES = new Set([
  "statewideExecutive",
  "usHouse",
  "stateLegislative",
]);

/**
 * The rest of a race's electorate, place by place: the town's own named and
 * counted voters set apart from the place they live in (from every place in
 * proportion where none is recorded), and so is the rest of the town where
 * its population runs past them, so the town's own vote is known. Each place feels the town's jobs and crime
 * where the town lies in it.
 */
function racePlaces(
  api: CoreAPI,
  contest: ContestRow,
  filings: readonly FilingRow[],
  known: { readonly named: number; readonly counted: number },
): readonly RacePlace[] {
  if (!filings.length) return [];
  const { stateKey, townPlaceId } = town(api);
  const usps = stateKey.slice(3);
  const change = electorateChange(api);
  // The 2024 vote the places are sized from already reflects the opening's
  // barred share and election laws.
  const scale = (1 - change.barred) / Math.max(1e-9, 1 - change.openingBarred);
  const { places, home } = basePlaces(api, contest);
  // A ward holds an equal share of the town's other people.
  const rest = Math.round(
    restOfTown(api, known) / Math.max(1, wardsOf(api, contest)),
  );
  const restPlace: readonly RacePlace[] =
    rest > 0
      ? [
          {
            id: townRestId(townPlaceId),
            name: "the rest of the town",
            eligible: rest,
            rightShare: (1 + townLean(api)) / 2,
            votes2024: 0,
            source: `The town's population (${String(api.state.placeMetadata.referencePopulation)}) past its named and counted residents, at their adult and citizen shares`,
            inTown: true,
            local: true,
          },
        ]
      : [];
  if (!places.length) return restPlace;
  const own = known.named + known.counted + rest;
  const total = places.reduce((n, p) => n + p.eligible, 0);
  const spread = home || !total ? 1 : Math.max(0, 1 - own / total);
  void usps;
  return [
    ...restPlace,
    ...places.map((p) => ({
      ...p,
      eligible:
        p.id === home
          ? Math.max(0, p.eligible - own)
          : Math.round(p.eligible * spread),
      local: p.id === home,
      scale,
    })),
  ];
}

const townRestId = (townPlaceId: string) => `town:${townPlaceId}:rest`;

/** The votes of the town's people past its named and counted residents, among a race's places. */
function townRestOf(
  api: CoreAPI,
  places: readonly PlaceResult[],
): ResultRow["townRest"] {
  const id = townRestId(town(api).townPlaceId);
  const row = places.find((place) => place.id === id);
  return row && { votes: row.votes, cast: row.cast, eligible: row.eligible };
}

const reasonsByDay = new WeakMap<
  object,
  Map<string, readonly CandidateReasons[] | null>
>();

/**
 * Each candidate's public standing in a partisan state or federal race (the
 * presidency too): incumbency, experience, the campaign's books,
 * the officeholder's record, the economy and the midterm penalty, as every
 * voter in the race sees them. Null for a local or nonpartisan race.
 */
function publicReasons(
  api: CoreAPI,
  contest: ContestRow,
  filings: readonly FilingRow[],
): readonly CandidateReasons[] | null {
  const president = contest.officeId === "office:US:president";
  if (!president && !STANDING_FAMILIES.has(contest.family)) return null;
  if (!filings.some((f) => partySide(f.party ?? null) !== 0)) return null;
  const byKey = reasonsByDay.get(api.state) ?? new Map();
  reasonsByDay.set(api.state, byKey);
  const key = `${api.state.date}|${contest.id}|${filings.map((f) => f.id).join(",")}`;
  if (byKey.has(key)) return byKey.get(key)!;
  const { places } = basePlaces(api, contest);
  const votes = places.reduce((s, p) => s + p.votes2024, 0);
  const right = contestRightShare(api, contest);
  const seat = contest.incumbentTermId
    ? (termById(api, contest.incumbentTermId) as unknown as TermRow | undefined)
    : undefined;
  const conditions = raceConditions(api, {
    federal: contest.level === "federal",
    family: president ? "president" : contest.family,
    cycle: electionCycle(contest.electionDate),
    raceVotes: votes * cycleTurnout(contest.electionDate).share,
    townPlaceId: town(api).townPlaceId,
    electionDate: contest.electionDate,
  });
  const reasons = filings.map((f) =>
    candidateReasons(
      candidateInputs(api, {
        id: f.personId,
        party: f.party ?? null,
        filingId: f.id,
        // The holder standing again.
        incumbent: candidateFacts(api, f, contest).isIncumbent,
        seatParty: seat?.party ?? null,
        raceLean: 2 * right - 1,
      }),
      conditions,
    ),
  );
  byKey.set(key, reasons);
  return reasons;
}

const samples = new WeakMap<object, Map<string, readonly SampleVoter[]>>();

/**
 * The town's counted adults as the places counted coarsely see them (its
 * named adults where it has no counted residents): each one's rank in the
 * town's lean order, readiness to vote apart from the race (duty and
 * engagement less the cost of voting that day, with what the election adds
 * to it), and the incumbent side of their traits.
 */
export function electorateSample(
  api: CoreAPI,
  date: string,
  extraCost: number,
): readonly SampleVoter[] {
  const byKey = samples.get(api.state) ?? new Map();
  samples.set(api.state, byKey);
  const key = `${api.state.date}|${date}|${extraCost}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const { townPlaceId } = town(api);
  const adultAge = api.parameter("votingAge");
  const today = api.state.date;
  const counted = countedVoters(api).filter(
    (v) => v.placeId === townPlaceId && ageOn(v, today) >= adultAge,
  );
  const voters: {
    id: string;
    traits: Readonly<Record<string, number>>;
    birthDate: string;
    weeklyMinutes?: number;
    weight?: number;
  }[] = counted.length
    ? counted
    : [...api.state.people.values()].filter(
        (p) =>
          p.alive &&
          p.placeId === townPlaceId &&
          ageOn(p, today) >= adultAge &&
          !barredFromVoting(api, p.id),
      );
  const lean0 = townLean(api);
  const rows = voters
    .map((voter) => {
      const t = turnoutReasons(api, voter, voter.weeklyMinutes, extraCost);
      return {
        id: voter.id,
        lean: personLean(api.state.people, voter, lean0),
        // No campaign reaches a place counted from afar, and no one there
        // has a record in play.
        readiness: readinessOf({
          duty: t.duty,
          reach: 0,
          habit: countedHabit(api, voter, date),
          cost: t.cost,
        }),
        incumbentLean: incumbentLeanOf(api, voter),
      };
    })
    .sort((a, b) => b.lean - a.lean || a.id.localeCompare(b.id));
  // A record's place in the lean order is by the real voters it stands for.
  const weightOf = new Map(voters.map((v) => [v.id, v.weight ?? 1]));
  const all = rows.reduce((n, r) => n + weightOf.get(r.id)!, 0);
  let before = 0;
  const sample = rows.map((row) => {
    const weight = weightOf.get(row.id)!;
    const rank = (before + weight / 2) / all;
    before += weight;
    return {
      id: row.id,
      rank,
      readiness: row.readiness,
      incumbentLean: row.incumbentLean,
      weight,
    };
  });
  byKey.clear();
  byKey.set(key, sample);
  return sample;
}

/** A count's candidates by votes, most first (ties by id). */
export function rankTotals(
  totals: Readonly<Record<string, number>>,
): [string, number][] {
  return Object.entries(totals).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
}

/** Two or more candidates share first place on some votes. */
const tiedFirst = (ranked: readonly (readonly [string, number])[]) =>
  ranked.length > 1 && ranked[0]![1] > 0 && ranked[0]![1] === ranked[1]![1];

/** The votes one part of a race's electorate cast. */
interface CountPart {
  readonly votes: Readonly<Record<string, number>>;
  readonly turnout: number;
  readonly eligible: number;
}

/**
 * The one count writer (engine map E1): every race at every level, a town's
 * contest, a state or federal seat the town doesn't vote in and each state's
 * electors, keeps its result, its places and the night's returns here. The
 * totals are the named voters' ballots, the counted residents' and the
 * places counted coarsely; the race's law decides who wins on them.
 */
function keepCount(
  api: CoreAPI,
  input: {
    /** The race: a contest's id, or the id of a race the town doesn't vote in. */
    readonly id: string;
    readonly date: string;
    /** Seats the ballot elects at once: one unless it says so. */
    readonly seats?: number;
    /** Every candidate on the ballot, in its order. */
    readonly candidates: readonly string[];
    readonly named?: CountPart & {
      readonly exitPoll: Readonly<Record<string, number>>;
    };
    readonly counted?: CountPart;
    readonly wider: {
      readonly votes: Readonly<Record<string, number>>;
      readonly cast: number;
      readonly places: readonly PlaceResult[];
    } | null;
    readonly reasons: readonly CandidateReasons[] | null;
    /** The winner on the totals, by the race's law; null for none. */
    readonly decide: (
      ranked: readonly [string, number][],
      electorate: number,
    ) => string | null;
    /** Who takes the seat for a winning ballot line. */
    readonly winnerOf: (candidateId: string) => string;
    readonly takesOffice: string;
    /** The state whose recount rule the race follows. */
    readonly stateKey: string;
    /** The office, as the race's records name it. */
    readonly office: string;
    /** False for a count that follows another's (a ticket office's): that race's recount is its own. */
    readonly recount?: boolean;
  },
): ResultRow {
  const named = input.named ?? {
    votes: {},
    turnout: 0,
    eligible: 0,
    exitPoll: {},
  };
  const counted = input.counted ?? { votes: {}, turnout: 0, eligible: 0 };
  const { wider } = input;
  if (wider) recordPlaces(api, input.id, wider.places);
  const placeVotes = wider?.votes ?? {};
  const electorate = named.turnout + counted.turnout + (wider?.cast ?? 0);
  const totals = countTotals(
    input.candidates,
    named.votes,
    counted.votes,
    placeVotes,
  );
  requireVotesWithinBallots(
    totals,
    electorate,
    input.seats ?? 1,
    `The count of ${input.id}`,
  );
  const winnerCandidateId = input.decide(rankTotals(totals), electorate);
  const winnerId = winnerCandidateId ? input.winnerOf(winnerCandidateId) : null;
  const townRest = wider ? townRestOf(api, wider.places) : undefined;
  const result: ResultRow = {
    id: `result:${input.id}`,
    contestId: input.id,
    date: input.date,
    namedVotes: named.votes,
    countedVotes: counted.votes,
    countedTurnout: counted.turnout,
    countedEligible: counted.eligible,
    placeVotes,
    totals,
    namedTurnout: named.turnout,
    namedEligible: named.eligible,
    electorate,
    winnerId,
    winnerCandidateId,
    takesOffice: winnerId ? input.takesOffice : null,
    exitPoll: named.exitPoll,
    ...(input.reasons ? { electorateReasons: input.reasons } : {}),
    ...(wider ? { placesCast: wider.cast } : {}),
    ...(townRest ? { townRest } : {}),
  };
  table(api, "results").put(result as unknown as ModuleRow);
  if (!bookkeeping()) dropOlderTownReturns(api, input.id, input.date);
  const recount =
    input.recount === false
      ? null
      : openRecount(api, result, input.stateKey, input.office);
  if (!recount) return result;
  // A recount holds the result until it ends: the winner is seated no
  // earlier than the day it is certified.
  const held: ResultRow = {
    ...result,
    recountId: recount.id,
    ...(result.takesOffice && recount.ends > result.takesOffice
      ? { takesOffice: recount.ends }
      : {}),
  };
  table(api, "results").put(held as unknown as ModuleRow);
  return held;
}

/** A count's totals: each candidate's named, counted and coarsely counted votes. */
function countTotals(
  candidates: readonly string[],
  named: Readonly<Record<string, number>>,
  counted: Readonly<Record<string, number>>,
  places: Readonly<Record<string, number>>,
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const id of candidates)
    totals[id] = (named[id] ?? 0) + (counted[id] ?? 0) + (places[id] ?? 0);
  return totals;
}

/** A close count's recount, opened by the place's own rule. */
export interface RecountRow {
  readonly id: string;
  readonly resultId: string;
  readonly contestId: string;
  readonly office: string;
  readonly stateKey: string;
  /** The count's day. */
  readonly date: string;
  /** Automatic by the margin, or asked for by the candidate behind. */
  readonly kind: "automatic" | "requested";
  /** Offered: the player may ask on election night; open until it ends; confirmed once certified; declined. */
  readonly status: "offered" | "open" | "confirmed" | "declined";
  readonly leaderId: string;
  readonly trailingId: string;
  readonly margin: number;
  /** The votes the place's rule measures the margin against. */
  readonly base: number;
  /** The day the recount opened, and the day it ends and the result is certified. */
  readonly opened: string;
  readonly ends: string;
  readonly days: number;
  readonly rule: string;
  /** The candidate who asked, and their reasons. */
  readonly requestedBy?: string;
  readonly reasons?: Readonly<Record<string, number>>;
  readonly certifiedOn?: string;
  readonly sourceIds: readonly string[];
}

/** A race's recount, if its count opened one. */
export function recountOf(api: CoreAPI, raceId: string): RecountRow | null {
  return (
    (table(api, "recounts").get(`recount:${raceId}`) as unknown as
      RecountRow | undefined) ?? null
  );
}

/** The trait act kinds of asking for a recount, and of conceding the count. */
const ASK_KINDS = ["confront", "distrust", "take-risk"] as const;
const CONCEDE_KINDS = ["concede", "cooperate", "trust"] as const;

/**
 * A count's margin against the place's recount rule (owner, Nov 10, 2026:
 * "Recount by own states rules"): inside the automatic margin a recount
 * opens by itself; inside the margin a candidate may ask in, the candidate
 * behind decides from their own traits and how close it was, and the player
 * is offered the choice on election night. No roll.
 */
function openRecount(
  api: CoreAPI,
  result: ResultRow,
  stateKey: string,
  office: string,
): RecountRow | null {
  if (!result.winnerCandidateId) return null;
  const rule = recountRuleFor(stateKey);
  if (!rule) return null;
  // The state's statewide rule is read for every race in it.
  // stopgapId: SG-GOV-recount-one-rule-per-place
  api.stopgap("SG-GOV-recount-one-rule-per-place");
  const margin = countMargin(rankTotals(result.totals), rule);
  if (!margin || margin.leaderId !== result.winnerCandidateId) return null;
  const automatic = insideRecountMargin(rule.automatic, margin);
  if (!automatic && !insideRecountMargin(rule.request, margin)) return null;
  const date = api.state.date;
  const row: RecountRow = {
    id: `recount:${result.contestId}`,
    resultId: result.id,
    contestId: result.contestId,
    office,
    stateKey,
    date,
    kind: automatic ? "automatic" : "requested",
    status: "open",
    leaderId: margin.leaderId,
    trailingId: margin.trailingId,
    margin: margin.margin,
    base: margin.base,
    opened: date,
    ends: addDays(makeIsoDate(date), rule.days),
    days: rule.days,
    rule: `${rule.name}'s recount rule (${rule.tag}: ${rule.source})`,
    sourceIds: [result.id],
  };
  if (automatic) return startRecount(api, row);
  // Only a person can ask: a party's line in a race the town does not vote in
  // has no one to decide.
  const behind = api.state.people.get(margin.trailingId);
  if (!behind?.alive) return null;
  if (isExplicitlyControlledPersonV1(api.state, behind.id)) {
    const offered: RecountRow = { ...row, status: "offered" };
    table(api, "recounts").put(offered as unknown as ModuleRow);
    return offered;
  }
  // The closer the count, the stronger the case for asking: at the closeness
  // scale it is even, and the candidate's temperament decides.
  const closeness =
    electionsParameter("recountAskWeight") *
    (1 -
      margin.margin / margin.base / electionsParameter("recountAskCloseShare"));
  if (
    !leanedByKinds(
      api.state,
      behind,
      "voting.ask-recount",
      ASK_KINDS,
      CONCEDE_KINDS,
      closeness,
    )
  )
    return null;
  return startRecount(api, {
    ...row,
    requestedBy: behind.id,
    reasons: { closeness },
  });
}

/**
 * Where a recount is news: the town's own race in the town, a race in the
 * town's state it does not vote in at the state, another state's at the
 * nation (the press reads the level from the place).
 */
function recountPlace(api: CoreAPI, row: RecountRow): string {
  const here = town(api);
  if (api.moduleState(ELECTIONS_MODULE_ID).table("contests").get(row.contestId))
    return here.townPlaceId;
  return row.stateKey === here.stateKey
    ? `state:${row.stateKey.slice(row.stateKey.lastIndexOf("-") + 1)}`
    : `national:${row.stateKey}`;
}

/** A recount opens: on the record for the paper, and on the calendar for the day it ends. */
function startRecount(api: CoreAPI, row: RecountRow): RecountRow {
  table(api, "recounts").put(row as unknown as ModuleRow);
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `recount-ends:${row.contestId}:${row.opened}`,
    date: row.ends,
    kind: "recount-ends",
    source: { tag: "SOURCED", citation: row.rule, asOf: api.state.date },
    sourceRecordIds: [row.id],
  });
  api.emit({
    id: `recount-opened:${row.contestId}`,
    date: api.state.date,
    kind: "recount-opened",
    personIds: [row.leaderId, row.trailingId].filter((id) =>
      api.state.people.has(id),
    ),
    placeId: recountPlace(api, row),
    source: { tag: "SOURCED", citation: row.rule, asOf: api.state.date },
    publicRecord: true,
    news: true,
    facts: {
      contestId: row.contestId,
      office: row.office,
      recountId: row.id,
      recount: row.kind,
      leaderId: row.leaderId,
      trailingId: row.trailingId,
      margin: String(row.margin),
      ends: row.ends,
      ...(row.requestedBy ? { requestedBy: row.requestedBy } : {}),
    },
  });
  return row;
}

/**
 * The player's answer on election night: not conceding a count inside the
 * margin the place lets a candidate ask in is the ask (the concession call's
 * reply, which the press puts on the record); conceding declines it.
 */
function answerRecountOffer(
  api: CoreAPI,
  event: Readonly<{ facts?: Readonly<Record<string, unknown>> }>,
): void {
  const facts = event.facts ?? {};
  const row = recountOf(api, String(facts.contestId ?? ""));
  if (row?.status !== "offered" || facts.loserId !== row.trailingId) return;
  if (facts.conceded !== "no") {
    table(api, "recounts").put({
      ...row,
      status: "declined",
    } as unknown as ModuleRow);
    return;
  }
  const opened = api.state.date;
  const ends = addDays(makeIsoDate(opened), row.days);
  startRecount(api, {
    ...row,
    status: "open",
    opened,
    ends,
    requestedBy: row.trailingId,
    sourceIds: [...row.sourceIds, String(facts.replyId ?? "")],
  });
  const result = table(api, "results").get(row.resultId) as unknown as
    ResultRow | undefined;
  if (result?.takesOffice && ends > result.takesOffice)
    table(api, "results").put({
      ...result,
      takesOffice: ends,
    } as unknown as ModuleRow);
}

/**
 * A recount ends: the same count runs again on the result's own parts and
 * the result is certified that day, citing the recount.
 */
function endRecount(api: CoreAPI, recountId: string): void {
  const row = table(api, "recounts").get(recountId) as unknown as
    RecountRow | undefined;
  const result = row
    ? (table(api, "results").get(row.resultId) as unknown as
        ResultRow | undefined)
    : undefined;
  // An earlier day's entry for a recount opened again since waits for its own.
  if (!row || row.status !== "open" || !result || row.ends > api.state.date)
    return;
  // The game records no miscounted ballot, so the count run again on the
  // same ballots gives the same totals and the first count stands.
  // stopgapId: SG-GOV-recount-confirms-count
  api.stopgap("SG-GOV-recount-confirms-count");
  const totals = countTotals(
    Object.keys(result.totals),
    result.namedVotes,
    result.countedVotes,
    result.placeVotes,
  );
  const date = api.state.date;
  table(api, "recounts").put({
    ...row,
    status: "confirmed",
    certifiedOn: date,
  } as unknown as ModuleRow);
  table(api, "results").put({
    ...result,
    totals,
    certifiedOn: date,
  } as unknown as ModuleRow);
  api.emit({
    id: `recount-certified:${row.contestId}`,
    date,
    kind: "recount-certified",
    personIds: [row.leaderId, row.trailingId].filter((id) =>
      api.state.people.has(id),
    ),
    placeId: recountPlace(api, row),
    source: {
      tag: "SOURCED",
      citation: `The recount ${row.id} of ${result.id}`,
      asOf: date,
    },
    publicRecord: true,
    news: true,
    facts: {
      contestId: row.contestId,
      office: row.office,
      recountId: row.id,
      resultId: result.id,
      winnerId: result.winnerId ?? "",
      totals: JSON.stringify(totals),
    },
  });
}

/**
 * A winner whose result a recount still holds waits for the day it ends:
 * the seating goes back on the calendar for then. True when it waits.
 */
function heldByRecount(
  api: CoreAPI,
  raceId: string,
  key: string,
  kind: string,
  sourceRecordId: string,
): boolean {
  const row = recountOf(api, raceId);
  if (row?.status !== "open" || row.ends <= api.state.date) return false;
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `${key}:after-${row.id}:${row.ends}`,
    date: row.ends,
    kind,
    source: { tag: "SOURCED", citation: row.rule, asOf: api.state.date },
    sourceRecordIds: [sourceRecordId],
  });
  return true;
}

/**
 * Keep results, not their history (governing lead; speed, Oct 29): once a
 * town contest's election night has a result, the returns and places of the
 * town's older contests go. Every result stays, and the prior-election
 * records the opening paper reads are a separate table, so they stay whole.
 * A race the town does not vote in keeps its own. With bookkeeping on (tests
 * and proofs) every row stays.
 */
export function dropOlderTownReturns(
  api: CoreAPI,
  contestId: string,
  date: string,
): void {
  const contests = api.moduleState(ELECTIONS_MODULE_ID).table("contests");
  if (!contests.get(contestId)) return;
  const returns = table(api, "returns");
  const places = table(api, "places");
  const results = table(api, "results");
  for (const row of [
    ...(returns.rows() as unknown as { id: string; contestId: string }[]),
  ]) {
    if (row.contestId === contestId || !contests.get(row.contestId)) continue;
    const older = results.get(`result:${row.contestId}`) as unknown as
      { date: string } | undefined;
    if (!older || older.date >= date) continue;
    for (const place of [
      ...(places.query("byContest", [row.contestId]) as unknown as {
        id: string;
      }[]),
    ])
      places.remove(place.id);
    returns.remove(row.id);
  }
}

/** A count's Republican share of the two-party vote, by each candidate's side in its reasons; null where none voted. */
export function republicanShareOf(result: ResultRow): number | null {
  let republican = 0,
    democratic = 0;
  for (const c of result.electorateReasons ?? []) {
    const votes = result.totals[c.id] ?? 0;
    if (c.side > 0) republican += votes;
    else if (c.side < 0) democratic += votes;
  }
  return republican + democratic
    ? republican / (republican + democratic)
    : null;
}

/** One place reporting on election night, and where the race stands after it. */
export interface ReturnsReport {
  readonly placeId: string;
  readonly name: string;
  readonly cast: number;
  readonly votes: Readonly<Record<string, number>>;
  /** Every candidate's total once this place is in. */
  readonly running: Readonly<Record<string, number>>;
  /** The candidate ahead once this place is in; null when even. */
  readonly leaderId: string | null;
  readonly margin: number;
}

/** A contest's returns: the places in the order the night reports them. */
export interface ReturnsRow {
  readonly id: string;
  readonly contestId: string;
  readonly reports: readonly ReturnsReport[];
}

/**
 * Keep each place's votes, so the game can show where the race was won, and
 * the night's returns: the places report smallest first, as a small place's
 * tally is done first, each with the running totals once it is in.
 */
function recordPlaces(
  api: CoreAPI,
  contestId: string,
  places: readonly PlaceResult[],
): void {
  const rows = table(api, "places");
  for (const place of places)
    rows.put({
      ...place,
      id: `place:${contestId}:${place.id}`,
      placeId: place.id,
      contestId,
    } as unknown as ModuleRow);
  const running: Record<string, number> = {};
  for (const place of places)
    for (const id of Object.keys(place.votes)) running[id] = 0;
  const reports = [...places]
    .filter((place) => place.cast > 0)
    .sort((a, b) => a.cast - b.cast || a.id.localeCompare(b.id))
    .map((place): ReturnsReport => {
      for (const [id, votes] of Object.entries(place.votes))
        running[id] = running[id]! + votes;
      const order = Object.entries(running).sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      );
      const margin = (order[0]?.[1] ?? 0) - (order[1]?.[1] ?? 0);
      return {
        placeId: place.id,
        name: place.name,
        cast: place.cast,
        votes: place.votes,
        running: { ...running },
        leaderId: margin > 0 ? order[0]![0] : null,
        margin,
      };
    });
  table(api, "returns").put({
    id: `returns:${contestId}`,
    contestId,
    reports,
  } as unknown as ModuleRow);
}

/** A contest's election-night returns, as the count kept them. */
export function returnsOf(
  api: CoreAPI,
  contestId: string,
): ReturnsRow | undefined {
  return table(api, "returns").get(`returns:${contestId}`) as unknown as
    ReturnsRow | undefined;
}

/** Each place's votes in a contest. */
export function placesOf(
  api: CoreAPI,
  contestId: string,
): readonly (PlaceResult & { placeId: string })[] {
  return table(api, "places").query("byContest", [
    contestId,
  ]) as unknown as (PlaceResult & { placeId: string })[];
}

/** The winner takes the seat on the term's first day; the incumbent's term ends. */
function takeOffice(api: CoreAPI, resultId: string): void {
  const result = table(api, "results").get(resultId) as unknown as ResultRow;
  if (!result?.winnerId) return;
  if (
    heldByRecount(
      api,
      result.contestId,
      `take-office:${result.contestId}`,
      "take-office",
      resultId,
    )
  )
    return;
  const contest = api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .get(result.contestId) as unknown as ContestRow;
  const office = officeById(api, contest.officeId) as unknown as OfficeInput;
  const winner = api.state.people.get(result.winnerId);
  const filing = ballot(api, contest.id).find(
    (f) => f.personId === (result.winnerCandidateId ?? result.winnerId),
  );
  // A named official who isn't a full person yet keeps (or gets) an identity;
  // a person keeps the identity their earlier terms recorded (a drawn
  // official later filled in keeps the gender drawn for them).
  const earlier = winner
    ? (termsOfPerson(api, winner.id) as unknown as TermRow[]).find(
        (t) => t.identity.gender !== "recorded",
      )
    : undefined;
  const identity = winner
    ? {
        givenName: winner.givenName,
        familyName: winner.familyName,
        gender: earlier?.identity.gender ?? "recorded",
        birthDate: winner.birthDate,
        homeState: town(api).stateKey,
      }
    : officialIdentity(api, contest, result.winnerId);
  seatWinner(api, {
    seatId: contest.seatId,
    officeId: contest.officeId,
    personId: winner ? winner.id : null,
    identity,
    party: filing?.party ?? null,
    // A special election's winner serves out the unexpired term; otherwise
    // the term runs to the start of the one elected a full term on.
    endDate: contest.special
      ? contest.special.termEnd
      : contestTermEnd(office, contest),
    reached: contest.special
      ? `elected in a special election ${contest.electionDate}`
      : `elected ${contest.electionDate}`,
    resultId: contest.id,
    title: contest.title,
    winnerId: result.winnerId,
    news: true,
    ...(contest.special ? { vacancyId: contest.special.vacancyId } : {}),
  });
  openNextCycle(api, contest.seatId);
}

/** The regular election a contest decides: a tie's second election keeps its date. */
/**
 * The day a regular contest's winner's term ends: the office's term after the
 * election, or what is left of a held-over seat's term (`ContestRow.termEnd`).
 */
function contestTermEnd(
  office: OfficeInput,
  contest: ContestRow,
): string | null {
  return contest.termEnd ?? termEndAfter(office, regularElectionDate(contest));
}

function regularElectionDate(contest: ContestRow): string {
  return (
    /:(\d{4}-\d{2}-\d{2})(?::second)+$/.exec(contest.id)?.[1] ??
    contest.electionDate
  );
}

function officialIdentity(
  api: CoreAPI,
  contest: ContestRow,
  candidateId: string,
) {
  const loaded = api
    .moduleState(OFFICES_MODULE_ID)
    .table("loaded")
    .get("town") as unknown as { worldSeed: string };
  const drawn = drawOfficialIdentity({
    worldSeed: loaded.worldSeed,
    seatKey: candidateId,
    stateUsps: town(api).stateKey.slice(3),
    role: "state-executive-challenger",
    referenceDate: api.state.date,
  });
  return {
    givenName: drawn.givenName,
    familyName: drawn.familyName,
    gender: drawn.gender,
    birthDate: drawn.birthDate,
    homeState: town(api).stateKey,
  };
}

/** Why one named voter voted as they did. */
export function ballotOf(
  api: CoreAPI,
  contestId: string,
  voterId: string,
): BallotRow | null {
  return (
    (table(api, "ballots").get(`ballot:${contestId}:${voterId}`) as unknown as
      BallotRow | undefined) ?? null
  );
}

/**
 * Keep results, not their history (owner, Oct 7, Nov 5, Nov 8): a race's
 * counted ballots (every counted voter's turnout, split and reasons) are
 * read only by the "why did this resident vote so" lookups (`countedBallotOf`,
 * `countedBallotsOf`); the race's result, returns and the named voters'
 * ballots stay. In play, when a new race's counted ballots are kept, those
 * of races more than countedBallotRetentionDays past go. Kept, they were
 * 80 MB in 45 rows at Montpelier, Vermont, year 4 (Nov 9, 2026). With
 * bookkeeping on (tests, proofs) every row stays.
 */
export function dropOldCountedBallots(api: CoreAPI): void {
  const rows = table(api, "countedBallots");
  const cutoff = new Date(`${api.state.date}T00:00:00Z`);
  cutoff.setUTCDate(
    cutoff.getUTCDate() - api.parameter("countedBallotRetentionDays"),
  );
  const before = cutoff.toISOString().slice(0, 10);
  for (const row of [
    ...(rows.rows() as unknown as { id: string; date: string }[]),
  ])
    if (row.date < before) rows.remove(row.id);
}

function countedRow(
  api: CoreAPI,
  contestId: string,
): CountedBallotsRow | undefined {
  return table(api, "countedBallots").get(`counted:${contestId}`) as unknown as
    CountedBallotsRow | undefined;
}

/** The engine's own reading of one kept counted ballot. */
/** What a counted voter's group has heard or lived on each question, where it has moved them (null where nothing has). */
function heardOn(
  profile: StanceProfile,
  questions: readonly string[],
): Readonly<Record<string, number>> | null {
  let heard: Record<string, number> | null = null;
  for (const question of questions) {
    const shift = profile.heard?.(question) ?? 0;
    if (shift) (heard ??= {})[question] = shift;
  }
  return heard;
}

/** A profile whose heard term is the values read for the ballot (none where nothing has moved the voter). */
function keptHeard(
  profile: StanceProfile,
  heard: Readonly<Record<string, number>> | null,
): StanceProfile {
  return {
    ...profile,
    heard: heard ? (question: string) => heard[question] ?? 0 : undefined,
  };
}

/**
 * The stance profile a kept counted ballot was read with: the voter's faith
 * and degree, the world's country view, their circumstances and what their
 * group had heard, so a ballot read back has the appeal the count decided by.
 * A row kept before a column was reads without it.
 */
function keptProfile(row: CountedBallotsRow, i: number): StanceProfile | null {
  const heard = row.heard?.[i];
  const faith =
    row.faith && row.college && Number.isFinite(row.faith[i])
      ? {
          faithFromAverage: row.faith[i]!,
          ...(Number.isFinite(row.college[i])
            ? { collegeFromAverage: row.college[i]! }
            : {}),
        }
      : null;
  const life = row.life?.[i] ?? undefined;
  if (row.seed === undefined && !life && !heard) return faith;
  const kept: StanceProfile = {
    ...faith,
    ...(row.seed === undefined ? {} : { seed: row.seed }),
    ...(life ? { life } : {}),
  };
  return heard ? keptHeard(kept, heard) : kept;
}

export function countedBallotAt(
  row: CountedBallotsRow,
  i: number,
): CountedBallotRow {
  return {
    id: `ballot:${row.contestId}:${row.voterIds[i]!}`,
    contestId: row.contestId,
    voterId: row.voterIds[i]!,
    date: row.date,
    counted: true,
    turnout: row.voted[i]!,
    turnoutReasons: {
      duty: row.duty[i]!,
      interest: row.interest[i]!,
      cost: row.cost[i]!,
      propensity: row.voted[i]!,
    },
    split: Object.fromEntries(
      row.field.map((f, j) => [f.id, row.split[i]?.[j] ?? 0]),
    ),
    appeal: countedAppeal(row.lean[i]!, row.field, {
      inTown: true,
      local: true,
      incumbentLean: row.incumbentLean[i]!,
      trust: row.trust?.[i] ?? 1,
      ballotForm: i,
      pledges: row.pledges?.[i] ?? undefined,
      warmths: row.warmths?.[i] ?? undefined,
      endorsed: row.endorsed?.[i] ?? undefined,
      divides: true,
      profile: keptProfile(row, i),
    }),
    basis: "party-name-incumbency",
    lean: row.lean[i]!,
    weight: row.weight?.[i] ?? 1,
  };
}

/** Why one counted resident voted as they did: their ballot and its reasons. */
export function countedBallotOf(
  api: CoreAPI,
  contestId: string,
  voterId: string,
): CountedBallotRow | null {
  const row = countedRow(api, contestId);
  const i = row ? row.voterIds.indexOf(voterId) : -1;
  return row && i >= 0 ? countedBallotAt(row, i) : null;
}

/** Every counted resident's ballot in a contest, with its reasons. */
export function countedBallotsOf(
  api: CoreAPI,
  contestId: string,
): readonly CountedBallotRow[] {
  const row = countedRow(api, contestId);
  return row ? row.voterIds.map((_, i) => countedBallotAt(row, i)) : [];
}

/**
 * Whether a person was on a count's roll: a named voter the count gave a
 * ballot in the contest, cast or not (every eligible adult in its ward, or
 * in town for an at-large or wider seat). The press reads it for who a
 * race's result concerns.
 */
export function onContestRoll(
  api: CoreAPI,
  contestId: string,
  personId: string,
): boolean {
  return !!table(api, "ballots").get(`ballot:${contestId}:${personId}`);
}

export function resultOf(api: CoreAPI, contestId: string): ResultRow | null {
  return (
    (table(api, "results").get(`result:${contestId}`) as unknown as
      ResultRow | undefined) ?? null
  );
}

export { campaignFor };

// ---- The races the town doesn't vote in (M2-10) ----
//
// Every state and federal seat the town only sees from afar is elected on the
// real general election day, and its winner seated on the real date, by this
// same engine. Each race is counted on the one engine for everyone the world
// doesn't name (`electorate.ts`), at a coarser level: its places (a House
// district, a state's counties for the Senate, a governor and the presidency,
// a state legislative district's share of its state; `electorate-places.ts`)
// vote as the town's counted residents would on each place's own 2024 lean,
// weighted to its eligible voters. Nothing is rolled.

/** Whether this world counts the races the town doesn't vote in. */
export function worldRacesOpen(api: CoreAPI): boolean {
  return (
    api.state.modules.has(VOTING_MODULE_ID) &&
    table(api, "world").get("open") !== undefined
  );
}

/**
 * A race the town doesn't vote in: its seat, the lean of its places and who
 * won. Its count (each party's votes, each candidate's reasons, every
 * place's votes and the night's returns) is the one count's result record,
 * `resultId`.
 */
export interface RaceRow {
  readonly id: string;
  readonly seatId: string;
  readonly office: string;
  readonly date: string;
  readonly incumbentParty: string | null;
  /** The Republican two-party share of its places' 2024 vote. */
  readonly lean: number;
  readonly winnerParty: string;
  readonly seatedOn: string;
  readonly leanSource: string;
  /** An office whose ballot carries no party labels. */
  readonly nonpartisan?: boolean;
  /** The race's count, kept by the one count writer (`resultOf`). */
  readonly resultId: string;
  /** Each major party's votes and the ballots cast, kept on the row so they outlive the count (`foldOutsideRaces`). */
  readonly votes?: { readonly republican: number; readonly democratic: number };
  readonly cast?: number;
  /** The seat's older races, folded into its newest seated race row (`foldOutsideRaces`). */
  readonly past?: SeatRacePast;
}

/** One folded race of a seat: what its readers read of the race row and its count. */
export interface FoldedRace {
  readonly id: string;
  readonly seatId: string;
  readonly office: string;
  readonly date: string;
  readonly incumbentParty: string | null;
  readonly winnerParty: string;
  readonly seatedOn: string;
  readonly republican: number;
  readonly democratic: number;
  readonly cast: number;
}

/** A seat's folded races: how many, the wins by party, the flips, and each race, oldest first. */
export interface SeatRacePast {
  readonly races: number;
  readonly wins: Readonly<Record<string, number>>;
  readonly flips: number;
  readonly lastFlip: string | null;
  readonly entries: readonly FoldedRace[];
}

/** A count by its result record's id (`ResultRow.id`). */
export function countRecord(api: CoreAPI, resultId: string): ResultRow | null {
  return (
    (table(api, "results").get(resultId) as unknown as ResultRow | undefined) ??
    null
  );
}

/** A race's count: the one count writer's result record. */
export function raceResult(api: CoreAPI, race: RaceRow): ResultRow | null {
  return countRecord(api, race.resultId);
}

/** Each major party's votes in a race the town doesn't vote in. */
export function raceVotes(
  api: CoreAPI,
  race: RaceRow,
): { readonly republican: number; readonly democratic: number } {
  if (race.votes) return race.votes;
  const totals = raceResult(api, race)?.totals ?? {};
  return {
    republican: totals["party:R"] ?? 0,
    democratic: totals["party:D"] ?? 0,
  };
}

/** A race's Republican two-party share: its count's, else its places' lean where no one was counted. */
export function raceShare(api: CoreAPI, race: RaceRow): number {
  if (race.votes) {
    const { republican, democratic } = race.votes;
    return republican + democratic
      ? republican / (republican + democratic)
      : race.lean;
  }
  const result = raceResult(api, race);
  return (result && republicanShareOf(result)) ?? race.lean;
}

/**
 * How far ahead the seat's newest counted race finished, as a share of the
 * votes cast: the lead of its first place over its second, from the race's
 * own count. A seat whose races the town doesn't vote in reads its race
 * rows' major-party votes; a town seat reads its newest counted contest's
 * totals. Zero where the seat has no counted race (a seat with no standing
 * is an open race).
 */
export function seatLastMargin(api: CoreAPI, seatId: string): number {
  const lead = (votes: readonly number[]): number => {
    const sorted = [...votes].sort((a, b) => b - a);
    const cast = sorted.reduce((sum, n) => sum + n, 0);
    return cast > 0 ? ((sorted[0] ?? 0) - (sorted[1] ?? 0)) / cast : 0;
  };
  const races = (
    table(api, "races").query("bySeat", [seatId]) as unknown as RaceRow[]
  )
    .filter((race) => race.seatedOn <= api.state.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const race = races.at(-1);
  if (race) {
    const { republican, democratic } = raceVotes(api, race);
    return lead([republican, democratic]);
  }
  const contests = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .query("bySeat", [seatId]) as unknown as {
      id: string;
      electionDate: string;
    }[]
  )
    .filter((contest) => contest.electionDate <= api.state.date)
    .sort((a, b) => a.electionDate.localeCompare(b.electionDate));
  for (let at = contests.length - 1; at >= 0; at -= 1) {
    const result = resultOf(api, contests[at]!.id);
    if (result) return lead(Object.values(result.totals));
  }
  return 0;
}

/** The seat a race id names: `race:<seat>:<year>` or `race:<seat>:<date>:special`. */
function seatOfRaceId(id: string): string | null {
  const m = /^race:(.+?):(\d{4}|\d{4}-\d{2}-\d{2}:special)$/.exec(id);
  return m ? m[1]! : null;
}

/**
 * A race the town doesn't vote in, by its id: its row, or, once folded, its
 * entry in its seat's newest race row (OWNER-DECISIONS, Nov 1 23:40: a folded
 * race is found by its id inside its seat's summary).
 */
export function raceById(
  api: CoreAPI,
  id: string,
): RaceRow | FoldedRace | null {
  if (!api.state.modules.has(VOTING_MODULE_ID)) return null;
  const row = table(api, "races").get(id) as unknown as RaceRow | undefined;
  if (row) return row;
  const seatId = seatOfRaceId(id);
  if (!seatId) return null;
  for (const held of table(api, "races").query("bySeat", [
    seatId,
  ]) as unknown as RaceRow[]) {
    const entry = held.past?.entries.find((e) => e.id === id);
    if (entry) return entry;
  }
  return null;
}

/**
 * Old outside races fold (core-long-run-election-and-term-rows, the laws
 * lead's answer of Nov 2): on a general election day, every race the town
 * doesn't vote in (picked by its `race:` id, never by following a resultId:
 * the presidency's row carries the town's own count) that was counted
 * strictly before the previous general election drops its count, its
 * places and its returns, its votes already kept on its row; and each
 * seat's older race rows fold into the seat's newest seated race row as a
 * summary. A race whose winner is not yet seated, and every presidential
 * row and count, is kept whole.
 */
export function foldOutsideRaces(api: CoreAPI, before: string): void {
  const today = api.state.date;
  const races = table(api, "races");
  const seated = (r: RaceRow) => r.seatedOn < today;
  const old = (races.rows() as unknown as RaceRow[]).filter(
    (r) => r.id.startsWith("race:") && r.date < before && seated(r),
  );
  const seats = new Set<string>();
  for (const race of old) {
    seats.add(race.seatId);
    if (!race.votes) {
      const counted = raceResult(api, race);
      races.put({
        ...race,
        votes: raceVotes(api, race),
        cast: counted?.placesCast ?? counted?.electorate ?? 0,
      } as unknown as ModuleRow);
    }
    table(api, "results").remove(`result:${race.id}`);
    table(api, "returns").remove(`returns:${race.id}`);
    for (const place of table(api, "places").query("byContest", [race.id]))
      table(api, "places").remove(place.id);
  }
  for (const seatId of [...seats].sort()) {
    const rows = [
      ...(races.query("bySeat", [seatId]) as unknown as RaceRow[]),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    const newest = rows.filter(seated).at(-1);
    if (!newest) continue;
    const folding = rows.filter(
      (r) =>
        r.id !== newest.id &&
        r.id.startsWith("race:") &&
        r.date < before &&
        seated(r),
    );
    if (!folding.length) continue;
    const entries: FoldedRace[] = [...(newest.past?.entries ?? [])];
    for (const r of folding) {
      entries.push(...(r.past?.entries ?? []));
      entries.push({
        id: r.id,
        seatId: r.seatId,
        office: r.office,
        date: r.date,
        incumbentParty: r.incumbentParty,
        winnerParty: r.winnerParty,
        seatedOn: r.seatedOn,
        republican: r.votes?.republican ?? 0,
        democratic: r.votes?.democratic ?? 0,
        cast: r.cast ?? 0,
      });
    }
    entries.sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );
    const wins: Record<string, number> = {};
    let flips = 0,
      lastFlip: string | null = null;
    for (const e of entries) {
      if (e.winnerParty) wins[e.winnerParty] = (wins[e.winnerParty] ?? 0) + 1;
      if (
        e.incumbentParty &&
        e.winnerParty &&
        e.winnerParty !== e.incumbentParty
      ) {
        flips += 1;
        lastFlip = e.date;
      }
    }
    races.put({
      ...newest,
      past: { races: entries.length, wins, flips, lastFlip, entries },
    } as unknown as ModuleRow);
    for (const r of folding) races.remove(r.id);
  }
}

/**
 * Put the races the town doesn't vote in on the voting engine's calendar:
 * every state and federal seat it sees from afar, and the presidency's
 * electors (M2-10). The same count and the same term writer as the town's
 * own races.
 */
export function openWorldRaces(core: CoreState): void {
  if (!core.modules.has(VOTING_MODULE_ID)) registerModule(core, VOTING_MODULE);
  const api = coreAPI(core);
  table(api, "world").put({
    id: "open",
    since: core.date,
  } as unknown as ModuleRow);
  rememberOpeningElectorate(api);
  let year = Number(core.date.slice(0, 4));
  if (novemberGeneralElectionDay(year) <= core.date) year += 1;
  scheduleElection(api, nextRaceYear(api, year));
}

/**
 * The first general election from `from`: every even year, and an odd year
 * when a seat the world counts is up then (New Jersey's and Virginia's
 * legislatures and governors, among others, are elected in odd years).
 */
function nextRaceYear(api: CoreAPI, from: number): number {
  let year = from;
  while (year % 2 === 1 && !racesIn(api, year).length) year += 1;
  return year;
}

/**
 * Whether the voting engine can count a race in a place: its electorate has
 * counted places on record. A territory's has none (no presidential vote or
 * county places), so its races are not run.
 */
export function countedPlace(api: CoreAPI, stateKey: string): boolean {
  return statePlaces(stateKey.slice(3), api.state.seed).length > 0;
}

function scheduleElection(api: CoreAPI, year: number): void {
  const date = novemberGeneralElectionDay(year);
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `general:${year}`,
    date,
    kind: "general-election",
    source: {
      tag: "SOURCED",
      citation:
        "2 U.S.C. § 7; 3 U.S.C. § 1 (the Tuesday after the first Monday in November)",
      asOf: api.state.date,
    },
    sourceRecordIds: [String(year)],
  });
}

const electors = electorsData as unknown as {
  toWin: number;
  states: Record<string, number>;
};
/** The vacancy a special race fills and the end of the term it serves. */
interface SpecialRace {
  readonly vacancyId: string;
  readonly termEnd: string | null;
}

/** A party's candidate in a special race, named. */
interface SpecialCandidate {
  readonly party: string;
  readonly side: number;
  readonly incumbent: boolean;
  readonly identity: TermRow["identity"];
}

interface Race {
  readonly seatId: string;
  readonly office: string;
  readonly usps: string;
  /** A House district's two-digit code. */
  readonly code: string;
  readonly incumbentParty: string | null;
  readonly leanSource: string;
  readonly seatedOn: string;
  /** The office's ballot carries no party labels: the count's side decides, the seated holder has no party. */
  readonly nonpartisan?: boolean;
  readonly offices?: {
    readonly seatId: string;
    readonly officeId: string;
    readonly termYears: number | null;
  };
}

function raceWork(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  if (work.kind === "general-election") {
    const year = Number(work.sourceRecordIds[0]);
    // The races counted before the previous general election fold first.
    const held = table(api, "world").get("generals") as unknown as
      { last: string } | undefined;
    if (held) foldOutsideRaces(api, held.last);
    table(api, "world").put({
      id: "generals",
      last: api.state.date,
    } as unknown as ModuleRow);
    scheduleElection(api, nextRaceYear(api, year + 1));
    // A ticket office is decided with its governor's race, counted first.
    const races = racesIn(api, year);
    for (const race of [
      ...races.filter((r) => !onGovernorTicket(api, r)),
      ...races.filter((r) => onGovernorTicket(api, r)),
    ])
      decide(api, race, year);
    if (year % 4 === 0)
      api.moduleCalendar(VOTING_MODULE_ID).schedule({
        key: `electors:${year}`,
        date: electorsMeet(year),
        kind: "electors-meet",
        source: {
          tag: "SOURCED",
          citation:
            "3 U.S.C. § 7 (electors meet the first Tuesday after the second Wednesday in December)",
          asOf: api.state.date,
        },
        sourceRecordIds: [String(year)],
      });
    return;
  }
  if (work.kind === SPECIAL_KIND) decideSpecial(api, work);
  if (work.kind === "seat-winner")
    seatRaceWinner(api, work.sourceRecordIds[0]!);
  if (work.kind === "electors-meet")
    electoralCollege(api, Number(work.sourceRecordIds[0]));
  if (work.kind === "contingent-election")
    decideContingent(api, Number(work.sourceRecordIds[0]));
  if (work.kind === "inauguration") inaugurate(api, work.sourceRecordIds[0]!);
}

const SPECIAL_KIND = "special-race";

/** The winner takes the seat the day after the count. */
const dayAfter = (date: string) => addDays(makeIsoDate(date), 1);

/**
 * What a seat outside the town is, for a special election: its office's kind
 * and state, where the world's races count it. A House seat, a senator, a
 * state legislator and another place's statewide executive are counted (a
 * place with no counted electorate, a territory, is not, as in the general
 * election); a seat the offices engine keeps no term for (another state's
 * member of Congress) is named by its vacancy. Null for any other seat: the
 * town's own seats are the voting engine's contests.
 */
function specialSeatKind(
  api: CoreAPI,
  seatId: string,
  unheld?: { readonly stateKey: string; readonly officeKind: string },
): { kind: string; stateKey: string; jurisdiction: string } | null {
  if (unheld)
    return unheld.officeKind === "us-house" || unheld.officeKind === "us-senate"
      ? {
          kind: unheld.officeKind,
          stateKey: unheld.stateKey,
          jurisdiction: unheld.stateKey,
        }
      : null;
  const seat = seatById(api, seatId) as unknown as
    { coversTown: boolean; officeId: string } | undefined;
  const office = seat
    ? (officeById(api, seat.officeId) as unknown as
        | {
            kind: string;
            elected: boolean;
            level: string;
            jurisdiction: string;
          }
        | undefined)
    : undefined;
  if (!seat || !office?.elected || seat.coversTown) return null;
  // The town's own seats are the voting engine's.
  if (townSeats(api).some((entry) => entry.seat.id === seatId)) return null;
  const house = office.kind === "us-house";
  const counted =
    office.kind === "us-senate" ||
    office.kind.startsWith("legislature-") ||
    isOutsideOffice(api, office);
  if (!house && !counted) return null;
  // A territory has no counted electorate: its seats are not raced.
  if (!house && !countedPlace(api, office.jurisdiction)) return null;
  return {
    kind: office.kind,
    stateKey: office.jurisdiction,
    jurisdiction: office.jurisdiction,
  };
}

/**
 * A vacancy in a seat outside the town (a House district, a senator, a state
 * legislative district, another place's statewide executive, another state's
 * member of Congress) is filled by a real race: on the special election day
 * its places vote as they do in the general election, between the two major
 * parties' named candidates, and the winner serves the unexpired term.
 * Returns false for any other seat, which the other engines or the
 * stand-in fill.
 */
function openSpecialRace(
  api: CoreAPI,
  input: {
    readonly vacancyId: string;
    readonly seatId: string;
    readonly electionDate: string;
    readonly termEnd: string | null;
    readonly unheld?: {
      readonly stateKey: string;
      readonly officeKind: string;
    };
  },
): boolean {
  if (!worldRacesOpen(api)) return false;
  if (!specialSeatKind(api, input.seatId, input.unheld)) return false;
  // A special election whose day has already come is held the day after
  // (the calendar takes only a day not yet run).
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `special:${input.vacancyId}:${input.electionDate}`,
    date:
      input.electionDate > api.state.date
        ? input.electionDate
        : dayAfter(api.state.date),
    kind: SPECIAL_KIND,
    source: {
      tag: "SOURCED",
      citation: `Special election for ${input.vacancyId}`,
      asOf: api.state.date,
    },
    sourceRecordIds: [
      input.vacancyId,
      input.seatId,
      ...(input.termEnd ? [input.termEnd] : []),
    ],
  });
  return true;
}

/** Count a special race on its election day. */
function decideSpecial(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  const [vacancyId, seatId, termEnd] = work.sourceRecordIds;
  const vacancy = vacancyById(api, vacancyId!) as unknown as
    | {
        status: string;
        unheld?: { stateKey: string; officeKind: string };
      }
    | undefined;
  if (!vacancy || vacancy.status !== "awaiting-election") return;
  const year = Number(api.state.date.slice(0, 4));
  const special = { vacancyId: vacancyId!, termEnd: termEnd || null };
  // A seat the offices engine keeps no term for: its race is named by the
  // vacancy, and its last holder's party is the seat's side.
  if (vacancy.unheld) {
    const kind = vacancy.unheld.officeKind;
    const code =
      kind === "us-house" ? (seatId!.split(":").at(-1) ?? "00") : "00";
    decide(
      api,
      {
        seatId: seatId!,
        office: kind,
        usps: vacancy.unheld.stateKey.slice(3),
        code,
        incumbentParty: lastUnheldParty(api, seatId!),
        leanSource:
          kind === "us-house"
            ? "2024 House vote in the district"
            : "2024 presidential vote in the state's counties",
        seatedOn: dayAfter(api.state.date),
      },
      year,
      special,
    );
    return;
  }
  const seat = seatById(api, seatId!) as unknown as
    | {
        id: string;
        officeId: string;
        district: string | null;
        electionYear?: number;
      }
    | undefined;
  const office = seat
    ? (officeById(api, seat.officeId) as unknown as
        | { kind: string; termYears: number | null; jurisdiction?: string }
        | undefined)
    : undefined;
  if (!seat || !office) return;
  const race = seatRace(api, seat, office, year);
  // Another place's office elected without party labels is counted by the
  // places' lean and its winner takes the seat with no party.
  const nonpartisan =
    isOutsideOffice(api, office) &&
    !office.kind.startsWith("legislature-") &&
    !partisanBallot(office.jurisdiction!, office.kind);
  decide(
    api,
    {
      ...race,
      seatedOn: dayAfter(api.state.date),
      ...(nonpartisan ? { nonpartisan: true } : {}),
    },
    year,
    special,
  );
}

/**
 * The two parties' candidates in a special race, each with a name drawn from
 * the race's id: the party of the seat's holder stands its holder.
 */
function specialCandidates(
  api: CoreAPI,
  race: Race,
  parties: readonly { party: string; side: number; incumbent: boolean }[],
  raceId: string,
): readonly SpecialCandidate[] {
  const offices = api.moduleState(OFFICES_MODULE_ID);
  const holder = (
    servingTermsOnSeat(api, race.seatId) as unknown as TermRow[]
  )[0];
  const loaded = offices.table("loaded").get("town") as unknown as {
    worldSeed: string;
  };
  const stateKey = `US-${race.usps}`;
  return parties.map((c) => {
    if (holder && holder.party === c.party)
      return {
        party: c.party,
        side: c.side,
        incumbent: true,
        identity: holder.identity,
      };
    const drawn = drawOfficialIdentity({
      worldSeed: loaded.worldSeed,
      seatKey: `${raceId}:${c.party}`,
      stateUsps: race.usps,
      role: "state-executive-challenger",
      referenceDate: api.state.date,
    });
    return {
      party: c.party,
      side: c.side,
      incumbent: false,
      identity: {
        givenName: drawn.givenName,
        familyName: drawn.familyName,
        gender: drawn.gender,
        birthDate: drawn.birthDate,
        homeState: stateKey,
      },
    };
  });
}

/** The first Tuesday after the second Wednesday in December. */
export function electorsMeet(year: number): string {
  // The Tuesday after a Wednesday is six days on.
  return addDays(nthWeekdayOfMonth(year, 12, 3, 2), 6);
}

export interface PresidentialRow {
  readonly id: string;
  readonly year: number;
  readonly states: readonly {
    readonly stateKey: string;
    readonly electors: number;
    /** The Republican two-party share of the state's counties' 2024 vote. */
    readonly lean: number;
    /** The state's popular vote, kept by the one count writer. */
    readonly resultId: string | null;
    readonly winnerSide: number;
    readonly from: string;
  }[];
  readonly electoral: {
    readonly republican: number;
    readonly democratic: number;
  };
  readonly winnerParty: string;
  readonly winnerId: string;
  /** The vice president's party, or null when no vice president takes office with the president. */
  readonly vicePresidentParty: string | null;
  /** Who acts as president when the House chose no one (amend. XX, § 3). */
  readonly acting?: "vice-president-elect" | "speaker";
  /** Set when no ticket won a majority of the electors: the House and the Senate choose in January. */
  readonly contingent?: {
    readonly status: "pending" | "decided" | "deadlocked";
    readonly recordId: string;
    readonly on: string;
  };
  readonly inauguration: string;
}

/**
 * The electors vote: each state's electors go to its statewide winner. The
 * town's state is its own popular vote, counted from named and counted
 * voters and the state's counties (voting.ts); every other state is counted
 * in its own counties on the same engine, with the same candidates where the
 * town's ballot names them. A majority of electors (270) wins; a tie goes to
 * the House, voting by state delegation, and the Senate chooses the vice
 * president (U.S. Const. amend. XII), in January once the new Congress sits
 * (`decideContingent`). `toWin` is the majority the law sets; a test may pass
 * a higher one to force a split.
 */
export function electoralCollege(
  api: CoreAPI,
  year: number,
  toWin: number = electors.toWin,
): void {
  const { stateKey } = lawChain(api);
  const town = townPresidentialVote(api, year);
  const date = api.state.date;
  const conditions = raceConditions(api, {
    federal: true,
    family: "president",
    cycle: "presidential",
    raceVotes: 0,
    townPlaceId: null,
    electionDate: date,
  });
  const holder = presidentSide(api);
  const sample = sampleFor(api, date);
  const change = electorateChange(api);
  const states = Object.entries(electors.states).map(([key, count]) => {
    const own = key === stateKey && town ? town.republicanShare : null;
    const places =
      own === null
        ? keptPlaces(
            api,
            key.slice(3),
            statePlaces(key.slice(3), api.state.seed),
          )
        : [];
    const votes = places.reduce((s, b) => s + b.votes2024, 0);
    const lean = votes
      ? places.reduce((s, b) => s + b.votes2024 * b.rightShare, 0) / votes
      : 0.5;
    const field = town?.inputs.length
      ? town.inputs
      : [-1, 1].map((side) =>
          candidateInputs(api, {
            id: `party:${side > 0 ? "R" : "D"}`,
            party: nationalParty(side),
            filingId: null,
            incumbent: false,
            seatParty: null,
            raceLean: 2 * lean - 1,
            side,
            seatSide: holder,
          }),
        );
    let share = own;
    let resultId = own === null ? null : town!.resultId;
    if (share === null) {
      const stateConditions = ownConditionsOf(api, key.slice(3));
      const statePlacesCounted = coarse(
        places,
        key === stateKey,
        change,
        holder ? stateConditions.appeal : 0,
      );
      const { reasons, counted } = countParties(
        sample,
        statePlacesCounted,
        field,
        { ...conditions, raceVotes: votes },
        townIncumbentLean(api),
      );
      carryCount(api, {
        contestId: `presidential:${year}:${key}`,
        date,
        election: year,
        sample,
        places: statePlacesCounted,
        holderSide: holder,
        counted: counted.places,
        sideOf: (id) => field.find((c) => c.id === id)?.side ?? 0,
        conditions: stateConditions,
      });
      // The state's popular vote is a count like any other: kept by the one
      // writer, its winner the side its electors go to.
      const result = keepCount(api, {
        id: `presidential:${year}:${key}`,
        date,
        candidates: field.map((c) => c.id),
        wider: counted,
        reasons,
        // The ticket the state's electors go to: the leading candidate of
        // the side with more of the two-party vote.
        decide: (ranked) => {
          const sideOfId = (id: string) =>
            field.find((c) => c.id === id)?.side ?? 0;
          let r = 0,
            d = 0;
          for (const [id, n] of ranked)
            if (sideOfId(id) > 0) r += n;
            else if (sideOfId(id) < 0) d += n;
          const side = r > d ? 1 : d > r ? -1 : 0;
          return side
            ? (ranked.find(([id]) => sideOfId(id) === side)?.[0] ?? null)
            : null;
        },
        winnerOf: (id) => id,
        takesOffice: `${year + 1}-01-20`,
        stateKey: key,
        office: "President",
      });
      resultId = result.id;
      share = republicanShareOf(result) ?? lean;
    }
    return {
      stateKey: key,
      electors: count,
      lean,
      resultId,
      winnerSide: share > 0.5 ? 1 : share < 0.5 ? -1 : 0,
      from:
        own !== null
          ? "the state's own count"
          : "the state's counties, counted on the election engine",
    };
  });
  const republican = states
    .filter((s) => s.winnerSide > 0)
    .reduce((a, s) => a + s.electors, 0);
  const democratic = states
    .filter((s) => s.winnerSide < 0)
    .reduce((a, s) => a + s.electors, 0);
  let side = republican >= toWin ? 1 : democratic >= toWin ? -1 : 0;
  // No majority: the sitting president's side holds the row until the House
  // and the Senate choose, in January (`decideContingent`).
  const split = side === 0;
  if (split) side = holder;
  const winnerParty = nationalParty(side);
  const winnerId =
    town?.candidates.find((c) => partySide(c.party) === side)?.personId ??
    `official:president:${year}:${winnerParty}`;
  const contingentOn = `${year + 1}-${String(contingentData.meets.month).padStart(2, "0")}-${String(contingentData.meets.day).padStart(2, "0")}`;
  const row: PresidentialRow = {
    id: `presidential:${year}`,
    year,
    states,
    electoral: { republican, democratic },
    winnerParty,
    winnerId,
    vicePresidentParty: winnerParty,
    ...(split
      ? {
          contingent: {
            status: "pending" as const,
            recordId: `contingent:${year}`,
            on: contingentOn,
          },
        }
      : {}),
    inauguration: `${year + 1}-01-20`,
  };
  table(api, "races").put({
    ...row,
    seatId: "seat:US:president",
    office: "president",
    date: api.state.date,
  } as unknown as ModuleRow);
  const calendar = api.moduleCalendar(VOTING_MODULE_ID);
  if (!calendar.get(`inauguration:${year + 1}`))
    calendar.schedule({
      key: `inauguration:${year + 1}`,
      date: row.inauguration,
      kind: "inauguration",
      source: {
        tag: "SOURCED",
        citation: "U.S. Const. amend. XX, § 1 (noon, January 20)",
        asOf: api.state.date,
      },
      sourceRecordIds: [row.id],
    });
  if (split && !calendar.get(`contingent:${year + 1}`))
    calendar.schedule({
      key: `contingent:${year + 1}`,
      date: contingentOn,
      kind: "contingent-election",
      source: {
        tag: "SOURCED",
        citation:
          "U.S. Const. amend. XII; 3 U.S.C. § 15 (the Congress meets January 6)",
        asOf: api.state.date,
      },
      sourceRecordIds: [String(year)],
    });
}

/**
 * January 6: no ticket won a majority of the electors, so the House chooses
 * the president by state delegation and the Senate the vice president. Every
 * member's vote and the parts of it are kept (the `contingent` table); the
 * presidency row takes the choice, or the one who acts when the House
 * chose no one by the start of the term.
 */
function decideContingent(api: CoreAPI, year: number): void {
  const row = table(api, "races").get(`presidential:${year}`) as unknown as
    PresidentialRow | undefined;
  if (!row?.contingent || row.contingent.status !== "pending") return;
  const result = contingentElection(api, {
    year,
    electors: Object.fromEntries(
      row.states.map((state) => [state.stateKey, state.winnerSide]),
    ),
    // A contingent election votes by state delegation: places with
    // electors but no House delegation (from the data) have no vote.
    states: row.states.filter(
      (state) => !electorsData.withoutHouseDelegation.includes(state.stateKey),
    ).length,
  });
  table(api, "contingent").put({
    id: row.contingent.recordId,
    ...result,
  } as unknown as ModuleRow);
  const town = townPresidentialVote(api, year);
  // The sitting president's side stands in only when nobody could act.
  const side = result.presidentSide || presidentSide(api);
  const winnerParty = nationalParty(side);
  const decided = result.house.chosenSide !== 0;
  table(api, "races").put({
    ...row,
    winnerParty,
    winnerId:
      town?.candidates.find((c) => partySide(c.party) === side)?.personId ??
      `official:president:${year}:${winnerParty}`,
    vicePresidentParty: result.vicePresidentSide
      ? nationalParty(result.vicePresidentSide)
      : null,
    ...(result.acting ? { acting: result.acting } : {}),
    contingent: {
      ...row.contingent,
      status: decided ? "decided" : "deadlocked",
    },
    seatId: "seat:US:president",
    office: "president",
    date: row.contingent.on,
  } as unknown as ModuleRow);
}

/** The town's state's count of the presidential race, where the town voted on it. */
function townPresidentialVote(
  api: CoreAPI,
  year: number,
): {
  republicanShare: number;
  /** The town's count of the race. */
  resultId: string;
  candidates: { personId: string; party: string | null }[];
  /** The same candidates as every other state's voters see them. */
  inputs: CandidateInputs[];
} | null {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return null;
  const contests = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[]
  ).filter(
    (c) =>
      c.officeId === "office:US:president" &&
      c.electionDate.startsWith(String(year)),
  );
  for (const contest of contests) {
    const result = resultOf(api, contest.id);
    if (!result) continue;
    const candidates = ballot(api, contest.id).map((f) => ({
      personId: f.personId,
      party: f.party ?? null,
    }));
    let r = 0;
    let d = 0;
    for (const c of candidates) {
      const side = partySide(c.party);
      if (side > 0) r += result.totals[c.personId] ?? 0;
      if (side < 0) d += result.totals[c.personId] ?? 0;
    }
    const lean = r + d ? r / (r + d) : 0.5;
    const inputs = ballot(api, contest.id).map((f) =>
      candidateInputs(api, {
        id: f.personId,
        party: f.party ?? null,
        filingId: f.id,
        incumbent:
          (result.electorateReasons?.find((c) => c.id === f.personId)
            ?.incumbency ?? 0) > 0,
        seatParty: null,
        raceLean: 2 * lean - 1,
      }),
    );
    if (r + d > 0)
      return {
        republicanShare: r / (r + d),
        resultId: result.id,
        candidates,
        inputs,
      };
  }
  return null;
}

/** Noon, January 20: the president-elect and their running mate take office. */
function inaugurate(api: CoreAPI, rowId: string): void {
  const row = table(api, "races").get(rowId) as unknown as
    PresidentialRow | undefined;
  if (!row) return;
  const offices = api.moduleState(OFFICES_MODULE_ID);
  const loaded = offices.table("loaded").get("town") as unknown as {
    worldSeed: string;
  };
  for (const [seatId, officeId, key, party] of [
    ["seat:US:president", "office:US:president", row.winnerId, row.winnerParty],
    [
      "seat:US:vice-president",
      "office:US:vice-president",
      `running-mate:${row.winnerId}`,
      row.vicePresidentParty,
    ],
  ] as const) {
    // No vice president takes office when the vice president-elect is the one
    // acting as president (amend. XX, § 3), or the Senate chose no one.
    if (party === null) {
      endServingTerms(api, seatId, "term ended");
      continue;
    }
    // The running mate isn't the president's relative: no shared family name.
    const president = (
      servingTermsOnSeat(api, "seat:US:president") as unknown as TermRow[]
    )[0];
    const drawn = drawOfficialIdentity({
      worldSeed: loaded.worldSeed,
      seatKey: key,
      stateUsps: lawChain(api).stateKey.slice(3),
      role: "state-executive-challenger",
      referenceDate: api.state.date,
      ...(seatId === "seat:US:vice-president" && president
        ? { avoidFamilyNames: [president.identity.familyName] }
        : {}),
    });
    const office = officeById(api, officeId) as
      { readonly title?: string } | undefined;
    seatWinner(api, {
      seatId,
      officeId,
      personId: null,
      identity: {
        givenName: drawn.givenName,
        familyName: drawn.familyName,
        gender: drawn.gender,
        birthDate: drawn.birthDate,
        homeState: lawChain(api).stateKey,
      },
      party,
      endDate: `${Number(api.state.date.slice(0, 4)) + 4}-01-20`,
      reached:
        seatId === "seat:US:president" && row.acting
          ? `acting president, ${row.acting} (amend. XX, § 3), ${row.year}`
          : row.contingent?.status === "decided"
            ? `chosen by Congress ${row.year}`
            : `elected ${row.year}`,
      resultId: rowId,
      title: office?.title ?? officeId,
      winnerId: key,
      news: true,
    });
  }
  if (api.state.modules.has(ELECTIONS_MODULE_ID))
    openNextCycle(api, "seat:US:president");
}

/** The race for a seat the offices engine holds outside the town, in `year`. */
function seatRace(
  api: CoreAPI,
  seat: {
    readonly id: string;
    readonly officeId: string;
    readonly district: string | null;
    readonly electionYear?: number;
  },
  office: {
    readonly kind: string;
    readonly termYears: number | null;
    readonly jurisdiction?: string;
  },
  year: number,
): Race {
  const house = office.kind === "us-house";
  const stateKey = office.jurisdiction?.startsWith("US-")
    ? office.jurisdiction
    : lawChain(api).stateKey;
  const holder = (servingTermsOnSeat(api, seat.id) as unknown as TermRow[])[0];
  const code = (seat.district ?? "00").padStart(2, "0");
  // A seat emptied by a death or resignation is the last holder's side: the
  // seat's lean is read from that party, so a special election's even count
  // keeps the seat there instead of naming no winner.
  const lastHolder = holder
    ? undefined
    : (endedTermsOnSeat(api, seat.id) as unknown as TermRow[])
        .filter((term) => term.party)
        .sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)))
        .at(-1);
  return {
    seatId: seat.id,
    office: office.kind,
    usps: stateKey.slice(3),
    code,
    incumbentParty: holder?.party ?? lastHolder?.party ?? null,
    leanSource: house
      ? "2024 House vote in the district"
      : seat.district === null
        ? "2024 presidential vote in the state's counties"
        : "the state's 2024 two-party vote over its districts, the holder's party at the typical margin",
    seatedOn: house
      ? `${year + 1}-01-03`
      : (holder?.endDate ?? `${year + 1}-01-01`),
    offices: {
      seatId: seat.id,
      officeId: seat.officeId,
      termYears: office.termYears,
    },
  };
}

/** Every race this year the town's named voters don't decide. */
function racesIn(api: CoreAPI, year: number): readonly Race[] {
  const races: Race[] = [];
  const stateKey = lawChain(api).stateKey;
  const officeRows = new Map(
    (
      allOffices(api) as unknown as {
        id: string;
        kind: string;
        level: string;
        jurisdiction: string;
        termYears: number | null;
        elected: boolean;
        nextElectionYear?: number;
      }[]
    ).map((o) => [o.id, o]),
  );
  const counted = new Map<string, boolean>();
  for (const seat of allSeats(api) as unknown as {
    id: string;
    officeId: string;
    district: string | null;
    coversTown: boolean;
    electionYear?: number;
  }[]) {
    const office = officeRows.get(seat.officeId);
    if (!office?.elected || seat.coversTown) continue;
    const house = office.kind === "us-house";
    const legislature = office.kind.startsWith("legislature-");
    // Another place's statewide executive (its governor, a lieutenant
    // governor, an attorney general, D.C.'s mayor): the same seat rule as a
    // legislator's.
    const executive = !house && !legislature && isOutsideOffice(api, office);
    if (!house && !legislature && !executive) continue;
    // Congress is elected in even years only.
    if (house && year % 2) continue;
    if (!house && (seat.electionYear ?? office.nextElectionYear) !== year)
      continue;
    // A place with no counted electorate (a territory) is not raced: no
    // count could decide it, and its seats' own parties are not the major
    // parties the count fields.
    if (!house) {
      const place = office.jurisdiction;
      if (!counted.has(place)) counted.set(place, countedPlace(api, place));
      if (!counted.get(place)) {
        // stopgapId: SG-GOV-territory-legislature-race (a territory's legislative seats, governor and statewide executives are not raced: its electorate's places and its own parties are not on record)
        api.stopgap("SG-GOV-territory-legislature-race");
        continue;
      }
    }
    // An office elected without party labels is counted by the places' lean,
    // and its winner takes the seat with no party.
    let nonpartisan = false;
    if (executive && !partisanBallot(office.jurisdiction, office.kind)) {
      // stopgapId: SG-GOV-outside-nonpartisan-race (another place's statewide office elected without party labels is not raced; its holder serves past the term's end)
      api.stopgap("SG-GOV-outside-nonpartisan-race");
      nonpartisan = true;
    }
    races.push({
      ...seatRace(api, seat, office, year),
      ...(nonpartisan ? { nonpartisan: true } : {}),
    });
  }
  if (races.length) {
    // stopgapId: SG-GOV-outside-seat-records-unfolded (each raced state seat's ended terms, race rows and counts are kept forever; nothing folds the ones play no longer reads)
    api.stopgap("SG-GOV-outside-seat-records-unfolded");
  }
  const congressStart = `${year + 1}-01-03`;
  // Congress outside the town's state, in even years.
  if (year % 2) return races.sort((a, b) => a.seatId.localeCompare(b.seatId));
  for (const [state, seats] of Object.entries(
    worldRoster(api.state.seed).congress,
  )) {
    if (state === stateKey) continue;
    const usps = state.slice(3);
    for (const [district, parties] of Object.entries(seats)) {
      if (district === "senate") continue;
      const code = district.padStart(2, "0");
      const seatId = `seat:${state}:us-house:${code}`;
      races.push({
        seatId,
        office: "us-house",
        usps,
        code,
        incumbentParty: currentParty(api, seatId, parties[0] ?? null),
        leanSource: "2024 House vote in the district",
        seatedOn: congressStart,
      });
    }
    // Senate seats whose class is up this year: a class pairs with its seat
    // by order, as the century seats them; this world's holder stands for it.
    const held = seats.senate ?? [];
    for (const { index, electionYear } of senateSeats(state)) {
      if (electionYear === undefined) continue;
      if ((year - electionYear) % 6 !== 0 || year < electionYear) continue;
      const seatId = `seat:${state}:us-senate:${index}`;
      races.push({
        seatId,
        office: "us-senate",
        usps,
        code: "00",
        incumbentParty: currentParty(api, seatId, held[index] ?? null),
        leanSource: "2024 presidential vote in the state's counties",
        seatedOn: congressStart,
      });
    }
  }
  return races.sort((a, b) => a.seatId.localeCompare(b.seatId));
}

function currentParty(
  api: CoreAPI,
  seatId: string,
  start: string | null,
): string | null {
  const row = table(api, "seats").get(seatId) as unknown as
    { party: string; since: string } | undefined;
  return row && row.since <= api.state.date ? row.party : start;
}

/** A race's places: the House district, the state's counties, or the legislative district. */
function worldRacePlaces(api: CoreAPI, race: Race): readonly ElectoratePlace[] {
  const usps = race.usps;
  if (race.office === "us-house") {
    const place = housePlace(usps, race.code, api.state.seed);
    if (place) return [place];
    // A delegate's seat with no House vote on record (a territory): the
    // place at its 2024 delegate race's lean, sized by the votes it cast.
    const delegate = statePlaces(usps, api.state.seed, 1)[0];
    return delegate ? [delegate] : [];
  }
  // A seat the whole state elects (a senator, a governor, an attorney
  // general) is counted over the state's counties.
  const seat = race.offices
    ? (seatById(api, race.offices.seatId) as unknown as
        { district: string | null } | undefined)
    : undefined;
  if (race.office === "us-senate" || seat?.district === null)
    return statePlaces(usps, api.state.seed);
  const districts = new Set(
    (
      officeSeats(api, race.offices!.officeId) as unknown as {
        district: string | null;
      }[]
    ).map((s) => s.district),
  ).size;
  const place = legislativePlace(
    usps,
    race.seatId,
    districts,
    sideOf(race.incumbentParty),
    null,
    api.state.seed,
  );
  return place ? [place] : [];
}

/**
 * The town's counted voters as every place counted from afar sees them, at
 * the cycle's cost of voting; none where the town's elections aren't
 * modeled.
 */
function sampleFor(api: CoreAPI, date: string): readonly SampleVoter[] {
  if (
    !api.state.modules.has(ELECTIONS_MODULE_ID) ||
    !api.state.modules.has(CAMPAIGNS_MODULE_ID)
  )
    return [];
  return electorateSample(api, date, cycleTurnout(date).cost);
}

/**
 * A race's places as the engine counts them: in the town's own state the
 * barred share today against the opening's, which the 2024 vote they are
 * sized from reflects; elsewhere the opening's election laws (the town's
 * state's changes don't reach them).
 */
function coarse(
  places: readonly ElectoratePlace[],
  townsState: boolean,
  change: ReturnType<typeof electorateChange>,
  /** The places' own conditions, appeal units for the party that holds the seat (`ownConditionsOf`). */
  ownConditions = 0,
): readonly RacePlace[] {
  const scale = townsState
    ? (1 - change.barred) / Math.max(1e-9, 1 - change.openingBarred)
    : 1;
  return places.map((p) => ({
    ...p,
    scale,
    readinessShift: townsState ? 0 : change.lawCost,
    ...(ownConditions ? { ownConditions } : {}),
  }));
}

/**
 * A counted place's own conditions, by the town's rule (`candidateReasons`' local part):
 * the party that holds the seat loses `localUnemploymentShare` of the two-party vote for
 * each point its state's unemployment rose over the last twelve months beyond the
 * nation's, and gains it where the state did better. Read from the country tier's kept
 * state months and the nation's months. Nothing where the world keeps no such months.
 */
export function ownConditionsOf(
  api: CoreAPI,
  usps: string,
): {
  /** Appeal units for the party that holds the seat. */
  readonly appeal: number;
  /** Points: the state's change, the nation's, over the same twelve months. */
  readonly stateChange: number;
  readonly nationChange: number;
  readonly month: string | null;
  readonly recordIds: readonly string[];
} {
  const none = {
    appeal: 0,
    stateChange: 0,
    nationChange: 0,
    month: null,
    recordIds: [],
  };
  if (!api.state.modules.has("macro")) return none;
  const macro = api.moduleState("macro");
  const latest = (
    macro.table("state").get("macro:state") as unknown as
      { latestMonth: string } | undefined
  )?.latestMonth;
  const fips = (
    macro.table("countryStates").get(`country-state:US-${usps}`) as unknown as
      { fips: string } | undefined
  )?.fips;
  if (!latest || !fips) return none;
  const [y, m] = latest.split("-").map(Number) as [number, number];
  const before = `${String(y - 1)}-${String(m).padStart(2, "0")}`;
  const read = (tableName: string, id: string) =>
    (
      macro.table(tableName).get(id) as unknown as
        { unemploymentPct: number } | undefined
    )?.unemploymentPct;
  const ids = [
    `country-state-month:${fips}:${latest}`,
    `country-state-month:${fips}:${before}`,
    `macro-month:${latest}`,
    `macro-month:${before}`,
  ] as const;
  const stateNow = read("countryStateMonths", ids[0]),
    stateThen = read("countryStateMonths", ids[1]),
    nationNow = read("months", ids[2]),
    nationThen = read("months", ids[3]);
  if (
    stateNow === undefined ||
    stateThen === undefined ||
    nationNow === undefined ||
    nationThen === undefined
  )
    return none;
  const stateChange = stateNow - stateThen,
    nationChange = nationNow - nationThen;
  // stopgapId: SG-GOV-counted-places-hear-their-state (a counted place's people are taken to have heard their state's jobs figures; no press outside the town carries them)
  api.stopgap("SG-GOV-counted-places-hear-their-state");
  return {
    appeal: appealOfShare(
      -electorateParameter("localUnemploymentShare") *
        (stateChange - nationChange),
    ),
    stateChange,
    nationChange,
    month: latest,
    recordIds: ids,
  };
}

/** The world's kept lean for a place (undefined where no count has moved it and no history set it). */
export function placeLeanRow(
  api: CoreAPI,
  placeId: string,
): LeanRow | undefined {
  return leanRow(table(api, "leans"), placeId);
}

/** A place's opening lean, set before any count: a history's last record of where its people stand. */
export function setOpeningLean(
  api: CoreAPI,
  placeId: string,
  rightShare: number,
  source: string,
): void {
  setOpeningLeanRow(table(api, "leans"), placeId, rightShare, source);
}

/**
 * Carry a counted contest into its places' leans (`carryLeans`): each place moves by the
 * part of its result that was its own, a share of it (`leanCarryShare`).
 */
function carryCount(
  api: CoreAPI,
  input: {
    readonly contestId: string;
    readonly date: string;
    /** The general election's year. */
    readonly election: number;
    readonly sample: readonly SampleVoter[];
    readonly places: readonly RacePlace[];
    /** The side of the party that holds the seat (0: none). */
    readonly holderSide: number;
    readonly counted: readonly PlaceResult[];
    readonly sideOf: (candidateId: string) => number;
    /** What the places' own conditions were read from (`ownConditionsOf`), for the trace. */
    readonly conditions: ReturnType<typeof ownConditionsOf>;
  },
): void {
  const moves = ownMoves(input.sample, input.places, input.holderSide);
  if (!moves.size) return;
  const { month, stateChange, nationChange, recordIds } = input.conditions;
  carryLeans(table(api, "leans"), {
    date: input.date,
    election: String(input.election),
    contestId: input.contestId,
    strength: electorateParameter("leanCarryShare"),
    conditions: {
      month,
      stateChange,
      nationChange,
      recordIds,
      holderSide: input.holderSide,
    },
    places: input.places.map((place, at) => {
      const row = input.counted[at];
      let right = 0,
        left = 0;
      for (const [id, votes] of Object.entries(row?.votes ?? {})) {
        const side = input.sideOf(id);
        if (side > 0) right += votes;
        else if (side < 0) left += votes;
      }
      return {
        placeId: place.id,
        lean: place.rightShare,
        ownMove: moves.get(place.id) ?? 0,
        result: right + left > 0 ? right / (right + left) : null,
      };
    }),
  });
}

/** Each candidate as a counted voter sees them on a race the town doesn't vote in. */
export function partyField(
  api: CoreAPI,
  reasons: readonly CandidateReasons[],
  field: readonly CandidateInputs[],
): readonly CountedFieldEntry[] {
  return partyFieldEntries(reasons, field, townIncumbentLean(api));
}

/**
 * The party that stands for a side of the scale in a state: the largest on
 * that side in the state's own record (its 2024 ballot or legislature), else
 * the national party of that side (party-sides data).
 */
function partyOnSideIn(stateKey: string, side: number, seed: string): string {
  const best = stateParties(stateKey, seed)
    .filter((p) => partySide(p.name) === side)
    .sort((a, b) => b.share - a.share || a.name.localeCompare(b.name))[0];
  return best?.name ?? nationalParty(side);
}

/** A member's side, by their party (party-sides data). */
const sideOf = partySide;

/**
 * Decide a race the town doesn't vote in: its blocks count it on the same
 * engine as the town's own races. The seat's holder stands for their party
 * (an incumbent official the world doesn't name, with the typical
 * campaign); the other major party fields a typical challenger.
 */
function decide(
  api: CoreAPI,
  race: Race,
  year: number,
  special?: SpecialRace,
): void {
  const governor = special ? null : ticketRace(api, race, year);
  if (governor) {
    keepRace(
      api,
      race,
      {
        id: `race:${race.seatId}:${year}`,
        seatId: race.seatId,
        office: race.office,
        date: api.state.date,
        incumbentParty: race.incumbentParty,
        lean: governor.lean,
        winnerParty: governor.winnerParty,
        seatedOn: race.seatedOn,
        leanSource: `the governor's race, ${governor.id}`,
        resultId: governor.resultId,
        votes: governor.votes,
        cast: governor.cast,
      },
      {},
    );
    return;
  }
  const side = sideOf(race.incumbentParty);
  // stopgapId: SG-GOV-world-race-lean
  api.stopgap("SG-GOV-world-race-lean");
  // Each place at the lean the world keeps for it: its own last result carried forward.
  const places = keptPlaces(api, race.usps, worldRacePlaces(api, race));
  const date = api.state.date;
  const votesAt2024 = places.reduce((s, b) => s + b.votes2024, 0);
  const lean = votesAt2024
    ? places.reduce((s, b) => s + b.votes2024 * b.rightShare, 0) / votesAt2024
    : (places[0]?.rightShare ??
      0.5 + side * campaignParameter("legislativeSeatMargin"));
  const cycle = electionCycle(date);
  const townsState = `US-${race.usps}` === lawChain(api).stateKey;
  const conditions = raceConditions(api, {
    federal: race.office.startsWith("us-"),
    family:
      race.office === "us-house"
        ? "usHouse"
        : race.office.startsWith("legislature-")
          ? "stateLegislative"
          : "statewideExecutive",
    cycle,
    raceVotes: votesAt2024 * cycleTurnout(date).share,
    townPlaceId: null,
    electionDate: date,
  });
  const stateKey = `US-${race.usps}`;
  const parties =
    side === 0
      ? [-1, 1].map((s) => ({
          party: partyOnSideIn(stateKey, s, api.state.seed),
          side: s,
          incumbent: false,
        }))
      : [
          { party: race.incumbentParty!, side, incumbent: true },
          {
            party: partyOnSideIn(stateKey, -side, api.state.seed),
            side: -side,
            incumbent: false,
          },
        ];
  // Each party stands a nominee where its chance in the seat covers what
  // standing one costs; a seat one side cannot realistically win is the
  // other's uncontested. A race always keeps at least one side.
  const fielded = parties.filter((c) => partyFieldsNominee(api, c.side, lean));
  const candidates = (fielded.length ? fielded : parties).map((c) =>
    candidateInputs(api, {
      id: `party:${c.side > 0 ? "R" : "D"}`,
      party: c.party,
      filingId: null,
      incumbent: c.incumbent,
      seatParty: race.incumbentParty,
      raceLean: 2 * lean - 1,
      side: c.side,
      seatSide: side,
    }),
  );
  // The seat's party pays or gains for its state's own jobs against the nation's.
  const ownRaceConditions = ownConditionsOf(api, race.usps);
  const sample = sampleFor(api, date);
  const countedPlaces = coarse(
    places,
    townsState,
    electorateChange(api),
    side ? ownRaceConditions.appeal : 0,
  );
  const { reasons, counted } = countParties(
    sample,
    countedPlaces,
    candidates,
    conditions,
    townIncumbentLean(api),
  );
  const raceId = special
    ? `race:${race.seatId}:${date}:special`
    : `race:${race.seatId}:${year}`;
  // The two parties' votes decide it; where no one in the race's places
  // could be counted, the places' own lean does, and an even split keeps
  // the seat with its holder's side.
  // Named by the count's decision; a seat with no holder (a special
  // election's vacancy) has no side until the count gives it one.
  let winnerParty = race.incumbentParty ?? "";
  const result = keepCount(api, {
    id: raceId,
    date,
    candidates: candidates.map((c) => c.id),
    wider: counted,
    reasons,
    decide: () => {
      const rep = counted.votes["party:R"] ?? 0,
        dem = counted.votes["party:D"] ?? 0;
      const share = rep + dem ? rep / (rep + dem) : lean;
      const winnerSide = share > 0.5 ? 1 : share < 0.5 ? -1 : side;
      // An even split of a seat with no holder's side names no winner.
      if (!winnerSide) return null;
      winnerParty =
        winnerSide === side && race.incumbentParty
          ? race.incumbentParty
          : partyOnSideIn(stateKey, winnerSide, api.state.seed);
      return `party:${winnerSide > 0 ? "R" : "D"}`;
    },
    winnerOf: () => `${raceId}:${winnerParty}`,
    takesOffice: race.seatedOn,
    stateKey,
    office: race.office,
  });
  // A general election's count stays with its places; a special election or a ballot with
  // no party labels moves no lean.
  if (!special && !race.nonpartisan)
    carryCount(api, {
      contestId: raceId,
      date,
      election: year,
      sample,
      places: countedPlaces,
      holderSide: side,
      counted: counted.places,
      sideOf: (id) => (id === "party:R" ? 1 : id === "party:D" ? -1 : 0),
      conditions: ownRaceConditions,
    });
  keepRace(
    api,
    race,
    {
      id: raceId,
      seatId: race.seatId,
      office: race.office,
      date,
      incumbentParty: race.incumbentParty,
      lean,
      winnerParty,
      seatedOn: race.seatedOn,
      leanSource: race.leanSource,
      resultId: result.id,
      votes: {
        republican: result.totals["party:R"] ?? 0,
        democratic: result.totals["party:D"] ?? 0,
      },
      cast: result.placesCast ?? result.electorate,
      ...(race.nonpartisan ? { nonpartisan: true } : {}),
    },
    special
      ? { special, candidates: specialCandidates(api, race, parties, raceId) }
      : {},
    result.takesOffice,
  );
}

/**
 * Keep a decided race's row and, where it names a winner, schedule the
 * winner's seating on the term's first day (the morning after the count where
 * that day has come by then; the calendar takes only a day not yet run).
 */
function keepRace(
  api: CoreAPI,
  race: Race,
  row: RaceRow,
  extra: { special?: SpecialRace; candidates?: readonly SpecialCandidate[] },
  takesOffice?: string | null,
): void {
  table(api, "races").put({
    ...row,
    offices: race.offices ?? null,
    ...extra,
  } as unknown as ModuleRow);
  // An even split with no holder's side seats no one.
  if (!row.winnerParty) return;
  // The winner is seated on the term's first day, or the day a recount ends
  // where that is later; where that day has come by the count's own day, the
  // morning after (the calendar takes only a day not yet run).
  const seatedOn = takesOffice ?? race.seatedOn;
  api.moduleCalendar(VOTING_MODULE_ID).schedule({
    key: `seat:${row.id}`,
    date: seatedOn > api.state.date ? seatedOn : dayAfter(api.state.date),
    kind: "seat-winner",
    source: {
      tag: "SOURCED",
      citation: `Result of ${row.id}`,
      asOf: api.state.date,
    },
    sourceRecordIds: [row.id],
  });
}

/** The ticket a running mate is weighed for: one governor candidate's, in the ticket office's contest. */
function ticketOf(governorFiling: FilingRow, ticketContest: ContestRow) {
  // No "|" in the id: a newcomer offered takes their person id from it, and
  // the money engines key payments as "<government>|<person>" (a "|" in a
  // person id cut the payee short at the month's food aid, Nov 14).
  return {
    id: `${ticketContest.id}:ticket:${governorFiling.personId}`,
    seatId: ticketContest.seatId,
    electionDate: ticketContest.electionDate,
  };
}

/** How many people of their party a player running for governor chooses a running mate from (owner, Nov 14). */
const RUNNING_MATE_CHOICES = 4;

/**
 * A governor candidate's ticket, as their campaign shows it: the ticket
 * office's contest, the running mate once named, and, while the candidate
 * may still name one (the player, from filing where the state's law joins
 * the ticket then, else from the primary), the people of their party the
 * world's own pick ranks, strongest first (owner, Nov 14: the player picks,
 * or "Choose for me" takes the world's pick). Null where the governor's
 * state elects no office on the ticket.
 */
export function runningMateChoice(
  api: CoreAPI,
  governorFilingId: string,
  /**
   * Whether a person offered would say yes to the player's ask (the
   * serve-asks engine's read). Where none of the people offered would, the
   * strongest of the wider ranking who would takes the last place, so a
   * player is never offered only people who will turn them down.
   */
  willing?: (personId: string) => boolean,
): {
  readonly ticketContestId: string;
  readonly office: string;
  readonly mateId: string | null;
  readonly choices: readonly {
    readonly id: string;
    readonly name: string;
    /** The seat their officials' record names: held now, or held before. */
    readonly seatId: string | null;
    /** Their standing in the state beyond a seat (`standingPool`): party officer, former candidate, prominent. */
    readonly roles: readonly string[];
  }[];
} | null {
  const elections = api.moduleState(ELECTIONS_MODULE_ID);
  const filing = elections.table("filings").get(governorFilingId) as unknown as
    FilingRow | undefined;
  if (!filing) return null;
  const governor = elections
    .table("contests")
    .get(filing.contestId) as unknown as ContestRow | undefined;
  const ticket = governor ? ticketOfficeContest(api, governor) : null;
  if (!governor || !ticket) return null;
  const mate = runningMateOf(api, filing, ticket);
  return {
    ticketContestId: ticket.id,
    office: ticket.title,
    mateId: mate?.personId ?? null,
    choices:
      mate || !mayNameRunningMate(api, governor, ticket)
        ? []
        : offeredMates(api, filing, governor, ticket, willing),
  };
}

/** How many of the wider ranking are weighed for a willing person when none of those offered would say yes. */
const RUNNING_MATE_WIDER = 3;

/**
 * The people of the player's party offered as running mates, strongest
 * first, each filled in when offered; where a `willing` read is given and
 * none of them would say yes, the strongest willing person further down the
 * ranking takes the last place (filled in only until one is found).
 */
function offeredMates(
  api: CoreAPI,
  filing: FilingRow,
  governor: ContestRow,
  ticket: ContestRow,
  willing?: (personId: string) => boolean,
) {
  const party = filing.party ?? INDEPENDENT;
  // Nobody who holds or runs for the office the candidate seeks is offered
  // to run beside them (Words lead, Nov 14: Glencoe KY offered the sitting
  // governor as a challenger's running mate).
  const holder = seatHolder(api, governor);
  const rivals = new Set<string>(
    (
      api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("filings")
        .query("byContest", [governor.id]) as unknown as FilingRow[]
    )
      .filter((f) => f.status !== "withdrawn")
      .map((f) => f.personId),
  );
  const official = currentOfficial(api, governor.seatId)?.id;
  const seeks = (id: string) =>
    rivals.has(id) || holds(holder, id) || id === official;
  const ranked = candidateChoices(
    api,
    ticketOf(filing, ticket),
    party,
    (willing
      ? RUNNING_MATE_CHOICES * RUNNING_MATE_WIDER
      : RUNNING_MATE_CHOICES) + RUNNING_MATE_CHOICES,
    weighableFor(api, filing, ticket),
  )
    .filter((c) => !seeks(c.id))
    .slice(
      0,
      willing
        ? RUNNING_MATE_CHOICES * RUNNING_MATE_WIDER
        : RUNNING_MATE_CHOICES,
    );
  // A newcomer offered is filled in now (two-level rule: a person is filled
  // in when the player meets them), with a home town and work, so the choice
  // can be weighed.
  const offer = (c: (typeof ranked)[number]) => {
    if (c.newcomer) offerNewcomer(api, c.id, c.newcomer, filing.party ?? null);
    return {
      id: c.id,
      name: `${c.givenName} ${c.familyName}`,
      seatId: c.fromSeatId,
      roles:
        standingPool(api, raceScope(api, ticket))
          .find((m) => m.personId === c.id)
          ?.roles.filter((r) => r !== "officeholder") ?? [],
    };
  };
  const shown = ranked.slice(0, RUNNING_MATE_CHOICES).map(offer);
  if (!willing || shown.some((c) => willing(c.id))) return shown;
  for (const c of ranked.slice(RUNNING_MATE_CHOICES)) {
    const row = offer(c);
    if (willing(row.id))
      return [...shown.slice(0, RUNNING_MATE_CHOICES - 1), row];
  }
  return shown;
}

/**
 * Who a ticket's pick may be weighed among beyond the officeholders: the
 * people with standing in the state (party officers, former candidates,
 * prominent people: `standingPool`) and, for the player's own ticket, the
 * people they know, each of the candidate's party, old enough and living in
 * the state for the office (`checkEligibility`), with their ambition and
 * lean from their own record. Anyone already on that day's ballot is out.
 */
function weighableFor(
  api: CoreAPI,
  filing: FilingRow,
  ticket: ContestRow,
): {
  readonly people: readonly WeighedPerson[];
  readonly exclude: ReadonlySet<string>;
} {
  const party = filing.party ?? null;
  const exclude = new Set<string>([filing.personId]);
  const elections = api.moduleState(ELECTIONS_MODULE_ID);
  for (const contest of contestsOnDate(api, ticket.electionDate))
    for (const f of elections
      .table("filings")
      .query("byContest", [contest.id]) as unknown as FilingRow[])
      if (f.status !== "withdrawn") exclude.add(f.personId);
  const playerId = (api.state as CoreState).playerId;
  const ids = new Set<string>(
    standingPool(api, raceScope(api, ticket)).map((m) => m.personId),
  );
  if (filing.personId === playerId)
    for (const id of api.state.people.get(playerId)?.knownIds ?? [])
      ids.add(id);
  const people: WeighedPerson[] = [];
  for (const id of [...ids].sort()) {
    if (exclude.has(id)) continue;
    const person = api.state.people.get(id);
    if (!person || person.alive === false) continue;
    if ((partyOf(api, id as PersonId) ?? null) !== party) continue;
    if (
      checkEligibility(api, id, ticket.id, party).some(
        (c) => !c.met && (c.rule === "minimum-age" || c.rule === "residency"),
      )
    )
      continue;
    people.push({
      id,
      ambition: ambitionOf(person),
      lean: voterLean(api, person),
    });
  }
  return { people, exclude };
}

/**
 * A newcomer offered as a running mate, filled in: their name, birthday and
 * temperament as the officials engine drew them, a home town in the state
 * drawn from the world's seed among its towns by how many people live in
 * each, and the work that town's counts show (`metResident`, as a person
 * met on a trip is filled in). Seeded, so the same person comes back.
 */
function offerNewcomer(
  api: CoreAPI,
  id: string,
  newcomer: NonNullable<
    ReturnType<typeof candidateChoices>[number]["newcomer"]
  >,
  party: string | null,
): void {
  if (api.state.people.has(id)) return;
  const seed = (api.state as CoreState).seed;
  const home = drawStateHome(seed, id, newcomer.stateKey);
  const work = home
    ? workFromHome(seed, home.key, `running-mate:${id}`)
    : undefined;
  fillInIdentity(api.state as CoreState, {
    id: id as PersonId,
    givenName: newcomer.identity.givenName,
    familyName: newcomer.identity.familyName,
    birthDate: makeIsoDate(newcomer.identity.birthDate),
    placeId: (home?.context.jurisdiction.id ?? newcomer.stateKey) as PlaceId,
    gender: newcomer.identity.gender,
    ...(party ? { party } : {}),
    traits: newcomer.traits,
    tier: "monthly",
    ...(work ? { work } : {}),
    source: {
      tag: "ESTIMATED",
      citation: `offered as a running mate on ${api.state.date}`,
      asOf: makeIsoDate(api.state.date),
      estimatedFrom:
        "world seed and the home town's counts (officials-identity)",
    },
  });
}

/**
 * Whether a governor candidate may name their running mate today, by the
 * state's law for when the ticket forms: from filing, or once the primary
 * is past; never where the office wins a primary of its own.
 */
function mayNameRunningMate(
  api: CoreAPI,
  governor: ContestRow,
  ticket: ContestRow,
): boolean {
  const stage = ticketStageOf(api, ticket);
  if (stage === "at-filing") return true;
  if (stage === "after-primary")
    return !governor.primaryDate || governor.primaryDate < api.state.date;
  return false;
}

/**
 * The player names their running mate: one of `runningMateChoice`'s people,
 * or, with none named, the world's own pick ("Choose for me").
 */
export function chooseRunningMate(
  api: CoreAPI,
  governorFilingId: string,
  personId: string | null,
  /** The same willing read the choice was offered with (`runningMateChoice`). */
  willing?: (personId: string) => boolean,
  /** People the player already asked, who stay theirs to name though the ranking moved on. */
  asked: readonly string[] = [],
): FilingRow {
  const choice = runningMateChoice(api, governorFilingId, willing);
  if (!choice || choice.mateId !== null || !choice.choices.length)
    throw new Error("There is no running mate to name for this race.");
  if (
    personId !== null &&
    !choice.choices.some((c) => c.id === personId) &&
    !asked.includes(personId)
  )
    throw new Error(
      "That person isn't one of the running mates to choose from.",
    );
  const elections = api.moduleState(ELECTIONS_MODULE_ID);
  const filing = elections
    .table("filings")
    .get(governorFilingId) as unknown as FilingRow;
  const ticket = elections
    .table("contests")
    .get(choice.ticketContestId) as unknown as ContestRow;
  return nameRunningMate(api, filing, ticket, personId ?? undefined)!;
}

/**
 * A governor candidate's running mate, named once: the ticket office's
 * candidate the state's own pick for that party would field, weighed for
 * this ticket alone (`officialCandidate`: the officeholder one step down the
 * ladder or a newcomer, whoever has the strongest reason), so two
 * candidates of one party in a primary never share a running mate. Filed in
 * the ticket office's contest on the governor candidate's ticket, with no
 * petition of its own: it stands while the governor candidate does (`ballot`).
 */
export function nameRunningMate(
  api: CoreAPI,
  governorFiling: FilingRow,
  ticketContest: ContestRow,
  /** One of `runningMateChoice`'s people, where the candidate picked (the player); else the strongest. */
  chosenId?: string,
): FilingRow | null {
  const held = runningMateOf(api, governorFiling, ticketContest);
  if (held) return held;
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  const picked = officialCandidate(
    api,
    ticketOf(governorFiling, ticketContest),
    governorFiling.party ?? INDEPENDENT,
    chosenId,
    true,
    chosenId ? weighableFor(api, governorFiling, ticketContest) : undefined,
  );
  // Where the officials engine isn't installed: a named official not yet
  // filled in, as a party's nominee is (`fileStandingCandidates`).
  if (!picked) {
    // stopgapId: SG-GOV-who-runs-stand-in
    api.stopgap("SG-GOV-who-runs-stand-in");
  }
  const personId =
    picked ?? officialCandidateId(`running-mate:${governorFiling.id}`);
  const filing: FilingRow = {
    id: `filing:${ticketContest.id}:${personId}`,
    contestId: ticketContest.id,
    personId,
    filedOn: api.state.date,
    filedWith: governorFiling.filedWith,
    platform: [...governorFiling.platform],
    party: governorFiling.party ?? null,
    status: "on-ballot",
    how: "running mate",
    ticketWith: governorFiling.id,
  };
  // A partyHere member, as a party's nominee joins it the day they file.
  const partyHere =
    filing.party && api.state.modules.has(PARTIES_MODULE_ID)
      ? partiesHere(api).find((row) => row.name === filing.party)
      : undefined;
  if (partyHere && api.state.people.has(personId) && !partyTie(api, personId))
    joinParty(api, personId, partyHere.id);
  filings.put(filing as unknown as ModuleRow);
  announce(api, filing, ticketContest);
  return filing;
}

/**
 * Put each governor candidate's running mate on the ticket, by the state's
 * law for when the ticket forms (`ticketStageOf`): at filing; after the
 * primary, by the nominee; or, where the ticket office wins a primary of its
 * own, its party's one nominee joins its party's one governor nominee. On
 * election day every governor candidate still alone names a running mate
 * and a ticket office candidate with no governor beside them leaves the
 * race: the law elects the two together.
 */
export function formTickets(
  api: CoreAPI,
  contest: ContestRow,
  when: "filing" | "primary" | "election",
): void {
  const governor =
    ticketOfficeContest(api, contest) !== null
      ? contest
      : ticketGovernorContest(api, contest);
  if (!governor) return;
  const ticket = ticketOfficeContest(api, governor);
  if (!ticket) return;
  const stage = ticketStageOf(api, ticket);
  const filings = api.moduleState(ELECTIONS_MODULE_ID).table("filings");
  // A running mate whose governor candidate left the race (a primary lost,
  // a withdrawal) leaves it with them.
  const standingIds = new Set(ballot(api, governor.id).map((f) => f.id));
  for (const m of filings.query("byContest", [
    ticket.id,
  ]) as unknown as FilingRow[])
    if (
      m.ticketWith &&
      m.status !== "withdrawn" &&
      !standingIds.has(m.ticketWith)
    )
      filings.put({ ...m, status: "withdrawn" } as unknown as ModuleRow);
  const alone = () =>
    ballot(api, governor.id).filter((f) => !runningMateOf(api, f, ticket));
  if (stage === "separate-primary") {
    const unpaired = () => ballot(api, ticket.id).filter((f) => !f.ticketWith);
    // Once both nominations are made, every ticket is whole: a nominee
    // with no governor candidate of their party leaves the race.
    const settled =
      when === "election" ||
      (when === "primary" &&
        nominated(api, governor) &&
        nominated(api, ticket));
    for (const f of alone()) {
      const mates = unpaired().filter((m) => f.party && m.party === f.party);
      const sameParty = ballot(api, governor.id).filter(
        (g) => g.party === f.party,
      );
      if (mates.length === 1 && sameParty.length === 1)
        filings.put({
          ...mates[0]!,
          ticketWith: f.id,
        } as unknown as ModuleRow);
      else if (!f.party || settled) nameRunningMate(api, f, ticket);
    }
    if (settled)
      for (const m of unpaired())
        filings.put({ ...m, status: "withdrawn" } as unknown as ModuleRow);
    return;
  }
  const playerId = (api.state as CoreState).playerId;
  // The player names their own running mate (`chooseRunningMate`): the
  // world names one for them only once the ticket must be whole, at the
  // primary where the law joins it at filing, else on election day.
  const playerWaits = (f: FilingRow) =>
    f.personId === playerId &&
    (when === "filing" || (when === "primary" && stage === "after-primary"));
  if (
    stage === "at-filing" ||
    when !== "filing" ||
    // Where the state holds no primary for the office, its candidates are
    // its nominees when filing closes.
    !governor.primaryDate
  )
    for (const f of alone())
      if (!playerWaits(f)) nameRunningMate(api, f, ticket);
}

/**
 * Whether a contest's nominees are settled: no primary, or its primary
 * counted (a primary later today has not run yet), so a ticket formed now
 * is the one on the ballot.
 */
function nominated(api: CoreAPI, contest: ContestRow): boolean {
  if (!contest.primaryDate || contest.primaryDate < api.state.date) return true;
  if (contest.primaryDate > api.state.date) return false;
  return (
    api.moduleCalendar(VOTING_MODULE_ID).get(`primary:${contest.id}`)
      ?.status !== "pending"
  );
}

/**
 * A ticket office's count, decided with its governor's: each vote for a
 * governor candidate is a vote for their running mate, in the town, among
 * its counted residents and across the rest of the state, so the ticket
 * wins or loses together and one vote counts both. Seated by the same rule
 * as any count (`settleCount`); a recount is the governor race's.
 */
function decideTicket(
  api: CoreAPI,
  governor: ContestRow,
  ticket: ContestRow,
  counted: ResultRow,
): ResultRow {
  formTickets(api, governor, "election");
  const mates = new Map<string, string>();
  for (const f of ballot(api, governor.id)) {
    const mate = runningMateOf(api, f, ticket);
    if (mate) mates.set(f.personId, mate.personId);
  }
  const map = (votes: Readonly<Record<string, number>>, keep = false) =>
    Object.fromEntries(
      Object.entries(votes).flatMap(([id, n]) =>
        mates.has(id) ? [[mates.get(id)!, n]] : keep ? [[id, n]] : [],
      ),
    );
  const filings = ballot(api, ticket.id);
  const places = placesOf(api, governor.id);
  const takesOffice = termStartsOn(api, ticket);
  const result = keepCount(api, {
    id: ticket.id,
    date: api.state.date,
    candidates: filings.map((f) => f.personId),
    named: {
      votes: map(counted.namedVotes),
      turnout: counted.namedTurnout,
      eligible: counted.namedEligible,
      exitPoll: map(counted.exitPoll, true),
    },
    counted: {
      votes: map(counted.countedVotes),
      turnout: counted.countedTurnout,
      eligible: counted.countedEligible,
    },
    wider:
      counted.placesCast === undefined
        ? null
        : {
            votes: map(counted.placeVotes),
            cast: counted.placesCast,
            places: places.map(({ placeId, ...place }) => ({
              ...place,
              id: placeId,
              votes: map(place.votes),
            })),
          },
    reasons: null,
    decide: () =>
      counted.winnerCandidateId
        ? (mates.get(counted.winnerCandidateId) ?? null)
        : null,
    winnerOf: (candidateId) => winningPersonId(api, candidateId),
    // A recount that holds the governor's result holds the ticket's.
    takesOffice:
      counted.takesOffice && counted.takesOffice > takesOffice
        ? counted.takesOffice
        : takesOffice,
    stateKey: town(api).stateKey,
    office: ticket.title,
    recount: false,
  });
  return settleCount(api, {
    contest: ticket,
    group: [ticket],
    filings,
    result,
    takesOffice,
  });
}

/**
 * Whether the law elects this race's office on one ticket with its state's
 * governor (a lieutenant governor in about thirty places, read from the
 * office's research row): its race is decided with the governor's.
 */
function onGovernorTicket(api: CoreAPI, race: Race): boolean {
  if (!race.offices) return false;
  const office = officeById(api, race.offices.officeId) as unknown as
    { kind: string; jurisdiction: string } | undefined;
  return office
    ? electedWithGovernorOnTicket(office.jurisdiction, office.kind)
    : false;
}

/**
 * A ticket office's race, decided with its governor's: the governor race's
 * winning party seats the running mate the same day. Null for any other race
 * and where the state's governor is not raced this year, so the office is
 * counted on its own.
 */
function ticketRace(api: CoreAPI, race: Race, year: number): RaceRow | null {
  if (!onGovernorTicket(api, race)) return null;
  const office = officeById(api, race.offices!.officeId) as unknown as {
    jurisdiction: string;
  };
  const governor = table(api, "races").get(
    `race:seat:${office.jurisdiction}:governor:${year}`,
  ) as unknown as RaceRow | undefined;
  return governor ?? null;
}

/** Seat the winner on the term's first day. */
/**
 * Whether a person has filed for a seat other than `seatId` in the contest
 * held on `date`: filing for the other office closed their own seat's ballot
 * (a state legislator who files for Congress is not also up for their own
 * seat), whether they went on to win, lose the primary or withdraw.
 */
function leftOwnSeatToRun(
  api: CoreAPI,
  personId: string,
  seatId: string,
  date: string,
): boolean {
  const elections = api.moduleState(ELECTIONS_MODULE_ID);
  return (
    elections
      .table("filings")
      .query("byPerson", [personId]) as unknown as FilingRow[]
  ).some((filing) => {
    const contest = elections
      .table("contests")
      .get(filing.contestId) as unknown as ContestRow | undefined;
    return (
      contest !== undefined &&
      contest.seatId !== seatId &&
      contest.electionDate === date
    );
  });
}

function seatRaceWinner(api: CoreAPI, raceId: string): void {
  const race = table(api, "races").get(raceId) as unknown as
    | (RaceRow & {
        offices: Race["offices"] | null;
        special?: SpecialRace;
        candidates?: readonly SpecialCandidate[];
      })
    | undefined;
  if (!race) return;
  if (heldByRecount(api, raceId, `seat:${raceId}`, "seat-winner", raceId))
    return;
  if (!race.offices) {
    table(api, "seats").put({
      id: race.seatId,
      party: race.winnerParty,
      since: api.state.date,
      raceId,
    } as unknown as ModuleRow);
    // A special election's winner fills the vacancy of a seat the offices
    // engine keeps no term for (another state's member of Congress): the
    // record of the seating names who they are and their party.
    if (race.special) {
      const loaded = api
        .moduleState(OFFICES_MODULE_ID)
        .table("loaded")
        .get("town") as unknown as { worldSeed: string };
      const fielded = race.candidates?.find(
        (c) => c.party === race.winnerParty,
      );
      const stateUsps = race.seatId.split(":")[1]!.slice(3);
      const drawn = fielded
        ? null
        : drawOfficialIdentity({
            worldSeed: loaded.worldSeed,
            seatKey: raceId,
            stateUsps,
            role: "state-executive-challenger",
            referenceDate: api.state.date,
          });
      unheldVacancyWon(api, race.special.vacancyId, {
        winnerParty: race.winnerParty,
        winnerIdentity:
          fielded?.identity ??
          ({
            givenName: drawn!.givenName,
            familyName: drawn!.familyName,
            gender: drawn!.gender,
            birthDate: drawn!.birthDate,
            homeState: `US-${stateUsps}`,
          } as TermRow["identity"]),
        resultId: raceId,
      });
    }
    return;
  }
  // A seat the offices engine holds: the one term writer ends the term and
  // starts the winner's.
  const offices = api.moduleState(OFFICES_MODULE_ID);
  const serving = servingTermsOnSeat(api, race.seatId) as unknown as TermRow[];
  // A nonpartisan seat's holder has no party to compare: the one the places'
  // lean carried last time is re-elected when the lean carries the same side.
  const lastRace = race.nonpartisan
    ? (table(api, "races").rows() as unknown as RaceRow[])
        .filter(
          (row) =>
            row.seatId === race.seatId &&
            row.id !== raceId &&
            row.date < race.date,
        )
        .sort((a, b) => a.date.localeCompare(b.date))
        .at(-1)
    : undefined;
  // A holder on another seat's ballot this year is not on this one's: the
  // seat is open, and its party's winner is a new person.
  const reelected =
    serving[0] &&
    !(
      serving[0].personId &&
      leftOwnSeatToRun(api, serving[0].personId, race.seatId, race.date)
    ) &&
    (race.nonpartisan
      ? lastRace?.winnerParty === race.winnerParty
      : serving[0].party === race.winnerParty);
  const loaded = offices.table("loaded").get("town") as unknown as {
    worldSeed: string;
  };
  const named = race.candidates?.find((c) => c.party === race.winnerParty);
  const office = officeById(api, race.offices.officeId) as
    { readonly title?: string; readonly jurisdiction?: string } | undefined;
  // A new holder lives in the office's own state; a local office's is the
  // town's.
  const homeState = office?.jurisdiction?.startsWith("US-")
    ? office.jurisdiction
    : lawChain(api).stateKey;
  const identity = reelected
    ? serving[0]!.identity
    : named
      ? named.identity
      : (() => {
          const drawn = drawOfficialIdentity({
            worldSeed: loaded.worldSeed,
            seatKey: raceId,
            stateUsps: homeState.slice(3),
            role: "state-executive-challenger",
            referenceDate: api.state.date,
          });
          return {
            givenName: drawn.givenName,
            familyName: drawn.familyName,
            gender: drawn.gender,
            birthDate: drawn.birthDate,
            homeState,
          };
        })();
  const years = race.offices.termYears;
  const personId = reelected ? serving[0]!.personId : null;
  seatWinner(api, {
    seatId: race.seatId,
    officeId: race.offices.officeId,
    personId,
    identity,
    party: race.nonpartisan ? null : race.winnerParty,
    // A special election's winner serves what was left of the term.
    endDate: race.special
      ? race.special.termEnd
      : years
        ? `${Number(api.state.date.slice(0, 4)) + years}${api.state.date.slice(4)}`
        : null,
    reached: race.special
      ? `elected in a special election ${race.date}`
      : `elected ${race.date}`,
    resultId: raceId,
    title: office?.title ?? race.office,
    winnerId: personId ?? `${raceId}:${race.winnerParty}`,
    news: false,
    ...(race.special ? { vacancyId: race.special.vacancyId } : {}),
    // A re-elected holder's unbroken service goes on.
    ...(reelected
      ? { serviceStart: serving[0]!.serviceStart ?? serving[0]!.startDate }
      : {}),
  });
  if (race.special) return;
  if (years)
    setSeatElectionYear(
      api,
      race.seatId,
      Number(race.date.slice(0, 4)) + years,
    );
}

export function racesOf(api: CoreAPI): readonly RaceRow[] {
  return (table(api, "races").rows() as unknown as RaceRow[]).filter(
    (r) => r.office !== "president",
  );
}

export function presidentialOf(
  api: CoreAPI,
  year: number,
): PresidentialRow | null {
  return (
    (table(api, "races").get(`presidential:${year}`) as unknown as
      PresidentialRow | undefined) ?? null
  );
}
