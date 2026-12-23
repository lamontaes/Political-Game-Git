/**
 * The press (BOARD "next" item 1, campaign interviews). The town's local
 * outlets (newspapers, television stations and news radio) are as many as
 * its market's own readers and advertisers keep, and each adult follows a
 * kind by their own age and habit of keeping up, the most dutiful and
 * deliberate first.
 *
 * A candidate asks an outlet for an interview, or in the weeks before a
 * general election an outlet asks the candidates on the ballot, the most
 * newsworthy first, as far as its reporter has room. The questions come from
 * the race: a promise the candidate broke, where they differ most from a
 * rival, and the most divisive question in play. Each answer is a statement on
 * the record (a promise); declining a question is recorded too. When the
 * interview runs, its readers or viewers hear the candidate's positions and
 * decide for themselves, with a recorded cause, and the story is a public
 * record the news carries.
 */
import bases from "../../../data/research/money/public-budget-bases.json" with { type: "json" };
import rows from "../data/press/parameters.json" with { type: "json" };
import countyPoints from "../data/places/county-points.json" with { type: "json" };
import briefs from "../data/press/briefs.json" with { type: "json" };
import nationalJson from "../data/press/national.json" with { type: "json" };
import endorsing from "../data/press/endorsements.json" with { type: "json" };
import type { EntityId } from "../kernel/brands";
import { bookkeeping } from "../bookkeeping";
import { coreAPI, fillInPerson, registerModule } from "../state";
import {
  addDays,
  ageInYears,
  daysBetweenText,
  makeIsoDate,
} from "../kernel/dates";
import { spendLivingCost } from "./executive";
import { keepsWhy } from "../why-kept";
import {
  decisionLean,
  decisionTraitWeight,
  leanedScore,
  leanedYes,
  reportOutcome,
} from "../trait-decisions";
import type {
  CoreAPI,
  CoreEventInput,
  CoreModule,
  CoreState,
  PersonId,
  PersonState,
} from "../types";
import type { ModuleRow } from "../module-data";
import type { ModuleCalendarWork } from "../module-calendar";
import { lawChain } from "./laws";
import {
  countedResidentsOf,
  engagementOf,
  NATIONAL_ENGAGEMENT,
} from "./campaigns";
import {
  announcedIn,
  ballot,
  inTheRace,
  ELECTIONS_MODULE_ID,
  standing,
  type ContestRow,
  type FilingRow,
  contestOf as electionsContestOf,
  filingOf,
  filingsOfPerson,
  allContests,
} from "./elections";
import {
  CAMPAIGNS_MODULE_ID,
  campaignFor,
  campaignRecognition,
  interviewHeldInTown,
  townShareOfRace,
  makeStatements,
  touchImpression,
  parsePlatform,
  contestPositions,
  outletWeighsRace,
  type CampaignRow,
  type ImpressionRow,
} from "./campaigns";
import { partySide } from "./offices";
import {
  deliverSpeech,
  promisesOf,
  SPEECH_MODULE_ID,
  votesCast,
} from "./people";
import { CORRUPTION_MODULE_ID } from "./laws";
import { crimeRecord } from "./justice";
import { wantedFacts, type CrimeRecord } from "../laws-in-force";
import { awardsOn } from "./budgets";
import {
  CONTRACTS_MODULE_ID,
  OWNER_RELATION,
  type ContractAwardRow,
} from "../budgets-treasury";
import { candidateStance, stanceReader, type StanceReader } from "./campaigns";
import { OFFICES_MODULE_ID, type TermRow } from "./offices";
import { JOBS_MODULE_ID, registerEmployer } from "./jobs";
import {
  BUSINESS_MODULE_ID,
  enrollBusinessOwner,
  giveOutsideSuppliers,
  ownerOf,
} from "./business";
import { publicOffset, questionAxis } from "./campaigns";
import { PLATFORM_QUESTIONS, type Stance } from "../campaign-data";
import {
  hireStaffMember,
  nationalOutletName,
  outletName,
  STAFF_ROLES,
  type StaffRow,
} from "../press-staff";
import {
  stancesOf,
  viewOf,
  VIEWS_MODULE_ID,
  countedNewsGroups,
  countedNewsConcern,
  type CountedNewsAudience,
  type Stance as ViewStance,
} from "./views";
import { electorateSides } from "./voting";
import { householdIncome, residentCounts, residentsRuntime } from "./residents";
import { openingEmployerCashBufferPrior } from "../opening-capital";
import { employerTaxShareOfWage } from "./budgets";
import {
  adBudgetMonthMinor,
  installOutletMoney,
  outletYearlyRevenue,
  type OutletMoneyDeps,
  outsideCustomersOf,
  payMarket,
  payWiderAudience,
} from "../press-money";
import { countedJobHeads, countedJobsOf } from "./residents";
import { pressStaffChanged } from "../press-conflict";
import {
  isPolicyTopic,
  wireItem,
  type WireItem,
  type WireLevel,
} from "../press-topics";
import { CRIME_EVENT, CRIME_MODULE_ID } from "../laws-in-force";
import {
  familyRelation,
  SCHOOL_MEASURE,
  SCHOOL_MODULE_ID,
  type SchoolMeasureRow,
} from "./people";
import {
  archiveItem,
  closeness,
  grudge,
  printItem,
  regard,
  nightsNews,
  runDesk,
  slantOf,
  usualSpace,
  type DeskContext,
  type PrintedStory,
} from "../press-desk";
// The press desk's own story record, read by the director through this entry.
export { PRESS_STORY_EVENT } from "../press-desk";
/** A story a paper ran on an official's hidden act: a bribe taken, or a vote for a firm they or their family own. */
export const PRESS_EXPOSED = "press.exposed";
import { newsKey, storiesHeard, type Story } from "./news";
import type { CountedNewsModule } from "./news-listeners";

export const PRESS_MODULE_ID = "core2-press-v1";
/** The change a speech against an outlet asks of its hearers. */
const DISTRUST = "distrust";

export type LocalKind = "newspaper" | "television" | "radio";
export type NationalKind = "cable" | "magazine" | "online" | "national-paper";
export type OutletKind = LocalKind | NationalKind;
const KINDS: readonly LocalKind[] = ["newspaper", "television", "radio"];

/**
 * How an outlet of each kind carries the news: printed on paper, shown on a
 * screen, or said on the air; a site online is none of the three. Talk says
 * "I read in" a paper, "I saw on" a station, "I heard on" the radio.
 */
const MEDIA: Readonly<
  Partial<Record<OutletKind, "paper" | "television" | "radio">>
> = {
  newspaper: "paper",
  "national-paper": "paper",
  magazine: "paper",
  television: "television",
  cable: "television",
  radio: "radio",
};

/** How an outlet's kind carries the news, or null for one online. */
export function outletMedium(
  kind: OutletKind,
): "paper" | "television" | "radio" | null {
  return MEDIA[kind] ?? null;
}

interface NationalKindRow {
  readonly kind: NationalKind;
  /** Which way each of the kind's outlets' audience leans: -1 left, +1 right. */
  readonly sides: readonly number[];
  readonly reporters: number;
  readonly nameWords: readonly string[];
  readonly namePrefix?: string;
  readonly nameSuffix?: string;
}
const NATIONAL = nationalJson as unknown as {
  basedIn: string;
  kinds: readonly NationalKindRow[];
};
/** The kinds of outlet that endorse in an editorial (src/core2/data/press/endorsements.json). */
const ENDORSING_KINDS: ReadonlySet<string> = new Set(endorsing.kinds);

const ALL_KINDS: readonly OutletKind[] = [
  ...KINDS,
  ...NATIONAL.kinds.map((row) => row.kind),
];

export interface OutletRow {
  readonly id: string;
  readonly organizationId: string;
  readonly kind: OutletKind;
  /** Which of its kind it is, in the order outlets were recorded. */
  readonly index: number;
  readonly placeId: string;
  /** A town's own outlet, or one of the national tier its people follow. */
  readonly tier?: "local" | "national";
  /** For a national outlet: the mean lean of the town's adults on its side at the opening. */
  readonly audienceLean?: number;
  /** Its owner: a person who holds it, and whose views and ties read into it. */
  readonly ownerId: string | null;
  /** Its head (publisher or news director), who sets its editorial line. */
  readonly headId: string | null;
  readonly reporterIds: readonly string[];
  /**
   * Its editorial lean, -2 to +2 on the views scale: its head's lean and its
   * audience's, weighted (`outletLeanHeadWeight`).
   */
  readonly lean: number;
  /** Yearly revenue it took from its audience's spending at the opening. */
  readonly audienceRevenueMinor: number;
  /**
   * For a local outlet: the people it serves (`servedPeopleOf`), so a race or
   * a story is weighed against its own audience, not the town's. A national
   * outlet has none: its bar (`nationalInterviewBar`) and its beat weigh it.
   */
  readonly audiencePeople?: number;
  /** The town's outlet of record (`townOutlet`), settled at the opening. */
  readonly ofRecord?: boolean;
  /** How far each seat's race has built toward a turn at this outlet (`raceTurns`). */
  readonly raceCredit?: Readonly<Record<string, number>>;
  /** How far each level's stories have built up at this outlet (`levelRoom`). */
  readonly storyCredit?: Readonly<Partial<Record<WireLevel, number>>>;
  /** For a local outlet: the day its next issue is due (`issueDays` after the last). */
  readonly nextIssue?: string;
  /** The day of its last issue, and the calendar row it ran from (forgotten at the next). */
  readonly lastIssue?: string;
  readonly issueKey?: string;
  /** The week's allowance its issues have spent: each reporter's stories and the briefs column. */
  readonly weekFiled?: Readonly<Record<string, number>>;
  readonly weekBriefs?: number;
  /** Whether the next issue is the week's first (the week's meetings brief runs once). */
  readonly newWeek?: boolean;
}

/**
 * How an answer is given, the conversation's moves: plainly, with a further
 * fact from the record, turning it back on a rival, briefly; or the lie, a
 * position the candidate's own record contradicts.
 */
export type InterviewMove = "plain" | "further" | "turn" | "brief" | "lie";

export interface InterviewAnswer {
  readonly question: string;
  /** The stated position in [-1, 1], or null where the candidate declined. */
  readonly position: number | null;
  /** How it was said (plain where not given). */
  readonly move?: InterviewMove;
  /** The record it rests on: a vote that backs a further fact, or one a lie contradicts. */
  readonly recordId?: string | null;
}

export interface InterviewRow {
  readonly id: string;
  readonly outletId: string;
  readonly candidateId: string;
  /** The race's filing; null for an officeholder between races. */
  readonly filingId: string | null;
  readonly contestId: string | null;
  readonly askedBy: "candidate" | "outlet";
  readonly date: string;
  readonly status: "invited" | "declined" | "published";
  /**
   * Why it was declined: by the outlet (room, newsworthiness, its people's
   * regard and its readers' interest) or the one asked.
   */
  readonly reason:
    | "no-room"
    | "not-newsworthy"
    | "not-interested"
    | "already-interviewed"
    | "race-over"
    | "no-standing"
    | "candidate-declined"
    | null;
  /** How the outlet weighed an ask (`outletInterest`), when one asked it. */
  readonly interest?: OutletInterest | null;
  readonly questions: readonly string[];
  readonly answers: readonly InterviewAnswer[];
  readonly audience: number;
  readonly newsworthiness: number;
  /** The outlet's reporter who asks: the one closest to the candidate. */
  readonly reporterId?: string | null;
  /** The story the outlet printed from it. */
  readonly storyId?: string | null;
  /**
   * Why the candidate accepted or declined, kept where why is kept: the share
   * of the town that follows the outlet, whether they hold the seat, their
   * closeness to the reporter and any grudge, and their trait lean toward
   * accepting before the weight.
   */
  readonly acceptReasons?: {
    readonly reach: number;
    readonly incumbent: boolean;
    readonly closeness: number;
    readonly grudge: number;
    readonly lean: number;
  };
}

interface ParameterRow {
  readonly value: number;
}
const PARAMETERS = (
  rows as unknown as { parameters: Record<string, ParameterRow> }
).parameters;
export function pressParameter(key: string): number {
  const row = PARAMETERS[key];
  if (!row) throw new Error(`Unknown press parameter: ${key}`);
  return row.value;
}

const BASES = bases as unknown as {
  places: Record<
    string,
    {
      population2024?: number;
      puertoRicoPopulation2025?: number;
      islandAreaPopulation2020?: number;
    }
  >;
  countyPopulation2024: Record<string, number>;
};

const LOCAL_KINDS: ReadonlySet<string> = new Set(KINDS);
const logistic = (x: number): number => 1 / (1 + Math.exp(-x));

/**
 * How likely an adult of this age, keeping up with the news this closely
 * (`habitScore`), is to follow a kind of outlet: the kind's follow strength,
 * moved by each decade of age (a local kind's) and by the habit. Every
 * audience in the world is its own people read through this, never a
 * published share.
 */
export function followLikelihood(
  kind: OutletKind,
  age: number,
  habit: number,
): number {
  const decades =
    (age - pressParameter("followAgeCenter")) /
    pressParameter("yearsPerDecade");
  const ageWeight = LOCAL_KINDS.has(kind)
    ? pressParameter(`followAgeLogOddsPerDecade:${kind}`)
    : 0;
  return logistic(
    pressParameter(`followLogOdds:${kind}`) +
      ageWeight * decades +
      pressParameter("followHabitLogOdds") * habit,
  );
}

/** The town's adults, full and counted, and how many of them would follow each kind of outlet. */
interface TownFollowing {
  readonly date: string;
  /** Full and counted adults in town. */
  readonly adults: number;
  /** Full and counted people in town, of every age. */
  readonly people: number;
  /** The counted adults alone. */
  readonly countedAdults: number;
  /** For each kind, the adults (full and counted) likely to follow it. */
  readonly followers: ReadonlyMap<OutletKind, number>;
  /** For each kind, the counted adults likely to follow it. */
  readonly countedFollowers: ReadonlyMap<OutletKind, number>;
}
const followingCache = new WeakMap<object, TownFollowing>();

/**
 * The town's adults and how many would follow each kind of outlet, by one
 * rule for both tiers: a full adult at their own habit, a counted adult (no
 * record of their own engagement, so at the nation's, habit 0) times the
 * households they stand for. Read at most once a week.
 */
function townFollowing(api: CoreAPI): TownFollowing {
  const held = followingCache.get(api.state);
  if (
    held &&
    held.date <= api.state.date &&
    api.state.date < addDays(makeIsoDate(held.date), 7)
  )
    return held;
  const core = api.state as CoreState;
  const town = lawChain(api).townPlaceId;
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  const followers = new Map<OutletKind, number>();
  const counted = new Map<OutletKind, number>();
  let adults = 0,
    countedAdults = 0,
    people = 0;
  for (const id of core.peopleByPlace.get(town) ?? []) {
    const p = core.people.get(id);
    if (!p?.alive) continue;
    people += 1;
    const age = ageOn(p, date);
    if (age < adultAge) continue;
    adults += 1;
    const habit = habitOf(api, p);
    for (const kind of ALL_KINDS)
      followers.set(
        kind,
        (followers.get(kind) ?? 0) + followLikelihood(kind, age, habit),
      );
  }
  for (const resident of countedResidentsOf(core, town)) {
    if (core.people.has(resident.id)) continue;
    people += resident.weight;
    const age = ageOn(resident, date);
    if (age < adultAge) continue;
    adults += resident.weight;
    countedAdults += resident.weight;
    for (const kind of ALL_KINDS) {
      const mass = resident.weight * followLikelihood(kind, age, 0);
      followers.set(kind, (followers.get(kind) ?? 0) + mass);
      counted.set(kind, (counted.get(kind) ?? 0) + mass);
    }
  }
  // A world that counts none of the town's people keeps its full people as
  // the town's sample: they stand for its whole recorded population.
  const fullPeople = core.peopleByPlace.get(town)?.size ?? 0;
  const population = Number(core.placeMetadata.referencePopulation) || 0;
  if (countedAdults === 0 && fullPeople > 0 && population > fullPeople) {
    const factor = population / fullPeople;
    adults *= factor;
    people *= factor;
    for (const [kind, n] of followers) followers.set(kind, n * factor);
  }
  const reading: TownFollowing = {
    date,
    adults,
    people,
    countedAdults,
    followers,
    countedFollowers: counted,
  };
  followingCache.set(api.state, reading);
  return reading;
}

/**
 * The adults of a kind's market: its people (`marketPeopleOf`) at the town's
 * own share of adults, never fewer than the town's own.
 */
function marketAdults(api: CoreAPI, kind: LocalKind = "newspaper"): number {
  const town = townFollowing(api);
  const share = town.people > 0 ? town.adults / town.people : 0;
  return Math.max(marketPeopleOf(api, kind) * share, town.adults);
}

/**
 * The yearly household income per adult where the town's counted households
 * live, by the world's own records of their pay, retirement and assistance.
 * Read at most once a month.
 */
function incomePerAdultYearMinor(api: CoreAPI): number {
  const held = incomeCache.get(api.state);
  if (held && held.month === api.state.date.slice(0, 7)) return held.minor;
  const core = api.state as CoreState;
  const rt = residentsRuntime(core);
  const town = lawChain(api).townPlaceId;
  const adultAge = api.parameter("votingAge");
  const at = makeIsoDate(core.date);
  // The town's own households, or, where it counts none, the market's.
  const tally = (here: (placeId: string) => boolean) => {
    let income = 0,
      adults = 0;
    if (!rt) return { income, adults };
    for (const h of rt.store.liveHouseholds()) {
      if (!here(h.placeId)) continue;
      const weight = rt.store.weightOf(h);
      income += householdIncome(rt, h) * weight;
      for (const m of rt.store.countedMembers(h))
        if (ageInYears(rt.store.born[m]!, at) >= adultAge) adults += weight;
    }
    return { income, adults };
  };
  let read = tally((placeId) => placeId === town);
  if (!(read.adults > 0)) read = tally(() => true);
  // A world that counts no households reads its full adults' own pay.
  if (!(read.adults > 0)) read = fullTownPay(api, town);
  const minor = read.adults > 0 ? read.income / read.adults : 0;
  incomeCache.set(api.state, { month: api.state.date.slice(0, 7), minor });
  return minor;
}
const incomeCache = new WeakMap<object, { month: string; minor: number }>();

/** The town's full adults and what their open jobs pay them in a year, at each job's scheduled hours. */
function fullTownPay(
  api: CoreAPI,
  town: string,
): { income: number; adults: number } {
  const core = api.state as CoreState;
  const adultAge = api.parameter("votingAge");
  let income = 0,
    adults = 0;
  for (const id of core.peopleByPlace.get(town) ?? []) {
    const p = core.people.get(id);
    if (!p?.alive || ageOn(p, core.date) < adultAge) continue;
    adults += 1;
    for (const commitmentId of core.work.commitmentsByPerson.get(id) ?? []) {
      const commitment = core.work.commitments.get(commitmentId);
      if (!commitment || commitment.endsAt !== undefined) continue;
      income +=
        ((commitment.hourlyMinor * commitment.expectedWeeklyMinutes) / 60) *
        pressParameter("weeksPerYear");
    }
  }
  return { income, adults };
}

/** What a paper charges a reader in a year: its price strength on the yearly income per adult where it sells, never below a weekly copy's cost. */
export function subscriptionYearMinor(api: CoreAPI): number {
  // No paper sells a year of weekly copies for less than printing and
  // delivering them cost it at its margin: where incomes are low the price
  // stands at that floor and the paper's readers are fewer, not free.
  return Math.max(
    pressParameter("newspaperPriceShareOfIncome") *
      incomePerAdultYearMinor(api),
    weeklyCopyYearMinor() / (1 - pressParameter("newspaperMarginShare")),
  );
}

/**
 * The part of the town's businesses' advertising bought from local news: its
 * strength for each local outlet an average adult follows, over the kinds
 * given (the kinds open, or at the opening every local kind).
 */
export function localNewsShareOfAds(
  api: CoreAPI,
  kinds: readonly LocalKind[],
): number {
  const town = townFollowing(api);
  if (!(town.adults > 0)) return 0;
  const follows = kinds.reduce(
    (sum, kind) => sum + (town.followers.get(kind) ?? 0),
    0,
  );
  return Math.min(
    1,
    (pressParameter("localNewsAdsPerAudienceShare") * follows) / town.adults,
  );
}

/** The local kinds with an outlet open in town. */
function openLocalKinds(api: CoreAPI): LocalKind[] {
  return KINDS.filter((kind) => openOfKind(api, kind) > 0);
}

/** What a newspaper's newsroom job costs a year: a reporter's pay and the employer's taxes on it. */
function newsroomJobCostYearMinor(api: CoreAPI): number {
  const pay = pressParameter("reporterAnnualPayMinor");
  return pay * (1 + employerTaxShareOfWage(api, pay));
}

/**
 * What one reader's copy of one issue a week costs a paper in a year: the
 * printing, delivery, sales and administration that go with each copy it
 * prints (`newspaperCopyCostReporterHours`, in hours of a reporter's pay),
 * each week of the year. A paper's costs beyond its newsroom follow the
 * copies it prints, so a small weekly costs far less than a daily.
 */
function weeklyCopyYearMinor(): number {
  const hourly =
    pressParameter("reporterAnnualPayMinor") /
    pressParameter("fullTimeHoursPerYear");
  return (
    pressParameter("newspaperCopyCostReporterHours") *
    hourly *
    pressParameter("weeksPerYear")
  );
}

/**
 * How many outlets of each kind the town's market keeps: what the market's
 * readers and advertisers would pay that kind in a year (the town's own
 * readers at its paper's price and its businesses' local news advertising,
 * at the market's adults over the town's; a television station's market is
 * everyone its signal reaches), over what the smallest outlet of the kind
 * costs, and no more than the handful that cover politics. A market that
 * cannot pay for one has none.
 */
export function worldOutletCounts(api: CoreAPI): Record<LocalKind, number> {
  const town = townFollowing(api);
  const none = { newspaper: 0, television: 0, radio: 0 };
  if (!(town.adults > 0)) return none;
  const core = api.state as CoreState;
  const readers = (kind: LocalKind) => town.followers.get(kind) ?? 0;
  const allReaders = KINDS.reduce((sum, kind) => sum + readers(kind), 0);
  const deps = outletMoneyDeps(api, [...KINDS]);
  let ads = 0;
  for (const id of core.finance.businessesByPlace.get(
    lawChain(api).townPlaceId,
  ) ?? [])
    ads += adBudgetMonthMinor(api, id, deps) * pressParameter("monthsPerYear");
  // The smallest outlet's cost: a paper's floor newsroom at a newsroom job's
  // whole cost and its margin; a station's town bureau (its head and
  // reporters) at their pay, taxes and margin, the cost the game charges a
  // station until its whole-cost model (SG-PEOPLE-press-bureau-shortfall).
  const pay = pressParameter("reporterAnnualPayMinor");
  const station =
    (1 + pressParameter("reportersPerStation")) *
    pay *
    (1 +
      employerTaxShareOfWage(api, pay) +
      pressParameter("bureauMarginShare"));
  const cap = pressParameter("maxOutletsPerKind");
  const count = (kind: LocalKind) => {
    const scale = marketAdults(api, kind) / town.adults;
    const money =
      scale *
      (readers(kind) * (kind === "newspaper" ? subscriptionYearMinor(api) : 0) +
        (allReaders > 0 ? (ads * readers(kind)) / allReaders : 0));
    if (kind !== "newspaper")
      return Math.min(cap, Math.floor(money / Math.max(1, station)));
    // The smallest paper: its floor newsroom, and a weekly issue's copies for
    // its share of the market's readers, paid from its revenue at its margin.
    // The papers share the readers, so what the market keeps after printing
    // every reader's weekly copy pays the papers' newsrooms.
    const kept =
      (1 - pressParameter("newspaperMarginShare")) * money -
      scale * readers(kind) * weeklyCopyYearMinor();
    const newsroom =
      pressParameter("newspaperNewsroomFloor") * newsroomJobCostYearMinor(api);
    return Math.min(cap, Math.max(0, Math.floor(kept / Math.max(1, newsroom))));
  };
  return {
    newspaper: count("newspaper"),
    television: count("television"),
    radio: count("radio"),
  };
}

