/**
 * Acts of office in the day's choices (office play, OFFICE-LOCAL): office
 * hours with the office's casework, a town hall, an interview and a meeting
 * with a department head. They are offered to the officeholder the player
 * controls, take the hours their row names, and run through the engines
 * that own each act (constituent cases, meetings, the press, relationships).
 *
 * Doing or simulating: the player may prepare what they will say or decide
 * (`prepareAct`); whatever they leave is the character's own, by the same
 * rule those engines use for any official. Other officials keep their
 * background equivalents in those engines (office hours on the cases
 * calendar, town halls from causes, interviews the outlets ask for).
 */
import type {
  ActionDefinition,
  ActOffer,
  CoreAPI,
  CoreData,
  CoreModule,
  CoreState,
  PersonState,
} from "./types";
import type { ModuleRow } from "./module-data";
import { extendData } from "./data";
import { addDays, daysBetweenText, makeIsoDate } from "./kernel/dates";
import { dutiesToday, pendingBillsOf } from "./office-day-duties";
import { reanswerLeaderRequest } from "./office-day-state";
import { snapshotExplicitControlV1 } from "./player-control-state-v1";
import {
  casesFor,
  handleCase,
  ownCaseDecision,
} from "./modules/constituent-cases";
import {
  holdTownHall,
  MEETINGS_MODULE_ID,
  townHallId,
} from "./modules/meetings";
import {
  answerInterview,
  candidateAnswers,
  followersOf,
  interviewsFor,
  officeholderSpeaker,
  outletsHere,
  requestInterview,
} from "./modules/press";
import { appoint } from "./modules/executive";
import { officeById, townSeats } from "./modules/offices";
import { leanedYesWithTerm } from "./trait-decisions";
import { lawChain } from "./modules/laws";
import {
  BUDGETS_MODULE_ID,
  budgetPriorities,
  governments,
  setBudgetPriorities,
} from "./modules/budgets";
import { deliverSpeech } from "./modules/people";
import { cutRibbon } from "./budgets-treasury";
import { personLean, questionAxis } from "./modules/campaigns";
import { personStance } from "./modules/elections";
import { POLICY_QUESTIONS } from "./modules/laws";
import { adviseOnBudget, servingStaffOf } from "./modules/staff";
import {
  executiveBudgetChanges,
  learnStake,
  memberKey,
  members,
  offerDeal,
} from "./modules/legislature";
import { headsLocalExecutive, executiveRow } from "./offices-executives";
import { townHallById } from "./modules/bodies-reads";

export const OFFICE_DUTY = "office-duty";
/**
 * The need the seat's work answers. Holding an office puts it on the person
 * as the share of the seat's scheduled acts that have come due, the way the
 * children at home put the dependents need on them.
 */
export const OFFICE_DUTY_NEED = "duty";
const DEPARTMENT_HEAD = "department-head";
const TOWN_POST = "town-post";
const COLLEAGUE = "colleague";
const PUBLIC_PROJECT = "public-project";

const act = (
  id: string,
  effortParameter: string,
  actKinds: readonly string[],
  targetKind = OFFICE_DUTY,
): ActionDefinition => ({
  id,
  actKinds,
  goalKinds: ["change-condition"],
  need: OFFICE_DUTY_NEED,
  effortParameter,
  effectParameter: "one",
  targetKind,
  effect: id,
  reasonBindings: [
    {
      id: "office-duty-due",
      provider: "office-duty-due",
      weightParameter: "officeDutyDueWeight",
      arguments: { act: id },
    },
  ],
  emotion: {
    moodMultiplierParameter: "one",
    stressMultiplierParameter: "one",
  },
});

export const OFFICE_ACTS: readonly ActionDefinition[] = [
  act("office-hours", "officeHoursActHours", [
    "engage",
    "cooperate",
    "follow-rules",
  ]),
  act("town-hall", "townHallActHours", ["speak-out", "engage", "take-risk"]),
  act("interview", "interviewActHours", ["speak-out", "take-risk"]),
  act(
    "meet-department-head",
    "meetHeadActHours",
    ["cooperate", "engage"],
    DEPARTMENT_HEAD,
  ),
  act("state-of-the-city", "stateOfCityActHours", [
    "speak-out",
    "engage",
    "take-risk",
  ]),
  act(
    "name-department-head",
    "nameHeadActHours",
    ["cooperate", "follow-rules"],
    TOWN_POST,
  ),
  act("propose-budget", "proposeBudgetActHours", ["follow-rules", "cooperate"]),
  act(
    "talk-to-colleague",
    "colleagueActHours",
    ["cooperate", "engage", "speak-out"],
    COLLEAGUE,
  ),
  act("cut-ribbon", "ribbonActHours", ["engage", "speak-out"], PUBLIC_PROJECT),
];

