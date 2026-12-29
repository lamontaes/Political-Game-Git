/**
 * Officials hold their office as a paid job (money stress audit defect 9).
 * Every official the officials engine seats, in town or anywhere else, gets
 * a salaried post (a job with no shift hours) and is paid on the 1st of each
 * month for the days they served: the town's state treasury pays its own
 * state's offices; the federal government and other states pay theirs as
 * outside payers (the game keeps treasuries only for the town's own
 * governments, and the federal one holds the town's share). Each payday is a gross
 * paycheck from the treasury, and the taxes the law in force says come out
 * of it go to each government with a treasury, as for any paycheck.
 * One payer per seat (OF6b, measured Nov 27: two played places over a year, no
 * person or seat on both lists): the office day pays only the local kinds its
 * pay table names (council, township board, mayor, county board, county
 * executive), to a resident whose term names them (`office-day-pay.ts`,
 * `reviewOfficeJobs`); this module pays the rows of the officials engine,
 * which seats state and federal officials and other places' members, so a
 * local seat is not on its list unless the officials engine seated a named
 * official there (a vacancy no resident accepted; not reached in the two
 * played years).
 * Salaries come from `data/research/offices/official-salaries-2026.json`:
 * a governor's is sourced, the rest are estimates with a spread; an office
 * the table lacks (an auditor, a public service commissioner) is paid the
 * state treasurer's salary, and its citation says so.
 *
 * An official with no household cost of their own (everyone filled in from
 * a recorded identity) is given one the day they are seated: the Consumer
 * Expenditure basket and a studio's rent, and the savings a family at their
 * pay keeps (official-living). Each payday they spend that month's cost out
 * of what they hold, to the outside account (their sellers are not in town).
 */
import salaries from "../../../data/research/offices/official-salaries-2026.json" with { type: "json" };
import { coreAPI, registerModule } from "../state";
import { BUDGETS_MODULE_ID, governments, withholdPay } from "./budgets";
import { notePublicPay, outsideAccountOf } from "../budgets-treasury";
import { OFFICIALS_MODULE_ID, officialOf, type OfficialRow } from "./officials";
import { registerHuskIncome } from "../husk-promoters";
import {
  addDays,
  daysBetween,
  makeIsoDate,
  daysBetweenText,
} from "../kernel/dates";
import type { ModuleRow } from "../module-data";
import type { CoreAPI, CoreModule, CoreState, Source } from "../types";
import { giveLivingCost, spendLivingCost } from "../official-living";
import payFacts from "../../../data/source/official-office-pay/facts.json" with { type: "json" };
import { OFFICES_MODULE_ID, officeById, termById } from "../offices-reads";
import { cabinetSeatTitle, congressTitle } from "../offices-state";
import { outsideGovernment } from "../outside-governments";
import { placeStateKey } from "../place-map";
import { keepsWhy } from "../why-kept";
import { lawInForce, stateLawInForce, type LawRowInput } from "./laws";
import { lawApplied, lawNoLongerApplies } from "../law-reach/applied";

export const OFFICIAL_PAY_MODULE_ID = "core2-official-pay-v1";

type SalaryRow = Readonly<Record<string, number | string | boolean | null>>;
const TABLE = salaries as unknown as {
  federal: SalaryRow & { source: string };
  states: Readonly<Record<string, SalaryRow & { source: string }>>;
  provenance: {
    estimated: {
      spreadPct: { governor: number; legislator: number; statewide: number };
      statewideShareOfGovernor: number;
      statewideShareBasis: string;
      estimatedFrom: string;
    };
  };
};
/** The sourced annual figures, each with the statute or commission it was read from. */
const SOURCED_PAY = new Map(
  payFacts.facts.map((c) => [`${c.office}:${c.state}`, c]),
);

