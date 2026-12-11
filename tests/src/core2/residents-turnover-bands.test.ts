/**
 * How a played year's hires, quits, layoffs and separations land against the
 * BLS JOLTS 2025 annual averages, plus a separate attendance diagnostic, in
 * a place drawn from all 56 on a seed nobody chose (pool item
 * research-residents-turnover-rates-and-report). The reference data includes
 * CPS absence rates; a comparable played-world absence report remains open.
 * The bands check totals; they never decide one worker's outcome.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { JOBS_MODULE_ID } from "../../../src/core2/modules/jobs";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import {
  countedHeadsOf,
  countedJobHeads,
} from "../../../src/core2/residents-economy";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import {
  absenceRate,
  joltsRate,
  turnoverReport,
} from "../../../scripts/core2/turnover-check";

const seed = process.env.TURNOVER_SEED ?? randomBytes(8).toString("hex");

/** The measure counts private businesses' jobs only: a post on a government's payroll is not one. */
const isPrivate = (
  core: Parameters<typeof turnoverReport>[0],
  job: { id: string; organizationId?: string },
) =>
  !job.id.startsWith("job:public:") &&
  !(
    job.organizationId !== undefined &&
    core.publicOrganizations.has(job.organizationId)
  );

it("the data carries every JOLTS industry row for each of the four rates, and the CPS absence rows", () => {
  for (const kind of [
    "hires",
    "totalSeparations",
    "quits",
    "layoffsAndDischarges",
  ] as const) {
    expect(joltsRate(kind), kind).toBeGreaterThan(0);
    expect(
      joltsRate(kind, "Accommodation and food services"),
      kind,
    ).toBeGreaterThan(0);
    expect(joltsRate(kind, "Government"), kind).toBeGreaterThan(0);
  }
  // Quits and layoffs are parts of separations, in every row.
  for (const industry of ["Total", "Retail trade", "Government"])
    expect(
      joltsRate("quits", industry)! +
        joltsRate("layoffsAndDischarges", industry)!,
      industry,
    ).toBeLessThanOrEqual(joltsRate("totalSeparations", industry)! + 0.15);
  expect(absenceRate("Public sector")).toBeGreaterThan(
    absenceRate("Private sector")!,
  );
});

it("reports a played year's monthly turnover rates against JOLTS, by record id", () => {
  setBookkeeping(false);
  const place = drawPlace(seed, "residents-turnover");
  const where = `seed ${seed}, ${place.name} (${place.key}), world seed ${place.seed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const from = core.date;
  const to = addDays(makeIsoDate(from), 365);
  // Attendance diagnostic only: completed job-weeks with any missed work
  // segment, read before rollups age out. This is not the CPS absence rate:
  // it does not select full-time workers' main jobs, hours below 35, or the
  // survey's included reasons. The comparable report and counted absence
  // mechanic remain in research-residents-cadence-sourced and
  // people-residents-cadence-mechanic.
  const seen = new Set<string>();
  let plannedWeeks = 0;
  let absentWeeks = 0;
  const absentSample: string[] = [];
  const readWeeks = () => {
    for (const [key, week] of core.work.rollups) {
      if (seen.has(key) || week.weekStartedAt < from) continue;
      if (addDays(makeIsoDate(week.weekStartedAt), 7) > core.date) continue;
      seen.add(key);
      if (week.plannedDays <= 0 || !core.people.has(week.personId)) continue;
      plannedWeeks += 1;
      if (week.missedDays > 0) {
        absentWeeks += 1;
        if (absentSample.length < 3)
          absentSample.push(
            `${week.personId} on ${week.jobId} week of ${week.weekStartedAt}`,
          );
      }
    }
  };
  while (core.date < to) {
    const next = addDays(makeIsoDate(core.date), 7);
    advanceCore(core, next < to ? next : to);
    readWeeks();
  }
  const absenceShare =
    plannedWeeks > 0 ? (100 * absentWeeks) / plannedWeeks : 0;
  const report = turnoverReport(core, from, to);
  const lines = Object.entries(report.rates).map(
    ([kind, r]) =>
      `${kind}: ${r.town.toFixed(2)} a month against JOLTS ${r.jolts}`,
  );
  process.stdout.write(
    `turnover: ${where}; ${report.employed} employed; changes ${JSON.stringify(report.counts)}; ${lines.join("; ")}; ids ${JSON.stringify(report.ids)}\n`,
  );
  process.stdout.write(
    `attendance diagnostic: ${where}; full-person job-weeks with a missed work segment ${absentWeeks} of ${plannedWeeks} (${absenceShare.toFixed(2)} percent), e.g. ${absentSample.join("; ")}; not comparable to CPS absence rates (${absenceRate("Private sector")} private, ${absenceRate("Public sector")} public); counted absence not measured (SG-CORE-residents-cadence)\n`,
  );
  expect(report.employed, where).toBeGreaterThan(0);
  // Private jobs only (JOLTS' private rates): the count leaves out every government post, which are
  // most of a drawn town's open jobs.
  let openJobs = 0;
  let privateJobs = 0;
  for (const job of core.jobs.values())
    if (!job.endsAt) {
      openJobs += 1;
      if (isPrivate(core, job)) privateJobs += 1;
    }
  for (const job of residentsRuntime(core)?.jobs.values() ?? [])
    if (!job.endsAt) {
      openJobs += countedJobHeads(core, job);
      if (isPrivate(core, job)) privateJobs += countedJobHeads(core, job);
    }
  expect(report.employed, `${where}: private jobs only`).toBe(privateJobs);
  expect(
    privateJobs,
    `${where}: private of ${openJobs} open jobs`,
  ).toBeLessThanOrEqual(openJobs);
  expect(Object.keys(report.counts).length, where).toBeGreaterThan(0);
  // The diagnostic has a nonempty denominator from actual work rollups.
  expect(
    plannedWeeks,
    `${where}: full people's work weeks read`,
  ).toBeGreaterThan(0);
  for (const r of Object.values(report.rates))
    expect(Number.isFinite(r.town), where).toBe(true);
}, 600_000);