const HOURS = (
  value: number,
  citation: string,
  estimatedFrom: string,
  spread: [number, number],
) => ({ value, tag: "ESTIMATED" as const, citation, estimatedFrom, spread });

/** The hours each local act takes, and the address's season. */
const LOCAL_PARAMETERS = {
  officeHoursActHours: HOURS(
    2,
    "A local official's office hours: a two-hour block once or twice a month is the common published schedule for council members' constituent hours.",
    "Published council office-hour schedules; two hours is the modal block.",
    [1, 4],
  ),
  townHallActHours: HOURS(
    1.5,
    "A local town hall runs about an hour to ninety minutes (Congressional Management Foundation 2017, 'Citizen-Centric Advocacy'; local forums run the same length).",
    "Typical town hall length.",
    [1, 2.5],
  ),
  interviewActHours: HOURS(
    0.75,
    "A local newspaper or radio interview with an official: about thirty minutes to an hour with travel.",
    "Typical local interview length.",
    [0.5, 1.5],
  ),
  stateOfCityActHours: HOURS(
    1,
    "A mayor's or county executive's annual state of the city or county address runs about forty-five minutes to an hour (published addresses of mid-sized and large cities).",
    "Typical annual address length.",
    [0.5, 1.5],
  ),
  townHallIntervalDays: {
    value: 146,
    tag: "ESTIMATED",
    citation:
      "How often an official holds a town hall: LegiStorm counted 1,626 town halls held by members of Congress in 2022, 1,365 in 2023 and 1,023 in 2024 (https://www.legistorm.com/pro_news/4331/town-halls-climb-to-highest-level-since-2021.html), an average of 1,338 a year across 535 members, 2.5 a member a year, one every 146 days; Clarke and Markovits (2022, https://thelawmakers.org/wp-content/uploads/2022/07/ClarkeMarkovits2022_CEL.pdf) counted over 23,000 from August 2013 to December 2021, about 2,900 a year, 5.4 a member, one every 67 days.",
    estimatedFrom:
      "Members of Congress' town halls per member per year, applied to every local official: no count exists for councils and county boards.",
    spread: [67, 191],
  },
  officeDutyDueWeight: {
    value: 1,
    tag: "TUNABLE",
    citation:
      "Unverified estimate (builder, Nov 14, 2026): how strongly an office act that has come due pulls on its holder against resting in the same slot. Set equal to the other reasons' weights (needWeight, causeGivenWeight and griefPullWeight are each 1) so a due act ranks on the same scale as the reasons a person already weighs, not a number picked for the act to win; the played-year check (Edmore, Matawan and Odessa) is the only evidence it spreads acts instead of crowding one out.",
    estimatedFrom:
      "Checked against a played year's recorded acts at three drawn places.",
    spread: [0.5, 2],
  },
  officeHoursIntervalDays: {
    value: 30,
    tag: "TUNABLE",
    citation:
      "Unverified estimate (builder, Nov 14, 2026): days over which holding office hours comes fully due again for a local official. No published count was fetched or found for councils or mayors; it stands only on the played-year check at three drawn places.",
    estimatedFrom: "Checked against a played year's recorded acts.",
    spread: [14, 45],
  },
  meetHeadIntervalDays: {
    value: 45,
    tag: "TUNABLE",
    citation:
      "Unverified estimate (builder, Nov 14, 2026): days over which a meeting with a department head comes fully due again. No published count was fetched or found; it stands only on the played-year check at three drawn places.",
    estimatedFrom: "Checked against a played year's recorded acts.",
    spread: [14, 90],
  },
  interviewIntervalDays: {
    value: 91,
    tag: "TUNABLE",
    citation:
      "Unverified estimate (builder, Nov 14, 2026): days over which a press interview comes fully due again for a local official (a quarter). No count exists for councils and boards; it stands only on the played-year check at three drawn places.",
    estimatedFrom: "Checked against a played year's press coverage.",
    spread: [30, 180],
  },
  addressCustomWeight: {
    value: 1,
    tag: "ESTIMATED",
    citation:
      "Weight on the custom of the yearly address for a mayor or county executive: the office gives it whether or not the year was busy. Estimated from the same custom as the season (stateOfCityLastMonth: published addresses of U.S. cities, the National League of Cities' annual review); no charter text was read, and no count of how many mayors skip it was found.",
    estimatedFrom: "The custom the season's citation names.",
    spread: [0.6, 1.4],
  },
  addressEffort: {
    value: 0.5,
    tag: "TUNABLE",
    citation:
      "Unverified estimate (builder, Nov 14, 2026): the effort of giving the yearly address, against which the year's reasons are weighed; below a town hall's effort (0.8) because it is one prepared speech. Stands only on the played-year check that most world mayors give it, the reserved later in the season.",
    estimatedFrom: "Checked against a played year at three drawn places.",
    spread: [0.3, 0.8],
  },
  stateOfCityLastMonth: {
    value: 4,
    tag: "ESTIMATED",
    citation:
      "Mayors and county executives commonly deliver the annual state of the city or county address between January and April (published addresses of U.S. cities; National League of Cities' annual review of mayors' state of the city speeches covers addresses given in the first months of the year).",
    estimatedFrom: "The season most annual addresses fall in.",
    spread: [2, 6],
  },
  proposeBudgetActHours: HOURS(
    2,
    "A mayor or county executive sending the budget to the council or board: the signing and transmittal take about two hours once the departments' requests are in.",
    "Typical transmittal of an executive budget.",
    [1, 6],
  ),
  budgetProposalLeadDays: {
    value: 60,
    tag: "ESTIMATED",
    citation:
      "How long before the fiscal year an executive sends the budget: the Government Finance Officers Association's budget-process practice has the proposal in the legislative body's hands well ahead of adoption, and city and county charters commonly set 60 to 90 days before the year starts.",
    estimatedFrom:
      "Common charter lead times before the fiscal year; no count of every place's charter exists.",
    spread: [30, 120],
  },
  ribbonActHours: HOURS(
    1,
    "A ribbon-cutting ceremony: a short program, the cut and photographs, about an hour with travel.",
    "Typical dedication or grand-opening ceremony length.",
    [0.5, 2],
  ),
  colleagueActHours: HOURS(
    0.5,
    "A member asking a colleague for their vote on a pending bill: a half-hour conversation, by phone or over coffee.",
    "Typical one-on-one conversation about a pending vote.",
    [0.25, 1.5],
  ),
  nameHeadActHours: HOURS(
    1,
    "An appointing official's choice of a department head: interviewing and checking the leading candidates takes about an hour for the final choice.",
    "Typical final interview and decision for a local department head.",
    [0.5, 3],
  ),
  meetHeadActHours: HOURS(
    1,
    "A standing meeting between an elected official and a department head: about an hour.",
    "Typical one-on-one briefing length.",
    [0.5, 2],
  ),
} as unknown as CoreData["parameters"];

