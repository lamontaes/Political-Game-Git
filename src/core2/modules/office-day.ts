import { actionableMeetingAgenda } from "../events-attendance-records";
import type { ItemVetoSelection } from "../state-item-veto";
/**
 * The officeholder's day (office play, OFFICE-LOCAL; one engine for every
 * level, `docs/packages/office-play.md`).
 *
 * - **The body's calendar.** Every local body covering the town (a council,
 *   a township board, a county board) meets on its own rule
 *   (`office-day-calendar.ts`): a date, an hour and a length.
 * - **The meeting.** Its agenda is the bills put before the body
 *   (`placeOnAgenda`). Public comment and each member's vote run through the
 *   legislature and meetings engines when an item is taken up.
 * - **Stops are chosen.** The player picks what stops them (`setStops`):
 *   by default a vote on their own bill, a bill on their desk, an emergency
 *   and election day. A meeting the player stops for holds the clock at its
 *   hour until they adjourn it (`takeUpItem`, `adjourn`); one they don't is
 *   held in the background.
 * - **Simulate or do.** Whatever the player does not decide, the character
 *   decides by the same rule every other member or executive uses: a member
 *   votes their own position, an executive signs or vetoes from theirs. The
 *   player never abstains because they looked away. Adjourn is the one press
 *   that casts their stated side or abstains (owner, Nov 13). Each such act is kept
 *   (`acts`) as the character's own, with its reasons.
 */
import { coreAPI, registerModule } from "../state";
import { registerWorldMapPart } from "../snapshot";
import type {
  CoreAPI,
  CoreModule,
  CoreState,
  PersonId,
  Source,
} from "../types";
import type { HistoryRow, HistorySource } from "../past";
import type { ModuleRow } from "../module-data";
import type { ModuleCalendarWork } from "../module-calendar";
import { lawChain, lawInForce } from "./laws";
import { federalParameter } from "../office-day-federal";
import { closenessBetween } from "../closeness";
import { remarksOn, signUpToSpeak } from "./meetings";
import {
  OFFICES_MODULE_ID,
  allTerms,
  officeById,
  servingTermsOf,
  termById,
  termCount,
  townSeats,
  type TermRow,
} from "./offices";
import { governments } from "./budgets";
import { officialPayOf, payOfficialPaycheck } from "./official-pay";
export { SALARY_SERIES } from "./official-pay";
export { LOCAL_SEAT_PAY_SERIES } from "../office-day-pay";
import { startPublicJob } from "../public-payroll";
import { chargeOfficeHours } from "./work";
import { campaignParameter } from "../campaign-data";
import { seatPay, localSeatPaySeries, seatPayRow } from "../office-day-pay";
import {
  localOfficeFields,
  type OfficeActHost,
  type Prepared,
} from "../office-day-acts";
import { carriersOf } from "../module-fields";
import {
  billOf,
  bodyReach,
  castMemberVote,
  castOwnPositionVote,
  chambersOf,
  executiveDecision,
  executiveOf,
  executiveItemVeto,
  executiveLean,
  holdFloorDebate,
  memberKey,
  members,
  voteBudgetAtMeeting,
  playerSitsOnCommittee,
  vetoReasons,
  bodyRow,
  type BillRow,
  type DeskAction,
  type VetoReason,
} from "./legislature";
import { filesAhead, filingsOwed, voteAtMeeting } from "./world-legislating";
import {
  nextMeetingOf,
  meetingRuleOf,
  bodyPopulation,
  officeDayParameter,
  type MeetingRule,
} from "../office-day-calendar";
export { officeDayParameter };
/** A body's meeting rule (by its office's id), for readers outside the family. */
export const meetingRule = (
  api: CoreAPI,
  officeId: string,
  countyGeoid?: string,
) => meetingRuleOf(api, officeById(api, officeId), countyGeoid);
// The federal holidays, for the calendar screen.
export {
  federalHolidayName,
  federalHolidays,
} from "../office-day-federal-calendar";
import {
  earliestModuleStopsV1,
  playerClockFrontierV1,
  type ModuleStopTokenV1,
} from "../player-stops-v1";
import { snapshotExplicitControlV1 } from "../player-control-state-v1";
import { fieldsOf } from "../module-fields";
import { addDays, addMonths, makeIsoDate } from "../kernel/dates";
import { executiveRow, headsLocalExecutive } from "../offices-executives";
import { allBills, memberChoiceOn } from "./bodies-reads";
import {
  dutiesAhead,
  firstOpenDay,
  putOffToday,
  settleDays,
  workEndsOn,
  type Duty,
  type PutOffRow,
  type SettledRow,
} from "../office-day-duties";
import { casesFor } from "./constituent-cases";
export { openSuccession } from "./succession";

export const OFFICE_DAY_MODULE_ID = "core2-office-day-v1";

export type StopKind = string;
/** Every kind that may stop the player in this world: each installed level's own (`stopKinds` of its module), in install order. */
export function stopKinds(core: CoreState): readonly string[] {
  return fieldsOf(core, "stopKinds").flatMap((rows) =>
    rows.map((row) => row.kind),
  );
}
const defaultStops = (core: CoreState): Record<string, boolean> =>
  Object.fromEntries(
    fieldsOf(core, "stopKinds").flatMap((rows) =>
      rows.map((row) => [row.kind, row.byDefault] as const),
    ),
  );

export interface StopSettingsRow {
  readonly id: string;
  readonly stops: Readonly<Record<string, boolean>>;
  readonly since: string;
}

export interface MeetingRow {
  readonly id: string;
  readonly officeId: string;
  readonly date: string;
  readonly startMinute: number;
  readonly minutes: number;
  /** Bills before the body, in the order they were placed. */
  readonly agenda: readonly string[];
  /** Items already taken up, in order. */
  readonly takenUp: readonly string[];
  readonly status: "scheduled" | "in-session" | "adjourned";
  /** The player's stop held the clock at the meeting's hour. */
  readonly playerPresent: boolean;
  /**
   * A player who does not sit on the body and marked this meeting to attend:
   * held at its hour like a member, to speak at public comment and not to vote.
   */
  readonly audience?: string;
  /**
   * People who said they would come to this meeting with the player (a
   * friend's promise): they are there at its hour,
   * whether or not the player comes, and the public-meeting record names them.
   */
  readonly with?: readonly string[];
  /** The members' filings for this meeting are on its agenda (an empty agenda is posted too). */
  readonly posted?: boolean;
  readonly citation: string;
}

/** One act of office, done by the player or by the character on its own. */
export interface OfficeActRow {
  readonly id: string;
  readonly personId: string;
  /** vote, sign, veto, case, town-hall, interview, name-department-head. */
  readonly kind: string;
  /**
   * own-choice: the character decided, with that stop off or "Decide for me" pressed. staff: the
   * player's stop was on, and it was left to their staff or held nothing to ask them about. absent:
   * the player was not at the vote (detail "stop-off", or "district" for a member of Congress at home).
   */
  readonly how: "did" | "own-choice" | "staff" | "adjourned" | "absent";
  readonly date: string;
  readonly recordId: string;
  /** For the character's own choice: the position it acted on (the engine's own reasons). */
  readonly position: number | null;
  readonly detail: string;
  /** A veto's reason the player gave, from the reasons the record supports (`vetoReasons`), and the records it rests on. */
  readonly reason?: VetoReason["key"];
  readonly reasonRecordIds?: readonly string[];
  /** How much closer the sponsor and the executive were before a veto than after it: what a reply may give back. */
  readonly cooled?: number;
}

/** The opening's own acts, which keep the custom's clock: done before play began, so no screen tells them as the player's. */
export const OPENING_ACT = "before-start";

/**
 * Short keys written into `OfficeActRow.detail` by the town office day:
 * never JSON and never free English. Screens words these keys alongside
 * the state act keys.
 */
export const TOWN_ACT_DETAILS = [
  OPENING_ACT,
  "0",
  "attend:items",
  "yes",
  "no",
  "abstain",
  "for",
  "against",
  "stop-off",
  "sign:yes",
  "veto:yes",
  "item-veto:yes",
  "passed",
  "help",
  "decline",
  "asked",
] as const;

export type TownActDetail = (typeof TOWN_ACT_DETAILS)[number];

/**
 * An official's act in office as history (`office-act`, the kind the state
 * office's log keeps for its own acts): a vote, a signing, a veto, a town
 * hall, an interview, by the act's own id.
 */
export const OFFICE_ACT = "office-act";

function actHistory(core: CoreState, act: OfficeActRow): HistoryRow {
  const personIds = [act.personId as PersonId];
  return {
    id: act.id,
    date: act.date as HistoryRow["date"],
    life: "politics",
    what: act.kind,
    record: OFFICE_ACT,
    from: act.date < core.startedAt ? "past" : "played",
    personIds,
    withIds: personIds,
    facts: {
      kind: act.kind,
      how: act.how,
      detail: act.detail,
      recordId: act.recordId,
      // A vote, a signing or a veto came of the bill it was on.
      ...(act.recordId.startsWith("bill:") ? { billId: act.recordId } : {}),
    },
    publicRecord: act.kind !== "district-office",
  };
}

/**
 * The office day's acts are history: every act an official took, the
 * player's and every other official's. An act the state office logged as
 * its own record (`office-act:<entry>`) is told from that record, so each
 * act is told once.
 */
const OFFICE_DAY_HISTORY: HistorySource = {
  id: OFFICE_DAY_MODULE_ID,
  rows(core, scope, ask) {
    if (!core.modules.has(OFFICE_DAY_MODULE_ID)) return [];
    if (!ask.kinds?.includes(OFFICE_ACT)) return [];
    const acts = table(coreAPI(core), "acts");
    const rows = ("person" in scope
      ? acts.query("byPerson", [scope.person])
      : acts.rows()) as unknown as OfficeActRow[];
    return rows
      .filter((act) => !core.durableLog.has(`office-act:${act.recordId}`))
      .map((act) => actHistory(core, act));
  },
  row(core, id) {
    if (!core.modules.has(OFFICE_DAY_MODULE_ID)) return undefined;
    const act = table(coreAPI(core), "acts").get(id) as unknown as
      OfficeActRow | undefined;
    return act ? actHistory(core, act) : undefined;
  },
};

/**
 * Whether an office is a town's, a township's or a county's. The kind says so
 * where it has a row: the District of Columbia's mayor sits at the state level
 * and is a mayor all the same.
 */
const isLocalOffice = (
  office: NonNullable<ReturnType<typeof officeById>>,
): boolean => {
  const level =
    executiveRow(office.kind)?.level ??
    bodyRow(office.kind)?.level ??
    office.level;
  return level !== "state" && level !== "federal";
};

/**
 * What a level's kit may use from the engine: the offices a person holds,
 * keeping an act on the record, what the player prepared, and whether an
 * act was already taken this year.
 */
