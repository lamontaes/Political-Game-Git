/**
 * What a constituent's own records hand the office-hours scene (owner, Nov 9:
 * "a bunch of different scenes and scenarios and variants", drawn "from
 * people's lives and the world's records"): the employer they lost and how
 * long ago, the back rent a notice names and the day it runs out, the hourly
 * pay under the legal floor, and the relative at home who needs care. Each is
 * a fact of the scene cited to the records it came from, and each is set only
 * where its record is on the books, so a line that names it plays only then.
 * The variant that plays is chosen by arc-variant.ts from the same records;
 * this file only words what they say.
 */
import { P } from "../core2/parameters";
import { daysBetweenText } from "../core2/kernel/dates";
import { careNeedOf } from "../core2/care-need";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import {
  CASES_MODULE_ID,
  openCasesOf,
  type CaseRow,
} from "../core2/modules/offices";
import { STAFF_MODULE_ID, servingStaffOf } from "../core2/modules/staff";
import { countSaid, daysSaid } from "../english/count-words";
import rules from "./data/constituent-help-facts.json" with { type: "json" };
import { JOBS_MODULE_ID, wordsWeighedFor } from "../core2/modules/jobs";
import { dollars } from "../english/bill-sections";
import { spanSaid } from "../english/span-words";
import type { Fact } from "../english/scene-talk-words";
import { organizationName, spokenDate } from "./words";
import type { VariantChoice } from "./arc-variant";

/** The job a person lost most recently before a day: the jobs module's newest layoff row. */
export function lastLayoff(
  core: Readonly<CoreState>,
  personId: PersonId,
  before: string,
) {
  if (!core.modules.has(JOBS_MODULE_ID)) return null;
  const rows = coreAPI(core as CoreState)
    .moduleState(JOBS_MODULE_ID)
    .table("changes")
    .query("byPerson", [personId]) as unknown as {
    id: string;
    date: string;
    kind: string;
    organizationId: string;
  }[];
  return (
    rows
      .filter((row) => row.kind === "layoff" && row.date < before)
      .sort((x, y) => y.date.localeCompare(x.date) || x.id.localeCompare(y.id))[
      P.zero
    ] ?? null
  );
}

/**
 * What the constituent's case on the office's books says (constituent-cases.ts
 * CaseRow), for the moves of the case-help set (data/english/scene-move-sets.json):
 *
 * - `problem-work` / `problem-wage` / `problem-rent`: the problem the case
 *   was opened for;
 * - `agency`: the office the official refers it to by taking it up;
 * - `respond-in`: when the office decides it if nobody does sooner ("in
 *   seven days"), from the case's deadline;
 * - `employer` and `since` (a job seeker's last layoff), `money-left` (how
 *   a job seeker's savings or a rent notice household's cash stand, in
 *   words), `pay` and `floor` (a wage complaint),
 *   `owed` and `deadline` (a rent notice's back rent and the day it runs out);
 * - `other-cases`: the official's other open cases; `staffer`: the aide who
 *   would take the case, where the official has staff.
 *
 * A fact is set only where its record is on the books.
 */