/** Which salary row pays each office kind (the research file's keys). */
const FEDERAL_KEYS: Readonly<Record<string, string>> = {
  president: "president",
  "vice-president": "vicePresident",
  "us-senate": "senator",
  "us-house": "representative",
  // A cabinet secretary is paid at the Executive Schedule's Level I by the
  // federal government, not as the played state's treasurer by its treasury.
  "cabinet-secretary": "cabinetSecretary",
};
const STATE_KEYS: Readonly<Record<string, string>> = {
  governor: "governor",
  "lieutenant-governor": "lieutenantGovernor",
  "attorney-general": "attorneyGeneral",
  "secretary-of-state": "secretaryOfState",
  treasurer: "treasurer",
};
/** A statewide office the table lacks, or lists as not separate, is paid like these, in order. */
const STATEWIDE_FALLBACK = ["treasurer", "secretaryOfState", "attorneyGeneral"];

interface PayRow {
  id: string;
  personId: string;
  jobId: string;
  payerId: string;
  /** The office this pay is for, in its title's words; none for a post that is no office. */
  post?: string;
  annualMinor: number;
  citation: string;
  /** The figure's own provenance: SOURCED, or an estimate with its spread. */
  source: Source;
  /** Paid for every day before this one. */
  paidFrom: string;
  /** Pay earned that the treasury could not cover yet; paid first on the next payday it can. */
  owedMinor?: number;
  /** The day the office ended, when it has. */
  endedOn: string | null;
  /** The official's household was estimated here, so they spend what it costs each payday. */
  spends: boolean;
  /** False for a post a non-government payer funds (an outlet's staff living outside the town): no treasury line records it. */
  publicPay?: boolean;
}

const table = (api: CoreAPI, name: string) =>
  api.moduleState(OFFICIAL_PAY_MODULE_ID).table(name);

const isFederal = (row: OfficialRow) =>
  FEDERAL_KEYS[row.officeKind] !== undefined ||
  FEDERAL_KEYS[row.bodyKind] !== undefined;

export interface OfficialSalary {
  readonly annualMinor: number;
  readonly citation: string;
  readonly tag: "SOURCED" | "ESTIMATED";
  /** For an estimate: how far, in percent, the figure may be from the true one. */
  readonly spreadPct?: number;
  readonly estimatedFrom?: string;
  /** The law row in force the salary was read from, when a body has set it, and its series. */
  readonly lawId?: string;
  readonly lawSeries?: string;
}

/**
 * The law series that sets an office's yearly salary, in dollars, at the
 * office's own level: the nation's for a federal office, its state's for a
 * state office (a legislature's pay act or a governor's salary statute).
 */
export const salarySeries = (key: string) => `official-salary:${key}`;

/** Every office salary law series, federal and state: what dev mode and a body can set. */
export const SALARY_SERIES: readonly string[] = [
  ...new Set([
    ...Object.values(FEDERAL_KEYS),
    ...Object.values(STATE_KEYS),
    "legislatorAnnual",
  ]),
].map(salarySeries);

/** The salary row a body enacted for an office, in force on the date. */
function salaryLaw(
  api: CoreAPI,
  key: string,
  stateKey: string | null,
  date: string,
): LawRowInput | null {
  const answer = stateKey
    ? stateLawInForce(api, stateKey, salarySeries(key), date)
    : lawInForce(api, salarySeries(key), date);
  // Only the office's own level sets its pay: a state's act for its offices,
  // the nation's for federal ones (an act of another level does not reach it).
  const level = stateKey ? "state" : "federal";
  const row = answer.levels.find(
    (l) => l.level === level && !l.setAside && l.row,
  )?.row;
  return row && typeof row.value === "number" && row.value > 0 ? row : null;
}

const fromLaw = (row: LawRowInput, via = ""): OfficialSalary => ({
  annualMinor: Math.round(row.value! * 100),
  citation: `${row.series}${via}: the law in force, ${row.id}`,
  tag: "SOURCED",
  lawId: row.id,
  lawSeries: row.series,
});

