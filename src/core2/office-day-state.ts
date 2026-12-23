/**
 * The state officeholder's day (OFFICE-STATE, `docs/packages/office-play.md`):
 * a state legislator's and a governor's calendar and acts of office, built
 * through GOV's engines (legislature, leadership, executive, budgets,
 * constituent cases, speech) and read by them.
 *
 * - **The calendar** comes from data: each place's regular session windows
 *   (`state-session-calendar.ts`), a session week's floor and district days,
 *   the interim's monthly committee day, the State of the State and the
 *   budget proposal after convening (`src/core2/data/office-day/state-parameters.json`).
 *   Nothing names a place; a place whose legislature doesn't meet this year is
 *   in the interim all year.
 * - **Acts of office** are done by the player or simulated: the character
 *   chooses by the same reads a doing player's choice goes through (their
 *   traits' lean for showing up, their own stances for a speech, the engines'
 *   own rule for the budget and the desk), and either way the act goes
 *   through the same engine and leaves the same records.
 * - **Stops** are the player's: the few important kinds stop by default (their
 *   own hearing, the State of the State, a bill on their desk, a crisis,
 *   election day); every other entry runs in the background and still counts.
 * - **Per diem**: every member of the state's legislature is paid their
 *   state's per diem for the session days its basis counts
 *   (`src/core2/data/office-day/state-legislator-per-diem.json`, cited), from the state's
 *   treasury, on the 1st for the month before.
 *
 * State entries use the shared engine’s holds, settings and act ledger.
 */
import parameterRows from "./data/office-day/state-parameters.json" with { type: "json" };
import weekRows from "./data/office-day/state-week.json" with { type: "json" };
import perDiemRows from "./data/office-day/state-legislator-per-diem.json" with { type: "json" };
import { sessionYear, type SessionWindow } from "./state-session-calendar";
import { registerModule } from "./state";
import { decisionLean, leanedTerm } from "./trait-decisions";
import { closenessBetween } from "./closeness";
import { type SittingCalendar, type SittingDay } from "./sitting-closeness";
import { roomTime } from "./modules/people";
import { chargeOfficeHours, type OfficeTime } from "./modules/work";
import { personLean } from "./modules/campaigns";
import { memberChoiceOn } from "./modules/bodies-reads";
import { personStance } from "./modules/elections";
import { PLATFORM_QUESTIONS, campaignParameter } from "./campaign-data";
import { lineForPost } from "./budgets-treasury";
import { outsideGovernment } from "./outside-governments";
import { stableHash, pairKey } from "./kernel/ids";
import { addDays, makeIsoDate, weekdayOf } from "./kernel/dates";
import {
  appointStatePost,
  statePostsToFill,
  clemencyAuthority,
  GOVERNOR_DECIDES_CLEMENCY,
  issueOrder,
  pendingGovernorOrders,
} from "./modules/executive";
import {
  grantClemency,
  JUSTICE_MODULE_ID,
  prisonersServing,
  servedShare,
} from "./modules/justice";
import { lawChain, LAWS_MODULE_ID } from "./modules/laws";
import {
  isOutsideOffice,
  OFFICES_MODULE_ID,
  officeById,
  officeSeats,
  officesInJurisdiction,
  seatTerm,
  servingTerms,
  servingTermsOf,
  servingTermsOfOffice,
  termOnSeat,
  type TermRow,
} from "./modules/offices";
import { holderOf, officialStance } from "./modules/officials";
import {
  billOf,
  castMemberVote,
  castOwnPositionVote,
  chambersOf,
  holdFloorDebate,
  floorAgendaOn,
  hasSitting,
  committeeHearingsOn,
  leanOf,
  memberKey,
  members,
  scheduleVote,
  voteKeyOf,
  LEGISLATURE_MODULE_ID,
  type Provision,
} from "./modules/legislature";
import {
  committeeAssignment,
  committeeRoster,
  committeeSeatsOf,
  leaderOf,
  seatedCommittees,
  LEADERSHIP_MODULE_ID,
  presidingOfficer,
} from "./modules/leadership";
import {
  BUDGETS_MODULE_ID,
  governments,
  setBudgetPriorities,
  type GovernmentRow,
} from "./modules/budgets";
import {
  CASES_MODULE_ID,
  casesFor,
  handleCase,
  ownCaseDecision,
} from "./modules/constituent-cases";
import { deliverSpeech, SPEECH_MODULE_ID } from "./modules/people";
import {} from "./modules/world-legislating";
import { followersOf, outletsHere } from "./modules/press";
import type { ModuleRow } from "./module-data";
import type {
  ActionDefinition,
  CoreAPI,
  CoreData,
  CoreModule,
  CoreState,
  PersonState,
} from "./types";
import { extendData } from "./data";
import type { ModuleCalendarWork } from "./module-calendar";

export const OFFICE_DAY_STATE_MODULE_ID = "core2-office-day-state-v1";
import {
  holdPlayerAt,
  releaseHold,
  stopsOf,
  officeHost,
  officeYearFrom,
} from "./modules/office-day";
import { snapshotExplicitControlV1 } from "./player-control-state-v1";

const controlled = (api: CoreAPI) =>
  snapshotExplicitControlV1(api.state).personId ??
  (api.state as CoreState).playerId;

// ---------------------------------------------------------------- data

interface ParameterRow {
  readonly value: unknown;
  readonly tag: string;
  readonly source: string;
}
const PARAMETERS = (
  parameterRows as unknown as { parameters: Record<string, ParameterRow> }
).parameters;

/** A number from the state office day's parameter table. */
export function stateDayParameter(key: string): number {
  const row = PARAMETERS[key];
  if (!row || typeof row.value !== "number")
    throw new Error(`Unknown state office day parameter: ${key}`);
  return row.value;
}

interface StateWeekRow {
  /** What each weekday in session is for a member, Monday to Friday. */
  readonly sessionWeek: readonly ("floor" | "district")[];
  readonly interimCommitteeDayOfMonth: number;
  readonly basis: string;
}
const STATE_WEEKS = (
  weekRows as unknown as { places: Record<string, StateWeekRow> }
).places;

/** A place's own district week and interim committee day; every place has a row. */
function stateWeek(stateKey: string): StateWeekRow {
  const row = STATE_WEEKS[stateKey];
  if (!row) throw new Error(`No state week row for ${stateKey}`);
  return row;
}

export interface PerDiemRow {
  readonly dailyMinor: number;
  readonly basis:
    "session-day" | "calendar-day-in-session" | "none" | "vouchered";
  readonly tag: "SOURCED" | "ESTIMATED";
  readonly spreadMinor: number;
  readonly note: string;
  readonly source: string;
  readonly estimatedFrom?: string;
}
const PER_DIEM = perDiemRows as unknown as {
  asOf: string;
  sources: Record<string, { url: string; title: string }>;
  places: Record<string, PerDiemRow>;
};

/** A place's legislators' per diem, with where the figure comes from. */
export function perDiemOf(
  stateKey: string,
  worldSeed = "",
): (PerDiemRow & { readonly citation: string }) | null {
  const row = PER_DIEM.places[stateKey];
  if (!row) return null;
  const source = PER_DIEM.sources[row.source];
  // Seeded generation of an estimated place fact, never a decision or payout roll.
  const position =
    parseInt(stableHash(`${worldSeed}|${stateKey}|per-diem`).slice(0, 8), 16) /
    0x1_0000_0000;
  const dailyMinor =
    row.tag === "ESTIMATED"
      ? Math.max(
          0,
          Math.round(row.dailyMinor + (2 * position - 1) * row.spreadMinor),
        )
      : row.dailyMinor;
  return {
    ...row,
    dailyMinor,
    citation: `${stateKey} legislator per diem: ${source?.title ?? row.source} (${source?.url ?? "no url"})`,
  };
}

export { lineItemVetoOf } from "./state-item-veto";

// ---------------------------------------------------------------- the office

export type StateRole = "legislator" | "governor";

export interface StateOffice {
  readonly personId: string;
  readonly role: StateRole;
  readonly stateKey: string;
  readonly officeId: string;
  readonly seatId: string;
  readonly termId: string;
  readonly party: string | null;
}

interface OfficeRow {
  readonly id: string;
  readonly kind: string;
  readonly level: string;
  readonly jurisdiction: string;
}

const LEGISLATURE_KINDS = new Set([
  "legislature-lower",
  "legislature-upper",
  "legislature-unicameral",
]);

/** The state office a person holds today, if any (a legislative seat or the governorship). */
export function stateOfficeOf(
  api: CoreAPI,
  personId: string,
): StateOffice | null {
  // A world without the offices module has no state office to hold: the
  // sitting calendars are one list for every world in the process
  // (sitting-closeness.ts), so a small world is asked too, as
  // `servingTermsOf` allows for.
  if (!api.state.modules.has(OFFICES_MODULE_ID)) return null;
  for (const term of servingTermsOf(api, personId)) {
    const office = officeById(api, term.officeId);
    if (!office || office.level !== "state") continue;
    const role: StateRole | null = LEGISLATURE_KINDS.has(office.kind)
      ? "legislator"
      : office.kind === "governor"
        ? "governor"
        : null;
    if (!role) continue;
    return {
      personId,
      role,
      stateKey: office.jurisdiction,
      officeId: office.id,
      seatId: term.seatId,
      termId: term.id,
      party: term.party,
    };
  }
  return null;
}

// ---------------------------------------------------------------- the calendar

export type StateEntryKind =
  | "floor-session"
  | "committee"
  | "caucus"
  | "district-office"
  | "interim-committee"
  | "state-of-the-state"
  | "executive-order"
  | "appointment"
  | "budget-proposal"
  | "legislative-leaders"
  | "clemency";

/** One thing on a state officeholder's day. */
export interface StateDayEntry {
  readonly id: string;
  readonly holderId: string;
  readonly date: string;
  readonly kind: StateEntryKind;
  /** The record the entry is about: a committee, a bill, the session window. */
  readonly subject: string;
  /** Where the day's facts come from. */
  readonly source: {
    readonly tag: "SOURCED" | "ESTIMATED";
    readonly citation: string;
  };
}

const weekday = (date: string) => weekdayOf(date); // 0 Sunday .. 6 Saturday

function windowsOf(stateKey: string, year: number) {
  const row = sessionYear(stateKey, year);
  return {
    windows: row?.meets ? row.windows : ([] as readonly SessionWindow[]),
    tag: row?.tag ?? ("ESTIMATED" as const),
    url: row?.sourceUrl ?? "state legislative session calendar table",
  };
}

const endOf = (w: SessionWindow, year: number) =>
  w.adjournAt === "full-year" ? `${year}-12-31` : w.adjournAt;

