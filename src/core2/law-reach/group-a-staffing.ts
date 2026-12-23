/**
 * Law reach, group A: a public-safety or administration budget line pays for
 * people. When the line changes, each public employer it funds in the town
 * (the police department for police, and so on) is funded for its opening
 * staff times the line against its base; the next morning it posts openings
 * for the positions it is newly funded for, which the jobs engine fills from
 * named and counted seekers alike (each hire records the line), or withdraws
 * them and lays off the line's own hires first, then its newest staff, to
 * match. Where the town has no such employer the funded positions stand on
 * the government's record.
 */
import type { CoreAPI, CoreState, JobInput, OrganizationInput } from "../types";
import { TOWN_WORKPLACES } from "../town-workplaces";
import type { ModuleRow } from "../module-data";
import type { PolicyHandler } from "./host";
import { appliedOn, lawApplied, lawNoLongerApplies } from "./applied";
import {
  BUDGETS_MODULE_ID,
  governments,
  lineBeforeBill,
  lineWithoutBills,
  type GovernmentRow,
} from "../modules/budgets";
import { countedStaffOf, residentsRuntime } from "../residents-reads";
import { countedJobsOf } from "../residents-economy";
import {
  fundedOpenings,
  hiredOnLineInForceSince,
  layOffCounted,
  postFundedOpenings,
  withdrawOpening,
} from "../modules/jobs";
import { budgetToday } from "./group-a-money";
import { onReachCalendar } from "./reach-workers";
import {
  currentStaff,
  ensureReachA,
  reachParameter,
  reachTable,
  REACH_A_MODULE_ID,
  selectorGroup,
  specOf,
  STAFFING,
  tomorrow,
  townOrganizations,
  writeRows,
} from "./group-a-records";

const STAFFING_KIND = "law-reach-a-staffing";

export interface StaffingRow {
  readonly id: string;
  readonly key: string;
  readonly organizationId: string;
  readonly baseStaff: number;
  readonly positions: number;
  readonly lawId: string;
  readonly setOn: string;
  /** The fiscal year the base staff was taken in. */
  readonly fiscalYear?: number;
  /** The government whose line it is. */
  readonly governmentId?: string;
  /**
   * The day the base staff was counted. Staff hired after it on openings the
   * line in force pays for (the patrol engine's hiring toward its line) are
   * positions the base line pays, not this row's base or raise.
   */
  readonly baseFrom?: string;
}

/**
 * Whether a bill's change still raises a government's line: the line today
 * against the year's adopted line less every change bills have carried into
 * it. A raise carried into a new fiscal year still counts; once the old
 * amount is put back, none does, whatever the year's own adoption added.
 */
export function lineRaisedByBills(
  api: CoreAPI,
  gov: GovernmentRow,
  line: string,
): boolean {
  const budget = budgetToday(api, gov);
  if (!budget) return false;
  return (
    (budget.spendingMinor[line] ?? 0) >
    lineWithoutBills(api, gov, budget.fiscalYear, line)
  );
}

/**
 * The staff a line's base funds at one employer this fiscal year. Within a
 * year it is the base the year's first change took. A new year starts from
 * the positions the line it carried in funded: a position the line funded
 * that nobody filled is still funded, so putting the line back cuts only
 * what the change added, never the staff the employer opened with. With no
 * earlier change by this government, it is the staff in place. A row is a
 * government's own (`staffingOf` keys it by government), so another
 * government's line at the same employer (a city's and a county's
 * administration lines fund one employer) never rebases it.
 */
export function baseStaffFor(
  held: StaffingRow | null,
  fiscalYear: number,
  inPlace: number,
): number {
  if (!held) return inPlace;
  return held.fiscalYear === fiscalYear ? held.baseStaff : held.positions;
}

/** The staffing a budget line funds at one employer, if a change by that government has set it. */
export function staffingOf(
  api: CoreAPI,
  key: string,
  organizationId: string,
  governmentId: string,
): StaffingRow | null {
  if (!api.state.modules.has(REACH_A_MODULE_ID)) return null;
  return (
    (reachTable(api, "staffing").get(
      `${key}:${organizationId}:${governmentId}`,
    ) as unknown as StaffingRow | undefined) ?? null
  );
}

