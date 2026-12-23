/**
 * Constituent cases (M3-08, simple): residents bring real problems from their
 * own records to an official, who helps or doesn't, and it changes how they
 * see that official.
 *
 * Problems come from records, never a roll: an adult under retirement age
 * with no job and a thin cushion (savings against their living costs), or a
 * worker paid under the minimum wage in force. At each local office's
 * regular office hours (a tunable count a month), a resident with a problem
 * decides to come when how hard it presses on them, with how ready they are
 * to reach out, outweighs the effort; they go to the official they know best.
 * The official's office handles it: the player decides with `handleCase`;
 * otherwise their staffer handles it (as well as their own work goes), or
 * with no staff the office decides by the official's own sense of duty, within
 * a few days. Helping a wage complaint refers it to the labor standards
 * office, which raises the pay to the floor; helping a job seeker refers them
 * to the workforce office. Either way the resident's view of the official
 * moves, as a cause their next ballot reads.
 */
import { ageInYears, addDaysText as addDays } from "../kernel/dates";
import { coreAPI, fillInPerson, registerModule } from "../state";
import { fundBalance } from "../counted-money-reads";
import { closenessBetween } from "../closeness";
import { engagementOf } from "./campaigns";
import type {
  CoreAPI,
  CoreModule,
  CoreState,
  PersonId,
  PersonState,
} from "../types";
import type { ModuleCalendarWork } from "../module-calendar";
import type { ModuleRow } from "../module-data";
import { campaignParameter } from "../campaign-data";
import {
  decisionLean,
  decisionTraitWeight,
  leanedYes,
} from "../trait-decisions";
import { lawChain, lawInForce } from "./laws-reads";
import { raiseOne } from "../wage-floor";
import type { TermRow } from "./offices";
import { townSeats } from "../offices-reads";
import { impressionOf, touchImpression } from "./campaigns";
import { countedLean } from "./views-reads";
import { keepsWhy } from "../why-kept";
import { isExplicitlyControlledPersonV1 } from "../player-control-state-v1";
import { STAFF_MODULE_ID, staffDecision } from "./staff";
import {
  askedForWork,
  JOBS_MODULE_ID,
  outOfCivilianWork,
  recordReferral,
} from "./jobs";
import { allCountedSeekers } from "../jobs-reads";
import { referCustody, servingCustodyOf } from "./justice";
import { residentsRuntime } from "../residents-reads";
import {
  openCountedEvictionCases,
  openEvictionCaseOf,
  type EvictionCaseRow,
} from "../housing-reads";
import { referRentNotice } from "../housing-writes";
import { makeCase, SPEECH_MODULE_ID } from "./people";
import problemQuestions from "../data/constituent-cases/problem-questions.json" with { type: "json" };
import SCENE_ENDINGS from "../data/constituent-cases/scene-endings.json" with { type: "json" };

export const CASES_MODULE_ID = "core2-constituent-cases-v1";

export type Problem =
  | "looking-for-work"
  | "paid-under-minimum-wage"
  | "family-in-custody"
  | "rent-notice";

const PROBLEM_QUESTIONS = (
  problemQuestions as unknown as {
    problems: Record<
      string,
      { question: string; desiredChange: string } | null
    >;
  }
).problems;

export interface CaseRow {
  readonly id: string;
  readonly personId: string;
  readonly officialId: string;
  readonly problem: Problem;
  /** How hard it presses on them, from their records, in [0, 1]. */
  readonly severity: number;
  /**
   * How close they stood to the official when they brought it, before the
   * visit: the standing the office's decision reads, the same for a counted
   * resident (who has no ties) as for a full person.
   */
  readonly standing: number;
  /** The office's sense of duty on the case when it was decided, its recorded reason. */
  readonly duty?: number | null;
  readonly facts: Readonly<Record<string, string | number>>;
  readonly opened: string;
  readonly respondBy: string;
  readonly status: "open" | "helped" | "declined";
  readonly handledBy: "official" | "office" | "staff" | null;
  readonly stafferId?: string | null;
  readonly outcome: string | null;
  /** The scene reply that settled the case, where the player said it at office hours. */
  readonly replyId?: string;
}

export const CASES_MODULE: CoreModule = {
  id: CASES_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      cases: {
        indexes: {
          byPerson: { fields: ["personId"] },
          byStatus: { fields: ["status"] },
        },
      },
    },
  },
  onCalendarWork: (api, work) => caseWork(api, work),
  onFillIn: (api, filled) => tiesFromCases(api, filled.memberIds),
  // The official's answer in the office-hours scene decides the case: the
  // call they said they'd make, or the caseworker they gave, is the case
  // taken up; a no is the case turned away (scene-endings.json).
  eventKinds: ["scene.reply"],
  onEvent(api, event) {
    const facts = event.facts ?? {};
    if (facts.typeKey !== SCENE_ENDINGS.typeKey || !facts.ending) return;
    const decision = SCENE_ENDINGS.help.includes(facts.ending)
      ? "help"
      : SCENE_ENDINGS.decline.includes(facts.ending)
        ? "decline"
        : null;
    const causeId = facts.causeId ?? "";
    if (!decision || !causeId.startsWith(SCENE_ENDINGS.causePrefix)) return;
    // The reply is the case's record of who settled it: the case cites it,
    // and the resident's view of the official cites it as its source.
    handleCase(
      api,
      causeId.slice(SCENE_ENDINGS.causePrefix.length),
      decision,
      null,
      event.id,
    );
  },
};

