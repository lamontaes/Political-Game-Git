import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  COVERAGE_MODULE_ID,
  countedCoverageOf,
  coverageOf,
  planRateOf,
  staffByEmployer,
  workerPremium,
  type CountedCoverageRow,
  type CoverageRow,
} from "../../../src/core2/modules/coverage";
import {
  countedJob,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import { coreAPI, fillInPerson } from "../../../src/core2/state";
import { countedJobHeads } from "../../../src/core2/counted-job-heads";

// Counted households hold a coverage record and pay a premium by the same rule
// as a full person (people-coverage-counted): one year of a drawn place, with
// the premiums read off the cash journal by record id, and households filled in
// part way through the year.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

interface Posting {
  /** The cash journal record, journal:<date>:<sequence>. */
  readonly journalId: string;
  /** What the outside account received in that one entry (the weighted amount for a counted household). */
  readonly paidMinor: number;
  /** The entry's postings sum to nothing. */
  readonly balanced: boolean;
  /** The real households the payer stood for when it paid. */
  readonly weight: number;
}

/** Towns drawn before one whose counted households still pay by June. */
const DRAWS = Number(process.env.HEALTH_COVERAGE_COUNTED_DRAWS || 4);

/**
 * A drawn world played to the day before the 1st of July, five months in,
 * with every premium entry it posts recorded by its source id and the opening
 * review's policies checked on the way.
 */
function playToJune(drawSeed: string) {
  const place = drawPlace(drawSeed, "health-coverage-counted");
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const rt = residentsRuntime(core)!;
  const where = `${place.name} [${place.key}], seed ${drawSeed}`;
  const start = core.date;
  const year = Number(start.slice(0, 4));

  // Every premium entry the world posts, by its source id (premium:<payer>:<date>).
  const posted = new Map<string, Posting>();
  const post = api.postJournal.bind(api);
  api.postJournal = (entry) => {
    const result = post(entry);
    const sourceId = String(entry.sourceRef.id);
    if (sourceId.startsWith("premium:")) {
      const payer = sourceId.split(":")[1]!;
      const household = rt.store.liveHousehold(payer);
      posted.set(sourceId, {
        journalId: entry.id,
        paidMinor: entry.postings
          .filter((line) => line.deltaMinor > 0)
          .reduce((n, line) => n + line.deltaMinor, 0),
        balanced: entry.postings.reduce((n, l) => n + l.deltaMinor, 0) === 0,
        weight: household ? rt.store.weightOf(household) : 1,
      });
    }
    return result;
  };

  const counted = () =>
    (
      api
        .moduleState(COVERAGE_MODULE_ID)
        .table("countedCoverage")
        .rows() as unknown as CountedCoverageRow[]
    ).filter((row) => row.to === null);
  const full = () =>
    (
      api
        .moduleState(COVERAGE_MODULE_ID)
        .table("coverage")
        .rows() as unknown as CoverageRow[]
    ).filter((row) => row.to === null);
  const medicareAge = api.parameter("healthMedicareAge");
  /** The household's people under the Medicare age on a day: the day a premium was set, for a premium's shape. */
  const underMedicare = (householdId: string, on: string) =>
    (core.households.get(householdId)?.memberIds ?? []).filter((id) => {
      const person = core.people.get(id);
      return (
        person?.alive &&
        ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(on)) < medicareAge
      );
    }).length;
  const paidInFull = (row: { lastDueMinor: number; lastPaidMinor: number }) =>
    row.lastDueMinor > 0 && row.lastPaidMinor === row.lastDueMinor;

  // The opening review gave counted households their policies, by the full
  // person's rule: single for one covered, family for more.
  const opening = counted();
  expect(opening.length, `${where}: counted policies`).toBeGreaterThan(0);
  // The year's rate is set from the care the town's own people need, and the
  // worker's part of it is theirs to pay for each person the policy covers.
  const rate = planRateOf(api)!;
  expect(rate.rateMonthlyMinor, `${where}: the year's rate`).toBeGreaterThan(0);
  for (const row of opening)
    expect(row.premiumMonthlyMinor, `${where} ${row.id}`).toBe(
      workerPremium(api, rate.rateMonthlyMinor, row.covered),
    );

  // Five months in, the day before the 1st: each household that holds a policy
  // has paid on the 1st by a journal record.
  const fillDay = makeIsoDate(`${year}-06-30`);
  const lastPayday = `${year}-06-01`;
  advanceCore(core, fillDay);
  // Households whose policyholder has a recorded job come first: filling one
  // in gives its holder that job, so the review on the 1st can weigh them again.
  // A holder among the place's unplaced workers has no recorded employer, and
  // a filled-in person has no job record to be weighed on (filed on the crew's
  // thread for the residents lane), so those households follow.
  const recordedJob = (row: { householdId: string; holderId: string }) =>
    (rt.store.liveHousehold(row.householdId)?.jobs ?? []).some(
      (job) => job.personId === row.holderId && job.endsAt === undefined,
    );
  const paidCounted = counted()
    .filter(paidInFull)
    .sort(
      (a, b) =>
        Number(recordedJob(b)) - Number(recordedJob(a)) ||
        a.householdId.localeCompare(b.householdId),
    );
  const paidFull = full().filter(
    (row) =>
      row.plan === "employer" &&
      row.holderId === row.personId &&
      paidInFull(row),
  );
  return {
    core,
    api,
    rt,
    where,
    start,
    year,
    posted,
    counted,
    underMedicare,
    medicareAge,
    fillDay,
    lastPayday,
    paidCounted,
    paidFull,
  };
}

