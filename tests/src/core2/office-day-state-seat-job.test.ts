/**
 * O5: a State Representative's office view shows their seat, pay (from the one
 * `official-pay` payroll, with no duplicate `officeJobs` row), and staff.
 * Drawn from all 56 places; set GOLDEN_PATH_SEED to replay.
 */
import { randomBytes } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { officeView } from "../../../src/bench/office";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  OFFICE_DAY_MODULE_ID,
  officeJobsOf,
} from "../../../src/core2/modules/office-day";
import { officialPayOf } from "../../../src/core2/modules/official-pay";
import { townSeats } from "../../../src/core2/modules/offices";
import { staffCandidates } from "../../../src/core2/modules/staff";
import { coreAPI, type CoreState } from "../../../src/core2/state";

const baseSeed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const before = setBookkeeping(false);
afterAll(() => {
  setBookkeeping(before);
});

const MAX_DRAWS = 12;

it("shows a State Representative their seat, pay from official-pay, and staff without a second payroll", () => {
  const passedOver: string[] = [];
  let witnessed: string | null = null;

  for (let draw = 0; draw < MAX_DRAWS && !witnessed; draw += 1) {
    const placeSeed = draw === 0 ? baseSeed : `${baseSeed}:${draw}`;
    const place = drawPlace(placeSeed, "o5-state-seat-job");
    const world = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core as CoreState;
    const api = coreAPI(core);
    const seat = townSeats(api).find(
      (s) =>
        s.office.level === "state" &&
        (s.office.kind === "legislature-lower" ||
          s.office.kind === "legislature-unicameral") &&
        s.holder?.personId,
    );
    if (!seat?.holder?.personId) {
      passedOver.push(
        `${place.name} (${placeSeed}): no seated state lower/unicameral legislator`,
      );
      continue;
    }

    const holderId = seat.holder.personId;
    if (staffCandidates(api, holderId).length === 0) {
      passedOver.push(
        `${place.name} (${placeSeed}): ${seat.office.title} has no aide budget room (staffCandidates=0)`,
      );
      continue;
    }
    const pay = officialPayOf(api, holderId);
    expect(
      pay,
      `${place.name} (${placeSeed}): officialPayOf missing`,
    ).toBeDefined();
    const payJob = core.jobs.get(pay!.jobId);
    const expectedFullTime = pay!.jobId.startsWith("job:office:");
    const expectedWeeklyHours = payJob ? Math.round(payJob.hoursDaily * 5) : 0;

    const jobs = officeJobsOf(api, holderId);
    expect(
      jobs.length,
      `${place.name} (${placeSeed}): officeJobsOf empty for ${seat.office.title} (${holderId})`,
    ).toBeGreaterThan(0);
    expect(jobs[0]!.officeId).toBe(seat.office.id);
    expect(jobs[0]!.title).toBe(seat.office.title);
    expect(
      jobs[0]!.fullTime,
      `${place.name} (${placeSeed}): fullTime must follow pay.jobId (${pay!.jobId})`,
    ).toBe(expectedFullTime);
    expect(
      jobs[0]!.weeklyHours,
      `${place.name} (${placeSeed}): weeklyHours must follow job record (${pay!.jobId})`,
    ).toBe(expectedWeeklyHours);

    // No duplicate row written into the local officeJobs table (no second payroll).
    const storedLocal = api
      .moduleState(OFFICE_DAY_MODULE_ID)
      .table("officeJobs")
      .query("byPerson", [holderId]);
    expect(
      storedLocal.length,
      `${place.name} (${placeSeed}): state seat wrote a duplicate local officeJobs row`,
    ).toBe(0);

    const view = officeView(core, holderId);
    expect(
      view.jobs.length,
      `${place.name} (${placeSeed}): officeView.jobs empty for ${seat.office.title}`,
    ).toBeGreaterThan(0);
    expect(view.jobs[0]!.title).toBe(seat.office.title);
    expect(view.jobs[0]!.annualMinor).toBeGreaterThanOrEqual(0);
    expect(view.jobs[0]!.fullTime).toBe(expectedFullTime);
    expect(view.jobs[0]!.weeklyHours).toBe(expectedWeeklyHours);
    expect(
      view.aides.candidates.length,
      `${place.name} (${placeSeed}): officeView.aides.candidates empty for ${seat.office.title}`,
    ).toBeGreaterThan(0);
    // The seat's other officeView reads: stop switches and nextMeeting.
    expect(
      view.stops.some((s) => s.key === "floor"),
      `${place.name} (${placeSeed}): state legislator missing floor stop switch`,
    ).toBe(true);
    expect(
      view.jobs[0]!.nextMeeting === null ||
        typeof view.jobs[0]!.nextMeeting === "string",
    ).toBe(true);

    witnessed = `${place.name} (seed ${placeSeed}): ${view.jobs[0]!.title} (${holderId}), pay=${view.jobs[0]!.annualMinor} minor/yr, payer=${view.jobs[0]!.payer}, fullTime=${view.jobs[0]!.fullTime} (jobId=${pay!.jobId}), weeklyHours=${view.jobs[0]!.weeklyHours}, staff candidates=${view.aides.candidates.length}, stops=[${view.stops.map((s) => `${s.key}:${s.on}`).join(",")}], stopsBody=${view.stopsBody ?? "null"}, nextMeeting=${view.jobs[0]!.nextMeeting ?? "null"}`;
  }

  process.stdout.write(
    `O5 witnessed: ${witnessed ?? "none"}\n` +
      (passedOver.length
        ? `O5 passed over:\n  ${passedOver.join("\n  ")}\n`
        : ""),
  );
  expect(
    witnessed,
    `No drawn place with a state representative found in ${MAX_DRAWS} draws. Passed over: ${passedOver.join("; ")}`,
  ).not.toBeNull();
}, 300_000);