it("counts a counted job as the heads it stands for, as the jobs engine does", () => {
  setBookkeeping(false);
  // Places are drawn (opened at three times their sample size) until one has
  // counted households that stand for more than one person each.
  const tried: string[] = [];
  for (let n = 0; n < 6; n++) {
    const place = drawPlace(`${seed}:weighted:${n}`, "residents-turnover");
    const where = `seed ${seed}:weighted:${n}, ${place.name} (${place.key}), world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      countScale: 3,
    });
    let records = 0;
    let people = 0;
    for (const job of core.jobs.values())
      if (!job.endsAt && isPrivate(core, job)) {
        records += 1;
        people += 1;
      }
    for (const job of residentsRuntime(core)?.jobs.values() ?? [])
      if (!job.endsAt && isPrivate(core, job)) {
        records += 1;
        people += countedJobHeads(core, job);
      }
    const report = turnoverReport(core, core.date, core.date);
    expect(report.employed, where).toBe(people);
    if (people > records) return;
    tried.push(`${where}: ${people} people, ${records} records`);
  }
  throw new Error(
    `no drawn place had weighted counted jobs: ${tried.join("; ")}`,
  );
}, 600_000);

it("keeps a past change's weight when its counted worker is filled in as a full person", () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let n = 0; n < 6; n++) {
    const place = drawPlace(`${seed}:fill:${n}`, "residents-turnover");
    const where = `seed ${seed}:fill:${n}, ${place.name} (${place.key}), world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      countScale: 3,
    });
    const from = core.date;
    advanceCore(core, addDays(makeIsoDate(from), 60));
    const to = core.date;
    const rows = coreAPI(core)
      .moduleState(JOBS_MODULE_ID)
      .table("changes")
      .rows() as unknown as {
      id: string;
      jobId: string;
      personId: string;
      heads?: number;
    }[];
    // A change made for a counted worker who stood for several people, on a
    // job that stood for several heads (a job kept for a filled-in record
    // stands for one head, whatever its holder's household weighs).
    const row = rows.find(
      (r) =>
        !core.jobs.has(r.jobId) &&
        (r.heads ?? 1) > 1 &&
        countedHeadsOf(core, r.personId) > 1,
    );
    if (!row) {
      tried.push(`${where}: no weighted change in 60 days`);
      continue;
    }
    const before = turnoverReport(core, from, to);
    const weight = row.heads;
    expect(weight, `${where}: ${row.id} stores its weight`).toBeGreaterThan(1);
    fillInPerson(core, row.personId);
    expect(countedHeadsOf(core, row.personId), where).toBe(1);
    const after = turnoverReport(core, from, to);
    expect(after.counts, `${where}: ${row.id} counts across fill-in`).toEqual(
      before.counts,
    );
    expect(
      (
        coreAPI(core)
          .moduleState(JOBS_MODULE_ID)
          .table("changes")
          .get(row.id) as unknown as { heads?: number }
      ).heads,
      where,
    ).toBe(weight);
    process.stdout.write(
      `fill-in keeps weight: ${where}; ${row.id} stood for ${weight} before and after; counts ${JSON.stringify(after.counts)}\n`,
    );
    return;
  }
  throw new Error(`no place had a weighted change: ${tried.join("; ")}`);
}, 600_000);

