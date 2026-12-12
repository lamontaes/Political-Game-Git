import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  enactLaw,
  lawChain,
  lawInForce,
  LAWS_MODULE_ID,
} from "../../../src/core2/modules/laws";
import { coreAPI } from "../../../src/core2/state";
import {
  lawReach,
  type LawAppliedRow,
} from "../../../src/core2/law-reach/applied";
import { minimumWageExempt } from "../../../src/core2/wage-floor";

// A minimum wage raise's reach is the pay it added, counted on each payday
// after the raise: for a full worker, the added rate's share of each
// paycheck's gross, to the cent. The old reach was one day's added pay,
// written once on the raise's day, and grew no more (pool item
// dev-mode-wage-floor-reach-is-one-days-pay).
const seed = process.env.WAGE_REACH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 12;
const HOST = "core2-law-effects-v1";

describe(`a minimum wage's reach in a played world (seed ${seed})`, () => {
  it("counts the pay the raise added on each payday, full and counted", () => {
    const passed: string[] = [];
    for (let i = 0; i < DRAWS; i += 1) {
      const place = drawPlace(`${seed}:${i}`, "wage-reach-paid");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const core = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      }).core;
      const api = coreAPI(core);
      const inTown = (organizationId: string) =>
        core.visiblePlaceIds.has(
          core.organizations.get(organizationId)?.placeId ?? "",
        );
      const covered = [...core.jobs.values()].filter(
        (j) =>
          j.endsAt === undefined &&
          (j.hourlyMinor ?? 0) > 0 &&
          (j.hoursDaily ?? 0) > 0 &&
          inTown(j.organizationId) &&
          !minimumWageExempt(core, j.id, j.organizationId),
      );
      if (!covered.length) {
        passed.push(`${where}: no covered full job in town`);
        continue;
      }
      // Three dollars over the state's wage, or over the lowest covered rate
      // where that is higher, so the raise reaches someone.
      const state = lawChain(api).levels.find((l) => l.level === "state")!;
      const floor =
        Math.max(
          lawInForce(api, "minimum-wage").value ?? 0,
          Math.min(...covered.map((j) => j.hourlyMinor ?? 0)),
        ) + 300;
      enactLaw(api, {
        jurisdiction: state.jurisdiction,
        level: "state",
        series: "minimum-wage",
        value: floor,
        unit: "minor/hour",
        effectiveDate: addDays(makeIsoDate(core.date), 1),
        measureId: "wage-reach-test",
        citation: "Test act: the state minimum wage three dollars higher",
      });
      // Past the wage taking effect and the pay review that applies it.
      advanceCore(core, addDays(makeIsoDate(core.date), 35));
      const law = lawInForce(api, "minimum-wage").governing;
      expect(law, where).toBeDefined();
      const applied = api.moduleState(HOST).table("applied");
      const row = (id: string) =>
        applied.get(id) as unknown as LawAppliedRow | undefined;
      const lawRows = () =>
        (applied.rows() as unknown as LawAppliedRow[]).filter(
          (r) => r.lawId === law!.id,
        );
      const raises = api
        .moduleState(LAWS_MODULE_ID)
        .table("raises")
        .rows() as unknown as {
        personId: string;
        jobId: string;
        fromMinor: number;
        toMinor: number;
        lawId: string;
      }[];
      // Full workers raised by this law whose only job, ever, is the raised
      // job, still open: a pay record is the person's, not the job's, so a
      // job that ended or a new one would put pay the law did not raise in
      // the paydays counted. (Seed da98001620b5c03d, Hancock, Wisconsin:
      // person_7bc24e596c49bf81's raised job ended on Feb 19 and a county
      // job at more than the floor started on Feb 20; the old check kept
      // them, as only one job was open on the day.)
      const commitments = [...core.work.commitments.values()];
      const onlyTheRaisedJob = (personId: string, jobId: string) => {
        const held = commitments.filter((c) => c.personId === personId);
        return (
          held.length === 1 &&
          held[0]!.jobId === jobId &&
          held[0]!.endsAt === undefined &&
          core.jobs.get(jobId)?.endsAt === undefined
        );
      };
      const workers = raises
        .filter((r) => r.lawId === law!.id && r.toMinor === floor)
        .filter(
          (r) =>
            onlyTheRaisedJob(r.personId, r.jobId) &&
            core.jobs.get(r.jobId)?.hourlyMinor === floor,
        );
      const counted = lawRows().filter(
        (r) => r.key === "minimum-wage" && r.target === "group",
      );
      if (!workers.length || !counted.length) {
        passed.push(
          `${where}: ${workers.length} full and ${counted.length} counted raised`,
        );
        continue;
      }
      const gross = (personId: string) =>
        (core.work.payByQuarter.get(personId) ?? []).reduce(
          (sum, q) => sum + q.grossMinor,
          0,
        );
      const quarter = (personId: string) =>
        new Map(
          (core.work.payByQuarter.get(personId) ?? []).map((q) => [
            q.quarter,
            q.grossMinor,
          ]),
        );
      const startAmount = new Map(
        workers.map((w) => [
          w.personId,
          row(`applied|minimum-wage|${w.personId}`)?.amountMinor ?? 0,
        ]),
      );
      const expected = new Map(workers.map((w) => [w.personId, 0]));
      const countedStart = new Map(counted.map((r) => [r.id, r.amountMinor]));
      const lawStart = lawRows().reduce((s, r) => s + r.amountMinor, 0);
      const town = lawChain(api).townPlaceId;
      const reachStart = lawReach(api, law!.id, town).amountMinor;
      // A month, a day at a time: each day's new gross, the added rate's share
      // of it rounded to the cent as each payday is.
      for (let day = 0; day < 31; day += 1) {
        const before = new Map(
          workers.map((w) => [w.personId, quarter(w.personId)]),
        );
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
        for (const w of workers) {
          const was = before.get(w.personId)!;
          let paid = 0;
          for (const q of core.work.payByQuarter.get(w.personId) ?? [])
            paid += q.grossMinor - (was.get(q.quarter) ?? 0);
          expected.set(
            w.personId,
            expected.get(w.personId)! +
              Math.round((paid * (floor - w.fromMinor)) / floor),
          );
        }
      }
      // Still only the raised job at the month's end: no job ended or began
      // that month to put other pay in the paydays.
      const checked = workers.filter(
        (w) =>
          onlyTheRaisedJob(w.personId, w.jobId) &&
          core.jobs.get(w.jobId)?.hourlyMinor === floor &&
          gross(w.personId) > 0,
      );
      expect(
        checked.length,
        `${where}: raised workers still at the floor`,
      ).toBeGreaterThan(0);
      let moreThanADay = 0;
      for (const w of checked) {
        const added =
          (row(`applied|minimum-wage|${w.personId}`)?.amountMinor ?? 0) -
          startAmount.get(w.personId)!;
        const want = expected.get(w.personId)!;
        expect(
          Math.abs(added - want),
          `${where}: ${w.personId} (job ${w.jobId}) law added ${added}, paydays added ${want}`,
        ).toBeLessThanOrEqual(1);
        const job = core.jobs.get(w.jobId)!;
        if (added > (floor - w.fromMinor) * (job.hoursDaily ?? 0))
          moreThanADay += 1;
      }
      expect(
        moreThanADay,
        `${where}: a month's added pay over one day's`,
      ).toBeGreaterThan(0);
      // The counted workers' paydays add to their group's row too.
      expect(
        counted.some(
          (r) => (row(r.id)?.amountMinor ?? 0) > countedStart.get(r.id)!,
        ),
        `${where}: a counted group's month of added pay`,
      ).toBe(true);
      // The bill card's total is the law's rows in dollars, no hourly rate mixed in.
      const lawAdded =
        lawRows().reduce((s, r) => s + r.amountMinor, 0) - lawStart;
      expect(
        lawReach(api, law!.id, town).amountMinor - reachStart,
        `${where}: the bill card's month`,
      ).toBe(lawAdded);
      console.log(
        `${where}: ${checked.length} full workers checked; passed over: ${passed.join("; ") || "none"}`,
      );
      return;
    }
    throw new Error(`No drawn place had both raised: ${passed.join("; ")}`);
  }, 1_200_000);
});