const PRESS_MODULE: CoreModule & CountedNewsModule = {
  id: PRESS_MODULE_ID,
  // The outlet that sells ad time: the campaign engine reads it off this module.
  adOutlet,
  // A plain field: news reads it off the installed module.
  countedNewsAudience,
  state: {
    schemaVersion: 1,
    tables: {
      outlets: {},
      employerEnrollment: {},
      /** Each local outlet's money by month, by who paid it. */
      revenueMonths: { indexes: { byOutlet: { fields: ["outletId"] } } },
      /** The ads the town's businesses bought, with the payment each rode on. */
      adBuys: {
        indexes: {
          byOutlet: { fields: ["outletId"] },
          byAdvertiser: { fields: ["advertiserId"] },
        },
      },
      staff: { indexes: { byOutlet: { fields: ["outletId"] } } },
      wire: { indexes: { byDate: { fields: ["date"] } } },
      // What a person said to a reporter who asked them about a record (the
      // press-interview scene), or that they declined: the paper's story
      // of that record carries it (printed-words, commentFacts).
      comments: {},
      /**
       * A person's own say about an outlet: they follow it, or they dropped it.
       * Read over the week's audiences (followersOf), so a paper a person chose
       * is read by every engine that reads who follows what.
       */
      follows: { indexes: { byPerson: { fields: ["personId"] } } },
      digs: {},
      tips: {},
      // Stories the press wrote about the year before day one.
      archive: { indexes: { byOutlet: { fields: ["outletId"] } } },
      stories: {
        indexes: {
          byWire: { fields: ["wireId"] },
          byOutlet: { fields: ["outletId"] },
          byReporter: { fields: ["reporterId"] },
        },
      },
      interviews: {
        indexes: {
          byOutlet: { fields: ["outletId"] },
          byCandidate: { fields: ["candidateId"] },
          /** An outlet's interviews by the day asked: its week read a day at a time. */
          byOutletDate: { fields: ["outletId", "date"] },
          /** A candidate's interviews for one race. */
          byCandidateFiling: { fields: ["candidateId", "filingId"] },
        },
      },
      /** Who was told of a hidden act, by the telling's event: what a leaker knows. */
      told: { indexes: { byCrime: { fields: ["crimeId"] } } },
    },
  },
  onDay: enrollPressEmployers,
  onCalendarWork: (api, work) => {
    if (work.kind === "press-dig") checkClaim(api, work);
    else if (work.kind === "press-run") runExposure(api, work);
    else if (work.kind === "press-invite") inviteDay(api, work);
    else if (work.kind === "press-issue") pressIssue(api, work);
    else pressWeek(api, work);
  },
  eventKinds: ["*"],
  onEvent(api, event) {
    // The one invited answers in the scene the invitation stages.
    if (event.kind === "scene.reply") {
      answerInvitation(api, event);
      keepComment(api, event);
      reportConcession(api, event);
      return;
    }
    // A hidden act someone was just told of may reach a reporter.
    if (event.kind === "crime.told") {
      const crimeKey = Object.keys(event.facts ?? {}).find((k) =>
        k.startsWith("crime:"),
      );
      if (crimeKey)
        table(api, "told").put({
          id: event.id,
          crimeId: crimeKey.slice("crime:".length),
          personIds: [...event.personIds, ...(event.witnessIds ?? [])],
        } as unknown as ModuleRow);
      tipOff(api, event);
      return;
    }
    // Every public record in the town's coverage goes on the wire, and the
    // police log's entries in the town (owner, Oct 29: side stories), which
    // the paper prints as briefs though the crime record itself is kept.
    const policeLog =
      event.kind === CRIME_EVENT && event.placeId === lawChain(api).townPlaceId;
    if (!event.publicRecord && !policeLog) return;
    // An exposure the paper holds for comment goes on the wire when it runs
    // (runExposure), so no desk prints it before the one exposed is asked.
    if (event.kind === "press.exposed" && event.facts?.runsOn) return;
    const chain = lawChain(api);
    const item = wireItem(api, event, {
      placeId: chain.townPlaceId,
      stateKey: chain.stateKey,
    });
    if (!item) return;
    table(api, "wire").put(item as unknown as ModuleRow);
    bringIssueForward(api, item);
  },
};

/** A person's lean on the views scale; level where the world keeps no views. */
const leanOf = (api: CoreAPI, id: string): number =>
  api.state.modules.has(VIEWS_MODULE_ID) ? (viewOf(api, id)?.lean ?? 0) : 0;

const table = (api: CoreAPI, name: string) =>
  api.moduleState(PRESS_MODULE_ID).table(name);
const ageOn = (p: Readonly<Pick<PersonState, "birthDate">>, date: string) =>
  ageInYears(p.birthDate, date);
/**
 * What an outlet's own open jobs are paid in a year: each full job at its work
 * schedule's weekly hours, and each counted job at its daily wage times the
 * jobs it stands for, as the payroll and wage flows pay them.
 */
function outletPayrollYearMinor(api: CoreAPI, organizationId: string): number {
  const core = api.state as CoreState;
  let total = 0;
  for (const id of core.finance.jobsByOrganization.get(organizationId) ?? []) {
    const job = core.jobs.get(id);
    if (!job || job.endsAt !== undefined) continue;
    for (const commitmentId of core.work.commitmentsByPerson.get(
      job.personId,
    ) ?? []) {
      const commitment = core.work.commitments.get(commitmentId);
      if (commitment?.jobId !== job.id || commitment.endsAt !== undefined)
        continue;
      total +=
        ((commitment.hourlyMinor * commitment.expectedWeeklyMinutes) / 60) *
        pressParameter("weeksPerYear");
    }
  }
  for (const job of countedJobsOf(core, organizationId))
    total +=
      job.wageDailyMinor *
      api.parameter("jobsDaysPerYear") *
      countedJobHeads(core, job);
  return total;
}

/** What an outlet's people in town cost in a month: their pay, the employer's payroll taxes on it and its margin. */
export function outletMonthlyCostMinor(
  api: CoreAPI,
  outlet: OutletRow,
): number {
  const payroll = outletPayrollYearMinor(api, outlet.organizationId);
  const payTaxShare = employerTaxShareOfWage(
    api,
    pressParameter("reporterAnnualPayMinor"),
  );
  return (
    (payroll * (1 + payTaxShare + pressParameter("bureauMarginShare"))) /
    pressParameter("monthsPerYear")
  );
}

/** The counted adults who follow an outlet: its audience less its full followers. */
function countedReadersOf(api: CoreAPI, outlet: OutletRow): number {
  return Math.max(
    0,
    countedAudience(api, outlet) - followersOf(api, outlet.id).length,
  );
}

/** A paper's revenue per reader a year at its town: its price, and its share of the town's businesses' local news advertising per follower of the town's open outlets. */
function revenuePerReaderYearMinor(api: CoreAPI, outlet: OutletRow): number {
  const core = api.state as CoreState;
  const local = outletsHere(api).filter((o) => o.tier !== "national");
  const total = local.reduce((n, o) => n + countedAudience(api, o), 0);
  let ads = 0;
  if (total > 0)
    for (const id of core.finance.businessesByPlace.get(outlet.placeId) ?? [])
      if (!local.some((o) => o.organizationId === id))
        ads += adBudgetMonthMinor(api, id) * pressParameter("monthsPerYear");
  return (
    (outlet.kind === "newspaper" ? subscriptionYearMinor(api) : 0) +
    (total > 0 ? ads / total : 0)
  );
}

/**
 * What an outlet can expect to take in a year: its readers' subscriptions and
 * its share of the town's businesses' ads at their cash today, and for a
 * paper its market's readers beyond the town at the same price and ads per
 * reader. No wider audience tops it up: a paper that takes in less than its
 * people cost shows the loss, and its owner weighs closing it.
 */
function expectedRevenueYearMinor(api: CoreAPI, outlet: OutletRow): number {
  const core = api.state as CoreState;
  const months = pressParameter("monthsPerYear");
  const town =
    countedAudience(api, outlet) * revenuePerReaderYearMinor(api, outlet);
  // A paper's market readers pay what its town's readers pay.
  if (outlet.kind === "newspaper")
    return Math.round(
      town +
        marketReadersOf(api, outlet) * revenuePerReaderYearMinor(api, outlet),
    );
  // A station's wider audience makes up its people's cost
  // (SG-PEOPLE-press-bureau-shortfall), until its whole-cost model.
  const floor = outsideCustomersOf(core, outlet.placeId)
    ? outletMonthlyCostMinor(api, outlet) * months
    : 0;
  return Math.round(Math.max(town, floor));
}

/**
 * The adults beyond the town whom an outlet reaches, counted and not
 * simulated: a newspaper's market adults less the town's, at the town's own
 * share of adults who follow papers, shared among the papers as the town's
 * readers are.
 */
export function marketReadersOf(api: CoreAPI, outlet: OutletRow): number {
  // Only newspapers are paid by their market; a station's wider audience still
  // makes up its people's cost.
  if (outlet.kind !== "newspaper") return 0;
  const town = townFollowing(api);
  if (!(town.adults > 0)) return 0;
  const own = openOfKind(api, outlet.kind);
  const beyond = Math.max(0, marketAdults(api) - town.adults);
  return (
    (beyond * ((town.followers.get(outlet.kind) ?? 0) / town.adults)) /
    Math.max(1, own)
  );
}

/** How many outlets of a kind are open: a closed one's readers go to the rest. */
function openOfKind(api: CoreAPI, kind: string): number {
  return outletsHere(api).filter(
    (o) =>
      o.kind === kind &&
      !api.state.finance.businesses.get(o.organizationId)?.closedAt,
  ).length;
}

/**
 * The people in the town's market, its county: the world's own counted people
 * in every place its residents live (the town and its county as the world
 * grew them), or, in a world that counts none beyond the town, the county's
 * recorded population (the population the world opened with), never fewer
 * than the town's. A place with no county is in its territory's market.
 */
export function marketPeople(api: CoreAPI): number {
  let counted = 0;
  for (const row of countsThisMonth(api)) counted += row.people;
  const town = Math.max(
    Number(api.state.placeMetadata.referencePopulation) ||
      api.state.people.size,
    townFollowing(api).people,
  );
  const chain = lawChain(api);
  const county = chain.countyGeoids[0];
  if (!county) {
    // A place with no county of record (an island area's towns) is in its
    // territory's market: one paper serves the island, not each town.
    const base = BASES.places[chain.stateKey];
    const territory =
      base?.population2024 ??
      base?.puertoRicoPopulation2025 ??
      base?.islandAreaPopulation2020 ??
      0;
    return Math.max(territory, counted, town);
  }
  if (counted > town) return counted;
  const recorded = BASES.countyPopulation2024[county] ?? 0;
  return Math.max(recorded, counted, town);
}

const POINTS = (
  countyPoints as unknown as {
    points: Record<string, readonly [number, number]>;
  }
).points;
const signalCache = new WeakMap<object, number>();

