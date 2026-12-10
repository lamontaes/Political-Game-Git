/** M1-04 checks on a recorded fixture; the generated-world year is tooling's job. */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { openLaws, lawInForce } from "../../../src/core2/modules/laws";
import { unemploymentTerms } from "../../../src/core2/jobs-benefits";
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import {
  JOBS_MODULE,
  acceptJobOffer,
  acceptScore,
  declineJobOffer,
  firmStaffing,
  jobOffersFor,
  moveLabel,
  quitScore,
  roleMix,
  rolesByDeficit,
} from "../../../src/core2/modules/jobs";
import jobsData from "../../../src/core2/data/jobs/jobs.json" with { type: "json" };
import { macroCoreData } from "../../../src/core2/modules/macro";
import { parameter } from "../../../src/core2/parameters";
import { stateOpeningLawRows } from "../../../src/core2/modules/laws";
import { setCenturyOpening } from "../../../src/core2/electorate-century";
import { gameStartDate } from "../../../src/core2/game-start";
import { placeStateKeys } from "../../../src/core2/places";
import { startPublicJob } from "../../../src/core2/public-payroll";
import { hireStaff } from "../../../src/core2/modules/staff";
import {
  JUSTICE_MODULE,
  JUSTICE_MODULE_ID,
} from "../../../src/core2/modules/justice";
import { coreAPI } from "../../../src/core2/state";
import { collapseToTwoLevels } from "../../../src/core2/residents";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { endCountedJob } from "../../../src/core2/residents-economy";
import type { BusinessBooksState } from "../../../src/core2/finance-types";
import type {
  CoreInput,
  CoreModule,
  CoreState,
  PersonInput,
  Source,
} from "../../../src/core2/types";

// A random place from all 56 (the golden-path seed when the suite runs it).
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`jobs-benefits:${Date.now()}`).digest("hex");
function drawPlace(): { key: string; state: string } {
  const states = [...corePlaceStateIdentities()]
    .map((s) => s.jurisdictionKey)
    .sort();
  const hash = createHash("sha256").update(`${seed}:benefits`).digest("hex");
  const state = states[parseInt(hash.slice(0, 8), 16) % states.length]!;
  const places = [
    ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
      stateJurisdictionKey: state,
      scope: "locality",
    }),
  ].sort((a, b) => a.key.localeCompare(b.key));
  const place = places[parseInt(hash.slice(8, 16), 16) % places.length]!;
  return { key: place.key, state };
}

const data = macroCoreData();
const p = (key: string) => parameter(key, data.parameters);
/**
 * The same data with no layoff turnover: the test of how postings follow
 * demand reads the staffing decision alone, and a worker let go by the
 * turnover pull (jobs.ts reviewTurnover) would open a replacement of its own.
 * The turnover has its own test (town-turnover.test.ts).
 */
const noTurnoverData = {
  ...data,
  parameters: {
    ...data.parameters,
    pastWorkLayoffsPerQuarter: {
      ...data.parameters.pastWorkLayoffsPerQuarter!,
      value: 0,
    },
  },
};
/**
 * The same data with a filing base every owed fixture worker clears: these
 * one-trait workers sit at the middle with no other reasons, so the tests of
 * what the program pays read a filed claim; who files is jobs-benefits' and
 * hardship-coping's to test.
 */
const filingData = {
  ...data,
  parameters: {
    ...data.parameters,
    benefitsFileBase: { ...data.parameters.benefitsFileBase!, value: 2 },
  },
};
const start = "2021-01-01",
  employer = "organization:shop",
  place = "place:jobs-fixture";
const src = (asOf = start): Source => ({
  tag: "ESTIMATED",
  asOf,
  citation: "Technical fixture records.",
  estimatedFrom: "Jobs fixture only.",
});
function person(
  id: string,
  liquidMinor: number,
  reliability: number,
): PersonInput {
  return {
    id,
    givenName: id,
    familyName: "Fixture",
    birthDate: "1990-01-01",
    placeId: place,
    householdId: `household:${id}`,
    tier: "monthly",
    traits: { "people-mind-v1:reliability": reliability },
    liquidMinor,
    livingCostDailyMinor: 1_000,
    source: src(),
    familyIds: [],
    knownIds: [],
  };
}
function input(): CoreInput {
  const workers = ["w1", "w2", "w3", "w4"].map((id, i) =>
    // The least reliable worker, only slightly below the middle: a fixture
    // person carries this one trait alone, so it decides their whole lean,
    // and they still file for the benefits they are owed (filingData).
    person(id, 50_000, i === 0 ? -0.1 : i - 1),
  );
  const seekers = ["s1", "s2"].map((id, i) =>
    person(id, 1_000 * (i + 1), i * 2),
  );
  const people = [...workers, ...seekers];
  const pastJobs = seekers.map((w) => ({
    id: `job:past:${w.id}`,
    personId: w.id,
    organizationId: employer,
    title: "Clerk",
    occupationClassification: "trade:clerk",
    hourlyMinor: 1_400,
    hoursDaily: 8,
    wageDailyMinor: 11_200,
    endsAt: "2020-11-30",
    source: src(),
  }));
  const jobs = workers.map((w) => ({
    id: `job:${w.id}`,
    personId: w.id,
    organizationId: employer,
    title: "Clerk",
    occupationClassification: "trade:clerk",
    hourlyMinor: 1_500,
    hoursDaily: 8,
    wageDailyMinor: 12_000,
    source: src(),
  }));
  return {
    seed: "jobs-fixture",
    startedAt: start,
    people: people.map((row) => ({
      ...row,
      jobId: row.id.startsWith("w") ? `job:${row.id}` : undefined,
    })),
    households: people.map((row) => ({
      id: row.householdId,
      placeId: place,
      memberIds: [row.id],
      source: src(),
    })),
    jobs: [...jobs, ...pastJobs],
    organizations: [
      {
        id: employer,
        placeId: place,
        name: "Shop",
        kind: "employer",
        liquidMinor: 50_000_000,
        source: src(),
      },
    ],
    workCommitments: workers.map((w) => ({
      id: `commitment:${w.id}`,
      jobId: `job:${w.id}`,
      personId: w.id,
      organizationId: employer,
      payrollCalendarId: "calendar:shop",
      startsAt: start,
      anchorDate: start,
      periodDays: 7,
      expectedWeeklyMinutes: 5 * 480,
      hourlyMinor: 1_500,
      slots: [0, 1, 2, 3, 4].map((day) => ({
        offsetDays: day,
        startMinute: 540,
        minutes: 480,
      })),
      paySource: src(),
      scheduleSource: src(),
    })),
    workPayrollCalendars: [
      {
        id: "calendar:shop",
        organizationId: employer,
        workCommitmentIds: workers.map((w) => `commitment:${w.id}`),
        basisRecordIds: [employer],
        rule: "fixed-days-after-inclusive-period-end",
        periodDays: 7,
        firstPeriodStartsAt: start,
        firstPaydayAt: "2021-01-12",
        effectiveFrom: start,
        nonbusinessDayRule: "no-adjustment",
        arrearsRule: "carry-to-next-recorded-payday",
        source: src(),
      },
    ],
    focusPersonIds: [],
    focusPlaceIds: [],
    calendarDates: [],
    gaps: [],
  };
}
function withBooks(core: CoreState, demandRatio: number): BusinessBooksState {
  const book = {
    organizationId: employer,
    kindId: "retail",
    annualPayrollMinor: 4 * 12_000 * 260,
    annualDemandMinor: 4 * 12_000 * 260 * 4 * demandRatio,
    capacityMinor: 4 * 12_000 * 260 * 4,
    annualOtherCostsMinor: 0,
    openingTownIncomeMinor: 0,
    price: 1,
    costContractIds: [],
    source: src(),
    lastReviewedAt: start,
    reachedIncomeRatio: 1,
    anchorAnnualDemandMinor: 4 * 12_000 * 260 * 4,
    anchorAnnualOtherCostsMinor: 0,
    anchorPrice: 1,
    lastGeneralPriceFactor: 1,
    lastWagePriceFactor: 1,
    nextReviewedAt: "2099-01-01",
    receivedMinor: 0,
    salesReceivedMinor: 0,
    operatingPaidMinor: 0,
    wagesRequestedMinor: 0,
    wagesPaidMinor: 0,
    wagesUnpaidMinor: 0,
  } as unknown as BusinessBooksState;
  core.finance.businesses.set(employer, book);
  return book;
}
const money = (core: CoreState) =>
  [...core.people.values()].reduce((s, r) => s + r.liquidMinor, 0) +
  [...core.organizations.values()].reduce((s, r) => s + r.liquidMinor, 0);