/**
 * The office's yearly salary in cents and where the figure comes from. In a
 * world (`api`), the salary a body enacted for the office (its law row in
 * force on `date`) is paid; an office no act has set yet is paid the opening
 * table's figure. stopgapId: SG-LAWS-official-salary-opening-table
 */
export function officialSalary(
  row: OfficialRow,
  api?: CoreAPI,
  date: string = api?.state.date ?? "",
): OfficialSalary | null {
  const federal =
    FEDERAL_KEYS[row.officeKind] ?? FEDERAL_KEYS[row.bodyKind] ?? undefined;
  if (federal) {
    const law = api ? salaryLaw(api, federal, null, date) : null;
    if (law) return fromLaw(law);
    if (api) api.stopgap("SG-LAWS-official-salary-opening-table");
    const dollars = TABLE.federal[federal];
    return typeof dollars === "number"
      ? {
          annualMinor: dollars * 100,
          citation: `${federal}: ${TABLE.federal[`${federal}Source`] ?? TABLE.federal.source}`,
          tag: "SOURCED",
        }
      : null;
  }
  const state = TABLE.states[row.stateKey];
  if (!state) return null;
  const own =
    row.bodyKind === "legislature"
      ? "legislatorAnnual"
      : STATE_KEYS[row.officeKind];
  const spread = TABLE.provenance.estimated.spreadPct;
  for (const key of [...(own ? [own] : []), ...STATEWIDE_FALLBACK]) {
    const law = api ? salaryLaw(api, key, row.stateKey, date) : null;
    if (law)
      return fromLaw(
        law,
        key === own
          ? ""
          : ` (paid like the ${key}; no salary is set for ${row.officeKind})`,
      );
    const usps = row.stateKey.replace(/^US-/, "");
    const published =
      key === "governor"
        ? SOURCED_PAY.get(`governor:${usps}`)
        : key === "legislatorAnnual"
          ? SOURCED_PAY.get(`state-legislator:${usps}`)
          : undefined;
    const dollars = published?.annualDollars ?? state[key];
    if (typeof dollars !== "number") continue;
    if (api) api.stopgap("SG-LAWS-official-salary-opening-table");
    const via =
      key === own
        ? ""
        : ` (paid like the ${key}; the table has no row for ${row.officeKind})`;
    if (published)
      return {
        annualMinor: dollars * 100,
        citation: `${row.stateKey} ${key}${via}: ${published.sourceUrl} (${published.referencePeriod}). ${published.locator}`,
        tag: "SOURCED",
      };
    return {
      annualMinor: dollars * 100,
      citation: `${row.stateKey} ${key}${via}: ${state.source}`,
      tag: "ESTIMATED",
      spreadPct:
        key === "governor"
          ? spread.governor
          : key === "legislatorAnnual"
            ? spread.legislator
            : spread.statewide,
      estimatedFrom: TABLE.provenance.estimated.estimatedFrom,
    };
  }
  // No statewide figure at all (a territory): the share of the governor's pay
  // the table uses for the secretary of state and treasurer.
  const governor =
    SOURCED_PAY.get(`governor:${row.stateKey.replace(/^US-/, "")}`)
      ?.annualDollars ?? state.governor;
  if (typeof governor === "number") {
    const share = TABLE.provenance.estimated.statewideShareOfGovernor;
    return {
      annualMinor: Math.round(governor * share) * 100,
      citation: `${row.stateKey} ${share} of the governor's pay (the table has no statewide figure for ${row.officeKind}): ${state.source}`,
      tag: "ESTIMATED",
      spreadPct: TABLE.provenance.estimated.spreadPct.statewide,
      estimatedFrom: `${TABLE.provenance.estimated.estimatedFrom} ${TABLE.provenance.estimated.statewideShareBasis}`,
    };
  }
  return null;
}