/** Miles between two points on the map (latitude, longitude), on a round earth. */
function milesBetween(
  a: readonly [number, number],
  b: readonly [number, number],
): number {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLon = (b[1] - a[1]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * pressParameter("earthRadiusMiles") * Math.asin(Math.sqrt(h));
}

/**
 * The people a television station's signal reaches from the town's county:
 * every county whose interior point on the map lies within the signal's
 * reach (`televisionSignalMiles`), the town's own included, at its recorded
 * population, and never fewer than the world counts in the town's market
 * (`marketPeople`). A county the map gives no point reaches no one beyond
 * its market.
 */
function signalPeople(api: CoreAPI): number {
  // The counties in reach do not move: they are summed once a world.
  let reached = signalCache.get(api.state);
  if (reached === undefined) {
    const county = lawChain(api).countyGeoids[0];
    const here = county ? POINTS[county] : undefined;
    reached = 0;
    if (here) {
      const reach = pressParameter("televisionSignalMiles");
      for (const [geoid, point] of Object.entries(POINTS))
        if (milesBetween(here, point) <= reach)
          reached += BASES.countyPopulation2024[geoid] ?? 0;
    }
    signalCache.set(api.state, reached);
  }
  return Math.max(marketPeople(api), reached);
}

/**
 * The people a kind of local outlet's market holds: a television station's,
 * everyone its signal reaches (`signalPeople`); a paper's or a news radio
 * station's, the town's county (`marketPeople`).
 */
function marketPeopleOf(api: CoreAPI, kind: LocalKind): number {
  return kind === "television" ? signalPeople(api) : marketPeople(api);
}

/**
 * The newsroom jobs a paper keeps: what its own yearly revenue pays at its
 * margin after its print run (the copies of its issues for a year), a job's
 * cost each, but never below the floor (its editor and one reporter).
 */
export function newsroomJobsOf(
  revenueYearMinor: number,
  jobCostYearMinor: number,
  printYearMinor = 0,
): number {
  return Math.max(
    pressParameter("newspaperNewsroomFloor"),
    ((1 - pressParameter("newspaperMarginShare")) * revenueYearMinor -
      printYearMinor) /
      Math.max(1, jobCostYearMinor),
  );
}

/** The copies a paper prints of each issue: one for each of its readers in town and in its market beyond. */
function paperCopies(api: CoreAPI, outlet: OutletRow): number {
  return countedAudience(api, outlet) + marketReadersOf(api, outlet);
}

const paidIssuesCache = new WeakMap<object, Map<string, number>>();

/**
 * The issues a week a paper's money pays for: what its revenue keeps at its
 * margin beyond its floor newsroom, over a week's copies for its readers for
 * a year; never fewer than one. Read at most once a month for each paper.
 */
function paidIssuesPerWeek(api: CoreAPI, outlet: OutletRow): number {
  const key = `${outlet.id}:${api.state.date.slice(0, 7)}`;
  let held = paidIssuesCache.get(api.state);
  if (!held) paidIssuesCache.set(api.state, (held = new Map()));
  const cached = held.get(key);
  if (cached !== undefined) return cached;
  const kept =
    (1 - pressParameter("newspaperMarginShare")) *
      expectedRevenueYearMinor(api, outlet) -
    pressParameter("newspaperNewsroomFloor") * newsroomJobCostYearMinor(api);
  const weekly = paperCopies(api, outlet) * weeklyCopyYearMinor();
  const issues = Math.max(1, weekly > 0 ? kept / weekly : 1);
  held.set(key, issues);
  return issues;
}

/**
 * The issues a week a local outlet prints: as many as its week's space fills
 * (its space over the stories an issue holds), and for a paper no more than
 * its money pays for (`paidIssuesPerWeek`); between one a week and one a day.
 */
function issuesPerWeek(api: CoreAPI, outlet: OutletRow): number {
  const week = api.parameter("daysPerWeek");
  const space = weekSpace(api, outlet) / pressParameter("storiesPerIssue");
  const paid =
    outlet.kind === "newspaper" ? paidIssuesPerWeek(api, outlet) : week;
  return Math.min(week, Math.max(1, Math.min(space, paid)));
}

/**
 * What a newspaper pays each year outside the town: its print run (a copy of
 * each issue it prints for each of its readers, `weeklyCopyYearMinor`: the
 * printing, delivery, sales and administration that follow its copies) and
 * the newsroom beyond its town bureau (the jobs its revenue pays after the
 * print run, less the bureau's people, at a reporter's pay and the employer's
 * payroll tax; these workers live outside the town and are not simulated). A
 * station has no whole-cost model yet and pays its town bureau alone.
 */
export function outsideNewsroomYearMinor(
  api: CoreAPI,
  outlet: OutletRow,
  bureauPeople: number,
): number {
  // A station's cost stays its town bureau's pay until its whole-cost model.
  if (outlet.kind !== "newspaper") return 0;
  const print =
    issuesPerWeek(api, outlet) *
    paperCopies(api, outlet) *
    weeklyCopyYearMinor();
  const jobs = newsroomJobsOf(
    expectedRevenueYearMinor(api, outlet),
    newsroomJobCostYearMinor(api),
    print,
  );
  return Math.round(
    Math.max(0, jobs - bureauPeople) * newsroomJobCostYearMinor(api) + print,
  );
}

/**
 * What the money side reads of the press: its outlets, their audiences and
 * costs. The kinds whose followers count toward the local news share of ads
 * are the kinds open, or the ones given (every local kind at the opening).
 */
function outletMoneyDeps(
  api: CoreAPI,
  adKinds?: readonly LocalKind[],
): OutletMoneyDeps {
  // A closed outlet is paid by no one.
  const local = () =>
    outletsHere(api).filter(
      (o) =>
        o.tier !== "national" &&
        !api.state.finance.businesses.get(o.organizationId)?.closedAt,
    );
  return {
    moduleId: PRESS_MODULE_ID,
    townPlaceId: () => lawChain(api).townPlaceId,
    outlets: local,
    followers: (id) => followersOf(api, id),
    marketMonthlyPerReaderMinor: (id) => {
      const outlet = local().find((o) => o.id === id);
      return outlet
        ? revenuePerReaderYearMinor(api, outlet) /
            pressParameter("monthsPerYear")
        : 0;
    },
    monthlyCostMinor: (id) => {
      const outlet = local().find((o) => o.id === id);
      return outlet ? outletMonthlyCostMinor(api, outlet) : 0;
    },
    marketReaders: (id) => {
      const outlet = local().find((o) => o.id === id);
      return outlet ? marketReadersOf(api, outlet) : 0;
    },
    countedFollowers: (id) => {
      const outlet = local().find((o) => o.id === id);
      return outlet ? countedReadersOf(api, outlet) : 0;
    },
    subscriptionYearMinor: () => subscriptionYearMinor(api),
    adShareOfCosts: pressParameter("advertisingShareOfCosts"),
    localNewsShareOfAds: () =>
      localNewsShareOfAds(api, adKinds ?? openLocalKinds(api)),
    source: {
      tag: "ESTIMATED",
      citation:
        "src/core2/data/press/parameters.json: a paper's price on its readers' incomes (newspaperPriceShareOfIncome); businesses' advertising share of costs (IRS SOI 2022 Table 2.1) and the local news part of it by how much local news the town follows (localNewsAdsPerAudienceShare)",
      asOf: api.state.date,
      estimatedFrom: "subscriptions and advertising",
    },
  };
}

/**
 * Register the press and record the town's outlets: as many of each kind as
 * its market's readers and advertisers keep (`worldOutletCounts`), each kind
 * capped at the handful that cover politics. Each outlet gets its people (a
 * head and its reporters, named and on its payroll), its lean from its head
 * and its audience, and its revenue from its audience's spending.
 */
interface OutletSpec {
  readonly kind: OutletKind;
  readonly index: number;
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly basedAt: string;
  readonly ownerLivesAt?: string;
  readonly reporters: number;
  readonly tier: "local" | "national";
  readonly audienceLean?: number;
  readonly audiencePeople?: number;
}

/**
 * How far a national outlet's audience leans: the mean lean of the town's
 * adults on its side (-1 left, +1 right), who are the ones it draws
 * (selective exposure: Stroud 2011). Zero where the town has nobody there.
 */
function sideLean(api: CoreAPI, town: string, side: number): number {
  const adultAge = api.parameter("votingAge");
  let sum = 0,
    count = 0;
  for (const id of api.state.peopleByPlace.get(town) ?? []) {
    const p = api.state.people.get(id);
    if (!p?.alive || ageOn(p, api.state.date) < adultAge) continue;
    const lean = leanOf(api, id);
    if (Math.sign(lean) !== Math.sign(side)) continue;
    sum += lean;
    count += 1;
  }
  return count ? sum / count : 0;
}

/** The outlets a world opens with: the town's own, as many as its market keeps, then the national tier its people can follow. */
function planOutlets(
  core: CoreState,
  api: CoreAPI,
  chain: ReturnType<typeof lawChain>,
  town: string,
): OutletSpec[] {
  const townPeople =
    Number(api.state.placeMetadata.referencePopulation) || core.people.size;
  const cap = pressParameter("maxOutletsPerKind");
  const wanted = worldOutletCounts(api);
  const names = new Set<string>();
  // The town's own outlets, then the national tier its people can follow.
  const specs: OutletSpec[] = [];
  // The people each outlet serves: a paper's or a radio station's, its
  // market's, shared with the market's other outlets of its kind; a
  // television station's, everyone its signal reaches, since every station
  // reaches all of them. Never fewer than the town's.
  const served = (kind: LocalKind): number =>
    Math.max(
      townPeople,
      kind === "television"
        ? marketPeopleOf(api, kind)
        : marketPeopleOf(api, kind) / Math.max(1, Math.min(cap, wanted[kind])),
    );
  for (const kind of KINDS)
    for (let index = 0; index < Math.min(cap, wanted[kind]); index += 1) {
      const id = `outlet:${kind}:${index}:${town}`;
      const name = outletName({
        seed: core.seed,
        outletId: id,
        kind,
        townPlaceId: town,
        stateKey: chain.stateKey,
        taken: names,
      });
      names.add(name);
      specs.push({
        kind,
        index,
        id,
        organizationId: `organization:press:${kind}:${index}:${town}`,
        name,
        basedAt: town,
        // A local paper's owner lives in town; a station's, in its state (a
        // station group's).
        ...(kind === "newspaper" ? {} : { ownerLivesAt: chain.stateKey }),
        reporters: pressParameter(
          kind === "newspaper"
            ? "reportersPerNewspaper"
            : "reportersPerStation",
        ),
        tier: "local",
        audiencePeople: Math.round(served(kind)),
      });
    }
  for (const row of NATIONAL.kinds)
    row.sides.forEach((side, index) => {
      const audienceLean = sideLean(api, town, side);
      const id = `outlet:${row.kind}:${index}:national`;
      const name = nationalOutletName({
        seed: core.seed,
        outletId: id,
        words: row.nameWords,
        prefix: row.namePrefix ?? "",
        suffix: row.nameSuffix ?? "",
        taken: names,
      });
      names.add(name);
      specs.push({
        kind: row.kind,
        index,
        id,
        organizationId: `organization:press:${row.kind}:${index}:national`,
        name,
        basedAt: NATIONAL.basedIn,
        ownerLivesAt: NATIONAL.basedIn,
        reporters: row.reporters,
        tier: "national",
        audienceLean,
      });
    });
  return specs;
}

/** One outlet's firm, its owner, head and reporters (who know one another from the first day) and its row. */
function openOutlet(
  core: CoreState,
  api: CoreAPI,
  chain: ReturnType<typeof lawChain>,
  town: string,
  spec: OutletSpec,
): OutletRow {
  const source = {
    tag: "ESTIMATED" as const,
    citation:
      "The outlets the town's market keeps from its own readers and advertisers (press worldOutletCounts)",
    asOf: api.state.date,
    estimatedFrom: "world outlet counts",
  };
  const staffSource = {
    tag: "ESTIMATED" as const,
    citation:
      "src/core2/data/press/staff.json: an outlet's head and reporters, named at the opening, paid the BLS median for their occupation",
    asOf: api.state.date,
    estimatedFrom: "press-staff",
  };
  const [ownerRole, headRole, reporterRole] = [
    STAFF_ROLES.find((r) => r.id === "owner")!,
    STAFF_ROLES.find((r) => r.id === "head")!,
    STAFF_ROLES.find((r) => r.id === "reporter")!,
  ];
  const { id, organizationId, basedAt } = spec;
  if (!api.state.organizations.has(organizationId)) {
    // A local outlet opens with the cash a small firm holds against its
    // payroll (JPMorgan Chase Institute's buffer days, at this firm's
    // stable startup rank), as the town's generated firms do; otherwise its
    // second payday falls before its first month's revenue arrives.
    const payrollMinor =
      (headRole.payParameter ? pressParameter(headRole.payParameter) : 0) +
      (reporterRole.payParameter
        ? spec.reporters * pressParameter(reporterRole.payParameter)
        : 0);
    const bufferDays =
      spec.tier === "local"
        ? openingEmployerCashBufferPrior(
            core.seed,
            organizationId,
            "all-small-businesses",
          ).bufferDays
        : 0;
    api.addOrganization({
      id: organizationId,
      placeId: basedAt,
      name: spec.name,
      kind: "media",
      liquidMinor: Math.round(
        (bufferDays * payrollMinor) / pressParameter("daysPerYear"),
      ),
      source:
        spec.tier === "local"
          ? {
              tag: "ESTIMATED",
              citation:
                "JPMorgan Chase Institute, Cash Is King (2016): a small firm's cash buffer in days of outflows, at this outlet's stable startup rank (src/core2/opening-capital.ts), times its planned payroll per day",
              asOf: api.state.date,
              estimatedFrom: "opening employer cash buffer prior",
            }
          : source,
    });
  }
  const hire = (
    role: (typeof STAFF_ROLES)[number],
    i: number,
    livesAt?: string,
  ) => {
    const row = hireStaffMember(api, {
      outletId: id,
      organizationId,
      role,
      index: i,
      townPlaceId: town,
      stateKey: spec.tier === "local" ? chain.stateKey : basedAt,
      ...(livesAt ? { livesAt } : {}),
      parameter: pressParameter,
      source: staffSource,
    });
    table(api, "staff").put(row as unknown as ModuleRow);
    return row.id;
  };
  const staffHome = spec.tier === "local" ? undefined : basedAt;
  // A station covers a market: its news director works at the station in
  // the market's city (the state, here); its reporter is the one on the
  // town. A local paper's editor works in town.
  const headHome =
    spec.tier === "local" && spec.kind !== "newspaper"
      ? chain.stateKey
      : staffHome;
  const ownerId = hire(ownerRole, 0, spec.ownerLivesAt);
  const headId = hire(headRole, 0, headHome);
  const reporterIds = Array.from({ length: spec.reporters }, (_, i) =>
    hire(reporterRole, i, staffHome),
  );
  // Owner, head and reporters know one another from the first day.
  const people = [ownerId, headId, ...reporterIds];
  for (const one of people)
    for (const other of people)
      if (one < other)
        api.meet(one, other, {
          placeId: basedAt,
          sourceId: organizationId,
          cause: "coworker",
          hours: pressParameter("coworkerHoursAtOpening"),
        });
  return {
    id,
    organizationId,
    kind: spec.kind,
    index: spec.index,
    placeId: basedAt,
    tier: spec.tier,
    ...(spec.audienceLean === undefined
      ? {}
      : { audienceLean: spec.audienceLean }),
    ...(spec.audiencePeople === undefined
      ? {}
      : { audiencePeople: spec.audiencePeople }),
    ownerId,
    headId,
    reporterIds,
    lean: 0,
    audienceRevenueMinor: 0,
  };
}

/** An outlet's lean: its owner's, its head's, and its kind's audience's as a whole. */
function settleOutletLeans(api: CoreAPI, opened: readonly OutletRow[]): void {
  const headWeight = pressParameter("outletLeanHeadWeight");
  const ownerWeight = pressParameter("outletLeanOwnerWeight");
  for (const outlet of opened) {
    // A national outlet's audience is the country's, not the town's.
    const audience =
      outlet.audienceLean === undefined ? audienceOfKind(api, outlet.kind) : [];
    const audienceLean =
      outlet.audienceLean ??
      (audience.length
        ? audience.reduce((s, id) => s + leanOf(api, id), 0) / audience.length
        : 0);
    const headLean = outlet.headId ? leanOf(api, outlet.headId) : 0;
    const ownerLean = outlet.ownerId ? leanOf(api, outlet.ownerId) : 0;
    table(api, "outlets").put({
      ...outlet,
      lean:
        ownerWeight * ownerLean +
        headWeight * headLean +
        (1 - ownerWeight - headWeight) * audienceLean,
    } as unknown as ModuleRow);
  }
}

export function openPress(core: CoreState): readonly OutletRow[] {
  if (core.modules.has(PRESS_MODULE_ID)) return outletsHere(coreAPI(core));
  registerModule(core, PRESS_MODULE);
  const api = coreAPI(core);
  const chain = lawChain(api);
  const town = chain.townPlaceId;
  const specs = planOutlets(core, api, chain, town);
  const opened = specs.map((spec) => openOutlet(core, api, chain, town, spec));
  settleOutletLeans(api, opened);
  followCache.delete(api.state);
  pressStaffChanged(api);
  // Revenue: its readers' subscriptions and the town's businesses' ads, each
  // paid from the payer's own account. A national outlet's money is outside
  // the town's economy.
  installOutletMoney(api, outletMoneyDeps(api));
  for (const outlet of outletsHere(api)) {
    if (outlet.tier === "national") continue;
    table(api, "outlets").put({
      ...outlet,
      audienceRevenueMinor: expectedRevenueYearMinor(api, outlet),
    } as unknown as ModuleRow);
  }
  // The town's outlet of record, settled once its followers are known.
  const record = townOutlet(api);
  if (record)
    table(api, "outlets").put({
      ...record,
      ofRecord: true,
    } as unknown as ModuleRow);
  scheduleWeek(api, api.state.date);
  for (const outlet of outletsHere(api))
    if (outlet.tier !== "national") scheduleIssue(api, outlet, []);
  pressStaffChanged(api);
  return outletsHere(api);
}

/** Enroll after the business engine opens, preserving the already recorded publisher. */
function enrollPressEmployers(api: CoreAPI): void {
  const core = api.state as CoreState;
  if (
    !core.modules.has(BUSINESS_MODULE_ID) ||
    !core.modules.has(JOBS_MODULE_ID)
  )
    return;
  const business = api.moduleState(BUSINESS_MODULE_ID);
  if (
    !business.table("state").get("business:state") ||
    !api.moduleState(JOBS_MODULE_ID).table("state").get("jobs:state")
  )
    return;
  const enrolled = table(api, "employerEnrollment");
  for (const outlet of outletsHere(api)) {
    if (outlet.tier === "national" || enrolled.get(outlet.id)) continue;
    const anchor = [
      ...(core.finance.businessesByPlace.get(outlet.placeId) ?? []),
    ]
      .map((id) => core.finance.businesses.get(id)!)
      .find((book) => book.openingTownIncomeMinor > 0);
    const owner = outlet.ownerId ? core.people.get(outlet.ownerId) : undefined;
    if (!anchor || !owner?.alive) continue;
    const jobs = [
      ...(core.finance.jobsByOrganization.get(outlet.organizationId) ?? []),
    ]
      .map((id) => core.jobs.get(id)!)
      .filter((job) => job.endsAt === undefined);
    if (!jobs.length || core.finance.businesses.has(outlet.organizationId))
      continue;
    const payroll = Math.round(
      outletPayrollYearMinor(api, outlet.organizationId),
    );
    // Its demand is the revenue it can expect (subscriptions and ads); an actual
    // income anchor prevents manufactured zero demand. Its costs other than its people are not on its books.
    // stopgapId: SG-PEOPLE-press-outlet-other-costs
    api.stopgap("SG-PEOPLE-press-outlet-other-costs");
    api.addBusinessBooks({
      organizationId: outlet.organizationId,
      kindId: "information",
      annualPayrollMinor: payroll,
      annualDemandMinor: outlet.audienceRevenueMinor,
      annualOtherCostsMinor: outsideNewsroomYearMinor(api, outlet, jobs.length),
      openingTownIncomeMinor: anchor.openingTownIncomeMinor,
      capacityMinor: outlet.audienceRevenueMinor,
      price: api.parameter("one"),
      costContractIds: [],
      source: {
        tag: "ESTIMATED",
        asOf: core.date,
        citation: `Press payroll and expected subscription and advertising revenue; town income anchor from ${anchor.organizationId}.`,
        estimatedFrom: "expected revenue",
      },
    });
    // Its costs beyond its people are bought from outside suppliers, as every
    // firm's are, so they show in its books as paid.
    if (outlet.kind === "newspaper")
      giveOutsideSuppliers(core, outlet.organizationId, [
        ...(core.finance.businessesByPlace.get(outlet.placeId) ?? []),
      ]);
    enrollBusinessOwner(api, {
      organizationId: outlet.organizationId,
      ownerId: owner.id,
      basis: "press-recorded-owner",
    });
    registerEmployer(api, outlet.organizationId, jobs.length);
    enrolled.put({
      id: outlet.id,
      ownerId: owner.id,
      incomeAnchorRecordId: anchor.organizationId,
      date: core.date,
      // The papers sharing its market when its books opened.
      papers: openOfKind(api, outlet.kind),
    });
  }
}

/**
 * How many of the town's adults, counted and full, follow an outlet: the
 * counted adults likely to follow its kind (`townFollowing`) split evenly
 * among the kind's open outlets, and its full followers.
 */
function countedAudience(api: CoreAPI, outlet: OutletRow): number {
  const own = openOfKind(api, outlet.kind);
  const counted = townFollowing(api).countedFollowers.get(outlet.kind) ?? 0;
  return counted / Math.max(1, own) + followersOf(api, outlet.id).length;
}

export function outletsHere(api: CoreAPI): readonly OutletRow[] {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
  return (table(api, "outlets").rows() as unknown as OutletRow[])
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The people who write the town's news (src/core2/press-newsroom.ts). */
export { newsroomHere } from "../press-newsroom";

/**
 * How a person says an outlet: what it is (a paper is read in, a television or
 * online outlet is seen on, a radio station is heard on) and whether its name
 * takes "the" ("the Wendell Gazette"; a station's call letters and a name that
 * already opens with "The" do not). Read from the outlet's record, so every
 * line that names an outlet can say it the same way.
 */
export function outletTelling(
  api: CoreAPI,
  organizationId: string,
  name: string,
):
  | {
      readonly medium: "paper" | "television" | "radio" | "online";
      readonly the: boolean;
    }
  | undefined {
  const row = outletsHere(api).find((o) => o.organizationId === organizationId);
  if (!row) return undefined;
  const medium = outletMedium(row.kind) ?? "online";
  return { medium, the: medium === "paper" && !/^the\s/i.test(name) };
}

/**
 * The town's outlet of record, which carries its public record (its legal
 * notices, its police log, its government as a beat): the town's own
 * newspaper, else the local outlet the most of the town follows
 * (`widestLocalOutlet`), whatever its kind. Settled at the opening and kept
 * on the outlet (`ofRecord`), so the town's record does not move from one
 * station to another as followers shift week to week. Null where the town has no local
 * outlet at all; then no outlet holds the town as its beat, and each weighs
 * the town against its own audience.
 */
export function townOutlet(api: CoreAPI): OutletRow | null {
  const local = outletsHere(api).filter((o) => o.tier === "local");
  return (
    local.find((o) => o.ofRecord) ??
    local.find((o) => o.kind === "newspaper" && o.index === 0) ??
    widestLocalOutlet(api)?.outlet ??
    null
  );
}

/**
 * How many of a place's own local newspapers have closed: the outlets of kind
 * newspaper recorded for it whose business book in the finance ledger carries
 * a closing date (the owner's choice to close it, or a forced closure), and
 * the outlet that closed first as the record the count stands on. Zero while
 * they all publish. Null where the press keeps no local outlet for the place
 * (no press installed, or a place whose outlets the world does not model), so
 * a place with no record is not read as one with no closures. The outcome web
 * reads this as `press.local-newspaper`.
 */
export function closedNewspapers(
  api: CoreAPI,
  placeId: string,
): { count: number; recordId: string | null } | null {
  const local = outletsHere(api).filter(
    (o) => o.tier !== "national" && o.placeId === placeId,
  );
  if (!local.length) return null;
  const closed = local
    .filter(
      (o) =>
        o.kind === "newspaper" &&
        api.state.finance.businesses.get(o.organizationId)?.closedAt,
    )
    .sort(
      (a, b) =>
        api.state.finance.businesses
          .get(a.organizationId)!
          .closedAt!.localeCompare(
            api.state.finance.businesses.get(b.organizationId)!.closedAt!,
          ) || a.id.localeCompare(b.id),
    );
  return { count: closed.length, recordId: closed[0]?.id ?? null };
}

function scheduleWeek(api: CoreAPI, from: string): void {
  const date = addDays(makeIsoDate(from), 7);
  api.moduleCalendar(PRESS_MODULE_ID).schedule({
    key: `press-week:${date}`,
    date,
    kind: "press-week",
    source: {
      tag: "ESTIMATED",
      citation: "A local newsroom plans its week's political coverage",
      asOf: api.state.date,
      estimatedFrom: "interviewsPerWeek",
    },
    sourceRecordIds: [`press-week:${lawChain(api).townPlaceId}`],
  });
}

/**
 * How much a person keeps up with the news: how closely they follow politics
 * (their view's engagement, against the nation's) plus every trait's lean
 * toward keeping up over letting it go, at the decision's weight.
 */
export const habitScore = (p: Readonly<PersonState>, core: CoreState) => {
  const engaged =
    (engagementOf(core, p) ?? NATIONAL_ENGAGEMENT) - NATIONAL_ENGAGEMENT;
  const lean = decisionLean(core, p, "press.follow-news", "follow", "skip");
  const term = decisionTraitWeight(core, "press.follow-news") * lean;
  // The audit's probe (off in play) sees the habit with and without the trait term.
  reportOutcome("press.follow-news", p.id, lean, "size", (withTerm) =>
    withTerm ? engaged + term : engaged,
  );
  return engaged + term;
};

const followCache = new WeakMap<
  object,
  { date: string; map: Map<string, readonly string[]> }
>();

/**
 * Each adult's habit, worked out once and kept: a person's engagement and
 * traits do not change after they are built, and the audiences are rebuilt
 * every week and sorted by it.
 */
const habitScores = new WeakMap<object, Map<string, number>>();
function habitOf(api: CoreAPI, p: PersonState) {
  let scores = habitScores.get(api.state);
  if (!scores) habitScores.set(api.state, (scores = new Map()));
  let score = scores.get(p.id);
  if (score === undefined) {
    score = habitScore(p, api.state as CoreState);
    scores.set(p.id, score);
  }
  return score;
}

/**
 * The town's full adults who follow a kind of news: as many as the town's
 * full adults are likely to follow it (`followLikelihood`, from each one's
 * age and habit), the likeliest first, so the most dutiful and deliberate
 * keep up and the young and disengaged drop it first.
 */
function audienceOfKind(api: CoreAPI, kind: OutletKind): readonly string[] {
  const town = lawChain(api).townPlaceId;
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  const scored: { p: PersonState; likely: number; habit: number }[] = [];
  let expected = 0;
  for (const id of api.state.peopleByPlace.get(town) ?? []) {
    const p = api.state.people.get(id);
    if (!p?.alive) continue;
    const age = ageOn(p, date);
    if (age < adultAge) continue;
    const habit = habitOf(api, p);
    const likely = followLikelihood(kind, age, habit);
    expected += likely;
    scored.push({ p, likely, habit });
  }
  const followers = scored
    .sort((a, b) => b.likely - a.likely || a.p.id.localeCompare(b.p.id))
    .slice(0, Math.round(expected));
  // The ones who follow most closely first: an ad's or a story's first
  // contacts.
  followers.sort((a, b) => b.habit - a.habit || a.p.id.localeCompare(b.p.id));
  return followers.map((row) => row.p.id);
}

/**
 * The adults in town who read, watch or listen to an outlet. A kind's
 * audience (`audienceOfKind`) each follows the outlet of that kind whose
 * lean is nearest their own (selective exposure: Stroud 2011).
 */
export function followersOf(api: CoreAPI, outletId: string): readonly string[] {
  // Who follows what is settled once a week (the press's own cycle), or
  // again when something changes it (an attack on an outlet).
  const cached = followCache.get(api.state);
  if (
    cached &&
    cached.date <= api.state.date &&
    api.state.date < addDays(makeIsoDate(cached.date), 7)
  )
    return cached.map.get(outletId) ?? [];
  const map = new Map<string, readonly string[]>();
  const outlets = outletsHere(api);
  for (const kind of ALL_KINDS) {
    const own = outlets.filter((o) => o.kind === kind);
    if (!own.length) continue;
    const lists = new Map<string, string[]>(own.map((o) => [o.id, []]));
    const views = api.state.modules.has(VIEWS_MODULE_ID);
    for (const id of audienceOfKind(api, kind)) {
      const lean = leanOf(api, id);
      // Distrust of an outlet (a speech against it they took in) pushes a
      // follower away from it, on the lean scale.
      const distrust = new Map<string, number>();
      if (views)
        for (const stance of stancesOf(api, id))
          if (stance.desiredChange === DISTRUST)
            distrust.set(stance.topic, stance.strength);
      const distance = (o: OutletRow) =>
        Math.abs((o.lean ?? 0) - lean) +
        pressParameter("distrustDistance") *
          (distrust.get(o.organizationId) ?? 0);
      const nearest = own.reduce((best, o) =>
        distance(o) < distance(best) ? o : best,
      );
      lists.get(nearest.id)!.push(id);
    }
    for (const [id, list] of lists) map.set(id, list);
  }
  // What a person chose themselves stands over the audiences' shares.
  for (const raw of table(api, "follows").rows() as unknown as FollowRow[]) {
    const list = map.get(raw.outletId);
    if (!list) continue;
    const without = list.filter((p) => p !== raw.personId);
    map.set(raw.outletId, raw.follows ? [...without, raw.personId] : without);
  }
  followCache.set(api.state, { date: api.state.date, map });
  return map.get(outletId) ?? [];
}

type FollowRow = {
  id: string;
  personId: string;
  outletId: string;
  follows: boolean;
  since: string;
};

/**
 * A person follows an outlet, or stops: their choice stands over the week's
 * audiences until they change it. Settles at once, not at the next week.
 */
export function setFollow(
  api: CoreAPI,
  personId: string,
  outletId: string,
  follows: boolean,
): void {
  table(api, "follows").put({
    id: `${personId}:${outletId}`,
    personId,
    outletId,
    follows,
    since: api.state.date,
  } as unknown as ModuleRow);
  followCache.delete(api.state);
}

/**
 * A household knows its paper and its station from day one: each adult in it
 * follows, of each kind of local outlet the town has, the one nearest their own
 * lean (the same selective exposure `followersOf` gives the audiences), so the
 * household is never one that has no outlet to read. Opening stock: the
 * engine's own pick, kept as the person's own follow.
 */
export function openHouseholdOutlets(api: CoreAPI, householdId: string): void {
  const household = api.state.households.get(householdId as EntityId);
  if (!household) return;
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  const local = outletsHere(api).filter((o) => o.tier === "local");
  for (const id of household.memberIds) {
    const p = api.state.people.get(id);
    if (!p?.alive || ageOn(p, date) < adultAge) continue;
    const lean = leanOf(api, id);
    for (const kind of ALL_KINDS) {
      const own = local.filter((o) => o.kind === kind);
      if (!own.length) continue;
      const nearest = own.reduce((best, o) =>
        Math.abs((o.lean ?? 0) - lean) < Math.abs((best.lean ?? 0) - lean)
          ? o
          : best,
      );
      if (!table(api, "follows").get(`${id}:${nearest.id}`))
        setFollow(api, id, nearest.id, true);
    }
  }
}

/**
 * The town's own outlet with the widest audience in town, television first
 * where audiences tie. A national outlet's audience in town is not the town's.
 */
function widestLocalOutlet(
  api: CoreAPI,
): { outlet: OutletRow; followers: readonly string[] } | null {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return null;
  const best = outletsHere(api)
    .filter((o) => o.tier !== "national")
    .map((o) => ({ outlet: o, followers: followersOf(api, o.id) }))
    .sort(
      (a, b) =>
        b.followers.length - a.followers.length ||
        ALL_KINDS.indexOf(b.outlet.kind) - ALL_KINDS.indexOf(a.outlet.kind) ||
        a.outlet.id.localeCompare(b.outlet.id),
    )[0];
  return best ?? null;
}

/**
 * Where a campaign buys an ad: the town's own outlet with the widest
 * audience (`widestLocalOutlet`).
 */
function adOutlet(api: CoreAPI): {
  organizationId: string;
  followerIds: readonly string[];
  countedFollowers: number;
} | null {
  const best = widestLocalOutlet(api);
  return best
    ? {
        organizationId: best.outlet.organizationId,
        followerIds: best.followers,
        countedFollowers: countedFollowers(api, best.outlet.id),
      }
    : null;
}

/**
 * The counted adults in town who follow an outlet: the same rule as the full
 * people (`followLikelihood`, at each counted adult's age), times each counted
 * household's weight, and the outlet's slice of its kind's followers is the
 * slice the full people's choice gives it (selective exposure), so one rule
 * reads both tiers.
 */
export function countedFollowers(api: CoreAPI, outletId: string): number {
  const outlet = table(api, "outlets").get(outletId) as unknown as
    OutletRow | undefined;
  if (!outlet) return 0;
  const ofKind = Math.round(
    townFollowing(api).countedFollowers.get(outlet.kind) ?? 0,
  );
  const same = outletsHere(api).filter((o) => o.kind === outlet.kind);
  const all = same.reduce((sum, o) => sum + followersOf(api, o.id).length, 0);
  const slice = all
    ? followersOf(api, outletId).length / all
    : 1 / Math.max(1, same.length);
  return Math.round(ofKind * slice);
}

function contestOf(api: CoreAPI, contestId: string): ContestRow {
  return electionsContestOf(api, contestId) as unknown as ContestRow;
}

/**
 * Who an interview is with: a candidate on the ballot (their filing) or an
 * officeholder between races (no filing; their party from the seat they
 * hold).
 */
export interface Speaker {
  readonly personId: string;
  readonly party: string | null;
  readonly filing: FilingRow | null;
}

function asSpeaker(who: FilingRow | Speaker): Speaker {
  return "filing" in who
    ? who
    : { personId: who.personId, party: who.party ?? null, filing: who };
}

function servingTerms(api: CoreAPI, personId: string): readonly TermRow[] {
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return [];
  return (
    api
      .moduleState(OFFICES_MODULE_ID)
      .table("terms")
      .query("byPerson", [personId]) as unknown as TermRow[]
  ).filter((t) => t.status === "serving");
}

/** An officeholder as a speaker, or null for someone who holds no seat. */
export function officeholderSpeaker(
  api: CoreAPI,
  personId: string,
): Speaker | null {
  const term = servingTerms(api, personId)[0];
  return term ? { personId, party: term.party ?? null, filing: null } : null;
}

function platformOf(api: CoreAPI, who: FilingRow | Speaker): readonly Stance[] {
  const filing = asSpeaker(who).filing;
  // Between races there is no platform; the record and their views speak.
  if (!filing) return [];
  const campaign = api.state.modules.has(CAMPAIGNS_MODULE_ID)
    ? (api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("campaigns")
        .get(filing.id) as unknown as CampaignRow | undefined)
    : undefined;
  return campaign?.platform ?? parsePlatform(filing.platform);
}

function isIncumbent(api: CoreAPI, contest: ContestRow, personId: string) {
  if (!contest.incumbentTermId || !api.state.modules.has(OFFICES_MODULE_ID))
    return false;
  const term = api
    .moduleState(OFFICES_MODULE_ID)
    .table("terms")
    .get(contest.incumbentTermId) as unknown as TermRow | undefined;
  return term?.personId === personId;
}

/**
 * How much of the town knows a candidate: the people who've heard of them and
 * the counted households their mail reached (`campaignRecognition`).
 */
function knownShare(api: CoreAPI, filing: FilingRow): number {
  if (!api.state.modules.has(CAMPAIGNS_MODULE_ID)) return 0;
  const campaigns = api.moduleState(CAMPAIGNS_MODULE_ID);
  if (campaigns.table("campaigns").get(filing.id))
    return campaignRecognition(api, filing.id);
  const adults =
    [...(api.state.peopleByPlace.get(lawChain(api).townPlaceId) ?? [])]
      .length || 1;
  return (
    (
      campaigns
        .table("impressions")
        .query("byCandidate", [filing.personId]) as unknown as ImpressionRow[]
    ).filter((i) => i.heardOf).length / adults
  );
}

/**
 * A candidate's case for accepting an interview, before temperament: a base,
 * the share of the town the outlet reaches, less a sitting official's
 * reluctance, and how they stand with the reporter who asks.
 */
export function acceptCase(reasons: {
  readonly reach: number;
  readonly incumbent: boolean;
  readonly closeness: number;
  readonly grudge: number;
}): number {
  return (
    pressParameter("interviewAcceptBase") +
    pressParameter("interviewReachWeight") * Math.min(1, reasons.reach) -
    (reasons.incumbent ? pressParameter("interviewIncumbentReluctance") : 0) +
    reasons.closeness -
    reasons.grudge
  );
}

/**
 * The people of one level of the town's government: the town, its county, its
 * state, or the nation (more than any outlet serves).
 */
function peopleAt(api: CoreAPI, level: WireLevel): number {
  const town =
    Number(api.state.placeMetadata.referencePopulation) ||
    api.state.people.size;
  if (level === "town") return town;
  if (level === "nation") return Number.POSITIVE_INFINITY;
  const chain = lawChain(api);
  if (level === "state") {
    const base = BASES.places[chain.stateKey];
    return Math.max(
      town,
      base?.population2024 ??
        base?.puertoRicoPopulation2025 ??
        base?.islandAreaPopulation2020 ??
        town,
    );
  }
  const county = chain.countyGeoids[0];
  return Math.max(
    town,
    (county ? BASES.countyPopulation2024[county] : undefined) ?? town,
  );
}

/** The level whose people an office answers to. */
const OFFICE_LEVEL: Readonly<Record<string, WireLevel>> = {
  federal: "nation",
  state: "state",
  county: "county",
};

/**
 * The share of an outlet's audience that a level's people make up, 0 to 1:
 * one for a national outlet, and for a town's outlet the level's people over
 * the people it serves. A market's station serves the state's people over its
 * markets, so a village is a sliver of it and the state is all of it.
 */
export function levelAudienceShare(
  api: CoreAPI,
  outlet: OutletRow,
  level: WireLevel,
): number {
  const served = servedPeople(api, outlet);
  return served ? Math.min(1, peopleAt(api, level) / served) : 1;
}

/**
 * The people an outlet answers to: those it serves (`audiencePeople`), but
 * the town's own for the outlet that holds its record (`recordOutletOf`), whose beat is
 * the town's government and record however wide it reaches. None for a
 * national outlet.
 */
function servedPeople(api: CoreAPI, outlet: OutletRow): number | undefined {
  if (!outlet.audiencePeople) return undefined;
  // The outlet that holds the town's record now: the outlet of record, or,
  // once it has no reporter living to file, the local outlet that took the
  // record over (`recordOutletOf`, which the police log reads too).
  return outlet.id === (recordOutletOf(api) ?? townOutlet(api)?.id)
    ? Math.min(outlet.audiencePeople, peopleAt(api, "town"))
    : outlet.audiencePeople;
}

/**
 * The share of an outlet's audience a race's voters make up, 0 to 1: the
 * race's people (the town's over the town's share of the race,
 * `townShareOfRace`) over the people the outlet serves.
 */
export function raceAudienceShare(
  api: CoreAPI,
  outlet: OutletRow,
  contestId: string,
): number {
  const served = servedPeople(api, outlet);
  if (!served) return 1;
  const ofRace = api.state.modules.has(CAMPAIGNS_MODULE_ID)
    ? townShareOfRace(api, contestId)
    : 1;
  if (!(ofRace > 0)) return 1;
  return Math.min(1, peopleAt(api, "town") / ofRace / served);
}

/**
 * The share of an outlet's audience a person answers to: their race's voters
 * when they are on a ballot, else the people of the highest office they hold.
 */
function speakerAudienceShare(
  api: CoreAPI,
  outlet: OutletRow,
  speaker: Speaker,
): number {
  if (speaker.filing)
    return raceAudienceShare(api, outlet, speaker.filing.contestId);
  return servingTerms(api, speaker.personId).reduce((widest, term) => {
    const office = api
      .moduleState(OFFICES_MODULE_ID)
      .table("offices")
      .get(term.officeId) as unknown as { level: string } | undefined;
    return Math.max(
      widest,
      levelAudienceShare(
        api,
        outlet,
        OFFICE_LEVEL[office?.level ?? ""] ?? "town",
      ),
    );
  }, 0);
}

/**
 * How newsworthy a candidate is to a reporter: how many people in town have
 * heard of them, whether they hold the seat, and their share of the money
 * raised in the race. To one outlet, that worth is weighed against the
 * outlet's own audience (`speakerAudienceShare`): a village race is a sliver
 * of a market station's viewers, however well the village knows its
 * candidates.
 */
export function newsworthiness(
  api: CoreAPI,
  who: FilingRow | Speaker,
  outlet?: OutletRow,
): number {
  const speaker = asSpeaker(who);
  const worth = townNewsworthiness(api, speaker);
  return outlet ? worth * speakerAudienceShare(api, outlet, speaker) : worth;
}

/** A person's newsworthiness to the town (`newsworthiness`). */
function townNewsworthiness(api: CoreAPI, speaker: Speaker): number {
  const filing = speaker.filing;
  const officeWorth = servingTerms(api, speaker.personId).reduce(
    (highest, term) => {
      const office = api
        .moduleState(OFFICES_MODULE_ID)
        .table("offices")
        .get(term.officeId) as unknown as
        { kind: string; level: string } | undefined;
      if (!office) return highest;
      const key = `officeNewsworthiness:${office.kind}`;
      const fallback = `officeNewsworthiness:${office.level}`;
      return Math.max(
        highest,
        pressParameter(key in PARAMETERS ? key : fallback),
      );
    },
    0,
  );
  if (!filing) {
    // An officeholder between races: who has heard of them, and the seat.
    const campaigns = api.state.modules.has(CAMPAIGNS_MODULE_ID)
      ? api.moduleState(CAMPAIGNS_MODULE_ID)
      : null;
    const adults =
      api.state.peopleByPlace.get(lawChain(api).townPlaceId)?.size || 1;
    // Each voter once, across the races they were met in.
    const known = campaigns
      ? new Set(
          (
            campaigns
              .table("impressions")
              .query("byCandidate", [
                speaker.personId,
              ]) as unknown as ImpressionRow[]
          )
            .filter((i) => i.heardOf)
            .map((i) => i.voterId),
        ).size / adults
      : 0;
    return (
      officeWorth +
      Math.min(1, known) +
      (servingTerms(api, speaker.personId).length
        ? pressParameter("incumbentNewsworthiness")
        : 0)
    );
  }
  const contest = contestOf(api, filing.contestId);
  const campaigns = api.state.modules.has(CAMPAIGNS_MODULE_ID)
    ? api.moduleState(CAMPAIGNS_MODULE_ID)
    : null;
  const known = knownShare(api, filing);
  const raised = (f: FilingRow) =>
    (
      campaigns?.table("campaigns").get(f.id) as unknown as
        CampaignRow | undefined
    )?.raisedMinor ?? 0;
  const total = ballot(api, contest.id).reduce((s, f) => s + raised(f), 0);
  return (
    officeWorth +
    Math.min(1, known) +
    (isIncumbent(api, contest, filing.personId)
      ? pressParameter("incumbentNewsworthiness")
      : 0) +
    (total > 0
      ? (raised(filing) / total) * pressParameter("moneyNewsworthiness")
      : 0)
  );
}

/**
 * A candidate's public position on a question: what they've stated, else
 * where they stand (through `reader`, their stance reader for a caller that
 * asks many questions; a fresh one otherwise).
 */
function statedPosition(
  api: CoreAPI,
  who: FilingRow | Speaker,
  platform: readonly Stance[],
  question: string,
  reader?: StanceReader,
): number {
  const { personId, party } = asSpeaker(who);
  return (
    platform.find((s) => s.question === question)?.position ??
    (reader ?? stanceReader(api, personId, party)).stance(question) ??
    0
  );
}

/**
 * Where a candidate stands on a question, as a reporter reads it: what they
 * said in the campaign, else how they last voted on it, else their own view
 * blended with their party's; 0 where none says. `reader` is their stance
 * reader for a caller that asks many questions; a fresh one otherwise.
 */
export function standingOn(
  api: CoreAPI,
  who: FilingRow | Speaker,
  question: string,
  reader?: StanceReader,
): {
  position: number;
  from: "platform" | "vote" | "party" | "none";
  recordId: string | null;
} {
  const { personId, party } = asSpeaker(who);
  const stated = platformOf(api, who).find((s) => s.question === question);
  if (stated)
    return { position: stated.position, from: "platform", recordId: null };
  const read = reader ?? stanceReader(api, personId, party);
  const vote = read.lastVote(question);
  if (vote)
    return { position: vote.stance.position, from: "vote", recordId: vote.id };
  // Their own view blended with their party's (GOV's campaign stances).
  const stance = read.stance(question);
  return stance === null
    ? { position: 0, from: "none", recordId: null }
    : { position: stance, from: "party", recordId: null };
}

/**
 * The vote on a question that a person's record holds last: its id and the
 * way it went (the position, above zero for the measure), or null for none.
 * What a sitting's further fact stands on and its lie contradicts.
 */
export function lastVoteOn(
  api: CoreAPI,
  personId: string,
  question: string,
): { readonly id: string; readonly position: number } | null {
  const vote = votesCast(api.state as CoreState, personId)
    .filter((entry) => entry.stance.question === question)
    .at(-1);
  return vote ? { id: vote.id, position: vote.stance.position } : null;
}

/**
 * Local adults' concern, by the people each resident record represents.
 * Build the audience once per interview; read the current stance rows for
 * each question. A child or someone elsewhere is not a local adult, and a
 * counted resident without a heard stance contributes only to the audience.
 */
export function townConcernReader(api: CoreAPI): (question: string) => number {
  if (!api.state.modules.has(VIEWS_MODULE_ID)) return () => 0;
  const town = lawChain(api).townPlaceId;
  const adultAge = api.parameter("votingAge");
  const adults = new Map<string, number>();
  for (const id of api.state.peopleByPlace.get(town) ?? []) {
    const person = api.state.people.get(id);
    if (person?.alive && ageOn(person, api.state.date) >= adultAge)
      adults.set(id, 1);
  }
  for (const resident of countedResidentsOf(api.state as CoreState, town)) {
    if (
      ageOn(resident, api.state.date) >= adultAge &&
      api.state.people.get(resident.id)?.alive !== false
    )
      adults.set(resident.id, resident.weight);
  }
  const count = [...adults.values()].reduce((sum, weight) => sum + weight, 0);
  const stances = api.moduleState(VIEWS_MODULE_ID).table("stances");
  return (question) => {
    const strength = (
      stances.query("byTopic", [question]) as unknown as ViewStance[]
    ).reduce(
      (sum, row) => sum + row.strength * (adults.get(row.personId) ?? 0),
      countedNewsConcern(api, town, question),
    );
    return Math.min(1, strength / Math.max(1, count));
  };
}

/**
 * The questions the seat a speaker runs for or holds decides (the same read
 * the filing panel lists its positions from), or null where they have none.
 */
function seatQuestions(
  api: CoreAPI,
  speaker: Speaker,
): ReadonlySet<string> | null {
  const offices = speaker.filing
    ? [contestOf(api, speaker.filing.contestId).officeId]
    : servingTerms(api, speaker.personId).map((t) => t.officeId);
  if (!offices.length) return null;
  const positions = new Set(
    offices.flatMap((officeId) => contestPositions(api, { officeId })),
  );
  // A body whose list is empty (a world that keeps no budget for it and whose
  // state lets it decide none of the platform questions) leaves nothing to
  // restrict to, so the reporter asks as before.
  return positions.size ? positions : null;
}

/**
 * What the reporter asks: the questions the race's record puts in play,
 * scored by every reason a reporter has to ask each one: a promise the
 * candidate broke; the incumbent's recent recorded votes; how far apart the
 * candidates (their stated positions, else their own and their party's)
 * stand; how much the town cares (the stances its people hold); and how
 * divisive the question is nationally. A question this candidate has
 * already been asked on the record counts for less each time, so outlets
 * and weeks ask different things. The press adds its own reads: a vote
 * that broke with the candidate's party, how far the candidate stands from
 * the asking outlet's line on what its readers care about (a hostile outlet
 * asks where the candidate is weakest with its audience), and the cause the
 * asking reporter is driven on.
 */
export function interviewQuestions(
  api: CoreAPI,
  who: FilingRow | Speaker,
  outlet?:
    | (Pick<OutletRow, "id" | "lean"> & Partial<Pick<OutletRow, "reporterIds">>)
    | null,
): readonly string[] {
  const score = new Map<string, number>();
  const add = (q: string | undefined, weight: number) => {
    if (q) score.set(q, (score.get(q) ?? 0) + weight);
  };
  const speaker = asSpeaker(who);
  const filing = speaker.filing;
  const personId = speaker.personId;
  // One stance reader per person and party label, for this call only:
  // nothing a stance reads is written while the questions are scored.
  const readers = new Map<string, StanceReader>();
  const readerOf = (of: FilingRow | Speaker): StanceReader => {
    const { personId: id, party } = asSpeaker(of);
    const key = `${id}\u0000${party ?? ""}`;
    let reader = readers.get(key);
    if (!reader) readers.set(key, (reader = stanceReader(api, id, party)));
    return reader;
  };
  scoreFromRecord(api, speaker, add);
  const own = platformOf(api, speaker);
  const rivals = filing
    ? ballot(api, filing.contestId).filter((f) => f.id !== filing.id)
    : [];
  const questions = [
    ...new Set([
      ...PLATFORM_QUESTIONS,
      ...own.map((s) => s.question),
      ...rivals.flatMap((r) => platformOf(api, r).map((s) => s.question)),
    ]),
  ].sort();
  const speakerReader = readerOf(speaker);
  const mine = new Map(
    questions.map((q) => [
      q,
      statedPosition(api, speaker, own, q, speakerReader),
    ]),
  );
  if (outlet)
    scoreOutletReaders(api, speaker, speakerReader, questions, outlet, add);
  // The asking reporter's own causes on a policy question.
  const reporterId = outlet?.reporterIds
    ? reporterFor(
        api,
        outlet as OutletRow,
        personId,
        asSpeaker(who).filing?.contestId ?? null,
      )
    : null;
  const reporter = reporterId ? api.state.people.get(reporterId) : undefined;
  if (reporter)
    for (const d of reporter.drives.values())
      if (d.kind === "cause" && isPolicyTopic(d.topic))
        add(d.topic, pressParameter("reporterCauseNewsWeight") * d.strength);
  for (const rival of rivals) {
    const theirs = platformOf(api, rival);
    const reader = readerOf(rival);
    for (const q of questions)
      add(
        q,
        (pressParameter("partyGapNewsWeight") *
          Math.abs(
            mine.get(q)! - statedPosition(api, rival, theirs, q, reader),
          )) /
          2,
      );
  }
  const concern = townConcernReader(api);
  for (const q of questions) {
    add(q, pressParameter("townConcernNewsWeight") * concern(q));
    add(
      q,
      pressParameter("divisiveNewsWeight") *
        Math.max(
          0,
          Math.abs(questionAxis(q)) - Math.abs(publicOffset(q, api.state.seed)),
        ),
    );
  }
  // A reporter asks what the seat's own body decides, and otherwise only what
  // is truly in the news in the town: a question the body cannot decide keeps
  // nothing but the town's concern for it, so it is asked as the town's news
  // and never for the candidate's record or the rivals' gap.
  const seat = seatQuestions(api, speaker);
  if (seat)
    for (const [q] of score)
      if (!seat.has(q))
        score.set(q, pressParameter("townConcernNewsWeight") * concern(q));
  scoreAskedBefore(api, personId, score);
  return [...score]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, pressParameter("questionsPerInterview"))
    .map(([q]) => q);
}

/** What the seat's own record makes news: broken promises, the votes cast, and votes against the party's side. */
function scoreFromRecord(
  api: CoreAPI,
  speaker: Speaker,
  add: (q: string | undefined, weight: number) => void,
): void {
  const filing = speaker.filing;
  const personId = speaker.personId;
  for (const p of promisesOf(api, personId))
    if (p.status === "broken")
      add(p.promise.stance.question, pressParameter("brokenPromiseNewsWeight"));
  // The seat's record: the race's incumbent, or an officeholder between races.
  const holds = filing
    ? isIncumbent(api, contestOf(api, filing.contestId), personId)
    : servingTerms(api, personId).length > 0;
  if (holds)
    for (const vote of votesCast(api.state as CoreState, personId).slice(
      -pressParameter("recordVotesConsidered"),
    ))
      add(vote.stance.question, pressParameter("recordVoteNewsWeight"));
  // The candidate's party: a recorded vote against their party's side.
  const side = partySide(speaker.party);
  if (side)
    for (const v of votesCast(api.state as CoreState, personId))
      if (
        Math.sign(v.stance.position) ===
        -side * Math.sign(questionAxis(v.stance.question))
      )
        add(v.stance.question, pressParameter("partyBreakNewsWeight"));
}

/** The asking outlet's readers: how far the candidate stands from the side the outlet's line takes, on what its followers care about. */
function scoreOutletReaders(
  api: CoreAPI,
  speaker: Speaker,
  speakerReader: StanceReader,
  questions: readonly string[],
  outlet: Pick<OutletRow, "id" | "lean">,
  add: (q: string | undefined, weight: number) => void,
): void {
  const followers = followersOf(api, outlet.id);
  // Each follower's lean, read once for every question.
  const leans = questions.length ? followers.map((id) => leanOf(api, id)) : [];
  for (const q of questions) {
    const care = leans.length
      ? leans.reduce(
          (s, lean) => s + Math.abs((lean / 2) * questionAxis(q)),
          0,
        ) / leans.length
      : 0;
    const line = Math.sign((outlet.lean / 2) * questionAxis(q));
    add(
      q,
      (pressParameter("outletReadersNewsWeight") *
        care *
        Math.abs(line - standingOn(api, speaker, q, speakerReader).position)) /
        2,
    );
  }
}

/** Asked before, on the record: less to learn from asking again. */
function scoreAskedBefore(
  api: CoreAPI,
  personId: string,
  score: Map<string, number>,
): void {
  const asked = new Map<string, number>();
  for (const row of table(api, "interviews").query("byCandidate", [
    personId,
  ]) as unknown as InterviewRow[])
    if (row.status !== "declined")
      for (const q of row.questions) asked.set(q, (asked.get(q) ?? 0) + 1);
  for (const [q, times] of asked)
    if (score.has(q))
      score.set(q, score.get(q)! - pressParameter("askedAgainPenalty") * times);
}

/**
 * An outlet's interviews of the last seven days not declined: the room its
 * week has used, for the press desk and the campaign day alike. Read a day at
 * a time from its own index; an interview is dated the day it was asked and
 * never later (`record`), so the seven days hold every one of the week's, and
 * the outlet's older ones are not walked.
 */
export function weekCount(api: CoreAPI, outletId: string): number {
  const interviews = table(api, "interviews");
  let taken = 0;
  for (let back = 6; back >= 0; back -= 1)
    for (const i of interviews.query("byOutletDate", [
      outletId,
      addDays(makeIsoDate(api.state.date), -back),
    ]) as unknown as InterviewRow[])
      if (i.status !== "declined") taken += 1;
  return taken;
}

function already(api: CoreAPI, outletId: string, filingId: string) {
  return (
    table(api, "interviews").query("byOutlet", [
      outletId,
    ]) as unknown as InterviewRow[]
  ).some((i) => i.filingId === filingId && i.status !== "declined");
}

/** Whether an outlet talked with this person within the last stretch. */
function talkedLately(api: CoreAPI, outletId: string, personId: string) {
  const since = addDays(
    makeIsoDate(api.state.date),
    -pressParameter("interviewAgainDays"),
  );
  return (
    table(api, "interviews").query("byCandidate", [
      personId,
    ]) as unknown as InterviewRow[]
  ).some(
    (i) =>
      i.outletId === outletId && i.status !== "declined" && i.date >= since,
  );
}

function record(api: CoreAPI, row: InterviewRow): InterviewRow {
  // A row dated after today would fall outside the week `weekCount` reads.
  if (bookkeeping() && makeIsoDate(row.date) > api.state.date)
    throw new Error(`Interview ${row.id} is dated after ${api.state.date}.`);
  table(api, "interviews").put(row as unknown as ModuleRow);
  return row;
}

/** How an outlet weighs someone asking it for an interview. */
export interface OutletInterest {
  /** How newsworthy they are (`newsworthiness`). */
  readonly worth: number;
  /** The editor's regard for them, weighted. */
  readonly head: number;
  /** The owner's regard for them, weighted. */
  readonly owner: number;
  /** The share of the outlet's followers who have heard of them, weighted. */
  readonly readers: number;
  readonly total: number;
}

/**
 * How much an outlet wants to talk with someone who asks: how newsworthy
 * they are, its editor's and owner's regard for them (closeness, a grudge,
 * how near their views sit), and how many of its followers know who they
 * are.
 */
export function outletInterest(
  api: CoreAPI,
  outlet: OutletRow,
  speaker: Speaker,
): OutletInterest {
  const p = pressParameter;
  const regardOf = (id: string | null) =>
    id && api.state.people.get(id)?.alive
      ? regard(api, p, id, speaker.personId)
      : 0;
  const worth = newsworthiness(api, speaker, outlet);
  const head = p("interestHeadWeight") * regardOf(outlet.headId);
  const owner = p("slantOwnerWeight") * regardOf(outlet.ownerId);
  const followers = followersOf(api, outlet.id);
  const heard =
    followers.length && api.state.modules.has(CAMPAIGNS_MODULE_ID)
      ? new Set(
          (
            api
              .moduleState(CAMPAIGNS_MODULE_ID)
              .table("impressions")
              .query("byCandidate", [
                speaker.personId,
              ]) as unknown as ImpressionRow[]
          )
            .filter((i) => i.heardOf)
            .map((i) => i.voterId),
        )
      : new Set<string>();
  const readers =
    p("interestReadersWeight") *
    (followers.length
      ? followers.filter((id) => heard.has(id)).length / followers.length
      : 0);
  return { worth, head, owner, readers, total: worth + head + owner + readers };
}

/**
 * A candidate or an officeholder asks an outlet for an interview, at any
 * time. A candidate asks with their filing; an officeholder between races
 * with no filing. The outlet decides by its reads: a reporter with room this
 * week, and its interest (`outletInterest`: how newsworthy they are, its
 * editor's and owner's regard, its followers who know them) over its bar.
 * A refusal is a record like a yes. A yes comes with its questions, for the
 * one asked to answer (`answerInterview`).
 */
export function requestInterview(
  api: CoreAPI,
  input: {
    readonly outletId: string;
    readonly filingId?: string | null;
    readonly personId?: string;
  },
): InterviewRow {
  if (input.filingId)
    return arrange(api, input.filingId, input.outletId, "candidate");
  if (!input.personId)
    throw new Error("An interview needs a filing or a person");
  const speaker = officeholderSpeaker(api, input.personId) ?? {
    personId: input.personId,
    party: null,
    filing: null,
  };
  return arrangeWith(api, speaker, input.outletId, "candidate");
}

function arrange(
  api: CoreAPI,
  filingId: string,
  outletId: string,
  askedBy: InterviewRow["askedBy"],
): InterviewRow {
  const filing = filingOf(api, filingId) as unknown as FilingRow;
  if (!filing) throw new Error(`No filing ${filingId}`);
  return arrangeWith(api, asSpeaker(filing), outletId, askedBy);
}

function arrangeWith(
  api: CoreAPI,
  speaker: Speaker,
  outletId: string,
  askedBy: InterviewRow["askedBy"],
): InterviewRow {
  const outlet = table(api, "outlets").get(outletId) as unknown as
    OutletRow | undefined;
  if (!outlet) throw new Error(`No outlet ${outletId}`);
  const filing = speaker.filing;
  const worth = newsworthiness(api, speaker, outlet);
  const key = filing?.id ?? speaker.personId;
  const base = {
    // One row per ask: a second ask the same day never overwrites the first.
    id: `interview:${outletId}:${key}:${api.state.date}:${
      (
        table(api, "interviews").query("byOutlet", [
          outletId,
        ]) as unknown as InterviewRow[]
      ).filter((i) => (i.filingId ?? i.candidateId) === key).length
    }`,
    outletId,
    candidateId: speaker.personId,
    filingId: filing?.id ?? null,
    contestId: filing?.contestId ?? null,
    askedBy,
    date: api.state.date,
    questions: [] as string[],
    answers: [] as InterviewAnswer[],
    audience: 0,
    newsworthiness: worth,
    reporterId: reporterFor(
      api,
      outlet,
      speaker.personId,
      filing?.contestId ?? null,
    ),
    storyId: null,
  };
  const declined = (
    reason: InterviewRow["reason"],
    interest: OutletInterest | null = null,
  ) => record(api, { ...base, status: "declined", reason, interest });
  if (filing) {
    if (
      contestOf(api, filing.contestId).electionDate < api.state.date ||
      !inTheRace(api, filing)
    )
      return declined("race-over");
    if (already(api, outletId, filing.id))
      return declined("already-interviewed");
  } else {
    // Between races, only one who holds a seat has a record to be asked on.
    if (!servingTerms(api, speaker.personId).length)
      return declined("no-standing");
    if (talkedLately(api, outletId, speaker.personId))
      return declined("already-interviewed");
  }
  if (weekCount(api, outletId) >= pressParameter("interviewsPerWeek"))
    return declined("no-room");
  // One who asks is weighed by the outlet's people and readers (a friend of
  // the owner may get airtime their name alone would not); an outlet's own
  // invitation was already its choice.
  const bar = newsworthyBar(outlet);
  const interest =
    askedBy === "candidate" ? outletInterest(api, outlet, speaker) : null;
  if (interest && interest.total < bar)
    return declined(
      worth < bar ? "not-newsworthy" : "not-interested",
      interest,
    );
  if (!interest && worth < bar) return declined("not-newsworthy");
  const arranged = record(api, {
    ...base,
    status: "invited",
    reason: null,
    interest,
    questions: interviewQuestions(api, speaker, outlet),
  });
  // A paper that says yes to the candidate's own ask sits down with them: the
  // same invitation event an outlet's own ask puts, which the director stages
  // as the interview.
  if (askedBy === "candidate" && arranged.status === "invited")
    invitation(api, arranged);
  return arranged;
}

/**
 * How newsworthy a candidate must be for an outlet to give them an interview:
 * a national outlet's bar, a television station's, else any candidate.
 */
function newsworthyBar(outlet: OutletRow): number {
  if (outlet.tier === "national") return pressParameter("nationalInterviewBar");
  return outlet.kind === "television" ? pressParameter("televisionBar") : 0;
}

/**
 * Which of an outlet's reporters asks a candidate: the one closest to them
 * (a friend gets the friendly reporter), else its first. A reporter never
 * covers themself or a race they are in (the outlet recuses them from the
 * records), so a paper whose only reporter is the candidate has none to send.
 */
function reporterFor(
  api: CoreAPI,
  outlet: OutletRow,
  candidateId: string,
  contestId: string | null = null,
): string | null {
  const rivals = new Set(
    contestId ? ballot(api, contestId).map((f) => f.personId) : [],
  );
  const reporters = (outlet.reporterIds ?? []).filter(
    (id) =>
      api.state.people.get(id)?.alive && id !== candidateId && !rivals.has(id),
  );
  if (!reporters.length) return null;
  // stopgapId: SG-PEOPLE-press-favors-and-leaks
  api.stopgap("SG-PEOPLE-press-favors-and-leaks");
  return reporters
    .map((id) => ({ id, tie: closeness(api, id, candidateId) }))
    .sort((a, b) => b.tie - a.tie || a.id.localeCompare(b.id))[0]!.id;
}

/**
 * Interviews offered to or arranged by a person, newest first; with a filing,
 * only that race's, read from its own index. The sort is by date, then id, so
 * the order is the same whichever index the rows come from.
 */
export function interviewsFor(
  api: CoreAPI,
  personId: string,
  filingId?: string,
): readonly InterviewRow[] {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
  return (
    (filingId === undefined
      ? table(api, "interviews").query("byCandidate", [personId])
      : table(api, "interviews").query("byCandidateFiling", [
          personId,
          filingId,
        ])) as unknown as InterviewRow[]
  )
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/**
 * Answer an arranged interview: a position on each question asked, or null
 * to decline it, each said with one of the conversation's moves (plain where
 * not given): plainly, with a further fact from the record, turning it back
 * on a rival, briefly, or the lie (a position the candidate's record
 * contradicts). The interview runs at once and the outlet prints it.
 */
export function answerInterview(
  api: CoreAPI,
  interviewId: string,
  answers: readonly InterviewAnswer[],
): InterviewRow {
  const row = table(api, "interviews").get(interviewId) as unknown as
    InterviewRow | undefined;
  if (!row || row.status !== "invited")
    throw new Error(`No interview waiting: ${interviewId}`);
  const speaker = speakerOf(api, row);
  const given = row.questions.map((question): InterviewAnswer => {
    const answer = answers.find((a) => a.question === question);
    const position =
      answer?.position === null || answer?.position === undefined
        ? null
        : Math.max(-1, Math.min(1, answer.position));
    const move: InterviewMove = answer?.move ?? "plain";
    // The record the answer rests on, or that it contradicts: the one the
    // answer names (a vote the sitting's further fact or lie is about), else
    // the vote their stand rests on.
    const truth = standingOn(api, speaker, question);
    return {
      question,
      position,
      move,
      recordId:
        answer?.recordId ?? (truth.from === "vote" ? truth.recordId : null),
    };
  });
  return publish(api, row, given);
}

/** Who an interview row is with: the filing's candidate, else the officeholder. */
function speakerOf(api: CoreAPI, row: InterviewRow): Speaker {
  if (row.filingId) {
    const filing = filingOf(api, row.filingId) as unknown as FilingRow;
    return asSpeaker(filing);
  }
  return (
    officeholderSpeaker(api, row.candidateId) ?? {
      personId: row.candidateId,
      party: null,
      filing: null,
    }
  );
}

const MOVE_WEIGHT: Readonly<Record<InterviewMove, string>> = {
  plain: "moveWeightPlain",
  further: "moveWeightFurther",
  turn: "moveWeightTurn",
  brief: "moveWeightBrief",
  lie: "moveWeightPlain",
};

function publish(
  api: CoreAPI,
  row: InterviewRow,
  answers: readonly InterviewAnswer[],
): InterviewRow {
  const statements: Stance[] = answers.flatMap((a) =>
    a.position === null ? [] : [{ question: a.question, position: a.position }],
  );
  if (row.filingId) campaignFor(api, row.filingId);
  const outlet = table(api, "outlets").get(
    row.outletId,
  ) as unknown as OutletRow;
  const audience = followersOf(api, row.outletId).filter(
    (id) => id !== row.candidateId,
  );
  const reporterId =
    row.reporterId ?? reporterFor(api, outlet, row.candidateId, row.contestId);
  meetAtInterview(api, row, reporterId);
  // How it reads in print: the outlet's line, the reporter's and publisher's
  // ties to the candidate and the candidate's ad money at the outlet.
  const said = statements[0];
  const printed = said
    ? slantOf(api, deskContext(api), outlet, reporterId ?? "", {
        topic: said.question,
        desiredChange: said.position > 0 ? "enact" : "repeal",
        subjectIds: [row.candidateId],
      })
    : null;
  const moves = answers.filter((a) => a.position !== null);
  const carry = moves.length
    ? moves.reduce(
        (s, a) => s + pressParameter(MOVE_WEIGHT[a.move ?? "plain"]),
        0,
      ) / moves.length
    : 0;
  // A friendly print carries the candidate's words further, a hostile one
  // less far.
  const weight =
    pressParameter("interviewWeight") *
    carry *
    Math.max(0, 1 + (printed?.slant ?? 0));
  // A candidate's words reach the race's voters as campaign statements;
  // an officeholder's between races reach readers through the story alone.
  const causes = row.filingId
    ? makeStatements(api, {
        filingId: row.filingId,
        venue: row.outletId,
        statements,
        audienceIds: audience,
        act: "interview",
        weight,
        faceToFace: false,
      })
    : [];
  let storyId: string | null = null;
  let reached = causes.length;
  if (said && reporterId && api.state.people.has(reporterId)) {
    const story = printItem(
      api,
      deskContext(api),
      outlet,
      reporterId,
      {
        id: row.id,
        kind: "interview",
        date: api.state.date,
        level: "town",
        topic: said.question,
        desiredChange: said.position > 0 ? "enact" : "repeal",
        ending: false,
        subjectIds: api.state.people.has(row.candidateId)
          ? [row.candidateId]
          : [],
      },
      null,
      {
        interviewId: row.id,
        ...(printed ? { slant: printed } : {}),
        facts: { [`interview:${row.id}:candidate`]: row.candidateId },
      },
    );
    storyId = story.id;
    if (!row.filingId) reached = story.receivedNamed;
  }
  const done: InterviewRow = {
    ...row,
    status: "published",
    answers,
    audience: reached,
    reporterId,
    storyId,
  };
  record(api, done);
  scheduleDigs(api, row, answers, reporterId);
  emitPublished(api, row, answers, statements.length, storyId);
  return done;
}

/** The interview is time together: a reporter and a candidate who never met now have, and those who had grow closer. */
function meetAtInterview(
  api: CoreAPI,
  row: InterviewRow,
  reporterId: string | null | undefined,
): void {
  if (reporterId && api.state.people.has(row.candidateId)) {
    const hours = pressParameter("interviewHours");
    if (
      !api.meet(reporterId, row.candidateId, {
        placeId: lawChain(api).townPlaceId,
        sourceId: row.id,
        cause: "interview",
        hours,
      })
    )
      api.relationship(
        reporterId,
        row.candidateId,
        "contact",
        hours,
        undefined,
        {
          cause: "interview",
          sourceId: row.id,
        },
      );
  }
}

/** A position the candidate's own votes contradict: the reporter may check the record and print what they find, weeks later. */
function scheduleDigs(
  api: CoreAPI,
  row: InterviewRow,
  answers: readonly InterviewAnswer[],
  reporterId: string | null | undefined,
): void {
  answers.forEach((answer, index) => {
    if (
      answer.position === null ||
      !answer.recordId ||
      !reporterId ||
      answer.move !== "lie"
    )
      return;
    const date = addDays(
      makeIsoDate(api.state.date),
      pressParameter("digDelayDays"),
    );
    api.moduleCalendar(PRESS_MODULE_ID).schedule({
      key: `press-dig:${row.id}:${index}`,
      date,
      kind: "press-dig",
      source: {
        tag: "ESTIMATED",
        citation: "A reporter checks a candidate's claim against the record",
        asOf: api.state.date,
        estimatedFrom: "digDelayDays",
      },
      sourceRecordIds: [row.id, String(index)],
    });
  });
}

/** The interview's published record, which the director reads to stage it. */
function emitPublished(
  api: CoreAPI,
  row: InterviewRow,
  answers: readonly InterviewAnswer[],
  answered: number,
  storyId: string | null,
): void {
  api.emit({
    id: `interview-published:${row.id}`,
    date: api.state.date,
    kind: "interview-published",
    personIds: api.state.people.has(row.candidateId) ? [row.candidateId] : [],
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `Interview ${row.id}`,
      asOf: api.state.date,
    },
    facts: {
      interviewId: row.id,
      outletId: row.outletId,
      candidateId: row.candidateId,
      ...(row.contestId ? { contestId: row.contestId } : {}),
      answered: String(answered),
      declined: String(answers.length - answered),
      // That the candidate sat for it: the sitting is the interview's scene,
      // so the director stages no second one after it.
      ...(api.state.durableLog.has(`${INTERVIEW_ACCEPTED_EVENT}:${row.id}`)
        ? { sat: "yes" }
        : {}),
      ...(storyId ? { storyId } : {}),
    },
  });
}

/**
 * A reporter checks a candidate's claim against their votes, on the day set
 * when the interview ran. Whether they dig is theirs: their own lean toward
 * digging over letting it go (every trait), their grudge against the
 * candidate, and their closeness to them, which holds them back. When they
 * dig, the outlet prints the record against the claim, and its readers think
 * less of the candidate.
 */
function checkClaim(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  const [interviewId, index] = work.sourceRecordIds;
  const row = table(api, "interviews").get(interviewId!) as unknown as
    InterviewRow | undefined;
  const answer = row?.answers[Number(index)];
  const reporter = row?.reporterId
    ? api.state.people.get(row.reporterId)
    : undefined;
  if (!row || !answer?.recordId || !reporter?.alive) return;
  const outlet = table(api, "outlets").get(row.outletId) as unknown as
    OutletRow | undefined;
  if (!outlet) return;
  const lean =
    decisionLean(api.state, reporter, "press.dig", "dig", "let-go") +
    grudge(api, reporter.id, row.candidateId) -
    closeness(api, reporter.id, row.candidateId);
  const dug = lean > 0;
  table(api, "digs").put({
    id: `${interviewId}:${index}`,
    interviewId,
    question: answer.question,
    recordId: answer.recordId,
    reporterId: reporter.id,
    lean,
    dug,
    date: api.state.date,
  } as unknown as ModuleRow);
  if (!dug) return;
  const vote = votesCast(api.state as CoreState, row.candidateId).find(
    (v) => v.id === answer.recordId,
  );
  const ctx = deskContext(api);
  const story = printItem(
    api,
    ctx,
    outlet,
    reporter.id,
    {
      id: `claim:${interviewId}:${index}`,
      kind: "claim-checked",
      date: api.state.date,
      level: "town",
      topic: answer.question,
      desiredChange: (vote?.stance.position ?? 0) > 0 ? "enact" : "repeal",
      ending: false,
      subjectIds: api.state.people.has(row.candidateId)
        ? [row.candidateId]
        : [],
    },
    null,
    {
      interviewId: row.id,
      slant: {
        slant: -Math.min(1, lean),
        reasons: {
          lean: 0,
          tie: -Math.min(1, lean),
          publisher: 0,
          advertiser: 0,
        },
      },
      facts: {
        [`claim:${interviewId}:${index}:record`]: answer.recordId,
      },
    },
  );
  // Its readers think less of a candidate whose record belies their word.
  for (const id of ctx.followers(outlet.id))
    if (id !== row.candidateId)
      touchImpression(api, {
        voterId: id,
        officialId: row.candidateId,
        act: "interview",
        target: -1,
        weight: pressParameter("contradictionWeight") * Math.min(1, lean),
        rapport: 0,
      });
  table(api, "digs").put({
    ...(table(api, "digs").get(`${interviewId}:${index}`) as object),
    storyId: story.id,
  } as unknown as ModuleRow);
}

/**
 * How a candidate who isn't the player answers: their platform's position,
 * else where their own view and their party's put them (`candidateStance`),
 * else (no view and no party) they decline. A candidate who has voted on the
 * question answers from the vote, or shades the answer toward where the town
 * stands (`shadesAnswer`); a shaded answer names the vote it contradicts,
 * which a reporter may check.
 */
export function candidateAnswers(
  api: CoreAPI,
  questions: readonly string[],
  who: FilingRow | Speaker,
): readonly InterviewAnswer[] {
  const { personId, party } = asSpeaker(who);
  const platform = platformOf(api, who);
  // An officeholder known only by their record weighs it with no lean.
  const person = api.state.people.get(personId) ?? { traits: {} };
  const votes = votesCast(api.state as CoreState, personId);
  const round = (x: number) => Math.round(x * 1000) / 1000;
  return questions.map((question): InterviewAnswer => {
    const stated = platform.find((s) => s.question === question);
    if (stated) return { question, position: stated.position, move: "plain" };
    const vote = votes.filter((v) => v.stance.question === question).at(-1);
    if (!vote) {
      // Their own view blended with their party's; none only with neither.
      const stance = candidateStance(api, personId, party, question);
      return {
        question,
        position: stance === null ? null : round(stance),
        move: "plain",
      };
    }
    const town = townStand(api, question);
    // The candidate weighs the town's stand against how far towns stand at
    // the furthest: a town that far reads as half way to an end.
    const felt = Math.max(
      -0.5,
      Math.min(0.5, (town / pressParameter("townStandReach")) * 0.5),
    );
    return shadesAnswer(api, person, felt, vote.stance.position)
      ? { question, position: round(town), move: "lie", recordId: vote.id }
      : {
          question,
          position: round(vote.stance.position),
          move: "plain",
          recordId: vote.id,
        };
  });
}

/**
 * Whether a candidate shades an answer about their own vote toward where the
 * town stands rather than owning the vote: the further apart the two stand
 * (half the distance, 0 to 1; the town as the candidate weighs it, half way
 * to an end at the furthest a town stands), the more the vote costs with the
 * people listening, and their own lean toward bending the truth over owning
 * it (every trait).
 */
export function shadesAnswer(
  api: CoreAPI,
  person: Pick<PersonState, "traits"> & { id?: string },
  town: number,
  voted: number,
): boolean {
  return leanedYes(
    api.state,
    person,
    "press.shade-answer",
    "shade",
    "own",
    pressParameter("shadeBase") +
      (pressParameter("shadeGapWeight") * Math.abs(town - voted)) / 2,
  );
}

/**
 * Where the town stands on a question, -1 to 1: the mean of its electorate's
 * own stances on it, in both tiers, by the one reader of where the town
 * stands (`electorateSides`, which a candidate's platform weighs too).
 */
export function townStand(api: CoreAPI, question: string): number {
  return electorateSides(api, question).mean;
}

/**
 * Each week in the run-up to a general election, every outlet asks the
 * candidates on the ballot it hasn't interviewed, most newsworthy first, as
 * far as its reporter has room. The player's invitations wait for an answer;
 * another candidate accepts unless shy and averse to conflict and risk, and
 * answers from their own positions.
 */
/**
 * The press writes a story about a record from before day one for the news
 * archive: the record becomes a wire item by the same rule as a live public
 * record, and the town's paper slants and frames it. Null where no press is
 * installed, or the record is outside the town's coverage.
 */
export function writeArchiveStory(
  api: CoreAPI,
  record: Readonly<CoreEventInput>,
): Story | null {
  const outlet = townOutlet(api);
  if (!outlet) return null;
  const chain = lawChain(api);
  const item = wireItem(api, record, {
    placeId: chain.townPlaceId,
    stateKey: chain.stateKey,
  });
  if (!item) return null;
  const reporterId =
    (outlet.reporterIds ?? []).find((id) => api.state.people.get(id)?.alive) ??
    null;
  const written = archiveItem(api, deskContext(api), outlet, reporterId, item, {
    recordId: record.id,
    ...(record.facts ?? {}),
  });
  if (written.printed)
    table(api, "archive").put(written.printed as unknown as ModuleRow);
  return written.story;
}

/**
 * The outlet that runs the town's own police log: the town's outlet of record
 * (`townOutlet`), or, when it has no reporter living to file it, the first
 * local outlet that has one.
 */
export function recordOutletOf(api: CoreAPI): string | undefined {
  const alive = (o: OutletRow) =>
    (o.reporterIds ?? []).some((id) => api.state.people.get(id)?.alive);
  const town = townOutlet(api);
  if (town && alive(town)) return town.id;
  return outletsHere(api).find((o) => o.tier === "local" && alive(o))?.id;
}

/** What the reporter's desk reads from the press. */
export function deskContext(api: CoreAPI): DeskContext {
  // Read once per desk run: a race's rivals and a campaign's ad money hold
  // for the day's stories.
  const rivals = new Map<string, readonly string[]>();
  const ads = new Map<string, number>();
  return {
    parameter: pressParameter,
    followers: (outletId) => followersOf(api, outletId),
    townPlaceId: lawChain(api).townPlaceId,
    recordOutletId: () => recordOutletOf(api),
    adMoney: (outlet, personId) => {
      const key = `${outlet.organizationId}|${personId}`;
      let held = ads.get(key);
      if (held === undefined) {
        held = adMoneyAt(api, outlet, personId);
        ads.set(key, held);
      }
      return held;
    },
    rivals: (personId) => {
      let held = rivals.get(personId);
      if (!held) {
        held = rivalsOf(api, personId);
        rivals.set(personId, held);
      }
      return held;
    },
    printed: (wireId, outletId) =>
      (
        table(api, "stories").query("byWire", [
          wireId,
        ]) as unknown as PrintedStory[]
      ).some((s) => s.outletId === outletId),
    printedAnywhere: (wireId) =>
      (table(api, "stories").query("byWire", [wireId]) as unknown[]).length > 0,
    save: (story) => table(api, "stories").put(story as unknown as ModuleRow),
    countedFollowers: (outlet) => countedFollowersOf(api, outlet as OutletRow),
    levelShare: (outlet, level) =>
      levelAudienceShare(api, outlet as OutletRow, level),
    paperOfRecord: (outlet) =>
      outlet.tier !== "national" && townOutlet(api)?.id === outlet.id,
  };
}

/**
 * The ad money a person's campaigns spent at an outlet: campaigns buy their
 * ads at the outlet with the widest audience, so it is what their open
 * campaigns spent where this outlet is that one.
 */
function adMoneyAt(
  api: CoreAPI,
  outlet: Pick<OutletRow, "organizationId">,
  personId: string,
): number {
  if (
    !api.state.modules.has(CAMPAIGNS_MODULE_ID) ||
    adOutlet(api)?.organizationId !== outlet.organizationId
  )
    return 0;
  let spent = 0;
  for (const filing of filingsOfPerson(
    api,
    personId,
  ) as unknown as FilingRow[]) {
    const contest = contestOf(api, filing.contestId);
    if (!contest || contest.electionDate < api.state.date) continue;
    spent +=
      (
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("campaigns")
          .get(filing.id) as unknown as CampaignRow | undefined
      )?.spentMinor ?? 0;
  }
  return spent;
}

/** Wire items past their freshness go: no reporter can pick them again. */
function forgetOldWire(api: CoreAPI): void {
  const fresh = pressParameter("storyFreshDays");
  // The week that just aged out (the desk runs weekly).
  for (let back = fresh + 1; back <= fresh + 7; back += 1) {
    const date = addDays(makeIsoDate(api.state.date), -back);
    for (const row of table(api, "wire").query("byDate", [date]))
      table(api, "wire").remove(row.id);
  }
}

/**
 * A hidden act surfaces (capability gap U2). Each person who now knows of it
 * (the one told, and the one who told) may take it to a reporter they know,
 * the closest: whether they do reads their own lean toward tipping off over
 * keeping quiet, their closeness to the reporter, and their regard for the
 * official, which holds them back. The reporter decides whether to dig (their
 * lean toward digging, a grudge against the official, closeness holding them
 * back, and the paper trail the act left); the outlet's owner and head decide
 * whether it runs (the reporter's case against their regard for the
 * official). A run is a public record naming the act: its readers learn it
 * and think less of the official, and every other outlet sees it on the wire.
 */
function tipOff(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  const key = Object.keys(event.facts ?? {}).find((k) =>
    k.startsWith("crime:"),
  );
  if (!key || !api.state.modules.has(CORRUPTION_MODULE_ID)) return;
  const crimeId = key.slice("crime:".length);
  const crime = api
    .moduleState(CORRUPTION_MODULE_ID)
    .table("crimes")
    .get(crimeId) as unknown as CrimeRecord | undefined;
  if (!crime?.taken || table(api, "tips").get(crimeId)) return;
  const officialId = crime.officialId;
  const staff = reportersHere(api);
  for (const knowerId of [...event.personIds, ...(event.witnessIds ?? [])]) {
    const knower = api.state.people.get(knowerId);
    if (!knower?.alive || knowerId === officialId) continue;
    const reporterId = [...staff.keys()]
      .filter((id) => id === knowerId || knower.knownIds.has(id))
      .sort(
        (a, b) =>
          closeness(api, knowerId, b) - closeness(api, knowerId, a) ||
          a.localeCompare(b),
      )[0];
    if (!reporterId) continue;
    const row = weighTip(api, {
      act: bribeAct(crimeId),
      officialId,
      knowerId,
      reporterId,
      staff,
      leak: false,
    });
    if (row?.exposedId) return;
  }
}

/** The town's outlets' reporters, each with the outlet they file for. */
function reportersHere(api: CoreAPI): Map<string, OutletRow> {
  const staff = new Map<string, OutletRow>();
  for (const outlet of outletsHere(api))
    for (const id of outlet.reporterIds ?? []) staff.set(id, outlet);
  return staff;
}

/**
 * An act the press can expose, named on the tip, the exposure and the story:
 * the id the tip is kept under, the fact that names the act and says what it
 * was, any more facts the exposure carries, the citation, and the fields that
 * name the act on the tip's row.
 */
interface ExposableAct {
  readonly id: string;
  readonly fact: readonly [key: string, word: string];
  readonly facts?: Readonly<Record<string, string>>;
  readonly citation: string;
  readonly row: Readonly<Record<string, unknown>>;
}

/** A bribe an official took: the crime record on the cash journal. */
const bribeAct = (crimeId: string): ExposableAct => ({
  id: crimeId,
  fact: [`crime:${crimeId}`, "bribe-taken"],
  citation: `A reporter's story on recorded bribe ${crimeId}`,
  row: { crimeId },
});

/**
 * One person's tip of a hidden act to a reporter, weighed in order: whether
 * the one who knows takes it (their lean toward tipping off over keeping
 * quiet, their closeness to the reporter, their regard for the official; a
 * leak is a tip the person chose to make), whether the reporter digs, and
 * whether the outlet's owner and head let it run. A run is a public record
 * and a story its readers take in. Returns the tip's row, or null when the
 * reporter is no longer there.
 */
function weighTip(
  api: CoreAPI,
  input: {
    readonly act: ExposableAct;
    readonly officialId: string;
    readonly knowerId: string;
    readonly reporterId: string;
    readonly staff: ReadonlyMap<string, OutletRow>;
    readonly leak: boolean;
  },
): Record<string, unknown> | null {
  const { act, officialId, knowerId, reporterId, staff } = input;
  const knower = api.state.people.get(knowerId);
  const reporter = api.state.people.get(reporterId);
  const outlet = staff.get(reporterId);
  if (!knower?.alive || !reporter?.alive || !outlet) return null;
  const p = pressParameter;
  const tip =
    reporterId === knowerId || input.leak
      ? 1
      : // Taking it to the nearest reporter, weighed against how they regard
        // the official, with the knower's temperament at its calibrated weight.
        leanedScore(
          api.state,
          knower,
          "press.tip",
          "tip",
          "keep",
          closeness(api, knowerId, reporterId) -
            regard(api, p, knowerId, officialId),
        );
  const row: Record<string, unknown> = {
    id: act.id,
    ...act.row,
    knowerId,
    reporterId,
    officialId,
    date: api.state.date,
    tip,
    dig: null,
    run: null,
    storyId: null,
    ...(input.leak ? { leaked: true } : {}),
  };
  if (tip <= 0) {
    table(api, "tips").put(row as unknown as ModuleRow);
    return row;
  }
  // The paper trail: the payment is on the cash journal, the award on the
  // government's books.
  const dig =
    decisionLean(api.state, reporter, "press.dig", "dig", "let-go") +
    grudge(api, reporterId, officialId) -
    closeness(api, reporterId, officialId) +
    p("tipDocumentsWeight");
  row.dig = dig;
  const run =
    dig -
    p("slantOwnerWeight") *
      (outlet.ownerId ? regard(api, p, outlet.ownerId, officialId) : 0) -
    p("slantPublisherWeight") *
      (outlet.headId ? regard(api, p, outlet.headId, officialId) : 0);
  row.run = dig > 0 ? run : null;
  if (dig > 0 && run > 0) {
    const exposedId = `press.exposed:${act.id}:${outlet.id}`;
    // A reporter asks the one exposed for comment before the story runs: it
    // runs in the outlet's next edition (`exposureCommentDays`, runExposure).
    const runsOn = addDays(
      makeIsoDate(api.state.date),
      p("exposureCommentDays"),
    );
    api.emit({
      id: exposedId,
      date: api.state.date,
      kind: PRESS_EXPOSED,
      personIds: api.state.people.has(officialId) ? [officialId] : [],
      placeId: outlet.placeId,
      publicRecord: true,
      news: true,
      topic: `conduct:${officialId}`,
      facts: {
        [act.fact[0]]: act.fact[1],
        ...act.facts,
        outletId: outlet.id,
        runsOn,
      },
      source: {
        tag: "SOURCED",
        citation: act.citation,
        asOf: api.state.date,
      },
    });
    row.exposedId = exposedId;
    row.outletId = outlet.id;
    row.runsOn = runsOn;
    row.fact = [...act.fact];
    api.moduleCalendar(PRESS_MODULE_ID).schedule({
      key: `press-run:${exposedId}`,
      date: runsOn,
      kind: "press-run",
      source: {
        tag: "ESTIMATED",
        citation:
          "An exposure runs in the outlet's next edition, after the one exposed is asked for comment",
        asOf: api.state.date,
        estimatedFrom: "exposureCommentDays",
      },
      sourceRecordIds: [String(row.id)],
    });
  }
  table(api, "tips").put(row as unknown as ModuleRow);
  return row;
}

/**
 * An exposure runs on its day (weighTip set it): the outlet prints the story,
 * puts it on the wire for the other outlets, and the one exposed's standing
 * with the outlet's followers falls as the story is read.
 */
function runExposure(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  const row = table(api, "tips").get(work.sourceRecordIds[0]!) as unknown as
    Record<string, unknown> | undefined;
  if (!row?.exposedId || row.storyId) return;
  const exposedId = String(row.exposedId);
  const officialId = String(row.officialId);
  const reporterId = String(row.reporterId);
  const outlet = outletsHere(api).find((o) => o.id === row.outletId);
  if (!outlet || !api.state.people.get(reporterId as PersonId)?.alive) return;
  const run = Number(row.run);
  const [factKey, factWord] = row.fact as [string, string];
  const ctx = deskContext(api);
  const story = printItem(
    api,
    ctx,
    outlet,
    reporterId,
    {
      id: exposedId,
      kind: PRESS_EXPOSED,
      date: api.state.date,
      level: "town",
      topic: `conduct:${officialId}`,
      desiredChange: "remove",
      ending: false,
      subjectIds: api.state.people.has(officialId) ? [officialId] : [],
    },
    null,
    {
      slant: {
        slant: -Math.min(1, run),
        reasons: { lean: 0, tie: 0, publisher: 0, advertiser: 0 },
      },
      facts: { [factKey]: factWord },
    },
  );
  table(api, "tips").put({
    ...row,
    storyId: story.id,
  } as unknown as ModuleRow);
  // In print, it is on the wire for the other outlets to carry.
  const exposure = api.state.durableLog.get(exposedId);
  if (exposure) {
    const chain = lawChain(api);
    const item = wireItem(api, exposure, {
      placeId: chain.townPlaceId,
      stateKey: chain.stateKey,
    });
    if (item) table(api, "wire").put(item as unknown as ModuleRow);
  }
  for (const id of ctx.followers(outlet.id))
    if (id !== officialId)
      touchImpression(api, {
        voterId: id,
        officialId,
        act: "interview",
        target: -1,
        weight: pressParameter("exposureWeight") * Math.min(1, run),
        rapport: 0,
      });
}

/**
 * The week's conflicts of interest reach the desk. An award a government
 * made in the last week whose record names a member who chose a firm they
 * own, or a relative or housemate owns (contracts.ts `conflicts`), is public
 * business the local reporters can read: the award on the government's books
 * is the paper trail. Each reporter of the town's local outlets, in outlet and
 * id order, weighs it as they weigh a tip they came to themself (nobody to
 * take it to): whether to dig, then whether the outlet's owner and head let
 * it run. The first to run it prints it and the others see it on the wire. A
 * reporter never covers themself, the firm's owner or either one's relatives.
 * Every conflict the desk weighs keeps a tip row under its award and member;
 * nothing rolls.
 */
function conflictBeat(api: CoreAPI): void {
  if (!api.state.modules.has(CONTRACTS_MODULE_ID)) return;
  // stopgapId: SG-PEOPLE-press-conflict-beat
  const local = outletsHere(api).filter((o) => o.tier !== "national");
  const staff = new Map<string, OutletRow>();
  for (const outlet of local)
    for (const id of outlet.reporterIds ?? []) staff.set(id, outlet);
  if (!staff.size) return;
  // Awards made since the desk last sat (it sits weekly; a conflict already
  // weighed keeps its tip row and is not weighed again).
  const awards = new Map<string, ContractAwardRow>();
  for (let back = 0; back <= api.parameter("daysPerWeek"); back += 1)
    for (const award of awardsOn(
      api,
      addDays(makeIsoDate(api.state.date), -back),
    ))
      if (award.conflicts.length) awards.set(award.id, award);
  for (const award of [...awards.values()].sort((a, b) =>
    a.id.localeCompare(b.id),
  ))
    for (const conflict of award.conflicts) {
      const act = conflictAct(award, conflict);
      if (
        !api.state.people.has(conflict.memberId) ||
        table(api, "tips").get(act.id)
      )
        continue;
      const reporters = local
        .flatMap((o) => [...(o.reporterIds ?? [])].sort())
        .filter(
          (id) =>
            ![conflict.memberId, conflict.ownerId].some(
              (party) =>
                id === party || familyRelation(api.state, id, party) !== null,
            ),
        );
      for (const reporterId of reporters) {
        api.stopgap("SG-PEOPLE-press-conflict-beat");
        const row = weighTip(api, {
          act,
          officialId: conflict.memberId,
          knowerId: reporterId,
          reporterId,
          staff,
          leak: false,
        });
        if (row?.exposedId) break;
      }
    }
}

/** A member's vote for a firm their family owns, as an act the press can expose. */
function conflictAct(
  award: ContractAwardRow,
  conflict: ContractAwardRow["conflicts"][number],
): ExposableAct {
  return {
    id: `${award.id}:${conflict.memberId}`,
    fact: [`award:${award.id}`, "conflict-of-interest"],
    facts: {
      memberId: conflict.memberId,
      organizationId: conflict.organizationId,
      ownerId: conflict.ownerId,
      relation: conflict.relation,
    },
    citation: `A reporter's story on contract award ${award.id}: ${conflict.memberId} chose a firm owned by ${conflict.relation === OWNER_RELATION ? "themself" : `their ${conflict.relation}`}.`,
    row: {
      awardId: award.id,
      memberId: conflict.memberId,
      organizationId: conflict.organizationId,
      relation: conflict.relation,
    },
  };
}

/**
 * A person who knows of a hidden act takes it to a reporter on purpose (a
 * leak): the tip is theirs to give,
 * so the first step is not weighed; the reporter still decides to dig and the
 * outlet's owner and head still decide to run it. The leaker is named on the
 * tip and in what the reporter knows, and the two spend time together. A tip
 * already in print is not leaked again. Returns the tip.
 */
export function leakToReporter(
  api: CoreAPI,
  input: {
    readonly leakerId: string;
    readonly reporterId: string;
    readonly crimeId: string;
  },
): Record<string, unknown> {
  const crime = api.state.modules.has(CORRUPTION_MODULE_ID)
    ? (api
        .moduleState(CORRUPTION_MODULE_ID)
        .table("crimes")
        .get(input.crimeId) as unknown as CrimeRecord | undefined)
    : undefined;
  if (!crime?.taken) throw new Error(`No hidden act to leak: ${input.crimeId}`);
  if (input.leakerId === crime.officialId)
    throw new Error("The official cannot leak their own act.");
  // They can leak only what they know: they were told of it, or they told it.
  const told = (
    table(api, "told").query("byCrime", [input.crimeId]) as unknown as {
      personIds: readonly string[];
    }[]
  ).some((row) => row.personIds.includes(input.leakerId));
  if (!told && input.leakerId !== crime.offererId)
    throw new Error(`${input.leakerId} does not know of ${input.crimeId}.`);
  const staff = reportersHere(api);
  if (!staff.has(input.reporterId))
    throw new Error(`${input.reporterId} reports for no outlet here.`);
  const had = table(api, "tips").get(input.crimeId) as unknown as
    Record<string, unknown> | undefined;
  if (had?.exposedId) return had;
  const row = weighTip(api, {
    act: bribeAct(input.crimeId),
    officialId: crime.officialId,
    knowerId: input.leakerId,
    reporterId: input.reporterId,
    staff,
    leak: true,
  })!;
  // The reporter knows who gave it to them, and the two have spent time together.
  api.observe(input.reporterId, {
    key: `leak:${input.crimeId}`,
    value: input.leakerId,
    learnedAt: api.state.date,
    sourceId: `leak:${input.crimeId}`,
    access: "told",
  });
  api.relationship(
    input.leakerId,
    input.reporterId,
    "contact",
    api.parameter("sourceMeetingMinutes") / api.parameter("minutesPerHour"),
  );
  return row;
}

/**
 * A magazine's profile: who it writes about is the person the fresh records
 * name most (ties to the outlet's own reporter's closeness, then id), not
 * profiled by it this year; how it reads is the story's framing (the owner's,
 * head's and reporter's regard and the outlet's line). Its readers' view of
 * the person moves toward the framing.
 */
function writeProfile(
  api: CoreAPI,
  ctx: DeskContext,
  outlet: OutletRow,
  wire: readonly WireItem[],
): void {
  const reporterId = (outlet.reporterIds ?? []).find(
    (id) => api.state.people.get(id)?.alive,
  );
  if (!reporterId) return;
  const yearAgo = addDays(makeIsoDate(api.state.date), -365);
  const done = new Set(
    storiesPrinted(api, outlet.id)
      .filter((s) => s.kind === "profile" && s.date >= yearAgo)
      .flatMap((s) => s.subjectIds),
  );
  const named = new Map<string, number>();
  for (const item of wire)
    for (const id of item.subjectIds)
      if (api.state.people.get(id)?.alive && !done.has(id))
        named.set(id, (named.get(id) ?? 0) + 1);
  const subjectId = [...named]
    .sort(
      (a, b) =>
        b[1] - a[1] ||
        closeness(api, reporterId, b[0]) - closeness(api, reporterId, a[0]) ||
        a[0].localeCompare(b[0]),
    )
    .map(([id]) => id)[0];
  if (!subjectId) return;
  const story = printItem(
    api,
    ctx,
    outlet,
    reporterId,
    {
      id: `profile:${outlet.id}:${subjectId}:${api.state.date}`,
      kind: "profile",
      date: api.state.date,
      level: "nation",
      topic: `person:${subjectId}`,
      desiredChange: "profile",
      ending: false,
      subjectIds: [subjectId],
    },
    null,
  );
  for (const id of ctx.followers(outlet.id))
    if (id !== subjectId)
      touchImpression(api, {
        voterId: id,
        officialId: subjectId,
        act: "interview",
        target: story.slant,
        weight: pressParameter("profileWeight"),
        rapport: 0,
      });
}

/**
 * The town's counted residents who follow an outlet: for a town outlet, its
 * share of the town's adults by their age bands' habits less its named
 * followers; for a national one, its kind's share of the town's counted
 * adults, split among the kind's outlets.
 */
function countedFollowersOf(api: CoreAPI, outlet: OutletRow): number {
  // Counted once a week: the count reads every counted household.
  const cached = countedCache.get(api.state);
  if (
    cached &&
    cached.date <= api.state.date &&
    api.state.date < addDays(makeIsoDate(cached.date), 7)
  ) {
    const held = cached.byOutlet.get(outlet.id);
    if (held !== undefined) return held;
  } else
    countedCache.set(api.state, { date: api.state.date, byOutlet: new Map() });
  const value = countedFollowersNow(api, outlet);
  countedCache.get(api.state)!.byOutlet.set(outlet.id, value);
  return value;
}
/**
 * The town's counted residents by place, read at most once a month: the
 * count walks every counted household, and an outlet's audience moves slowly.
 */
function countsThisMonth(api: CoreAPI): ReturnType<typeof residentCounts> {
  const held = countsCache.get(api.state);
  if (
    held &&
    held.date <= api.state.date &&
    api.state.date <
      addDays(makeIsoDate(held.date), pressParameter("audienceRecountDays"))
  )
    return held.rows;
  const rows = residentCounts(api.state as CoreState);
  countsCache.set(api.state, { date: api.state.date, rows });
  return rows;
}
const countsCache = new WeakMap<
  object,
  { date: string; rows: ReturnType<typeof residentCounts> }
>();
const countedCache = new WeakMap<
  object,
  { date: string; byOutlet: Map<string, number> }
>();

function countedFollowersNow(api: CoreAPI, outlet: OutletRow): number {
  if (outlet.tier !== "national")
    return Math.max(
      0,
      countedAudience(api, outlet) - followersOf(api, outlet.id).length,
    );
  const row = NATIONAL.kinds.find((k) => k.kind === outlet.kind);
  if (!row) return 0;
  return (
    (townFollowing(api).countedFollowers.get(outlet.kind) ?? 0) /
    Math.max(1, row.sides.length)
  );
}

/** The candidates on the ballot against a person in their open races. */
function rivalsOf(api: CoreAPI, personId: string): readonly string[] {
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return [];
  const out = new Set<string>();
  for (const filing of filingsOfPerson(
    api,
    personId,
  ) as unknown as FilingRow[]) {
    if (!standing(filing)) continue;
    const contest = contestOf(api, filing.contestId);
    if (!contest || contest.electionDate < api.state.date) continue;
    for (const rival of ballot(api, contest.id))
      if (rival.personId !== personId) out.add(rival.personId);
  }
  return [...out].sort();
}

/**
 * The story a school measure row is, if the paper may print it: the
 * graduation, or the spring tests, told once by their math row (reading is
 * said with it). One student's result is theirs, not the town's: a year with
 * a single senior or a single tested student is no story ("None of the 1
 * seniors in Reserve graduated" would name one teenager).
 */
export function schoolResultKind(
  row: SchoolMeasureRow,
): "graduation" | "tests" | null {
  if (row.students < 2) return null;
  return row.measure === SCHOOL_MEASURE.graduation
    ? "graduation"
    : row.measure === SCHOOL_MEASURE.math
      ? "tests"
      : null;
}

/** Fresh items on the wire, oldest first. */
/**
 * The school year's results reach the desk the week the school engine keeps
 * them (owner, Oct 29: side stories): how many of the town's seniors
 * graduated, and the spring tests' proficiency, one item each, worded from
 * the measure rows themselves (`graduation:<year>`, `tests:<year>`).
 */
function schoolResults(api: CoreAPI): void {
  if (!api.state.modules.has(SCHOOL_MODULE_ID)) return;
  const town = lawChain(api).townPlaceId;
  const since = addDays(
    makeIsoDate(api.state.date),
    -api.parameter("daysPerWeek"),
  );
  for (const row of api
    .moduleState(SCHOOL_MODULE_ID)
    .table("measures")
    .query("byPlace", [town]) as unknown as readonly SchoolMeasureRow[]) {
    if (row.date < since || row.date > api.state.date) continue;
    const kind = schoolResultKind(row);
    if (!kind) continue;
    const id = `${kind}:${row.startYear}`;
    if (table(api, "wire").get(id)) continue;
    const item: WireItem = {
      id,
      kind: `school.${kind}`,
      date: row.date,
      level: "town",
      topic: `school:${town}`,
      desiredChange: `school.${kind}`,
      ending: false,
      subjectIds: [],
      facts: { measureId: row.id },
    };
    table(api, "wire").put(item as unknown as ModuleRow);
  }
}

/** A resident's round birthday, as the briefs column prints it. */
export const MILESTONE_BIRTHDAY = "person.milestone-birthday";
/** A business's round year since its founding, as the briefs column prints it. */
export const BUSINESS_ANNIVERSARY = "organization.anniversary";
/** A resident's retirement, as the briefs column prints it. */
export const RETIREMENT = "person.retired";
/** The jobs engine's reason for a worker who leaves work for good. */
const RETIRED = "retired";

/** A reader's letter to the editor, as the press prints it. */
export const LETTER = "press.letter";
/** The trait engine's decision to write to the paper or keep quiet. */
const LETTER_DECISION = "press.letter";

/** The anniversary of a date in a year, as a date ("02-29" falls on the 28th outside leap years). */
function anniversaryIn(year: number, date: string): string {
  const day = date.slice(5);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return `${year}-${day === "02-29" && !leap ? "02-28" : day}`;
}

/**
 * The week's milestones, for the briefs column (words-paper-and-journal-
 * everyday-life; owner, Nov 1: "real ones with some good fluff"): a
 * resident of the town who retired this week (the jobs engine's record of
 * their leaving), one who reached a round birthday this week, and a
 * business in town that reached a round year since it was founded, each
 * from its own record's date (the person's birth date; the business
 * engine's founding row or its age at the opening). The round ages and
 * years are data (data/press/briefs.json, milestones).
 */
function milestones(api: CoreAPI): void {
  const c = api.state as CoreState;
  const town = lawChain(api).townPlaceId;
  const since = addDays(
    makeIsoDate(api.state.date),
    -api.parameter("daysPerWeek"),
  );
  const thisWeek = (date: string) => {
    const year = Number(api.state.date.slice(0, 4));
    // The week can span New Year's Day: the anniversary falls in this year
    // or the last.
    return [year, year - 1]
      .map((y) => anniversaryIn(y, date))
      .find((day) => day > since && day <= api.state.date);
  };
  const put = (item: WireItem) => {
    if (!table(api, "wire").get(item.id))
      table(api, "wire").put(item as unknown as ModuleRow);
  };
  // A full resident only: a counted resident's birthday is printed once
  // they are filled in (the notice names them).
  // stopgapId: SG-WORDS-milestone-birthday-full-people
  const jobs = c.modules.has(JOBS_MODULE_ID)
    ? api.moduleState(JOBS_MODULE_ID)
    : undefined;
  for (const id of c.peopleByPlace.get(town) ?? []) {
    const person = c.people.get(id);
    if (!person?.alive) continue;
    // A resident who retired this week, from the jobs engine's own record of
    // their leaving (reason "retired"), and the years they held the job.
    for (const row of (jobs?.table("changes").query("byPerson", [id]) ??
      []) as unknown as {
      date: string;
      kind: string;
      reasonKey: string;
      organizationId: string;
      jobId: string;
    }[]) {
      if (row.kind !== "left-work" || row.reasonKey !== RETIRED) continue;
      if (row.date <= since || row.date > api.state.date) continue;
      const held = [...(c.work.commitmentsByPerson.get(id) ?? [])]
        .map((cid) => c.work.commitments.get(cid))
        .find((commitment) => commitment?.jobId === row.jobId);
      const from = held?.heldSince ?? held?.startsAt;
      put({
        id: `retirement:${id}:${row.date}`,
        kind: RETIREMENT,
        date: row.date,
        level: "town",
        topic: `person:${id}`,
        desiredChange: RETIREMENT,
        ending: false,
        subjectIds: [id],
        facts: {
          personId: id,
          organizationId: row.organizationId,
          jobId: row.jobId,
          ...(from ? { since: from } : {}),
        },
      });
    }
    const day = thisWeek(person.birthDate);
    if (!day) continue;
    const age = Number(day.slice(0, 4)) - Number(person.birthDate.slice(0, 4));
    if (!briefs.milestones.birthdayAges.includes(age)) continue;
    put({
      id: `birthday:${person.id}:${day}`,
      kind: MILESTONE_BIRTHDAY,
      date: day,
      level: "town",
      topic: `person:${person.id}`,
      desiredChange: MILESTONE_BIRTHDAY,
      ending: false,
      subjectIds: [person.id],
      facts: { personId: person.id, age: String(age) },
    });
  }
  if (!c.modules.has(BUSINESS_MODULE_ID)) return;
  const business = api.moduleState(BUSINESS_MODULE_ID);
  const founded = [
    ...(
      business.table("ages").rows() as unknown as {
        id: string;
        foundedAt: string;
      }[]
    ).map((row) => ({ id: row.id, date: row.foundedAt })),
    ...(
      business.table("foundings").rows() as unknown as {
        organizationId: string;
        date: string;
      }[]
    ).map((row) => ({ id: row.organizationId, date: row.date })),
  ];
  for (const row of founded) {
    const book = c.finance.businesses.get(row.id);
    if (!book || book.closedAt) continue;
    if (c.organizations.get(row.id)?.placeId !== town) continue;
    const day = thisWeek(row.date);
    if (!day) continue;
    const years = Number(day.slice(0, 4)) - Number(row.date.slice(0, 4));
    if (!briefs.milestones.businessYears.includes(years)) continue;
    put({
      id: `anniversary:${row.id}:${day}`,
      kind: BUSINESS_ANNIVERSARY,
      date: day,
      level: "town",
      topic: row.id,
      desiredChange: BUSINESS_ANNIVERSARY,
      ending: false,
      subjectIds: [],
      facts: { organizationId: row.id, years: String(years), since: row.date },
    });
  }
}

/**
 * The week's letters to the editor (words-paper-and-journal-everyday-life;
 * the CTO's ruling, OWNER-DECISIONS Nov 1 20:00). For each town newspaper,
 * the readers whose stance was last moved by one of its recent stories about
 * a bill or a law weigh writing to it: how strongly they feel past the
 * strength it takes to write (`letterStrength`), with their temperament at
 * its calibrated weight (the press.letter decision, Mondak and Halperin
 * 2008), never the stance alone. The paper prints the strongest case among
 * those who would write, one letter a week, and a writer whose letter ran
 * waits the span the paper's letters policy sets before another, and longer
 * before another on the same question. The letter
 * names the bill or law the story reported and whether the writer is for it.
 */
function letters(api: CoreAPI): void {
  if (!api.state.modules.has(VIEWS_MODULE_ID)) return;
  const c = api.state as CoreState;
  const town = lawChain(api).townPlaceId;
  const ctx = deskContext(api);
  const fresh = addDays(
    makeIsoDate(api.state.date),
    -pressParameter("storyFreshDays"),
  );
  const spaced = addDays(
    makeIsoDate(api.state.date),
    -pressParameter("letterWriterDays"),
  );
  const sameQuestion = addDays(
    makeIsoDate(api.state.date),
    -pressParameter("letterTopicDays"),
  );
  const bar = pressParameter("letterStrength");
  // A writer's letters are the printed stories they wrote (the desk prints a
  // letter under its writer's name): none lately, and none on this question
  // for longer, since the paper has printed their say on it.
  const wroteLately = (id: string, topic: string) =>
    (
      table(api, "stories").query("byReporter", [
        id,
      ]) as unknown as PrintedStory[]
    ).some(
      (story) =>
        story.kind === LETTER &&
        (story.date > spaced ||
          (story.topic === topic && story.date > sameQuestion)),
    );
  // A counted reader's view is not moved by what they read, so none of their
  // stances cites a story; their letters wait on that.
  // stopgapId: SG-WORDS-letters-counted-readers
  for (const outlet of outletsHere(api)) {
    // Letters to the editor are a newspaper's page.
    if (outlet.tier === "national" || outlet.kind !== "newspaper") continue;
    const from = newsKey(`printed:${outlet.id}:`);
    let best:
      | {
          personId: string;
          stance: ReturnType<typeof stancesOf>[number];
          storyId: string;
          printed: PrintedStory;
          about: Readonly<Record<string, string>>;
          score: number;
        }
      | undefined;
    for (const id of ctx.followers(outlet.id)) {
      const person = c.people.get(id as PersonId);
      if (!person?.alive || person.placeId !== town) continue;
      for (const stance of stancesOf(api, id as PersonId)) {
        const cause = stance.causes.at(-1);
        if (!cause?.learnedFrom?.startsWith(from) || cause.date < fresh)
          continue;
        // A letter is for or against a policy the reader holds a side on.
        if (
          !isPolicyTopic(stance.topic) ||
          stance.topic.startsWith("budget-line:") ||
          !["enact", "repeal"].includes(stance.desiredChange)
        )
          continue;
        const score = leanedScore(
          c,
          person,
          LETTER_DECISION,
          "write",
          "keep",
          stance.strength - bar,
        );
        if (
          score <= 0 ||
          (best &&
            (score < best.score ||
              (score === best.score && id.localeCompare(best.personId) >= 0)))
        )
          continue;
        if (wroteLately(id, stance.topic)) continue;
        // The bill or law the story reported, from the story as they read it.
        const storyId = cause.learnedFrom.slice("news:".length);
        const printed = printedStoryOf(api, storyId);
        const about = storiesHeard(api, id as PersonId, cause.date).find(
          (row) => row.id === storyId,
        )?.facts;
        if (!printed || !(about?.billId || (about?.lawId && about.series)))
          continue;
        best = { personId: id, stance, storyId, printed, about, score };
      }
    }
    if (!best) continue;
    const { printed, about } = best;
    const id = `letter:${best.personId}:${api.state.date}`;
    if (table(api, "wire").get(id)) continue;
    table(api, "wire").put({
      id,
      kind: LETTER,
      date: api.state.date,
      level: "town",
      topic: best.stance.topic,
      desiredChange: best.stance.desiredChange,
      ending: false,
      subjectIds: [best.personId],
      facts: {
        personId: best.personId,
        outletId: outlet.id,
        storyId: best.storyId,
        topic: best.stance.topic,
        desiredChange: best.stance.desiredChange,
        strength: String(best.stance.strength),
        // For the bill or law when the writer wants the change it makes (a
        // letter answering a letter carries the change the bill makes).
        lawChange: about.lawChange ?? printed.recordedChange,
        side:
          best.stance.desiredChange ===
          (about.lawChange ?? printed.recordedChange)
            ? "for"
            : "against",
        ...(about.billId ? { billId: about.billId } : {}),
        ...(!about.billId && about.lawId
          ? {
              lawId: about.lawId,
              series: about.series ?? "",
              ...(about.level ? { level: about.level } : {}),
              ...(about.change ? { change: about.change } : {}),
            }
          : {}),
      },
    } as unknown as ModuleRow);
  }
}

/**
 * The police log of the month that just closed reaches the desk in the next
 * month's first week (owner, Oct 29: side stories, "fourth car stolen"): the
 * crimes the town's residents reported to police, worded from the crime
 * engine's own month record (`police-log:<month>`). A month with none
 * reported puts nothing on the wire.
 */
function policeLog(api: CoreAPI): void {
  if (!api.state.modules.has(CRIME_MODULE_ID)) return;
  if (Number(api.state.date.slice(8, 10)) > api.parameter("daysPerWeek"))
    return;
  const town = lawChain(api).townPlaceId;
  const month = addDays(
    makeIsoDate(`${api.state.date.slice(0, 8)}01`),
    -1,
  ).slice(0, 7);
  const id = `police-log:${month}`;
  if (table(api, "wire").get(id)) return;
  const row = api
    .moduleState(CRIME_MODULE_ID)
    .table("months")
    .get(`${town}:${month}`) as unknown as
    | { readonly types?: Record<string, { readonly reported?: number }> }
    | undefined;
  const reported = Object.values(row?.types ?? {}).reduce(
    (sum, type) => sum + (type.reported ?? 0),
    0,
  );
  if (!(reported > 0)) return;
  const item: WireItem = {
    id,
    kind: "crime.month",
    date: api.state.date,
    level: "town",
    topic: `crime:${town}`,
    desiredChange: "crime.month",
    ending: false,
    subjectIds: [],
    facts: {
      monthId: `${town}:${month}`,
      // How far the month stands from the town's own usual: the desk's
      // space for the log slides with it, down to nothing (Words lead,
      // Nov 14). A town with no earlier months has no usual to compare.
      ...policeLogComparison(api, town, month, reported),
    },
  };
  table(api, "wire").put(item as unknown as ModuleRow);
}

/**
 * How a town's police log for `month` stands against the town's usual: the
 * facts the wire item carries (vsUsual, usual, spread, rising, the months of
 * record, the chance and busier), read from the crime engine's month rows.
 * The desk's space and the words read these from the wire; dev mode's trace
 * reads the same function, so it shows what the paper read. A town with no
 * earlier months has no usual to compare.
 */
export function policeLogComparison(
  api: CoreAPI,
  town: string,
  month: string,
  reported: number,
): Record<string, string> {
  const usual = usualMonth(api, town, month);
  return usual
    ? {
        vsUsual: String(Math.round((reported / usual.total) * 1000) / 1000),
        // The words may compare the month with the town's usual only
        // once the usual rests on enough closed months (two months are
        // not a usual month), and only by how far the month stands off
        // the usual against the town's own spread of months.
        ...(usual.months >= pressParameter("briefUsualMinMonths")
          ? {
              usual: String(Math.round(usual.total * 10) / 10),
              spread: String(Math.round(usual.spread * 10) / 10),
              ...(usual.rising ? { rising: usual.rising } : {}),
            }
          : {}),
        // How many closed months the usual rests on, and how often a
        // month this busy comes by chance at that usual: a town with a
        // short record or a small usual is not called busy on chance.
        monthsOfRecord: String(usual.months),
        chance: String(
          Math.round(chanceOfMonthAtLeast(reported, usual.total) * 10000) /
            10000,
        ),
        ...(monthIsWellOver(usual.months, reported, usual.total)
          ? { busier: "yes" }
          : {}),
      }
    : {};
}

/** The town's closed crime months before `month` that its usual rests on, newest first. */
function usualMonthRows(
  api: CoreAPI,
  town: string,
  month: string,
): readonly { readonly id: string; readonly month: string }[] {
  return (
    api
      .moduleState(CRIME_MODULE_ID)
      .table("months")
      .query("byPlace", [town]) as unknown as {
      readonly id: string;
      readonly month: string;
    }[]
  )
    .filter((row) => row.month < month)
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, pressParameter("usualMonths"));
}