/** Every government's staffing of one line at one employer. */
function staffingRowsOf(
  api: CoreAPI,
  key: string,
  organizationId: string,
): readonly StaffingRow[] {
  return (
    reachTable(api, "staffing").rows() as unknown as StaffingRow[]
  ).filter((r) => r.key === key && r.organizationId === organizationId);
}

/**
 * The government pays the positions its line funds, so its own row names the
 * pay the line commits to them for a year (paid out is negative): the funded
 * positions themselves where the town has no such employer, else the ones
 * its employers were funded for. The row is set to that pay, not added to.
 */
function paysPositions(
  api: CoreAPI,
  change: Parameters<PolicyHandler>[1],
  governmentOrganizationId: string,
  added: number,
  addedPayMinor: number,
  employed: boolean,
): void {
  const what = added > 0 ? "staff-funded" : "staff-cut";
  if (Math.abs(added) < 0.5) {
    if (employed) lawNoLongerApplies(api, change.key, governmentOrganizationId);
    return;
  }
  const held = appliedOn(api, change.key).find(
    (r) => r.targetId === governmentOrganizationId && r.lawId === change.lawId,
  );
  const pay = -Math.round(addedPayMinor);
  lawApplied(api, {
    key: change.key,
    lawId: change.lawId,
    targetId: governmentOrganizationId,
    target: "organization",
    engine: REACH_A_MODULE_ID,
    what: employed ? (added > 0 ? "positions-paid" : "positions-cut") : what,
    count: Math.max(1, Math.round(Math.abs(added))),
    amountMinor: pay - (held?.amountMinor ?? 0),
  });
}

/**
 * The job an employer with no staff of its own posts its openings from. First
 * the government's own payroll for that work: the role held most often at the
 * other public employers of its kind in this world (another town's public
 * schools, a neighboring department). Where no such employer pays anyone, the
 * kind's main role in the town's workplaces (a school's teacher, a police
 * department's officer) as some other payroll in this world pays it (a private
 * school's teacher). Within either, a job at the employer's own place comes
 * first, then one at a government-run employer, then a named worker's job
 * before a counted one's. Undefined where nobody in the world holds the role.
 */
export function roleTemplateJob(
  api: CoreAPI,
  organizationId: string,
  group: string,
): JobInput | undefined {
  const state = api.state as CoreState;
  const prefixes = selectorGroup(group);
  const ofKind = (classification: string | undefined) =>
    prefixes.some((prefix) => (classification ?? "").startsWith(prefix));
  const placeId = state.organizations.get(organizationId)?.placeId;
  const jobsAt = (keep: (org: OrganizationInput) => boolean) => {
    const held: { job: JobInput; rank: string }[] = [];
    for (const org of state.organizations.values()) {
      if (org.id === organizationId || !keep(org)) continue;
      const order = `${org.placeId === placeId ? 0 : 1}${org.governmentFacts ? 0 : 1}`;
      for (const s of currentStaff(api, org.id)) {
        const job = state.jobs.get(s.jobId);
        if (job && job.hoursDaily > 0)
          held.push({ job, rank: `${order}0${job.id}` });
      }
      for (const job of countedJobsOf(state, org.id))
        if (job.hoursDaily > 0) held.push({ job, rank: `${order}1${job.id}` });
    }
    return held;
  };
  const roleOf = (job: JobInput) => job.occupationClassification ?? job.title;
  const first = (
    held: readonly { job: JobInput; rank: string }[],
    role?: string,
  ) =>
    held
      .filter(({ job }) => roleOf(job) === role)
      .sort((a, b) => a.rank.localeCompare(b.rank))[0]?.job;
  const publicKind = jobsAt((org) => ofKind(org.classification));
  if (publicKind.length) {
    const roles = new Map<string, number>();
    for (const { job } of publicKind)
      roles.set(roleOf(job), (roles.get(roleOf(job)) ?? 0) + 1);
    const role = [...roles].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0]![0];
    return first(publicKind, role);
  }
  const role = TOWN_WORKPLACES.filter((w) =>
    ofKind(w.existing ?? w.classification),
  )
    .flatMap((w) => w.roles)
    .sort(
      (a, b) => b.weight - a.weight || a.title.localeCompare(b.title),
    )[0]?.occupation;
  if (!role) return undefined;
  return first(
    jobsAt(() => true).filter(
      ({ job }) => job.occupationClassification === role,
    ),
    role,
  );
}

/**
 * A year of the pay of the role an unstaffed employer would hire for
 * (`roleTemplateJob`): its hourly pay over its working days; zero with no
 * such role anywhere.
 */