export function caseFacts(
  core: Readonly<CoreState>,
  askerId: PersonId,
  cause: { id: string; date: string; facts: Readonly<Record<string, string>> },
): Record<string, Fact> {
  const facts: Record<string, Fact> = {};
  const caseId = cause.facts.caseId;
  if (!caseId || !core.modules.has(CASES_MODULE_ID)) return facts;
  const api = coreAPI(core as CoreState);
  const row = api.moduleState(CASES_MODULE_ID).table("cases").get(caseId) as
    CaseRow | undefined;
  if (!row) return facts;
  const ids = [caseId];
  const said = (text: string) => ({ text, sourceRecordIds: ids });
  facts[
    row.problem === "paid-under-minimum-wage"
      ? "problem-wage"
      : row.problem === "rent-notice"
        ? "problem-rent"
        : "problem-work"
  ] = said("yes");
  const agency = (rules.agencyByProblem.value as Record<string, string>)[
    row.problem
  ];
  if (agency) facts.agency = said(agency);
  facts["respond-in"] = said(
    daysSaid(Math.max(P.one, daysBetweenText(cause.date, row.respondBy))),
  );
  if (row.problem === "paid-under-minimum-wage") {
    const hourly = Number(row.facts.hourlyMinor ?? P.zero);
    const floor = Number(row.facts.floorMinor ?? P.zero);
    if (hourly > P.zero) facts.pay = said(dollars(hourly));
    if (floor > P.zero) facts.floor = said(dollars(floor));
  } else if (row.problem === "rent-notice") {
    // The notice the case was brought for: the back rent it names, to the
    // dollar, and the day it runs out, from the case's own facts.
    const ids_ = [caseId, String(row.facts.caseId ?? "")].filter(Boolean);
    const owed = Number(row.facts.owedMinor ?? P.zero);
    if (owed > P.zero)
      facts.owed = {
        text: dollars(Math.round(owed / P.minorPerDollar) * P.minorPerDollar),
        sourceRecordIds: ids_,
      };
    const cureBy = String(row.facts.cureBy ?? "");
    if (cureBy)
      facts.deadline = {
        text: spokenDate(cureBy, cause.date),
        sourceRecordIds: ids_,
      };
    const band = rules.moneyLeft.value.find(
      (row_) => row.severity >= row_.atLeast,
    );
    if (band && row.severity > P.zero) facts["money-left"] = said(band.said);
  } else {
    const loss = lastLayoff(core, askerId, cause.date);
    const org = loss ? core.organizations.get(loss.organizationId) : undefined;
    if (loss) {
      facts.since = {
        text: spanSaid(daysBetweenText(loss.date, cause.date)),
        sourceRecordIds: [loss.id],
      };
      // Only an employer is named as one: a layoff row that points at an
      // account or any other record that is not an employer leaves the lines
      // that say {employer} out, and the lines without it play instead.
      if (org?.kind === "employer")
        facts.employer = {
          text: organizationName(org),
          sourceRecordIds: [loss.id, org.id],
        };
    }
    // How their savings stand, in words, from the case's severity.
    const band = rules.moneyLeft.value.find(
      (row_) => row.severity >= row_.atLeast,
    );
    if (band && row.severity > P.zero) facts["money-left"] = said(band.said);
  }
  const others = openCasesOf(api, row.officialId, row.id);
  if (others > P.zero) {
    const words = rules.otherCases.value;
    facts["other-cases"] = said(
      others === P.one
        ? words.one
        : words.more.replace("{count}", countSaid(others)),
    );
  }
  if (core.modules.has(STAFF_MODULE_ID)) {
    const aide = servingStaffOf(api, row.officialId)
      .map((staffer) => core.people.get(staffer.personId))
      .find((person) => person?.alive);
    if (aide)
      facts.staffer = { text: aide.givenName, sourceRecordIds: [aide.id] };
  }
  return facts;
}

/**
 * What a visitor who comes back speaks from: the case they first came with
 * (`caseFacts`), and
 *
 * - `visit-<ending>`: how that talk ended, by its ending's id
 *   (purpose-arcs.json, constituent-help);
 * - `visit-ago`: how long ago it was;
 * - `case-helped` / `case-declined`: what the office decided;
 * - `openings-tried`: how many openings weighed them with the official's word
 *   behind them since, where any did (jobs.ts `wordsWeighedFor`).
 *
 * The cause is the player's answer (`scene.reply`), whose own cause is the
 * visit. A return called for an answer whose case is not on the books is an
 * error, never a guess.
 */