/** The session window a date falls in, if the legislature is sitting. */
export function sessionOn(
  stateKey: string,
  date: string,
): {
  readonly window: SessionWindow;
  readonly tag: "SOURCED" | "ESTIMATED";
  readonly url: string;
} | null {
  const year = Number(date.slice(0, 4));
  const { windows, tag, url } = windowsOf(stateKey, year);
  const window = windows.find(
    (w) => w.conveneAt <= date && date <= endOf(w, year),
  );
  return window ? { window, tag, url } : null;
}

/** The first regular session window of a date's year, if the legislature meets that year. */
function firstWindow(stateKey: string, year: number) {
  const { windows, tag, url } = windowsOf(stateKey, year);
  // The first window that convenes in the year: a legislature that
  // organizes in December (Indiana's organization day) is not that year's.
  const sorted = [...windows].sort((a, b) =>
    a.conveneAt.localeCompare(b.conveneAt),
  );
  const first =
    sorted.find((w) => w.conveneAt.startsWith(`${year}-`)) ?? sorted[0];
  return first ? { window: first, tag, url } : null;
}

/** The chamber's committees a member sits on, and whether they chair it. */
export function committeesOf(
  api: CoreAPI,
  chamber: string,
  memberId: string,
): readonly { committee: string; chair: boolean }[] {
  if (!api.state.modules.has(LEADERSHIP_MODULE_ID)) return [];
  return committeeSeatsOf(api, chamber, memberId);
}

/**
 * What a legislature's day holds for its members, from the place's calendar:
 * in session, a floor day (by the place's week), with the party caucus on its
 * weekday and the committees meeting beside the floor; out of session, the
 * committees' monthly interim day. The one rule the member's own day
 * (`stateDay`) and the rooms' sittings (`ROOMS`) read.
 */
function legislatureDay(
  stateKey: string,
  date: string,
): { floor: boolean; caucus: boolean; committee: boolean; interim: boolean } {
  const day = weekday(date);
  const workday = day >= 1 && day <= 5;
  const sitting = sessionOn(stateKey, date);
  const week = stateWeek(stateKey);
  const floor = !!sitting && workday && week.sessionWeek[day - 1] === "floor";
  return {
    floor,
    caucus: floor && day === stateDayParameter("caucusWeekday"),
    committee: floor && stateDayParameter("committeeMeetsBeforeFloor") > 0,
    interim:
      !sitting &&
      workday &&
      Number(date.slice(8, 10)) === week.interimCommitteeDayOfMonth,
  };
}

/** A year of a legislature's room days, by kind (the calendar does not change, so kept once). */
const roomYears = new Map<
  string,
  { readonly committee: string[]; readonly caucus: string[] }
>();
function roomYear(stateKey: string, year: number) {
  const key = `${stateKey}:${year}`;
  let held = roomYears.get(key);
  if (!held) {
    held = { committee: [], caucus: [] };
    for (
      let date: string = `${year}-01-01`;
      date.startsWith(`${year}-`);
      date = addDays(makeIsoDate(date), 1)
    ) {
      const day = legislatureDay(stateKey, date);
      if (day.committee || day.interim) held.committee.push(date);
      if (day.caucus) held.caucus.push(date);
    }
    roomYears.set(key, held);
  }
  return held;
}

/** A chamber's smaller room: one of its committees, or one party's caucus. */
function roomOf(
  id: string,
): { chamber: string; kind: "committee" | "caucus"; key: string } | null {
  const m = /^(.+):(committee|caucus):([^:]+)$/.exec(id);
  return m
    ? { chamber: m[1]!, kind: m[2] as "committee" | "caucus", key: m[3]! }
    : null;
}
const roomId = (chamber: string, kind: "committee" | "caucus", key: string) =>
  `${chamber}:${kind}:${key}`;

/** The state a chamber sits in. */
function chamberState(api: CoreAPI, chamber: string): string | null {
  const office = officeById(api, chamber);
  return office?.level === "state" ? office.jurisdiction : null;
}

/** True where the place's week puts a floor day on the caucus weekday, so a party caucus meets. */
function caucusSits(stateKey: string): boolean {
  return (
    stateWeek(stateKey).sessionWeek[stateDayParameter("caucusWeekday") - 1] ===
    "floor"
  );
}

/**
 * A state chamber's committees and party caucuses as bodies of the one
 * sitting reader (`sitting-closeness.ts`): a committee seats its roster as
 * leadership last seated it (never seating it again, `seatedCommittees`) and sits on its committee days, a caucus seats the
 * chamber's members of one party and sits on its caucus days, each from the
 * place's calendar (`legislatureDay`), each member from the start of their
 * service in the chamber. A day a member's own office day says they stayed
 * away (`actOn`'s result) is a day they did not sit, in the chamber or a room.
 */
const ROOMS: SittingCalendar = {
  owns: (_api, id) => roomOf(id) !== null,
  seats(api, id) {
    const room = roomOf(id);
    if (!room) return [];
    const terms = members(api, room.chamber);
    const since = (t: TermRow) => t.serviceStart ?? t.startDate;
    if (room.kind === "caucus")
      return terms
        .filter((t) => t.party === room.key)
        .map((t) => ({ personId: memberKey(t), since: since(t) }));
    const roster = new Set(
      seatedCommittees(api, room.chamber).find((c) => c.committee === room.key)
        ?.memberIds ?? [],
    );
    return terms
      .filter((t) => roster.has(memberKey(t)))
      .map((t) => ({ personId: memberKey(t), since: since(t) }));
  },
  bodiesOf(api, personId) {
    const office = stateOfficeOf(api, personId);
    if (office?.role !== "legislator") return [];
    const out = seatedCommittees(api, office.officeId)
      .filter((c) => c.memberIds.includes(personId))
      .map((c) => roomId(office.officeId, "committee", c.committee));
    if (office.party && caucusSits(office.stateKey))
      out.push(roomId(office.officeId, "caucus", office.party));
    return out;
  },
  sittings(api, id, from, to) {
    const room = roomOf(id);
    const stateKey = room && chamberState(api, room.chamber);
    if (!room || !stateKey) return [];
    const out: SittingDay[] = [];
    for (
      let year = Number(from.slice(0, 4));
      year <= Number(to.slice(0, 4));
      year += 1
    )
      for (const date of roomYear(stateKey, year)[room.kind])
        if (date >= from && date < to) out.push({ date, days: 1 });
    return out;
  },
  contactHoursPerDay: (api) =>
    stateDayParameter("meetingHours") * api.parameter("sittingContactShare"),
  absences(api, personId) {
    const out = new Map<string, string[]>();
    // The calendars are one list for every world in the process: a world without this engine has none.
    if (!api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)) return out;
    const office = stateOfficeOf(api, personId);
    if (office?.role !== "legislator") return out;
    for (const result of table(api, "results").query("byHolder", [
      personId,
    ]) as unknown as StateEntryResult[]) {
      if (result.choice.kind !== "attend" || result.choice.attend) continue;
      const body =
        result.kind === "floor-session"
          ? office.officeId
          : result.kind === "committee" || result.kind === "interim-committee"
            ? roomId(
                office.officeId,
                "committee",
                splitCommittee(result.subject)[1],
              )
            : result.kind === "caucus" && office.party
              ? roomId(office.officeId, "caucus", office.party)
              : null;
      if (body) out.set(body, [...(out.get(body) ?? []), result.date]);
    }
    return out;
  },
};

/**
 * A state officeholder's entries for one date, from the place's calendar and
 * the engines' records: a legislator's floor, committee, caucus and district
 * days in session, and the interim's district days and monthly committee; a
 * governor's State of the State, budget proposal, bills on the desk, and
 * a weekly meeting with the legislature's leaders in session. `waiting: false`
 * leaves out what waits on the governor's desk now (an open post, an order, a
 * petition), which belongs to the next working day and to no later one.
 */
export function stateDay(
  api: CoreAPI,
  office: StateOffice,
  date: string,
  { waiting = true }: { readonly waiting?: boolean } = {},
): readonly StateDayEntry[] {
  const day = weekday(date);
  const workday = day >= 1 && day <= 5;
  const out: StateDayEntry[] = [];
  const add = (
    kind: StateEntryKind,
    subject: string,
    source: StateDayEntry["source"],
  ) =>
    out.push({
      id: `${office.personId}:${date}:${kind}:${subject}`,
      holderId: office.personId,
      date,
      kind,
      subject,
      source,
    });
  const sitting = sessionOn(office.stateKey, date);
  const year = Number(date.slice(0, 4));
  const session = (tag: "SOURCED" | "ESTIMATED", url: string) => ({
    tag,
    citation: `Regular session, ${office.stateKey} (${url})`,
  });
  const week = stateWeek(office.stateKey);
  const weekEstimate = (key: string) => ({
    tag: "ESTIMATED" as const,
    citation: `${key}, ${office.stateKey}: ${week.basis}`,
  });
  // A tunable value is an estimate in the record's terms.
  const estimated = (key: string) => ({
    tag: "ESTIMATED" as const,
    citation: `${key} (${PARAMETERS[key]?.tag}): ${PARAMETERS[key]?.source ?? ""}`,
  });
  if (office.role === "legislator") {
    const held = legislatureDay(office.stateKey, date);
    if (sitting && workday) {
      const windowId = `session:${office.stateKey}:${sitting.window.conveneAt}`;
      if (held.floor) {
        if (held.caucus && office.party)
          add("caucus", windowId, estimated("caucusWeekday"));
        add("floor-session", windowId, session(sitting.tag, sitting.url));
        if (held.committee)
          for (const seat of committeesOf(
            api,
            office.officeId,
            office.personId,
          ))
            add(
              "committee",
              `${office.officeId}:${seat.committee}`,
              estimated("committeeMeetsBeforeFloor"),
            );
      } else add("district-office", office.seatId, weekEstimate("sessionWeek"));
    } else if (!sitting && workday) {
      add("district-office", office.seatId, weekEstimate("sessionWeek"));
      if (held.interim)
        for (const seat of committeesOf(api, office.officeId, office.personId))
          add(
            "interim-committee",
            `${office.officeId}:${seat.committee}`,
            weekEstimate("interimCommitteeDayOfMonth"),
          );
    }
    return out;
  }
  // The governor.
  // The first open cabinet post: the governor names who fills it (one at a time).
  const desk = workday && waiting;
  const open = desk
    ? statePostsToFill(api, office.personId).find(
        (post) => !setAside(api, office.personId, "appointment", post.key),
      )
    : undefined;
  if (open)
    add("appointment", open.key, {
      tag: "SOURCED",
      citation: `Cabinet post ${open.key}: the governor appoints, the chamber confirms`,
    });
  if (desk)
    for (const order of pendingGovernorOrders(api, office.personId))
      if (!setAside(api, office.personId, "executive-order", order.order))
        add("executive-order", order.order, {
          tag: "SOURCED",
          citation: `Governor powers and current law: ${order.order}`,
        });
  // One person's petition for clemency each review day, where the governor decides it.
  if (desk && day === stateDayParameter("clemencyReviewWeekday")) {
    const authority = clemencyAuthority(office.stateKey);
    if (authority && GOVERNOR_DECIDES_CLEMENCY.includes(authority)) {
      const next = clemencyDue(api, office.personId, office.stateKey, date);
      if (next) add("clemency", next.id, estimated("clemencyReviewWeekday"));
    } else if (authority) {
      // stopgapId: SG-GOV-clemency-boards
      api.stopgap("SG-GOV-clemency-boards");
    }
  }
  const first = firstWindow(office.stateKey, year);
  if (first) {
    const windowId = `session:${office.stateKey}:${first.window.conveneAt}`;
    const address = addDays(
      makeIsoDate(first.window.conveneAt),
      stateDayParameter("stateOfTheStateDaysAfterConvening"),
    );
    if (address === date)
      add("state-of-the-state", windowId, {
        tag: "ESTIMATED",
        citation: `${estimated("stateOfTheStateDaysAfterConvening").citation}; session ${first.url}`,
      });
    const budget = addDays(
      makeIsoDate(first.window.conveneAt),
      stateDayParameter("budgetProposalDaysAfterConvening"),
    );
    if (budget === date)
      add("budget-proposal", office.stateKey, {
        tag: "ESTIMATED",
        citation: `${estimated("budgetProposalDaysAfterConvening").citation}; session ${first.url}`,
      });
  }
  // A legislature that has yet to choose its leaders has no leaders to meet.
  if (
    sitting &&
    day === stateDayParameter("leadersWeekday") &&
    legislativeLeaders(api, office.stateKey).length
  )
    add(
      "legislative-leaders",
      `session:${office.stateKey}:${sitting.window.conveneAt}`,
      estimated("leadersWeekday"),
    );
  return out;
}