const salarySource = (salary: OfficialSalary, asOf: string): Source =>
  salary.tag === "SOURCED"
    ? { tag: "SOURCED", asOf, citation: salary.citation }
    : {
        tag: "ESTIMATED",
        asOf,
        citation: salary.citation,
        estimatedFrom: `${salary.estimatedFrom} Spread: ${salary.spreadPct} percent either way.`,
      };

/**
 * Who pays an office: the town's state treasury for its own state's offices.
 * Federal officials are paid nationally, and another state's government pays
 * its own; both are outside payers, since the town's federal treasury holds
 * only the town's share of federal taxes and no other state keeps a treasury
 * here. The taxes withheld from their pay still go to every treasury kept.
 */
function payerFor(api: CoreAPI, row: OfficialRow): string {
  if (!isFederal(row) && api.state.modules.has(BUDGETS_MODULE_ID)) {
    const own = governments(api).find(
      (g) => g.level === "state" && g.id === row.stateKey,
    );
    if (own) return own.organizationId;
  }
  return outsideGovernment(api, isFederal(row) ? "US" : row.stateKey);
}

/**
 * An official of another state is counted, not paid person by person, until
 * the player knows them or they are in focus (owner, Nov 5: simulate from the
 * people there, keep only the result, generate on demand; the same people the
 * "why" records are kept for, `keepsWhy`). Their salary is still the seat's;
 * the pay row, post, living cost and monthly paycheck start the payday after
 * they are met, with no back pay. Federal officials and the player's own
 * state are paid from the start. stopgapId: SG-GOV-outside-officials-counted
 */
function countedUntilMet(api: CoreAPI, row: OfficialRow): boolean {
  if (isFederal(row)) return false;
  const core = api.state as CoreState;
  const own = placeStateKey(core.placeMetadata?.placeKey ?? "");
  if (own === undefined || row.stateKey === own) return false;
  return !keepsWhy(core, row.id);
}

/**
 * The title of the office an official holds, as its own record spells it for
 * that state: by their term, or for one named to a vacancy before a term is
 * written, by the office of that kind. A member of Congress is called what
 * their own state's or territory's member is (every House seat outside the
 * town is one kind, a delegate's too), and a cabinet post what the law says.
 */
function officeTitleOf(api: CoreAPI, row: OfficialRow): string {
  if (row.bodyKind === "us-senate" || row.bodyKind === "us-house")
    return congressTitle(row.stateKey, row.bodyKind);
  const term = row.termId ? termById(api, row.termId) : undefined;
  const office = term
    ? officeById(api, term.officeId)
    : (
        api
          .moduleState(OFFICES_MODULE_ID)
          .table("offices")
          .query("byJurisdiction", [
            isFederal(row) ? "US" : row.stateKey,
          ]) as unknown as { kind: string; title: string }[]
      ).find((held) => held.kind === row.officeKind);
  const title = office?.title ?? cabinetSeatTitle(row.seatId);
  if (title) return title;
  throw new Error(`No office on record for ${row.id} in ${row.seatId}.`);
}

