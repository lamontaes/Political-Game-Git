/**
 * The pay a law raised, counted on the paydays that pay it. A wage law (the
 * minimum wage, the public pay floor, the teacher minimum salary) raises a
 * job's hourly pay once; the money it moves is the added pay each payday
 * after, not the raise's day. The engine that raises a job notes the raise
 * here (`notePayRaise`), and on each payday that pays the job, full or
 * counted, the added rate times the hours paid goes onto the law's reach row
 * for that worker or group (`lawApplied`), in dollars actually paid, like
 * every other engine's rows. A raise stops counting when the law's row for
 * that target is ended (a repeal, a worker the law no longer holds) or the
 * job ends.
 */
import type { ModuleRow } from "../module-data";
import { residentsRuntime } from "../residents-reads";
import type {
  CoreAPI,
  CoreState,
  CountedWagesNotice,
  JobInput,
} from "../types";
import type { WorkPayrollJournalReceipt } from "../work-payroll-cash";
import { lawApplied, type AppliedTarget, type LawAppliedRow } from "./applied";

export const RAISED_PAY_TABLE = "raisedPay";

/** A raise a law gave one job, read on the job's paydays. */
export interface RaisedPayRow {
  readonly id: string;
  /** The policy key whose reach row the added pay goes on. */
  readonly key: string;
  readonly lawId: string;
  readonly jobId: string;
  /** The reach row's target: the full worker, or an employer's counted workers as one group. */
  readonly targetId: string;
  readonly target: AppliedTarget;
  /** The engine that raised the pay (its module id). */
  readonly engine: string;
  /** The employer, for a counted job (its counted wage flow's payer). */
  readonly employerId: string | null;
  /** The hourly pay the raise added, in minor units. */
  readonly addedHourlyMinor: number;
}

export const RAISED_PAY_STATE = {
  [RAISED_PAY_TABLE]: {
    indexes: {
      byJob: { fields: ["jobId"] },
      byEmployer: { fields: ["employerId"] },
    },
  },
} as const;

/** The law-reach host's id (host.ts), kept here so engines import no host code. */
const HOST_ID = "core2-law-effects-v1";

function table(api: CoreAPI) {
  return api.moduleState(HOST_ID).table(RAISED_PAY_TABLE);
}

/**
 * Note that a law raised a job's hourly pay. The job's next paydays add the
 * raise times the hours paid to the law's reach row for the target. A later
 * raise under the same key replaces this one. A no-op in a world with no
 * law-reach host.
 */
export function notePayRaise(
  api: CoreAPI,
  input: {
    readonly key: string;
    readonly lawId: string;
    readonly jobId: string;
    readonly targetId: string;
    readonly target: AppliedTarget;
    readonly engine: string;
    readonly employerId?: string;
    readonly addedHourlyMinor: number;
  },
): void {
  if (!api.state.modules.has(HOST_ID) || !(input.addedHourlyMinor > 0)) return;
  const row: RaisedPayRow = {
    id: `raised|${input.key}|${input.jobId}`,
    key: input.key,
    lawId: input.lawId,
    jobId: input.jobId,
    targetId: input.targetId,
    target: input.target,
    engine: input.engine,
    employerId: input.employerId ?? null,
    addedHourlyMinor: input.addedHourlyMinor,
  };
  table(api).put(row as unknown as ModuleRow);
}

/** The law's open reach row for the raise's target, while the same law still stands there. */
function openRow(api: CoreAPI, row: RaisedPayRow): LawAppliedRow | undefined {
  const held = api
    .moduleState(HOST_ID)
    .table("applied")
    .get(`applied|${row.key}|${row.targetId}`) as unknown as
    LawAppliedRow | undefined;
  return held && !held.endedOn && held.lawId === row.lawId ? held : undefined;
}

