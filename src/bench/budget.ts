import { governmentProperName } from "../core2/government-proper-name";
import { townGovernment } from "../core2/output-number-readers";
import { coreAPI } from "../core2/state";
import {
  budgetPriorities,
  budgetsOf,
  chargedServicesOf,
  governmentOfJurisdiction,
  governments,
  lineBeforeBill,
  setBudgetPriorities,
  spendingPaymentsOf,
  withholdingOf,
} from "../core2/modules/budgets";
import {
  officeById,
  servingTerms,
  servingTermsOf,
  isOutsideOffice,
} from "../core2/modules/offices";
import { addDaysText, addMonths } from "../core2/kernel/dates";
import { gameStartDate } from "../core2/game-start";
import { appointmentsIn } from "../core2/modules/executive";
import { policyNames } from "./words";
import {
  debtBalanceMinor,
  federalDebtOf,
  employerGovernment,
  lineForPost,
  treasuryParameter,
} from "../core2/budgets-treasury";
import { countedJobHeads, countedJobsOf } from "../core2/counted-job-heads";
import { jobTitleSaid } from "../core2/person-work";
import { facePlace, holderFace } from "./government";
import { hasBackdrop } from "./backdrop-places";
import scenePlaces from "./data/scene-places.json" with { type: "json" };
import type { CoreState } from "../core2/types";
import lineNames from "../core2/data/budgets/line-names.json" with { type: "json" };
import { headsExecutive } from "../core2/offices-executives";

const NAMES = lineNames.lines as Record<string, { name: string }>;

/** The governments whose executive the person is, by the government's id. */
export function executiveOf(core: CoreState, personId: string): Set<string> {
  const api = coreAPI(core);
  const out = new Set<string>();
  for (const term of servingTermsOf(api, personId)) {
    const office = officeById(api, term.officeId);
    if (!office || !headsExecutive(office.kind)) continue;
    // The world keeps the budget of one state, its own: another state's governor has no books here.
    if (isOutsideOffice(api, office)) continue;
    // An office can name its city or municipio by another id than the government's.
    const government = governmentOfJurisdiction(api, office.jurisdiction);
    if (!government)
      throw new Error(
        `${office.id} heads ${office.jurisdiction}, which has no government.`,
      );
    out.add(government.id);
  }
  return out;
}

/** A budget line with the name its source table gives it; a line with no name is a defect the budget test lists. */
export const lineName = (line: string): string | undefined => NAMES[line]?.name;

const sorted = (lines: Readonly<Record<string, number>>) =>
  Object.entries(lines)
    .map(([line, minor]) => ({ line, name: lineName(line), minor }))
    .sort((a, b) => b.minor - a.minor);

/** How many fiscal years of a line's history the budget view hands the screens. */
const HISTORY_YEARS = 10;

/**
 * A yearly amount's trend for a timeline: its change against the year before
 * (in minor units and as a percent number, 5 for 5%, to one decimal), and the
 * amounts of the last years kept, oldest first. The change is null where the
 * government kept no earlier year; the percent also where the earlier year
 * was zero. The screens draw this and compute nothing.
 */
function trendOf(history: readonly { fiscalYear: number; minor: number }[]) {
  const latest = history[history.length - 1];
  const prior = history.length > 1 ? history[history.length - 2] : undefined;
  const changeMinor = latest && prior ? latest.minor - prior.minor : null;
  const changePct =
    changeMinor !== null && prior && prior.minor !== 0
      ? Math.round((changeMinor / Math.abs(prior.minor)) * 1000) / 10
      : null;
  return { changeMinor, changePct, history };
}

/**
 * A government's latest budget with each line's and each total's trend over
 * the years it kept (one budget row a year, so nothing is folded here).
 */
function withTrend(
  years: readonly ReturnType<typeof budgetsOf>[number][],
  latest: ReturnType<typeof totaled>,
) {
  // Oldest first, the last HISTORY_YEARS including the latest.
  const kept = [...years].reverse().slice(-HISTORY_YEARS);
  const sum = (lines: Readonly<Record<string, number>>) =>
    Object.values(lines).reduce((total, minor) => total + minor, 0);
  const line = (side: "revenueMinor" | "spendingMinor", name: string) =>
    kept.map((year) => ({
      fiscalYear: year.fiscalYear,
      minor: year[side][name] ?? 0,
    }));
  const total = (pick: (year: (typeof kept)[number]) => number) =>
    kept.map((year) => ({ fiscalYear: year.fiscalYear, minor: pick(year) }));
  const totals = (minor: number, history: ReturnType<typeof total>) => ({
    minor,
    ...trendOf(history),
  });
  return {
    ...latest,
    revenue: latest.revenue.map((row) => ({
      ...row,
      ...trendOf(line("revenueMinor", row.line)),
    })),
    spending: latest.spending.map((row) => ({
      ...row,
      ...trendOf(line("spendingMinor", row.line)),
    })),
    totals: {
      revenue: totals(
        latest.revenueMinor,
        total((year) => sum(year.revenueMinor)),
      ),
      spending: totals(
        latest.spendingMinor,
        total((year) => sum(year.spendingMinor)),
      ),
      balance: totals(
        latest.balanceMinor,
        total((year) => sum(year.revenueMinor) - sum(year.spendingMinor)),
      ),
    },
    historyYears: kept.length,
  };
}