/** What the local level of the office day adds to the engine that carries it: its offers, effects, reasons, monthly step, duty and the acts' rows in the core's data. */
export function localOfficeFields(
  host: OfficeActHost,
): Pick<
  CoreModule,
  | "offerProviders"
  | "effectHandlers"
  | "reasonProviders"
  | "onMonth"
  | "duty"
  | "dataFor"
> {
  return {
    offerProviders: officeActProviders(host),
    reasonProviders: officeActReasons(host),
    effectHandlers: officeActHandlers(
      host,
    ) as unknown as CoreModule["effectHandlers"],
    onMonth: worldAddresses(host),
    duty: (api, personId) => {
      if (host.officesOf(api, personId).length === 0) return null;
      const kinds = DUTY_KINDS;
      return (
        kinds.reduce((sum, kind) => sum + dueOf(host, api, personId, kind), 0) /
        kinds.length
      );
    },
    // The duty need, the local acts and their hours join the core's data.
    dataFor: (base) =>
      extendData(base, {
        needs: [
          {
            id: OFFICE_DUTY_NEED,
            evaluator: "office-duty",
            goalKind: "change-condition",
            parameters: {},
            stopgapId: "SG-P8-life-utility",
          },
        ],
        actions: [...OFFICE_ACTS],
        parameters: LOCAL_PARAMETERS as unknown as CoreData["parameters"],
      }),
  };
}

// ---- Who may take them ---------------------------------------------------

/** The person the player controls, for whom the acts are offered. */
const controlled = (api: CoreAPI) =>
  snapshotExplicitControlV1(api.state).personId ??
  (api.state as CoreState).playerId;

export interface OfficeActHost {
  /** The local offices the actor holds now. */
  officesOf(api: CoreAPI, personId: string): readonly string[];
  /** Keep the act on the record, done by the player or the character. */
  keep(
    api: CoreAPI,
    row: {
      personId: string;
      kind: string;
      how: "did" | "own-choice" | "absent";
      recordId: string;
      position: number | null;
      detail: string;
    },
  ): void;
  /** What the player prepared for an act, if anything. */
  prepared(api: CoreAPI, personId: string, actId: string): Prepared | null;
  /** Keep what the player prepared for an act. */
  prepare(
    api: CoreAPI,
    personId: string,
    actId: string,
    prepared: Prepared,
  ): void;
  /** The prepared content is used once. */
  clearPrepared(api: CoreAPI, personId: string, actId: string): void;
  /** Whether the person already took this act in the year given. */
  given(api: CoreAPI, personId: string, kind: string, year: string): boolean;
  /** The date of the person's latest act of this kind, if any. */
  lastGiven(
    api: CoreAPI,
    personId: string,
    kind: string,
    recordId?: string,
  ): string | undefined;
}