/**
 * What the calendar already holds for a state officeholder from one date
 * through another: each day's entries by the same rule the day itself is made
 * from (`stateDay`), with what waits on the desk on the next working day and
 * the next petition on its review day.
 */
export function stateDaysAhead(
  api: CoreAPI,
  personId: string,
  from: string,
  through: string,
): readonly StateDayEntry[] {
  const office = stateOfficeOf(api, personId);
  if (!office) return [];
  // The first day was set the evening before: its entries are the ones on record.
  const out: StateDayEntry[] = waitingEntries(api, personId).filter(
    (entry) => entry.date === from,
  );
  const set = new Set(out.map((entry) => `${entry.kind}:${entry.subject}`));
  let deskDone = false;
  let petitionDone = false;
  for (let date = addDays(makeIsoDate(from), 1); date <= through;) {
    const day = weekday(date);
    const review: boolean =
      !petitionDone && day === stateDayParameter("clemencyReviewWeekday");
    const waiting =
      office.role === "governor" &&
      day >= 1 &&
      day <= 5 &&
      (!deskDone || review);
    for (const entry of stateDay(api, office, date, { waiting })) {
      if (
        (entry.kind === "appointment" || entry.kind === "executive-order") &&
        (deskDone || set.has(`${entry.kind}:${entry.subject}`))
      )
        continue;
      out.push(entry);
    }
    // What waits on the desk now comes on the next working day.
    if (waiting) {
      deskDone = true;
      petitionDone ||= review;
    }
    date = addDays(date, 1);
  }
  return out;
}

/** The state's living prisoners, longest served first: one who died keeps a custody record until their term would have ended. */
const petitioners = (api: CoreAPI, stateKey: string) =>
  prisonersServing(api, stateKey).filter(
    (row) => api.state.people.get(row.personId)?.alive,
  );

/**
 * Whether the player's last word on a post or an order, inside the year, was to
 * leave it: it is not brought back to the desk each morning after that. Your
 * office still fills the post.
 */
function setAside(
  api: CoreAPI,
  holderId: string,
  kind: "appointment" | "executive-order",
  subject: string,
): boolean {
  const last = (
    table(api, "results").query("byHolder", [
      holderId,
    ]) as unknown as StateEntryResult[]
  )
    .filter((row) => row.kind === kind && row.subject === subject)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  if (last?.by !== "player" || last.date < officeYearFrom(api.state.date))
    return false;
  const { choice } = last;
  return (
    choice.kind === "passed" ||
    (choice.kind === "appointment" && !!choice.leave && !choice.personId) ||
    (choice.kind === "order" && choice.issue === false)
  );
}

/**
 * The prisoner whose clemency the governor takes up on a review day: the one
 * who has served the largest share of their term and has not been reviewed
 * in the last `clemencyReviewMonths`.
 */
function clemencyDue(
  api: CoreAPI,
  governorId: string,
  stateKey: string,
  date: string,
) {
  if (!api.state.modules.has(JUSTICE_MODULE_ID)) return null;
  const since = addDays(
    makeIsoDate(date),
    -Math.round(stateDayParameter("clemencyReviewMonths") * 30),
  );
  const reviewed = new Set(
    (
      table(api, "results").query("byHolder", [
        governorId,
      ]) as unknown as StateEntryResult[]
    )
      .filter((r) => r.kind === "clemency" && r.date > since)
      .map((r) => r.subject),
  );
  return (
    petitioners(api, stateKey).find((row) => !reviewed.has(row.id)) ?? null
  );
}

// ---------------------------------------------------------------- stops

/** Whether an entry stops its holder, by the stop kind it falls under. */
export function stopKindOf(api: CoreAPI, entry: StateDayEntry): string | null {
  if (entry.kind === "committee" || entry.kind === "interim-committee") {
    const [chamber, committee] = splitCommittee(entry.subject);
    const roster = committeeRoster(api, chamber, committee);
    return roster?.chairId === entry.holderId ? "own-hearing" : "committee";
  }
  if (entry.kind === "state-of-the-state") return "state-of-the-state";
  if (entry.kind === "executive-order") return "executive-order";
  if (entry.kind === "appointment") return "appointment";
  if (entry.kind === "budget-proposal") return "budget-proposal";
  if (entry.kind === "clemency") return "clemency";
  if (entry.kind === "caucus") return "caucus";
  if (entry.kind === "legislative-leaders") return "legislative-leaders";
  // A day at the district office stops them when someone's case waits on their answer.
  if (
    entry.kind === "district-office" &&
    api.state.modules.has(CASES_MODULE_ID) &&
    casesFor(api, entry.holderId).some((row) => row.status === "open")
  )
    return "district-office";
  return null;
}

const splitCommittee = (subject: string): [string, string] => {
  const at = subject.lastIndexOf(":");
  return [subject.slice(0, at), subject.slice(at + 1)];
};

// ---------------------------------------------------------------- acts

/** What the player chose for an entry; left out, the character chooses. */
export type StateChoice =
  | {
      readonly kind: "order";
      readonly revoke: boolean;
      /** False sets the order aside: the player declines it. */
      readonly issue?: boolean;
    }
  | { readonly kind: "attend"; readonly attend: boolean }
  /** The person named to an open cabinet post; left out, the governor's own first choice stands. */
  | {
      readonly kind: "appointment";
      readonly personId?: string;
      /** True leaves the post open, while the person named is asked or, with nobody named, for good: it is not brought to the desk again for a year. */
      readonly leave?: boolean;
    }
  | { readonly kind: "clemency"; readonly grant: boolean }
  /** The player lets it go by: no ruling, no address. */
  | { readonly kind: "passed" }
  | {
      readonly kind: "office-hours";
      readonly hold: boolean;
      readonly cases?: Readonly<Record<string, "help" | "decline">>;
    }
  | {
      readonly kind: "address";
      readonly stances: readonly {
        readonly question: string;
        readonly position: number;
      }[];
    }
  | {
      readonly kind: "budget";
      readonly changes: Readonly<Record<string, number>>;
      /** True leaves the budget to the governor's own rule, as the character would send it. */
      readonly byRule?: boolean;
    };

/** Short engine key for a state act's detail (never JSON or typed English); full choice and reasons live in `results`. */
function stateActDetail(chosen: StateChoice): string {
  switch (chosen.kind) {
    case "attend":
      return chosen.attend ? "attend:yes" : "attend:no";
    case "office-hours":
      return chosen.hold ? "office-hours:yes" : "office-hours:no";
    case "passed":
      return "passed";
    case "clemency":
      return chosen.grant ? "clemency:yes" : "clemency:no";
    case "order":
      return chosen.issue === false
        ? "order:no"
        : chosen.revoke
          ? "order:revoke"
          : "order:yes";
    case "appointment":
      return chosen.leave ? "appointment:no" : "appointment:yes";
    case "address":
      return "address";
    case "budget":
      return "budget";
  }
}

/** What an entry came to: who chose, what, and the records it wrote. */
export interface StateEntryResult {
  readonly id: string;
  readonly holderId: string;
  readonly date: string;
  readonly kind: StateEntryKind;
  readonly subject: string;
  readonly stop: string | null;
  readonly by: "player" | "character";
  readonly choice: StateChoice;
  /** The records the act wrote in other engines, by id. */
  readonly recordIds: readonly string[];
  /** Why the character chose as it did, where it chose. */
  readonly reasons: Readonly<Record<string, number | string>>;
}

const DUTY_DECISION = "office-day-state.attend";
const CLEMENCY_DECISION = "office-day-state.clemency";

/** The character's own lean toward showing up: duty beside their traits. */
export function ownAttendance(
  api: CoreAPI,
  person: Readonly<PersonState>,
  duty: number,
): { attend: boolean; lean: number; duty: number } {
  const lean = leanedTerm(
    api.state,
    person,
    DUTY_DECISION,
    "attend",
    "skip",
    duty,
  );
  return { attend: duty + lean > 0, lean, duty };
}

/**
 * The governor's weekly meeting with the legislature's leaders: time
 * together with those the governor comes to know there, their tie grows (or
 * begins), shared by the sitting's own rule (sitting-closeness.ts
 * `roomTime`). The leaders are no body with a calendar of its own; a
 * chamber's committees and caucuses are, and are read as its rooms (`ROOMS`).
 */
function spendTime(
  api: CoreAPI,
  holderId: string,
  officeId: string,
  room: readonly string[],
  sourceId: string,
): string[] {
  const { ids: others, hours } = roomTime(
    api,
    officeId,
    holderId,
    room.filter((id) => api.state.people.get(id)?.alive),
    stateDayParameter("meetingHours"),
  );
  const placeId = lawChain(api).townPlaceId;
  const touched: string[] = [];
  for (const other of others) {
    const id = pairKey(holderId, other);
    if ((api.state as CoreState).relationships.has(id))
      api.relationship(holderId, other, "contact", hours, undefined, {
        cause: "office-day-state.meeting",
        sourceId,
      });
    else
      api.meet(holderId, other, {
        placeId,
        sourceId,
        cause: "office-day-state.meeting",
        hours,
      });
    touched.push(id);
  }
  return touched;
}

/**
 * What a member at a committee sits through: the record that seated the
 * committee (who assigned it, and when) and each hearing it held that day,
 * with the bill, the chair, the witnesses and the vote. Written into the
 * entry's reasons; the ids it returns are the records read.
 */