export function visitorBackFacts(
  core: Readonly<CoreState>,
  askerId: PersonId,
  reply: { id: string; date: string; facts: Readonly<Record<string, string>> },
  today: string,
): Record<string, Fact> {
  const visit = core.durableLog.get(reply.facts.causeId ?? "");
  const caseId = visit?.facts?.caseId;
  const row = caseId
    ? (coreAPI(core as CoreState)
        .moduleState(CASES_MODULE_ID)
        .table("cases")
        .get(caseId) as CaseRow | undefined)
    : undefined;
  if (!visit || !caseId || !row)
    throw new Error(
      `A visitor came back about no visit on record: ${reply.id}`,
    );
  if (!reply.facts.ending)
    throw new Error(`A visitor came back about no ending: ${reply.id}`);
  const said = (text: string, ...ids: string[]) => ({
    text,
    sourceRecordIds: ids,
  });
  const tried = core.modules.has(JOBS_MODULE_ID)
    ? wordsWeighedFor(coreAPI(core as CoreState), askerId).filter(
        (weighed) => weighed.caseId === caseId,
      )
    : [];
  return {
    ...caseFacts(core, askerId, {
      id: visit.id,
      date: visit.date,
      facts: { caseId },
    }),
    [`visit-${reply.facts.ending}`]: said("yes", reply.id),
    "visit-ago": said(spanSaid(daysBetweenText(reply.date, today)), reply.id),
    ...(row.status === "helped" || row.status === "declined"
      ? { [`case-${row.status}`]: said("yes", caseId) }
      : {}),
    ...(tried.length
      ? {
          "openings-tried": said(
            countSaid(tried.length),
            ...tried.map((weighed) => weighed.id),
          ),
        }
      : {}),
  };
}

export function constituentFacts(
  core: Readonly<CoreState>,
  askerId: PersonId,
  cause: { id: string; date: string; facts: Readonly<Record<string, string>> },
  variant: VariantChoice | null,
): Record<string, Fact> {
  const facts: Record<string, Fact> = caseFacts(core, askerId, cause);
  if (!variant) return facts;
  const api = coreAPI(core as CoreState);
  const person = core.people.get(askerId);
  if (!person) return facts;
  // A rent notice on the household: what it owes, to the dollar, and the day.
  if ((variant.reads["notice-served"] ?? P.zero) > P.zero) {
    const rows = (
      api
        .moduleState("housing")
        .table("cases")
        .query("byHousehold", [person.householdId]) as unknown as {
        id: string;
        open?: boolean;
        owedAtNoticeMinor?: number;
        cureBy?: string;
      }[]
    )
      .filter((row) => row.open)
      .sort((a, b) => b.id.localeCompare(a.id));
    const row = rows[P.zero];
    if (row) {
      if ((row.owedAtNoticeMinor ?? P.zero) > P.zero)
        facts.owed = {
          text: dollars(
            Math.round(row.owedAtNoticeMinor! / P.minorPerDollar) *
              P.minorPerDollar,
          ),
          sourceRecordIds: [row.id],
        };
      if (row.cureBy)
        facts.deadline = {
          text: spokenDate(row.cureBy, cause.date),
          sourceRecordIds: [row.id],
        };
    }
  }
  // Sickness at home: the relative whose care asks the most, named only where
  // that need is the larger of the two (theirs against the asker's own).
  const home = variant.reads["household-illness"] ?? P.zero;
  if (home > P.zero && home > (variant.reads["own-illness"] ?? P.zero)) {
    let best: { id: PersonId; need: number } | undefined;
    for (const id of core.households.get(person.householdId)?.memberIds ?? []) {
      const kin = core.people.get(id);
      if (id === askerId || !kin?.alive) continue;
      const need = careNeedOf(core, id);
      if (need > (best?.need ?? P.zero)) best = { id, need };
    }
    const kin = best ? core.people.get(best.id) : undefined;
    if (kin)
      facts.relative = {
        text: kin.givenName,
        sourceRecordIds: [kin.id, person.householdId],
      };
  }
  return facts;
}