export interface Prepared {
  /** Positions by question for a town hall or an interview; null declines. */
  readonly answers?: Readonly<Record<string, number | null>>;
  /** Decisions by case id for office hours. */
  readonly cases?: Readonly<Record<string, "help" | "decline">>;
  /** The state of the city's subject: a policy question and the change the speaker argues for. */
  readonly topic?: {
    readonly question: string;
    readonly desiredChange: "enact" | "repeal";
  };
  /** The outlet the player asks for an interview; left out, the widest-reaching outlet that has not had them on. */
  readonly outletId?: string;
  /** The person the player names to a vacant town post, and the post, in place of the appointer's own first choice. */
  readonly nominee?: { readonly post: string; readonly personId: string };
  /** The spending changes by budget line the executive sends with the budget. */
  readonly budget?: { readonly changes: Readonly<Record<string, number>> };
  /** A deal to offer a colleague, by member, when talking about the player's bill. */
  readonly deals?: Readonly<Record<string, "favor" | "back-their-item">>;
  /** Filing for re-election: the stances the member runs on. */
  readonly platform?: readonly { question: string; position: number }[];
  /** The budget request: line changes in minor units. */
  readonly changes?: Readonly<Record<string, number>>;
}

/**
 * The scheduled acts the seat's duty is made of. Meetings are with each head
 * in turn, offered when that head's meeting has come due, and an interview
 * waits on the paper, so neither is read as a standing duty of the seat.
 */
const DUTY_KINDS: readonly string[] = ["office-hours", "town-hall"];

/** The days between acts of each kind that come round on a schedule. */
const DUE_INTERVALS: Readonly<Record<string, string>> = {
  "office-hours": "officeHoursIntervalDays",
  "town-hall": "townHallIntervalDays",
  interview: "interviewIntervalDays",
  "meet-department-head": "meetHeadIntervalDays",
};

/** The days between two acts of a kind that comes round on a schedule. */
export function dutyInterval(api: CoreAPI, kind: string): number {
  const interval = DUE_INTERVALS[kind];
  if (!interval) throw new Error(`No interval for the duty ${kind}`);
  return api.parameter(interval);
}

/** How much an act on a schedule has come due: the days since the holder last took it over its interval, one if never. */
function dueOf(
  host: OfficeActHost,
  api: CoreAPI,
  personId: string,
  kind: string,
  targetId?: string,
): number {
  const interval = DUE_INTERVALS[kind];
  const last = host.lastGiven(api, personId, kind, targetId);
  return !interval || !last
    ? 1
    : Math.min(
        1,
        daysBetweenText(last, api.state.date) / api.parameter(interval),
      );
}

/**
 * How much an offered act has come due, from nothing to one: an act on a
 * schedule rises with the days since the holder last took it (one if never);
 * an act offered only when something is waiting (the address in its season, a
 * vacant post, a finished project, a budget due) is due while it is offered.
 * The holder's own choice weighs it against resting and the rest of the day.
 */
export function officeActReasons(host: OfficeActHost) {
  return {
    "office-duty-due": (
      api: CoreAPI,
      actor: Readonly<PersonState>,
      offer: ActOffer,
      binding: { readonly arguments?: Readonly<Record<string, string>> },
    ) => {
      const kind = binding.arguments?.act ?? "";
      const due = dueOf(
        host,
        api,
        actor.id,
        kind,
        kind === "meet-department-head" ? offer.targetId : undefined,
      );
      return { value: due, sourceIds: [actor.id] };
    },
  };
}

/**
 * The local acts offered to the officeholder the player controls: each on the
 * day the plan of their duties puts it (`dutiesAhead`, the one their calendar
 * shows), never before and never unannounced.
 */
export function officeActProviders(host: OfficeActHost) {
  const offers = (
    api: CoreAPI,
    actor: Readonly<PersonState>,
    action: ActionDefinition,
  ): ActOffer[] =>
    actor.id === controlled(api) &&
    (action.id !== "town-hall" || townHallDue(api, host, actor.id))
      ? dutiesToday(api, host, actor.id)
          .filter((duty) => duty.kind === action.id)
          .map((duty) => ({
            definition: action,
            targetId: duty.targetId,
            availableHours: api.parameter(action.effortParameter),
          }))
      : [];
  return {
    [OFFICE_DUTY]: offers,
    [DEPARTMENT_HEAD]: offers,
    [TOWN_POST]: offers,
    // Each finished public work of the town's governments whose ribbon is still open.
    [PUBLIC_PROJECT]: offers,
    // Each fellow member of a body where the actor's own bill waits for a vote.
    [COLLEAGUE]: offers,
  };
}