/**
 * Why a town's police log for a crime month stood where it did on the page,
 * for dev mode's trace (owner, Nov 16: what a thread traces by script, dev
 * mode traces in the game): the month's reported count, the comparison the
 * wire carried (`policeLogComparison`), the closed months the usual rests
 * on, and the share of a brief's space the desk gave it (`usualSpace`).
 * Read from the crime engine's month rows; nothing is kept.
 */
export function policeLogWhy(
  api: CoreAPI,
  monthRowId: string,
):
  | {
      readonly reported: number;
      readonly comparison: Readonly<Record<string, string>>;
      readonly usualMonthIds: readonly string[];
      readonly space: number;
    }
  | undefined {
  const row = api
    .moduleState(CRIME_MODULE_ID)
    .table("months")
    .get(monthRowId) as unknown as
    | {
        readonly placeId: string;
        readonly month: string;
        readonly types?: Record<string, { readonly reported?: number }>;
      }
    | undefined;
  if (!row) return undefined;
  const reported = Object.values(row.types ?? {}).reduce(
    (sum, type) => sum + (type.reported ?? 0),
    0,
  );
  const comparison = policeLogComparison(api, row.placeId, row.month, reported);
  return {
    reported,
    comparison,
    usualMonthIds: usualMonthRows(api, row.placeId, row.month).map(
      (month) => month.id,
    ),
    space: usualSpace({ facts: comparison }, pressParameter),
  };
}

