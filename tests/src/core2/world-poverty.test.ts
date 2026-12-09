/**
 * Poverty is a result of incomes: every household's yearly pay and awards
 * against the line for its size, children and eldest member (the official
 * measure's method at this world's own pay), counted
 * by weight. World-metrics records the share monthly and the outcome web
 * reads that record, so a link into poverty would count its cause twice.
 * Played in the bench world, in a place drawn from all 56 on a seed nobody
 * chose.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { lawChain } from "../../../src/core2/modules/laws";
import { OUTCOME_WEB_MODULE_ID } from "../../../src/core2/modules/outcome-web";
import {
  incomeBandOf,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import { WORLD_METRICS_MODULE_ID } from "../../../src/core2/modules/world-metrics";
import {
  WEB_LINKS,
  WIRED_INTO,
  engineReadWanted,
  linkCoverage,
} from "../../../src/core2/outcome-web-model";
import { fileClaim, type ClaimRow } from "../../../src/core2/jobs-benefits";
import { coreAPI } from "../../../src/core2/state";
import type { JobInput } from "../../../src/core2/types";
import basket from "../../../src/core2/data/living-costs/basket.json" with { type: "json" };
import line from "../../../src/core2/data/world-metrics/poverty-line.json" with { type: "json" };
import { worldOpeningScale } from "../../../src/core2/world-opening-scale";
import {
  householdPoverty,
  povertyByPlace,
} from "../../../src/core2/world-poverty";
import {
  povertyLineDollars,
  povertyThresholdMinor,
} from "../../../src/core2/law-reach/poverty-line";

const seed = process.env.WEB_POVERTY_SEED || randomBytes(8).toString("hex");
const firstPlace = drawPlace(seed, "web-poverty");

describe(`the poverty line is made from this world's own pay (seed ${seed})`, () => {
  const startedAt = gameStartDate();
  const world = { seed, startedAt };
  it("is the official measure's multiple of a year's food in hours of this world's opening pay", () => {
    const rows = line as Record<string, { value: number }>;
    const food =
      basket.categories.food.annualPriceUnitsBySize["1"] *
      rows.povertyPayHoursPerPricePoint!.value *
      worldOpeningScale(seed, startedAt).hourlyEarnings;
    expect(povertyThresholdMinor(world, 1, 0, 40)).toBe(
      Math.round(rows.povertyFoodMultiple!.value * food * 100),
    );
  });
  it("rises with the household's size, eases for children and for an older householder", () => {
    const bySize = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((size) =>
      povertyThresholdMinor(world, size, 0, 40),
    );
    for (let i = 1; i < bySize.length; i += 1)
      expect(bySize[i], `size ${i + 1} against ${i}`).toBeGreaterThan(
        bySize[i - 1]!,
      );
    // Nine or more people share the last line.
    expect(povertyThresholdMinor(world, 12, 0, 40)).toBe(bySize[8]);
    expect(povertyThresholdMinor(world, 4, 2, 40)).toBeLessThan(bySize[3]!);
    expect(povertyThresholdMinor(world, 1, 0, 70)).toBeLessThan(bySize[0]!);
    expect(povertyThresholdMinor(world, 2, 0, 70)).toBeLessThan(bySize[1]!);
    // A larger household has no separate older line.
    expect(povertyThresholdMinor(world, 3, 0, 70)).toBe(bySize[2]);
    // It moves with this world's prices since the opening (each line is rounded once).
    expect(
      Math.abs(
        povertyThresholdMinor(world, 3, 1, 40, 1.1) -
          povertyThresholdMinor(world, 3, 1, 40) * 1.1,
      ),
    ).toBeLessThanOrEqual(1);
  });
  it("differs between two worlds by their own pay", () => {
    // Another world nobody chose whose century ended at another pay level.
    let other = `${seed}-other`;
    for (
      let draw = 0;
      draw < 20 &&
      worldOpeningScale(other, startedAt).hourlyEarnings ===
        worldOpeningScale(seed, startedAt).hourlyEarnings;
      draw += 1
    )
      other = `${seed}-other-${draw}`;
    const a = worldOpeningScale(seed, startedAt).hourlyEarnings;
    const b = worldOpeningScale(other, startedAt).hourlyEarnings;
    expect(b, `${seed} and ${other} opened at the same pay`).not.toBe(a);
    for (const [size, kids, eldest] of [
      [1, 0, 40],
      [2, 0, 70],
      [4, 2, 40],
    ] as const) {
      const here = povertyThresholdMinor(world, size, kids, eldest);
      const there = povertyThresholdMinor(
        { seed: other, startedAt },
        size,
        kids,
        eldest,
      );
      expect(there > here, `${size} people, ${kids} children`).toBe(b > a);
      expect(there / here).toBeCloseTo(b / a, 4);
    }
    // The means tests' line is the same line, read from the members' ages.
    const ages = [44, 41, 9, 6];
    const mine = povertyLineDollars(world, ages);
    expect(mine).toBe(povertyThresholdMinor(world, 4, 2, 44) / 100);
    const theirs = povertyLineDollars({ seed: other, startedAt }, ages);
    expect(theirs > mine, "the means-test line follows the world's pay").toBe(
      b > a,
    );
  });
  it("is the one line the poverty measure and every means test read", () => {
    // The same household, read by the line's ages helper and by its parts.
    for (const ages of [[30], [72], [70, 68], [35, 33, 4], [50, 12, 10, 8, 3]])
      expect(povertyLineDollars(world, ages, 1.05)).toBe(
        povertyThresholdMinor(
          world,
          ages.length,
          ages.filter(
            (a) =>
              a <
              (line as Record<string, { value: number }>).povertyAdultAgeFrom!
                .value,
          ).length,
          Math.max(...ages),
          1.05,
        ) / 100,
      );
  });
});

const REDRAWS = 5;

/** Play a drawn town 100 days and find the record the run is about. */
function playTown(drawSeed: string) {
  const place = drawPlace(drawSeed, "web-poverty");
  const opening = gameStartDate();
  const world = buildBenchWorld(drawSeed, opening, {
    twoLevel: true,
    placeKey: place.key,
  });
  advanceCore(world.core, addDays(makeIsoDate(opening), 100));
  // The next monthly record, on the 2nd: the comparison is made on its own day.
  const next =
    addDays(
      makeIsoDate(`${world.core.date.slice(0, "YYYY-MM".length)}-01`),
      32,
    ).slice(0, "YYYY-MM".length) + "-02";
  advanceCore(world.core, makeIsoDate(next));
  const api = coreAPI(world.core);
  // The monthly record, and the web row reading it.
  const metrics = api
    .moduleState(WORLD_METRICS_MODULE_ID)
    .table("months")
    .rows() as unknown as {
    id: string;
    placeId: string;
    date: string;
    povertyShare?: number;
  }[];
  // The biggest place the web keeps that has a recorded share is the one the run is about.
  const web = api
    .moduleState(OUTCOME_WEB_MODULE_ID)
    .table("months")
    .rows() as unknown as {
    placeId: string;
    date: string;
    values: Record<string, number>;
    engineSources: Record<string, string | null>;
  }[];
  const counted = povertyByPlace(world.core);
  const kept = new Set(web.map((r) => r.placeId));
  const withShare = metrics.filter(
    (r) => r.povertyShare !== undefined && kept.has(r.placeId),
  );
  const biggest = [...new Set(withShare.map((r) => r.placeId))].sort(
    (a, b) => counted.get(b)!.people - counted.get(a)!.people,
  )[0]!;
  const record = withShare
    .filter((r) => r.placeId === biggest)
    .sort((a, b) => b.date.localeCompare(a.date))[0]!;
  return { world, record, web, place };
}