function committeeSitting(
  api: CoreAPI,
  entry: StateDayEntry,
  reasons: Record<string, number | string>,
): string[] {
  const [chamber, committee] = splitCommittee(entry.subject);
  const ids: string[] = [];
  const seated = committeeAssignment(api, chamber, committee);
  if (seated) {
    ids.push(seated.id);
    reasons["assignedBy"] = seated.assignedBy;
    reasons["seatedSince"] = seated.since;
  }
  for (const hearing of committeeHearingsOn(
    api,
    chamber,
    committee,
    entry.date,
  )) {
    ids.push(hearing.id);
    reasons[`hearing:${hearing.id}`] = hearing.heard ? "heard" : "held";
    reasons[`chair:${hearing.id}`] = hearing.chairId;
    reasons[`bill:${hearing.id}`] = hearing.billId;
    reasons[`witnesses:${hearing.id}`] = hearing.witnesses
      .map((w) => w.personId)
      .join(",");
    reasons[`vote:${hearing.id}`] = `${hearing.yes}-${hearing.no}`;
  }
  return ids;
}

/** The state's treasury, or the outside payer standing for another state's. */
function stateTreasury(api: CoreAPI, stateKey: string): string {
  if (api.state.modules.has(BUDGETS_MODULE_ID)) {
    const own = governments(api).find(
      (g) => g.level === "state" && g.id === stateKey,
    );
    if (own) return own.organizationId;
  }
  return outsideGovernment(api, stateKey);
}

/** What one state-day entry runs with: the world, the entry, its holder, the player's choice if there is one, and the records and reasons the entry adds to. */
interface EntryRun {
  readonly api: CoreAPI;
  readonly entry: StateDayEntry;
  readonly office: StateOffice;
  readonly person: PersonState;
  readonly choice: StateChoice | undefined;
  readonly recordIds: string[];
  readonly reasons: Record<string, number | string>;
}