/** Who brings a case: a full person, or a counted resident by what their record keeps. */
export interface CaseSeeker {
  readonly id: string;
  readonly traits: Readonly<Record<string, number>>;
  /** A counted resident's lean, the one their view gets when filled in; absent for a full person. */
  readonly countedLean?: number;
}

/** The time a visit to the office adds to the resident's tie with the official, in hours. */
const VISIT_HOURS = 0.05;

const table = (api: CoreAPI) => api.moduleState(CASES_MODULE_ID).table("cases");

const ageOn = (p: Pick<PersonState, "birthDate">, date: string) =>
  ageInYears(p.birthDate, date);

/** Register the module and put the town's local office hours on the calendar. */
export function openCases(core: CoreState): void {
  if (!core.modules.has(CASES_MODULE_ID)) registerModule(core, CASES_MODULE);
  scheduleOfficeHours(coreAPI(core), core.date);
}

function scheduleOfficeHours(api: CoreAPI, from: string): void {
  const days = Math.round(30 / campaignParameter("officeHoursPerMonth"));
  const date = addDays(from, days);
  api.moduleCalendar(CASES_MODULE_ID).schedule({
    key: `office-hours:${date}`,
    date,
    kind: "office-hours",
    source: {
      tag: "ESTIMATED",
      citation: "local officials' regular office hours, at the tunable count",
      asOf: api.state.date,
      estimatedFrom: "officeHoursPerMonth",
    },
    sourceRecordIds: [lawChain(api).townPlaceId],
  });
}