/**
 * What the town's police log usually holds: the mean of what was reported in
 * its last twelve closed months before this one (at least two), and the
 * crime type whose count most passed its own usual this month. Read from the
 * crime engine's month rows; nothing is kept here.
 */
function usualMonth(
  api: CoreAPI,
  town: string,
  month: string,
):
  | { total: number; months: number; spread: number; rising?: string }
  | undefined {
  type Month = {
    readonly month: string;
    readonly types?: Record<string, { readonly reported?: number }>;
  };
  const rows = usualMonthRows(api, town, month) as readonly Month[];
  if (rows.length < 2) return undefined;
  const mean = (read: (row: Month) => number) =>
    rows.reduce((sum, row) => sum + read(row), 0) / rows.length;
  const total = mean((row) =>
    Object.values(row.types ?? {}).reduce(
      (sum, type) => sum + (type.reported ?? 0),
      0,
    ),
  );
  if (!(total > 0)) return undefined;
  // How far the town's own closed months stand off their mean: what is
  // unusual for this town is read from its own months, never picked.
  const monthTotals = rows.map((row) =>
    Object.values(row.types ?? {}).reduce(
      (sum, type) => sum + (type.reported ?? 0),
      0,
    ),
  );
  const spread = Math.sqrt(
    monthTotals.reduce((sum, n) => sum + (n - total) ** 2, 0) /
      Math.max(1, monthTotals.length - 1),
  );
  const now = api
    .moduleState(CRIME_MODULE_ID)
    .table("months")
    .get(`${town}:${month}`) as unknown as Month | undefined;
  let rising: string | undefined;
  let most = 0;
  for (const [type, tally] of Object.entries(now?.types ?? {})) {
    const over =
      (tally.reported ?? 0) - mean((row) => row.types?.[type]?.reported ?? 0);
    // A kind is said to have jumped only when it is itself clearly over its
    // own usual: two or more reports over, and the share where a brief has
    // all its space (the month's total could be over on noise alone).
    const own = mean((row) => row.types?.[type]?.reported ?? 0);
    if (
      over > most &&
      over >= 2 &&
      (tally.reported ?? 0) >= pressParameter("briefUsualCeiling") * own
    ) {
      most = over;
      rising = type;
    }
  }
  return { total, months: rows.length, spread, ...(rising ? { rising } : {}) };
}