function positionYearMinor(
  api: CoreAPI,
  organizationId: string,
  group: string,
): number {
  const template = roleTemplateJob(api, organizationId, group);
  return template
    ? (template.hourlyMinor ?? 0) *
        template.hoursDaily *
        api.parameter("jobsDaysPerYear")
    : 0;
}

export const staffing: PolicyHandler = (api, change) => {
  ensureReachA(api);
  const rule = STAFFING[change.key];
  if (!rule) return;
  // A line funds the staff of the government that runs the town's department:
  // its city or county. A place with no city or county government (a territory,
  // the District) is run by its state-level government, whose line funds them.
  const localIsState =
    change.level === "state" &&
    !governments(api).some((g) => g.level === "city" || g.level === "county");
  if (!rule.levels.includes(change.level) && !localIsState) return;
  if (!api.state.modules.has(BUDGETS_MODULE_ID)) return;
  const line = change.key.slice("budget-line:".length);
  const gov = governments(api).find((g) => g.level === change.level);
  const budget = gov ? budgetToday(api, gov) : null;
  if (!gov || !budget) return;
  // The line before this year's own budget bill: the amount the staff in place
  // was sized for, so a bill's raise or cut reaches the people it funds.
  const base = lineBeforeBill(api, gov, budget.fiscalYear, line);
  const employers = townOrganizations(api, rule.employers);
  const table = reachTable(api, "staffing");
  const funded = employers.length
    ? employers.map((o) => o.id)
    : [gov.organizationId];
  // The staff each employer's line base funds this year (none where the town
  // has no such employer).
  const baseStaffOf = new Map(
    funded.map((organizationId) => {
      const held = staffingOf(api, change.key, organizationId, gov.id);
      const inPlace = employers.length
        ? currentStaff(api, organizationId).length +
          countedStaffOf(api.state as CoreState, organizationId)
        : 0;
      return [
        organizationId,
        employers.length ? baseStaffFor(held, budget.fiscalYear, inPlace) : 0,
      ] as const;
    }),
  );
  // Employers with no paid staff at all (a school or town office the line pays
  // for that opened with nobody on its payroll) have no staff to grow by a
  // ratio: their positions are the money, as where the town has no employer,
  // shared among them and priced at what the role is paid on another such
  // public employer's payroll in this world.
  const unstaffed =
    employers.length > 0 &&
    [...baseStaffOf.values()].every((staff) => staff === 0);
  // An employer's staff grow with its line by the ratio of the line to what
  // it began the year at, so a line that began at nothing has no ratio; with
  // no such employer in the town, or none with staff, the positions are the
  // added money over what a position costs, which a line that began at
  // nothing has too.
  if (base <= 0 && employers.length && !unstaffed) return;
  const ratio = base > 0 ? (budget.spendingMinor[line] ?? 0) / base : 1;
  const addedMoney = (budget.spendingMinor[line] ?? 0) - base;
  let added = 0;
  let addedPayMinor = 0;
  for (const organizationId of funded) {
    const held = staffingOf(api, change.key, organizationId, gov.id);
    const baseStaff = baseStaffOf.get(organizationId)!;
    // The base is counted today unless this year's first change counted it.
    const baseFrom =
      held && held.fiscalYear === budget.fiscalYear && held.baseFrom
        ? held.baseFrom
        : api.state.date;
    // With no such employer in the town (a county jail elsewhere), the
    // government's record carries the positions the change funds or cuts.
    // An unstaffed employer's position costs a year of the role's pay; with no
    // such role on any public payroll in the world, nobody could be hired for
    // it, and the money funds no position.
    const yearOfPay = unstaffed
      ? positionYearMinor(api, organizationId, rule.employers)
      : reachParameter("publicPositionAnnualMinor");
    const positions = !employers.length
      ? addedMoney / yearOfPay
      : unstaffed
        ? yearOfPay > 0
          ? addedMoney / funded.length / yearOfPay
          : 0
        : baseStaff * ratio;
    const row: StaffingRow = {
      id: `${change.key}:${organizationId}:${gov.id}`,
      key: change.key,
      organizationId,
      baseStaff,
      positions,
      lawId: change.lawId,
      setOn: api.state.date,
      fiscalYear: budget.fiscalYear,
      governmentId: gov.id,
      baseFrom,
    };
    table.put(row as unknown as ModuleRow);
    writeRows(api, change.key, change.lawId, specOf(change.key, "positions"), [
      {
        id: organizationId,
        personId: null,
        count: Math.round(row.positions),
      },
    ]);
    // The staffing engine read the line: the employer is funded for these
    // positions against the staff it opened with, until the line is back at
    // its base.
    if (Math.abs(row.positions - baseStaff) >= 0.5)
      lawApplied(api, {
        key: change.key,
        lawId: change.lawId,
        targetId: organizationId,
        target: "organization",
        engine: REACH_A_MODULE_ID,
        what: row.positions > baseStaff ? "staff-funded" : "staff-cut",
        count: Math.max(1, Math.round(row.positions)),
      });
    else lawNoLongerApplies(api, change.key, organizationId);
    added += row.positions - baseStaff;
    addedPayMinor += (row.positions - baseStaff) * yearOfPay;
    // Each government's row has its own hiring round; a round reads every
    // government's row at the employer, so a city's raise and a county's
    // change adopted on different days (or together) both stand.
    const calendar = api.moduleCalendar(REACH_A_MODULE_ID);
    const key = `staffing:${row.id}:${api.state.date}`;
    if (employers.length && !calendar.get(key))
      calendar.schedule({
        key,
        date: tomorrow(api.state.date),
        kind: STAFFING_KIND,
        source: {
          tag: "SOURCED",
          citation: `Budget line ${line} amended by ${change.lawId}`,
          asOf: api.state.date,
        },
        sourceRecordIds: [row.id],
      });
  }
  paysPositions(
    api,
    change,
    gov.organizationId,
    added,
    addedPayMinor,
    employers.length > 0,
  );
};