describe("jobs", () => {
  it("excludes custody from job search and both applicant tiers until release", () => {
    const core = createLifeCore(input(), {
      data,
      modules: [JOBS_MODULE, JUSTICE_MODULE],
    });
    const api = coreAPI(core);
    const jobs = api.moduleState("jobs");
    const custody = api.moduleState(JUSTICE_MODULE_ID).table("custody");
    for (const personId of ["s1", "s2"]) {
      custody.put({
        id: `custody:${personId}`,
        kind: "person",
        personId,
        status: "serving",
      });
      // Stale applications exercise hiring independently of the new-search guard.
      for (const table of ["seekers", "countedSeekers"])
        jobs.table(table).put({
          id: personId,
          personId,
          isSeeker: true,
          placeId: place,
          employed: false,
          since: start,
          referenceHourlyMinor: 0,
          regionalPull: 1,
        });
    }
    withBooks(core, 2);
    advanceCore(core, "2021-03-31");
    expect(
      jobs
        .table("changes")
        .query("byKind", ["hire"])
        .filter((r) => r.personId === "s1" || r.personId === "s2"),
    ).toEqual([]);
    for (const personId of ["s1", "s2"]) {
      jobs.table("seekers").remove(personId);
      jobs.table("countedSeekers").remove(personId);
    }
    advanceCore(core, "2021-04-30");
    expect(jobs.table("seekers").get("s1")).toBeUndefined();
    expect(jobs.table("seekers").get("s2")).toBeUndefined();
    custody.put({
      id: "custody:s1",
      kind: "person",
      personId: "s1",
      status: "released",
    });
    advanceCore(core, "2022-01-31");
    expect(
      jobs
        .table("changes")
        .query("byPerson", ["s1"])
        .some((r) => r.kind === "hire"),
    ).toBe(true);
    expect(
      jobs
        .table("changes")
        .query("byPerson", ["s2"])
        .some((r) => r.kind === "hire"),
    ).toBe(false);
  });
  it.each(["event", "acceptance"])(
    "withdraws a held offer on custody at %s",
    (boundary) => {
      const core = createLifeCore(input(), {
        data,
        modules: [JOBS_MODULE, JUSTICE_MODULE],
      });
      const api = coreAPI(core);
      const jobs = api.moduleState("jobs");
      jobs.table("positions").put({
        id: "position:custody",
        organizationId: employer,
        status: "open",
        offeredTo: "s1",
        offerId: "offer:custody",
      });
      jobs.table("offers").put({
        id: "offer:custody",
        personId: "s1",
        positionId: "position:custody",
        status: "pending",
      });
      for (const table of ["seekers", "countedSeekers"])
        jobs.table(table).put({ id: "s1", personId: "s1", isSeeker: true });
      api.moduleState(JUSTICE_MODULE_ID).table("custody").put({
        id: "custody:s1",
        kind: "person",
        personId: "s1",
        status: "serving",
      });
      expect(
        startPublicJob(api, {
          personId: "s1",
          employerId: employer,
          post: "fixture",
          title: "Fixture",
          hourlyMinor: 1000,
          citation: "Technical fixture",
        }),
      ).toBeNull();
      expect(() =>
        hireStaff(
          api,
          { personId: "s1", officialId: "w1", role: "aide" },
          {
            personId: "s1",
            from: "applicant",
            reach: 1,
            reachBasis: "town",
            workingAge: 1,
            traits: {},
          },
        ),
      ).toThrow("isn't a candidate");
      if (boundary === "event") {
        api.emit({
          id: "justice.imprisoned:fixture",
          kind: "justice.imprisoned",
          date: core.date,
          personIds: ["s1"],
          placeId: place,
          source: src(),
        });
        expect(jobs.table("seekers").get("s1")).toBeUndefined();
        expect(jobs.table("countedSeekers").get("s1")).toBeUndefined();
      }
      expect(acceptJobOffer(api, "offer:custody")).toBe(false);
      expect(jobs.table("offers").get("offer:custody")).toMatchObject({
        status: "withdrawn",
      });
      expect(
        jobs.table("positions").get("position:custody"),
      ).not.toHaveProperty("offeredTo");
      expect(core.people.get("s1")!.jobId).toBeUndefined();
    },
  );
  it("opens a position when demand outgrows the staff, hires the best-placed seeker, and records why", () => {
    const core = createLifeCore(input(), { data, modules: [JOBS_MODULE] }),
      api = coreAPI(core),
      total = money(core);
    withBooks(core, 2);
    advanceCore(core, "2021-05-31");
    const store = api.moduleState("jobs");
    const hires = store.table("changes").query("byKind", ["hire"]);
    expect(hires.length).toBeGreaterThan(0);
    for (const row of hires)
      expect(row).toMatchObject({ reasonKey: "hired", decidedBy: employer });
    const hired = hires[0]!.personId as string;
    expect(core.people.get(hired)!.jobId).toMatch(/^job:position:/);
    expect(money(core)).toBe(total);
    expect(p("jobsStaffGapActedPerMonth")).toBeGreaterThan(0);
  });
  it("reads a firm's service level: staff against what its demand needs, below one while it is short", () => {
    const core = createLifeCore(input(), { data, modules: [JOBS_MODULE] }),
      api = coreAPI(core);
    withBooks(core, 2);
    expect(firmStaffing(api, employer)).toBeUndefined();
    advanceCore(core, "2021-02-10");
    const read = firmStaffing(api, employer)!;
    expect(read.target).toBeGreaterThan(read.staff);
    expect(read.serviceLevel).toBeGreaterThan(0);
    expect(read.serviceLevel).toBeLessThan(1);
    expect(read.serviceLevel).toBeCloseTo(read.staff / read.target, 9);
  });
  it("fills a declined player opening with the next willing applicant", () => {
    const fixture = input();
    fixture.playerId = "s2";
    // An employer offers the player a job only through someone on its staff who
    // knows them (owner, Nov 16: "I didn't even apply for one"), so the player
    // knows a worker at the shop.
    fixture.people = fixture.people.map((row) =>
      row.id === "s2" ? { ...row, knownIds: ["w1"] } : row,
    );
    const core = createLifeCore(fixture, { data, modules: [JOBS_MODULE] });
    const api = coreAPI(core);
    withBooks(core, 2);
    advanceCore(core, "2021-04-14");
    const pending = jobOffersFor(api, "s2");
    expect(pending).toHaveLength(1);
    const offered = pending[0]!;
    expect(declineJobOffer(api, offered.id)).toBe(true);
    advanceCore(core, "2021-06-30");
    expect(core.people.get("s2")!.jobId).toBeUndefined();
    expect(core.people.get("s1")!.jobId).toBe(`job:${offered.positionId}:s1`);
    expect(
      api.moduleState("jobs").table("offers").get(offered.id),
    ).toMatchObject({ status: "declined" });
  });
  it("values counted applicants' recorded experience without filling them in", () => {
    const fixture = input();
    fixture.workCommitments = [
      ...fixture.workCommitments!,
      {
        ...fixture.workCommitments![0]!,
        id: "commitment:past:s1",
        personId: "s1",
        jobId: "job:past:s1",
        startsAt: "2010-01-01",
        anchorDate: "2010-01-01",
        endsAt: "2020-11-30",
        hourlyMinor: 1400,
      },
    ];
    const core = createLifeCore(
      collapseToTwoLevels(fixture, { keep: new Set(["w1", "w2", "w3", "s2"]) }),
      { data, modules: [JOBS_MODULE] },
    );
    const api = coreAPI(core);
    withBooks(core, 2);
    api.moduleState("jobs").table("countedSeekers").put({
      id: "s1",
      personId: "s1",
      placeId: place,
      isSeeker: true,
      employed: false,
      since: start,
      reasonKey: "started-looking",
      referenceHourlyMinor: 1400,
    });
    advanceCore(core, "2021-05-31");
    const hires = api
      .moduleState("jobs")
      .table("changes")
      .query("byKind", ["hire"]);
    expect(hires[0]).toMatchObject({ personId: "s1" });
    expect(core.people.has("s1")).toBe(false);
    expect(core.people.get("s2")!.jobId).toBeUndefined();
  });
  it("cuts hours before letting anyone go when demand falls a little below the staff, and the pay follows", () => {
    const core = createLifeCore(input(), { data, modules: [JOBS_MODULE] }),
      api = coreAPI(core);
    // Demand for 3.4 of its 4 jobs: a shortfall of a fraction of a head.
    withBooks(core, 0.85);
    advanceCore(core, "2021-03-31");
    const layoffs = api
      .moduleState("jobs")
      .table("changes")
      .query("byKind", ["layoff"]);
    expect(layoffs).toEqual([]);
    const cut = [...core.jobs.values()].filter(
      (job) => job.organizationId === employer && job.endsAt === undefined,
    );
    expect(cut.length).toBeGreaterThan(0);
    const floor = api.parameter("jobsHoursFloorShare");
    for (const job of cut) {
      expect(job.hoursDaily).toBeLessThan(8);
      expect(job.hoursDaily).toBeGreaterThanOrEqual(8 * floor - 0.25);
      // The pay follows the hours: the daily wage is the hourly rate times the hours.
      expect(job.wageDailyMinor).toBeCloseTo(
        (job.hourlyMinor ?? 0) * job.hoursDaily,
        -1,
      );
      expect(core.work.hourChanges.get(job.id)?.at(-1)?.hoursDaily).toBe(
        job.hoursDaily,
      );
    }
  });
  it("lays off when demand falls below the staff, naming who decided and keeping the most tenured and reliable", () => {
    const core = createLifeCore(input(), { data, modules: [JOBS_MODULE] }),
      api = coreAPI(core),
      total = money(core);
    withBooks(core, 0.25);
    // The log keeps the events of the player's circle, which the director reads.
    core.focusPersonIds.add("w1");
    advanceCore(core, "2021-04-30");
    const layoffs = api
      .moduleState("jobs")
      .table("changes")
      .query("byKind", ["layoff"]);
    expect(layoffs.length).toBeGreaterThan(0);
    expect(layoffs[0]).toMatchObject({
      reasonKey: "demand-below-staff",
      personId: "w1",
    });
    // No owner is recorded, so a worker still on the staff decided it: the
    // best paid of those staying, ties by id; never the firm as a person.
    const staying = ["w2", "w3"]
      .map((id) => core.people.get(id)!)
      .map((person) => ({ id: person.id, job: core.jobs.get(person.jobId!)! }))
      .sort(
        (a, b) =>
          (b.job.hourlyMinor ?? 0) - (a.job.hourlyMinor ?? 0) ||
          a.id.localeCompare(b.id),
      );
    const decider = staying[0]!.id;
    expect(layoffs[0]).toMatchObject({ decidedBy: decider });
    expect(decider).not.toBe(employer);
    expect(
      core.eventIds.has(`event:work.job-lost:${layoffs[0]!.date}:job:w1`),
    ).toBe(true);
    // The event carries who decided, where, and the job change it records, for the director's scene at work.
    const change = `job-change:${layoffs[0]!.date}:job:w1:layoff`;
    expect(layoffs[0]!.id).toBe(change);
    expect(
      core.durableLog.get(`event:work.job-lost:${layoffs[0]!.date}:job:w1`)
        ?.facts,
    ).toEqual({
      decidedBy: decider,
      organizationId: employer,
      jobChangeId: change,
    });
    expect(api.moduleState("jobs").table("seekers").get("w1")).toBeTruthy();
    expect(money(core)).toBe(total);
  });
  it("pays a laid-off worker unemployment insurance from the state's fund after the waiting week", () => {
    const drawn = drawPlace();
    const opening = input();
    const outside = "organization:outside";
    const core = createLifeCore(
        {
          ...opening,
          organizations: [
            ...opening.organizations!,
            {
              id: outside,
              placeId: place,
              name: "Outside the town",
              kind: "outside",
              liquidMinor: 0,
              outsideFlow: src(),
              source: src(),
            },
          ],
          placeMetadata: { placeKey: drawn.key },
        } as CoreInput,
        { data: filingData, modules: [JOBS_MODULE] },
      ),
      api = coreAPI(core);
    openLaws(core);
    withBooks(core, 0.25);
    // Hours give way first (down to the floor of a full week), so the layoff that follows the shortfall comes later.
    advanceCore(core, "2021-12-31");
    const claims = api.moduleState("jobs").table("claims").rows();
    const w1 = claims.find((row) => row.personId === "w1");
    // The drawn state's own law sets the claim: the terms read from its row.
    const terms = unemploymentTerms(api);
    const governing = lawInForce(api, "unemployment-insurance").governing;
    if (!terms.hasProgram) {
      // A state whose century left it no program: nobody can claim.
      expect(governing?.value ?? 0).not.toBe(1);
      expect(claims).toEqual([]);
      return;
    }
    const row = governing!;
    expect(row.jurisdiction).toBe(drawn.state);
    // The claim reads the worker's pay by quarter, the state's own formula:
    // the base period is the first four of the last five completed quarters
    // before the claim is filed, the basis is the state's highest quarters of
    // them, the benefit is the state's fraction of that basis, and the
    // state's weekly maximum caps it. Worked out here from the payroll's
    // record for the worker, not typed.
    const fold = (
      core.work as unknown as {
        payByQuarter: ReadonlyMap<
          string,
          readonly { quarter: string; grossMinor: number }[]
        >;
      }
    ).payByQuarter.get("w1");
    expect(
      fold?.length,
      "the payroll recorded the worker's quarters",
    ).toBeTruthy();
    const filed = String(w1!.filedAt);
    const quarterOfDay = (day: string) =>
      `${day.slice(0, 4)}Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
    const completed = fold!
      .filter((q) => q.quarter < quarterOfDay(filed))
      .slice(-5);
    const base = completed.length === 5 ? completed.slice(0, 4) : completed;
    const basis = base
      .map((q) => q.grossMinor)
      .sort((a, b) => b - a)
      .slice(0, terms.basisQuarters ?? 0)
      .reduce((n, v) => n + v, 0);
    // A state that pays on the weekly wage, or whose row gives no basis, or a
    // worker with under four completed quarters on record, is paid on the lost job's pay.
    const readsQuarters =
      completed.length >= 4 &&
      terms.weeklyFraction !== undefined &&
      !!terms.basisQuarters;
    // With under four completed quarters of pay on record before the claim (the world
    // is under a year old), the lost job's pay as it stood when it ended,
    // hours cuts included, stands (stopgap SG-LAWS-ui-base-period-last-pay).
    const lastHours =
      (core.work.hourChanges.get("job:w1") ?? [])
        .filter((change) => change.date <= filed)
        .at(-1)?.hoursDaily ?? 8;
    const lostWeekly = (84_000 * lastHours) / 8;
    expect(lostWeekly).toBeLessThanOrEqual(84_000);
    expect(w1).toMatchObject({
      weeklyMinor: Math.round(
        Math.min(
          terms.weeklyMaximumMinor,
          readsQuarters
            ? terms.weeklyFraction! * basis
            : terms.weeklyShare * lostWeekly,
        ),
      ),
      reasonKey: "demand-below-staff",
      lawId: row.id,
    });
    expect(terms.lawId).toBe(row.id);
    expect(terms.source.citation).toContain(row.id);
    expect(w1!.weeksLeft as number).toBeLessThanOrEqual(terms.maxWeeks);
    expect(Number(w1!.paidMinor)).toBeGreaterThan(0);
    expect(Number(w1!.paidMinor) % Number(w1!.weeklyMinor)).toBe(0);
    expect(String(w1!.nextPayAt) > String(w1!.filedAt)).toBe(true);
    // Nobody who kept their job has a claim.
    const laidOff = new Set(
      api
        .moduleState("jobs")
        .table("changes")
        .query("byKind", ["layoff"])
        .map((row) => row.personId),
    );
    for (const row of claims) expect(laidOff.has(row.personId)).toBe(true);
    const flows = core.cashJournal.externalFlowsByOwner.get(outside);
    expect(flows?.netMinor).toBe(
      -claims.reduce((sum, row) => sum + Number(row.paidMinor), 0),
    );
  });

  it("puts a young adult who never worked into the labor market at the opening when the household's money is already short, in a two-level world", () => {
    const opening = input();
    // A parent with no money and an 18-year-old whose own living cost the
    // household carries; neither has worked in this world.
    const home = "household:young";
    const parent = {
      ...person("p1", 0, 0),
      householdId: home,
      birthDate: "1975-01-01",
    };
    const young = {
      ...person("y1", 0, 0),
      householdId: home,
      birthDate: "2002-06-01",
      livingCostDailyMinor: 0,
    };
    const core = createLifeCore(
      {
        ...opening,
        people: [...opening.people, parent, young],
        households: [
          ...opening.households,
          { id: home, placeId: place, memberIds: ["p1", "y1"], source: src() },
        ],
        residents: {
          version: "core2-residents-v1",
          source: src(),
          accounts: [],
          households: [],
          flows: [],
        },
      },
      { data, modules: [JOBS_MODULE] },
    );
    withBooks(core, 1);
    advanceCore(core, "2021-02-02");
    expect(
      coreAPI(core).moduleState("jobs").table("seekers").get("y1"),
    ).toMatchObject({ reasonKey: "opening-unemployed", employed: false });
  });
  it("keeps one out-of-work record for a filled-in counted seeker who starts looking, carrying their search over", () => {
    const opening = input();
    // A parent with no money and an 18-year-old whose own living cost the
    // household carries; neither has worked in this world.
    const home = "household:young";
    const parent = {
      ...person("p1", 0, 0),
      householdId: home,
      birthDate: "1975-01-01",
    };
    const young = {
      ...person("y1", 0, 0),
      householdId: home,
      birthDate: "2002-06-01",
      livingCostDailyMinor: 0,
    };
    const core = createLifeCore(
      {
        ...opening,
        people: [...opening.people, parent, young],
        households: [
          ...opening.households,
          { id: home, placeId: place, memberIds: ["p1", "y1"], source: src() },
        ],
        residents: {
          version: "core2-residents-v1",
          source: src(),
          accounts: [],
          households: [],
          flows: [],
        },
      },
      { data, modules: [JOBS_MODULE] },
    );
    withBooks(core, 1);
    const jobs = coreAPI(core).moduleState("jobs");
    jobs.table("countedSeekers").put({
      id: "y1",
      isSeeker: true,
      personId: "y1",
      placeId: place,
      employed: false,
      since: "2020-12-01",
      reasonKey: "demand-below-staff",
      referenceHourlyMinor: 1500,
      regionalPull: 0.5,
    } as never);
    advanceCore(core, "2021-02-02");
    expect(jobs.table("countedSeekers").get("y1")).toBeUndefined();
    expect(jobs.table("seekers").get("y1")).toMatchObject({
      employed: false,
      since: "2020-12-01",
      reasonKey: "demand-below-staff",
    });
    // The pull built so far is kept and grows on from it, never starting over.
    expect(
      (jobs.table("seekers").get("y1") as { regionalPull: number })
        .regionalPull,
    ).toBeGreaterThan(0.5);
  });
  it("lets go of a worker who attends none of their scheduled days, by a pull that builds with the missed share", () => {
    const core = createLifeCore(input(), { data, modules: [JOBS_MODULE] }),
      api = coreAPI(core);
    withBooks(core, 1);
    const totals = (id: string) => core.work.totalsByJob.get(id);
    const miss = (jobId: string, planned: number, attended: number) => {
      const row = totals(jobId) ?? {
        plannedMinutes: 0,
        attendedMinutes: 0,
        requestedMinor: 0,
        paidMinor: 0,
        workedDays: 0,
        missedDays: 0,
      };
      core.work.totalsByJob.set(jobId, {
        ...row,
        plannedMinutes: row.plannedMinutes + planned,
        attendedMinutes: row.attendedMinutes + attended,
      });
    };
    // w1 attends none of a month's schedule, w2 attends all of it, month after month.
    for (let month = 1; month <= 4; month++) {
      miss("job:w1", 200_000, 0);
      miss("job:w2", 200_000, 200_000);
      advanceCore(core, `2021-0${month}-28`);
    }
    const dismissed = api
      .moduleState("jobs")
      .table("changes")
      .query("byKind", ["layoff"])
      .filter((row) => row.reasonKey === "absent-from-work");
    expect(dismissed.map((row) => row.personId)).toEqual(["w1"]);
    expect(dismissed[0]!.values?.absentPull).toBeGreaterThanOrEqual(1);
    expect(core.jobs.get("job:w2")?.endsAt).toBeUndefined();
  });
  it("introduces a new hire to the full coworkers already working there", () => {
    const core = createLifeCore(input(), { data, modules: [JOBS_MODULE] }),
      api = coreAPI(core);
    withBooks(core, 2);
    advanceCore(core, "2021-05-31");
    const hire = api
      .moduleState("jobs")
      .table("changes")
      .query("byKind", ["hire"])[0]!;
    const hired = core.people.get(hire.personId as string)!;
    for (const id of ["w1", "w2", "w3", "w4"])
      expect(hired.knownIds.has(id)).toBe(true);
  });
  it("lets a full person take a role first held by a counted worker, on that worker's schedule", () => {
    const opening = input();
    const diner = "organization:diner",
      residents = "organization:residents",
      counted = { ...person("c1", 0, 0), householdId: "household:c1" };
    const countedJob = {
      id: "job:c1",
      personId: "c1",
      organizationId: diner,
      title: "Cook",
      occupationClassification: "trade:cook",
      hourlyMinor: 1_500,
      hoursDaily: 8,
      wageDailyMinor: 12_000,
      source: src(),
    };
    const commitment = {
      ...opening.workCommitments![0]!,
      id: "commitment:c1",
      jobId: "job:c1",
      personId: "c1",
      organizationId: diner,
      payrollCalendarId: "calendar:diner",
    };
    const calendar = {
      ...opening.workPayrollCalendars![0]!,
      id: "calendar:diner",
      organizationId: diner,
      workCommitmentIds: ["commitment:c1"],
      basisRecordIds: [diner],
    };
    // Only the jobless seekers s1 and s2 are full people near the diner.
    const core = createLifeCore(
      {
        ...opening,
        organizations: [
          ...opening.organizations,
          { ...opening.organizations[0]!, id: diner, name: "Diner" },
          {
            id: residents,
            placeId: place,
            name: "Residents",
            kind: "residents",
            liquidMinor: 0,
            source: src(),
          },
        ],
        residents: {
          version: "core2-residents-v1",
          source: src(),
          accounts: [{ placeId: place, accountId: residents }],
          households: [
            {
              household: {
                id: "household:c1",
                placeId: place,
                memberIds: ["c1"],
                source: src(),
              },
              people: [counted],
              jobs: [countedJob],
              workCommitments: [commitment],
              contracts: [],
            },
          ],
          calendars: [calendar],
          flows: [
            {
              id: "residents:wages:diner",
              kind: "wages",
              financeKind: "work.count-payroll",
              payerId: diner,
              payeeId: residents,
              residentsId: residents,
              placeId: place,
              amountMinor: 12_000 * 7,
              periodFactor: 7,
              firstAt: "2021-01-12",
              cadence: { kind: "days", every: 7 },
              salesReceipt: false,
              marketAdjusted: false,
              organizationId: diner,
              jobIds: ["job:c1"],
              perDayMinorByJob: { "job:c1": 12_000 },
              source: src(),
            },
          ],
        },
      },
      { data, modules: [JOBS_MODULE] },
    );
    withBooks(core, 1);
    const shop = core.finance.businesses.get(employer)!;
    core.finance.businesses.set(diner, {
      ...shop,
      organizationId: diner,
      annualPayrollMinor: 12_000 * 260,
      annualDemandMinor: 12_000 * 260 * 4 * 10,
      capacityMinor: 12_000 * 260 * 4,
      anchorAnnualDemandMinor: 12_000 * 260 * 4,
    });
    advanceCore(core, "2021-09-30");
    const hires = coreAPI(core)
      .moduleState("jobs")
      .table("changes")
      .query("byKind", ["hire"])
      .filter((row) => row.organizationId === diner);
    const full = hires.find((row) => core.people.has(row.personId as string));
    expect(full).toBeTruthy();
    const job = core.jobs.get(full!.jobId as string)!;
    expect(job).toMatchObject({ organizationId: diner, title: "Cook" });
    const schedule = [...core.work.commitments.values()].find(
      (row) => row.jobId === job.id,
    )!;
    expect(schedule.slots).toEqual(commitment.slots);
  });
  it("every state's jobless program on day one is its own century's, with the terms a claim reads", () => {
    // A drawn world: each state's program and its amounts are what its century's sessions left
    // (owner, Dec 7, 2026: "No real figures in my game"), so a state may open with none.
    const seed = createHash("sha256")
      .update(`jobs-programs:${Date.now()}`)
      .digest("hex");
    const start = gameStartDate();
    setCenturyOpening(seed, start);
    let withProgram = 0;
    for (const stateKey of placeStateKeys()) {
      const where = `${stateKey}, seed ${seed}`;
      const rows = stateOpeningLawRows(stateKey, start, seed).filter(
        (r) => r.level === "state" && r.jurisdiction === stateKey,
      );
      const program = rows.find((r) => r.series === "unemployment-insurance");
      const maximum = rows.find(
        (r) => r.series === "unemployment-weekly-maximum",
      );
      if (!program) {
        // No program: no maximum either, and a claim there reads no program.
        expect(maximum, where).toBeUndefined();
        continue;
      }
      withProgram += 1;
      expect(program.value, where).toBe(1);
      expect(program.terms?.hasProgram, where).toBe(true);
      expect(program.terms?.maxWeeks, where).toBeGreaterThan(0);
      expect(maximum?.value, where).toBeGreaterThan(0);
      expect(
        (program.terms?.centuryRecordIds as string[] | undefined)?.length,
        where,
      ).toBeGreaterThan(0);
    }
    console.info(
      `jobless programs on day one, seed ${seed}: ${withProgram} of ${placeStateKeys().length} states`,
    );
  });
});

describe("jobs: causes, not rates", () => {
  const calm = {
    payGap: 0,
    tenureYears: p("jobsTypicalTenureYears"),
    unemploymentGapPts: 0,
  };
  const pull = (score: number) => 1 / (1 + Math.exp(-score));
  it("a worker who moves to equal or lower pay is never labeled a better offer", () => {
    // Equal pay, a small raise and a fat raise, with no trait pull.
    expect(acceptScore(p, 1_500, 1_500, true)).toBeLessThan(0);
    expect(acceptScore(p, 1_400, 1_500, true)).toBeLessThan(0);
    expect(acceptScore(p, 1_530, 1_500, true)).toBeLessThan(0);
    expect(acceptScore(p, 1_800, 1_500, true)).toBeGreaterThan(0);
    // Sliding: each extra bit of pay adds to the score.
    expect(acceptScore(p, 1_700, 1_500, true)).toBeGreaterThan(
      acceptScore(p, 1_600, 1_500, true),
    );
    // A jobless seeker takes a job at any pay near their last.
    expect(acceptScore(p, 1_500, 1_500, false)).toBeGreaterThan(0);
    const reasons = jobsData.reasons;
    expect(moveLabel(p, 1_500, 1_500, reasons.traitDrawn)).toBe("trait-drawn");
    expect(moveLabel(p, 1_400, 1_500, reasons.otherOffer)).toBe("other-offer");
    expect(moveLabel(p, 1_800, 1_500, reasons.traitDrawn)).toBe("better-offer");
    // Traits can carry a move that pay alone would not: the label says so.
    expect(acceptScore(p, 1_500, 1_500, true, 3)).toBeGreaterThan(0);
  });
  it("quit pulls slide with the pay gap, tenure and the place's unemployment", () => {
    const base = quitScore(p, calm);
    expect(quitScore(p, { ...calm, payGap: 0.1 })).toBeGreaterThan(base);
    expect(quitScore(p, { ...calm, payGap: 0.3 })).toBeGreaterThan(
      quitScore(p, { ...calm, payGap: 0.1 }),
    );
    expect(quitScore(p, { ...calm, tenureYears: 0.5 })).toBeGreaterThan(base);
    expect(quitScore(p, { ...calm, tenureYears: 15 })).toBeLessThan(base);
    expect(quitScore(p, { ...calm, unemploymentGapPts: 5 })).toBeLessThan(base);
    expect(quitScore(p, { ...calm, unemploymentGapPts: -2 })).toBeGreaterThan(
      base,
    );
  });
  it("a neutral worker's pull sits in the JOLTS band, as a check on the total only", () => {
    const quits = jobsData.turnover.industries.total.quits;
    const share = p("jobsQuitToNonemploymentShare");
    const monthly = pull(quitScore(p, calm)) * 100;
    expect(monthly).toBeGreaterThan(quits.p05 * share * 0.8);
    expect(monthly).toBeLessThan(quits.p95 * share * 1.2);
  });
  it("new positions follow the staff mix, counted roles included", () => {
    const job = (id: string, title: string) => ({
      id,
      personId: id,
      organizationId: employer,
      title,
      wageDailyMinor: 1,
      hoursDaily: 8,
      source: src(),
    });
    const staff = [
      job("a", "Server"),
      job("b", "Server"),
      job("c", "Server"),
      job("d", "Cook"),
      job("e", "Dishwasher"),
    ];
    const mix = roleMix(staff, [staff[0]!]);
    expect(mix.Server).toMatchObject({ count: 3, templateJobId: "a" });
    expect(Object.keys(mix).sort()).toEqual(["Cook", "Dishwasher", "Server"]);
    // With the cook gone, the cook role is the most under its share.
    const order = rolesByDeficit(mix, { Server: 3, Dishwasher: 1 });
    expect(order[0]).toBe("Cook");
    // Deterministic.
    expect(rolesByDeficit(mix, { Server: 3, Dishwasher: 1 })).toEqual(order);
  });
  it("opens positions for a counted worker's role and withdraws surplus postings gradually", () => {
    const opening = input();
    const residents = "organization:residents",
      counted = { ...person("c1", 0, 0), householdId: "household:c1" };
    const countedJob = {
      id: "job:c1",
      personId: "c1",
      organizationId: employer,
      title: "Cook",
      occupationClassification: "trade:cook",
      hourlyMinor: 1_500,
      hoursDaily: 8,
      wageDailyMinor: 12_000,
      source: src(),
    };
    const commitment = {
      ...opening.workCommitments![0]!,
      id: "commitment:c1",
      jobId: "job:c1",
      personId: "c1",
      organizationId: employer,
      payrollCalendarId: "calendar:shop",
    };
    const core = createLifeCore(
      {
        ...opening,
        organizations: [
          ...opening.organizations,
          {
            id: residents,
            placeId: place,
            name: "Residents",
            kind: "residents",
            liquidMinor: 0,
            source: src(),
          },
        ],
        residents: {
          version: "core2-residents-v1",
          source: src(),
          accounts: [{ placeId: place, accountId: residents }],
          households: [
            {
              household: {
                id: "household:c1",
                placeId: place,
                memberIds: ["c1"],
                source: src(),
              },
              people: [counted],
              jobs: [countedJob],
              workCommitments: [commitment],
              contracts: [],
            },
          ],
          calendars: opening.workPayrollCalendars!,
          flows: [
            {
              id: "residents:wages:shop",
              kind: "wages",
              financeKind: "work.count-payroll",
              payerId: employer,
              payeeId: residents,
              residentsId: residents,
              placeId: place,
              amountMinor: 12_000 * 7,
              periodFactor: 7,
              firstAt: "2021-01-12",
              cadence: { kind: "days", every: 7 },
              salesReceipt: false,
              marketAdjusted: false,
              organizationId: employer,
              jobIds: ["job:c1"],
              perDayMinorByJob: { "job:c1": 12_000 },
              source: src(),
            },
          ],
        },
      },
      { data: noTurnoverData, modules: [JOBS_MODULE] },
    );
    const book = withBooks(core, 8);
    advanceCore(core, "2021-05-31");
    const positions = coreAPI(core).moduleState("jobs").table("positions");
    const made = ["open", "filled", "withdrawn"].flatMap(
      (status) =>
        positions.query("byStatus", [status]) as unknown as {
          occupation: string;
          status: string;
        }[],
    );
    // The staff is four clerks and one cook: some new position copies the cook's role.
    expect(made.some((row) => row.occupation === "trade:cook")).toBe(true);
    expect(made.some((row) => row.occupation === "trade:clerk")).toBe(true);
    // Demand falls back to the staff: postings lapse over months, not at once.
    const open = () =>
      (positions.query("byStatus", ["open"]) as unknown as unknown[]).length;
    const before = open();
    book.annualDemandMinor = book.capacityMinor / 4;
    const counts: number[] = [];
    for (const date of [
      "2021-06-02",
      "2021-07-02",
      "2021-08-02",
      "2021-09-02",
    ]) {
      advanceCore(core, date);
      counts.push(open());
    }
    // Not all at once: the first review after the fall leaves some open, and the count only falls.
    expect(before).toBeGreaterThanOrEqual(4);
    expect(counts[0]).toBeGreaterThan(0);
    expect(counts[0]).toBeLessThan(before);
    for (let i = 1; i < counts.length; i++)
      expect(counts[i]).toBeLessThanOrEqual(counts[i - 1]!);
  });
});

describe("staffing recovery", () => {
  it("reopens recorded roles after a live employer loses its last worker", () => {
    const departures: CoreModule = {
      id: "test:last-workers",
      onDay(api) {
        if (api.state.date !== "2021-01-02") return;
        api.moduleCalendar("test:last-workers").schedule({
          key: "departures",
          date: "2021-01-03",
          kind: "departures",
          source: src(),
          sourceRecordIds: [...api.state.jobs.values()]
            .filter((job) => job.organizationId === employer && !job.endsAt)
            .map((job) => job.id),
        });
      },
      onCalendarWork(api, work) {
        for (const id of work.sourceRecordIds)
          api.endJob(id, "fixture:all-workers-left");
      },
    };
    const core = createLifeCore(input(), {
      data,
      modules: [JOBS_MODULE, departures],
    });
    withBooks(core, 1);
    advanceCore(core, "2021-01-02");
    const api = coreAPI(core);
    const prior = [...core.jobs.values()].filter(
      (job) => job.organizationId === employer && !job.endsAt,
    );
    expect(prior.length).toBeGreaterThan(0);
    advanceCore(core, "2021-01-04");
    expect(
      [...core.jobs.values()].filter(
        (job) => job.organizationId === employer && !job.endsAt,
      ),
    ).toHaveLength(0);
    advanceCore(core, "2021-05-31");
    const positions = api
      .moduleState("jobs")
      .table("positions")
      .rows()
      .filter((row) => row.organizationId === employer);
    expect(positions.length).toBeGreaterThan(0);
    expect(positions.some((row) => row.status === "filled")).toBe(true);
    expect(
      positions.every((row) =>
        prior.some((job) => job.id === row.templateJobId),
      ),
    ).toBe(true);
    expect(core.finance.businesses.get(employer)!.closedAt).toBeUndefined();
  });
});

describe("quitting during an employed search", () => {
  it("keeps a counted worker eligible to leave while already looking", () => {
    const core = createLifeCore(
      collapseToTwoLevels(input(), {
        keep: new Set(["w1", "w3", "w4", "s1", "s2"]),
      }),
      {
        data: {
          ...data,
          parameters: {
            ...data.parameters,
            jobsQuitBaseline: {
              ...data.parameters.jobsQuitBaseline!,
              value: 20,
            },
          },
        },
        modules: [JOBS_MODULE],
      },
    );
    const api = coreAPI(core);
    withBooks(core, 1);
    api.moduleState("jobs").table("countedSeekers").put({
      id: "w2",
      personId: "w2",
      placeId: place,
      isSeeker: true,
      employed: true,
      since: start,
      reasonKey: "looking-around",
      referenceHourlyMinor: 1500,
    });
    advanceCore(core, "2021-03-02");
    expect(
      api
        .moduleState("jobs")
        .table("changes")
        .query("byPerson", ["w2"])
        .some(
          (row) =>
            row.kind === "quit" && row.reasonKey === jobsData.reasons.leftJob,
        ),
    ).toBe(true);
  });
});

describe("retirement during an employed search", () => {
  it("lets both tiers reconsider work and clears a retired worker's search", () => {
    const fixture = input();
    fixture.people = fixture.people.map((person) =>
      ["w1", "w2"].includes(person.id)
        ? { ...person, birthDate: "1920-01-01" }
        : person,
    );
    const core = createLifeCore(
      collapseToTwoLevels(fixture, {
        keep: new Set(["w1", "w3", "w4", "s1", "s2"]),
      }),
      { data, modules: [JOBS_MODULE] },
    );
    const api = coreAPI(core);
    withBooks(core, 1);
    for (const [personId, table] of [
      ["w1", "seekers"],
      ["w2", "countedSeekers"],
    ])
      api.moduleState("jobs").table(table!).put({
        id: personId!,
        personId: personId!,
        placeId: place,
        isSeeker: true,
        employed: true,
        since: start,
        reasonKey: "looking-around",
        referenceHourlyMinor: 1500,
      });
    advanceCore(core, "2021-04-02");
    for (const [personId, table] of [
      ["w1", "seekers"],
      ["w2", "countedSeekers"],
    ]) {
      expect(
        api
          .moduleState("jobs")
          .table("changes")
          .query("byPerson", [personId!])
          .some((row) => row.reasonKey === jobsData.reasons.retired),
      ).toBe(true);
      expect(
        api.moduleState("jobs").table(table!).get(personId!),
      ).toBeUndefined();
    }
  });
});

describe("closure during an employed job search", () => {
  it("ends both tiers' jobs and records their actual job IDs even when they were already looking", () => {
    const drawn = drawPlace();
    const base = input();
    const closing: CoreModule = {
      id: "test:closure-during-search",
      onDay(api) {
        if (api.state.date !== "2021-01-02") return;
        for (const [personId, table] of [
          ["w1", "seekers"],
          ["w2", "countedSeekers"],
        ]) {
          api.moduleState("jobs").table(table!).put({
            id: personId!,
            personId: personId!,
            placeId: place,
            isSeeker: true,
            employed: true,
            since: api.state.date,
            reasonKey: "looking-around",
            referenceHourlyMinor: 1500,
          });
        }
        api.moduleCalendar("test:closure-during-search").schedule({
          key: "close",
          date: "2021-01-03",
          kind: "close",
          source: src(),
          sourceRecordIds: [employer],
        });
      },
      onCalendarWork(api) {
        endCountedJob(api.state as CoreState, "job:w3");
        api.closeBusinessByChoice({
          organizationId: employer,
          ownerAccountId: api.accounts().main("w4"),
          reasonKey: "fixture:owner-retired",
          source: src(),
        });
      },
    };
    const core = createLifeCore(
      collapseToTwoLevels(
        {
          ...base,
          workCommitments: base.workCommitments!.map((row) => ({
            ...row,
            startsAt: "2019-01-01",
          })),
          placeMetadata: { placeKey: drawn.key },
        },
        { keep: new Set(["w1", "w4", "s1", "s2"]) },
      ),
      { data: filingData, modules: [JOBS_MODULE, closing] },
    );
    openLaws(core);
    withBooks(core, 1);
    advanceCore(core, "2021-01-04");
    const api = coreAPI(core);
    const state = api.moduleState("jobs");
    expect(core.jobs.get("job:w1")?.endsAt).toBe("2021-01-03");
    expect(residentsRuntime(core)!.jobs.get("job:w2")?.endsAt).toBe(
      "2021-01-03",
    );
    expect(
      state.table("changes").get("job-change:2021-01-03:job:w3:closure"),
    ).toBeUndefined();
    for (const [personId, table] of [
      ["w1", "seekers"],
      ["w2", "countedSeekers"],
    ]) {
      expect(
        state
          .table("changes")
          .get(`job-change:2021-01-03:job:${personId}:closure`),
      ).toMatchObject({
        personId,
        jobId: `job:${personId}`,
        kind: "closure",
        reasonKey: jobsData.reasons.closure,
      });
      expect(state.table(table!).get(personId!)).toMatchObject({
        employed: false,
        since: "2021-01-03",
        reasonKey: jobsData.reasons.closure,
      });
      if (unemploymentTerms(api).hasProgram)
        expect(
          state.table("claims").get(`claim:${personId}:2021-01-03`),
        ).toBeDefined();
    }
  });
});