/** The floor-session, committee, interim-committee, caucus entries of a state day: the choice made (the player's, else the character's own) and what it did. */
function sittingEntry({
  api,
  entry,
  office,
  person,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const own = ownAttendance(api, person, stateDayParameter("attendanceDuty"));
  const chosen: StateChoice = choice ?? { kind: "attend", attend: own.attend };
  if (!choice) Object.assign(reasons, { duty: own.duty, traits: own.lean });
  if (chosen.kind !== "attend") throw new Error("Choose to attend or not.");
  // A member at their committee learns where they sit, and what it heard
  // that day, from the records that seated and convened it.
  if (
    chosen.attend &&
    (entry.kind === "committee" || entry.kind === "interim-committee")
  )
    recordIds.push(...committeeSitting(api, entry, reasons));
  if (entry.kind === "floor-session")
    table(api, "attendance").put({
      id: `${entry.holderId}:${entry.date}`,
      personId: entry.holderId,
      stateKey: office.stateKey,
      date: entry.date,
      attended: chosen.attend,
    } as unknown as ModuleRow);
  if (entry.kind === "caucus") {
    const leader = caucusLeader(api, office);
    if (leader) reasons["leader"] = leader;
  }
  return chosen;
}

/** The district-office entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function districtOfficeEntry({
  api,
  entry,
  person,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const own = ownAttendance(api, person, stateDayParameter("officeHoursDuty"));
  const chosen: StateChoice = choice ?? {
    kind: "office-hours",
    hold: own.attend,
  };
  if (!choice) Object.assign(reasons, { duty: own.duty, traits: own.lean });
  if (chosen.kind !== "office-hours")
    throw new Error("Choose whether to hold office hours.");
  if (chosen.hold && api.state.modules.has(CASES_MODULE_ID))
    for (const row of casesFor(api, entry.holderId)) {
      if (row.status !== "open") continue;
      const own = chosen.cases?.[row.id]
        ? null
        : ownCaseDecision(api, entry.holderId, row);
      const done = handleCase(
        api,
        row.id,
        chosen.cases?.[row.id] ?? own!.decision,
        own?.duty ?? null,
      );
      if (done) recordIds.push(done.id);
    }
  return chosen;
}

/** The appointment entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function appointmentEntry({
  api,
  entry,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const chosen: StateChoice = choice ?? { kind: "appointment" };
  if (chosen.kind !== "appointment")
    throw new Error("Choose who fills the post.");
  const row = chosen.leave
    ? null
    : appointStatePost(api, {
        executiveId: entry.holderId,
        post: entry.subject,
        ...(chosen.personId ? { personId: chosen.personId } : {}),
      });
  if (row) recordIds.push(row.id);
  reasons["authority"] = "state-cabinet-appointment";
  return chosen;
}

/** The executive-order entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function executiveOrderEntry({
  api,
  entry,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const own = pendingGovernorOrders(api, entry.holderId).find(
    (row) => row.order === entry.subject,
  );
  const chosen: StateChoice = choice ?? {
    kind: "order",
    revoke: own?.revoke ?? false,
  };
  if (chosen.kind !== "order")
    throw new Error("Choose whether to revoke the order.");
  if ((choice && chosen.issue !== false) || (!choice && own))
    recordIds.push(
      issueOrder(api, {
        executiveId: entry.holderId,
        order: entry.subject,
        revoke: chosen.revoke,
      }).lawId,
    );
  reasons["authority"] = entry.subject;
  reasons["rule"] = "governor-views-and-law-in-force";
  return chosen;
}

/** The clemency entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function clemencyEntry({
  api,
  entry,
  office,
  person,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const custody = petitioners(api, office.stateKey).find(
    (row) => row.id === entry.subject,
  );
  const served = custody ? servedShare(custody, entry.date) : 0;
  const lean = decisionLean(
    api.state,
    person,
    CLEMENCY_DECISION,
    "grant",
    "deny",
  );
  const bar = stateDayParameter("clemencyBar");
  // The governor weighs how much of the term is served and their own temperament, against the bar.
  const grant = api.parameter("traitDecisionWeight") * lean + served - bar > 0;
  const chosen: StateChoice = choice ?? { kind: "clemency", grant };
  if (chosen.kind !== "clemency")
    throw new Error("Choose to grant clemency or not.");
  if (!choice) Object.assign(reasons, { served, lean, bar });
  if (chosen.grant && custody) {
    const row = grantClemency(api, {
      custodyId: custody.id,
      grantedBy: entry.holderId,
      stateKey: office.stateKey,
      reasons: { served, lean, bar },
    });
    if (row) recordIds.push(row.id, row.sentenceId);
  }
  reasons["authority"] = clemencyAuthority(office.stateKey) ?? "governor-alone";
  return chosen;
}

/** The state-of-the-state entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function stateOfTheStateEntry({
  api,
  entry,
  office,
  person,
  choice,
  recordIds,
}: EntryRun): StateChoice {
  const chosen: StateChoice = choice ?? {
    kind: "address",
    stances: ownPriorities(api, person),
  };
  if (chosen.kind !== "address") throw new Error("Choose what to say.");
  // Another state's governor keeps only the result (owner, Nov 5, 12:49
  // p.m. Eastern, OWNER-DECISIONS.md: for a government outside the
  // player's own chain, simulate from the people there and keep the
  // result): the address and the stances said stay on this entry's
  // result row, and no speech is delivered to a full audience. The
  // player's own state's governor is in the chain and speaks to it.
  if (office.stateKey === lawChain(api).stateKey)
    recordIds.push(...stateOfTheState(api, office, entry, chosen.stances));
  return chosen;
}

/** The budget-proposal entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function budgetProposalEntry({
  api,
  entry,
  office,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const gov = api.state.modules.has(BUDGETS_MODULE_ID)
    ? governments(api).find(
        (g) => g.level === "state" && g.id === office.stateKey,
      )
    : undefined;
  // The character proposes by the budgets engine's own rule for an
  // executive (their lean on each line's direction), which the
  // legislature reads when no priorities are set; the player writes
  // their own.
  const chosen: StateChoice = choice ?? { kind: "budget", changes: {} };
  if (chosen.kind !== "budget") throw new Error("Choose budget changes.");
  if (gov && choice && !chosen.byRule) {
    setBudgetPriorities(api, {
      governmentId: gov.id,
      setBy: entry.holderId,
      changes: chosen.changes,
    });
    recordIds.push(`priorities:${gov.id}`);
  } else if (gov) {
    reasons["rule"] = "executive-priorities";
    reasons["lean"] = leanOf(api, entry.holderId);
    recordIds.push(`priorities:${gov.id}:executive-rule`);
  }
  return chosen;
}

/** The legislative-leaders entry of a state day: the choice made (the player's, else the character's own) and what it did. */
function legislativeLeadersEntry({
  api,
  entry,
  office,
  person,
  choice,
  recordIds,
  reasons,
}: EntryRun): StateChoice {
  const own = ownAttendance(api, person, stateDayParameter("attendanceDuty"));
  const chosen: StateChoice = choice ?? { kind: "attend", attend: own.attend };
  if (!choice) Object.assign(reasons, { duty: own.duty, traits: own.lean });
  if (chosen.kind !== "attend") throw new Error("Choose to meet or not.");
  if (chosen.attend)
    recordIds.push(
      ...spendTime(
        api,
        entry.holderId,
        office.officeId,
        legislativeLeaders(api, office.stateKey),
        `office-day:${entry.id}`,
      ),
    );
  return chosen;
}

/** Do (the player's choice) or simulate (the character's) one entry. */
export function actOn(
  api: CoreAPI,
  entry: StateDayEntry,
  choice?: StateChoice,
): StateEntryResult {
  const office = stateOfficeOf(api, entry.holderId);
  const person = api.state.people.get(entry.holderId);
  if (!office || !person)
    throw new Error(`${entry.holderId} holds no state office.`);
  const existing = table(api, "results").get(entry.id) as unknown as
    StateEntryResult | undefined;
  if (existing) return existing;
  const by = choice ? "player" : "character";
  const recordIds: string[] = [];
  const reasons: Record<string, number | string> = {};
  let chosen: StateChoice;
  const run: EntryRun = {
    api,
    entry,
    office,
    person,
    choice,
    recordIds,
    reasons,
  };
  switch (choice?.kind === "passed" ? "passed" : entry.kind) {
    case "passed":
      chosen = choice!;
      break;
    case "floor-session":
    case "committee":
    case "interim-committee":
    case "caucus":
      chosen = sittingEntry(run);
      break;
    case "district-office":
      chosen = districtOfficeEntry(run);
      break;
    case "appointment":
      chosen = appointmentEntry(run);
      break;
    case "executive-order":
      chosen = executiveOrderEntry(run);
      break;
    case "clemency":
      chosen = clemencyEntry(run);
      break;
    case "state-of-the-state":
      chosen = stateOfTheStateEntry(run);
      break;
    case "budget-proposal":
      chosen = budgetProposalEntry(run);
      break;
    case "legislative-leaders":
      chosen = legislativeLeadersEntry(run);
      break;
  }
  // The time the entry took, on the holder's day, when they were there
  // (office-hours-never-fill-an-officials-day).
  if (
    chosen.kind === "attend"
      ? chosen.attend
      : chosen.kind === "office-hours"
        ? chosen.hold
        : chosen.kind !== "passed"
  )
    chargeOfficeHours(
      api,
      entry.holderId,
      entryHours(api, entry.kind, entry.holderId),
      entry.id,
    );
  const result: StateEntryResult = {
    id: entry.id,
    holderId: entry.holderId,
    date: entry.date,
    kind: entry.kind,
    subject: entry.subject,
    stop: stopKindOf(api, entry),
    by,
    choice: chosen,
    recordIds,
    reasons,
  };
  table(api, "results").put(result as unknown as ModuleRow);
  officeHost.keep(api, {
    personId: entry.holderId,
    kind: entry.kind,
    how:
      choice?.kind === "budget" && choice.byRule
        ? "staff"
        : choice
          ? "did"
          : "own-choice",
    recordId: entry.id,
    position: null,
    detail: stateActDetail(chosen),
  });
  releaseHold(api, entry.id);
  table(api, "entries").remove(entry.id);
  api.emit({
    id: `office-act:${entry.id}`,
    date: api.state.date,
    kind: "office-act",
    personIds: [entry.holderId],
    placeId: lawChain(api).townPlaceId,
    source: {
      tag: entry.source.tag,
      citation: entry.source.citation,
      asOf: api.state.date,
      ...(entry.source.tag === "ESTIMATED"
        ? { estimatedFrom: "data/office-day/state-parameters.json" }
        : {}),
    },
    publicRecord: entry.kind !== "district-office",
    news: entry.kind === "state-of-the-state",
    facts: {
      entry: entry.kind,
      subject: entry.subject,
      by,
      choice: JSON.stringify(chosen),
    },
  });
  return result;
}

/** The leader of the member's own party in their chamber (the majority or minority leader). */
export function caucusLeader(api: CoreAPI, office: StateOffice): string | null {
  if (!api.state.modules.has(LEADERSHIP_MODULE_ID)) return null;
  const majority = leaderOf(api, office.officeId, "majority-leader");
  const minority = leaderOf(api, office.officeId, "minority-leader");
  const partyOf = (id: string | null) =>
    id
      ? members(api, office.officeId).find((t) => memberKey(t) === id)?.party
      : undefined;
  if (majority && partyOf(majority) === office.party) return majority;
  if (minority && partyOf(minority) === office.party) return minority;
  return majority ?? minority;
}

/** The legislature's leaders the governor deals with: each chamber's presiding officer and floor leaders. */
export function legislativeLeaders(
  api: CoreAPI,
  stateKey: string,
): readonly string[] {
  if (!api.state.modules.has(LEADERSHIP_MODULE_ID)) return [];
  const chambers = officesInJurisdiction(api, stateKey).filter((o) =>
    LEGISLATURE_KINDS.has(o.kind),
  );
  const out = new Set<string>();
  for (const chamber of chambers.sort((a, b) => a.id.localeCompare(b.id)))
    for (const id of [
      presidingOfficer(api, chamber.id),
      leaderOf(api, chamber.id, "majority-leader"),
      leaderOf(api, chamber.id, "minority-leader"),
    ])
      if (id) out.add(id);
  return [...out];
}

/** A person's strongest stances: what they'd make the State of the State about. */
export function ownPriorities(
  api: CoreAPI,
  person: Readonly<PersonState>,
): readonly { question: string; position: number }[] {
  const lean = personLean(api.state.people, person, 0);
  return PLATFORM_QUESTIONS.map((question) => ({
    question,
    stance: personStance(lean, question),
  }))
    .filter((q) => q.stance !== 0)
    .sort(
      (a, b) =>
        Math.abs(b.stance) - Math.abs(a.stance) ||
        a.question.localeCompare(b.question),
    )
    .slice(0, stateDayParameter("stateOfTheStateTopics"))
    .map((q) => ({ question: q.question, position: Math.sign(q.stance) }));
}

/**
 * The State of the State: the governor speaks to the legislature in joint
 * session, one call to act on each priority, and the town's residents who
 * follow a news outlet hear it through the press. The speech engine moves
 * each listener by the governor's standing with them.
 */
function stateOfTheState(
  api: CoreAPI,
  office: StateOffice,
  entry: StateDayEntry,
  stances: readonly { question: string; position: number }[],
): string[] {
  if (!api.state.modules.has(SPEECH_MODULE_ID)) return [];
  const chambers = officesInJurisdiction(api, office.stateKey).filter((o) =>
    LEGISLATURE_KINDS.has(o.kind),
  );
  const legislators = chambers.flatMap((c) =>
    members(api, c.id).map(memberKey),
  );
  const followers = outletsHere(api).flatMap((o) => followersOf(api, o.id));
  const audienceIds = [...new Set([...legislators, ...followers])]
    .filter((id) => id !== office.personId && api.state.people.get(id)?.alive)
    .sort();
  const ids: string[] = [];
  for (const stance of stances) {
    const id = `speech:state-of-the-state:${entry.id}:${stance.question}`;
    deliverSpeech(api, {
      id,
      speakerId: office.personId,
      placeId: lawChain(api).townPlaceId,
      topic: stance.question,
      desiredChange: stance.position > 0 ? "enact" : "repeal",
      audienceIds,
      occasion: { recordId: entry.id, kind: "state-of-the-state" },
    });
    ids.push(id);
  }
  return ids;
}

// ---------------------------------------------------------------- per diem

/** One month's per diem paid to a member: the ledger transfer and why. */
export interface PerDiemPaid {
  readonly id: string;
  readonly personId: string;
  readonly month: string;
  readonly days: number;
  readonly paidMinor: number;
  readonly shortMinor: number;
  readonly payerId: string;
  readonly citation: string;
}

export function perDiemPaidTo(
  api: CoreAPI,
  personId: string,
): readonly PerDiemPaid[] {
  return table(api, "perDiem").query("byPerson", [
    personId,
  ]) as unknown as PerDiemPaid[];
}

/**
 * Pays each member of the state's legislature their per diem for last month's
 * session days, by the place's basis: every calendar day in session, or each
 * session day they attended (the player's floor sessions as recorded; any
 * other member's by their own lean toward showing up).
 */
function payPerDiem(api: CoreAPI): Record<string, number> {
  const paidByLine: Record<string, number> = {};
  const stateKey = lawChain(api).stateKey;
  const rate = perDiemOf(stateKey, api.state.seed);
  if (!rate || rate.basis === "none" || rate.dailyMinor <= 0) return paidByLine;
  const today = api.state.date;
  const firstOfLast = `${addDays(makeIsoDate(today), -1).slice(0, 7)}-01`;
  const days: string[] = [];
  for (let d = firstOfLast; d < today; d = addDays(makeIsoDate(d), 1))
    if (sessionOn(stateKey, d)) days.push(d);
  if (!days.length) return paidByLine;
  const floorDays = days.filter((d) => {
    const w = weekday(d);
    return (
      w >= 1 && w <= 5 && stateWeek(stateKey).sessionWeek[w - 1] === "floor"
    );
  });
  const chambers = officesInJurisdiction(api, stateKey).filter((o) =>
    LEGISLATURE_KINDS.has(o.kind),
  );
  const payer = stateTreasury(api, stateKey);
  const accounts = api.accounts();
  for (const chamber of chambers)
    for (const term of members(api, chamber.id)) {
      const id = memberKey(term);
      const person = api.state.people.get(id);
      if (!person?.alive) continue;
      // Only the days they held the seat (a member seated mid-month).
      const served = (d: string) => d >= term.startDate;
      let count: number;
      if (rate.basis === "calendar-day-in-session")
        count = days.filter(served).length;
      else {
        const own = ownAttendance(
          api,
          person,
          stateDayParameter("attendanceDuty"),
        ).attend;
        count = floorDays.filter((d) => {
          const recorded = table(api, "attendance").get(
            `${id}:${d}`,
          ) as unknown as { attended: boolean } | undefined;
          return served(d) && (recorded?.attended ?? own);
        }).length;
      }
      if (count <= 0) continue;
      const transferId = `per-diem:${id}:${firstOfLast.slice(0, 7)}`;
      if (table(api, "perDiem").get(transferId)) continue;
      const citation = `${count} session days at ${rate.dailyMinor} a day (${rate.basis}). ${rate.citation}`;
      const receipt = accounts.transfer({
        id: transferId,
        from: accounts.main(payer),
        to: accounts.main(id),
        amountMinor: count * rate.dailyMinor,
        reasonKey: "official.per-diem",
        partial: true,
        source: {
          tag: rate.tag,
          asOf: today,
          citation,
          ...(rate.estimatedFrom ? { estimatedFrom: rate.estimatedFrom } : {}),
        },
      });
      const line = lineForPost("state", `office:${term.seatId}`);
      paidByLine[line] = (paidByLine[line] ?? 0) + receipt.paidMinor;
      table(api, "perDiem").put({
        id: transferId,
        personId: id,
        month: firstOfLast.slice(0, 7),
        days: count,
        paidMinor: receipt.paidMinor,
        shortMinor: receipt.shortMinor,
        payerId: payer,
        citation,
      } satisfies PerDiemPaid as unknown as ModuleRow);
    }
  return paidByLine;
}

// ---------------------------------------------------------------- shared engine lifecycle

const table = (api: CoreAPI, name: string) =>
  api.moduleState(OFFICE_DAY_STATE_MODULE_ID).table(name);

/**
 * Whether an entry set the evening before is still a duty: its office is still
 * held, the cabinet post it would fill is still open, and the prisoner whose
 * petition it is still lives and serves.
 */
function stillStands(
  api: CoreAPI,
  office: StateOffice | null | undefined,
  entry: StateDayEntry,
): boolean {
  if (!office || (entry as { termId?: string }).termId !== office.termId)
    return false;
  if (entry.kind === "appointment")
    return statePostsToFill(api, entry.holderId).some(
      (post) => post.key === entry.subject,
    );
  if (entry.kind === "clemency")
    return petitioners(api, office.stateKey).some(
      (row) => row.id === entry.subject,
    );
  return true;
}

/** Takes the player's entries that are no longer duties off the record, with the stops they set. */
export function dropFallen(api: CoreAPI, holderId: string): void {
  const office = stateOfficeOf(api, holderId);
  for (const entry of table(
    api,
    "entries",
  ).rows() as unknown as StateDayEntry[])
    if (
      !table(api, "results").get(entry.id) &&
      !stillStands(api, office, entry)
    ) {
      releaseHold(api, entry.id);
      table(api, "entries").remove(entry.id);
    }
}

/** Today's scheduled entries for a holder, waiting on the player or the character. */
export function waitingEntries(
  api: CoreAPI,
  holderId: string,
): readonly (StateDayEntry & { readonly stop: string | null })[] {
  const office = stateOfficeOf(api, holderId);
  return (
    table(api, "entries").query("byHolder", [
      holderId,
    ]) as unknown as (StateDayEntry & { stop: string | null })[]
  )
    .filter(
      (e) => !table(api, "results").get(e.id) && stillStands(api, office, e),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** The player does one waiting entry with their own choice. */
export function doEntry(
  api: CoreAPI,
  entryId: string,
  choice: StateChoice,
): StateEntryResult {
  const entry = table(api, "entries").get(entryId) as unknown as
    StateDayEntry | undefined;
  if (!entry || table(api, "results").get(entryId))
    throw new Error(`No entry ${entryId} is waiting.`);
  return actOn(api, entry, choice);
}

export function resultsOf(
  api: CoreAPI,
  holderId: string,
): readonly StateEntryResult[] {
  return (
    table(api, "results").query("byHolder", [
      holderId,
    ]) as unknown as StateEntryResult[]
  )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** The evening before: tomorrow's entries for the player, if they hold a state office. */
function scheduleTomorrow(api: CoreAPI): void {
  const playerId = controlled(api);
  if (!playerId) return;
  const office = stateOfficeOf(api, playerId);
  if (!office) return;
  const tomorrow = addDays(makeIsoDate(api.state.date), 1);
  const stops = stopsOf(api, playerId);
  for (const entry of stateDay(api, office, tomorrow)) {
    if (
      table(api, "entries").get(entry.id) ||
      table(api, "results").get(entry.id)
    )
      continue;
    const kind = stopKindOf(api, entry);
    if (kind && stops[kind])
      holdPlayerAt(api, {
        recordId: entry.id,
        date: entry.date,
        minuteOfDay: stateDayParameter("holdMinute"),
        reasonKey: `office-day.${kind}`,
        source: {
          ...entry.source,
          asOf: api.state.date,
          ...(entry.source.tag === "ESTIMATED"
            ? { estimatedFrom: "state-parameters.json" }
            : {}),
        },
      });
    table(api, "entries").put({
      ...entry,
      termId: office.termId,
      stop: kind && stops[kind] ? kind : null,
    } as unknown as ModuleRow);
  }
}

/**
 * The hours one entry of the office day takes from its holder's day
 * (office-hours-never-fill-an-officials-day): a floor day is the whole session
 * day at the Capitol (`legislatureSessionDayHours`, which holds that day's
 * committee and caucus); a committee, caucus or leaders' meeting on its own
 * is its length (`meetingHours`); anything else is a day at the post for an
 * official whose office is their job (`postDayHours`), and none for one who
 * keeps their own job beside it.
 */
function entryHours(
  api: CoreAPI,
  kind: StateEntryKind,
  holderId: string,
): number {
  if (kind === "floor-session")
    return campaignParameter("legislatureSessionDayHours");
  if (
    kind === "committee" ||
    kind === "interim-committee" ||
    kind === "caucus" ||
    kind === "legislative-leaders"
  )
    return stateDayParameter("meetingHours");
  return holdsPost(api, holderId) ? stateDayParameter("postDayHours") : 0;
}

/** Whether a person's office is their job: the salaried post official-pay seats them in. */
function holdsPost(api: CoreAPI, personId: string): boolean {
  const jobId = api.state.people.get(personId)?.jobId;
  const job = jobId ? (api.state as CoreState).jobs.get(jobId) : undefined;
  return (
    !!job &&
    job.endsAt === undefined &&
    job.id.startsWith("job:office:") &&
    job.hoursDaily === 0
  );
}

/**
 * Each state officeholder's office hours today, from the office day's own
 * entries for the date (`stateDay`), for every full person holding a seat in
 * the town's state legislature or its governorship: the longest entry they
 * sat through, none for an entry their record shows them away from. A
 * weekday is at least a day at the post for a salaried officeholder, unless
 * their record shows them away from that day's floor.
 */
function stateOfficeHoursToday(api: CoreAPI): ReadonlyMap<string, OfficeTime> {
  const out = new Map<string, OfficeTime>();
  // The office-time readers are shared across worlds in the process. A
  // world contributes state-office time only if it opened the state office day.
  if (
    !api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID) ||
    !api.state.modules.has(LAWS_MODULE_ID) ||
    !api.state.modules.has(OFFICES_MODULE_ID)
  )
    return out;
  const stateKey = lawChain(api).stateKey;
  if (!stateKey) return out;
  const date = api.state.date;
  const day = weekday(date);
  const workday = day >= 1 && day <= 5;
  for (const row of officesInJurisdiction(api, stateKey)) {
    if (
      row.level !== "state" ||
      !(LEGISLATURE_KINDS.has(row.kind) || row.kind === "governor")
    )
      continue;
    for (const term of servingTermsOfOffice(api, row.id)) {
      const personId = term.personId;
      if (!personId || !api.state.people.get(personId)?.alive) continue;
      const office = stateOfficeOf(api, personId);
      if (!office || office.officeId !== row.id) continue;
      let hours = 0;
      let sourceId = "";
      let away = false;
      for (const entry of stateDay(api, office, date)) {
        const result = table(api, "results").get(entry.id) as unknown as
          StateEntryResult | undefined;
        if (result?.choice.kind === "attend" && !result.choice.attend) {
          away ||= entry.kind === "floor-session";
          continue;
        }
        const spent = entryHours(api, entry.kind, personId);
        if (spent > hours) {
          hours = spent;
          sourceId = entry.id;
        }
      }
      // A weekday at the post, unless they stayed away from the day's floor.
      if (
        workday &&
        !away &&
        holdsPost(api, personId) &&
        stateDayParameter("postDayHours") > hours
      ) {
        hours = stateDayParameter("postDayHours");
        sourceId = `post:${api.state.people.get(personId)!.jobId}`;
      }
      if (hours > 0) out.set(personId, { hours, sourceId });
    }
  }
  return out;
}

/** The morning: what the player hasn't done of today's entries, the character does. */
function liveToday(api: CoreAPI): void {
  const playerId = controlled(api);
  if (!playerId) return;
  dropFallen(api, playerId);
  const scheduled = (
    table(api, "entries").rows() as unknown as (StateDayEntry & {
      stop: string | null;
    })[]
  )
    .filter((e) => !table(api, "results").get(e.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  for (const entry of scheduled)
    if (entry.date <= api.state.date) actOn(api, entry);
}

/**
 * A governor who is not the player takes up the week's petition for clemency
 * on the review day, from their own temperament and the share of the term
 * served (the same rule `actOn` gives the character), where their state's
 * law lets the governor decide and a prisoner of that state is serving. Only
 * the petition is taken up; the governor's other days stay the player's.
 */
function computerGovernorsDay(api: CoreAPI): void {
  const today = api.state.date;
  if (weekday(today) !== stateDayParameter("clemencyReviewWeekday")) return;
  for (const personId of worldGovernors(api)) {
    const office = stateOfficeOf(api, personId);
    if (office?.role !== "governor") continue;
    if (!petitioners(api, office.stateKey).length) continue;
    for (const entry of stateDay(api, office, today))
      if (entry.kind === "clemency" && !table(api, "results").get(entry.id))
        actOn(api, entry);
  }
}

/** The governors the player does not control, in order, as every engine reads a seat's holder. */
function worldGovernors(api: CoreAPI): string[] {
  const playerId = controlled(api);
  const governors = new Set<string>();
  for (const term of servingTerms(api)) {
    // A governor seated after the opening (a successor in line, a race's
    // winner) is a person from the first day the office acts: their seat is
    // read here, as every other engine reads a seat's holder. Another
    // place's governor stays a named official on the term until the player
    // meets or opens them.
    const office = officeById(api, term.officeId);
    if (office?.kind !== "governor") continue;
    const held =
      term.personId || isOutsideOffice(api, office)
        ? term
        : holderOf(api, term);
    if (held.personId) governors.add(held.personId);
  }
  return [...governors]
    .sort()
    .filter((id) => id !== playerId && api.state.people.get(id)?.alive);
}

/**
 * On the first of each month, each governor the player does not control whose
 * State of the State falls in the month has it put on the calendar for its
 * day: the same date rule the player's governor's day uses (the session's
 * convening and the days after it), so a world governor and a played one
 * speak on the same kind of day. The calendar gives it on the day itself.
 */
export function scheduleGovernorAddresses(api: CoreAPI): void {
  if (!api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)) return;
  const today = api.state.date;
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const monthEnd = addDays(
    makeIsoDate(
      month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, "0")}-01`,
    ),
    -1,
  );
  const calendar = api.moduleCalendar(OFFICE_DAY_STATE_MODULE_ID);
  for (const personId of worldGovernors(api)) {
    const office = stateOfficeOf(api, personId);
    if (office?.role !== "governor") continue;
    const first = firstWindow(office.stateKey, year);
    if (!first) continue;
    const date = addDays(
      makeIsoDate(first.window.conveneAt),
      stateDayParameter("stateOfTheStateDaysAfterConvening"),
    );
    if (date < today || date > monthEnd) continue;
    // The address belongs to the governor's seat, not to whoever holds it on the
    // first: a governor who leaves before the day is replaced by a successor who
    // gives it, so the day reads the seat's holder (`governorAddressDay`).
    const key = `governor-address:${office.officeId}:${date}`;
    if (calendar.get(key)) continue;
    calendar.schedule({
      key,
      date,
      kind: "governor-address",
      source: {
        tag: "ESTIMATED",
        estimatedFrom:
          "Each state's own session calendar (the first window's convening date)",
        citation: `The State of the State, ${office.stateKey}: ${stateDayParameter("stateOfTheStateDaysAfterConvening")} days after the session convenes`,
        asOf: today,
      },
      sourceRecordIds: [office.officeId],
      payload: { officeId: office.officeId },
    });
  }
}

/** The day a world governor's address comes: the governor gives it as the character gives their own. */
function governorAddressDay(
  api: CoreAPI,
  work: Readonly<ModuleCalendarWork>,
): void {
  if (work.kind !== "governor-address") return;
  const officeId = (work.payload as { officeId?: string } | undefined)
    ?.officeId;
  if (!officeId) return;
  // The seat's holder today, as every engine reads a seat: a successor seated
  // after the schedule was made gives the address.
  const office = worldGovernors(api)
    .map((id) => stateOfficeOf(api, id))
    .find((o) => o?.role === "governor" && o.officeId === officeId);
  if (!office) return;
  const entry = stateDay(api, office, work.date).find(
    (e) => e.kind === "state-of-the-state",
  );
  if (entry && !table(api, "results").get(entry.id)) actOn(api, entry);
}

/** Seat the day's entries for a player just seated in a state office (the dev start, or taking office). */
export function startStateDay(api: CoreAPI): void {
  releaseClosedFloorHolds(api);
  scheduleTomorrow(api);
  holdForFloorVotes(api);
}

interface FloorHoldRow {
  readonly id: string;
  readonly billId: string;
  readonly date: string;
}

const floorHoldId = (billId: string, date: string) =>
  `state-floor:${billId}:${date}`;

/** The evening before a floor day: each bill on tomorrow's floor that the player votes holds them. */
function holdForFloorVotes(api: CoreAPI): void {
  const playerId = controlled(api);
  if (!playerId) return;
  const office = stateOfficeOf(api, playerId);
  if (office?.role !== "legislator") return;
  if (!stopsOf(api, playerId)["state-floor-vote"]) return;
  const tomorrow = addDays(makeIsoDate(api.state.date), 1);
  // The floor is heard a day ahead of the roll, so the scene plays on the day
  // before and never after the vote (Words lead, Nov 14): the debate is
  // recorded the evening before the day before.
  for (const bill of floorAgendaOn(api, addDays(tomorrow, 1)))
    for (const chamber of chambersOf(api, bill))
      if (members(api, chamber).some((term) => memberKey(term) === playerId))
        holdFloorDebate(api, bill.id, chamber);
  for (const bill of floorAgendaOn(api, tomorrow)) {
    const sits = chambersOf(api, bill).some((chamber) =>
      members(api, chamber).some((term) => memberKey(term) === playerId),
    );
    const id = floorHoldId(bill.id, tomorrow);
    if (
      !sits ||
      table(api, "floorHolds").get(id) ||
      memberChoiceOn(api, bill.id, playerId)
    )
      continue;
    const held = holdPlayerAt(api, {
      recordId: id,
      date: tomorrow,
      minuteOfDay: stateDayParameter("holdMinute"),
      reasonKey: "office-day-state.floor-vote",
      source: { tag: "SOURCED", citation: bill.id, asOf: api.state.date },
      voteOn: bill.id,
    });
    if (held) {
      table(api, "floorHolds").put({
        id,
        billId: bill.id,
        date: tomorrow,
      } as unknown as ModuleRow);
      // The floor speaks before the roll: for and against, heard before the player votes.
      for (const chamber of chambersOf(api, bill))
        if (members(api, chamber).some((term) => memberKey(term) === playerId))
          holdFloorDebate(api, bill.id, chamber);
    }
  }
}

/** The holds a floor day has passed are released with it. */
function releaseClosedFloorHolds(api: CoreAPI): void {
  for (const row of table(
    api,
    "floorHolds",
  ).rows() as unknown as FloorHoldRow[])
    if (row.date <= api.state.date) {
      releaseHold(api, row.id);
      table(api, "floorHolds").remove(row.id);
    }
}

/** The bills holding the state legislator's clock for their own floor vote. */
export function stateFloorHolds(api: CoreAPI): readonly string[] {
  return (table(api, "floorHolds").rows() as unknown as FloorHoldRow[])
    .map((row) => row.billId)
    .sort();
}

/** The player votes on a bill on tomorrow's floor (or leaves it to the character). */
export function voteOnStateFloor(
  api: CoreAPI,
  personId: string,
  billId: string,
  vote: "yes" | "no" | "abstain" | "own",
): void {
  const row = (
    table(api, "floorHolds").rows() as unknown as FloorHoldRow[]
  ).find((held) => held.billId === billId);
  if (!row) throw new Error("No floor vote on that bill is holding you.");
  // Left to the character, the vote is cast the way the character decides it for any member: from their own position.
  if (vote === "own") castOwnPositionVote(api, billId, personId);
  else castMemberVote(api, billId, personId, vote);
  releaseHold(api, row.id);
  table(api, "floorHolds").remove(row.id);
}

/** What the state day adds to the office day: its acts and their hours, offers, effects and daily and monthly steps. */
const STATE_LEVEL: {
  readonly acts: readonly ActionDefinition[];
  readonly parameters: CoreData["parameters"];
  readonly providers: NonNullable<CoreModule["offerProviders"]>;
  readonly handlers: NonNullable<CoreModule["effectHandlers"]>;
  readonly onDay: (api: CoreAPI) => void;
  readonly onAfterDay: (api: CoreAPI) => void;
  readonly onMonth: (api: CoreAPI) => void;
} = {
  acts: ["state-office-entry"].map(
    (id) =>
      ({
        id,
        actKinds: ["commit", "follow-rules", "engage"],
        goalKinds: ["change-condition"],
        need: "safety",
        effortParameter: "stateOfficeEntryHours",
        effectParameter: "one",
        targetKind: "state-office-entry",
        effect: id,
        emotion: {
          moodMultiplierParameter: "one",
          stressMultiplierParameter: "one",
        },
      }) satisfies ActionDefinition,
  ),
  parameters: {
    stateOfficeEntryHours: {
      value: stateDayParameter("meetingHours"),
      tag: "ESTIMATED",
      citation: PARAMETERS["meetingHours"]!.source,
      estimatedFrom: "state-parameters.json:meetingHours",
      spread: {
        low: 1,
        high: 4,
        unit: "hours",
        citation: PARAMETERS["meetingHours"]!.source,
      },
    },
  },
  providers: {
    "state-office-entry": (api, actor, action) => {
      if (actor.id !== controlled(api)) return [];
      return (
        waitingEntries(api, actor.id)
          // One that stops the player waits for their answer, not the character's.
          .filter((entry) => entry.date === api.state.date && !entry.stop)
          .map((entry) => ({
            definition: action,
            targetId: entry.id,
            availableHours: api.parameter(action.effortParameter),
          }))
      );
    },
  },
  handlers: {
    "state-office-entry": (api, actorId, offer) => {
      const entry = waitingEntries(api, actorId).find(
        (row) => row.id === offer.targetId,
      );
      if (entry) actOn(api, entry);
    },
  },
  onDay(api) {
    liveToday(api);
    computerGovernorsDay(api);
  },
  onAfterDay: startStateDay,
  onMonth: scheduleGovernorAddresses,
};

export const OFFICE_DAY_STATE_MODULE: CoreModule = {
  id: OFFICE_DAY_STATE_MODULE_ID,
  // What the state day adds to what may stop the player.
  stopKinds: [
    { kind: "own-hearing", byDefault: true },
    { kind: "state-of-the-state", byDefault: true },
    // A vote on the floor of the player's own chamber: the engine never votes for the player.
    { kind: "state-floor-vote", byDefault: true },
    // An order the governor's staff brings for signature: issued or set aside by the player, not the character.
    { kind: "executive-order", byDefault: true },
    // A cabinet post that stands open: the governor the player plays names who fills it.
    { kind: "appointment", byDefault: true },
    // The state budget the governor sends the legislature: the player writes the lines, the character does not.
    { kind: "budget-proposal", byDefault: true },
    // A prisoner's petition. Off until the question says what they did and what they have served (CTO, Dec 23, 2026).
    { kind: "clemency", byDefault: false },
    // A legislator's day at the district office with cases open.
    { kind: "district-office", byDefault: true },
    // The routine sittings and meetings: only when the player asks.
    { kind: "committee", byDefault: false },
    { kind: "caucus", byDefault: false },
    { kind: "legislative-leaders", byDefault: false },
  ],
  // The state level's acts: offers and effects, the office day's, the month's and the after-day's steps, and the acts' rows in the core's data.
  offerProviders: STATE_LEVEL.providers,
  effectHandlers: STATE_LEVEL.handlers,
  onOfficeDay: STATE_LEVEL.onDay,
  onOfficeAfterDay: STATE_LEVEL.onAfterDay,
  onMonth: STATE_LEVEL.onMonth,
  dataFor: (data) =>
    extendData(data, {
      actions: STATE_LEVEL.acts,
      parameters: STATE_LEVEL.parameters,
    }),
  // A chamber's committees and caucuses sit on the chamber's own days.
  sittingCalendar: ROOMS,
  // The per diem a state legislator is owed, which the treasury pays at its close (`linePayments`).
  linePayments: perDiemLinePayments,
  // The hours a state legislator's session, committee and caucus days take from their day.
  officeTime: stateOfficeHoursToday,
  state: {
    schemaVersion: 1,
    tables: {
      entries: { indexes: { byHolder: { fields: ["holderId"] } } },
      results: { indexes: { byHolder: { fields: ["holderId"] } } },
      attendance: {},
      /** A bill on tomorrow's floor that holds the player for their own vote. */
      floorHolds: {},
      leaderRequests: { indexes: { byBill: { fields: ["billId"] } } },
      perDiem: { indexes: { byPerson: { fields: ["personId"] } } },
    },
  },
  // The shared office-day engine drives the lifecycle below; a world governor's address comes on its calendar day.
  onCalendarWork: governorAddressDay,
  // What the world's legislating asks the office day: a leader's hearing for a new bill, and whether a leader refused one.
  billIntroduced: leaderHearingAsked,
  leaderRefusalReader: leaderRefused,
};

// The treasury pays these obligations after revenue arrives and before residual spending.
function perDiemLinePayments(
  api: CoreAPI,
  gov: GovernmentRow,
): Record<string, number> {
  return api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID) &&
    gov.level === "state" &&
    gov.id === lawChain(api).stateKey
    ? payPerDiem(api)
    : {};
}

export function openOfficeDayState(core: CoreState): void {
  if (!core.modules.has(OFFICE_DAY_STATE_MODULE_ID))
    registerModule(core, OFFICE_DAY_STATE_MODULE);
}

/**
 * The seat a state officeholder holding the town would sit in: the
 * governorship, or the town's own seat in the lower (or only) chamber, else
 * the upper. Null where the offices data seats no such chamber for the town
 * (a territory whose legislature's districts aren't in the data).
 */
export function seatCoveringTown(
  api: CoreAPI,
  role: StateRole,
  chamberKind?: string,
): { office: OfficeRow; seat: { id: string } } | null {
  const kinds =
    role === "governor"
      ? ["governor"]
      : chamberKind
        ? [chamberKind]
        : ["legislature-lower", "legislature-unicameral", "legislature-upper"];
  const chambers = officesInJurisdiction(api, lawChain(api).stateKey)
    .filter((o) => kinds.includes(o.kind))
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  for (const office of chambers) {
    const seat = officeSeats(api, office.id)
      .filter((s) => s.coversTown)
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    if (seat) return { office, seat };
  }
  return null;
}

/**
 * Dev mode's custom start as a sitting state officeholder (the package's
 * "custom start as a sitting officeholder"): the serving holder's term ends
 * and the player serves out the rest of it, as a winner takes office; the
 * officials and pay engines read the took-office event. A legislator takes
 * the town's own seat in the chamber. The seat is put through the offices
 * engine's own term writer (`seatTerm`), as a winner's is.
 */
export function seatPlayerInStateOffice(
  api: CoreAPI,
  input: {
    readonly personId: string;
    readonly role: StateRole;
    /** For a legislator: the chamber kind; the lower or only chamber by default. */
    readonly chamberKind?: string;
  },
): StateOffice {
  const person = api.state.people.get(input.personId);
  if (!person?.alive) throw new Error(`No living person ${input.personId}.`);
  const stateKey = lawChain(api).stateKey;
  const found = seatCoveringTown(api, input.role, input.chamberKind);
  if (!found)
    throw new Error(`No ${input.role} seat in ${stateKey} covers the town.`);
  const { office, seat } = found;
  const date = api.state.date;
  const previous = termOnSeat(api, seat.id);
  seatTerm(api, {
    seatId: seat.id,
    officeId: office.id,
    termId: `term:${seat.id}:${date}:dev-start`,
    personId: person.id,
    identity: {
      givenName: person.givenName,
      familyName: person.familyName,
      gender: "recorded",
      birthDate: person.birthDate,
      homeState: stateKey,
    },
    // The seat's party stands until the dev start reads the player's own.
    party: previous?.party ?? null,
    startDate: date,
    endDate: previous?.endDate ?? null,
    endEstimated: previous?.endEstimated ?? true,
    reached: "dev start as a sitting officeholder",
    endsServingBecause: "dev start: the player took the seat",
    tookOffice: {
      placeId: lawChain(api).townPlaceId,
      source: {
        tag: "ESTIMATED",
        citation: "Dev mode custom start as a sitting officeholder",
        asOf: date,
        estimatedFrom: "Dev mode custom start as a sitting officeholder",
      },
      news: false,
      facts: { office: office.id, seatId: seat.id, winnerId: person.id },
    },
  });
  const held = stateOfficeOf(api, person.id);
  if (!held) throw new Error("The seat did not take.");
  if (api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)) scheduleTomorrow(api);
  return held;
}

/** The governor's choice of a named appointee, through the executive's confirmation and payroll. */
export function appointGovernor(api: CoreAPI, post: string, personId?: string) {
  const executiveId = controlled(api);
  if (!executiveId || stateOfficeOf(api, executiveId)?.role !== "governor")
    throw new Error("Control the sitting governor to appoint a post.");
  const row = appointStatePost(api, { executiveId, post, personId });
  officeHost.keep(api, {
    personId: executiveId,
    kind: "appointment",
    how: personId ? "did" : "own-choice",
    recordId:
      row?.id ??
      `nomination:${lawChain(api).stateKey}:${post}:${personId ?? "own-choice"}:${api.state.date}`,
    position: null,
    detail: row
      ? `${row.identity ? `${row.identity.givenName} ${row.identity.familyName}` : row.holderId}${row.confirmation ? `; ${row.confirmation.yes} to ${row.confirmation.no}` : ""}`
      : "not-appointed",
  });
  // The post is filled, so the day's entry to fill it is no duty any more.
  dropFallen(api, executiveId);
  return row;
}

const LEADER_DECISION = "office-day-state.leader-request";

/**
 * A state legislator other than the player who has just drafted a bill asks
 * their chamber's agenda-setter for a hearing; the leader answers from the
 * party, their tie to the member and their own traits. Registered with the
 * legislating engine, which calls it as each filed change becomes a bill.
 */
function leaderHearingAsked(api: CoreAPI, billId: string): void {
  if (!api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID)) return;
  const bill = billOf(api, billId);
  if (!bill || bill.status !== "drafted") return;
  if (bill.sponsorId === controlled(api)) return;
  const office = stateOfficeOf(api, bill.sponsorId);
  if (!office || office.role !== "legislator") return;
  if (bill.bodyOfficeId !== office.officeId) return;
  if (!hasSitting(api, office.officeId)) return;
  const leaderId =
    leaderOf(api, office.officeId, "majority-leader") ??
    presidingOfficer(api, office.officeId);
  if (
    !leaderId ||
    leaderId === bill.sponsorId ||
    !api.state.people.get(leaderId)
  )
    return;
  askLeaderForHearing(api, bill.sponsorId, billId, { schedule: false });
}

/**
 * How far a bill runs against the person's own position, 0 to 1: the
 * strongest opposition on any question it moves (their stance, on the scale
 * members vote by, against the way the bill moves it); 0 for a bill with no
 * question in it or none they oppose.
 */
function crossesLeader(
  api: CoreAPI,
  leaderId: string,
  bill: { readonly provisions: readonly Provision[] },
): number {
  let worst = 0;
  for (const p of bill.provisions) {
    if (p.kind !== "policy-question" || !p.question) continue;
    const stance =
      officialStance(api, leaderId, p.question) ??
      personStance(leanOf(api, leaderId), p.question);
    worst = Math.max(worst, -Math.sign(p.value) * stance);
  }
  return Math.min(1, worst);
}

/** A member's request to the floor leader to schedule their bill, and the leader's answer with the reasons. */
export interface LeaderRequestRow {
  readonly id: string;
  readonly memberId: string;
  readonly billId: string;
  readonly leaderId: string;
  readonly date: string;
  readonly granted: boolean;
  /** The sitting the bill was put on when the leader agreed. */
  readonly scheduledFor: string | null;
  readonly reasons: Readonly<Record<string, number>>;
  /**
   * Set when the member came back with something the leader accepted (a
   * favor, or backing the leader's own item): the deal the leader weighed and
   * the earlier refusal's reasons, so the new answer can be traced to it.
   */
  readonly offer?: {
    readonly kind: string;
    readonly obligationId: string;
    readonly earlierReasons: Readonly<Record<string, number>>;
  };
}

/**
 * A member asks their chamber's majority leader, who sets the floor's agenda,
 * to schedule a bill. The leader answers from their party, their tie to the
 * member and their own traits; a yes puts the bill on the body's next sitting
 * (the legislature's own scheduling), a no leaves it off, and either way the
 * request keeps the leader's reasons.
 */
export function askLeaderForHearing(
  api: CoreAPI,
  memberId: string,
  billId: string,
  options?: { readonly schedule?: boolean },
): LeaderRequestRow {
  const id = `leader-request:${billId}`;
  const existing = table(api, "leaderRequests").get(id) as unknown as
    LeaderRequestRow | undefined;
  // A granted request stands; a refused one is read again only when the
  // member has since made the leader an offer the leader accepted.
  const accepted =
    existing && !existing.granted
      ? acceptedLeaderOffer(api, existing)
      : undefined;
  if (existing && !accepted) return existing;
  const office = stateOfficeOf(api, memberId);
  if (!office || office.role !== "legislator")
    throw new Error(`${memberId} holds no state legislative seat.`);
  const bill = billOf(api, billId);
  if (!bill || bill.status !== "drafted")
    throw new Error(`${billId} is not waiting for a vote.`);
  if (bill.bodyOfficeId !== office.officeId)
    throw new Error(`${billId} is before another chamber.`);
  // A partisan chamber's majority leader sets the floor's agenda; a
  // nonpartisan unicameral body has only its speaker.
  const leaderId =
    leaderOf(api, office.officeId, "majority-leader") ??
    presidingOfficer(api, office.officeId);
  const leader = leaderId ? api.state.people.get(leaderId) : undefined;
  if (!leaderId || !leader)
    throw new Error("The chamber has no one who sets its agenda.");
  const leaderParty = members(api, office.officeId).find(
    (t) => memberKey(t) === leaderId,
  )?.party;
  const reasons = {
    party:
      (leaderParty === office.party ? 1 : -1) *
      stateDayParameter("leaderRequestPartyWeight"),
    tie:
      closenessBetween(api.state as CoreState, leaderId, memberId) *
      stateDayParameter("leaderRequestTieWeight"),
  };
  const offered = accepted
    ? stateDayParameter(
        accepted.kind === "back-their-item"
          ? "leaderRequestBackingWeight"
          : "leaderRequestFavorWeight",
      )
    : 0;
  const bare = reasons.party + reasons.tie + offered;
  // A party carries its own members' bills: the leader's temperament weighs
  // on one only as far as that bill runs against the leader's own position
  // on its questions (0 where it does not, 1 at their full opposite), so a
  // stubborn leader cannot shut the floor to their own side wholesale. A
  // bill from the other side meets the temperament whole.
  const crossing =
    leaderParty === office.party ? crossesLeader(api, leaderId, bill) : 1;
  const traits =
    crossing *
    leanedTerm(api.state, leader, LEADER_DECISION, "grant", "refuse", bare);
  const granted = bare + traits > 0;
  const schedule = options?.schedule ?? true;
  const already = schedule
    ? api.moduleCalendar(LEGISLATURE_MODULE_ID).get(voteKeyOf(bill))
    : undefined;
  const row: LeaderRequestRow = {
    id,
    memberId,
    billId,
    leaderId,
    date: api.state.date,
    granted,
    scheduledFor: granted
      ? schedule
        ? (already?.date ?? scheduleVote(api, billId))
        : null
      : null,
    reasons: { ...reasons, ...(accepted ? { offer: offered } : {}), traits },
    ...(accepted
      ? {
          offer: {
            kind: accepted.kind,
            obligationId: accepted.obligationId,
            earlierReasons: existing!.reasons,
          },
        }
      : {}),
  };
  table(api, "leaderRequests").put(row as unknown as ModuleRow);
  return row;
}

// The leader's refused answer keeps the bill off the floor's own order.
function leaderRefused(api: CoreAPI, billId: string): boolean {
  return (
    api.state.modules.has(OFFICE_DAY_STATE_MODULE_ID) &&
    (
      table(api, "leaderRequests").get(
        `leader-request:${billId}`,
      ) as unknown as LeaderRequestRow | undefined
    )?.granted === false
  );
}

/**
 * The member has just offered a deal on a bill whose request the leader
 * refused: the leader reads the answer again with what they were offered.
 * Nothing happens for a bill with no refused request.
 */
export function reanswerLeaderRequest(
  api: CoreAPI,
  memberId: string,
  billId: string,
): LeaderRequestRow | undefined {
  const held = table(api, "leaderRequests").get(
    `leader-request:${billId}`,
  ) as unknown as LeaderRequestRow | undefined;
  if (!held || held.granted) return undefined;
  return askLeaderForHearing(api, memberId, billId);
}

/**
 * The deal the bill's leader accepted from the member after the leader
 * refused the request: its kind and the obligation the member now owes
 * (legislature `offerDeal` records both), or nothing.
 */
function acceptedLeaderOffer(
  api: CoreAPI,
  refused: LeaderRequestRow,
): { kind: string; obligationId: string } | undefined {
  const bill = billOf(api, refused.billId);
  if (!bill) return undefined;
  const deal = bill.deals
    .map((d, index) => ({ d, index }))
    .filter(
      ({ d }) =>
        d.memberId === refused.leaderId &&
        d.status === "accepted" &&
        d.kind !== "amend" &&
        d.date >= refused.date,
    )
    .at(-1);
  if (!deal) return undefined;
  const obligationId = `obligation:${bill.id}:${refused.leaderId}:${deal.index}`;
  return { kind: deal.d.kind, obligationId };
}