/**
 * What a government's treasury has actually taken in and paid out, from the
 * cash journal's running totals for its accounts since the world opened, and
 * the cash those accounts hold now. Null where the journal holds nothing yet.
 * The totals are exact numbers until a long save's treasury passes 2^53 cents
 * (about $90 trillion), then the nearest number to the journal's exact sum.
 */
export function booksOf(core: CoreState, organizationId: string) {
  const journal = core.cashJournal;
  const totals = journal.totalsByOwner.get(organizationId);
  if (!totals?.count) return null;
  const accounts = coreAPI(core).accounts();
  let cashMinor = 0;
  for (const id of journal.accountsByOwner.get(organizationId) ?? [])
    cashMinor += accounts.balance(id);
  return {
    since: gameStartDate(),
    entries: totals.count,
    takenInMinor: Number(totals.grossCreditMinor),
    paidOutMinor: Number(totals.grossDebitMinor),
    cashMinor,
  };
}

/**
 * A budget as the screens show it: its lines largest first and the sums the
 * screen reads (revenue, spending and the balance between them), so no screen
 * adds the lines up itself.
 */
function totaled(
  budget: ReturnType<typeof budgetsOf>[number],
  heads: ReturnType<typeof headsOf>,
  askedMinor?: (line: string) => number,
) {
  const revenue = sorted(budget.revenueMinor);
  // What each line stood at before this year's budget bill changed it: what the departments
  // asked for, beside what was adopted; and who heads the department.
  const spending = sorted(budget.spendingMinor).map((row) => ({
    ...row,
    ...(heads.has(row.line)
      ? { head: heads.get(row.line)?.name, headRecord: heads.get(row.line) }
      : {}),
    ...(askedMinor ? { askedMinor: askedMinor(row.line) } : {}),
  }));
  const sum = (lines: readonly { minor: number }[]) =>
    lines.reduce((total, row) => total + row.minor, 0);
  return {
    fiscalYear: budget.fiscalYear,
    startsOn: budget.startsOn,
    endsOn: addDaysText(addMonths(budget.startsOn, 12), -1),
    adoptedOn: budget.adoptedOn,
    adoptedBy: budget.adoptedBy,
    revenue,
    spending,
    revenueMinor: sum(revenue),
    spendingMinor: sum(spending),
    balanceMinor: sum(revenue) - sum(spending),
  };
}

/**
 * Who heads each department, by budget line: the appointments record's holders, placed on
 * the line their post's pay draws on. A line the post table only gives to general
 * administration names no head: it would put every head on one department.
 */
function headsOf(
  core: CoreState,
  governmentId: string,
  level: string,
  viewerId: string,
) {
  const api = coreAPI(core);
  const heads = new Map<
    string,
    {
      personId: string;
      name: string;
      title: string;
      face: ReturnType<typeof holderFace>["face"];
    }
  >();
  const place = facePlace(core, viewerId);
  for (const row of appointmentsIn(api, governmentId)) {
    const line = lineForPost(
      level,
      `${level === "state" ? "state" : "town"}:${row.post}`,
    );
    if (line === "administration" || heads.has(line)) continue;
    const person = core.people.get(row.holderId);
    const name = person
      ? `${person.givenName} ${person.familyName}`
      : row.identity && `${row.identity.givenName} ${row.identity.familyName}`;
    if (name)
      heads.set(line, {
        personId: row.holderId,
        name,
        title: row.title,
        face: holderFace(
          core,
          { id: row.holderId, personId: person?.id },
          place,
        ).face,
      });
  }
  return heads;
}

/**
 * The government's chief executive (mayor, county executive, governor, President) as the
 * offices record holds them: a name, the card to open and the bust. Null where the seat is
 * vacant or the government has none.
 */
const OFFICE_ROOMS = scenePlaces.officeWorkplaces as unknown as Record<
  string,
  readonly string[] | undefined
>;