it(`a counted household pays the premium a full household of its shape pays, and filling it in changes nothing, in a place drawn from seed ${seed}`, () => {
  setBookkeeping(false);
  // A town whose counted households pay for no policy by June has no counted
  // premium to compare: their jobs and money are gone, as local sales fall
  // short of what the opening staffed for (world-local-sales-below-opening-forecast).
  // It is drawn again, a bounded number of times, and the draw says why.
  let world = playToJune(seed);
  const tried: string[] = [];
  for (let draw = 1; draw < DRAWS && !world.paidCounted.length; draw += 1) {
    tried.push(
      `${world.where}: ${world.counted().length} counted policies open, none paid in full on ${world.lastPayday}`,
    );
    world = playToJune(`${seed}-${draw}`);
  }
  if (tried.length) console.log(`drawn again after ${tried.join("; ")}`);
  const {
    core,
    api,
    rt,
    where,
    start,
    year,
    posted,
    counted,
    underMedicare,
    medicareAge,
    fillDay,
    lastPayday,
    paidCounted,
    paidFull,
  } = world;
  expect(
    paidCounted.length,
    `${where}: counted premiums paid${tried.length ? ` (drawn after ${tried.join("; ")})` : ""}`,
  ).toBeGreaterThan(0);
  expect(paidFull.length, `${where}: full premiums paid`).toBeGreaterThan(0);

  // The named household: a counted household with an employed adult, whose
  // premium on the 1st sits in the journal beside a full household's of the
  // same shape (the same number of people on the policy).
  const twinOf = (covered: number) =>
    paidFull.find(
      (f) =>
        // Ages on the payday, when the review set the premium: a member who
        // turned 65 later in the month was still on the plan that day.
        underMedicare(f.householdId, lastPayday) === covered &&
        posted.has(`premium:${f.personId}:${lastPayday}`),
    );
  const named = paidCounted.find(
    (row) =>
      posted.has(`premium:${row.householdId}:${lastPayday}`) &&
      twinOf(row.covered) !== undefined,
  );
  expect(
    named,
    `${where}: a counted household with a full household of its shape`,
  ).toBeDefined();
  const countedPosting = posted.get(
    `premium:${named!.householdId}:${lastPayday}`,
  )!;
  const twin = twinOf(named!.covered)!;
  const fullPosting = posted.get(`premium:${twin.personId}:${lastPayday}`)!;
  // The counted entry is the full household's, times the households it stands for.
  expect(countedPosting.balanced, `${where} ${countedPosting.journalId}`).toBe(
    true,
  );
  expect(fullPosting.balanced, `${where} ${fullPosting.journalId}`).toBe(true);
  expect(
    countedPosting.paidMinor,
    `${where}: ${countedPosting.journalId} (counted ${named!.householdId}) against ${fullPosting.journalId} (full ${twin.personId})`,
  ).toBe(Math.round(fullPosting.paidMinor * countedPosting.weight));
  expect(
    Math.round(countedPosting.paidMinor / countedPosting.weight),
    `${where}: one counted household pays what a full household of its shape pays`,
  ).toBe(fullPosting.paidMinor);
  expect(twin.lastJournalId, `${where} ${twin.id}`).toBe(fullPosting.journalId);

  // Fill the named household in with others, the day before the next 1st: the
  // counted record ends the same day and its people hold full records on the
  // plan, policyholder and premium it said.
  const handed = [
    named!,
    ...paidCounted.filter((row) => row !== named).slice(0, 9),
  ].map((row) => ({
    record: row,
    members: rt.store.memberIdsOf(rt.store.liveHousehold(row.householdId)!),
    weight: posted.get(`premium:${row.householdId}:${lastPayday}`)?.weight ?? 1,
    paidMinor:
      posted.get(`premium:${row.householdId}:${lastPayday}`)?.paidMinor ?? 0,
  }));
  const withoutPolicy = [...rt.store.liveHouseholds()]
    .filter((h) => !countedCoverageOf(api, h.id) && rt.store.countedCount(h))
    .slice(0, 3)
    .map((h) => ({ id: h.id, members: rt.store.memberIdsOf(h) }));
  expect(withoutPolicy.length, `${where}: households with no policy`).toBe(3);
  for (const h of handed) fillInPerson(core, h.record.holderId);
  for (const h of withoutPolicy) fillInPerson(core, h.members[0]!);
  for (const h of handed) {
    const label = `${where} ${h.record.id}`;
    expect(countedCoverageOf(api, h.record.householdId), label).toBeUndefined();
    const holder = coverageOf(api, h.record.holderId);
    expect(holder?.plan, `${label}: the filled-in holder's plan`).toBe(
      "employer",
    );
    expect(holder?.holderId, label).toBe(h.record.holderId);
    expect(holder?.premiumMonthlyMinor, `${label}: premium`).toBe(
      h.record.premiumMonthlyMinor,
    );
    expect(holder?.id, label).toBe(`coverage:${h.record.holderId}:${fillDay}`);
    // Ages as of the last review, when the counted record was set: someone who
    // has turned 65 since keeps the plan until the next review, as a full person does.
    for (const id of h.members) {
      const record = coverageOf(api, id);
      const age = ageOnDate(
        makeIsoDate(core.people.get(id)!.birthDate),
        makeIsoDate(lastPayday),
      );
      expect(record?.plan, `${label}: ${id}`).toBe(
        age >= medicareAge ? "medicare" : "employer",
      );
      if (age < medicareAge)
        expect(record?.holderId, `${label}: ${id}`).toBe(h.record.holderId);
    }
  }
  for (const h of withoutPolicy)
    for (const id of h.members) {
      const record = coverageOf(api, id);
      expect(
        record,
        `${where} ${h.id}: ${id} holds a record at once`,
      ).toBeDefined();
      expect(record?.plan, `${where} ${h.id}: ${id}`).not.toBe("employer");
    }

  // The 1st: they pay as full households. A policy still in force pays what the
  // counted household paid for one household, by its own journal record.
  const nextPayday = `${year}-07-01`;
  advanceCore(core, makeIsoDate(nextPayday));
  // The review on the 1st moves anyone handed over who is 65 by then to Medicare.
  for (const h of handed)
    for (const id of h.members)
      if (
        ageOnDate(
          makeIsoDate(core.people.get(id)!.birthDate),
          makeIsoDate(nextPayday),
        ) >= medicareAge
      )
        expect(
          coverageOf(api, id)?.plan,
          `${where} ${id} on ${nextPayday}`,
        ).toBe("medicare");
  // The policy each handed household holds on the 1st, whoever holds it now:
  // the review ranks the members afresh, so a member's new job at a larger
  // employer can move the household's policy to them.
  const continuing = handed.flatMap((h) => {
    const row = (core.households.get(h.record.householdId)?.memberIds ?? [])
      .map((id) => coverageOf(api, id))
      .find(
        (held) => held?.plan === "employer" && held.holderId === held.personId,
      );
    return row ? [{ ...h, row }] : [];
  });
  expect(
    continuing.length,
    `${where}: households handed a policy that still hold one on the 1st`,
  ).toBeGreaterThan(0);
  let inFull = 0;
  /** Households whose policy covers fewer people on the 1st than the counted record did. */
  const reshaped: string[] = [];
  for (const h of continuing) {
    const row = h.row;
    const posting = posted.get(`premium:${row.personId}:${nextPayday}`);
    const label = `${where} ${row.id}`;
    // The premium due is the counted household's, to the minor unit, unless
    // the review on the 1st changed who is on the policy: a member who turned
    // 65 since the last review is on Medicare now, and the household pays for
    // the people still on the plan (one adult: the single premium).
    const onPlan = h.members.filter(
      (id) =>
        ageOnDate(
          makeIsoDate(core.people.get(id)!.birthDate),
          makeIsoDate(nextPayday),
        ) < medicareAge,
    ).length;
    const sameShape = onPlan === h.record.covered;
    const due = sameShape
      ? h.record.premiumMonthlyMinor
      : workerPremium(api, planRateOf(api)!.rateMonthlyMinor, onPlan);
    if (!sameShape)
      reshaped.push(`${row.id}: ${h.record.covered} to ${onPlan}`);
    expect(row.lastDueMinor, `${label}: premium due`).toBe(due);
    expect(row.premiumMonthlyMinor, label).toBe(due);
    // It pays what it holds, up to that, by one journal record; a household
    // that pays in full pays what the counted household paid for one.
    expect(row.lastPaidMinor, label).toBeLessThanOrEqual(row.lastDueMinor);
    if (row.lastPaidMinor === 0) {
      expect(posting, label).toBeUndefined();
      continue;
    }
    expect(posting, `${label}: premium on ${nextPayday}`).toBeDefined();
    expect(row.lastJournalId, label).toBe(posting!.journalId);
    expect(posting!.paidMinor, label).toBe(row.lastPaidMinor);
    if (row.lastPaidMinor === row.lastDueMinor && sameShape) {
      inFull++;
      expect(
        posting!.paidMinor,
        `${where}: ${posting!.journalId} (filled in ${row.personId}) against ${posted.get(`premium:${h.record.householdId}:${lastPayday}`)!.journalId} (counted ${h.record.householdId})`,
      ).toBe(Math.round(h.paidMinor / h.weight));
    }
  }

  // The rest of the year.
  advanceCore(core, addDays(makeIsoDate(start), 365));
  expect(core.cashJournal.totals.grossDebitMinor).toBe(
    core.cashJournal.totals.grossCreditMinor,
  );
  const unbalanced = [...posted].filter(([, row]) => !row.balanced);
  expect(unbalanced, `${where}: unbalanced premium entries`).toEqual([]);
  // No one is on both tiers' books: a household with a counted policy holds no full one.
  for (const row of counted())
    for (const id of core.households.get(row.householdId)?.memberIds ?? [])
      expect(
        coverageOf(api, id)?.plan,
        `${where}: ${id} in counted ${row.householdId}`,
      ).not.toBe("employer");
  console.log(
    JSON.stringify({
      where,
      named: named!.householdId,
      countedEntry: countedPosting.journalId,
      countedPaidMinor: countedPosting.paidMinor,
      countedWeight: countedPosting.weight,
      fullHousehold: twin.personId,
      fullEntry: fullPosting.journalId,
      fullPaidMinor: fullPosting.paidMinor,
      filledIn: handed.length,
      stillInForce: continuing.length,
      paidInFullAfterFillIn: inFull,
      reshapedOnTheFirst: reshaped,
      handedOverEntries: continuing.map(
        (h) =>
          posted.get(`premium:${h.record.holderId}:${nextPayday}`)?.journalId ??
          null,
      ),
      countedPremiumEntriesInYear: [...posted.keys()].filter((id) =>
        id.startsWith("premium:household_"),
      ).length,
    }),
  );
  // The annual case measured 84 seconds; allow three preceding five-month
  // draws and the overhead of sharing the runner with the other coverage cases.
}, 600_000);