export const officeHost: OfficeActHost = {
  officesOf: (api, personId) =>
    servingTermsOf(api, personId).map((term) => term.officeId),
  localOfficesOf: (api, personId) =>
    servingTermsOf(api, personId)
      .map((term) => term.officeId)
      .filter((id) => isLocalOffice(officeById(api, id)!)),
  keep: (api, row) => keepAct(api, row),
  prepared: (api, personId, actId) => preparedFor(api, personId, actId),
  prepare: (api, personId, actId, prepared) =>
    prepareAct(api, personId, actId, prepared),
  putOffs: (api, personId) =>
    table(api, "putOff").query("byPerson", [
      personId,
    ]) as unknown as PutOffRow[],
  keepPutOff: (api, row) => {
    table(api, "putOff").put(row as unknown as ModuleRow);
    // Nothing looks further back than Your office does: a duty comes due again within a week, and
    // whether a yearly one was missed is read from its own season and the days after it.
    for (const old of officeHost.putOffs(api, row.personId))
      if (old.date < officeYearFrom(row.date))
        table(api, "putOff").remove(old.id);
  },
  held: (api, duty) => !!tokens.get(api.state)?.has(dutyStopId(duty)),
  settled: (api, personId) =>
    table(api, "settled").get(personId) as unknown as SettledRow | undefined,
  keepSettled: (api, row) =>
    table(api, "settled").put(row as unknown as ModuleRow),
  clearPrepared: (api, personId, actId) =>
    table(api, "prepared").remove(`${personId}|${actId}`),
  given: (api, personId, kind, year) => gaveInYear(api, personId, kind, year),
  lastGiven: (api, personId, kind, recordId) =>
    officeActsOf(api, personId)
      .filter(
        (row) =>
          row.kind === kind &&
          (recordId === undefined || row.recordId === recordId),
      )
      .map((row) => row.date)
      .sort()
      .at(-1),
};

/** The first day of the year that Your office tells, up to a date. */
export function officeYearFrom(date: string): string {
  return addMonths(makeIsoDate(date), -12);
}

export const OFFICE_DAY_MODULE: CoreModule = {
  id: OFFICE_DAY_MODULE_ID,
  /**
   * What can stop the player: the local kinds here, and the kinds each other
   * level carries on its own module (`stopKinds`). Election day always
   * stops them at the polls (the polling-place scene): whether the character
   * may not cast the player's ballot (owner, Oct 13).
   * An emergency stop waits on the disasters engine's declarations.
   */
  stopKinds: [
    // The important few stop by default (owner, Oct 14, 2026: play how you want).
    { kind: "own-bill-vote", byDefault: true },
    // Any vote where the player's seat could decide it (owner, Oct 29: "your
    // own bills, any vote where yours could decide it"): a meeting of a body
    // small enough that one seat turns a vote, with a bill on its agenda.
    { kind: "deciding-vote", byDefault: true },
    // Every meeting and every vote of the player's seat stops them, and the
    // desk does (owner's card, Nov 14, 2026, 02:03Z: "Stop me at every vote").
    // A stop the player switches off leaves them away: absent from that vote,
    // a bill on the desk waiting for them; nothing is cast or signed for them.
    { kind: "every-meeting", byDefault: true },
    { kind: "desk", byDefault: true },
    // The duties of a local office, each on its day after the holder's own
    // work: the ones with something to decide stop them by default (CTO,
    // Dec 21, 2026), the routine ones when the player asks.
    { kind: "propose-budget", byDefault: true },
    // Off until the question shows the people the job could go to (CTO, Dec 23, 2026).
    { kind: "name-department-head", byDefault: false },
    { kind: "state-of-the-city", byDefault: true },
    { kind: "town-hall", byDefault: true },
    { kind: "office-hours", byDefault: true },
    { kind: "cut-ribbon", byDefault: false },
    { kind: "interview", byDefault: false },
    { kind: "talk-to-colleague", byDefault: false },
  ],
  // A plain field, not a getter: the finance engine's read check walks the
  // modules and refuses an accessor (src/core2/finance-plan.ts, directRead).
  history: OFFICE_DAY_HISTORY,
  state: {
    schemaVersion: 1,
    tables: {
      meetings: {
        indexes: {
          byOffice: { fields: ["officeId"] },
          // The day's meetings, for the one order they vote in.
          byDate: { fields: ["date"] },
        },
      },
      agendaItems: {},
      stops: {},
      /** A vote of the player's seat that stopped them, until it is counted: `${billId}|${personId}`. Silent there, they abstain. */
      voteStops: {},
      acts: { indexes: { byPerson: { fields: ["personId"] } } },
      officeJobs: { indexes: { byPerson: { fields: ["personId"] } } },
      world: {},
      prepared: {},
      /** The last day the player's character let each duty go by, which puts it off (office-day-duties.ts). */
      putOff: { indexes: { byPerson: { fields: ["personId"] } } },
      /** What the next days were settled to hold for the player's office, by person. */
      settled: {},
      /** Words to come to a meeting not yet posted (a friend's ask): merged into it when it is. */
      pledges: {},
    },
  },
  onCalendarWork: officeDayCalendar,
  onAfterDay(api) {
    const player = playerOf(api);
    if (player !== undefined) {
      putOffToday(api, officeHost, player);
      holdDuties(api, dayOffset(api.state.date, 1));
    }
    for (const module of carriersOf(api.state as CoreState, "onOfficeAfterDay"))
      module.onOfficeAfterDay!(api);
  },
  needEvaluators: {
    // The duty of the seat a person holds: the most that any level's kit says
    // has come due, zero for someone who holds none.
    "office-duty": (api, actor) =>
      carriersOf(api.state as CoreState, "duty").reduce(
        (most, module) => Math.max(most, module.duty!(api, actor.id) ?? 0),
        api.parameter("zero"),
      ),
  },
  // The local level's acts: offers, effects and reasons, the monthly address, the duty and the rows in the core's data.
  ...localOfficeFields(officeHost),
  onDay(api) {
    // A job starts or ends before a day's work, so the roster is read here
    // and the office jobs change in the next day's calendar work: when the
    // roster grows, and on the 1st for terms that ended.
    const terms = termCount(api);
    const payday = api.state.date.endsWith("-01");
    if (payday || seenTerms.get(api.state as CoreState) !== terms) {
      seenTerms.set(api.state as CoreState, terms);
      scheduleOfficeReview(api);
      holdNewlySeated(api);
    }
    if (payday) {
      payStipends(api);
      // The other levels' months, then the local one: the order the acts registered in.
      const months = carriersOf(api.state as CoreState, "onMonth");
      for (const module of months)
        if (module !== OFFICE_DAY_MODULE) module.onMonth!(api);
      OFFICE_DAY_MODULE.onMonth!(api);
    }
    for (const module of carriersOf(api.state as CoreState, "onOfficeDay"))
      module.onOfficeDay!(api);
    return undefined;
  },
  // What the office day adds to the legislature: the player's own vote, the desk's arrival, the budget meeting, the committee that waits for a meeting and the meetings' agenda.
  legislatureHooks: {
    beforeVote: { name: "own-vote", run: ownVote, castsVote: true },
    onDesk: deskArrived,
  },
  budgetMeeting: { place: placeBudgetVote, votes: votesBudgetToday },
  committeeWait: committeeWaitsOnPlayer,
  meetingAgendaReader: townMeetingAgenda,
  // Whether a body's meeting is held, and what it does with the agenda filed for it.
  meetingHold: {
    hold: holdsMemberFilings,
    filed: placeFiled,
    place: placeWhereItMeets,
  },
};
/**
 * A player seated after a meeting's agenda was posted (appointed to a vacant
 * seat, a term that starts that week) sits at that meeting like any member:
 * the meetings already on the books for their bodies may now hold them.
 */
function holdNewlySeated(api: CoreAPI): void {
  const player = playerOf(api);
  if (player === undefined) return;
  for (const officeId of officeHost.officesOf(api, player))
    for (const row of meetingsOf(api, officeId)) {
      if (row.date < api.state.date) break;
      holdPlayerIfDue(api, row);
    }
}
/**
 * The size of the offices roster the last day read. Saved with the world, so
 * a restored world doesn't read its roster as changed and book a review the
 * original never booked.
 */
const seenTerms = new WeakMap<CoreState, number>();
registerWorldMapPart("core2-office-day-seen-terms", seenTerms);

const table = (api: CoreAPI, name: string) =>
  api.moduleState(OFFICE_DAY_MODULE_ID).table(name);
/** The person the player controls now (a custom start may control a sitting official), else the world's player. */
const playerOf = (api: CoreAPI) =>
  snapshotExplicitControlV1(api.state).personId ??
  (api.state as CoreState).playerId;

export function openOfficeDay(core: CoreState, worldSeed: string): void {
  if (core.modules.has(OFFICE_DAY_MODULE_ID)) return;
  registerModule(core, OFFICE_DAY_MODULE);
  const api = coreAPI(core);
  table(api, "world").put({
    id: "seed",
    seed: worldSeed,
  } as unknown as ModuleRow);
  reviewOfficeJobs(api);
  const bodies = new Set(townSeats(api).map((s) => s.office.id));
  for (const officeId of [...bodies].sort())
    scheduleMeeting(api, officeId, api.state.date);
  openingActs(api);
}

/**
 * What each holder of an office had already given when the world opens (owner,
 * Nov 14, 2026: "the town must be in motion on day one"; skill
 * day-one-in-motion). A real office-holder is mid-cycle on any day: the last
 * office hours and the last town hall were some days ago, spread over the
 * custom's interval, and the yearly address was given in last year's season.
 * The holders are taken in id order and each is put a share of the way
 * through the interval (the first near the start of it, the last near the
 * end), so the town's holders are not all due on one day; nothing is drawn.
 * The rows are the office-day engine's own act rows, read as the date of the
 * latest act by what comes due (`dueOf`, the duty need, the address's
 * season), so a mayor played from day one finds office hours coming round
 * rather than all of them owed at once. Taken before the warm-up, so the
 * dates are the build date minus the offset.
 */