/**
 * An employer's staff, named and counted, in the order a cut lets them go:
 * the newest hires first across both tiers (latest start, then last job id).
 * One model, two tiers: a counted worker's start is the date of their work
 * commitment in the household, the same date a full person's carries, so
 * filling one in does not move them.
 */
export function layoffOrder(
  api: CoreAPI,
  organizationId: string,
): readonly {
  jobId: string;
  personId: string;
  startsAt: string;
  counted: boolean;
}[] {
  const state = api.state as CoreState;
  const named = currentStaff(api, organizationId)
    .filter((s) => state.people.has(s.personId))
    .map((s) => ({ ...s, counted: false }));
  const rt = residentsRuntime(state);
  const wider = countedJobsOf(state, organizationId).map((job) => {
    const household = rt?.households.get(
      rt.householdOfPerson.get(job.personId) ?? "",
    );
    const commitment = household?.workCommitments.find(
      (c) => c.jobId === job.id,
    );
    return {
      jobId: job.id,
      personId: job.personId,
      startsAt: commitment?.startsAt ?? "",
      counted: true,
    };
  });
  return [...named, ...wider].sort(
    (a, b) =>
      b.startsAt.localeCompare(a.startsAt) || b.jobId.localeCompare(a.jobId),
  );
}

onReachCalendar(STAFFING_KIND, (api, work) => {
  const row = reachTable(api, "staffing").get(
    work.sourceRecordIds[0]!,
  ) as unknown as StaffingRow | undefined;
  if (!row) return;
  const state = api.state as CoreState;
  // Staff taken on since the base was counted on openings the line in force
  // pays for are the base line's, not this row's: they are neither held
  // against its positions nor let go by it.
  const ownBase = (jobId: string) =>
    !hiredOnLineInForceSince(
      jobId,
      row.organizationId,
      row.baseFrom ?? row.setOn,
    );
  const staff = currentStaff(api, row.organizationId).filter((s) =>
    ownBase(s.jobId),
  );
  // The employer's counted workers fill positions too, and the line's open
  // openings are positions already funded.
  const counted = countedJobsOf(state, row.organizationId).filter((j) =>
    ownBase(j.id),
  );
  const open = fundedOpenings(api, row.organizationId, row.key);
  // Another government's raise at this employer (a city's and a county's
  // administration lines fund one employer) still has openings nobody has
  // taken: they stay posted, whatever this government's own line did.
  const othersRaise = staffingRowsOf(api, row.key, row.organizationId)
    .filter((r) => r.id !== row.id)
    .reduce((n, r) => n + Math.max(0, r.positions - r.baseStaff), 0);
  const target =
    Math.round(row.positions) +
    Math.min(open.length, Math.max(0, Math.round(othersRaise)));
  const held = staff.length + counted.length;
  let posted = 0;
  const laidOff: { id: string; target: "person" | "group" }[] = [];
  if (target > held + open.length) {
    // The line funds more positions than are held or posted: the employer
    // posts the rest, and the jobs engine's matching fills them from named and
    // counted seekers alike.
    // An employer with nobody on staff copies the role from another public
    // employer of its kind (`roleTemplateJob`).
    const template =
      staff[0]?.jobId ??
      counted[0]?.id ??
      (STAFFING[row.key]
        ? roleTemplateJob(api, row.organizationId, STAFFING[row.key]!.employers)
            ?.id
        : undefined);
    if (template)
      posted = postFundedOpenings(api, {
        organizationId: row.organizationId,
        templateJobId: template,
        count: target - held - open.length,
        key: row.key,
        lawId: row.lawId,
      });
  } else if (target < held + open.length) {
    // Cut back: openings not yet filled are withdrawn first, then the people
    // the line hired go (the newest first), then the newest of the rest.
    let over = held + open.length - target;
    for (const position of [...open].reverse()) {
      if (over <= 0) break;
      withdrawOpening(api, position);
      over -= 1;
    }
    const lineHires = new Map(
      appliedOn(api, row.key)
        .filter((r) => r.what === "hired-on-budget-line")
        .map((r) => [r.targetId, r.since]),
    );
    const everyone = layoffOrder(api, row.organizationId).filter((o) =>
      ownBase(o.jobId),
    );
    const hiredOnLine = everyone
      .filter((o) => lineHires.has(o.personId))
      .sort((a, b) =>
        lineHires.get(b.personId)!.localeCompare(lineHires.get(a.personId)!),
      );
    // The rest: the newest hires first across both tiers (the same order for
    // a named person and a counted one).
    for (const s of [
      ...hiredOnLine,
      ...everyone.filter((o) => !lineHires.has(o.personId)),
    ]) {
      if (over <= 0) break;
      if (s.counted) {
        if (!layOffCounted(api, s.jobId)) continue;
      } else api.endJob(s.jobId, work.key);
      laidOff.push({
        id: s.personId,
        target: s.counted ? "group" : "person",
      });
      over -= 1;
    }
  }
  // Someone the line hired who has since left every employer it funds
  // (quit, moved, died) no longer holds a job it pays for.
  const rule = STAFFING[row.key];
  const funded = new Set<string>();
  for (const org of rule ? townOrganizations(api, rule.employers) : []) {
    for (const s of currentStaff(api, org.id)) funded.add(s.personId);
    for (const job of countedJobsOf(state, org.id)) funded.add(job.personId);
  }
  // With no bill's raise left in the line, a raise's hire still on staff
  // (the base had room once others left, or the year's adoption grew the
  // line) holds a base position, and the raise no longer applies to them. A
  // raise carried into a new fiscal year still funds its hires.
  // A hire stays on the line while any government's raise at this employer stands.
  const raised = staffingRowsOf(api, row.key, row.organizationId).some((r) => {
    const lineGov = r.governmentId
      ? governments(api).find((g) => g.id === r.governmentId)
      : undefined;
    return lineGov
      ? lineRaisedByBills(api, lineGov, r.key.slice("budget-line:".length))
      : r.positions > r.baseStaff;
  });
  for (const r of appliedOn(api, row.key))
    if (
      r.what === "hired-on-budget-line" &&
      (!funded.has(r.targetId) || !raised)
    )
      lawNoLongerApplies(api, row.key, r.targetId);
  for (const s of laidOff)
    lawApplied(api, {
      key: row.key,
      lawId: row.lawId,
      targetId: s.id,
      target: s.target,
      engine: REACH_A_MODULE_ID,
      what: "laid-off-budget-cut",
    });
  if (posted || laidOff.length)
    api.emit({
      id: `law-reach-staffing:${row.id}:${api.state.date}`,
      date: api.state.date,
      kind: "public-staffing-changed",
      personIds: laidOff.filter((s) => s.target === "person").map((s) => s.id),
      placeId: state.organizations.get(row.organizationId)!.placeId,
      source: work.source,
      publicRecord: true,
      news: true,
      facts: {
        organizationId: row.organizationId,
        budgetLine: row.key,
        posted: String(posted),
        laidOff: String(laidOff.length),
        lawId: row.lawId,
      },
    });
});