// One model, two tiers: ranking by an employer's size counts a counted job as
// many jobs as it stands for (its household's weight, unless the employer's
// staffing set it otherwise). A drawn place opened with every counted
// household standing for three.
it(`an employer's staff counts each counted job as the heads it stands for, in a place drawn from seed ${seed}`, () => {
  setBookkeeping(false);
  // A place with no counted job has nothing to weigh: draw again, and say which
  // places were passed over (a town this small can hold no counted worker).
  const passed: string[] = [];
  for (let draw = 0; draw < DRAWS_FOR_COUNTED_JOBS; draw += 1) {
    const drawSeed = draw ? `${seed}:${draw}` : seed;
    const place = drawPlace(drawSeed, "health-coverage-counted");
    const where = `${place.name} [${place.key}], seed ${drawSeed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      countScale: 3,
    });
    const api = coreAPI(core);
    const rt = residentsRuntime(core)!;
    const expected = new Map<string, number>();
    const add = (id: string, n: number) =>
      expected.set(id, (expected.get(id) ?? 0) + n);
    for (const job of core.jobs.values())
      if (job.endsAt === undefined) add(job.organizationId, 1);
    let records = 0;
    for (const h of rt.store.liveHouseholds())
      for (const job of h.jobs)
        if (job.endsAt === undefined && countedJob(core, job.id)) {
          add(job.organizationId, countedJobHeads(core, job));
          records++;
        }
    if (!records) {
      passed.push(`${where} (no counted jobs)`);
      continue;
    }
    if (passed.length)
      process.stdout.write(`counted staff: passed over ${passed.join("; ")}\n`);
    const staff = staffByEmployer(api);
    expect(staff.size, where).toBe(expected.size);
    for (const [id, jobs] of expected)
      expect(staff.get(id), `${where} ${id}`).toBeCloseTo(jobs, 6);
    // Standing for three, the counted jobs are worth well over their records.
    const total = [...staff.values()].reduce((n, v) => n + v, 0);
    const fullJobs = [...core.jobs.values()].filter(
      (job) => job.endsAt === undefined,
    ).length;
    expect(
      total - fullJobs,
      `${where}: counted jobs, weighted`,
    ).toBeGreaterThan(records * 2);
    return;
  }
  throw new Error(`No drawn place held a counted job: ${passed.join("; ")}`);
}, 900_000);

/** Places drawn, in turn, before one holds a counted job. */
const DRAWS_FOR_COUNTED_JOBS = 6;

it(`a counted policy that lapses for an unpaid premium stays lapsed in the same plan year across three drawn places (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  const proved: string[] = [];
  for (let draw = 0; draw < 12 && proved.length < 3; draw += 1) {
    const drawSeed = draw ? `${seed}:lapse:${draw}` : seed;
    const place = drawPlace(drawSeed, "coverage-lapse-stays-lapsed");
    const where = `${place.name} [${place.key}], seed ${drawSeed}`;
    let core;
    try {
      ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      }));
    } catch (error) {
      if (error instanceof NoPlayerHereError) {
        passed.push(`${where} (${error.message})`);
        continue;
      }
      throw error;
    }
    const api = coreAPI(core);
    const startYear = Number(core.date.slice(0, 4));
    // Play through three monthly reviews in the same plan year (Feb 1, Mar 1, Apr 1).
    advanceCore(core, makeIsoDate(`${startYear}-04-02`));
    const allCounted = api
      .moduleState(COVERAGE_MODULE_ID)
      .table("countedCoverage")
      .rows() as unknown as CountedCoverageRow[];
    const lapsed = allCounted.filter(
      (row) =>
        row.to !== null &&
        row.lastPaidMinor < row.lastDueMinor &&
        row.endedReason !== "filled-in",
    );
    if (!lapsed.length) {
      passed.push(`${where} (no unpaid counted lapse by April 2)`);
      continue;
    }
    const byHolder = new Map<string, CountedCoverageRow[]>();
    for (const row of allCounted) {
      let list = byHolder.get(row.holderId);
      if (!list) byHolder.set(row.holderId, (list = []));
      list.push(row);
    }
    const rt = residentsRuntime(core);
    const startedNewJobAfter = (holderId: string, since: string) => {
      // A job starts when its work commitment does (a job held since before
      // a filled-in worker's commitment is not new).
      const started = (
        row:
          { jobId: string; startsAt: string; heldSince?: string } | undefined,
        jobId: string,
      ) =>
        !!row && row.jobId === jobId && (row.heldSince ?? row.startsAt) > since;
      const p = core.people.get(holderId as never);
      if (p) {
        const jobId = p.jobId;
        if (!jobId) return false;
        return [...(core.work.commitmentsByPerson.get(p.id) ?? [])].some((id) =>
          started(core.work.commitments.get(id), jobId),
        );
      }
      if (!rt) return false;
      const m = rt.store.countedMember(holderId);
      if (m === undefined) return false;
      const h = rt.store.households[rt.store.household[m]!];
      if (!h) return false;
      return h.jobs.some((job) =>
        Boolean(
          job.endsAt === undefined &&
          countedJob(core, job.id) &&
          job.personId === holderId &&
          h.workCommitments.some((row) => started(row, job.id)),
        ),
      );
    };
    for (const row of lapsed) {
      expect(row.endedReason, `${where} ${row.id}`).toBe("unpaid");
      const laterSameYear = (byHolder.get(row.holderId) ?? []).filter(
        (other) =>
          other.from > row.to! &&
          other.from.slice(0, 4) === row.to!.slice(0, 4),
      );
      if (laterSameYear.length > 0) {
        expect(
          startedNewJobAfter(row.holderId, row.to!),
          `${where}: ${row.id} re-enrolled as ${laterSameYear[0]!.id} in the same year without a new job`,
        ).toBe(true);
      }
    }
    proved.push(
      `${where} (${lapsed.length} unpaid lapses, e.g. ${lapsed[0]!.id})`,
    );
  }
  expect(
    proved.length,
    `Expected 3 drawn places with unpaid counted lapses; passed over: ${passed.join("; ")}`,
  ).toBe(3);
  process.stdout.write(
    `coverage-lapse-stays-lapsed passed in 3 drawn places: ${proved.join("; ")}. Passed over: ${passed.join("; ") || "none"}\n`,
  );
}, 600_000);