/** True when the usual rests on enough months and chance rarely gives a month this busy. */
export function monthIsWellOver(
  months: number,
  count: number,
  usual: number,
): boolean {
  return (
    months >= pressParameter("briefUsualMinMonths") &&
    chanceOfMonthAtLeast(count, usual) < pressParameter("briefChanceBar")
  );
}

/**
 * How often a month at least this busy comes by chance in a town whose usual
 * month is `usual`: the chance of `count` or more reports when reports arrive
 * independently at the usual rate (the upper tail of a count with that mean).
 * A measure of the record against its own history, never a roll for what
 * anyone does.
 */
export function chanceOfMonthAtLeast(count: number, usual: number): number {
  let term = Math.exp(-usual);
  let below = 0;
  for (let k = 0; k < count; k += 1) {
    below += term;
    term *= usual / (k + 1);
  }
  return Math.max(0, 1 - below);
}

function freshWire(api: CoreAPI): WireItem[] {
  const out: WireItem[] = [];
  const days = pressParameter("storyFreshDays");
  for (let back = days; back >= 0; back -= 1) {
    const date = addDays(makeIsoDate(api.state.date), -back);
    out.push(
      ...(table(api, "wire").query("byDate", [date]) as unknown as WireItem[]),
    );
  }
  return out;
}