describe(`poverty from incomes (${firstPlace.name}, seed ${seed})`, () => {
  it("is the engine's record, spreads by household and moves with pay", () => {
    // Links into poverty are the engine's, not the web's: none runs. Each is
    // carried by the engine that moves incomes or, where no engine does yet,
    // waits on one (licensing-reform-to-poverty, on its open stopgap).
    const into = WEB_LINKS.filter((l) => l.to === "household.poverty-pct");
    expect(into.length).toBeGreaterThanOrEqual(14);
    for (const link of into) {
      const c = linkCoverage(link);
      expect(c.wired, link.key).toBe(false);
      if (link.carriedBy)
        expect("carriedBy" in c && c.carriedBy, link.key).toBe(link.carriedBy);
      // It waits on an engine reading its cause, not on the poverty measure,
      // which the engine already records.
      else {
        expect(c.waitingOn, link.key).toContain(engineReadWanted(link));
        expect(c.waitingOn, link.key).not.toContain("household.poverty-pct");
      }
    }
    expect(into.filter((l) => !l.carriedBy).map((l) => l.key)).toEqual([
      "licensing-reform-to-poverty",
    ]);
    expect(WIRED_INTO.get("household.poverty-pct")).toBeUndefined();

    // A town needs both poor and non-poor households to show the spread; a
    // town of a few full households can have none below the line. Redraw a
    // bounded number of times, and fail by name when no draw has both.
    const tried: string[] = [];
    let found: ReturnType<typeof playTown> | null = null;
    for (let draw = 0; draw < REDRAWS && !found; draw += 1) {
      const town = playTown(draw ? `${seed}-${draw}` : seed);
      const share = town.record.povertyShare!;
      if (share > 0 && share < 1) found = town;
      else tried.push(`${town.place.name}, ${town.place.state}: ${share}`);
    }
    if (!found)
      throw new Error(
        `no drawn town in ${REDRAWS} draws has both poor and non-poor households (${tried.join("; ")})`,
      );
    const { world, record, web, place } = found;
    expect(record.povertyShare!).toBeGreaterThan(0);
    expect(record.povertyShare!).toBeLessThan(1);
    // The web's latest row for the place stands on the engine's record.
    const row = web
      .filter((r) => r.placeId === record.placeId)
      .sort((a, b) => b.date.localeCompare(a.date))[0]!;
    expect(row.engineSources["household.poverty-pct"]).toMatch(/^metrics:/);
    expect(row.values["household.poverty-pct"]).toBeGreaterThan(0);

    // Person by person: it varies by household kind and income fifth.
    const households = householdPoverty(world.core).filter(
      (h) => h.placeId === record.placeId,
    );
    const byKind = new Map<string, { people: number; poor: number }>();
    const byFifth = new Map<number, { people: number; poor: number }>();
    for (const h of households) {
      const people = h.size * h.weight;
      for (const [map, key] of [
        [byKind, h.kind],
        [byFifth, incomeBandOf(h.incomeMinor)],
      ] as const) {
        const at = (map as Map<unknown, { people: number; poor: number }>).get(
          key,
        ) ?? { people: 0, poor: 0 };
        at.people += people;
        if (h.poor) at.poor += people;
        (map as Map<unknown, typeof at>).set(key, at);
      }
    }
    const share = (m: Map<unknown, { people: number; poor: number }>) =>
      [...m].map(([k, v]) => `${String(k)} ${(v.poor / v.people).toFixed(3)}`);
    console.log(
      `poverty: ${place.name}, seed ${seed}: record ${record.id} share ${record.povertyShare!.toFixed(4)}; web ${row.values["household.poverty-pct"]!.toFixed(2)}%; by kind ${share(byKind).join(", ")}; by fifth ${share(byFifth).join(", ")}`,
    );
    const kindShares = [...byKind.values()].map((v) => v.poor / v.people);
    expect(Math.max(...kindShares)).toBeGreaterThan(Math.min(...kindShares));
    // The record is the engine's share on the day it was taken, which is today.
    expect(record.date).toBe(world.core.date);
    const poor = povertyByPlace(world.core).get(record.placeId)!;
    expect(poor.poor / poor.people).toBeCloseTo(record.povertyShare!, 1);

    // The measure reads incomes: halving every pay never lowers poverty, and
    // it rises before the pay is gone. A small town's earners can sit well
    // above the line, so one halving need not cross it.
    const before = poor.poor / poor.people;
    const rt = residentsRuntime(world.core);
    let last = before;
    for (let halving = 0; halving < 10 && last <= before; halving += 1) {
      for (const job of world.core.jobs.values())
        job.wageDailyMinor = Math.round(job.wageDailyMinor / 2);
      for (const h of rt?.store.liveHouseholds() ?? []) {
        h.wagesMinorYear = Math.round(h.wagesMinorYear / 2);
        h.unplacedWorkers = 0;
      }
      const half = povertyByPlace(world.core).get(record.placeId)!;
      expect(half.poor / half.people).toBeGreaterThanOrEqual(last);
      last = half.poor / half.people;
    }
    expect(last).toBeGreaterThan(before);
  }, 600_000);
});

