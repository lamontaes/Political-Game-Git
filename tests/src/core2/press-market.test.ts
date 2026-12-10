/**
 * An outlet serves a market wider than the town, and the market's adults
 * beyond the town pay it from the outside account at the town's own rate per
 * reader: a number that follows the market's size, its people's reading and
 * incomes and its businesses' ads, never the outlet's cost. Run in places
 * drawn from all 56.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  marketPeople,
  marketReadersOf,
  newsroomJobsOf,
  outsideNewsroomYearMinor,
  reassessSharedMarkets,
  pressParameter,
  outletMonthlyCostMinor,
  outletsHere,
  PRESS_MODULE_ID,
} from "../../../src/core2/modules/press";
import type { OutletRevenueMonthRow } from "../../../src/core2/press-money";
import { residentCounts } from "../../../src/core2/residents-reads";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

// Places drawn from all 56 (one rule, all places): how many papers a town
// has is its own market's, so a test draws until it finds the case. Set
// GOLDEN_PATH_SEED to reproduce a draw.
const base = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
const PLACES = Array.from({ length: DRAWS }, (_, i) => {
  const place = drawPlace(`${base}:${i}`, "press-market");
  return { name: place.name, key: place.key, seed: place.seed };
});

it("the paper strengths reproduce the published newspaper economics they were fitted to (calibration check, not a value the game shows)", () => {
  // U.S. newspaper publishers, 2018 (Census Service Annual Survey on FRED):
  // $24,002 million expenses and $25,436 million revenue over 38,000
  // newsroom workers (Pew, Feb 2020); a reporter's median pay $57,500 (BLS
  // OEWS 2023) with a tenth for employer taxes; about 10,550 million copies
  // printed (Pew: 28.6 million weekday over 313 days, 30.8 million Sunday
  // over 52).
  const newsroom = 38_000 * 57_500 * 1.1;
  const copies = 28.6e6 * 313 + 30.8e6 * 52;
  const hourly = 57_500 / 2_080;
  const otherCost =
    pressParameter("newspaperCopyCostReporterHours") * hourly * copies;
  expect(newsroom + otherCost).toBeGreaterThan(23_000e6);
  expect(newsroom + otherCost).toBeLessThan(25_000e6);
  const margin = 1 - 24_002 / 25_436;
  expect(pressParameter("newspaperMarginShare")).toBeCloseTo(margin, 2);
});

it("a paper's costs beyond its newsroom follow the copies it prints, not its newsroom", () => {
  // A print run of a year's copies leaves the rest of the money to the
  // newsroom: more copies keep fewer newsroom jobs from the same revenue.
  const jobCost = 70_000_000;
  const revenue = 5_000_000_000;
  const none = newsroomJobsOf(revenue, jobCost);
  const weekly = newsroomJobsOf(revenue, jobCost, 1_000_000_000);
  const daily = newsroomJobsOf(revenue, jobCost, 7_000_000_000);
  expect(weekly).toBeLessThan(none);
  expect(weekly * jobCost + 1_000_000_000).toBeCloseTo(
    (1 - pressParameter("newspaperMarginShare")) * revenue,
    0,
  );
  // A print run its revenue cannot pay leaves the floor newsroom.
  expect(daily).toBe(pressParameter("newspaperNewsroomFloor"));
});

it("a paper's newsroom is what its own revenue pays at its margin, above a floor", () => {
  const jobCost = 70_000_000;
  const small = newsroomJobsOf(10_000_000, jobCost);
  const large = newsroomJobsOf(5_000_000_000, jobCost);
  expect(small).toBe(pressParameter("newspaperNewsroomFloor"));
  expect(large).toBeGreaterThan(small);
  // Above the floor, its newsroom costs its revenue less its margin.
  expect(large * jobCost).toBeCloseTo(
    (1 - pressParameter("newspaperMarginShare")) * 5_000_000_000,
    0,
  );
  // Half the revenue keeps half the newsroom.
  expect(newsroomJobsOf(2_500_000_000, jobCost)).toBeCloseTo(large / 2, 6);
});

it(`the market beyond the town pays an outlet by readers, not by its cost`, () => {
  const tried: string[] = [];
  for (const place of PLACES) {
    const where = `${place.name} (${place.key}), seed ${place.seed}, base ${base}`;
    const { core: world } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world as CoreState;
    const api = coreAPI(core);
    const outlets = outletsHere(api).filter((o) => o.tier === "local");
    // The market is the world's own counted people, never fewer than the town.
    const counted = residentCounts(core).reduce((n, row) => n + row.people, 0);
    expect(marketPeople(api), where).toBeGreaterThanOrEqual(counted - 1e-6);
    expect(marketPeople(api), where).toBeGreaterThan(0);
    // Stations have no whole-cost model yet: no market readers, no outside cost.
    for (const o of outlets.filter((x) => x.kind !== "newspaper")) {
      expect(marketReadersOf(api, o), where).toBe(0);
      expect(outsideNewsroomYearMinor(api, o, 0), where).toBe(0);
    }
    const wider = outlets.filter((o) => marketReadersOf(api, o) > 0);
    if (!wider.length) {
      tried.push(`${where}: no outlet reaches beyond the town`);
      continue;
    }
    // Raising an outlet's cost (its staff's pay) leaves its market readers
    // where they were.
    const target = wider[0]!;
    const readersBefore = marketReadersOf(api, target);
    const costBefore = outletMonthlyCostMinor(api, target);
    for (const id of core.finance.jobsByOrganization.get(
      target.organizationId,
    ) ?? []) {
      const job = core.jobs.get(id);
      for (const commitmentId of core.work.commitmentsByPerson.get(
        job?.personId ?? "",
      ) ?? []) {
        const commitment = core.work.commitments.get(commitmentId);
        if (commitment?.jobId === job?.id) commitment!.hourlyMinor *= 3;
      }
    }
    expect(outletMonthlyCostMinor(api, target), where).toBeGreaterThan(
      costBefore,
    );
    expect(marketReadersOf(api, target), where).toBe(readersBefore);
    // Two months on, the market has paid each wider outlet from the outside
    // account, by readers times the town's per-reader revenue.
    advanceCore(core, addDays(makeIsoDate(core.date), 75));
    // Its newsroom beyond the town follows what its market pays it and
    // nothing of its own books: a flood of sales leaves it where it was.
    const outsideBefore = outsideNewsroomYearMinor(api, target, 2);
    const book = core.finance.businesses.get(target.organizationId);
    expect(book, `${where}: the outlet keeps books`).toBeDefined();
    book!.receivedMinor += 1_000_000_000_000;
    book!.salesReceivedMinor += 1_000_000_000_000;
    expect(outsideNewsroomYearMinor(api, target, 2), where).toBe(outsideBefore);
    const table = api.moduleState(PRESS_MODULE_ID).table("revenueMonths");
    let paid = 0;
    for (const outlet of wider) {
      const rows = (
        table.query("byOutlet", [
          outlet.id,
        ]) as unknown as OutletRevenueMonthRow[]
      ).filter((row) => row.marketMinor > 0);
      paid += rows.length;
      for (const row of rows)
        expect(row.marketMinor, `${where}: ${outlet.id}`).toBeGreaterThan(0);
    }
    expect(
      paid,
      `${where}: some outlet was paid by its market`,
    ).toBeGreaterThan(0);
    return;
  }
  throw new Error(
    `no drawn place had an outlet reaching beyond the town: ${tried.join("; ")}`,
  );
}, 300_000);

it(`when a paper closes the papers left take its market`, () => {
  const tried: string[] = [];
  for (const place of PLACES) {
    const where = `${place.name} (${place.key}), seed ${place.seed}, base ${base}`;
    const { core: world } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world as CoreState;
    const api = coreAPI(core);
    // The papers' books open in the first press week.
    advanceCore(core, addDays(makeIsoDate(core.date), 14));
    const papers = outletsHere(api).filter(
      (o) => o.tier === "local" && o.kind === "newspaper",
    );
    if (papers.length < 2) {
      tried.push(`${where}: fewer than two papers`);
      continue;
    }
    const [closing, kept] = papers as [
      (typeof papers)[number],
      (typeof papers)[number],
    ];
    const readersBefore = marketReadersOf(api, kept);
    if (!(readersBefore > 0)) {
      tried.push(`${where}: no readers beyond the town`);
      continue;
    }
    // The other paper closes: the one left has the whole market to itself.
    core.finance.businesses.get(closing.organizationId)!.closedAt = core.date;
    const open = papers.length - 1;
    expect(marketReadersOf(api, kept), where).toBeCloseTo(
      (readersBefore * papers.length) / open,
      6,
    );
    // At the next month's start, its books' demand follows the larger market.
    const demandBefore = core.finance.businesses.get(
      kept.organizationId,
    )!.annualDemandMinor;
    reassessSharedMarkets(api);
    expect(
      core.finance.businesses.get(kept.organizationId)!.annualDemandMinor,
      where,
    ).toBeGreaterThan(demandBefore);
    return;
  }
  throw new Error(
    `no drawn place had two papers with readers beyond the town: ${tried.join("; ")}`,
  );
}, 300_000);