export function openingActs(api: CoreAPI): void {
  const today = makeIsoDate(api.state.date);
  const year = Number(api.state.date.slice(0, 4));
  // Each serving holder's first day of service: nobody is given an act from
  // before they held the office, since they did not do it.
  const since = new Map<string, string>();
  for (const term of allTerms(api)) {
    if (
      term.status !== "serving" ||
      !term.personId ||
      !api.state.people.has(term.personId)
    )
      continue;
    const from = term.serviceStart ?? term.startDate;
    const known = since.get(term.personId);
    if (known === undefined || from < known) since.set(term.personId, from);
  }
  const holders = [...since.keys()]
    .filter((id) => officeHost.localOfficesOf(api, id).length > 0)
    .sort();
  const n = holders.length;
  for (const [kind, parameter] of OPENING_KINDS) {
    const interval = api.parameter(parameter);
    holders.forEach((personId, at) => {
      const ago = Math.floor((interval * (at + 1)) / (n + 1));
      const date = addDays(today, -ago);
      if (since.get(personId)! > date) return;
      keepAct(
        api,
        {
          personId,
          kind,
          how: "own-choice",
          recordId: `${kind}:${OPENING_ACT}`,
          position: null,
          detail: OPENING_ACT,
        },
        date,
      );
    });
  }
  // The yearly address, in last year's season: the executives of the town's
  // seats, in the season's months in turn, when they held the seat by then.
  const season = api.parameter("stateOfCityLastMonth");
  const executives = [
    ...new Set(
      townSeats(api)
        .filter((row) => headsLocalExecutive(row.office.kind))
        .map((row) => row.holder?.personId)
        .filter((id): id is string => !!id && api.state.people.has(id)),
    ),
  ].sort();
  executives.forEach((personId, at) => {
    const month = 1 + (at % season);
    const date = `${year - 1}-${String(month).padStart(2, "0")}-15`;
    if (since.get(personId)! > date) return;
    keepAct(
      api,
      {
        personId,
        kind: "state-of-the-city",
        how: "own-choice",
        recordId: `state-of-the-city:${year - 1}`,
        position: null,
        detail: OPENING_ACT,
      },
      date,
    );
  });
}

/** The acts that come round on an interval, with the parameter that sets it. */
const OPENING_KINDS: readonly (readonly [string, string])[] = [
  ["office-hours", "officeHoursIntervalDays"],
  ["town-hall", "townHallIntervalDays"],
];

// ---- Stops -------------------------------------------------------------

export function stopsOf(
  api: CoreAPI,
  personId: string,
): Readonly<Record<StopKind, boolean>> {
  const row = table(api, "stops").get(personId) as unknown as
    StopSettingsRow | undefined;
  return { ...defaultStops(api.state as CoreState), ...(row?.stops ?? {}) };
}

/** The player changes what stops them; any day, any kind. */
export function setStops(
  api: CoreAPI,
  personId: string,
  change: Readonly<Record<StopKind, boolean>>,
): Readonly<Record<StopKind, boolean>> {
  for (const key of Object.keys(change))
    if (!stopKinds(api.state as CoreState).includes(key))
      throw new Error(`Unknown stop: ${key}`);
  const stops: Record<string, boolean> = {
    ...stopsOf(api, personId),
    ...change,
  };
  table(api, "stops").put({
    id: personId,
    stops,
    since: api.state.date,
  } satisfies StopSettingsRow as unknown as ModuleRow);
  return stops;
}

// ---- The body's calendar -----------------------------------------------

/** The body's next meeting on its rule; a county board's size band reads the town's county. */
const nextMeeting = (api: CoreAPI, officeId: string, after: string) =>
  nextMeetingOf(
    api,
    officeById(api, officeId),
    after,
    lawChain(api).countyGeoids[0],
  );

const dayOffset = (date: string, days: number) =>
  addDays(makeIsoDate(date), days);

/**
 * Put the body's next meeting after `after` on the calendar: the agenda is
 * posted the notice period before (the world's day closes after the
 * player's, so a meeting the player attends is known before its hour), and
 * the meeting itself closes on its day.
 */
function scheduleMeeting(api: CoreAPI, officeId: string, after: string): void {
  const next = nextMeeting(api, officeId, after);
  if (!next) return;
  const notice = dayOffset(next.date, -officeDayParameter("agendaNoticeDays"));
  const calendar = api.moduleCalendar(OFFICE_DAY_MODULE_ID);
  const id = meetingId(officeId, next.date);
  // A meeting held to vote the budget, closing, finds the next regular one already on the books.
  if (calendar.get(id)) return;
  const work = {
    source: next.rule.source,
    sourceRecordIds: [officeId, next.date],
  };
  // The agenda's notice day has passed (the world opened inside it): it is
  // posted now.
  if (notice <= api.state.date) postAgenda(api, work);
  else
    calendar.schedule({
      ...work,
      key: `agenda:${id}`,
      date: notice,
      kind: "agenda",
    });
  calendar.schedule({ ...work, key: id, date: next.date, kind: "meeting" });
}

const meetingId = (officeId: string, date: string) =>
  `meeting:${officeId}:${date}`;

/** The body's next meeting on its own rule, from today. */
export function upcomingMeeting(
  api: CoreAPI,
  officeId: string,
): { date: string; rule: MeetingRule } | null {
  return nextMeeting(api, officeId, dayOffset(api.state.date, -1));
}

/**
 * Put a bill before its body at the first regular meeting whose agenda is
 * not yet posted; returns that meeting's date. A bill already placed keeps
 * its place.
 */
export function placeOnAgenda(api: CoreAPI, billId: string): string {
  const bill = billOf(api, billId);
  if (!bill) throw new Error(`No bill ${billId}.`);
  if (bill.status !== "drafted")
    throw new Error(`${bill.number} is not waiting for a vote.`);
  const placed = table(api, "agendaItems").get(billId) as unknown as
    { date: string } | undefined;
  if (placed) return placed.date;
  const next = nextMeeting(
    api,
    bill.bodyOfficeId,
    dayOffset(api.state.date, officeDayParameter("agendaNoticeDays") - 1),
  );
  if (!next) throw new Error(`${bill.bodyOfficeId} has no regular meeting.`);
  table(api, "agendaItems").put({
    id: billId,
    officeId: bill.bodyOfficeId,
    date: next.date,
  } as unknown as ModuleRow);
  // A meeting already on the books takes the bill now, and may now hold the player.
  const row = meetingOf(api, meetingId(bill.bodyOfficeId, next.date));
  if (row && row.status === "scheduled") {
    // In the order placed: the body takes its items in the order they came.
    const placed: MeetingRow = {
      ...row,
      agenda: [...new Set([...row.agenda, billId])],
    };
    table(api, "meetings").put(placed as unknown as ModuleRow);
    holdPlayerIfDue(api, placed);
  }
  return next.date;
}

/**
 * A drafted bill's day before its body: the next open agenda of a body with
 * regular meetings (`placeOnAgenda`); undefined for a chamber, whose floor
 * names the day, and for a bill no longer waiting for a vote.
 */
export function placeWhereItMeets(
  api: CoreAPI,
  billId: string,
): string | undefined {
  const bill = billOf(api, billId);
  return bill?.status === "drafted" && upcomingMeeting(api, bill.bodyOfficeId)
    ? placeOnAgenda(api, billId)
    : undefined;
}

/** The drafted bills placed for a body's meeting on exactly this day. */
function placedFor(api: CoreAPI, officeId: string, date: string): string[] {
  return agendaRows(api)
    .filter(
      (row) =>
        row.officeId === officeId &&
        row.date === date &&
        billOf(api, row.id)?.status === "drafted",
    )
    .map((row) => row.id)
    .sort();
}

const agendaRows = (api: CoreAPI) =>
  table(api, "agendaItems").rows() as unknown as {
    id: string;
    officeId: string;
    date: string;
  }[];

/**
 * The day a body next meets, as the player's calendar and office show it: its
 * next regular meeting, or a meeting set sooner to vote the budget.
 */
export function nextMeetingDate(api: CoreAPI, officeId: string): string | null {
  const regular = upcomingMeeting(api, officeId)?.date ?? null;
  const budget = agendaRows(api)
    .filter(
      (row) =>
        row.officeId === officeId &&
        row.date >= api.state.date &&
        billOf(api, row.id)?.budgetFor !== undefined &&
        billOf(api, row.id)?.status === "drafted",
    )
    .map((row) => row.date)
    .sort()[0];
  if (!budget) return regular;
  return regular && regular < budget ? regular : budget;
}

function agendaFor(api: CoreAPI, officeId: string, date: string): string[] {
  return (
    table(api, "agendaItems").rows() as unknown as {
      id: string;
      officeId: string;
      date: string;
    }[]
  )
    .filter(
      (row) =>
        row.officeId === officeId &&
        row.date <= date &&
        billOf(api, row.id)?.status === "drafted",
    )
    .map((row) => row.id)
    .sort();
}

function officeDayCalendar(
  api: CoreAPI,
  work: Readonly<ModuleCalendarWork>,
): void {
  if (work.kind === "agenda") return postAgenda(api, work);
  if (work.kind === "meeting") return closeMeeting(api, work);
  if (work.kind === "office-review") return reviewOfficeJobs(api);
}

/** Tomorrow's calendar work seats new holders in their office jobs and ends those whose term ended. */
function scheduleOfficeReview(api: CoreAPI): void {
  const date = dayOffset(api.state.date, 1);
  const calendar = api.moduleCalendar(OFFICE_DAY_MODULE_ID);
  const key = `office-review:${date}`;
  if (calendar.get(key)) return;
  calendar.schedule({
    key,
    date,
    kind: "office-review",
    source: {
      tag: "SOURCED",
      citation: "The offices engine's roster of terms changed",
      asOf: api.state.date,
    },
    sourceRecordIds: [OFFICES_MODULE_ID],
  });
}

/**
 * The agenda is posted: the bills placed for this meeting. A member the
 * player plays who stops for this meeting is held at its hour.
 */
function postAgenda(
  api: CoreAPI,
  work: Readonly<Pick<ModuleCalendarWork, "sourceRecordIds">>,
): void {
  const [officeId, date] = work.sourceRecordIds as [string, string];
  const rule = nextMeeting(api, officeId, dayOffset(date, -1));
  if (!rule) return;
  // A meeting off the body's rule is the one held to vote the budget: its
  // agenda is what was placed for that day, at the body's usual hour.
  const budgetDay = rule.date !== date;
  const agenda = budgetDay
    ? placedFor(api, officeId, date)
    : agendaFor(api, officeId, date);
  if (budgetDay && !agenda.length) return;
  const row: MeetingRow = {
    id: meetingId(officeId, date),
    officeId,
    date,
    startMinute: rule.rule.startMinute,
    minutes: rule.rule.minutes,
    agenda,
    takenUp: [],
    status: "scheduled",
    playerPresent: false,
    // No member files for it: its agenda is posted whole.
    ...(budgetDay ? { posted: true } : {}),
    citation: rule.rule.source.citation,
  };
  table(api, "meetings").put(withPledge(api, row) as unknown as ModuleRow);
  holdPlayerIfDue(api, meetingOf(api, row.id)!);
}

interface PledgeRow {
  readonly id: string;
  /** The player, marked to attend once it is posted. */
  readonly audience?: string;
  readonly with: readonly string[];
}

/** A posted meeting with the words given to come to it before it was posted, which are then spent. */
function withPledge(api: CoreAPI, row: MeetingRow): MeetingRow {
  const pledges = table(api, "pledges");
  const pledge = pledges.get(row.id) as unknown as PledgeRow | undefined;
  if (!pledge) return row;
  pledges.remove(row.id);
  const resident =
    pledge.audience !== undefined &&
    !members(api, row.officeId).some(sits(pledge.audience));
  return {
    ...row,
    ...(resident ? { audience: pledge.audience } : {}),
    with: [...new Set([...(row.with ?? []), ...pledge.with])],
  };
}