it("counts a staff cut that sheds part of a counted job as a layoff of the heads it shed, and employment by the heads left", () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let n = 0; n < 6; n++) {
    const place = drawPlace(`${seed}:shed:${n}`, "residents-turnover");
    const where = `seed ${seed}:shed:${n}, ${place.name} (${place.key}), world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      countScale: 10,
    });
    const from = core.date;
    const end = addDays(makeIsoDate(from), 70);
    const rt = residentsRuntime(core)!;
    const changes = coreAPI(core).moduleState(JOBS_MODULE_ID).table("changes");
    // Each counted job's heads the day before, so a cut is read against what
    // the job stood for when the employer made it.
    while (core.date < end) {
      const heads = new Map<string, number>();
      for (const job of rt.jobs.values())
        if (!job.endsAt) heads.set(job.id, countedJobHeads(core, job));
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
      const cuts = (
        changes.rows() as unknown as {
          id: string;
          kind: string;
          date: string;
          jobId: string;
          heads?: number;
          values: { headsShed: number; headsLeft: number };
        }[]
      ).filter((r) => r.kind === "staff-shed" && r.date === core.date);
      if (!cuts.length) continue;
      const report = turnoverReport(core, from, end);
      let shed = 0;
      for (const cut of changes.rows() as unknown as {
        kind: string;
        jobId: string;
        values: { headsShed: number };
      }[])
        if (
          cut.kind === "staff-shed" &&
          (!rt.jobs.has(cut.jobId) || isPrivate(core, rt.jobs.get(cut.jobId)!))
        )
          shed += cut.values.headsShed;
      for (const cut of cuts) {
        const job = rt.jobs.get(cut.jobId)!;
        expect(cut.heads, `${where}: ${cut.id} moved the heads it shed`).toBe(
          cut.values.headsShed,
        );
        expect(
          countedJobHeads(core, job),
          `${where}: ${cut.id} leaves the job its heads left`,
        ).toBe(cut.values.headsLeft);
        expect(
          heads.get(cut.jobId),
          `${where}: ${cut.id} cut a job that stood for the heads shed and left`,
        ).toBeCloseTo(cut.values.headsShed + cut.values.headsLeft, 9);
      }
      expect(report.counts["staff-shed"], where).toBeCloseTo(shed, 9);
      const layoffs =
        (report.counts.layoff ?? 0) + shed + (report.counts.closure ?? 0);
      expect(report.rates.layoffs.town, where).toBeCloseTo(
        (100 * layoffs) / 12 / report.employed,
        9,
      );
      let employed = 0;
      for (const job of core.jobs.values())
        if (!job.endsAt && isPrivate(core, job)) employed += 1;
      for (const job of rt.jobs.values())
        if (!job.endsAt && isPrivate(core, job))
          employed += countedJobHeads(core, job);
      expect(report.employed, where).toBeCloseTo(employed, 9);
      process.stdout.write(
        `staff cut: ${where}; ${cuts.map((c) => `${c.id} shed ${c.values.headsShed} of ${heads.get(c.jobId)}, ${c.values.headsLeft} left`).join("; ")}; ${report.employed} employed; staff-shed ${report.counts["staff-shed"]}\n`,
      );
      return;
    }
    tried.push(`${where}: no staff cut in 70 days`);
  }
  throw new Error(
    `no drawn place cut part of a counted job: ${tried.join("; ")}`,
  );
}, 900_000);