/**
 * The world's own mayors and county executives, in the address's season: the
 * first of each month (the office-day module's monthly step) until the season ends, each one who has not given it
 * this year weighs it. The address is the office's custom, given whether or
 * not the year was busy (what the year held shapes what is said: the speech
 * argues the speaker's own strongest view); the custom's pull grows through
 * the season, the effort stays, and their temperament moves the day (the
 * outgoing give it in January, the reserved later) or, rarely, past the
 * season's end. The one who says yes gives it by the same act the player's
 * character gives, so the speech, the record of it and the listeners' views are
 * the one engine's. The extraversion row of `meetings.hold-town-hall` stands
 * in for the speaker's pull: no study of officials giving an address was found.
 */
export function worldAddresses(host: OfficeActHost) {
  const give = officeActHandlers(host)["state-of-the-city"];
  return (api: CoreAPI): void => {
    const date = api.state.date;
    const month = Number(date.slice(5, 7));
    const last = api.parameter("stateOfCityLastMonth");
    if (month > last) return;
    const player = controlled(api);
    const year = date.slice(0, 4);
    // The custom's pull: a share of its weight that grows to all of it by the season's last month.
    const custom = api.parameter("addressCustomWeight") * (month / last);
    for (const row of townSeats(api)) {
      if (!headsLocalExecutive(row.office.kind)) continue;
      const id = row.holder?.personId;
      const person = id ? api.state.people.get(id) : undefined;
      if (!id || !person?.alive || id === player) continue;
      if (host.given(api, id, "state-of-the-city", year)) continue;
      const { yes } = leanedYesWithTerm(
        api.state,
        person,
        "meetings.hold-town-hall",
        "hold",
        "skip",
        custom - api.parameter("addressEffort"),
      );
      if (yes) give(api, id);
    }
  };
}

/** Whether the person holds an office that heads a local government. */
const localExecutiveKind = (
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): string | undefined =>
  host
    .officesOf(api, personId)
    .map((id) => officeById(api, id)?.kind ?? "")
    .find((kind) => headsLocalExecutive(kind));

/**
 * When a mayor or county executive next gives the yearly address: the day of
 * the year they last gave it, inside its season, or the season's middle for
 * one who has not given one. Null for any other office.
 */
export function addressSeason(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string,
): { due: string; by: string } | null {
  if (!localExecutiveKind(api, host, personId)) return null;
  const season = api.parameter("stateOfCityLastMonth");
  const two = (n: number) => String(n).padStart(2, "0");
  const last = host.lastGiven(api, personId, "state-of-the-city");
  const custom = last
    ? last.slice(5).replace("02-29", "02-28")
    : `${two(Math.ceil(season / 2))}-15`;
  const first = Number(from.slice(0, 4));
  for (const year of [first, first + 1]) {
    const by = addDays(makeIsoDate(`${year}-${two(season + 1)}-01`), -1);
    if (from > by || host.given(api, personId, "state-of-the-city", `${year}`))
      continue;
    return { due: `${year}-${custom}`, by };
  }
  return null;
}

/**
 * The next season in which a mayor or county executive sends the budget: from
 * the proposal's lead time before the fiscal year starts to the last day the
 * body's hearing can still hear it. A season whose budget they already sent is
 * passed over. Null for any other office.
 */
export function budgetSeason(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
  from: string,
): {
  governmentId: string;
  fiscalYearStarts: string;
  opens: string;
  closes: string;
} | null {
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return null;
  const kind = localExecutiveKind(api, host, personId);
  if (!kind) return null;
  const level = executiveRow(kind)!.level;
  const gov = governments(api).find((g) => g.level === level);
  if (!gov) return null;
  const last = host.lastGiven(api, personId, "propose-budget");
  const standing = budgetPriorities(api, gov.id)?.setBy === personId;
  const year = Number(from.slice(0, 4));
  for (const y of [year, year + 1, year + 2]) {
    const starts = `${y}-${gov.fiscalYearStart}`;
    if (starts <= from) continue;
    const before = (days: number) => addDays(makeIsoDate(starts), -days);
    const opens = before(api.parameter("budgetProposalLeadDays"));
    const closes = before(api.parameter("budgetHearingLeadDays") + 1);
    if (from > closes || (from >= opens && standing) || (last && last >= opens))
      continue;
    return { governmentId: gov.id, fiscalYearStarts: starts, opens, closes };
  }
  return null;
}

/**
 * The government whose budget a mayor or county executive sends, while the
 * season is open. Null when it is not their season.
 */