/** One printed story by its id (what a reader remembers it by), or undefined. */
export function printedStoryOf(
  api: CoreAPI,
  storyId: string,
): PrintedStory | undefined {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return undefined;
  return table(api, "stories").get(storyId) as unknown as
    PrintedStory | undefined;
}

/** The stories an outlet printed, newest first. */
export function storiesPrinted(
  api: CoreAPI,
  outletId: string,
): readonly PrintedStory[] {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
  return (
    table(api, "stories").query("byOutlet", [
      outletId,
    ]) as unknown as PrintedStory[]
  )
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** One interview row by its id, or undefined (the door the screens read an interview's questions through). */
export function interviewOf(
  api: CoreAPI,
  interviewId: string,
): InterviewRow | undefined {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return undefined;
  return table(api, "interviews").get(interviewId) as unknown as
    InterviewRow | undefined;
}

/** The stories the desk printed from one wire item, by the wire item's id. */
export function storiesOfWire(
  api: CoreAPI,
  wireId: string,
): readonly PrintedStory[] {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
  return table(api, "stories").query("byWire", [
    wireId,
  ]) as unknown as PrintedStory[];
}

/** The post someone holds at an outlet, by its title, wherever they live and whoever pays them; null for anyone else. */
export function pressPostOf(
  api: CoreAPI,
  personId: string,
): { readonly title: string; readonly outlet: string } | null {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return null;
  const row = table(api, "staff").get(personId) as unknown as
    StaffRow | undefined;
  const role = row && STAFF_ROLES.find((each) => each.id === row.role);
  const outlet =
    row &&
    (table(api, "outlets").get(row.outletId) as unknown as
      OutletRow | undefined);
  if (!role || !outlet) return null;
  const named = api.state.organizations.get(outlet.organizationId);
  if (!named) throw new Error(`The outlet ${outlet.id} has no organization.`);
  return { title: role.title, outlet: named.name };
}

/** A town outlet's people: its head and reporters, with their roles. */
export function deskOf(api: CoreAPI, outletId: string): readonly StaffRow[] {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return [];
  return table(api, "staff").query("byOutlet", [
    outletId,
  ]) as unknown as StaffRow[];
}

/**
 * Whether a person holds a job today: a full person's own job, or a job in
 * the counted workforce that the person was hired into (a hire from the
 * counts becomes a named person on the desk but keeps the counted job, and
 * may hold another job as well).
 */
function holdsJob(core: CoreState, personId: string, jobId: string): boolean {
  const job = core.jobs.get(jobId) ?? residentsRuntime(core)?.jobs.get(jobId);
  return (
    !!job &&
    job.personId === personId &&
    job.endsAt === undefined &&
    (core.people.get(personId)?.jobId === jobId || !core.jobs.has(jobId))
  );
}

/** Why one of an outlet's people left: death, a move, or the jobs engine's record. */
function whyLeft(api: CoreAPI, row: StaffRow): string {
  const person = api.state.people.get(row.id);
  if (!person?.alive) return "died";
  if (!row.jobId) return "unknown";
  if (!api.state.modules.has(JOBS_MODULE_ID)) return "left-job";
  const changes = api.moduleState(JOBS_MODULE_ID).table("changes");
  // The departure fell within the week since the last check.
  for (let back = 0; back < 7; back += 1) {
    const date = addDays(makeIsoDate(api.state.date), -back);
    for (const kind of ["layoff", "quit", "left-work", "closure"])
      if (changes.get(`job-change:${date}:${row.jobId}:${kind}`)) return kind;
  }
  return person.placeId === lawChain(api).townPlaceId ? "left-job" : "moved";
}

/**
 * Refresh the masthead from employment records. The jobs engine alone fills
 * vacancies; a reporter hired from the counts becomes a named person when
 * they join the desk. Off-town staff have no modeled payroll yet, so a death
 * leaves that role vacant rather than manufacturing another person.
 */
export function refreshPressStaff(api: CoreAPI): void {
  const core = api.state as CoreState;
  for (const outlet of outletsHere(api)) {
    const rows = [...deskOf(api, outlet.id)];
    for (const row of rows) {
      if (row.role === "owner" || row.leftOn) continue;
      const person = core.people.get(row.id);
      if (
        person?.alive &&
        (row.jobId === null || holdsJob(core, person.id, row.jobId))
      )
        continue;
      table(api, "staff").put({
        ...row,
        leftOn: core.date,
        leftBecause: whyLeft(api, row),
      } as unknown as ModuleRow);
    }
    // Indexed employer jobs, plus the very same jobs held by counted people.
    const jobs = [
      ...[...(core.finance.jobsByOrganization.get(outlet.organizationId) ?? [])]
        .map((id) => core.jobs.get(id)!)
        .filter((job) => job && job.endsAt === undefined),
      ...countedJobsOf(core, outlet.organizationId),
    ].sort((a, b) => a.id.localeCompare(b.id));
    for (const job of jobs) {
      const role = STAFF_ROLES.find(
        (row) => row.payParameter !== null && row.title === job.title,
      );
      if (!role) continue;
      const previous = table(api, "staff").get(job.personId) as
        StaffRow | undefined;
      if (previous?.jobId === job.id && !previous.leftOn) continue;
      const person = fillInPerson(core, job.personId);
      if (!person.alive || !holdsJob(core, person.id, job.id)) continue;
      table(api, "staff").put({
        id: person.id,
        outletId: outlet.id,
        role: role.id,
        jobId: job.id,
        hiredOn: core.work.commitmentsByPerson.get(person.id)
          ? ([...core.work.commitmentsByPerson.get(person.id)!]
              .map((id) => core.work.commitments.get(id)!)
              .find((row) => row.jobId === job.id)?.startsAt ?? core.date)
          : core.date,
      } as unknown as ModuleRow);
    }
    const active = deskOf(api, outlet.id).filter((row) => !row.leftOn);
    const heads = active.filter((row) => row.role === "head");
    const headId =
      heads.find((row) => row.id === outlet.headId)?.id ?? heads[0]?.id ?? null;
    const reporterIds = active
      .filter((row) => row.role === "reporter")
      .map((row) => row.id);
    table(api, "outlets").put({
      ...outlet,
      ownerId: ownerOf(api, outlet.organizationId) ?? outlet.ownerId,
      headId,
      reporterIds,
    } as unknown as ModuleRow);
  }
  pressStaffChanged(api);
}

/**
 * When a paper closes, the papers left share its market: each takes the
 * readers and newsroom that the market now divides into, by the same formulas
 * as at the opening, and its books' demand and cost are reset to them.
 */
export function reassessSharedMarkets(api: CoreAPI): void {
  const core = api.state as CoreState;
  const enrolled = table(api, "employerEnrollment");
  const open = openOfKind(api, "newspaper");
  for (const outlet of outletsHere(api)) {
    if (outlet.kind !== "newspaper" || outlet.tier === "national") continue;
    const book = core.finance.businesses.get(outlet.organizationId);
    const row = enrolled.get(outlet.id) as unknown as
      { papers?: number } | undefined;
    if (!book || book.closedAt || !row || row.papers === open) continue;
    const demand = expectedRevenueYearMinor(api, outlet);
    const cost = outsideNewsroomYearMinor(
      api,
      outlet,
      deskOf(api, outlet.id).filter((s) => !s.leftOn).length,
    );
    book.anchorAnnualDemandMinor = book.annualDemandMinor = demand;
    book.capacityMinor = demand;
    book.anchorAnnualOtherCostsMinor = book.annualOtherCostsMinor = cost;
    enrolled.put({ ...row, papers: open } as unknown as ModuleRow);
  }
}

/**
 * The first press week of each month, each outlet's yearly revenue is
 * last month's, times twelve.
 */
function reviewOutletRevenue(api: CoreAPI, monthStart: boolean): void {
  const deps = outletMoneyDeps(api);
  // A restored world has no money hooks until the press puts them back.
  installOutletMoney(api, deps);
  const core = api.state as CoreState;
  const payer = outsideCustomersOf(core, lawChain(api).townPlaceId);
  payWiderAudience(api, deps, payer, api.parameter("daysPerWeek"));
  if (!monthStart) return;
  reassessSharedMarkets(api);
  payMarket(api, deps, payer);
  const last = addDays(makeIsoDate(`${core.date.slice(0, 7)}-01`), -1).slice(
    0,
    7,
  );
  const yearly = outletYearlyRevenue(api, deps, last);
  for (const outlet of outletsHere(api)) {
    const revenue = yearly.get(outlet.organizationId);
    if (revenue === undefined || revenue === outlet.audienceRevenueMinor)
      continue;
    table(api, "outlets").put({
      ...outlet,
      audienceRevenueMinor: revenue,
    } as unknown as ModuleRow);
  }
}

/** Press people given a household cost (owners, and staff from outside the town) spend what it came to since last week out of what they hold. */
function pressPeopleLive(api: CoreAPI): void {
  for (const raw of table(api, "staff").rows()) {
    const row = raw as unknown as StaffRow;
    if (!row.livedThrough || row.livedThrough >= api.state.date) continue;
    spendLivingCost(
      api,
      row.id,
      daysBetweenText(row.livedThrough, api.state.date),
    );
    table(api, "staff").put({
      ...row,
      livedThrough: api.state.date,
    } as unknown as ModuleRow);
  }
}

const LEVELS: readonly WireLevel[] = ["town", "county", "state", "nation"];

/**
 * The stories of each level an outlet has room for this week: its week's
 * space (its reporters' stories and its briefs) times the level's share of
 * its audience (`levelAudienceShare`), added to what the level had left, and
 * never more than a week's space. A level that is all of the outlet's
 * audience has its whole space every week; a village at a market's station
 * builds up a story now and then, and the rest of the week goes to the
 * county's, the state's and the nation's records on the wire. No dice.
 */
function levelRoom(
  api: CoreAPI,
  outlet: OutletRow,
  days: number = api.parameter("daysPerWeek"),
): Map<WireLevel, number> {
  const room = new Map<WireLevel, number>();
  if (!outlet.audiencePeople) return room;
  const space = weekSpace(api, outlet);
  // An issue adds the share of the week it covers.
  const added = (space * days) / api.parameter("daysPerWeek");
  for (const level of LEVELS)
    room.set(
      level,
      Math.min(
        space,
        (outlet.storyCredit?.[level] ?? 0) +
          levelAudienceShare(api, outlet, level) * added,
      ),
    );
  return room;
}

/** What an outlet's week holds: its living reporters' stories and its briefs. */
function weekSpace(api: CoreAPI, outlet: OutletRow): number {
  const reporters = outlet.reporterIds.filter(
    (id) => api.state.people.get(id)?.alive,
  ).length;
  return (
    reporters * pressParameter("storiesPerReporterWeek") +
    pressParameter("briefsPerOutletWeek")
  );
}

/**
 * Days between a local outlet's issues, from its own record: a week over the
 * issues it prints (`issuesPerWeek`: what its week's space fills, and for a
 * paper what its money pays for). A national outlet sits weekly.
 */
export function issueDays(api: CoreAPI, outlet: OutletRow): number {
  // stopgapId: SG-PEOPLE-press-stories-per-issue
  const week = api.parameter("daysPerWeek");
  if (outlet.tier === "national") return week;
  return Math.max(1, Math.round(week / issuesPerWeek(api, outlet)));
}

/**
 * The night's news brings each local outlet's next issue out the morning
 * after it, rather than on the day that issue was due: a weekly paper told
 * the town who won its council six days late (Sidon, Mississippi, seed pa1).
 */
function bringIssueForward(api: CoreAPI, item: WireItem): void {
  const tomorrow = addDays(makeIsoDate(api.state.date), 1);
  for (const outlet of outletsHere(api)) {
    if (
      outlet.tier === "national" ||
      !outlet.nextIssue ||
      outlet.nextIssue <= tomorrow ||
      !newsTonight(api, outlet, [item])
    )
      continue;
    api
      .moduleCalendar(PRESS_MODULE_ID)
      .cancel(`press-issue:${outlet.id}:${outlet.nextIssue}`);
    scheduleIssue(api, outlet, [item]);
  }
}

/** Whether today's records hold the night's news at an outlet (`nightsNews`). */
const newsTonight = (
  api: CoreAPI,
  outlet: OutletRow,
  today: readonly WireItem[],
): boolean =>
  today.some((item) =>
    nightsNews(item, levelAudienceShare(api, outlet, item.level)),
  );

/**
 * The calendar row of a local outlet's next issue, and the day it is due on
 * its row: tomorrow when today's records hold the night's news (which an
 * issue made today is too early to print), else its usual days on.
 */
function scheduleIssue(
  api: CoreAPI,
  outlet: OutletRow,
  today: readonly WireItem[],
): void {
  const date = addDays(
    makeIsoDate(api.state.date),
    newsTonight(api, outlet, today) ? 1 : issueDays(api, outlet),
  );
  const key = `press-issue:${outlet.id}:${date}`;
  const calendar = api.moduleCalendar(PRESS_MODULE_ID);
  if (!calendar.get(key))
    calendar.schedule({
      key,
      date,
      kind: "press-issue",
      source: {
        tag: "ESTIMATED",
        citation:
          "A local newsroom prints an issue each time its week's space fills one",
        asOf: api.state.date,
        estimatedFrom: "storiesPerIssue",
      },
      sourceRecordIds: [outlet.id],
    });
  table(api, "outlets").put({
    ...outlet,
    nextIssue: date,
  } as unknown as ModuleRow);
}

/**
 * A local outlet's issue: its desk sits when a wire item it has not printed
 * has landed since its last issue, or at the week's first issue, then the
 * next issue is scheduled. A night's count runs in the first issue after it
 * (`runDesk`'s breaking set); the week's allowance is spent down across issues.
 */
function pressIssue(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  const outlet = table(api, "outlets").get(
    work.sourceRecordIds[0]!,
  ) as unknown as OutletRow | undefined;
  if (!outlet) return;
  const calendar = api.moduleCalendar(PRESS_MODULE_ID);
  // The previous issue's finished row goes: a day's issue is not kept.
  if (outlet.issueKey && outlet.issueKey !== work.key) {
    const done = calendar.get(outlet.issueKey);
    if (done && done.status === "completed") calendar.forget(outlet.issueKey);
  }
  const today = api.state.date;
  // An issue prints the days before it: what lands on its own day is the
  // next morning's news (the night's count runs the morning after).
  const fresh = freshWire(api);
  const wire = fresh.filter((item) => item.date < today);
  const ctx = deskContext(api);
  const since = outlet.lastIssue ?? "";
  const filing =
    (outlet.newWeek ?? true) ||
    wire.some((item) => item.date >= since && !ctx.printed(item.id, outlet.id));
  let row: OutletRow = { ...outlet, issueKey: work.key };
  if (filing) {
    const elapsed = since
      ? Math.min(api.parameter("daysPerWeek"), daysBetweenText(since, today))
      : api.parameter("daysPerWeek");
    const room = levelRoom(api, outlet, elapsed);
    const spent = {
      stories: { ...outlet.weekFiled },
      briefs: outlet.weekBriefs ?? 0,
      newWeek: outlet.newWeek ?? true,
    };
    runDesk(
      api,
      { ...ctx, levelRoom: () => room, weekSpent: () => spent },
      outlet,
      wire,
    );
    // The desk wrote the outlet's own row while it sat (its race credit), so
    // the issue's changes go on the row as it stands now.
    row = {
      ...(table(api, "outlets").get(outlet.id) as unknown as OutletRow),
      issueKey: work.key,
      lastIssue: today,
      storyCredit: Object.fromEntries(room),
      weekFiled: spent.stories,
      weekBriefs: spent.briefs,
      newWeek: false,
    };
  }
  scheduleIssue(
    api,
    row,
    fresh.filter((item) => item.date === today),
  );
}

function pressWeek(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  if (work.kind !== "press-week") return;
  scheduleWeek(api, api.state.date);
  refreshPressStaff(api);
  // Revenue: each month's yearly rate.
  reviewOutletRevenue(
    api,
    Number(api.state.date.slice(8, 10)) <= api.parameter("daysPerWeek"),
  );
  pressPeopleLive(api);
  conflictBeat(api);
  schoolResults(api);
  policeLog(api);
  milestones(api);
  letters(api);
  fileWeeksStories(api);
  if (!api.state.modules.has(ELECTIONS_MODULE_ID)) return;
  const contests = contestsInView(api);
  const playerId = (api.state as CoreState).playerId;
  refuseLapsedInvitations(api, playerId);
  if (!contests.length) return;
  const invitedThisWeek = askCandidatesThisWeek(api, contests, playerId);
  putInvitationsToPlayer(api, playerId, invitedThisWeek);
  weighRaces(api, contests);
}

/**
 * The national outlets sit weekly: each reporter files the week's stories from
 * the fresh wire, and the wire's old items then go. A local outlet sits at its
 * own issues (`pressIssue`), and its week starts again here.
 */
// stopgapId: SG-PEOPLE-press-national-outlets-sit-weekly
function fileWeeksStories(api: CoreAPI): void {
  const wire = freshWire(api);
  // A national outlet covers the nation and the town's own state; a town's
  // council is not its beat.
  const wider = wire.filter((i) => i.level === "nation" || i.level === "state");
  const ctx = deskContext(api);
  for (const outlet of outletsHere(api)) {
    if (outlet.tier !== "national") {
      // The week's allowance renews for a local outlet's issues.
      table(api, "outlets").put({
        ...outlet,
        weekFiled: {},
        weekBriefs: 0,
        newWeek: true,
      } as unknown as ModuleRow);
      continue;
    }
    runDesk(api, ctx, outlet, wider);
    if (outlet.kind === "magazine") writeProfile(api, ctx, outlet, wider);
  }
  forgetOldWire(api);
}

/** The races whose vote falls within the weeks an invitation looks ahead. */
function contestsInView(api: CoreAPI): ContestRow[] {
  const horizon = addDays(
    makeIsoDate(api.state.date),
    7 * pressParameter("invitationWeeks"),
  );
  return (allContests(api) as unknown as ContestRow[]).filter(
    (c) => c.electionDate >= api.state.date && c.electionDate <= horizon,
  );
}

function refuseLapsedInvitations(
  api: CoreAPI,
  playerId: string | undefined,
): void {
  // An invitation the player let pass until the race was over is a refusal.
  if (playerId)
    for (const row of interviewsFor(api, playerId))
      if (
        row.status === "invited" &&
        row.contestId &&
        contestOf(api, row.contestId).electionDate < api.state.date
      )
        refuse(api, row);
}

/** Each outlet asks the candidates whose turn came this week; returns the player's invitations by candidate. */
function askCandidatesThisWeek(
  api: CoreAPI,
  contests: readonly ContestRow[],
  playerId: string | undefined,
): Map<string, InterviewRow[]> {
  const filings = contests
    .flatMap((c) => [...ballot(api, c.id), ...announcedIn(api, c.id)])
    .map((f) => ({ f, worth: newsworthiness(api, f) }));
  // The player's invitations this week, put to them as one.
  const invitedThisWeek = new Map<string, InterviewRow[]>();
  const townAdults =
    api.state.peopleByPlace.get(lawChain(api).townPlaceId)?.size || 1;
  for (const outlet of outletsHere(api)) {
    // The races whose turn at this outlet came this week, by their share of
    // its audience (`raceTurns`).
    const turns = raceTurns(api, outlet, contests);
    // Access: a candidate close to the outlet's reporters is asked first.
    for (const { f, worth } of filings
      .filter((row) => turns.has(row.f.contestId))
      .map((row) => ({
        ...row,
        worth: row.worth * raceAudienceShare(api, outlet, row.f.contestId),
        access: Math.max(
          0,
          ...(outlet.reporterIds ?? []).map((id) =>
            closeness(api, id, row.f.personId),
          ),
        ),
      }))
      .sort(
        (a, b) =>
          b.worth + b.access - (a.worth + a.access) ||
          a.f.id.localeCompare(b.f.id),
      )) {
      if (weekCount(api, outlet.id) >= pressParameter("interviewsPerWeek"))
        break;
      if (already(api, outlet.id, f.id)) continue;
      if (worth < newsworthyBar(outlet)) continue;
      // The town's outlet interviews a district candidate by the town's share
      // of the race (the player's own invitations are never thinned).
      if (f.personId !== playerId && !interviewHeldInTown(api, f.id)) continue;
      // An outlet asks for its own reason: the race is on its beat.
      if (!outletCoversContest(outlet, contestOf(api, f.contestId))) continue;
      const row = arrange(api, f.id, outlet.id, "outlet");
      if (row.status === "invited" && f.personId === playerId)
        invitedThisWeek.set(row.candidateId, [
          ...(invitedThisWeek.get(row.candidateId) ?? []),
          row,
        ]);
      if (row.status !== "invited" || f.personId === playerId) continue;
      const person = api.state.people.get(f.personId);
      const reporter = row.reporterId ?? "";
      // The voters the outlet would put them before (the share of the town
      // that follows it), whether they hold the seat (a sitting official needs
      // the coverage least and risks their record), how they stand with the
      // reporter who asks, and every trait's lean toward accepting.
      const reasons = person && {
        reach: followersOf(api, outlet.id).length / townAdults,
        incumbent: isIncumbent(api, contestOf(api, f.contestId), f.personId),
        closeness: closeness(api, person.id, reporter),
        grudge: grudge(api, person.id, reporter),
      };
      const accepts =
        person && reasons
          ? leanedYes(
              api.state,
              person,
              "press.accept-interview",
              "accept",
              "decline",
              acceptCase(reasons),
            )
          : true;
      const weighed =
        person && reasons && keepsWhy(api.state as CoreState, person.id)
          ? record(api, {
              ...row,
              acceptReasons: {
                ...reasons,
                lean: decisionLean(
                  api.state,
                  person,
                  "press.accept-interview",
                  "accept",
                  "decline",
                ),
              },
            })
          : row;
      if (!accepts) refuse(api, weighed);
      else publish(api, weighed, candidateAnswers(api, row.questions, f));
    }
  }
  return invitedThisWeek;
}

function putInvitationsToPlayer(
  api: CoreAPI,
  playerId: string | undefined,
  invitedThisWeek: ReadonlyMap<string, InterviewRow[]>,
): void {
  // Those still waiting on the player's answer reach them as one call.
  if (playerId) {
    const open = (invitedThisWeek.get(playerId) ?? []).filter(
      (row) =>
        (table(api, "interviews").get(row.id) as unknown as InterviewRow)
          ?.status === "invited",
    );
    if (open.length) invited(api, open);
  }
}

function weighRaces(api: CoreAPI, contests: readonly ContestRow[]): void {
  // Each outlet weighs the races on its beat once its interviews in a race
  // are settled, or in the last week before the vote however they stand
  // (the final edition before it): an editorial board hears the candidates
  // before it endorses (`outletWeighsRace`).
  const lastWeek = addDays(makeIsoDate(api.state.date), 7);
  for (const outlet of outletsHere(api)) {
    // Papers and magazines endorse; a station or network reports the race.
    if (!ENDORSING_KINDS.has(outlet.kind)) continue;
    const waiting = new Set(
      (
        table(api, "interviews").query("byOutlet", [
          outlet.id,
        ]) as unknown as InterviewRow[]
      ).flatMap((row) =>
        row.status === "invited" && row.contestId ? [row.contestId] : [],
      ),
    );
    for (const contest of contests) {
      if (!outletCoversContest(outlet, contest)) continue;
      if (waiting.has(contest.id) && contest.electionDate >= lastWeek) continue;
      outletWeighsRace(api, contest.id, {
        organizationId: outlet.organizationId,
        headId: outlet.headId,
        followerIds: followersOf(api, outlet.id),
      });
    }
  }
}

/**
 * A candidate refuses an interview: the refusal is on the record, and the
 * outlet's people take it as a snub that their drives may answer with a
 * grudge (the drives engine decides, from each one's traits).
 */
function refuse(api: CoreAPI, row: InterviewRow): InterviewRow {
  const done = record(api, {
    ...row,
    status: "declined",
    reason: "candidate-declined",
  });
  snubbed(api, "press.snubbed", row.outletId, row.candidateId, row.id);
  return done;
}

function snubbed(
  api: CoreAPI,
  kind: "press.snubbed" | "press.attacked",
  outletId: string,
  byId: string,
  sourceId: string,
  /** Those in the room when it was said (an attack in a speech): they saw it, so nobody tells them of it. */
  presentIds: readonly string[] = [],
): void {
  const outlet = table(api, "outlets").get(outletId) as unknown as
    OutletRow | undefined;
  if (!outlet || !api.state.people.has(byId)) return;
  const staff = [
    outlet.ownerId,
    outlet.headId,
    ...(outlet.reporterIds ?? []),
  ].filter((id): id is string => !!id && !!api.state.people.get(id)?.alive);
  if (!staff.length) return;
  api.emit({
    id: `${kind}:${sourceId}`,
    date: api.state.date,
    kind,
    personIds: staff,
    ...(presentIds.length
      ? {
          witnessIds: presentIds.filter(
            (id) =>
              id !== byId &&
              !staff.includes(id) &&
              api.state.people.get(id)?.alive,
          ),
        }
      : {}),
    placeId: outlet.placeId,
    // The one who snubbed or attacked them is the responsible party.
    topic: byId,
    desiredChange: kind,
    facts: { outletId, byId },
    source: {
      tag: "SOURCED",
      citation: `${kind === "press.snubbed" ? "Interview refused" : "Speech against the outlet"}: ${sourceId}`,
      asOf: api.state.date,
    },
  });
}

/** The kind of an outlet's invitation to a candidate to sit for an interview. */
const INTERVIEW_INVITED_EVENT = "interview-invited";
/**
 * The kind of the record that a candidate said yes to an outlet's invitation:
 * the sitting is waiting. It names the candidate and the reporter who will
 * ask; the director stages the sitting from it (`interview-sitting`), and the
 * candidate's answers, said there, publish the interview (`answerInterview`).
 */
export const INTERVIEW_ACCEPTED_EVENT = "interview-accepted";
// The replies that accept or turn down an ask live with every engine that reads them.
import { ACCEPTING_MOVES, REFUSING_MOVES } from "../scene-replies";
export { livedQuestion } from "../outcome-news";
export { monthEvent } from "../outcome-news";
export { ACCEPTING_MOVES, REFUSING_MOVES };

/**
 * The races an outlet takes up this week. Each week a race in its horizon
 * adds its share of the outlet's audience (`raceAudienceShare`) to what the
 * outlet owes it, and its turn comes when that reaches one: a race that is
 * the whole of an outlet's audience has a turn every week, and a village's
 * race at a station serving a market of a million about once in a lifetime.
 * No dice. What is owed is kept on the outlet, by seat.
 */
function raceTurns(
  api: CoreAPI,
  outlet: OutletRow,
  contests: readonly ContestRow[],
): ReadonlySet<string> {
  const turns = new Set<string>();
  if (!outlet.audiencePeople) {
    for (const contest of contests) turns.add(contest.id);
    return turns;
  }
  // Kept by seat, so what a small race is owed carries to the seat's next
  // election rather than lapsing with its six weeks.
  const credit: Record<string, number> = { ...outlet.raceCredit };
  for (const contest of contests) {
    const owed =
      (credit[contest.seatId] ?? 0) +
      raceAudienceShare(api, outlet, contest.id);
    if (owed >= 1) turns.add(contest.id);
    credit[contest.seatId] = owed >= 1 ? owed - 1 : owed;
  }
  table(api, "outlets").put({
    ...outlet,
    raceCredit: credit,
  } as unknown as ModuleRow);
  return turns;
}

/**
 * Whether a race is on an outlet's beat. A national outlet covers the nation
 * and the town's own state, as its desk does with the wire; a county or town
 * race is not its beat, so it never asks that race's candidates for a sitting.
 */
export function outletCoversContest(
  outlet: OutletRow,
  contest: ContestRow,
): boolean {
  return (
    outlet.tier !== "national" ||
    contest.level === "federal" ||
    contest.level === "state"
  );
}

/**
 * The outlets' invitations of the week to the player. Each outlet's is its
 * own record and its own call from its own reporter, and the player's answer
 * goes to that outlet alone (`answerInvitation`). They reach the player one a
 * day, the outlet whose reporter knows them best first, so a week of requests
 * is not one day of calls; one whose day would fall on or after the vote is
 * never put (the week's pass refuses it once the race is over).
 */
function invited(api: CoreAPI, rows: readonly InterviewRow[]): void {
  rows
    .map((row) => ({
      row,
      tie: row.reporterId ? closeness(api, row.candidateId, row.reporterId) : 0,
    }))
    .sort((a, b) => b.tie - a.tie || a.row.id.localeCompare(b.row.id))
    .forEach(({ row }, index) => {
      if (index === 0) return invitation(api, row);
      const date = addDays(makeIsoDate(api.state.date), index);
      if (row.contestId && contestOf(api, row.contestId).electionDate <= date)
        return;
      api.moduleCalendar(PRESS_MODULE_ID).schedule({
        key: `press-invite:${row.id}`,
        date,
        kind: "press-invite",
        source: {
          tag: "ESTIMATED",
          citation:
            "An outlet's political reporter calls a candidate on the day the reporter can",
          asOf: api.state.date,
          estimatedFrom: "interviewsPerWeek",
        },
        sourceRecordIds: [row.id],
      });
    });
}

/** The day an outlet's turn comes: its invitation goes out if it still stands. */
function inviteDay(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  const row = table(api, "interviews").get(
    work.sourceRecordIds[0] ?? "",
  ) as unknown as InterviewRow | undefined;
  if (
    row?.status === "invited" &&
    (!row.contestId ||
      contestOf(api, row.contestId).electionDate > api.state.date)
  )
    invitation(api, row);
}

/** One outlet's invitation on the record: the director stages it as a call from that outlet's reporter. */
function invitation(api: CoreAPI, row: InterviewRow): void {
  const ids = [row.candidateId, row.reporterId ?? ""].filter((id) =>
    api.state.people.has(id),
  );
  if (!ids.includes(row.candidateId)) return;
  const contest = row.contestId ? contestOf(api, row.contestId) : null;
  // The outlet by its organization, as the press's other records name it.
  const outlet = outletsHere(api).find((o) => o.id === row.outletId);
  api.emit({
    id: `${INTERVIEW_INVITED_EVENT}:${row.id}`,
    date: api.state.date,
    kind: INTERVIEW_INVITED_EVENT,
    personIds: ids,
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `Interview ${row.id}`,
      asOf: api.state.date,
    },
    facts: {
      interviewId: row.id,
      invitedId: row.candidateId,
      outletId: outlet?.organizationId ?? row.outletId,
      ...(row.reporterId ? { reporterId: row.reporterId } : {}),
      ...(row.contestId ? { contestId: row.contestId } : {}),
      ...(contest ? { office: contest.title } : {}),
    },
  });
}

/**
 * A candidate's own answers to a sitting's questions (an interview, a
 * debate): what their filed platform states, and no answer where it states
 * nothing. The engine never answers for them.
 */
export function platformAnswers(
  api: CoreAPI,
  filingId: string | null,
  questions: readonly string[],
): readonly InterviewAnswer[] {
  const filing = filingId
    ? (filingOf(api, filingId) as unknown as FilingRow | undefined)
    : undefined;
  const platform = filing ? platformOf(api, filing) : [];
  return questions.map((question): InterviewAnswer => {
    const stated = platform.find((s) => s.question === question);
    return {
      question,
      position: stated ? stated.position : null,
      move: "plain",
    };
  });
}

/** A stand on a question and where it comes from. */
export interface StandOnRecord {
  readonly question: string;
  /** In [-1, 1], or null where the candidate holds none of their own. */
  readonly position: number | null;
  /** The filed platform, a vote, their own view; null for none (a stand only their party takes is not theirs). */
  readonly source: "platform" | "vote" | "view" | null;
}

/**
 * What a candidate holds on each question, on the record, when a sitting
 * puts it: the stand their filed platform states; where it states none, a
 * vote of theirs or their own view (`candidateStance`, the read the platform
 * itself is built from, blended with their party's position). A stand that
 * rests only on their party's position is not theirs and counts as none.
 * Nothing is made up and nothing is said for them: the sitting offers the
 * candidate this stand as one of the sides they may take.
 */
export function standsOnRecord(
  api: CoreAPI,
  filingId: string | null,
  questions: readonly string[],
): readonly StandOnRecord[] {
  const filing = filingId
    ? (filingOf(api, filingId) as unknown as FilingRow | undefined)
    : undefined;
  const reader = filing
    ? stanceReader(api, filing.personId, filing.party ?? null)
    : null;
  return platformAnswers(api, filingId, questions).map(
    ({ question, position }): StandOnRecord => {
      if (position !== null) return { question, position, source: "platform" };
      const grounds = reader?.grounds(question) ?? null;
      const stance =
        grounds === "vote" || grounds === "view"
          ? reader!.stance(question)
          : null;
      return stance === null
        ? { question, position: null, source: null }
        : {
            question,
            position: Math.round(stance * 1000) / 1000,
            source: grounds as "vote" | "view",
          };
    },
  );
}

/**
 * The answer to an outlet's invitation, said in its scene: a yes puts the
 * sitting on the record (`interview-accepted`, one for the outlet that
 * asked) and the interview waits for the candidate to sit for it, answering
 * each question as a line of their own; a no is a refusal on the record (the
 * outlet's people may take it as a snub); and anything else leaves it open
 * until the race is over.
 */
function answerInvitation(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  const facts = event.facts ?? {};
  const cause = api.state.durableLog.get(String(facts.causeId ?? ""));
  if (cause?.kind !== INTERVIEW_INVITED_EVENT) return;
  const move = String(facts.move);
  const row = table(api, "interviews").get(
    String(cause.facts?.interviewId ?? ""),
  ) as unknown as InterviewRow | undefined;
  if (row?.status !== "invited" || !event.personIds.includes(row.candidateId))
    return;
  if (ACCEPTING_MOVES.has(move)) accepted(api, row, event.id);
  else if (REFUSING_MOVES.has(move)) refuse(api, row);
}

/** What a person told a reporter about a record, or that they declined (the press-interview scene's ending). */
export interface CommentRow {
  readonly id: string;
  readonly causeId: string;
  readonly personId: string;
  readonly date: string;
  readonly quote: string | null;
  readonly replyId: string;
}

/** The comment kept on a record, by the record's id. */
export function commentOn(api: CoreAPI, causeId: string): CommentRow | null {
  if (!api.state.modules.has(PRESS_MODULE_ID)) return null;
  return (
    (table(api, "comments").get(causeId) as unknown as
      CommentRow | undefined) ?? null
  );
}

/** The scandal call's answers the paper quotes: owning it, denying it, or a lie. */
const CALL_ANSWERS: ReadonlySet<string> = new Set(["confess", "deny", "lie"]);
/** The endings whose story quotes what the person said (purpose-arcs.json). */
const SAID_ENDINGS: ReadonlySet<string> = new Set([
  "on-record",
  "on-the-record",
  "denial-printed",
  "lie-printed",
  "caught",
]);

/**
 * A press interview that ends on the record keeps what the person said; one
 * that ends in no comment or a walk-off keeps that they declined. A story
 * that runs (the ending's keeps) is told in the paper's story of the record
 * the reporter asked about. The reporter's call on an exposure (a scandal
 * call) is kept the same way, before the story runs (runExposure): what the
 * paper quotes is the official's own answer on the call (owning it, denying
 * it or a lie), not a parting line after it; an answer is kept as it is said,
 * so a call that stops after it still reaches the story; a call that ends
 * without one is a decline. With no call there is no row, and the story
 * says nothing of comment.
 */
function keepComment(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  const facts = event.facts ?? {};
  const call = facts.typeKey === "scandal";
  const answer = call && CALL_ANSWERS.has(String(facts.move ?? ""));
  const kept =
    (facts.typeKey === "press-interview" && facts.keeps === "story-runs") ||
    (call && (answer || Boolean(facts.ending)));
  if (!kept) return;
  const causeId = String(facts.causeId ?? "");
  const personId = event.personIds[0];
  if (!causeId || !personId) return;
  const line = String(facts.line ?? "") || null;
  const answered = call ? (commentOn(api, causeId)?.quote ?? null) : null;
  const quote = answer
    ? line
    : SAID_ENDINGS.has(String(facts.ending ?? ""))
      ? (answered ?? line)
      : null;
  table(api, "comments").put({
    id: causeId,
    causeId,
    personId,
    date: api.state.date,
    quote,
    replyId: event.id,
  } satisfies CommentRow as unknown as ModuleRow);
}

/**
 * A candidate who lost conceded on the call after the count, or would not
 * concede that night (the director marks the reply `conceded`): either is
 * put on the public record, so the paper prints it and the town hears it.
 * Once each way for a candidate and a race.
 */
function reportConcession(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  const facts = event.facts ?? {};
  const conceded = facts.conceded;
  if (conceded !== "yes" && conceded !== "no") return;
  const cause = api.state.durableLog.get(String(facts.causeId ?? ""));
  if (cause?.kind !== "election-result") return;
  // The candidate on the call: the one in the reply the count names, not the
  // winner.
  const winnerId = String(cause.facts?.winnerId ?? "");
  const counted = JSON.parse(String(cause.facts?.totals ?? "{}")) as Record<
    string,
    number
  >;
  const loserId = event.personIds.find(
    (id) => id in counted && id !== winnerId,
  );
  if (!loserId || !winnerId || loserId === winnerId) return;
  const contestId = String(cause.facts?.contestId ?? "");
  const id = `concession:${contestId}:${loserId}:${conceded}`;
  if (api.state.durableLog.has(id)) return;
  api.emit({
    id,
    date: api.state.date,
    kind: "concession",
    personIds: [loserId, winnerId],
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `The concession call after ${cause.id}, in ${event.id}`,
      asOf: api.state.date,
    },
    publicRecord: true,
    news: true,
    facts: {
      contestId,
      office: String(cause.facts?.office ?? ""),
      winnerId,
      loserId,
      conceded,
      resultId: cause.id,
      replyId: event.id,
    },
  });
}