/**
 * The player says they will come to a meeting with someone (a friend's ask):
 * marked to attend it and the other written onto it, now if it is posted
 * (`attendMeeting`, `comeWith`), else when it is (`withPledge`).
 */
export function pledgeToCome(
  api: CoreAPI,
  meetingIdValue: string,
  withId: string,
): void {
  // The id says the body and the day (`meetingId`).
  const date = meetingIdValue.slice(-"YYYY-MM-DD".length);
  const officeId = meetingIdValue.slice(
    "meeting:".length,
    -":YYYY-MM-DD".length,
  );
  if (meetingId(officeId, date) !== meetingIdValue) return;
  const row = meetingOf(api, meetingIdValue);
  if (row) {
    if (meetingToAttend(api, officeId, date))
      attendMeeting(api, officeId, date, true);
    comeWith(api, meetingIdValue, withId);
    return;
  }
  const pledges = table(api, "pledges");
  const before = pledges.get(meetingIdValue) as unknown as
    PledgeRow | undefined;
  const player = playerOf(api);
  pledges.put({
    id: meetingIdValue,
    ...(player !== undefined ? { audience: player } : {}),
    with: [...new Set([...(before?.with ?? []), withId])],
  } as unknown as ModuleRow);
}

/** Whether the player's clock has reached a meeting's hour (or its day is behind them). */
function hourReached(api: CoreAPI, row: MeetingRow, player: string): boolean {
  if (row.date < api.state.date) return true;
  const frontier = playerClockFrontierV1(api.state as CoreState, player);
  return (
    !!frontier &&
    (frontier.date > row.date ||
      (frontier.date === row.date && frontier.minuteOfDay >= row.startMinute))
  );
}

/**
 * A posted meeting the player may come to as a resident: one still ahead of
 * their clock, of a body they do not sit on (a member is held by their own
 * stops). Public comment is open to anyone (`signUpToSpeak`), so nothing else
 * is asked. Says whether they have marked it.
 */
export function meetingToAttend(
  api: CoreAPI,
  officeId: string,
  date: string,
): { id: string; marked: boolean; startMinute: number } | null {
  const player = playerOf(api);
  const row = meetingOf(api, meetingId(officeId, date));
  if (
    player === undefined ||
    !row ||
    row.status !== "scheduled" ||
    actionableMeetingAgenda(api, row).length === 0 ||
    snapshotExplicitControlV1(api.state).personId !== player ||
    members(api, officeId).some(sits(player)) ||
    hourReached(api, row, player) ||
    // A meeting whose agenda is filed only on its own day has nothing to show
    // a resident at its hour: it is not offered.
    !(row.posted || filesAhead(api, officeId, date))
  )
    return null;
  return {
    id: row.id,
    marked: row.audience === player,
    startMinute: row.startMinute,
  };
}

/**
 * The body's next meeting a resident may still come to, posted or not: the
 * one the body's rule (or a budget day) sets next, of a body the player does
 * not sit on. Once its agenda is posted it is the one `meetingToAttend`
 * offers, which the player marks; before that it is the day on the body's
 * calendar, by the id the meeting will be posted under.
 */
export function meetingAhead(
  api: CoreAPI,
  officeId: string,
): { id: string; date: string; row?: MeetingRow } | null {
  const player = playerOf(api);
  const date = nextMeetingDate(api, officeId);
  if (player === undefined || !date || date < api.state.date) return null;
  if (members(api, officeId).some(sits(player))) return null;
  const id = meetingId(officeId, date);
  const row = meetingOf(api, id);
  if (!row) return date > api.state.date ? { id, date } : null;
  return meetingToAttend(api, officeId, date) ? { id, date, row } : null;
}

/** The meeting with nobody of the player's in its audience, and its hold on them gone. */
function withoutAudience(row: MeetingRow): MeetingRow {
  const next: { -readonly [K in keyof MeetingRow]: MeetingRow[K] } = {
    ...row,
    playerPresent: false,
  };
  delete next.audience;
  return next;
}

/**
 * The player marks a posted meeting to attend, or takes the mark back: marked,
 * the meeting holds their clock at its hour, and the members' filings wait on
 * its agenda as they do for a member the player plays (`holdsMemberFilings`).
 */
export function attendMeeting(
  api: CoreAPI,
  officeId: string,
  date: string,
  attend: boolean,
): MeetingRow {
  const open = meetingToAttend(api, officeId, date);
  if (!open) throw new Error("That meeting is not in session.");
  const row = meetingOf(api, open.id)!;
  const next: MeetingRow = attend
    ? { ...row, audience: playerOf(api)! }
    : withoutAudience(row);
  table(api, "meetings").put(next as unknown as ModuleRow);
  if (attend) holdPlayerIfDue(api, next);
  else releaseHeld(api, next.id);
  return meetingOf(api, next.id)!;
}

/**
 * Someone who said they would come to a posted meeting with the player is
 * written onto it (a friend's ask): the public-meeting record names them.
 */
export function comeWith(
  api: CoreAPI,
  meetingIdValue: string,
  personId: string,
): MeetingRow | undefined {
  const row = meetingOf(api, meetingIdValue);
  if (!row || row.status === "adjourned") return undefined;
  if (row.with?.includes(personId)) return row;
  const next: MeetingRow = { ...row, with: [...(row.with ?? []), personId] };
  table(api, "meetings").put(next as unknown as ModuleRow);
  return next;
}

/**
 * A resident leaves the meeting they came to: the clock goes on and nothing
 * is voted for their leaving. What they said stays on the record and is heard
 * when the body takes the item up, at the meeting's close.
 */
export function leaveMeeting(api: CoreAPI, meetingIdValue: string): void {
  const row = meetingOf(api, meetingIdValue);
  if (!row || row.audience === undefined || !row.playerPresent)
    throw new Error("That meeting is not in session.");
  table(api, "meetings").put(withoutAudience(row) as unknown as ModuleRow);
  // That they came is on the record with what they said there.
  keepAct(api, {
    personId: row.audience,
    kind: "attend",
    how: "did",
    recordId: row.id,
    position: null,
    // Whether any items were before the body when they came ("0" keeps office.ts's empty-meeting check).
    detail: row.agenda.length > 0 ? "attend:items" : "0",
  });
  releaseHeld(api, row.id);
}

/**
 * Whether the player is held at a meeting, decided again each time its
 * agenda changes (posted, a member's filing placed, the player's own bill
 * placed): a member the player plays and holds the clock with is held at
 * its hour when they stop for every meeting, for a vote on their own bill,
 * or for a vote their seat could decide. The stop is registered the first
 * time the test holds and never twice for one meeting.
 */
function holdPlayerIfDue(api: CoreAPI, row: MeetingRow): void {
  if (row.status !== "scheduled" || row.date < api.state.date) return;
  if (actionableMeetingAgenda(api, row).length === 0) {
    releaseHeld(api, row.id);
    return;
  }
  const player = playerOf(api);
  if (player !== undefined && members(api, row.officeId).some(sits(player)))
    // The floor speaks the day the agenda is posted, so a member the player
    // plays hears it on the morning of the meeting, before the roll (the
    // same record the state and federal floor day holds the evening before).
    for (const billId of row.agenda) holdFloorDebate(api, billId, row.officeId);
  const held = tokens.get(api.state) ?? new Map<string, ModuleStopTokenV1>();
  if (held.has(row.id)) return;
  if (player === undefined) return;
  const body = members(api, row.officeId);
  const seated = body.some(sits(player));
  // Someone with no seat is held only at a meeting they marked to attend, or
  // one that takes up a bill they had a member carry (a mayor's own bill).
  const brought = row.agenda.some(
    (id) => billOf(api, id)?.requestedBy === player,
  );
  if (!seated && row.audience !== player && !brought) return;
  if (snapshotExplicitControlV1(api.state).personId !== player) return;
  const stops = stopsOf(api, player);
  const hasVote = row.agenda.some(
    (id) => !row.takenUp.includes(id) && billOf(api, id)?.status === "drafted",
  );
  const ownBill = row.agenda.some(
    (id) => billOf(api, id)?.sponsorId === player,
  );
  // A seat could decide a vote of a body this small (the seat count is the
  // body's own record); how the others lean is not read here, since the
  // player would learn the count from it.
  // stopgapId: SG-OFFICE-deciding-seats
  const deciding =
    hasVote && body.length <= officeDayParameter("decidingSeats");
  const present =
    !seated ||
    (hasVote && stops["every-meeting"] === true) ||
    (ownBill && hasVote && stops["own-bill-vote"] === true) ||
    (deciding && stops["deciding-vote"] === true);
  if (!present) return;
  // A meeting whose hour the player's clock has passed can no longer hold
  // them (a filing on its own day comes after the clock left that day).
  const frontier = playerClockFrontierV1(api.state as CoreState, player);
  if (
    frontier &&
    (frontier.date > row.date ||
      (frontier.date === row.date && frontier.minuteOfDay > row.startMinute))
  )
    return;
  const rule = nextMeeting(api, row.officeId, dayOffset(row.date, -1));
  const source = rule?.rule.source ?? {
    tag: "SOURCED" as const,
    citation: row.citation,
    asOf: api.state.date,
  };
  table(api, "meetings").put({
    ...row,
    ...(seated ? {} : { audience: player }),
    playerPresent: true,
  } as unknown as ModuleRow);
  const token = api.moduleCalendar(OFFICE_DAY_MODULE_ID).registerStop({
    recordId: row.id,
    controlledPersonId: player,
    at: { date: makeIsoDate(row.date), minuteOfDay: row.startMinute },
    kind: "interrupt",
    reasonKey: "office-day.meeting",
    source,
    hold: true,
  });
  held.set(row.id, token);
  tokens.set(api.state, held);
}

/**
 * The meeting's day closes: whatever the player did not take up sits now,
 * each member (the character too) voting their own position, and the next
 * meeting goes on the calendar.
 */
function closeMeeting(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  const [officeId, date] = work.sourceRecordIds as [string, string];
  scheduleMeeting(api, officeId, date);
  const row = meetingOf(api, meetingId(officeId, date));
  if (!row || row.status === "adjourned") return;
  earlierMeetingsVote(api, row);
  voteLeft(api, row);
}

/** Every item the meeting has not taken up is voted, each member their own position, and it adjourns. */
function voteLeft(api: CoreAPI, row: MeetingRow): void {
  const left = row.agenda.filter((id) => !row.takenUp.includes(id));
  for (const billId of left) voteItem(api, billId);
  finish(api, { ...row, takenUp: [...row.takenUp, ...left] });
}

/** Of two meetings the same day, the one whose hour comes first (then by id). */
const meetsFirst = (a: MeetingRow, b: MeetingRow) =>
  a.startMinute - b.startMinute || a.id.localeCompare(b.id);