function chiefOf(core: CoreState, governmentId: string, viewerId: string) {
  const api = coreAPI(core);
  for (const row of servingTerms(api)) {
    const office = officeById(api, row.officeId);
    if (
      !office ||
      !headsExecutive(office.kind) ||
      governmentOfJurisdiction(api, office.jurisdiction)?.id !== governmentId
    )
      continue;
    const { cardId, face } = holderFace(
      core,
      { id: row.id, personId: row.personId },
      facePlace(core, viewerId),
    );
    return {
      name: `${row.identity.givenName} ${row.identity.familyName}`,
      title: office.title ?? null,
      // The room this office is worked in, from the scene-places list.
      backdrop: (OFFICE_ROOMS[office.kind] ?? []).find(hasBackdrop),
      party: row.party,
      cardId,
      face,
    };
  }
  return null;
}

/** Eight department strips and a single roll-up, as in the town and state budget drawings.
 * Each adopted line occurs in exactly one list. Keep the original key on the rows inside
 * the roll-up so an executive can still change the appropriation for that program.
 */
function departmentGroups(
  rows: ReturnType<typeof sorted>,
  prior: ReturnType<typeof budgetsOf>[number] | undefined,
  level: string,
) {
  const departmentKeys =
    level === "city" || level === "county"
      ? [
          "schools",
          "police",
          "highways",
          "administration",
          "fire",
          "healthAndHospitals",
          "housing",
          "parks",
        ]
      : level === "state"
        ? [
            "welfareAndMedicaid",
            "localAid",
            "higherEducation",
            "highways",
            "healthAndHospitals",
            "corrections",
            "police",
            "naturalResources",
          ]
        : rows
            .filter((row) => row.line !== "otherPrograms")
            .slice(0, 8)
            .map((row) => row.line);
  const departments = departmentKeys.flatMap((key) =>
    rows.filter((row) => row.line === key),
  );
  const remaining = rows.filter((row) => !departmentKeys.includes(row.line));
  const minor = remaining.reduce((sum, row) => sum + row.minor, 0);
  const priorMinor =
    prior &&
    Object.entries(prior.spendingMinor)
      .filter(([key]) => !departmentKeys.includes(key))
      .reduce((sum, [, value]) => sum + value, 0);
  return {
    departments: departments.map((row) => row.line),
    remaining: remaining.map((row) => row.line),
    minor,
    priorMinor,
    changeMinor: priorMinor === undefined ? null : minor - priorMinor,
  };
}

/** Actual transfers to outside payees in this fiscal year, newest first on each line.
 * The amounts are receipts inside the adopted line. They never enter the annual sum.
 */
function spendingReceipts(
  api: ReturnType<typeof coreAPI>,
  govId: string,
  startsOn: string,
) {
  const latestReceipts: Record<
    string,
    ReturnType<typeof spendingPaymentsOf>[number][]
  > = {};
  const seen = new Set<string>();
  const byDate = [...spendingPaymentsOf(api, govId)]
    .filter((row) => row.date >= startsOn && row.date <= api.state.date)
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  for (const row of byDate) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    const receipts = (latestReceipts[row.line] ??= []);
    receipts.push(row);
  }
  return latestReceipts;
}

/** A department's largest kinds of job named on its sheet; the rest are one row. */
const JOBS_LISTED = 3;

type JobRow = { title: string; heads: number; minor: number };

/**
 * Who each government employs, by budget line and job title: how many hold the
 * job and a year of their pay. Read from the open jobs (the people held as full
 * records) and the counted ones (everyone else).
 */
function staffOf(core: CoreState) {
  const api = coreAPI(core);
  const byGovernment = new Map<string, Map<string, Map<string, JobRow>>>();
  const days = treasuryParameter("daysPerYear");
  for (const org of core.organizations.values()) {
    const gov = employerGovernment(api, org.id);
    if (!gov) continue;
    const lines = byGovernment.get(gov.id) ?? new Map();
    byGovernment.set(gov.id, lines);
    const add = (
      job: Parameters<typeof jobTitleSaid>[1] & {
        readonly id: string;
        readonly wageDailyMinor: number;
      },
      heads: number,
    ) => {
      const line = lineForPost(gov.level, job.id, org.classification);
      const titles = lines.get(line) ?? new Map<string, JobRow>();
      lines.set(line, titles);
      const said = jobTitleSaid(core, job);
      const title = said.charAt(0).toUpperCase() + said.slice(1);
      const row = titles.get(title) ?? { title, heads: 0, minor: 0 };
      row.heads += heads;
      row.minor += Math.round(job.wageDailyMinor * days * heads);
      titles.set(title, row);
    };
    for (const jobId of core.finance.jobsByOrganization.get(org.id) ?? []) {
      const job = core.jobs.get(jobId);
      if (job && job.endsAt === undefined) add(job, 1);
    }
    for (const job of countedJobsOf(core, org.id))
      add(job, countedJobHeads(core, job));
  }
  return byGovernment;
}

