/**
 * The coming duties of the player's office as the calendar says them: who and
 * what, from the records each duty comes from (the office-day engine's plan
 * for a local office, and the state's and the federal day's own calendars).
 * The words are the labels in controls.json; nothing here is stored.
 */
import { spokenDesignation } from "../english/bill-names";
import { governmentProperName } from "../core2/government-proper-name";
import { officeInSentence } from "../core2/person-work";
import { snapshotExplicitControlV1 } from "../core2/player-control-state-v1";
import { townNameOf } from "../core2/place-lookup";
import { capitalized, dateWords } from "../english/plain-words.mjs";
import {
  orderQuestionOf,
  postsToFill,
  statePostsToFill,
} from "../core2/modules/executive";
import {
  bodyOf,
  memberKey,
  members,
  type BillRow,
} from "../core2/modules/legislature";
import {
  budgetSeason,
  cabinetOf,
  cabinetTitle,
  deskWaiting,
  dutyPlan,
  federalDaysAhead,
  firstOpenDay,
  interviewOutlet,
  legislativeLeaders,
  OFFICE_DAY_MODULE_ID,
  officeHost,
  pendingBillsOf,
  stateDaysAhead,
  stateOfficeOf,
  type Duty,
  type DutyKind,
  type FederalDuty,
  type NoDay,
  type StateDayEntry,
} from "../core2/modules/office-day";
import { officeById } from "../core2/modules/offices";
import { custodyPersonOf } from "../core2/modules/justice";
import { ribbonsToCut } from "../core2/budgets-treasury";
import { outletTelling } from "../core2/modules/press";
import { partyName } from "../core2/party-sides";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import type { EntityId } from "../core2/kernel/brands";
import controls from "./data/controls.json" with { type: "json" };
import { lineName } from "./budget";
import { personName } from "./legislature";
import { officeCases } from "./office-cases";
import { nameList } from "./race-words";
import { policyNames } from "./words";

/** One coming duty: its day, and the words that say who and what. */
export interface DutyItem {
  readonly date: string;
  readonly line: string;
  /** The record the duty comes from. */
  readonly recordId: string;
  /** Duties that come round (a floor day, a weekly meeting) share a series, so a list of what is next names each once. */
  readonly series: string;
  /** The people the duty is with, from its record. */
  readonly with?: readonly string[];
  /** Where it is done, when the record says: the holder's office or their body's room. */
  readonly at?: "office" | "chamber";
}

/** Every kind the engines can put on the calendar has its label, or the build fails. */
type LineKey =
  | DutyKind
  | "office-hours-with"
  | "desk"
  | StateDayEntry["kind"]
  | FederalDuty["kind"]
  | "nominations";
const LINES: Readonly<Record<LineKey, string>> = controls.officeDuties.lines;
const NAMES_SAID = 3;

/** A duty's label with its facts put in; a missing label or fact is a fault, never a blank on the screen. */
function say(kind: LineKey, facts: Record<string, string | undefined> = {}) {
  return capitalized(
    LINES[kind].replace(/\{(\w+)\}/g, (_, key: string) => {
      const fact = facts[key];
      if (!fact) throw new Error(`The duty ${kind} has no ${key}`);
      return fact;
    }),
  );
}

/** A few names as a list, the rest counted. */
const namesSaid = (names: readonly string[]): string =>
  nameList(
    names.length > NAMES_SAID
      ? [
          ...names.slice(0, NAMES_SAID),
          controls.officeDuties.namesMore.replace(
            "{n}",
            String(names.length - NAMES_SAID),
          ),
        ]
      : names,
  );

/** An open post's title as a sentence says it. */
const titleOf = (
  posts: readonly { readonly key: string; readonly title: string }[],
  key: string,
): string | undefined => {
  const post = posts.find((row) => row.key === key);
  return post && officeInSentence(post.title);
};

/** An outlet's name as a sentence says it ("the Wendell Gazette", "KTVX"). */
export function outletSaid(
  core: CoreState,
  organizationId: string,
): string | undefined {
  const name = core.organizations.get(organizationId as EntityId)?.name;
  return name && outletTelling(coreAPI(core), organizationId, name)?.the
    ? `the ${name}`
    : name;
}

/** The people a local duty is with, by the record it comes from: the ones its line names and the room shows. */
export function dutyPeople(core: CoreState, duty: Duty): string[] {
  if (duty.kind === "office-hours")
    return [
      ...new Set(officeCases(core, duty.personId).map((row) => row.personId)),
    ];
  return duty.kind === "talk-to-colleague" ? [duty.targetId] : [];
}