/**
 * Unemployment compensation is money income in the Census official measure,
 * so a household reads its open claims as income: the weekly benefit times the
 * weeks left on the claim, at most 52, by one rule for named and counted
 * households (the household record's weight multiplies the count).
 */
describe(`unemployment compensation is income (seed ${seed})`, () => {
  it("reads a claim's benefit as a household's income, and the poverty count moves when the claim ends", () => {
    const tried: string[] = [];
    for (let draw = 0; draw < REDRAWS; draw += 1) {
      const place = drawPlace(`${seed}-claims-${draw}`, "web-poverty-claims");
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const core = world.core;
      const api = coreAPI(core);
      const where = `${place.name} (${place.key}), seed ${seed}-claims-${draw}`;
      const claims = api.moduleState("jobs").table("claims");
      const read = (householdId: string) =>
        householdPoverty(core).find((h) => h.householdId === householdId)!;
      const yearly = (c: ClaimRow) => c.weeklyMinor * Math.min(52, c.weeksLeft);
      const end = (c: ClaimRow) =>
        claims.put({
          ...c,
          open: false,
          endedAt: core.date,
          endReason: "hired",
        });
      const file = (jobs: readonly JobInput[]) => {
        for (const job of jobs) {
          const claim = fileClaim(api, claims, job, "poverty-test", 52);
          if (claim) return { job, claim };
        }
        return undefined;
      };

      // Named: a person living alone loses a job; the claim is the household's only income.
      const town = lawChain(api).townPlaceId;
      const alone = [...core.jobs.values()].filter(
        (j) =>
          j.endsAt === undefined &&
          core.people.get(j.personId)?.placeId === town &&
          core.households.get(core.people.get(j.personId)?.householdId ?? "")
            ?.memberIds.length === 1,
      );
      const named = file(alone);
      // Counted: a counted worker files; the household reads the same benefit.
      const rt = residentsRuntime(core);
      const countedJobs = [...(rt?.jobs.values() ?? [])].filter(
        (j) => !core.jobs.has(j.id) && j.endsAt === undefined,
      );
      const counted = file(countedJobs);
      if (!named || !counted || !rt) {
        tried.push(`${where}: no lone worker and counted worker able to claim`);
        continue;
      }

      // Named tier.
      const household = core.people.get(named.job.personId)!.householdId;
      api.endJob(named.job.id, "test:poverty-claim");
      const withClaim = read(household);
      expect(withClaim.incomeMinor, `${where}: ${named.claim.id}`).toBe(
        yearly(named.claim),
      );
      // The benefit lifts the household over its line, so the count of the poor moves with the claim.
      const lift = Math.ceil(
        (withClaim.thresholdMinor + 1) / Math.min(52, named.claim.weeksLeft),
      );
      claims.put({ ...named.claim, weeklyMinor: lift });
      const lifted = read(household);
      expect(lifted.poor, `${where}: ${named.claim.id} at ${lift} a week`).toBe(
        false,
      );
      const place0 = povertyByPlace(core).get(lifted.placeId)!;
      end({ ...named.claim, weeklyMinor: lift });
      const ended = read(household);
      expect(ended.incomeMinor, where).toBe(0);
      expect(ended.poor, where).toBe(true);
      expect(povertyByPlace(core).get(lifted.placeId)!.poor, where).toBe(
        place0.poor + lifted.size * lifted.weight,
      );

      // Counted tier: one rule, the claim adds exactly its benefit to the counted household.
      const m = rt.store.countedMember(counted.job.personId)!;
      const countedHousehold = rt.store.households[rt.store.household[m]!]!.id;
      const after = read(countedHousehold);
      end(counted.claim);
      const before = read(countedHousehold);
      expect(
        after.incomeMinor - before.incomeMinor,
        `${where}: ${counted.claim.id}`,
      ).toBe(yearly(counted.claim));
      expect(after.weight, where).toBe(before.weight);
      console.info(
        `unemployment claims as income (${where}): ${named.claim.id} reads ${withClaim.incomeMinor} for ${household}; counted ${counted.claim.id} adds ${yearly(counted.claim)} to ${countedHousehold}`,
      );
      return;
    }
    throw new Error(
      `no draw had a lone worker and a counted worker able to claim: ${tried.join("; ")}`,
    );
  }, 1_800_000);
});