function seat(api: CoreAPI, row: OfficialRow): void {
  const person = api.state.people.get(row.id);
  if (!person?.alive || table(api, "pay").get(row.id)) return;
  if (countedUntilMet(api, row)) {
    api.stopgap("SG-GOV-outside-officials-counted");
    return;
  }
  const salary = officialSalary(row, api);
  if (!salary) {
    // An office the table has no pay for still has a person with a household to keep, on no pay.
    keepHousehold(api, row, 0);
    return;
  }
  const payerId = payerFor(api, row);
  const firstJobId = `job:office:${row.seatId}:${row.id}`;
  const firstJob = (api.state as CoreState).jobs.get(firstJobId);
  // Returning to a seat starts a new service record; the ended post stays
  // in the person's history. Uninterrupted service keeps its original job.
  const jobId =
    firstJob?.endsAt !== undefined
      ? `${firstJobId}:${row.termId ?? api.state.date}`
      : firstJobId;
  const source = salarySource(salary, api.state.date);
  const post = officeTitleOf(api, row);
  // Someone already working keeps their job (many legislatures sit part
  // time) and is paid the salary besides; anyone else holds the office as
  // their job.
  const working =
    person.jobId !== undefined &&
    (api.state as CoreState).jobs.get(person.jobId)?.endsAt === undefined;
  if (!working)
    api.startSalariedPost({
      id: jobId,
      personId: row.id,
      organizationId: payerId,
      title: post,
      wageDailyMinor: Math.round(salary.annualMinor / 365),
      hoursDaily: 0,
      source,
    });
  table(api, "pay").put({
    id: row.id,
    personId: row.id,
    jobId: working ? person.jobId! : jobId,
    payerId,
    post,
    annualMinor: salary.annualMinor,
    citation: salary.citation,
    source,
    // Seated as the world opens, its pay runs from the start of the month
    // the first payday pays (or from the day it took office, if later): it
    // worked the days of this month before the world began. Seated later,
    // from today.
    paidFrom:
      api.state.date === api.state.startedAt
        ? [makeIsoDate(`${api.state.date.slice(0, 8)}01`), row.serviceStart]
            .filter((day) => day <= api.state.date)
            .sort()
            .at(-1)!
        : api.state.date,
    endedOn: null,
    spends: keepHousehold(api, row, salary.annualMinor),
  } satisfies PayRow as unknown as ModuleRow);
}

/** Gives a seated official the living cost and savings their pay implies; false when they already had a household cost. */
function keepHousehold(
  api: CoreAPI,
  row: OfficialRow,
  annualMinor: number,
): boolean {
  return giveLivingCost(api, {
    personId: row.id,
    stateKey: row.stateKey,
    annualMinor,
    governmentKey: isFederal(row) ? "US" : row.stateKey,
  });
}

/**
 * One paycheck from a government's treasury to an official (a salary or a
 * part-time seat's stipend): what the treasury holds is paid, the treasury's
 * spending on the post's line is noted, the law's taxes come out, and what it
 * could not cover is returned to be paid first on the next payday it can.
 */
export function payOfficialPaycheck(
  api: CoreAPI,
  input: {
    readonly id: string;
    readonly payerId: string;
    readonly personId: string;
    readonly dueMinor: number;
    readonly reasonKey: string;
    readonly source: Source;
    readonly jobId: string;
    /** The office paid for, in its title's words; none for a post that is no office. */
    readonly post?: string;
    readonly fromAt: string;
    readonly throughAt: string;
    /** False for a post a non-government payer funds: no treasury line records it. */
    readonly publicPay?: boolean;
  },
): { readonly paidMinor: number; readonly owedMinor: number } {
  if (input.dueMinor <= 0 || !api.state.people.get(input.personId)?.alive)
    return { paidMinor: 0, owedMinor: 0 };
  const accounts = api.accounts();
  const receipt = accounts.transfer({
    id: input.id,
    from: accounts.main(input.payerId),
    to: accounts.main(input.personId),
    amountMinor: input.dueMinor,
    reasonKey: input.reasonKey,
    partial: true,
    source: input.source,
  });
  if (receipt.paidMinor > 0 && api.state.modules.has(BUDGETS_MODULE_ID)) {
    if (input.publicPay !== false)
      notePublicPay(api, {
        id: receipt.id,
        organizationId: input.payerId,
        jobId: input.jobId,
        personId: input.personId,
        paidMinor: receipt.paidMinor,
      });
    withholdPay(api, {
      id: receipt.id,
      personId: input.personId,
      paidMinor: receipt.paidMinor,
      paidById: input.payerId,
      post: input.post,
      fromAt: input.fromAt,
      throughAt: input.throughAt,
    });
  }
  return {
    paidMinor: receipt.paidMinor,
    owedMinor: input.dueMinor - receipt.paidMinor,
  };
}