export function budgetProposalDue(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): { governmentId: string; fiscalYearStarts: string } | null {
  const today = api.state.date;
  const season = budgetSeason(api, host, personId, today);
  return season && season.opens <= today
    ? {
        governmentId: season.governmentId,
        fiscalYearStarts: season.fiscalYearStarts,
      }
    : null;
}

/** Whether the person already hosted a town hall today (a candidate's forum among them): one a day, read by its id. */
function heldTownHallToday(api: CoreAPI, personId: string): boolean {
  return (
    api.state.modules.has(MEETINGS_MODULE_ID) &&
    !!townHallById(api, townHallId(personId, api.state.date))
  );
}

/**
 * A town hall is held on a cadence: not again until the interval has passed
 * since the official's last, and never on a day they already hosted one (an
 * incumbent's forum for their race is the same day's town hall).
 */
export function townHallDue(
  api: CoreAPI,
  host: OfficeActHost,
  personId: string,
): boolean {
  if (heldTownHallToday(api, personId)) return false;
  const last = host.lastGiven(api, personId, "town-hall");
  return (
    !last ||
    daysBetweenText(last, api.state.date) >=
      api.parameter("townHallIntervalDays")
  );
}

// ---- What they do --------------------------------------------------------

/**
 * The office's open cases are decided: the player's prepared decisions,
 * else the character's own sense of duty, the rule every office uses
 * for a case nobody decided (the cases engine's `ownCaseDecision`).
 */
function officeHoursAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string) => {
    const prepared = host.prepared(api, actorId, "office-hours");
    for (const row of casesFor(api, actorId)) {
      if (row.status !== "open") continue;
      const chosen = prepared?.cases?.[row.id];
      let decision = chosen;
      let duty: number | null = null;
      if (!decision) {
        const own = ownCaseDecision(api, actorId, row);
        duty = own.duty;
        decision = own.decision;
      }
      handleCase(api, row.id, decision, duty);
      host.keep(api, {
        personId: actorId,
        kind: "case",
        how: chosen ? "did" : "own-choice",
        recordId: row.id,
        position: duty,
        detail: decision,
      });
    }
    // The hours themselves are an act, so the next due day counts from today.
    host.keep(api, {
      personId: actorId,
      kind: "office-hours",
      how: prepared ? "did" : "own-choice",
      recordId: `${actorId}:${api.state.date}`,
      position: null,
      detail: "held office hours",
    });
    host.clearPrepared(api, actorId, "office-hours");
  };
}

/** A town hall: the host answers as prepared, or from their own view. */
function townHallAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string) => {
    const prepared = host.prepared(api, actorId, "town-hall");
    // One a day: a forum they hosted for their race today was it.
    if (heldTownHallToday(api, actorId)) {
      host.clearPrepared(api, actorId, "town-hall");
      return;
    }
    const row = holdTownHall(api, {
      hostId: actorId,
      ...(prepared?.answers ? { answers: prepared.answers } : {}),
    });
    host.keep(api, {
      personId: actorId,
      kind: "town-hall",
      how: prepared?.answers ? "did" : "own-choice",
      recordId: row.id,
      position: null,
      detail: `${row.attendeeIds.length} came; ${row.questions.length} questions`,
    });
    host.clearPrepared(api, actorId, "town-hall");
  };
}

/** The outlet the holder's next interview is with: the player's pick among those that have not had them on yet, else the one with the widest reach. */
export function interviewOutlet(
  api: CoreAPI,
  personId: string,
  picked?: string,
): ReturnType<typeof outletsHere>[number] | undefined {
  const had = new Set(interviewsFor(api, personId).map((row) => row.outletId));
  const open = outletsHere(api).filter((o) => !had.has(o.id));
  return (
    open.find((o) => o.id === picked) ??
    open
      .map((o) => ({ o, reach: followersOf(api, o.id).length }))
      .sort((a, b) => b.reach - a.reach || a.o.id.localeCompare(b.o.id))[0]?.o
  );
}

/**
 * An interview with the outlet that reaches the most people here among
 * those that have not had the official on yet. The
 * outlet decides whether it has room and interest; the answers are the
 * player's where prepared, else the official's own positions.
 */
function interviewAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string) => {
    const prepared = host.prepared(api, actorId, "interview");
    const outlet = interviewOutlet(api, actorId, prepared?.outletId);
    if (!outlet) return;
    const asked = requestInterview(api, {
      outletId: outlet.id,
      personId: actorId,
    });
    if (asked.status !== "invited") {
      host.keep(api, {
        personId: actorId,
        kind: "interview",
        how: prepared ? "did" : "own-choice",
        recordId: asked.id,
        position: null,
        detail: `declined: ${asked.reason ?? "no reason"}`,
      });
      return;
    }
    const speaker = officeholderSpeaker(api, actorId) ?? {
      personId: actorId,
      party: null,
      filing: null,
    };
    const own = candidateAnswers(api, asked.questions, speaker);
    const answers = own.map((a) =>
      prepared?.answers && a.question in prepared.answers
        ? {
            question: a.question,
            position: prepared.answers[a.question] ?? null,
          }
        : a,
    );
    const done = answerInterview(api, asked.id, answers);
    host.keep(api, {
      personId: actorId,
      kind: "interview",
      how: prepared?.answers ? "did" : "own-choice",
      recordId: done.id,
      position: null,
      detail: `${outlet.id}: ${done.status}`,
    });
    host.clearPrepared(api, actorId, "interview");
  };
}

/**
 * A conversation with a colleague about the actor's pending bills: the
 * actor learns where they stand and why, and offers the deal they
 * prepared, if any; the colleague decides it from their own position.
 */
function talkToColleagueAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string, offer: ActOffer) => {
    const deals = {
      ...host.prepared(api, actorId, "talk-to-colleague")?.deals,
    };
    const deal = deals[offer.targetId];
    for (const bill of pendingBillsOf(api, actorId)) {
      if (
        !members(api, bill.bodyOfficeId).some(
          (t) => memberKey(t) === offer.targetId,
        )
      )
        continue;
      const position = learnStake(api, bill.id, offer.targetId, "conversation");
      const dealt = deal
        ? offerDeal(api, {
            billId: bill.id,
            memberId: offer.targetId,
            kind: deal,
          })
        : null;
      // A leader who refused to schedule the bill hears what they were
      // offered and answers again.
      if (dealt?.accepted) reanswerLeaderRequest(api, actorId, bill.id);
      host.keep(api, {
        personId: actorId,
        kind: "talk-to-colleague",
        how: "did",
        recordId: `${bill.id}|${offer.targetId}`,
        position: dealt ? dealt.after.total : position.total,
        detail: dealt
          ? `${deal}: ${dealt.accepted ? "accepted" : "declined"}`
          : "asked",
      });
    }
    // A deal is offered once: the next talk with them needs a new one.
    if (deal) {
      delete deals[offer.targetId];
      host.prepare(api, actorId, "talk-to-colleague", { deals });
    }
  };
}

/**
 * The annual address: the speaker argues for the change prepared, else
 * for their own strongest view, to everyone who follows the town's
 * outlets; each listener weighs it by the speech engine's own rule.
 */
function stateOfTheCityAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string) => {
    const prepared = host.prepared(api, actorId, "state-of-the-city");
    const person = api.state.people.get(actorId);
    if (!person) return;
    let topic = prepared?.topic;
    let strength: number | null = null;
    if (!topic) {
      const lean = personLean(api.state.people, person, 0);
      const best = Object.keys(POLICY_QUESTIONS)
        .filter((q) => questionAxis(q) !== 0)
        .map((q) => ({ q, s: personStance(lean, q) }))
        .sort(
          (a, b) => Math.abs(b.s) - Math.abs(a.s) || a.q.localeCompare(b.q),
        )[0];
      if (!best || best.s === 0) return;
      strength = best.s;
      topic = {
        question: best.q,
        desiredChange: best.s > 0 ? "enact" : "repeal",
      };
    }
    const audience = new Set<string>();
    for (const outlet of outletsHere(api))
      for (const id of followersOf(api, outlet.id))
        if (id !== actorId) audience.add(id);
    const id = `state-of-the-city:${actorId}:${api.state.date}`;
    deliverSpeech(api, {
      groupUnwatched: true,
      id,
      speakerId: actorId,
      placeId: lawChain(api).townPlaceId,
      topic: topic.question,
      desiredChange: topic.desiredChange,
      audienceIds: [...audience].sort(),
      occasion: { recordId: id, kind: "state-of-the-city" },
    });
    host.keep(api, {
      personId: actorId,
      kind: "state-of-the-city",
      how: prepared?.topic ? "did" : "own-choice",
      recordId: id,
      position: strength,
      detail: `${topic.desiredChange} ${topic.question}; ${audience.size} heard it`,
    });
    host.clearPrepared(api, actorId, "state-of-the-city");
  };
}

/**
 * The executive sends the budget in its season: the player's changes by
 * line where they made them, else the executive's own priorities by the
 * budgets engine's rule (their lean on each line), which the council or
 * board reads when it votes the budget at the year's start.
 */
function proposeBudgetAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string) => {
    const due = budgetProposalDue(api, host, actorId);
    if (!due) return;
    const prepared = host.prepared(api, actorId, "propose-budget");
    let changes: Readonly<Record<string, number>> | undefined =
      prepared?.budget?.changes;
    let advice = "";
    if (!changes) {
      // The character proposes their own priorities by the budgets rule;
      // an aide who reads the council tells them which lines it will not
      // pass, and each at-risk line is cut to the share of those read who
      // favor it, so what they send is what the council can pass.
      const own = executiveBudgetChanges(
        api,
        due.governmentId,
        Number(due.fiscalYearStarts.slice(0, 4)),
      );
      if (own && Object.keys(own.changes).length) {
        changes = own.changes;
        const aide = servingStaffOf(api, actorId)[0];
        const trimmed: Record<string, number> = {};
        const advised: string[] = [];
        for (const [line, delta] of Object.entries(own.changes).sort(
          ([x], [y]) => x.localeCompare(y),
        )) {
          // One line at a time: a line the aide cannot read stays as proposed.
          const heard = aide
            ? adviseOnBudget(api, aide.id, due.governmentId, {
                [line]: delta,
              })
            : null;
          const row = heard?.lines[0];
          if (heard && row) advised.push(heard.work.id);
          const share = row?.atRisk
            ? Math.min(
                ...row.chambers.map((c) =>
                  c.favor + c.oppose > 0 ? c.favor / (c.favor + c.oppose) : 1,
                ),
              )
            : 1;
          const cut = Math.round(delta * share);
          if (cut !== 0) trimmed[line] = cut;
        }
        changes = trimmed;
        if (advised.length) advice = `; advice ${advised.join(",")}`;
      }
    }
    if (changes)
      setBudgetPriorities(api, {
        governmentId: due.governmentId,
        setBy: actorId,
        changes,
      });
    host.keep(api, {
      personId: actorId,
      kind: "propose-budget",
      how: prepared?.budget ? "did" : "own-choice",
      recordId: changes
        ? `priorities:${due.governmentId}`
        : `priorities:${due.governmentId}:executive-rule`,
      position: null,
      detail: `${due.governmentId} budget for the year starting ${due.fiscalYearStarts}${advice}`,
    });
    host.clearPrepared(api, actorId, "propose-budget");
  };
}

/**
 * The appointing official fills a vacant town post: the candidate their
 * own reasons rank first, confirmed by the council where the form asks it.
 */
/** The ribbon of a finished public work is cut: a public record and a news item. */
function cutRibbonAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string, offer: ActOffer) => {
    const ribbon = cutRibbon(api, {
      projectId: offer.targetId,
      cutBy: actorId,
    });
    if (!ribbon) return;
    host.keep(api, {
      personId: actorId,
      kind: "cut-ribbon",
      how: "did",
      recordId: ribbon.projectId,
      position: null,
      detail: ribbon.projectId,
    });
  };
}

function nameDepartmentHeadAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string, offer: ActOffer) => {
    // The player's pick where they made one for this post; else the
    // candidate the official's own reasons rank first.
    const prepared = host.prepared(api, actorId, "name-department-head");
    const picked =
      prepared?.nominee?.post === offer.targetId
        ? prepared.nominee.personId
        : undefined;
    const row = appoint(api, {
      post: offer.targetId,
      ...(picked ? { personId: picked } : {}),
    });
    host.clearPrepared(api, actorId, "name-department-head");
    host.keep(api, {
      personId: actorId,
      kind: "name-department-head",
      how: picked ? "did" : "own-choice",
      recordId: row?.id ?? `appointment:town:${offer.targetId}`,
      position: null,
      detail: row
        ? `${row.holderId}${row.confirmation ? `; ${row.confirmation.yes} to ${row.confirmation.no}` : ""}`
        : "no candidate confirmed",
    });
  };
}

/** An hour with a department head: they come to know each other. */
function meetDepartmentHeadAct(host: OfficeActHost) {
  return (api: CoreAPI, actorId: string, offer: ActOffer) => {
    const hours = api.parameter("meetHeadActHours");
    api.relationship(actorId, offer.targetId, "contact", hours);
    host.keep(api, {
      personId: actorId,
      kind: "meet-department-head",
      how: "did",
      recordId: offer.targetId,
      position: null,
      // The hours as a number: the office screen words them with the plural
      // by count and names the department head from the record id.
      detail: String(hours),
    });
  };
}

export function officeActHandlers(host: OfficeActHost) {
  return {
    "office-hours": officeHoursAct(host),
    "town-hall": townHallAct(host),
    interview: interviewAct(host),
    "talk-to-colleague": talkToColleagueAct(host),
    "state-of-the-city": stateOfTheCityAct(host),
    "propose-budget": proposeBudgetAct(host),
    "cut-ribbon": cutRibbonAct(host),
    "name-department-head": nameDepartmentHeadAct(host),
    "meet-department-head": meetDepartmentHeadAct(host),
  };
}

export type { ModuleRow };