/**
 * Before a body votes at its meeting, every other body's meeting of the same
 * day whose hour comes first has voted. A law one body passes that day stands
 * when the next weighs its own, in the same order whether the player's clock
 * is held at one of the meetings or at none. A meeting the player is still at
 * waits for them, and one whose members have yet to file waits for its filing.
 */
function earlierMeetingsVote(api: CoreAPI, row: MeetingRow): void {
  const earlier = (
    table(api, "meetings").query("byDate", [
      row.date,
    ]) as unknown as MeetingRow[]
  )
    .filter(
      (other) =>
        other.status !== "adjourned" &&
        !other.playerPresent &&
        meetsFirst(other, row) < 0 &&
        !filingsOwed(api, other.officeId, other.date),
    )
    .sort(meetsFirst);
  for (const other of earlier) voteLeft(api, meetingOf(api, other.id)!);
}

function finish(api: CoreAPI, row: MeetingRow): void {
  const done: MeetingRow = { ...row, status: "adjourned" };
  table(api, "meetings").put(done as unknown as ModuleRow);
  api.emit({
    id: `meeting-held:${row.id}`,
    date: api.state.date,
    kind: "public-meeting",
    personIds: [
      ...members(api, row.officeId).flatMap((m) =>
        m.personId ? [m.personId] : [],
      ),
      ...(row.with ?? []),
    ],
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: "SOURCED",
      citation: `Regular meeting of ${row.officeId}`,
      asOf: api.state.date,
    },
    publicRecord: true,
    facts: {
      meetingId: row.id,
      officeId: row.officeId,
      items: String(row.takenUp.length),
      playerPresent: String(row.playerPresent),
      // Who came with the player's word to come (a friend's ask).
      ...(row.with?.length ? { with: row.with.join(",") } : {}),
      // A sitting that runs past the hour a town body meets in the evening
      // keeps its members from home that evening.
      evening: String(
        row.startMinute + row.minutes >
          officeDayParameter("eveningMeetingMinute"),
      ),
    },
  });
}

export function meetingOf(api: CoreAPI, id: string): MeetingRow | undefined {
  return table(api, "meetings").get(id) as unknown as MeetingRow | undefined;
}