/**
 * A candidate said yes to an outlet's invitation: the sitting is on the
 * record, with the reporter who will ask, for the director to stage. Said
 * once for an invitation; the interview stays invited until it is sat.
 */
function accepted(api: CoreAPI, row: InterviewRow, replyId: string): void {
  const id = `${INTERVIEW_ACCEPTED_EVENT}:${row.id}`;
  if (api.state.durableLog.has(id)) return;
  const ids = [row.candidateId, row.reporterId ?? ""].filter((who) =>
    api.state.people.has(who),
  );
  if (ids.length < 2) return;
  const outlet = outletsHere(api).find((o) => o.id === row.outletId);
  const contest = row.contestId ? contestOf(api, row.contestId) : null;
  api.emit({
    id,
    date: api.state.date,
    kind: INTERVIEW_ACCEPTED_EVENT,
    personIds: ids,
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `Interview ${row.id}, accepted in ${replyId}`,
      asOf: api.state.date,
    },
    facts: {
      interviewId: row.id,
      invitedId: row.candidateId,
      outletId: outlet?.organizationId ?? row.outletId,
      reporterId: row.reporterId ?? "",
      ...(row.contestId ? { contestId: row.contestId } : {}),
      ...(contest ? { office: contest.title } : {}),
    },
  });
}

/** The player turns down an interview an outlet offered. */
export function declineInterview(
  api: CoreAPI,
  interviewId: string,
): InterviewRow {
  const row = table(api, "interviews").get(interviewId) as unknown as
    InterviewRow | undefined;
  if (!row || row.status !== "invited")
    throw new Error(`No interview waiting: ${interviewId}`);
  return refuse(api, row);
}

/**
 * A speech against an outlet: those in the room hear it as a speech on the
 * outlet (their stance on it moves toward distrust, nearest the speaker's
 * lean most), and the outlet's people take it as an attack their drives may
 * answer with a grudge. Followers who come to distrust the outlet drift to
 * another of its kind.
 */
export function attackOutlet(
  api: CoreAPI,
  input: {
    readonly speakerId: string;
    readonly outletId: string;
    readonly audienceIds: readonly string[];
  },
): string {
  const outlet = table(api, "outlets").get(input.outletId) as unknown as
    OutletRow | undefined;
  if (!outlet) throw new Error(`No outlet ${input.outletId}`);
  const id = `speech:${input.speakerId}:${api.state.date}:attack:${outlet.organizationId}`;
  if (api.state.modules.has(SPEECH_MODULE_ID))
    deliverSpeech(api, {
      id,
      speakerId: input.speakerId,
      placeId: outlet.placeId,
      topic: outlet.organizationId,
      desiredChange: DISTRUST,
      audienceIds: input.audienceIds,
      occasion: { recordId: id, kind: "attack" },
    });
  snubbed(
    api,
    "press.attacked",
    outlet.id,
    input.speakerId,
    id,
    input.audienceIds,
  );
  followCache.delete(api.state);
  return id;
}

type CountedNewsGroup = ReturnType<typeof countedNewsGroups>[number];

/** Each outlet's followers in the counted groups, kept by the day's group list. */
interface AudienceWeights {
  readonly weighted: readonly {
    readonly group: CountedNewsGroup;
    readonly followers: number;
    readonly allFollowers: number;
  }[];
  readonly total: number;
}
const audienceWeights = new WeakMap<
  readonly CountedNewsGroup[],
  Map<string, AudienceWeights>
>();

/** The audience already counted by the desk, distributed across its groups. */
function countedNewsAudience(
  api: CoreAPI,
  storyId: string,
  namedReaders: number,
): readonly CountedNewsAudience[] {
  const printed = printedStoryOf(api, storyId);
  if (
    !printed ||
    !PLATFORM_QUESTIONS.includes(printed.topic) ||
    printed.receivedNamed <= 0 ||
    printed.receivedCounted <= 0 ||
    namedReaders <= 0
  )
    return [];
  const outlet = table(api, "outlets").get(printed.outletId) as unknown as
    OutletRow | undefined;
  if (!outlet) return [];
  const town = lawChain(api).townPlaceId;
  const national =
    outlet.tier === "national"
      ? NATIONAL.kinds.find((kind) => kind.kind === outlet.kind)
      : undefined;
  const own = Math.max(
    1,
    outletsHere(api).filter((o) => o.kind === outlet.kind).length,
  );
  const allGroups = countedNewsGroups(api);
  // The groups' followers of an outlet are the same for every story it
  // prints while the groups are (countedNewsGroups keeps one list a day).
  const held =
    audienceWeights.get(allGroups) ?? new Map<string, AudienceWeights>();
  audienceWeights.set(allGroups, held);
  const key = `${outlet.id}|${outlet.kind}|${outlet.placeId}|${outlet.tier}|${own}|${town}`;
  let weights = held.get(key);
  if (!weights) {
    const groups = allGroups.filter(
      (group) =>
        group.placeId === outlet.placeId ||
        (national && group.placeId === town),
    );
    // Each counted group's adults by the same rule as the full people, at
    // each age and the nation's habit (`followLikelihood`).
    const followers = (_count: number, byAge: ReadonlyMap<number, number>) =>
      [...byAge].reduce(
        (sum, [age, mass]) =>
          sum + mass * followLikelihood(outlet.kind, age, 0),
        0,
      ) / (national ? Math.max(1, national.sides.length) : own);
    const weighted = groups.map((group) => ({
      group,
      followers: followers(group.count, group.byAge),
      allFollowers: followers(group.audienceCount, group.audienceByAge),
    }));
    weights = {
      weighted,
      total: weighted.reduce((sum, row) => sum + row.allFollowers, 0),
    };
    held.set(key, weights);
  }
  const { weighted, total } = weights;
  if (total <= 0) return [];
  const delivered =
    (printed.receivedCounted * namedReaders) / printed.receivedNamed;
  return weighted
    .filter((row) => row.followers > 0)
    .map(({ group, followers }) => ({
      group,
      reached: (delivered * followers) / total,
    }));
}

/*
 * What a paper found when it exposed an official (`press.exposed`),
 * read from the act's own record so the reporter who calls says what the
 * story says, not only that there is one (owner, Nov 15, on the scandal call:
 * "I've got a story about the water rates, and your name is in it... that's
 * very ambiguous"; Words lead's lines in reply-sets/oath-bribe-scandal.md C).
 *
 * - a bribe taken (corruption.ts crime record): who paid, and what the money
 *   was for, the bill or the contract award, read the same way the offer
 *   scene reads it (`wantedFacts`);
 * - a conflict on an award (contracts.ts award row, its conflict): the award
 *   by the work it pays for, the firm, and whose firm it is, the official's
 *   own or a relative's.
 */
/** The finding behind an exposure, with the records that hold it. */
export interface ExposedFinding {
  readonly found: "bribe" | "conflict";
  /** The crime record or the award the story is on. */
  readonly recordId: string;
  /** The bill a bribe bought a vote on. */
  readonly billId?: string;
  /** The award, by its id and its spending line. */
  readonly contractId?: string;
  readonly contractLine?: string;
  /** Who paid the bribe. */
  readonly briberId?: string;
  /** The firm an interested member chose, its owner and the owner's relation to the member. */
  readonly firmId?: string;
  readonly ownerId?: string;
  readonly ownFirm?: boolean;
}

/** The finding an exposure's facts name; null when its record is gone. */
export function exposedFinding(
  api: CoreAPI,
  said: Readonly<Record<string, string>>,
): ExposedFinding | null {
  const key = (prefix: string) =>
    Object.keys(said).find((row) => row.startsWith(prefix));
  const crimeKey = key("crime:");
  if (crimeKey && said[crimeKey] === "bribe-taken") {
    if (!api.state.modules.has(CORRUPTION_MODULE_ID)) return null;
    const crimeId = crimeKey.slice("crime:".length);
    const crime = crimeRecord(api, crimeId);
    if (!crime) return null;
    const wanted = wantedFacts(crime.subjectId);
    return {
      found: "bribe",
      recordId: crime.id,
      briberId: crime.offererId,
      ...(wanted.billId ? { billId: wanted.billId } : {}),
      ...(wanted.contractId ? { contractId: wanted.contractId } : {}),
      ...(wanted.contractLine ? { contractLine: wanted.contractLine } : {}),
    };
  }
  const awardKey = key("award:");
  if (awardKey && said[awardKey] === "conflict-of-interest") {
    const awardId = awardKey.slice("award:".length);
    const wanted = wantedFacts(awardId);
    return {
      found: "conflict",
      recordId: awardId,
      contractId: awardId,
      ...(wanted.contractLine ? { contractLine: wanted.contractLine } : {}),
      ...(said.organizationId ? { firmId: said.organizationId } : {}),
      ...(said.ownerId ? { ownerId: said.ownerId } : {}),
      ownFirm: said.relation === OWNER_RELATION,
    };
  }
  return null;
}