/**
 * An official's pay row at the salary in force on the first day the payday
 * pays for: a pay act a body enacted moves the salary from the next period
 * it pays, and the post's wage with it, so every reader of the job sees the
 * same pay. A post no official holds (an outlet's staff) keeps its pay.
 */
function resalaried(api: CoreAPI, row: PayRow): PayRow {
  const official = officialOf(api, row.id);
  if (!official) return row;
  const salary = officialSalary(official, api, row.paidFrom);
  // The pay act reaches the official it pays, by name, with what it changed
  // from the opening salary; an official it no longer pays leaves it.
  if (salary?.lawId && salary.lawSeries)
    lawApplied(api, {
      key: salary.lawSeries,
      lawId: salary.lawId,
      targetId: row.personId,
      target: "person",
      engine: OFFICIAL_PAY_MODULE_ID,
      what: "salary-set-by-law",
      amountMinor:
        salary.annualMinor - (officialSalary(official)?.annualMinor ?? 0),
    });
  for (const series of SALARY_SERIES)
    if (series !== salary?.lawSeries)
      lawNoLongerApplies(api, series, row.personId);
  if (!salary || salary.annualMinor === row.annualMinor) return row;
  const source = salarySource(salary, api.state.date);
  const next: PayRow = {
    ...row,
    annualMinor: salary.annualMinor,
    citation: salary.citation,
    source,
  };
  table(api, "pay").put(next as unknown as ModuleRow);
  const core = api.state as CoreState;
  const job = core.jobs.get(row.jobId);
  if (job && job.endsAt === undefined && row.jobId.startsWith("job:office:"))
    core.jobs.set(row.jobId, {
      ...job,
      wageDailyMinor: Math.round(salary.annualMinor / 365),
      source,
    });
  return next;
}

/** Pays each official for the days served since their last pay, on the 1st. */
function payMonth(api: CoreAPI): void {
  const today = makeIsoDate(api.state.date);
  // The town's outside account, the same for every official this payday:
  // paying them adds no organization.
  const outside = outsideAccountOf(api);
  for (const raw of table(api, "pay").rows()) {
    const row = resalaried(api, raw as unknown as PayRow);
    const through = row.endedOn && row.endedOn < today ? row.endedOn : today;
    const days = Math.max(0, daysBetweenText(row.paidFrom, through));
    const yearDays = daysBetween(
      makeIsoDate(`${Number(today.slice(0, 4)) - 1}${today.slice(4)}`),
      today,
    );
    const earnedMinor = Math.round((row.annualMinor * days) / yearDays);
    const dueMinor = earnedMinor + (row.owedMinor ?? 0);
    let owedMinor = 0;
    if (dueMinor > 0 && api.state.people.get(row.personId)?.alive) {
      owedMinor = payOfficialPaycheck(api, {
        id: `salary:${row.personId}:${today}`,
        payerId: row.payerId,
        personId: row.personId,
        dueMinor,
        reasonKey: "official.salary",
        source: {
          ...row.source,
          asOf: today,
          citation: `${days} days in office at ${row.annualMinor} a year${row.owedMinor ? `, with ${row.owedMinor} still owed from earlier paydays` : ""}. ${row.citation}`,
        },
        jobId: `job:office:${row.id}`,
        post: row.post,
        fromAt: row.paidFrom,
        throughAt: addDays(makeIsoDate(through), -1),
        publicPay: row.publicPay,
      }).owedMinor;
      if (row.spends) spendLivingCost(api, row.personId, days, outside);
    } else if (dueMinor <= 0 && days <= 0) continue;
    if (row.endedOn && row.endedOn <= today && owedMinor === 0)
      table(api, "pay").remove(row.id);
    else
      table(api, "pay").put({
        ...row,
        paidFrom: through,
        owedMinor,
      } as unknown as ModuleRow);
  }
}

