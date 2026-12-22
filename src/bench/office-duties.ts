/**
 * The coming duties of the player's office as the calendar says them: who and
 * what, from the records each duty comes from (the office-day engine's plan
 * for a local office, and the state's and the federal day's own calendars).
 * The words are the labels in controls.json; nothing here is stored.
 */
import { spokenDesignation } from "../english/bill-names";
import { capitalized, dateWords } from "../english/plain-words.mjs";
import {
  appointmentsIn,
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
  dutiesAhead,
  federalDaysAhead,
  firstOpenDay,
  interviewOutlet,
  legislativeLeaders,
  OFFICE_DAY_MODULE_ID,
  officeHost,
  pendingBillsOf,
  petitionerOf,
  stateDaysAhead,
  stateOfficeOf,
  type Duty,
  type DutyKind,
  type FederalDuty,
  type StateDayEntry,
} from "../core2/modules/office-day";
import { officeById } from "../core2/modules/offices";
import { lawChain } from "../core2/modules/laws";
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
}

/** Every kind the engines can put on the calendar has its label, or the build fails. */
type LineKey =
  | DutyKind
  | "office-hours-with"
  | "desk"
  | StateDayEntry["kind"]
  | "legislative-leaders-unnamed"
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
      return say(kind, { place: townName(core) });
    case "interview": {
      const outlet = interviewOutlet(api, personId);
      const name =
        outlet &&
        core.organizations.get(outlet.organizationId as EntityId)?.name;
      return say(kind, {
        outlet:
          name && outletTelling(api, outlet.organizationId, name)?.the
            ? `the ${name}`
            : name,
      });
    }
    case "meet-department-head": {
      const head = appointmentsIn(api, lawChain(api).townPlaceId).find(
        (row) => row.holderId === targetId,
      );
      return say(kind, {
        name: personName(core, targetId),
        title: head?.title.toLowerCase(),
      });
    }
    case "talk-to-colleague": {
      const bill = pendingBillsOf(api, personId).find((row) =>
        members(api, row.bodyOfficeId).some(
          (term) => memberKey(term) === targetId,
        ),
      );
      return say(kind, {
        name: personName(core, targetId),
        bill: bill && spokenDesignation(bill.number, bill.form.kind),
      });
    }
    case "cut-ribbon": {
      const project = ribbonsToCut(api).find((row) => row.id === targetId);
      return say(kind, {
        work: project && lineName(project.line)?.toLowerCase(),
      });
    }
    case "name-department-head":
      return say(kind, {
        title: postsToFill(api, personId)
          .find((post) => post.key === targetId)
          ?.title.toLowerCase(),
      });
    case "state-of-the-city": {
      const office = officeById(api, targetId);
      return say(kind, {
        place:
          office?.level === "county" ? office.governmentName : townName(core),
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

/** The town's own name, without its state. */
const townName = (core: CoreState): string =>
  String(core.placeMetadata.placeName).split(",")[0]!;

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
      return say(entry.kind, {
        committee: (controls.officeDuties.committees as Record<string, string>)[
          entry.subject.slice(entry.subject.lastIndexOf(":") + 1)
        ],
      });
    case "caucus":
      return say(entry.kind, { party: partyName(office.party) ?? undefined });
    case "appointment":
      return say(entry.kind, {
        title: statePostsToFill(api, personId)
          .find((post) => post.key === entry.subject)
          ?.title.toLowerCase(),
      });
    case "executive-order":
      return say(entry.kind, {
        order: policyNames()[orderQuestionOf(entry.subject) ?? ""],
      });
    case "legislative-leaders": {
      const leaders = legislativeLeaders(api, office.stateKey);
      return leaders.length
        ? say("legislative-leaders", {
            names: namesSaid(leaders.map((id) => personName(core, id))),
          })
        : say("legislative-leaders-unnamed");
    }
    case "clemency": {
      const petitioner = petitionerOf(api, office.stateKey, entry.subject);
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
 * Every coming duty of the offices the person holds, through a date, each on
 * its day: the local acts, the bills on the desk by their last day, and the
 * state or federal days.
 */
export function officeDutyItems(
  core: CoreState,
  personId: string,
  through: string,
): DutyItem[] {
  if (!core.modules.has(OFFICE_DAY_MODULE_ID)) return [];
  const api = coreAPI(core);
  if (!officeHost.officesOf(api, personId).length) return [];
  const from = firstOpenDay(api, personId);
  const out: DutyItem[] = dutiesAhead(api, officeHost, personId)
    .filter((duty) => duty.date <= through)
    .map((duty) => ({
      date: duty.date,
      line: dutyLine(core, duty),
      recordId: duty.id,
      series: duty.id,
    }));
  for (const bill of deskWaiting(api) as (BillRow & { signBy?: string })[])
    if (bill.signBy && bill.signBy >= core.date && bill.signBy <= through)
      out.push({
        date: bill.signBy,
        line: say("desk", {
          bill: spokenDesignation(bill.number, bill.form.kind),
        }),
        recordId: bill.id,
        series: bill.id,
      });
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