/** The people a state officeholder's entry is with. A prisoner asking for clemency is not in the room. */
export function stateDutyPeople(
  core: CoreState,
  personId: string,
  entry: StateDayEntry,
): string[] {
  const api = coreAPI(core);
  return entry.kind === "legislative-leaders"
    ? [...legislativeLeaders(api, stateOfficeOf(api, personId)!.stateKey)]
    : [];
}

/** What a local duty is, in the words of the record it comes from. */
export function dutyLine(core: CoreState, duty: Duty): string {
  const api = coreAPI(core);
  const { personId, kind, targetId } = duty;
  switch (kind) {
    case "office-hours": {
      const names = [
        ...new Map(
          officeCases(core, personId).map((row) => [row.personId, row.name]),
        ).values(),
      ];
      return names.length
        ? say("office-hours-with", { names: namesSaid(names) })
        : say(kind);
    }
    case "town-hall":
      return say(kind, { place: townNameOf(core) });
    case "interview": {
      const outlet = interviewOutlet(api, personId);
      return say(kind, {
        outlet: outlet && outletSaid(core, outlet.organizationId),
      });
    }
    case "talk-to-colleague":
      return say(kind, {
        name: personName(core, targetId),
        bill: billWith(core, duty),
      });
    case "cut-ribbon": {
      const project = ribbonsToCut(api).find((row) => row.id === targetId);
      return say(kind, {
        work: project && lineName(project.line)?.toLowerCase(),
      });
    }
    case "name-department-head":
      return say(kind, {
        title: titleOf(postsToFill(api, personId), targetId),
      });
    case "state-of-the-city": {
      const office = officeById(api, targetId);
      return say(kind, {
        place:
          office?.level === "county" && office.governmentName
            ? governmentProperName(
                office.governmentName,
                office.jurisdiction ?? "",
              )
            : townNameOf(core),
      });
    }
    case "propose-budget": {
      const season = budgetSeason(api, officeHost, personId, duty.date);
      return say(kind, {
        date: season ? dateWords(season.fiscalYearStarts) : undefined,
      });
    }
  }
}

/**
 * The duties that find no day, each told with why. The colleagues a full week
 * leaves out of one bill's talks are one line.
 */
function noDayItems(core: CoreState, rows: readonly NoDay[]): DutyItem[] {
  const told = (row: NoDay, line: string, series: string): DutyItem => ({
    date: row.date,
    line: `${line}: ${controls.officeDuties.noDay[row.kind === "state-of-the-city" && row.why === "late" ? "season" : row.why]}`,
    recordId: `no-day:${row.id}`,
    series: `no-day:${series}`,
  });
  const talks = new Map<
    string,
    { row: NoDay; names: string[]; bill: string }
  >();
  const out: DutyItem[] = [];
  for (const row of rows) {
    if (row.kind !== "talk-to-colleague") {
      out.push(told(row, dutyLine(core, row), row.id));
      continue;
    }
    const bill = billWith(core, row);
    const key = `${row.why}:${bill}`;
    const talk = talks.get(key) ?? { row, names: [], bill };
    talk.names.push(personName(core, row.targetId));
    talks.set(key, talk);
  }
  for (const [key, { row, names, bill }] of talks)
    out.push(told(row, say(row.kind, { name: namesSaid(names), bill }), key));
  return out;
}

/** The holder's bill a colleague votes on, as a clerk reads its number. */
function billWith(core: CoreState, { personId, targetId }: Duty): string {
  const api = coreAPI(core);
  const bill = pendingBillsOf(api, personId).find((row) =>
    members(api, row.bodyOfficeId).some((term) => memberKey(term) === targetId),
  );
  if (!bill) throw new Error(`No bill to talk to ${targetId} about`);
  return spokenDesignation(bill.number, bill.form.kind);
}

/** The committee a state entry is about, as a sentence says it ("labor and commerce"). */
export const committeeSaid = (subject: string): string | undefined =>
  (controls.officeDuties.committees as Record<string, string>)[
    subject.slice(subject.lastIndexOf(":") + 1)
  ];

/** A committee's name standing alone ("Labor and commerce committee"). */
export const committeeHeading = (subject: string): string =>
  say("committee", { committee: committeeSaid(subject) });

/** The order a governor's entry is about, by the bill catalog's name for it. */
export const orderSaid = (subject: string): string | undefined =>
  policyNames()[orderQuestionOf(subject) ?? ""];