/**
 * A salaried post its holder works outside the town, paid on the 1st of each
 * month by the employer that funds it, the way officials outside the town are
 * paid (people-press-out-of-town-staff-paid): a news outlet's staff who live in
 * the state's market city or with a national outlet. The paycheck leaves the
 * employer's account and is taxed as any paycheck is; their household cost is
 * spent by whoever gave it to them. False when the pay engine is not running
 * in this world.
 */
export function payPostFromOutside(
  api: CoreAPI,
  input: {
    readonly personId: string;
    readonly payerId: string;
    readonly annualMinor: number;
    readonly citation: string;
    readonly source: Source;
  },
): boolean {
  if (!api.state.modules.has(OFFICIAL_PAY_MODULE_ID)) return false;
  const id = `post:${input.personId}`;
  if (table(api, "pay").get(id)) return true;
  table(api, "pay").put({
    id,
    personId: input.personId,
    jobId: id,
    payerId: input.payerId,
    annualMinor: input.annualMinor,
    citation: input.citation,
    source: input.source,
    paidFrom: api.state.date,
    endedOn: null,
    spends: false,
    publicPay: false,
  } satisfies PayRow as unknown as ModuleRow);
  return true;
}

registerHuskIncome((core, personId) => {
  const api = coreAPI(core);
  const row = officialOf(api, personId);
  return row?.husk ? officialSalary(row, api)?.annualMinor : undefined;
});

/** Seat new officials, and end the post of anyone whose term ended. */
function review(api: CoreAPI): void {
  const officials = api
    .moduleState(OFFICIALS_MODULE_ID)
    .table("officials")
    .rows() as unknown as OfficialRow[];
  for (const row of officials) {
    if (row.ended === null) {
      seat(api, row);
      continue;
    }
    const pay = table(api, "pay").get(row.id) as unknown as PayRow | undefined;
    if (!pay || pay.endedOn) continue;
    const job = (api.state as CoreState).jobs.get(pay.jobId);
    if (job?.id.startsWith("job:office:") && job.endsAt === undefined)
      api.endJob(pay.jobId, `office-ended:${row.seatId}:${row.ended}`);
    table(api, "pay").put({
      ...pay,
      endedOn: row.ended,
    } as unknown as ModuleRow);
  }
}

/** Read-only view of a seated state or federal official's pay row from the one payroll. */
export function officialPayOf(
  api: CoreAPI,
  personId: string,
): Readonly<PayRow> | undefined {
  if (!api.state.modules.has(OFFICIAL_PAY_MODULE_ID)) return undefined;
  return table(api, "pay").get(personId) as unknown as PayRow | undefined;
}

const seenOfficials = new WeakMap<object, number>();

export const OFFICIAL_PAY_MODULE: CoreModule = {
  id: OFFICIAL_PAY_MODULE_ID,
  state: { schemaVersion: 1, tables: { pay: {} } },
  // An official who died is paid no more: their row ends the day they die,
  // read from the death's record, not on a later payday (one after the
  // year's last payday left it standing) or years later.
  eventKinds: ["life.death"],
  onEvent(api, event) {
    const died = new Set(event.personIds);
    for (const raw of table(api, "pay").rows()) {
      const row = raw as unknown as PayRow;
      if (died.has(row.personId)) table(api, "pay").remove(row.id);
    }
  },
  onDay(api) {
    if (!api.state.modules.has(OFFICIALS_MODULE_ID)) return undefined;
    // New officials are seated the day the roster grows; ended terms are
    // read on paydays. One look at the roster's size on other days.
    const size = api.moduleState(OFFICIALS_MODULE_ID).table("officials").size;
    const payday = api.state.date.endsWith("-01");
    if (payday || seenOfficials.get(api.state) !== size) {
      seenOfficials.set(api.state, size);
      review(api);
    }
    if (payday) payMonth(api);
    return undefined;
  },
};

export function openOfficialPay(core: CoreState): void {
  if (core.modules.has(OFFICIAL_PAY_MODULE_ID)) return;
  registerModule(core, OFFICIAL_PAY_MODULE);
  review(coreAPI(core));
}