/**
 * One line's sheet: its largest jobs and what is left of the line after them.
 * Where the pay on record is more than the line, there is no sheet to add up.
 */
function jobSheet(titles: ReadonlyMap<string, JobRow>, lineMinor: number) {
  const jobs = [...titles.values()]
    .sort((a, b) => b.minor - a.minor || a.title.localeCompare(b.title))
    .slice(0, JOBS_LISTED);
  const restMinor = lineMinor - jobs.reduce((sum, job) => sum + job.minor, 0);
  return restMinor < 0 ? undefined : { jobs, restMinor };
}

/** Every government over the town, its latest budget, and the player's taxes. */
export function budgetView(core: CoreState, personId: string) {
  if (!core.modules.has("core2-budgets-v1"))
    return { townGovernmentId: undefined, governments: [], withholding: null };
  const api = coreAPI(core);
  const executive = executiveOf(core, personId);
  const withheld = withholdingOf(api, personId);
  const byLine: Record<string, number> = {};
  for (const row of withheld)
    for (const line of row.lines) {
      const key = `${line.level} ${line.tax}`;
      byLine[key] = (byLine[key] ?? 0) + line.minor;
    }
  const home = core.people.get(personId as never)?.placeId;
  const names = policyNames();
  const staff = staffOf(core);
  return {
    // The town's own books: the government whose jurisdiction is the place the person lives in
    // (its city, or the county that runs a town with no city government), never another town's.
    townGovernmentId: home ? townGovernment(api, home)?.id : undefined,
    governments: governments(api).map((gov) => {
      const years = [...budgetsOf(api, gov.id)].sort(
        (a, b) => b.fiscalYear - a.fiscalYear,
      );
      const latest = years[0];
      // The year before, when the government kept one: "Last year" beside each line.
      const prior = years[1];
      const heads = headsOf(core, gov.jurisdictionId, gov.level, personId);
      return {
        ...gov,
        executive: chiefOf(core, gov.id, personId),
        // The listing holds names in capitals only; the proper name is the
        // place record's ("City of McCall"), never the capitals recased.
        name: governmentProperName(gov.name, gov.id),
        // The fee schedule belongs to revenue. Its component charges are already in that line.
        serviceFees: chargedServicesOf(api, gov.id).flatMap(
          ({ service, yearlyMinor }) => {
            const name = names[`fee-level:${service}`];
            return name && yearlyMinor ? [{ name, yearlyMinor }] : [];
          },
        ),
        debtMinor:
          gov.level === "federal"
            ? federalDebtOf(api).reduce(
                (sum, debt) => sum + debtBalanceMinor(debt),
                0,
              )
            : undefined,
        youAreExecutive: executive.has(gov.id),
        priorities: budgetPriorities(api, gov.id),
        books: booksOf(core, gov.organizationId),
        jobsByLine: Object.fromEntries(
          Object.entries(latest?.spendingMinor ?? {}).flatMap(
            ([line, minor]) => {
              const titles = staff.get(gov.id)?.get(line);
              const sheet = titles && jobSheet(titles, minor);
              return sheet ? [[line, sheet]] : [];
            },
          ),
        ),
        departmentGroups:
          latest &&
          departmentGroups(sorted(latest.spendingMinor), prior, gov.level),
        transactionsByLine: latest
          ? spendingReceipts(api, gov.id, latest.startsOn)
          : {},
        latest:
          latest &&
          withTrend(
            years,
            totaled(latest, heads, (line) =>
              lineBeforeBill(api, gov, latest.fiscalYear, line),
            ),
          ),
        prior: prior && totaled(prior, heads),
      };
    }),
    withholding: {
      paychecks: withheld.length,
      byLine,
    },
  };
}

/** The executive's priority for the next budget: a change to one line. */
export function setPriority(
  core: CoreState,
  personId: string,
  governmentId: string,
  line: string,
  changeMinor: number,
) {
  const view = budgetView(core, personId);
  const gov = view.governments.find((row) => row.id === governmentId);
  if (!gov?.youAreExecutive)
    throw new Error("Only the executive sets budget priorities.");
  if (!gov.latest?.spending.some((row) => row.line === line))
    throw new Error("That line is not in this budget.");
  const api = coreAPI(core);
  const changes = { ...budgetPriorities(api, governmentId)?.changes };
  // A line set back to nothing is one the executive leaves alone.
  if (changeMinor) changes[line] = changeMinor;
  else delete changes[line];
  setBudgetPriorities(api, { governmentId, setBy: personId, changes });
  return budgetPriorities(api, governmentId);
}