function credit(
  api: CoreAPI,
  row: RaisedPayRow,
  held: LawAppliedRow,
  amountMinor: number,
): void {
  if (!(amountMinor > 0)) return;
  lawApplied(api, {
    key: row.key,
    lawId: row.lawId,
    targetId: row.targetId,
    target: held.target,
    engine: held.engine,
    what: held.what,
    count: held.count,
    amountMinor,
  });
}

/**
 * A full worker's payday: each law that raised the job adds its share of the
 * pay paid. A job that has ended still has its last pay to come, so its raise
 * is read until the period holding its last day is paid in full.
 */
export function raisedPayOnPayroll(
  api: CoreAPI,
  receipt: Readonly<WorkPayrollJournalReceipt>,
): void {
  if (!api.state.modules.has(HOST_ID)) return;
  const paid: readonly {
    jobId: string;
    paidMinor: number;
    throughAt: string;
    arrearsAfterMinor: number;
  }[] = receipt.group === true ? receipt.components : [receipt];
  const core = api.state as CoreState;
  const raises = table(api);
  for (const { jobId, paidMinor, throughAt, arrearsAfterMinor } of paid) {
    const rows = raises.query("byJob", [jobId]) as unknown as RaisedPayRow[];
    if (!rows.length) continue;
    const job = core.jobs.get(jobId);
    const hourly = job ? hourlyOf(job) : 0;
    const lastPaid =
      !job ||
      (job.endsAt !== undefined &&
        job.endsAt <= throughAt &&
        !(arrearsAfterMinor > 0));
    for (const row of rows) {
      const held = openRow(api, row);
      if (held && hourly > 0 && paidMinor > 0)
        // The added rate's share of the pay paid this payday: the hours paid times the raise.
        credit(
          api,
          row,
          held,
          (paidMinor * Math.min(row.addedHourlyMinor, hourly)) / hourly,
        );
      if (!held || lastPaid) raises.remove(row.id);
    }
  }
}

/**
 * An employer's counted workers are paid: each law that raised a job this
 * wage flow pays adds the raise's share of that job's part of the pay, as
 * the flow keeps it (its pay per day times the period), scaled to what was
 * actually paid.
 */
export function raisedPayOnCountedWages(
  api: CoreAPI,
  notice: Readonly<CountedWagesNotice>,
): void {
  if (!api.state.modules.has(HOST_ID) || !(notice.paidMinor > 0)) return;
  const raises = table(api);
  const rows = raises.query("byEmployer", [
    notice.employerId,
  ]) as unknown as RaisedPayRow[];
  if (!rows.length) return;
  const rt = residentsRuntime(api.state as CoreState);
  // The notice names the flow paid and its date: "<flow id>@<date>".
  const flow = rt?.flows.get(notice.id.slice(0, notice.id.lastIndexOf("@")));
  const perDay = flow?.perDayMinorByJob;
  if (!rt || !flow || !perDay || !(flow.amountMinor > 0)) return;
  const scale = Math.min(1, notice.paidMinor / flow.amountMinor);
  const byTarget = new Map<
    string,
    { row: RaisedPayRow; held: LawAppliedRow; amount: number }
  >();
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const job = rt.jobs.get(row.jobId);
    const held = openRow(api, row);
    if (!held || !job || job.endsAt !== undefined) {
      raises.remove(row.id);
      continue;
    }
    const day = perDay[row.jobId];
    const hourly = hourlyOf(job);
    if (day === undefined || !(hourly > 0)) continue;
    const at = `${row.key}|${row.targetId}`;
    const sum = byTarget.get(at) ?? { row, held, amount: 0 };
    sum.amount +=
      ((day *
        (flow.periodFactor ?? 1) *
        Math.min(row.addedHourlyMinor, hourly)) /
        hourly) *
      scale;
    byTarget.set(at, sum);
  }
  for (const { row, held, amount } of byTarget.values())
    credit(api, row, held, amount);
}

function hourlyOf(job: JobInput): number {
  return (
    job.hourlyMinor ??
    (job.hoursDaily > 0 ? job.wageDailyMinor / job.hoursDaily : 0)
  );
}