/** The meetings a body has held or will hold today, newest first. */
export function meetingsOf(api: CoreAPI, officeId: string): MeetingRow[] {
  return (
    table(api, "meetings").query("byOffice", [
      officeId,
    ]) as unknown as MeetingRow[]
  )
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The meeting holding the player's clock, if any: of two the same day, the one whose hour comes first. */
export function meetingInProgress(api: CoreAPI): MeetingRow | undefined {
  return (table(api, "meetings").rows() as unknown as MeetingRow[])
    .filter(
      (row) =>
        row.playerPresent &&
        row.status !== "adjourned" &&
        row.date === api.state.date,
    )
    .sort(
      (a, b) => a.startMinute - b.startMinute || a.id.localeCompare(b.id),
    )[0];
}

/**
 * The player takes up the next item: they vote it, or leave it to the
 * character ("own"). Public comment comes first, then every member's vote.
 */
export function takeUpItem(
  api: CoreAPI,
  meetingIdValue: string,
  billId: string,
  vote: "yes" | "no" | "abstain" | "own",
): BillRow {
  const row = meetingOf(api, meetingIdValue);
  if (
    !row ||
    row.status === "adjourned" ||
    !row.playerPresent ||
    // Someone who came to watch and speak takes nothing up.
    row.audience !== undefined ||
    row.date !== api.state.date
  )
    throw new Error("That meeting is not in session.");
  if (!row.agenda.includes(billId) || row.takenUp.includes(billId))
    throw new Error("That item is not waiting on this agenda.");
  const player = playerOf(api)!;
  earlierMeetingsVote(api, row);
  if (vote !== "own") {
    castMemberVote(api, billId, player, vote);
    keepAct(api, {
      personId: player,
      kind: "vote",
      how: "did",
      recordId: billId,
      position: null,
      detail: vote,
    });
  }
  // Left to the character: the member's own position casts the vote, by the
  // rule every member's vote follows (`ownVote`).
  const bill =
    vote === "own"
      ? leavingToCharacter(api, [billId], () => voteItem(api, billId))
      : voteItem(api, billId);
  table(api, "meetings").put({
    ...row,
    status: "in-session",
    takenUp: [...row.takenUp, billId],
  } as unknown as ModuleRow);
  return bill;
}

/**
 * The player speaks on an item before it is taken up, for or against; every
 * member hears it at the vote, as they hear public comment (the meetings
 * engine).
 */
export function speakOnItem(
  api: CoreAPI,
  meetingIdValue: string,
  billId: string,
  position: 1 | -1,
): void {
  const row = meetingOf(api, meetingIdValue);
  if (
    !row ||
    row.status === "adjourned" ||
    !row.playerPresent ||
    row.date !== api.state.date ||
    !row.agenda.includes(billId) ||
    row.takenUp.includes(billId)
  )
    throw new Error("That item is not waiting on this agenda.");
  const player = playerOf(api)!;
  const remark = signUpToSpeak(api, { billId, personId: player, position });
  keepAct(api, {
    personId: player,
    kind: "speak",
    how: "did",
    recordId: remark.id,
    position,
    detail: position > 0 ? "for" : "against",
  });
}

/**
 * The chair adjourns: each item left is voted on the position the player has
 * stated on it, and abstained where they have stated none (owner, Nov 13:
 * "Cast my position, else abstain"); the clock moves on. Every other member
 * votes their own position.
 */
export function adjourn(api: CoreAPI, meetingIdValue: string): MeetingRow {
  const row = meetingOf(api, meetingIdValue);
  // The player in the audience cannot adjourn the body; they leave (`leaveMeeting`).
  if (
    !row ||
    row.status === "adjourned" ||
    (row.playerPresent && row.audience !== undefined)
  )
    throw new Error("That meeting is not in session.");
  // A meeting set with under a day's notice has no filings yet at its hour
  // (its members file on the day): the chair cannot close it before them. The
  // clock goes on, and the meeting votes at its close like any other, in the
  // day's one order.
  if (filingsOwed(api, row.officeId, row.date)) {
    table(api, "meetings").put({
      ...row,
      playerPresent: false,
    } as unknown as ModuleRow);
    releaseHeld(api, row.id);
    return meetingOf(api, row.id)!;
  }
  const left = row.agenda.filter((id) => !row.takenUp.includes(id));
  earlierMeetingsVote(api, row);
  for (const billId of left) {
    castStatedOrAbstain(api, billId);
    voteItem(api, billId);
  }
  // The player who sat through it as a member gave it the evening
  // (office-hours-never-fill-an-officials-day).
  if (row.playerPresent && row.audience === undefined)
    chargeOfficeHours(
      api,
      playerOf(api)!,
      campaignParameter("sittingHours"),
      row.id,
    );
  finish(api, { ...row, takenUp: [...row.takenUp, ...left] });
  releaseHeld(api, row.id);
  return meetingOf(api, row.id)!;
}

/**
 * What the player has said about an item at this meeting: the side they spoke
 * on (public comment), or yes on an ordinance they sponsored. Null where they
 * have said nothing, which Adjourn does not read from the character's views.
 */
function statedPosition(
  api: CoreAPI,
  billId: string,
  player: string,
): number | null {
  const bill = billOf(api, billId);
  const spoke = remarksOn(api, billId).find((r) => r.personId === player);
  if (spoke && spoke.position !== 0) return spoke.position;
  return bill.sponsorId === player ? 1 : null;
}

/** Adjourn's cast for the player on one open item: their stated side, else an abstention. */
function castStatedOrAbstain(api: CoreAPI, billId: string): void {
  const player = playerOf(api);
  const bill = billOf(api, billId);
  if (
    !player ||
    bill.status !== "drafted" ||
    !chambersOf(api, bill).some((chamber) =>
      members(api, chamber).some(sits(player)),
    ) ||
    memberChoiceOn(api, billId, player)
  )
    return;
  const position = statedPosition(api, billId, player);
  const vote = position === null ? "abstain" : position > 0 ? "yes" : "no";
  castMemberVote(api, billId, player, vote);
  keepAct(api, {
    personId: player,
    kind: "vote",
    how: "adjourned",
    recordId: billId,
    position,
    detail: vote,
  });
}

// ---- The character's own choices ---------------------------------------

/**
 * A bill comes to its vote at the meeting: the player's seat is settled by
 * `ownVote` as the vote is counted (their press, an abstention at a stop they
 * left unanswered, or absent where their stop was off).
 */
function voteItem(api: CoreAPI, billId: string): BillRow {
  const bill = billOf(api, billId);
  // The year's budget is adopted at the meeting by the one budget vote, which
  // reads each member's cast vote: the player's seat is settled here, by the
  // same rule as any item.
  if (bill?.budgetFor) {
    if (bill.status === "drafted") ownVote(api, billId);
    return voteBudgetAtMeeting(api, billId);
  }
  return voteAtMeeting(api, billId);
}

/** The items the player, at a held meeting, has left to the character while their votes are held. */
const leftToCharacter = new WeakMap<object, Set<string>>();
function leavingToCharacter<T>(
  api: CoreAPI,
  billIds: readonly string[],
  vote: () => T,
): T {
  const left = leftToCharacter.get(api.state) ?? new Set<string>();
  leftToCharacter.set(api.state, left);
  for (const id of billIds) left.add(id);
  try {
    return vote();
  } finally {
    for (const id of billIds) left.delete(id);
  }
}

/** The acts "Decide for me" leaves to the character, by the player's own press. */
const PRESSED: ReadonlySet<string> = new Set(["vote", "sign", "veto"]);

/** The switch an act is under, where it isn't the act's own name. */
const ACT_STOP: Readonly<Record<string, StopKind>> = {
  "floor-session": "state-floor-vote",
  "interim-committee": "committee",
  case: "office-hours",
  nominate: "nomination",
};

/** Whether the player left this act to their character: that stop is off, or they pressed for it. Only then is it told as decided for them. */
const leftByPlayer = (api: CoreAPI, personId: string, kind: string): boolean =>
  PRESSED.has(kind) || stopsOf(api, personId)[ACT_STOP[kind] ?? kind] === false;

function keepAct(
  api: CoreAPI,
  act: Omit<OfficeActRow, "id" | "date">,
  date: string = api.state.date,
): void {
  const row: OfficeActRow = {
    ...act,
    how:
      act.how === "own-choice" &&
      act.personId === playerOf(api) &&
      !leftByPlayer(api, act.personId, act.kind)
        ? "staff"
        : act.how,
    id: `office-act:${act.kind}:${act.recordId}:${act.personId}`,
    date,
  };
  table(api, "acts").put(row as unknown as ModuleRow);
}

/**
 * Before any vote of a body the player sits on (owner's card, Nov 14, 2026,
 * 02:03Z: "Stop me at every vote"): nothing is cast in the player's name
 * unless they pressed for it. "Decide for me" at a held meeting casts the
 * member's own position; a player stopped for the vote who says nothing
 * abstains (the roll call's rule for a player with no cast vote); a player
 * whose stop for it was off was not there, and the roll records them absent.
 * The hook runs at the vote itself (committee-day.json keeps it off a
 * committee's day), so the floor is never voted a week early.
 */
function ownVote(api: CoreAPI, billId: string): void {
  const player = playerOf(api);
  if (!player || !api.state.modules.has(OFFICE_DAY_MODULE_ID)) return;
  const bill = billOf(api, billId);
  // A member of either chamber votes on a bill that crosses both: a senator
  // the player controls votes a House bill when it reaches the Senate.
  if (
    !bill ||
    !chambersOf(api, bill).some((chamber) =>
      members(api, chamber).some(sits(player)),
    )
  )
    return;
  // The stop for this vote, if one held the player, is spent once the vote is counted.
  const stopped = table(api, "voteStops").get(`${billId}|${player}`);
  if (stopped) table(api, "voteStops").remove(`${billId}|${player}`);
  const chosen = memberChoiceOn(api, billId, player);
  if (chosen) return;
  // The player pressed "Decide for me" at the meeting: their member's own position.
  if (leftToCharacter.get(api.state)?.has(billId)) {
    const { position, vote } = castOwnPositionVote(api, billId, player);
    keepAct(api, {
      personId: player,
      kind: "vote",
      how: "own-choice",
      recordId: billId,
      position,
      detail: vote,
    });
    return;
  }
  const placedFor = table(api, "agendaItems").get(billId) as unknown as
    { date: string } | undefined;
  // Placed for a later meeting, the seat votes on that meeting's day.
  if (placedFor && placedFor.date > api.state.date) return;
  // Held at the meeting, or stopped for the floor vote: the vote is theirs to
  // cast, and unanswered the roll call has them abstain.
  if (
    (placedFor &&
      meetingOf(api, meetingId(bill.bodyOfficeId, placedFor.date))
        ?.playerPresent) ||
    stopped
  )
    return;
  castMemberVote(api, billId, player, "absent");
  keepAct(api, {
    personId: player,
    kind: "vote",
    how: "absent",
    recordId: billId,
    position: null,
    detail: "stop-off",
  });
}

/**
 * Every town and county body files its members' ordinances the day before
 * the meeting, and they wait on its agenda for the meeting to vote them:
 * the agenda is posted ahead, so the town hears of an item before the vote
 * whether or not the player is in the room, and a meeting the player sits at
 * or watches decides as one nobody watches (one path). Only a meeting with
 * under a day's notice, the first after a world begins among them, files on
 * its own day.
 */
function holdsMemberFilings(api: CoreAPI): boolean {
  return api.state.modules.has(OFFICE_DAY_MODULE_ID);
}

/**
 * A government's budget goes on its body's agenda for the day it is voted, the
 * fiscal year's first day (budgets.ts), for every body alike: the regular
 * meeting that day takes it with its other items, and a body with no regular
 * meeting that day meets that day at its usual hour to vote it. A legislature,
 * Congress or a body with no
 * meeting rule votes it from the budgets calendar.
 */
function placeBudgetVote(api: CoreAPI, billId: string, date: string): void {
  if (!api.state.modules.has(OFFICE_DAY_MODULE_ID)) return;
  const bill = billOf(api, billId);
  if (!bill || date <= api.state.date) return;
  const officeId = bill.bodyOfficeId;
  // A legislature or Congress sits on its session calendar, not at meetings.
  const level = bodyReach(api, officeId);
  if (level === "state" || level === "federal") return;
  const rule = nextMeeting(api, officeId, dayOffset(date, -1));
  if (!rule) return;
  table(api, "agendaItems").put({
    id: billId,
    officeId,
    date,
  } as unknown as ModuleRow);
  const id = meetingId(officeId, date);
  const row = meetingOf(api, id);
  if (row) {
    if (row.status !== "scheduled") return;
    const placed: MeetingRow = {
      ...row,
      agenda: [...new Set([...row.agenda, billId])],
    };
    table(api, "meetings").put(placed as unknown as ModuleRow);
    holdPlayerIfDue(api, placed);
    return;
  }
  // The regular meeting that day posts its agenda on its notice day and takes the budget then.
  if (rule.date === date) return;
  const calendar = api.moduleCalendar(OFFICE_DAY_MODULE_ID);
  if (calendar.get(id)) return;
  // A body with no regular meeting that day meets then, like any meeting:
  // its agenda posted on the notice day (`postAgenda`), the player held at
  // its hour, and the day's close votes what is left (`closeMeeting`).
  // stopgapId: SG-OFFICE-budget-meeting-on-the-year-start
  const work = {
    source: rule.rule.source,
    sourceRecordIds: [officeId, date],
  };
  const notice = dayOffset(date, -officeDayParameter("agendaNoticeDays"));
  if (notice <= api.state.date) postAgenda(api, work);
  else
    calendar.schedule({
      ...work,
      key: `agenda:${id}`,
      date: notice,
      kind: "agenda",
    });
  calendar.schedule({ ...work, key: id, date, kind: "meeting" });
}

/**
 * Whether the budget's meeting votes it: it is on the agenda of a meeting
 * today that is still sitting, or that meeting has already voted it.
 */
function votesBudgetToday(api: CoreAPI, billId: string): boolean {
  const placed = table(api, "agendaItems").get(billId) as unknown as
    { officeId: string; date: string } | undefined;
  if (!placed || placed.date !== api.state.date) return false;
  const row = meetingOf(api, meetingId(placed.officeId, placed.date));
  if (!row || !row.agenda.includes(billId)) return false;
  return (
    row.status !== "adjourned" || billOf(api, billId)?.status !== "drafted"
  );
}

/** Ordinances members filed for a meeting go on its agenda; with no meeting row they are voted now. */
function placeFiled(
  api: CoreAPI,
  officeId: string,
  date: string,
  filed: readonly string[],
): void {
  let billIds = filed;
  // Filed on the meeting's own day (a meeting with under a day's notice, the
  // first after a world begins among them): the filings come after its hour,
  // when nobody, the player included, could be told of them, so they wait for
  // the next meeting whose agenda is not yet posted, like any late item. A
  // filing the body may not act on (blocked) is never voted, and stays where
  // it was filed.
  if (date <= api.state.date && nextMeeting(api, officeId, date)) {
    const waits = (id: string) => billOf(api, id)?.status === "drafted";
    for (const billId of billIds) if (waits(billId)) placeOnAgenda(api, billId);
    billIds = billIds.filter((id) => !waits(id));
    if (!billIds.length) return;
  }
  const row = meetingOf(api, meetingId(officeId, date));
  if (!row || row.status === "adjourned") {
    for (const billId of billIds) voteItem(api, billId);
    return;
  }
  for (const billId of billIds)
    table(api, "agendaItems").put({
      id: billId,
      officeId,
      date,
    } as unknown as ModuleRow);
  const placed: MeetingRow = {
    ...row,
    posted: true,
    // In filing order, as an unheld meeting takes them.
    agenda: [...new Set([...row.agenda, ...billIds])],
  };
  table(api, "meetings").put(placed as unknown as ModuleRow);
  holdPlayerIfDue(api, placed);
}
function committeeWaitsOnPlayer(api: CoreAPI, bill: BillRow): boolean {
  // Only the player's own body can wait: one indexed read of the player's
  // seats answers false for every other body before any agenda is read.
  const player = playerOf(api);
  if (!player || !officeHost.officesOf(api, player).includes(bill.bodyOfficeId))
    return false;
  const placed = table(api, "agendaItems").get(bill.id) as unknown as
    { date: string } | undefined;
  return (
    !!placed && placed.date > api.state.date && playerSitsOnCommittee(api, bill)
  );
}
// The floor's agenda for a date includes what a town body's meeting that day
// takes up (the evening-before ask reads it).
function townMeetingAgenda(api: CoreAPI, date: string): readonly string[] {
  return (
    // A world without the office day has no town meetings to read.
    !api.state.modules.has(OFFICE_DAY_MODULE_ID)
      ? []
      : (table(api, "meetings").rows() as unknown as MeetingRow[])
          .filter((row) => row.date === date && row.status !== "adjourned")
          .flatMap((row) => agendaFor(api, row.officeId, date))
  );
}

const sits = (personId: string) => (term: TermRow) =>
  term.personId === personId || memberKey(term) === personId;

/**
 * A bill reaches the player's desk: the desk stops them the next morning. A
 * player who switched the desk stop off, or does not hold the clock, finds it
 * waiting; nothing signs or vetoes it for them, and at the deadline their
 * office's law sets it becomes law unsigned (the legislature engine).
 */
function deskArrived(api: CoreAPI, action: DeskAction): void {
  if (!api.state.modules.has(OFFICE_DAY_MODULE_ID)) return;
  const player = playerOf(api);
  if (action.status !== "awaiting" || action.executiveId !== player) return;
  const date = dayOffset(api.state.date, 1);
  if (
    !stopsOf(api, player).desk ||
    snapshotExplicitControlV1(api.state).personId !== player
  )
    return;
  const token = api.moduleCalendar(OFFICE_DAY_MODULE_ID).registerStop({
    recordId: deskStopId(action.bill.id),
    controlledPersonId: player,
    at: {
      date: makeIsoDate(date),
      minuteOfDay: officeDayParameter("deskMinute"),
    },
    kind: "interrupt",
    reasonKey: "office-day.desk",
    source: {
      tag: "SOURCED",
      citation: `${action.bill.number} passed and is on the desk until ${action.signBy ?? "its deadline"}`,
      asOf: api.state.date,
    },
    hold: true,
  });
  const held = tokens.get(api.state) ?? new Map<string, ModuleStopTokenV1>();
  held.set(deskStopId(action.bill.id), token);
  tokens.set(api.state, held);
}

/**
 * "Decide for me" pressed at the desk: the character signs or vetoes by the
 * legislature engine's own executive lean, its position and temperament,
 * scaled by how settled the law is. Never run without the player's press.
 */
function deskOwnChoice(api: CoreAPI, billId: string): void {
  const bill = billOf(api, billId);
  const player = playerOf(api);
  if (!player || bill?.status !== "awaiting-signature") return;
  const { lean } = executiveLean(api, billId, player);
  const sign = lean >= 0;
  keepAct(api, {
    personId: player,
    kind: sign ? "sign" : "veto",
    how: "own-choice",
    recordId: billId,
    position: lean,
    detail: sign ? "sign:yes" : "veto:yes",
  });
  executiveDecision(api, billId, sign);
}

/**
 * The player signs or vetoes a bill on their desk themselves. A veto carries
 * the reason they gave, one of the reasons the record supports
 * (`vetoReasons`; "none" when they gave none), kept on the act for the
 * sponsor to bring up (Words lead, desk ruling 5), and it cools the tie
 * between the sponsor and the player as a refused ask on a bill does
 * (`whipAnswerCloseness`).
 */
export function decideDesk(
  api: CoreAPI,
  billId: string,
  sign: boolean,
  reasonKey: VetoReason["key"] = "none",
): BillRow {
  const player = playerOf(api);
  const bill = billOf(api, billId);
  if (!player || bill?.status !== "awaiting-signature")
    throw new Error("No bill is waiting on your desk.");
  const reason = sign
    ? undefined
    : vetoReasons(api, billId, player).find((row) => row.key === reasonKey);
  if (!sign && !reason)
    throw new Error(`The record gives no reason "${reasonKey}" to veto it.`);
  let cooled: number | undefined;
  if (
    !sign &&
    bill.sponsorId !== player &&
    api.state.people.get(bill.sponsorId)?.alive
  ) {
    const before = closenessBetween(api.state, player, bill.sponsorId);
    const step = -vetoCloseness();
    const why = { cause: "veto", sourceId: billId, apart: true };
    api.relationship(bill.sponsorId, player, "contact", step, undefined, why);
    api.relationship(player, bill.sponsorId, "contact", step, undefined, why);
    cooled = before - closenessBetween(api.state, player, bill.sponsorId);
  }
  keepAct(api, {
    personId: player,
    kind: sign ? "sign" : "veto",
    how: "did",
    recordId: billId,
    position: null,
    detail: sign ? "sign:yes" : "veto:yes",
    ...(reason
      ? { reason: reason.key, reasonRecordIds: [...reason.recordIds] }
      : {}),
    ...(cooled !== undefined ? { cooled } : {}),
  });
  const decided = executiveDecision(api, billId, sign);
  releaseHeld(api, deskStopId(billId));
  return decided;
}

/** How far a veto moves the tie between the executive and the sponsor (the whip-answer step, `whipAnswerCloseness`), for what a reply gives back. */
export function vetoCloseness(): number {
  return federalParameter("whipAnswerCloseness");
}

/** The reasons the record supports for the player to give with a veto of a bill on their desk (`vetoReasons`). */
export function deskVetoReasons(
  api: CoreAPI,
  billId: string,
): readonly VetoReason[] {
  const player = playerOf(api);
  return player ? vetoReasons(api, billId, player) : [];
}

/** The governor strikes appropriation items under the place's law and lets the body weigh overrides. */
export function decideDeskItems(
  api: CoreAPI,
  billId: string,
  itemIndices: readonly (number | ItemVetoSelection)[],
): BillRow {
  const player = playerOf(api);
  if (!player) throw new Error("No officeholder is controlled.");
  const decided = executiveItemVeto(api, billId, player, itemIndices);
  keepAct(api, {
    personId: player,
    kind: "item-veto",
    how: "did",
    recordId: billId,
    position: null,
    detail: "item-veto:yes",
  });
  releaseHeld(api, deskStopId(billId));
  return decided;
}

/** The player leaves a bill on the desk to the character, who decides it now. */
export function leaveDeskToCharacter(api: CoreAPI, billId: string): BillRow {
  if (billOf(api, billId)?.status !== "awaiting-signature")
    throw new Error("No bill is waiting on your desk.");
  deskOwnChoice(api, billId);
  releaseHeld(api, deskStopId(billId));
  return billOf(api, billId);
}

/**
 * Bills on the player's desk now: each one waits for them whether or not the
 * desk stop holds them (`heldOnly`: only those holding the clock).
 */
export function deskWaiting(api: CoreAPI, heldOnly = false): BillRow[] {
  const player = playerOf(api);
  if (player === undefined) return [];
  return (allBills(api) as unknown as (BillRow & { signBy?: string })[]).filter(
    (b) => {
      if (b.status !== "awaiting-signature") return false;
      if (tokens.get(api.state)?.has(deskStopId(b.id))) return true;
      if (heldOnly) return false;
      const term = executiveOf(api, b.bodyOfficeId).term;
      return !!term && sits(player)(term);
    },
  );
}

const deskStopId = (billId: string) => `desk:${billId}`;

/**
 * Hold the player's clock at a moment of a level's own (a session day's
 * floor vote, a hearing): the stop holds until `releaseHold`. Only for the
 * person the player controls; returns false when no one is controlled.
 */
export function holdPlayerAt(
  api: CoreAPI,
  input: {
    readonly recordId: string;
    readonly date: string;
    readonly minuteOfDay: number;
    readonly reasonKey: string;
    readonly source: Source;
    /** The bill whose vote of the player's seat this stop is for. */
    readonly voteOn?: string;
  },
): boolean {
  const player = snapshotExplicitControlV1(api.state).personId;
  if (!player) return false;
  if (input.voteOn)
    table(api, "voteStops").put({
      id: `${input.voteOn}|${player}`,
      date: input.date,
    } as unknown as ModuleRow);
  const token = api.moduleCalendar(OFFICE_DAY_MODULE_ID).registerStop({
    recordId: input.recordId,
    controlledPersonId: player,
    at: { date: makeIsoDate(input.date), minuteOfDay: input.minuteOfDay },
    kind: "interrupt",
    reasonKey: input.reasonKey,
    source: input.source,
    hold: true,
  });
  const held = tokens.get(api.state) ?? new Map<string, ModuleStopTokenV1>();
  held.set(input.recordId, token);
  tokens.set(api.state, held);
  return true;
}

// ---- The duties of a local office ---------------------------------------

const DUTY_STOP = "duty-stop:";
const dutyStopId = (duty: Duty) => `${DUTY_STOP}${duty.id}:${duty.date}`;

/** The minute of its day a duty stops the player: the end of their own job's last shift, or the office's morning hour. */
const dutyMinute = (api: CoreAPI, personId: string, date: string): number =>
  Math.max(officeDayParameter("dutyMinute"), workEndsOn(api, personId, date));

/** Office hours stop the player only when someone's case waits on their answer. */
const hasSomethingToDecide = (api: CoreAPI, duty: Duty): boolean =>
  duty.kind !== "office-hours" ||
  casesFor(api, duty.personId).some((row) => row.status === "open");

/**
 * Stop the player for the duty their plan puts on a day (their first open day
 * by default), where its kind is one they want to be stopped for, with that day
 * and the next settled as the plan has them. Run the
 * evening before, when they take their character up and when they change what
 * stops them; the stops set before are set again from the plan as it stands.
 */
export function holdDuties(api: CoreAPI, on?: string): void {
  const player = snapshotExplicitControlV1(api.state).personId;
  if (!player || !api.state.people.get(player)?.alive) return;
  const date = on ?? firstOpenDay(api, player);
  settleDays(api, officeHost, player, date);
  const held = tokens.get(api.state) ?? new Map<string, ModuleStopTokenV1>();
  tokens.set(api.state, held);
  for (const id of [...held.keys()])
    if (id.startsWith(DUTY_STOP)) releaseDutyStop(api, player, id);
  const duties = dutiesAhead(api, officeHost, player, date).filter(
    (duty) => duty.date === date,
  );
  if (!duties.length) return;
  const stops = stopsOf(api, player);
  const minuteOfDay = dutyMinute(api, player, date);
  const frontier = playerClockFrontierV1(api.state as CoreState, player);
  if (frontier?.date === date && frontier.minuteOfDay > minuteOfDay) return;
  for (const duty of duties)
    if (stops[duty.kind] && hasSomethingToDecide(api, duty))
      held.set(
        dutyStopId(duty),
        api.moduleCalendar(OFFICE_DAY_MODULE_ID).registerStop({
          recordId: dutyStopId(duty),
          controlledPersonId: player,
          at: { date: makeIsoDate(date), minuteOfDay },
          kind: "interrupt",
          reasonKey: "office-day.duty",
          source: {
            tag: "ESTIMATED",
            citation: "office-day/parameters.json: dutyMinute",
            asOf: api.state.date,
            estimatedFrom: "The office day's morning hour, after any shift.",
          },
          // The player may go on without answering: the day's close puts the duty off.
          hold: false,
        }),
      );
}

/** The duties that have stopped the player now and wait for their answer. */
export function dutiesWaiting(api: CoreAPI, personId: string): Duty[] {
  const frontier = playerClockFrontierV1(api.state as CoreState, personId);
  const { date } = api.state;
  if (
    frontier?.date !== date ||
    frontier.minuteOfDay < dutyMinute(api, personId, date)
  )
    return [];
  return dutiesAhead(api, officeHost, personId, date).filter(
    (duty) => duty.date === date && officeHost.held(api, duty),
  );
}

/** The player has answered a duty that stopped them. */
export function answerDuty(api: CoreAPI, duty: Duty): void {
  releaseDutyStop(api, duty.personId, dutyStopId(duty));
}

/** End one duty's stop; one the clock has gone past is closed already. */
function releaseDutyStop(api: CoreAPI, personId: string, id: string): void {
  const at = playerClockFrontierV1(api.state as CoreState, personId);
  const [date] = id.split(":").slice(-1) as [string];
  const minuteOfDay = dutyMinute(api, personId, date);
  const passed =
    !!at &&
    (at.date > date ||
      (at.date === date &&
        (at.minuteOfDay > minuteOfDay ||
          (at.minuteOfDay === minuteOfDay &&
            !earliestModuleStopsV1(api.state as CoreState, {
              controlledPersonId: personId,
              from: at,
              through: at,
            }).some((row) => row.recordId === id)))));
  if (passed) tokens.get(api.state)!.delete(id);
  else releaseHeld(api, id);
}

/** Release a hold set by `holdPlayerAt`. */
export function releaseHold(api: CoreAPI, recordId: string): void {
  releaseHeld(api, recordId);
}

function releaseHeld(api: CoreAPI, recordId: string): void {
  const token = tokens.get(api.state)?.get(recordId);
  if (!token) return;
  api.moduleCalendar(OFFICE_DAY_MODULE_ID).releaseStop(token);
  tokens.get(api.state)!.delete(recordId);
}

/** The acts of office a person took, by the player or on their own. */
export function officeActsOf(api: CoreAPI, personId: string): OfficeActRow[] {
  return table(api, "acts").query("byPerson", [
    personId,
  ]) as unknown as OfficeActRow[];
}

// The stop's token is kept per core so a meeting can release its own hold.
const tokens = new WeakMap<object, Map<string, ModuleStopTokenV1>>();

// ---- The office is a job -----------------------------------------------

/** A local seat held as a job: its hours, its pay and who pays it. */
export interface OfficeJobRow {
  /** The term's id: one job per holder per term. */
  readonly id: string;
  readonly personId: string;
  readonly officeId: string;
  readonly seatId: string;
  readonly title: string;
  readonly annualMinor: number;
  readonly weeklyHours: number;
  readonly fullTime: boolean;
  /** The town's or county's treasury. */
  readonly payerId: string;
  /** The payroll job, for a full-time seat; a part-time holder keeps their own job. */
  readonly jobId: string | null;
  /** Paid for every day before this one (a part-time seat's stipend). */
  readonly paidFrom: string;
  readonly endedOn: string | null;
  readonly citation: string;
  /** Stipend earned that the treasury could not cover yet; paid first on the next payday it can. */
  readonly owedMinor?: number;
  /** The last stipend paid, for the record. */
  readonly lastPaid?: { readonly on: string; readonly amountMinor: number };
}

const COUNTY_KINDS = new Set(["county-board", "county-executive"]);

/**
 * The pay ordinance the town or county has in force for a local seat on a
 * date, by the seat's pay row; none before a body enacts one, when the seat
 * is paid its band's opening estimate.
 * stopgapId: SG-LAWS-local-seat-pay-opening-band
 */
function enactedSeatPay(
  api: CoreAPI,
  officeKind: string,
  date: string,
): { annualMinor: number; citation: string } | null {
  const row = seatPayRow(officeKind);
  if (!row) return null;
  const level = COUNTY_KINDS.has(officeKind) ? "county" : "city";
  const law = lawInForce(api, localSeatPaySeries(row), date).levels.find(
    (l) =>
      l.level === level && typeof l.row?.value === "number" && l.row.value >= 0,
  )?.row;
  if (!law) {
    api.stopgap("SG-LAWS-local-seat-pay-opening-band");
    return null;
  }
  return {
    annualMinor: Math.round(law.value! * 100),
    citation: `${law.series}: the law in force, ${law.id}`,
  };
}

/** Seat new local holders in their office job; end the job of a term that ended. */
export function reviewOfficeJobs(api: CoreAPI): void {
  const seed =
    (table(api, "world").get("seed") as unknown as { seed: string } | undefined)
      ?.seed ?? "";
  for (const raw of table(api, "officeJobs").rows()) {
    const row = raw as unknown as OfficeJobRow;
    if (row.endedOn) continue;
    const term = termById(api, row.id);
    if (term?.status === "serving") continue;
    const ended = term?.endDate ?? api.state.date;
    if (row.jobId) {
      // Calendar work runs before the day's work, so the job ends cleanly.
      const state = api.state as CoreState;
      const job = state.jobs.get(row.jobId);
      // A holder who played their day before this ran (the controlled
      // character) worked today already: the job ends in tomorrow's review.
      if (state.work.lastAttendanceByJob.get(row.jobId)?.date === state.date)
        continue;
      if (job && job.endsAt === undefined)
        api.endJob(row.jobId, `office-ended:${row.seatId}:${ended}`);
    }
    table(api, "officeJobs").put({
      ...row,
      endedOn: ended < api.state.date ? ended : api.state.date,
    } as unknown as ModuleRow);
  }
  const govs = api.state.modules.has("core2-budgets-v1")
    ? governments(api)
    : [];
  const countyGeoid = lawChain(api).countyGeoids[0];
  for (const { office, seat, holder } of townSeats(api)) {
    if (!holder?.personId || holder.status !== "serving") continue;
    if (table(api, "officeJobs").get(holder.id)) continue;
    const person = api.state.people.get(holder.personId);
    if (!person?.alive) continue;
    const county = COUNTY_KINDS.has(office.kind);
    const payer = govs.find((g) => g.level === (county ? "county" : "city"));
    if (!payer) continue;
    const band = seatPay({
      officeKind: office.kind,
      officeId: office.id,
      population: bodyPopulation(api, office.kind, countyGeoid),
      worldSeed: seed,
    });
    if (!band) continue;
    // The seat's pay ordinance in force, where the body has enacted one.
    const pay = {
      ...band,
      ...(enactedSeatPay(api, office.kind, api.state.date) ?? {}),
    };
    // A full-time seat is the holder's job, paid on the payroll like any
    // public post; a part-time holder keeps their own job.
    const jobId = pay.fullTime
      ? startPublicJob(api, {
          personId: holder.personId,
          employerId: payer.organizationId,
          post: `office:${seat.id}`,
          title: office.title,
          hourlyMinor: Math.round(pay.annualMinor / (52 * pay.weeklyHours)),
          citation: pay.citation,
        })
      : null;
    table(api, "officeJobs").put({
      id: holder.id,
      personId: holder.personId,
      officeId: office.id,
      seatId: seat.id,
      title: office.title,
      annualMinor: pay.annualMinor,
      weeklyHours: pay.weeklyHours,
      fullTime: jobId !== null,
      payerId: payer.organizationId,
      jobId,
      paidFrom: api.state.date,
      endedOn: null,
      citation: pay.citation,
    } satisfies OfficeJobRow as unknown as ModuleRow);
  }
}

/**
 * On the 1st: each part-time holder's stipend for the days served, from the
 * treasury that pays the seat, on that treasury's books, with the taxes the
 * law in force takes out of any pay.
 */
function payStipends(api: CoreAPI): void {
  const today = api.state.date;
  for (const raw of table(api, "officeJobs").rows()) {
    let row = raw as unknown as OfficeJobRow;
    if (row.jobId) continue;
    // The stipend is the pay ordinance in force on the first day it pays for.
    const kind = officeById(api, row.officeId)?.kind;
    const law = kind ? enactedSeatPay(api, kind, row.paidFrom) : null;
    if (law && law.annualMinor !== row.annualMinor)
      row = { ...row, annualMinor: law.annualMinor, citation: law.citation };
    const through = row.endedOn && row.endedOn < today ? row.endedOn : today;
    const days = Math.round(
      (Date.parse(`${through}T00:00:00Z`) -
        Date.parse(`${row.paidFrom}T00:00:00Z`)) /
        86_400_000,
    );
    let lastPaid = row.lastPaid;
    let owedMinor = 0;
    const dueMinor =
      Math.round((row.annualMinor * Math.max(days, 0)) / 365) +
      (row.owedMinor ?? 0);
    if (dueMinor > 0) {
      // The same paycheck an official's salary is: what the treasury holds is
      // paid, its line notes the spending, the law's taxes come out (on the
      // year's pay with the holder's own job), and the rest is owed.
      const paid = payOfficialPaycheck(api, {
        id: `stipend:${row.id}:${today}`,
        payerId: row.payerId,
        personId: row.personId,
        dueMinor,
        reasonKey: "office.stipend",
        source: {
          tag: "ESTIMATED",
          asOf: today,
          citation: `${days} days as ${row.title}. ${row.citation}`,
          estimatedFrom: "local-office-pay-2026.json",
        },
        jobId: `office:${row.seatId}`,
        post: row.title,
        fromAt: row.paidFrom,
        throughAt: addDays(makeIsoDate(through), -1),
      });
      lastPaid = { on: today, amountMinor: paid.paidMinor };
      owedMinor = paid.owedMinor;
    }
    if (row.endedOn && row.endedOn <= today && owedMinor === 0)
      table(api, "officeJobs").remove(row.id);
    else
      table(api, "officeJobs").put({
        ...row,
        paidFrom: through,
        owedMinor,
        ...(lastPaid ? { lastPaid } : {}),
      } as unknown as ModuleRow);
  }
}

/** The office jobs a person holds now. */
export function officeJobsOf(api: CoreAPI, personId: string): OfficeJobRow[] {
  const local = table(api, "officeJobs").query("byPerson", [
    personId,
  ]) as unknown as OfficeJobRow[];
  const pay = officialPayOf(api, personId);
  if (!pay) return local;
  const seen = new Set(local.map((row) => row.officeId));
  const extra: OfficeJobRow[] = [];
  const jobs = (api.state as CoreState).jobs;
  const payJob = jobs.get(pay.jobId);
  const fullTime = pay.jobId.startsWith("job:office:");
  const weeklyHours = payJob ? Math.round(payJob.hoursDaily * 5) : 0;
  for (const term of servingTermsOf(api, personId)) {
    const office = officeById(api, term.officeId);
    if (!office || seen.has(office.id)) continue;
    if (office.level !== "state" && office.level !== "federal") continue;
    seen.add(office.id);
    extra.push({
      id: term.id,
      personId,
      officeId: office.id,
      seatId: term.seatId,
      title: office.title,
      annualMinor: pay.annualMinor,
      weeklyHours,
      fullTime,
      payerId: pay.payerId,
      jobId: pay.jobId,
      paidFrom: pay.paidFrom,
      endedOn: pay.endedOn,
      citation: pay.citation,
    });
  }
  return extra.length ? [...local, ...extra] : local;
}

// ---- What the player prepares for an act -------------------------------

/**
 * The player sets what they will say or decide at an act, local or federal
 * (any registered kit's act id); what they leave is the character's own.
 */
export function prepareAct(
  api: CoreAPI,
  personId: string,
  actId: string,
  prepared: Prepared,
): void {
  table(api, "prepared").put({
    id: `${personId}|${actId}`,
    ...prepared,
  } as unknown as ModuleRow);
}

/** What the player prepared for an act, if anything. */
export function preparedFor(
  api: CoreAPI,
  personId: string,
  actId: string,
): Prepared | null {
  return (
    (table(api, "prepared").get(`${personId}|${actId}`) as unknown as
      Prepared | undefined) ?? null
  );
}

/** The act is taken; what was prepared for it is spent. */
export function clearPrepared(
  api: CoreAPI,
  personId: string,
  actId: string,
): void {
  table(api, "prepared").remove(`${personId}|${actId}`);
}

function gaveInYear(
  api: CoreAPI,
  personId: string,
  kind: string,
  year: string,
): boolean {
  return officeActsOf(api, personId).some(
    (row) => row.kind === kind && row.date.startsWith(year),
  );
}

// Re-exported so other engine families import through this entry, not the file (families guard).
export {
  controlledPerson,
  federalDaysAhead,
  heldFederal,
  leaveVoteToCharacter,
  releaseFederal,
  voteOnFloor,
  federalSeatOf,
  votesOnPassage,
} from "../office-day-federal";
export {
  OFFICE_DAY_STATE_MODULE_ID,
  stateFloorHolds,
  stateOfficeOf,
  voteOnStateFloor,
} from "../office-day-state";
export {
  actOn,
  appointGovernor,
  doEntry,
  dropFallen,
  legislativeLeaders,
  ownPriorities,
  seatCoveringTown,
  seatPlayerInStateOffice,
  stateDaysAhead,
  type StateDayEntry,
  stopKindOf,
  waitingEntries,
} from "../office-day-state";
export { budgetProposalDue } from "../office-day-acts";
export {
  addressSeason,
  budgetSeason,
  dutiesAhead,
  dutyPlan,
  firstOpenDay,
  interviewOutlet,
  pendingBillsOf,
  prioritiesSetBy,
  type Duty,
  type DutyKind,
  type NoDay,
  type PutOffRow,
} from "../office-day-duties";
export { jointAddress } from "../office-day-federal-calendar";
export type { FederalDuty } from "../office-day-federal-parts";
export {
  BUDGET_REQUEST,
  cabinetOf,
  cabinetTitle,
  deliverAddress,
  JOINT_ADDRESS,
  leavePostOpen,
  letAddressPass,
  nominate,
  nominationsOpen,
  requestBudget,
} from "../office-day-federal-president";