/** Officials covering the town, including its state district office, chosen by the same ties and service rule. */
function localOfficials(api: CoreAPI): readonly TermRow[] {
  return townSeats(api)
    .filter(
      ({ office, seat }) =>
        seat.coversTown &&
        [
          "council",
          "mayor",
          "legislature-lower",
          "legislature-upper",
          "legislature-unicameral",
        ].includes(office.kind),
    )
    .flatMap(({ holder }) =>
      holder?.personId && api.state.people.has(holder.personId) ? [holder] : [],
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** A resident's problem from their records, and how hard it presses on them. */
export function problemOf(
  api: CoreAPI,
  person: Readonly<PersonState>,
): {
  problem: Problem;
  severity: number;
  facts: Record<string, string | number>;
} | null {
  const state = api.state as CoreState;
  const date = api.state.date;
  const adultAge = api.parameter("votingAge");
  const age = ageOn(person, date);
  if (age < adultAge) return null;
  // A living relative serving a term: how much of it is still ahead presses on
  // them, read from the custody record.
  for (const kinId of [...person.familyIds].sort()) {
    const kin = api.state.people.get(kinId);
    const custody = kin?.alive ? servingCustodyOf(api, kinId) : undefined;
    if (!custody) continue;
    const term = Date.parse(custody.until) - Date.parse(custody.from);
    const ahead = Date.parse(custody.until) - Date.parse(date);
    return {
      problem: "family-in-custody",
      severity: term > 0 ? Math.max(0, Math.min(1, ahead / term)) : 0,
      facts: { relativeId: kinId, custodyId: custody.id },
    };
  }
  const floor = lawInForce(api, "minimum-wage").value;
  const jobs = jobsToday(state, person.id);
  const under = jobs.find((c) => floor !== null && c!.hourlyMinor < floor);
  if (under && floor !== null)
    return {
      problem: "paid-under-minimum-wage",
      // The share of the legal wage they're being shorted, scaled.
      severity: Math.min(
        1,
        ((floor - under.hourlyMinor) / floor) *
          campaignParameter("caseWageShortfallScale"),
      ),
      facts: {
        commitmentId: under.id,
        hourlyMinor: under.hourlyMinor,
        floorMinor: floor,
      },
    };
  // A notice to pay or leave served on their household: what it asks
  // against the cash the household holds presses on them.
  const notice = openEvictionCaseOf(api, person.householdId);
  if (notice) {
    let cash = 0;
    for (const id of state.households.get(person.householdId)?.memberIds ??
      []) {
      const member = state.people.get(id);
      if (member?.alive) cash += Math.max(0, member.liquidMinor);
    }
    const pressed = rentNoticeProblem(notice, cash);
    if (pressed) return pressed;
  }
  return lookingForWork(api, person);
}

/** The jobs a person holds today: one hired to start later pays them nothing yet. */
function jobsToday(state: Readonly<CoreState>, personId: string) {
  return [...(state.work.commitmentsByPerson.get(personId as PersonId) ?? [])]
    .map((id) => state.work.commitments.get(id))
    .filter(
      (c) =>
        c &&
        c.startsAt <= state.date &&
        (c.endsAt === undefined || c.endsAt > state.date),
    );
}

/** Being out of work as a problem: how hard it presses on someone with no job, or nothing where they have one or couldn't take one. */
function lookingForWork(
  api: CoreAPI,
  person: Readonly<PersonState>,
): ReturnType<typeof problemOf> {
  if (
    jobsToday(api.state as CoreState, person.id).length ||
    person.jobId ||
    // Someone in prison or in military quarters is in no labor market to look in.
    (api.state.modules.has(JOBS_MODULE_ID) &&
      outOfCivilianWork(api, person.id)) ||
    ageOn(person, api.state.date) >= campaignParameter("caseRetirementAge")
  )
    return null;
  // Out of work: how thin their savings are against their own living costs.
  const months =
    person.liquidMinor / Math.max(1, person.livingCostDailyMinor * 30);
  const severity = Math.max(
    0,
    Math.min(1, 1 - months / campaignParameter("caseCushionMonths")),
  );
  return severity > 0
    ? {
        problem: "looking-for-work",
        severity,
        facts: { cushionMonths: Math.round(months * 10) / 10 },
      }
    : null;
}

function caseWork(api: CoreAPI, work: Readonly<ModuleCalendarWork>): void {
  if (work.kind === "office-hours") officeHours(api);
  if (work.kind === "case-due") {
    const row = table(api).get(work.sourceRecordIds[0]!) as unknown as
      CaseRow | undefined;
    if (row?.status === "open") officeHandles(api, row);
  }
}

/** The town's members of Congress: the House member and the senators whose seats cover it. */
function federalOfficials(api: CoreAPI): readonly TermRow[] {
  return townSeats(api)
    .filter(
      ({ office, seat }) =>
        seat.coversTown &&
        (office.kind === "us-senate" || office.kind.startsWith("us-house")),
    )
    .flatMap(({ holder }) =>
      holder?.personId && api.state.people.has(holder.personId) ? [holder] : [],
    )
    .sort((a, b) => a.id.localeCompare(b.id));
}

function officeHours(api: CoreAPI): void {
  scheduleOfficeHours(api, api.state.date);
  bringCases(api);
}

/** A resident the office hours weigh: who they are, the problem their records show, how closely they follow politics, and the officials it concerns. */
interface CaseToWeigh {
  readonly seeker: CaseSeeker;
  readonly problem: {
    problem: Problem;
    severity: number;
    facts: Record<string, string | number>;
  };
  readonly engagement: number;
  readonly officials: readonly TermRow[];
}

/** Why a resident is not weighing a case today. */
type NotWeighed =
  | "holds an office it would go to"
  | "has a case open or brought lately"
  | "has no problem their records show"
  | "has no official to bring it to";

/**
 * Each resident of the town the office hours weigh, in the order they are
 * weighed: full residents first, then the wider population (a counted
 * resident with a rent notice, then one out of work). One with nothing to
 * weigh comes with the reason. `bringCases` weighs them; dev mode reads the
 * same list (`caseWeighingOf`), so the two never differ.
 */
function* casesToWeigh(
  api: CoreAPI,
): Generator<
  | { readonly personId: string; readonly weigh: CaseToWeigh }
  | { readonly personId: string; readonly not: NotWeighed }
> {
  const local = localOfficials(api);
  const federal = federalOfficials(api);
  if (!local.length && !federal.length) return;
  const officials = [...local, ...federal];
  const town = lawChain(api).townPlaceId;
  const recent = (personId: string) =>
    (table(api).query("byPerson", [personId]) as unknown as CaseRow[]).some(
      (c) =>
        c.status === "open" ||
        c.opened >
          addDays(api.state.date, -campaignParameter("caseRepeatDays")),
    );
  for (const person of [...api.state.people.values()]
    .filter((p) => p.alive && p.placeId === town)
    .sort((a, b) => a.id.localeCompare(b.id))) {
    if (officials.some((o) => o.personId === person.id)) {
      yield { personId: person.id, not: "holds an office it would go to" };
      continue;
    }
    if (recent(person.id)) {
      yield { personId: person.id, not: "has a case open or brought lately" };
      continue;
    }
    const problem = problemOf(api, person);
    if (!problem) {
      yield { personId: person.id, not: "has no problem their records show" };
      continue;
    }
    // A wage complaint under the federal floor goes to the town's members of
    // Congress; every other problem goes to the officials nearest to home.
    // With no one to hear it there is nothing to weigh.
    const federalFloor =
      problem.problem === "paid-under-minimum-wage" &&
      federal.length > 0 &&
      lawInForce(api, "minimum-wage").governing?.level === "federal";
    const pool = federalFloor ? federal : local;
    if (!pool.length) {
      yield { personId: person.id, not: "has no official to bring it to" };
      continue;
    }
    yield {
      personId: person.id,
      weigh: {
        seeker: person,
        problem,
        engagement: engagementOf(api.state as CoreState, person) ?? 0,
        officials: pool,
      },
    };
  }
  // The wider population brings problems from the same records: a counted
  // resident out of work, with the cushion their group's fund leaves them.
  // They stay counted (two-level population, owner, Oct 11): the case is kept
  // by their id and decided by the same rule, and they are filled in only
  // when the official who hears it is the player, or the player opens them.
  if (!local.length) return;
  // The same order a full resident's problems are read in (`problemOf`):
  // a rent notice before being out of work.
  for (const seeker of [
    ...countedWithRentNotice(api, town),
    ...countedOutOfWork(api, town),
  ]) {
    if (recent(seeker.personId)) {
      yield {
        personId: seeker.personId,
        not: "has a case open or brought lately",
      };
      continue;
    }
    yield {
      personId: seeker.personId,
      weigh: {
        seeker: {
          id: seeker.personId,
          traits: seeker.traits,
          countedLean: seeker.lean,
        },
        problem: seeker.problem,
        engagement: seeker.engagement,
        officials: local,
      },
    };
  }
}

/** The case for bringing a problem before personality: its severity less the effort, plus how closely the resident follows politics. */
function caseFor(weigh: CaseToWeigh): number {
  return (
    weigh.problem.severity -
    campaignParameter("caseEffort") +
    campaignParameter("caseEngagementWeight") * weigh.engagement
  );
}

/** Residents with a problem bring it to the official they know best among those it concerns. */
export function bringCases(api: CoreAPI): void {
  const town = lawChain(api).townPlaceId;
  for (const entry of casesToWeigh(api)) {
    if (!("weigh" in entry)) continue;
    const { seeker, problem, officials } = entry.weigh;
    if (
      !leanedYes(
        api.state,
        seeker,
        "constituent-cases.bring-case",
        "bring",
        "let-it-go",
        caseFor(entry.weigh),
      )
    )
      continue;
    bringCase(api, seeker, problem, officials, town);
  }
}

/**
 * Why a resident would or would not bring their problem to office hours
 * today, read the way `bringCases` weighs it: the problem and its severity,
 * the case for bringing it, their traits' lean, and the official they would
 * go to; or, with nothing to weigh, the reason. For dev mode; it writes
 * nothing (the lean is read without the record a weighing keeps).
 */
export function caseWeighingOf(
  api: CoreAPI,
  personId: string,
):
  | {
      readonly problem: Problem;
      readonly severity: number;
      readonly caseFor: number;
      readonly traitTerm: number;
      readonly brings: boolean;
      readonly officialId: string;
    }
  | { readonly not: NotWeighed | "is not a resident the office hours weigh" } {
  if (!api.state.modules.has(CASES_MODULE_ID))
    return { not: "is not a resident the office hours weigh" };
  for (const entry of casesToWeigh(api)) {
    if (entry.personId !== personId) continue;
    if (!("weigh" in entry)) return { not: entry.not };
    const bare = caseFor(entry.weigh);
    const traitTerm = bringLean(api, entry.weigh.seeker);
    return {
      problem: entry.weigh.problem.problem,
      severity: entry.weigh.problem.severity,
      caseFor: bare,
      traitTerm,
      brings: bare + traitTerm > api.parameter("zero"),
      officialId: officialFor(api, personId, entry.weigh.officials).personId!,
    };
  }
  return { not: "is not a resident the office hours weigh" };
}

/**
 * What stands today between a resident and an office-hours visit they made for
 * work: how the office decided the case, whether they are still out of work,
 * whether it still presses on them enough to come again, weighed as the first
 * visit was (`caseFor` and their own traits), and how much of a cushion their
 * own money still gives them, from none to a full one. Null where the visit was
 * for another problem. The visit is its `office.approached` record; one whose
 * case or whose visitor is not on the books is an error, never a guess. It
 * writes nothing.
 */
export function workVisitNow(
  api: CoreAPI,
  approachId: string,
): {
  readonly status: CaseRow["status"];
  readonly outOfWork: boolean;
  readonly wouldCome: boolean;
  readonly cushion: number;
} | null {
  if (!approachId.startsWith(SCENE_ENDINGS.causePrefix))
    throw new Error(`Not an office-hours visit: ${approachId}`);
  const row = table(api).get(
    approachId.slice(SCENE_ENDINGS.causePrefix.length),
  ) as unknown as CaseRow | undefined;
  if (!row) throw new Error(`An office-hours visit has no case: ${approachId}`);
  if (row.problem !== "looking-for-work") return null;
  const person = api.state.people.get(row.personId as PersonId);
  if (!person) throw new Error(`A visitor is not on record: ${row.personId}`);
  const problem = lookingForWork(api, person);
  const wouldCome =
    !!problem &&
    caseFor({
      seeker: person,
      problem,
      engagement: engagementOf(api.state as CoreState, person) ?? 0,
      officials: [],
    }) +
      bringLean(api, person) >
      api.parameter("zero");
  return {
    status: row.status,
    outOfWork: !!problem,
    wouldCome,
    cushion: 1 - (problem?.severity ?? 0),
  };
}

/** How far a resident's own traits tilt them toward bringing a problem in, read without the record a weighing keeps. */
function bringLean(api: CoreAPI, seeker: CaseSeeker): number {
  return (
    decisionLean(
      api.state,
      seeker,
      "constituent-cases.bring-case",
      "bring",
      "let-it-go",
    ) * decisionTraitWeight(api.state, "constituent-cases.bring-case")
  );
}

/**
 * Counted residents of the town who are out of work (the jobs engine's
 * counted seekers), each with the problem their records show: how thin their
 * share of the group's fund is against their own living costs, the same
 * measure a full person's own money gives. Read once an office hours, from
 * the seekers' table, never a scan of everyone.
 */
function countedOutOfWork(
  api: CoreAPI,
  town: string,
): {
  personId: string;
  traits: Readonly<Record<string, number>>;
  /** How closely they follow politics: their survey cell's (state and age). */
  engagement: number;
  /** Their lean, the one their view gets when they are filled in. */
  lean: number;
  problem: {
    problem: Problem;
    severity: number;
    facts: Record<string, string | number>;
  };
}[] {
  const state = api.state as CoreState;
  const rt = residentsRuntime(state);
  if (!rt || !state.modules.has(JOBS_MODULE_ID)) return [];
  const date = state.date;
  const adultAge = api.parameter("votingAge");
  const seekers = allCountedSeekers(api);
  const store = rt.store;
  const share = new Map<number, number>();
  const out: ReturnType<typeof countedOutOfWork> = [];
  for (const seeker of [...seekers].sort((a, b) =>
    a.personId.localeCompare(b.personId),
  )) {
    if (seeker.placeId !== town) continue;
    const m = store.countedMember(seeker.personId);
    // Someone already on file as a person (one returned to the counts) is not a new fill-in.
    if (m === undefined || state.people.has(seeker.personId)) continue;
    if (
      ageOn({ birthDate: store.born[m]! }, date) < adultAge ||
      ageOn({ birthDate: store.born[m]! }, date) >=
        campaignParameter("caseRetirementAge")
    )
      continue;
    const h = store.households[store.household[m]!]!;
    // The group's fund per counted member, the member's pooled cushion.
    let perMember = share.get(h.group);
    if (perMember === undefined) {
      let people = 0;
      for (const index of store.groups[h.group]!.households)
        people += store.countedCount(store.households[index]!);
      perMember = people ? fundBalance(api, rt, h.group) / people : 0;
      share.set(h.group, perMember);
    }
    const months = perMember / Math.max(1, store.living[m]! * 30);
    const severity = Math.max(
      0,
      Math.min(1, 1 - months / campaignParameter("caseCushionMonths")),
    );
    if (severity <= 0) continue;
    const facts = store.factsOf(m);
    out.push({
      personId: seeker.personId,
      traits: facts.traits,
      lean: countedLean(api, facts),
      engagement:
        engagementOf(state, {
          id: seeker.personId,
          birthDate: store.born[m]!,
          placeId: town,
        }) ?? 0,
      problem: {
        problem: "looking-for-work",
        severity,
        facts: { cushionMonths: Math.round(months * 10) / 10 },
      },
    });
  }
  return out;
}

/**
 * A rent notice as a problem: the share of what it asks that the
 * household's cash cannot cover. A household that can pay it has no problem
 * to bring.
 */
function rentNoticeProblem(
  notice: EvictionCaseRow,
  cashMinor: number,
): {
  problem: Problem;
  severity: number;
  facts: Record<string, string | number>;
} | null {
  const owed = Number(notice.owedAtNoticeMinor ?? 0);
  const severity =
    owed > 0 ? Math.max(0, Math.min(1, 1 - cashMinor / owed)) : 0;
  return severity > 0
    ? {
        problem: "rent-notice",
        severity,
        facts: {
          caseId: notice.id,
          owedMinor: owed,
          cureBy: String(notice.cureBy ?? ""),
        },
      }
    : null;
}

/**
 * Counted adults of the town whose household holds an open rent notice,
 * each with the problem their records show: the notice against their
 * household's share of the group's fund, the same measure a full household's
 * own cash gives. Read from the open cases, never a scan of everyone.
 */
function countedWithRentNotice(
  api: CoreAPI,
  town: string,
): ReturnType<typeof countedOutOfWork> {
  const state = api.state as CoreState;
  const rt = residentsRuntime(state);
  if (!rt) return [];
  const date = state.date;
  const adultAge = api.parameter("votingAge");
  const store = rt.store;
  const out: ReturnType<typeof countedOutOfWork> = [];
  for (const notice of openCountedEvictionCases(api)) {
    const h = store.liveHousehold(notice.householdId);
    if (!h || h.placeId !== town) continue;
    let people = 0;
    for (const index of store.groups[h.group]!.households)
      people += store.countedCount(store.households[index]!);
    const cash = people
      ? (fundBalance(api, rt, h.group) / people) * store.countedCount(h)
      : 0;
    const problem = rentNoticeProblem(notice, Math.max(0, cash));
    if (!problem) continue;
    for (const m of store.countedMembers(h)) {
      const personId = store.ids[m]!;
      if (state.people.has(personId)) continue;
      if (ageOn({ birthDate: store.born[m]! }, date) < adultAge) continue;
      const facts = store.factsOf(m);
      out.push({
        personId,
        traits: facts.traits,
        lean: countedLean(api, facts),
        engagement:
          engagementOf(state, {
            id: personId,
            birthDate: store.born[m]!,
            placeId: town,
          }) ?? 0,
        problem,
      });
    }
  }
  return out;
}

/** The official a resident takes a problem to: the one they know best; knowing none, the office with the fewest cases open, then the senior one. */
function officialFor(
  api: CoreAPI,
  personId: string,
  officials: readonly TermRow[],
): TermRow {
  const state = api.state as CoreState;
  const level = new Map(
    officials.map((t) => [
      t.id,
      closenessBetween(state, personId, t.personId!),
    ]),
  );
  const open = new Map(
    officials.map((t) => [t.id, openCasesOf(api, t.personId!)]),
  );
  return [...officials].sort(
    (a, b) =>
      level.get(b.id)! - level.get(a.id)! ||
      open.get(a.id)! - open.get(b.id)! ||
      (a.serviceStart ?? a.startDate).localeCompare(
        b.serviceStart ?? b.startDate,
      ) ||
      a.id.localeCompare(b.id),
  )[0]!;
}

/** A resident brings a problem to the official they know best: the case, their standing with them, their argument. */
function bringCase(
  api: CoreAPI,
  person: CaseSeeker,
  problem: {
    problem: Problem;
    severity: number;
    facts: Record<string, string | number>;
  },
  officials: readonly TermRow[],
  town: string,
): void {
  const state = api.state as CoreState;
  const official = officialFor(api, person.id, officials);
  // How well they know that official, read before any fill-in.
  const standing = closenessBetween(state, person.id, official.personId!);
  // A counted resident whose case reaches an official the player holds or
  // deals with (whoever the player is playing now; or `keepsWhy`: the
  // player's own character, their family, the people they know)
  // is someone the player can meet there, so filled in now, before the
  // visit; anyone else stays counted, kept by their id.
  const met =
    !api.state.people.has(person.id) &&
    (isExplicitlyControlledPersonV1(state, official.personId!) ||
      keepsWhy(state, official.personId!));
  if (met) fillInPerson(state, person.id);
  const full = api.state.people.has(person.id);
  const row: CaseRow = {
    id: `case:${person.id}:${api.state.date}`,
    personId: person.id,
    officialId: official.personId!,
    problem: problem.problem,
    severity: problem.severity,
    standing,
    facts: problem.facts,
    opened: api.state.date,
    respondBy: addDays(api.state.date, campaignParameter("caseResponseDays")),
    status: "open",
    handledBy: null,
    outcome: null,
  };
  table(api).put(row as unknown as ModuleRow);
  // Coming in to ask for work is looking for it, whatever they are told.
  if (
    row.problem === "looking-for-work" &&
    api.state.modules.has(JOBS_MODULE_ID)
  )
    askedForWork(api, person.id);
  // The visit is on the office's own record: who came, to whom and about
  // what. It is the office's, not the public's.
  api.emit({
    id: `office-approached:${row.id}`,
    date: api.state.date,
    kind: "office.approached",
    // A counted resident is named in the facts only, as no person yet.
    personIds: full ? [row.officialId, person.id] : [row.officialId],
    placeId: town,
    facts: {
      caseId: row.id,
      officialId: row.officialId,
      constituentId: person.id,
      problem: row.problem,
      officeId: official.officeId,
    },
    source: {
      tag: "SOURCED",
      citation: `Constituent case ${row.id}`,
      asOf: api.state.date,
    },
  });
  if (full)
    api.relationship(person.id, official.personId!, "contact", VISIT_HOURS);
  // Bringing the problem makes the resident's case on its question to the
  // official, who is moved by the resident's standing with them.
  const argues = PROBLEM_QUESTIONS[row.problem];
  if (argues && api.state.modules.has(SPEECH_MODULE_ID))
    makeCase(api, {
      id: `case-made:${row.id}`,
      speakerId: person.id,
      listenerIds: [row.officialId],
      placeId: town,
      topic: argues.question,
      desiredChange: argues.desiredChange,
      citation: `Constituent case ${row.id}`,
      ...(full ? {} : { countedSpeakerLean: person.countedLean }),
    });
  api.moduleCalendar(CASES_MODULE_ID).schedule({
    key: `case-due:${row.id}`,
    date: row.respondBy,
    kind: "case-due",
    source: {
      tag: "ESTIMATED",
      citation: "the office's response window",
      asOf: api.state.date,
      estimatedFrom: "caseResponseDays",
    },
    sourceRecordIds: [row.id],
  });
}

/** How many cases residents brought an official in the last `days` days: the office's recent demand. */
export function recentCasesOf(
  api: CoreAPI,
  officialId: string,
  days: number,
): number {
  const since = addDays(api.state.date, -days);
  let count = 0;
  for (const row of table(api).rows() as unknown as CaseRow[])
    if (row.officialId === officialId && row.opened > since) count += 1;
  return count;
}

/** How many of an official's cases are open now, besides `except`. */
export function openCasesOf(
  api: CoreAPI,
  officialId: string,
  except?: string,
): number {
  return (
    table(api).query("byStatus", ["open"]) as unknown as CaseRow[]
  ).filter((c) => c.officialId === officialId && c.id !== except).length;
}

/**
 * How much of the office's time a case's load takes, sliding from none
 * toward all as open cases pile up: half at `caseLoadHalf` open cases.
 */
export function caseLoad(api: CoreAPI, open: number): number {
  return open / (open + campaignParameter("caseLoadHalf"));
}

/**
 * The case an official weighs before their temperament: the office's base
 * readiness, how hard the problem presses on the resident, how close the
 * official is to them, less the load of the other cases already open. With
 * no case named, the base alone.
 */
export function caseDuty(
  api: CoreAPI,
  officialId: string,
  row?: Readonly<CaseRow>,
): number {
  const base = campaignParameter("constituentHelpBase");
  if (!row) return base;
  return (
    base +
    campaignParameter("caseHelpSeverityWeight") * row.severity +
    campaignParameter("caseHelpStandingWeight") * row.standing -
    campaignParameter("caseHelpLoadWeight") *
      caseLoad(api, openCasesOf(api, officialId, row.id))
  );
}

/**
 * An official's own call on a case nobody told them how to decide: the
 * case's own circumstances (`caseDuty`), tilted by every trait toward or
 * away from helping. The one rule the office, and the character of a player
 * who leaves a case alone, follow.
 */
export function ownCaseDecision(
  api: CoreAPI,
  officialId: string,
  row?: Readonly<CaseRow>,
): { duty: number; decision: "help" | "decline" } {
  const official = api.state.people.get(officialId);
  const duty = caseDuty(api, officialId, row);
  const help = official
    ? leanedYes(
        api.state,
        official,
        "constituent-cases.handle-case",
        "help",
        "turn-away",
        duty,
      )
    : duty > 0;
  return { duty, decision: help ? "help" : "decline" };
}

/**
 * The office handles a case nobody decided. The official's own call comes
 * first, by their own sense of duty; an office with staff passes that call to
 * its staffer, who sees a "help" through only as far as their own work allows.
 */
function officeHandles(api: CoreAPI, row: CaseRow): void {
  const own = ownCaseDecision(api, row.officialId, row);
  const staffed = api.state.modules.has(STAFF_MODULE_ID)
    ? staffDecision(
        api,
        row.officialId,
        own.decision,
        caseLoad(api, openCasesOf(api, row.officialId, row.id)),
      )
    : null;
  if (staffed) {
    resolve(
      api,
      row,
      staffed.help ? "help" : "decline",
      "staff",
      staffed.stafferId,
      own.duty,
    );
    return;
  }
  resolve(api, row, own.decision, "office", null, own.duty);
}

/** The player's (or any official's) decision on a case in their office. */
export function handleCase(
  api: CoreAPI,
  caseId: string,
  decision: "help" | "decline",
  /** The official's own sense of duty, where their character decided it. */
  duty: number | null = null,
  /** The scene reply that settled the case, where the player said it at office hours. */
  replyId?: string,
): CaseRow | null {
  const row = table(api).get(caseId) as unknown as CaseRow | undefined;
  if (!row || row.status !== "open") return row ?? null;
  return resolve(api, row, decision, "official", null, duty, replyId);
}

function resolve(
  api: CoreAPI,
  row: CaseRow,
  decision: "help" | "decline",
  by: "official" | "office" | "staff",
  stafferId: string | null = null,
  duty: number | null = null,
  replyId?: string,
): CaseRow {
  let outcome: string;
  if (decision === "help" && row.problem === "paid-under-minimum-wage") {
    const raised = raiseOne(api, String(row.facts.commitmentId), {
      tag: "SOURCED",
      citation: `Wage complaint referred by ${row.officialId}`,
      asOf: api.state.date,
    });
    outcome = raised ? "referred-pay-raised" : "referred-no-finding";
  } else if (decision === "help" && row.problem === "family-in-custody") {
    // The justice engine reads the referral on a later day and grants the
    // relative's visit while the person is still in custody.
    referCustody(api, {
      caseId: row.id,
      personId: String(row.facts.relativeId) as PersonId,
      relativeId: row.personId as PersonId,
      officialId: row.officialId,
    });
    outcome = "referred-to-custody-review";
  } else if (decision === "help" && row.problem === "rent-notice") {
    // The rent assistance engine reads the referral on its next payment day:
    // the household is served first while its notice stays open.
    outcome = referRentNotice(api, String(row.facts.caseId), {
      caseId: row.id,
      officialId: row.officialId,
    })
      ? "referred-to-rent-assistance"
      : "referred-notice-closed";
  } else if (decision === "help") {
    // The jobs engine reads the referral when an employer chooses among
    // applicants.
    recordReferral(api, {
      caseId: row.id,
      personId: row.personId,
      officialId: row.officialId,
    });
    outcome = "referred-to-workforce-office";
  } else outcome = "turned-away";
  const done: CaseRow = {
    ...row,
    status: decision === "help" ? "helped" : "declined",
    handledBy: by,
    stafferId,
    duty,
    outcome,
    ...(replyId ? { replyId } : {}),
  };
  table(api).put(done as unknown as ModuleRow);
  caseImpression(api, done);
  return done;
}

/**
 * A counted resident's view of each official their decided cases reached: the
 * warmth `caseImpression` writes for a full person, replayed over the kept
 * case rows in the order they were decided (the same rule, `touchImpression`'s
 * step), so the counted electorate reads the case as warmth without the
 * resident being filled in. Empty where they brought none.
 */
export function caseWarmthsOf(
  api: CoreAPI,
  personId: string,
): Readonly<Record<string, number>> {
  if (!api.state.modules.has(CASES_MODULE_ID)) return NO_WARMTH;
  const rows = (
    table(api).query("byPerson", [personId]) as unknown as CaseRow[]
  )
    .filter((c) => c.status !== "open")
    .sort(
      (a, b) => a.opened.localeCompare(b.opened) || a.id.localeCompare(b.id),
    );
  if (!rows.length) return NO_WARMTH;
  const warmth: Record<string, number> = {};
  for (const row of rows) {
    const target =
      row.status === "helped"
        ? campaignParameter("caseHelpedWarmth")
        : -campaignParameter("caseHelpedWarmth");
    const before = warmth[row.officialId] ?? 0;
    const weight = row.severity * campaignParameter("caseWeight");
    warmth[row.officialId] = Math.max(
      -1,
      Math.min(
        1,
        before + weight * (Math.max(-1, Math.min(1, target)) - before),
      ),
    );
  }
  return warmth;
}
const NO_WARMTH: Readonly<Record<string, number>> = Object.freeze({});

/** How a decided case moves the resident's view of the official. */
function caseImpression(api: CoreAPI, row: Readonly<CaseRow>): void {
  touchImpression(api, {
    voterId: row.personId,
    officialId: row.officialId,
    act: "constituent-case",
    target:
      row.status === "helped"
        ? campaignParameter("caseHelpedWarmth")
        : -campaignParameter("caseHelpedWarmth"),
    weight: row.severity * campaignParameter("caseWeight"),
    rapport: 0,
    ...(row.replyId ? { sourceId: row.replyId } : {}),
  });
}

/**
 * A counted resident just filled in gets what their kept cases say: the tie
 * the visit made with the official and, for a decided case, the view it
 * moved. Only where they hold neither yet, so a person returned to the counts
 * and filled in again is not moved twice.
 */
function tiesFromCases(api: CoreAPI, ids: readonly string[]): void {
  const state = api.state as CoreState;
  for (const id of ids)
    for (const row of table(api).query("byPerson", [
      id,
    ]) as unknown as CaseRow[]) {
      if (!state.people.get(row.officialId)?.alive || id === row.officialId)
        continue;
      const pair =
        id < row.officialId
          ? `${id}:${row.officialId}`
          : `${row.officialId}:${id}`;
      if (!state.relationships.has(pair))
        api.relationship(id, row.officialId, "contact", VISIT_HOURS);
      if (row.status !== "open" && !impressionOf(api, id, row.officialId))
        caseImpression(api, row);
    }
}

/**
 * The official's desk of cases: those still open, soonest deadline first. The
 * player decides these (`handleCase`); one left past its deadline goes to the
 * office's staff, or to the office's own habit where it has none.
 */
export function casesOpenFor(
  api: CoreAPI,
  officialId: string,
): readonly CaseRow[] {
  return (table(api).query("byStatus", ["open"]) as unknown as CaseRow[])
    .filter((c) => c.officialId === officialId)
    .sort(
      (a, b) =>
        a.respondBy.localeCompare(b.respondBy) || a.id.localeCompare(b.id),
    );
}

export function casesFor(api: CoreAPI, officialId: string): readonly CaseRow[] {
  return (table(api).rows() as unknown as CaseRow[]).filter(
    (c) => c.officialId === officialId,
  );
}

export function allCases(api: CoreAPI): readonly CaseRow[] {
  return table(api).rows() as unknown as CaseRow[];
}