/** A state officeholder's entry, in the words of the record it comes from. */
export function stateDutyLine(
  core: CoreState,
  personId: string,
  entry: StateDayEntry,
): string {
  const api = coreAPI(core);
  const office = stateOfficeOf(api, personId)!;
  switch (entry.kind) {
    case "floor-session":
      return say(entry.kind, { body: bodyOf(api, office.officeId)?.bodyName });
    case "committee":
    case "interim-committee":
      return say(entry.kind, { committee: committeeSaid(entry.subject) });
    case "caucus":
      return say(entry.kind, { party: partyName(office.party) ?? undefined });
    case "appointment":
      return say(entry.kind, {
        title: titleOf(statePostsToFill(api, personId), entry.subject),
      });
    case "executive-order":
      return say(entry.kind, {
        order: orderSaid(entry.subject),
      });
    case "legislative-leaders": {
      const leaders = stateDutyPeople(core, personId, entry);
      return say(entry.kind, {
        names: leaders.length
          ? namesSaid(leaders.map((id) => personName(core, id)))
          : undefined,
      });
    }
    case "clemency": {
      const petitioner = custodyPersonOf(api, entry.subject);
      return say(entry.kind, {
        name: petitioner && personName(core, petitioner),
      });
    }
    default:
      return say(entry.kind);
  }
}

/** One of the president's two yearly duties to Congress. */
export const federalDutyLine = (
  kind: "budget-request" | "joint-address",
): string => say(kind);

/**
 * Every coming duty of the offices the person being played holds, through a
 * date, each on its day: the local acts, the bills on the desk by their last
 * day, and the state or federal days. Nobody else's: the plan is the player's.
 */
export function officeDutyItems(
  core: CoreState,
  personId: string,
  through: string,
): DutyItem[] {
  if (!core.modules.has(OFFICE_DAY_MODULE_ID)) return [];
  const api = coreAPI(core);
  // Before the first day is played nobody is controlled yet, and the asker is the one about to be.
  const played = snapshotExplicitControlV1(core).personId ?? personId;
  if (played !== personId) return [];
  if (!officeHost.officesOf(api, personId).length) return [];
  const from = firstOpenDay(api, personId);
  const plan = dutyPlan(api, officeHost, personId);
  const out: DutyItem[] = [
    ...plan.booked.map((duty) => ({
      date: duty.date,
      line: dutyLine(core, duty),
      recordId: duty.id,
      series: duty.id,
      with: dutyPeople(core, duty),
      ...(duty.kind === "office-hours" ? { at: "office" as const } : {}),
    })),
    ...noDayItems(core, plan.noDay),
  ].filter((duty) => duty.date <= through);
  for (const bill of deskWaiting(api) as (BillRow & { signBy?: string })[]) {
    if (!bill.signBy)
      throw new Error(`${bill.id} is on the desk with no last day to sign it`);
    if (bill.signBy >= core.date && bill.signBy <= through)
      out.push({
        date: bill.signBy,
        line: say("desk", {
          bill: spokenDesignation(bill.number, bill.form.kind),
        }),
        recordId: bill.id,
        series: bill.id,
        with: [bill.sponsorId],
        at: "office",
      });
  }
  // The same entry's words are the same on every day it comes round.
  const said = new Map<string, string>();
  for (const entry of stateDaysAhead(api, personId, from, through)) {
    const series = `${entry.kind}:${entry.subject}`;
    if (!said.has(series))
      said.set(series, stateDutyLine(core, personId, entry));
    out.push({
      date: entry.date,
      line: said.get(series)!,
      recordId: entry.id,
      series: `${entry.kind}:${said.get(series)}`,
      with: stateDutyPeople(core, personId, entry),
      ...(entry.kind === "floor-session" ? { at: "chamber" as const } : {}),
    });
  }
  const federal = federalDaysAhead(api, personId, from, through);
  const open = federal.filter((row) => row.kind === "nomination");
  if (open.length > 1)
    out.push({
      date: open[0]!.date,
      line: say("nominations", { n: String(open.length) }),
      recordId: "cabinet:US",
      series: "nominations",
    });
  for (const row of federal) {
    if (row.kind === "nomination" && open.length > 1) continue;
    const nominee =
      row.kind === "nomination-vote"
        ? cabinetOf(api).find((post) => post.postId === row.subject)?.nomineeId
        : null;
    out.push({
      date: row.date,
      line: say(row.kind, {
        ...(row.kind === "chamber-session"
          ? {
              body: controls.officeDuties.chambers[
                row.subject as "house" | "senate"
              ],
            }
          : {}),
        ...(row.kind.startsWith("nomination")
          ? { title: cabinetTitle(row.subject) }
          : {}),
        ...(nominee ? { name: personName(core, nominee) } : {}),
      }),
      recordId: row.id,
      series: `${row.kind}:${row.subject}`,
    });
  }
  return out;
}
