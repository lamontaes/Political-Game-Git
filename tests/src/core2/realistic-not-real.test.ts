/**
 * The zero-real-data guard (owner, Oct 27: "REALISTIC NOT REAL... IT GOES FOR
 * EVERY STATISTIC UNLESS IT IS IN LAW"). One place drawn from all 56, two
 * played worlds from two seeds. Every audited statistic that has been fixed
 * must differ between the two worlds and from its published row. The audit is
 * docs/reports/real-statistics-in-play-2026-10-27.md; a statistic still copied
 * is listed in NOT_YET with the pool item that fixes it, and the list only
 * shrinks: a fix moves its row into the checks below.
 */
import { worldOffsetUnit } from "../../../src/core2/world-draw";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { historyMonths, type MacroMonth } from "../../../src/core2/macro-model";
import publishedMacroMonths from "../../../data/research/macro/series/monthly.json" with { type: "json" };
import { MACRO_MODULE_ID } from "../../../src/core2/modules/macro";
import {
  placeReferencePopulation,
  publishedPlaceReferencePopulation,
} from "../../../src/core2/gov-rules/place-population";
import { CREDIT_MODULE_ID } from "../../../src/core2/modules/credit";
import { worldGoods } from "../../../src/core2/modules/place-prices";
import goodsData from "../../../src/core2/data/prices/goods.json" with { type: "json" };
import {
  medianTransactionBalance,
  publishedTransactionBalance,
} from "../../../src/core2/starting-cash";
import {
  publishedMonthlyHouseholdLivingCosts,
  worldMonthlyHouseholdLivingCosts,
} from "../../../src/core2/reference/living-costs-data";
import { worldBenefitMonthlyMinor } from "../../../src/core2/opening-income";
import {
  privateShareOf,
  publishedPrivateShareOf,
  worldPrivateTuitionAnnualUsd,
} from "../../../src/core2/opening-private-tuition";
import {
  debtBalanceMinor,
  debtBorrowedMinor,
  federalDebtOf,
} from "../../../src/core2/budgets-treasury";
import debtData from "../../../src/core2/data/budgets/federal-debt.json" with { type: "json" };
import federalBudget from "../../../data/research/money/federal-budget-fy2025.json" with { type: "json" };
import {
  publishedStateStake,
  stateStake,
} from "../../../src/core2/budget-stakes";
import { serviceChargeShares } from "../../../src/core2/budgets-service-charges";
import { lawChain } from "../../../src/core2/modules/laws";
import { partyName } from "../../../src/core2/appointments";
import { allOfficials } from "../../../src/core2/modules/officials";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import { centuryRecordVotes } from "../../../src/core2/modules/elections";
import { REGIONAL_MODULE_ID } from "../../../src/core2/modules/regional";
import { type RegionMonth } from "../../../src/core2/regional-model";
import {
  CONDITION_PACK,
  conditionPrevalence,
} from "../../../src/core2/condition-pack";
import { coreAPI } from "../../../src/core2/state";
import { seasonalStaffing } from "../../../src/core2/modules/jobs";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import seasonal from "../../../src/core2/data/jobs/seasonal.json" with { type: "json" };
import {
  DEFAULT_RESIDENT_EMPLOYMENT,
  publishedResidentEmploymentRate,
  type OpeningEmploymentAllocation,
} from "../../../src/core2/opening-employment";
import { parameter } from "../../../src/core2/parameters";
import {
  corePlaceByKey,
  searchCorePlaces,
} from "../../../src/core2/place-lookup";
import PLACE_EARNINGS from "../../../src/core2/data/place-earnings-2024.json" with { type: "json" };
import {
  placeEarningsOf,
  publishedPlaceEarnings,
} from "../../../src/core2/residents";
import { TOWN_JOB_SOC } from "../../../src/core2/reference/town-job-soc";
import {
  publishedTownWorkplaceWeights,
  townWorkplaceWeights,
} from "../../../src/core2/town-employment-mix";
import {
  nationalMedianAnnualWage,
  townJobRate,
  townPayAreas,
  townPayPercentile,
} from "../../../src/core2/town-pay";
import {
  publishedHudRentRowFor,
  publishedHudStateRentRow,
  hudRentRowFor,
  hudStateRentRow,
} from "../../../src/core2/hud-rents";
import {
  permitRates,
  publishedPermitRates,
} from "../../../src/core2/housing-construction";
import {
  publishedShelterRateFor,
  shelterRateFor,
} from "../../../src/core2/housing-homeless";
import { pastPriceRatio } from "../../../src/core2/housing-price-path";
import { housingMacroParameter } from "../../../src/core2/modules/housing";
import { publishedHomePriceRatio } from "../../../scripts/research/home-price-fit";
import {
  worldRateFactor,
  type BaseRateTable,
} from "../../../src/core2/world-base-rates";
import {
  DEFAULT_BUSINESS_BOOKS_DATA,
  publishedBookRatio,
  worldBookRatio,
  type BookRatio,
} from "../../../src/core2/business-books";
import unitPriceData from "../../../data/research/campaign-reality/campaign-unit-prices.json" with { type: "json" };
import newsData from "../../../data/research/press/local-news-2026.json" with { type: "json" };
import {
  publishedUnionRatePct,
  worldUnionRatePct,
} from "../../../src/core2/union-rate";
import {
  outsideOwnedShare,
  publishedOutsideOwnedShare,
  publishedStateExitShare,
  stateExitShare,
} from "../../../src/core2/modules/business";
import {
  CAMPAIGNS_MODULE_ID,
  publishedUnitPrice,
  unitPrice,
} from "../../../src/core2/modules/campaigns";
import {
  publishedOutletLevels,
  worldOutletCounts,
  type PlaceNews,
} from "../../../src/core2/modules/press";
import { schoolsAttended } from "../../../src/core2/past";
import { NEWS_MODULE_ID } from "../../../src/core2/modules/news";
import {
  publishedSupportShare,
  supportShare,
} from "../../../src/core2/campaign-views";
import supportData from "../../../data/research/campaigns/policy-support-2026.json" with { type: "json" };
import electoralCorpus from "../../../data/source/electoral-calibration-2024/corpus.json" with { type: "json" };
import {
  citizenShareOf,
  publishedCitizenShareOf,
  stateRightShare,
  stateTwoPartyVotes,
} from "../../../src/core2/electorate-places";
import { contestedStates2024 } from "../../../src/core2/officials-president";
import { worldRoster } from "../../../src/core2/modules/elections";
import partyCountsData from "../../../data/research/offices/legislature-party-counts-2026.json" with { type: "json" };
import type { CoreState } from "../../../src/core2/types";

/** Audit rows still copied, by the pool item that fixes each. */
export const NOT_YET: Readonly<Record<string, readonly number[]>> = {
  "world-disasters-from-conditions": [41],
};
// Drawn, each with its own two-world test: row 6 in housing-world.test.ts,
// rows 39 and 40 in outcome-bases-world.test.ts, row 50 in
// budgets-world.test.ts; rows 51 and 52 below.

/** The census's district code for a non-voting delegate's seat. */
const DELEGATE_DISTRICT = 98;

const seed = process.env.REALISTIC_SEED ?? randomBytes(8).toString("hex");
/**
 * The most of a world's past races of a thousand votes or more whose count
 * may equal another world's by chance (row 44), rounded up per world, so one
 * chance repeat passes and a pattern of repeats fails. Measured Nov 12, 2026
 * over ten draws (Fairacres NM, Gibsonburg OH, Dover NH, Boyce LA, Bend OR,
 * Bangor MI, Thomasville AL, Alega AS, North Falmouth MA, Westminster CO):
 * 0 of 87 large races shared a count; this is the 95% upper limit for 0 of
 * 87 (3 of 87). By arithmetic a band of 1.36% to 4% either side holds about
 * 0.053 of a race's votes in whole counts, so a 6,845-vote race repeats about
 * once in 360 pairs of worlds.
 */
const SAME_COUNT_SHARE = 3 / 87;

/**
 * Row 44's per-race check: each race must carry its source count as a
 * positive whole number, and the world's count must not be it. A race with
 * no source count, or one that is not a whole positive count, is named, never
 * passed (a missing field read as a number is NaN, which no count equals).
 */
function sourceCountProblems(
  ids: readonly string[],
  totals: ReadonlyMap<string, number>,
  sources: ReadonlyMap<string, string | undefined>,
  /**
   * The races the century counted (owner, Nov 17, 2026: history is simulated from 1925): each
   * one's century record and that record's count. Such a race cites its record and prints that
   * record's count; it stands on no published count (CTO line 6935893727 on #9747).
   */
  century: ReadonlyMap<
    string,
    { readonly recordId: string; readonly count: number | undefined }
  > = new Map(),
): string[] {
  const problems: string[] = [];
  for (const id of ids) {
    const counted = century.get(id);
    if (counted) {
      if (counted.count === undefined)
        problems.push(
          `${id}: cites ${counted.recordId}, which the century does not hold`,
        );
      else if (totals.get(id) !== counted.count)
        problems.push(
          `${id}: prints ${String(totals.get(id))}, not its century record's count ${counted.count}`,
        );
      continue;
    }
    const raw = sources.get(id);
    const source = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
    if (!Number.isInteger(source) || source <= 0)
      problems.push(`${id}: source count ${String(raw)} is not a whole count`);
    else if (totals.get(id) === source)
      problems.push(`${id}: prints its source count ${source}`);
  }
  return problems;
}

// The controls for row 44's guard, with no world: a missing or malformed
// source count is refused, and so is a count equal to its source (the
// merger's reproduction on #8884: Carolina, Rhode Island's 6,845).
it("row 44's source-count guard refuses a missing source and a printed one", () => {
  const id = "prior-election:seat:US-RI:lower:039:0:2024-11-05";
  const totals = new Map([[id, 6845]]);
  expect(sourceCountProblems([id], totals, new Map())).toEqual([
    `${id}: source count undefined is not a whole count`,
  ]);
  expect(
    sourceCountProblems([id], totals, new Map([[id, "NaN"]])),
  ).toHaveLength(1);
  expect(
    sourceCountProblems([id], totals, new Map([[id, "6845.5"]])),
  ).toHaveLength(1);
  expect(sourceCountProblems([id], totals, new Map([[id, "0"]]))).toHaveLength(
    1,
  );
  expect(sourceCountProblems([id], totals, new Map([[id, "6845"]]))).toEqual([
    `${id}: prints its source count 6845`,
  ]);
  expect(
    sourceCountProblems([id], new Map([[id, 6731]]), new Map([[id, "6845"]])),
  ).toEqual([]);
  // A race the century counted: its count must be its century record's, and the record must exist.
  const race = "prior-election:seat:US:president:2024-11-05";
  const record = "century:presidential:2024";
  const century = (count: number | undefined) =>
    new Map([[race, { recordId: record, count }]]);
  expect(
    sourceCountProblems(
      [race],
      new Map([[race, 151_000_000]]),
      new Map(),
      century(151_000_000),
    ),
  ).toEqual([]);
  expect(
    sourceCountProblems(
      [race],
      new Map([[race, 150_999_999]]),
      new Map(),
      century(151_000_000),
    ),
  ).toEqual([
    `${race}: prints 150999999, not its century record's count 151000000`,
  ]);
  expect(
    sourceCountProblems(
      [race],
      new Map([[race, 151_000_000]]),
      new Map(),
      century(undefined),
    ),
  ).toEqual([`${race}: cites ${record}, which the century does not hold`]);
});
// A town whose adults all live in group quarters has no one to play: a new game
// passes over it, so this test does too, and says which places it passed over.
let place = drawPlace(seed, "realistic-not-real");
let where = `${place.name} (${place.key}), seed ${seed}`;

function world(worldSeed: string): CoreState {
  setBookkeeping(false);
  const { core } = buildBenchWorld(worldSeed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  // The macro and regional engines record their opening on the first day.
  advanceCore(core, addDays(makeIsoDate(core.date), 2));
  return core;
}

const MACRO_FIGURES = [
  "unemploymentPct",
  "inflationPct",
  "payrollJobsThousands",
  "hourlyEarnings",
  "realOutput",
  "policyRatePct",
  "treasury10Pct",
  "mortgage30Pct",
] as const;
const REGION_FIGURES = [
  "unemploymentPct",
  "jobsThousands",
  "hourlyEarnings",
  "priceLevelPct",
] as const;

const passedOver: string[] = [];
let firstWorld: CoreState | undefined;
for (let draw = 0; draw < 8 && !firstWorld; draw += 1) {
  place = drawPlace(draw ? `${seed}:${draw}` : seed, "realistic-not-real");
  where = `${place.name} (${place.key}), seed ${seed}${draw ? `:${draw}` : ""}`;
  try {
    firstWorld = world(`${seed}:a`);
  } catch (error) {
    if (!(error instanceof NoPlayerHereError)) throw error;
    passedOver.push(where);
  }
}
if (!firstWorld)
  throw new Error(`No drawn place had a player: ${passedOver.join("; ")}`);
if (passedOver.length)
  process.stdout.write(`passed over ${passedOver.join("; ")}\n`);

describe(`no fixed statistic opens on its published value (${where})`, () => {
  const a = firstWorld!,
    b = world(`${seed}:b`);
  const p = (key: string) => coreAPI(a).parameter(key);
  const rows = <T>(core: CoreState, module: string, name: string) =>
    coreAPI(core).moduleState(module).table(name).rows() as unknown as T[];

  it("the national economy's opening month (audit rows 1 and 2)", () => {
    // The world's own opening month, the last of its century; the published
    // month it stands beside is the agencies' for that month (or their last).
    const opening = historyMonths(a.startedAt, a.seed, p).at(-1)!.month;
    const published = publishedMacroMonths as unknown as (Partial<
      Record<(typeof MACRO_FIGURES)[number], number>
    > & { month: string })[];
    const real =
      published.find((row) => row.month === opening) ?? published.at(-1)!;
    const at = (core: CoreState) =>
      rows<MacroMonth>(core, MACRO_MODULE_ID, "months").find(
        (row) => row.month === opening,
      )!;
    const ma = at(a),
      mb = at(b);
    expect(ma, `${where}: macro-month:${opening}`).toBeDefined();
    for (const key of MACRO_FIGURES) {
      if (real[key] !== undefined)
        expect(ma[key], `${where} ${ma.id} ${key}`).not.toBe(real[key]);
      if (key !== "policyRatePct")
        expect(ma[key], `${where} ${ma.id} ${key}`).not.toBe(mb[key]);
    }
    // The central bank moves its rate in quarter-point steps, so two worlds can
    // stand on the same step in one month; their rate paths still differ.
    const path = (core: CoreState) =>
      historyMonths(core.startedAt, core.seed, p).map(
        (row) => row.policyRatePct,
      );
    expect(path(a), `${where} policyRatePct path`).not.toEqual(path(b));
  });

  it("every state's and metro's opening month (audit row 3)", () => {
    // Made from each world's own national month (regional-model.ts), so no
    // published regional month is read; the two worlds open apart.
    const month = historyMonths(a.startedAt, a.seed, p).at(-1)!.month;
    const of = (core: CoreState) =>
      new Map(
        rows<RegionMonth>(core, REGIONAL_MODULE_ID, "months")
          .filter((row) => row.month === month)
          .map((row) => [row.id, row]),
      );
    const ra = of(a),
      rb = of(b);
    expect(ra.size, where).toBeGreaterThan(0);
    expect(rb.size, where).toBe(ra.size);
    for (const [id, row] of ra)
      for (const key of REGION_FIGURES)
        expect(row[key], `${where} ${id} ${key}`).not.toBe(rb.get(id)![key]);
  });

  it("every sitting holder's winning share (audit row 46)", () => {
    // One share per race: a President and Vice President elected on one ticket won one race
    // (amend. XII), so the ticket counts once, by the President's term (CTO line 6935893727 on
    // #9747, Nov 17, 2026: "one share per race, so a President and Vice President on one ticket
    // count as one race").
    const shares = (core: CoreState) =>
      new Map(
        rows<{ id: string; seatId: string; elected?: { share: number } }>(
          core,
          OFFICES_MODULE_ID,
          "terms",
        ).flatMap((t) =>
          t.elected && t.seatId !== "seat:US:vice-president"
            ? [[t.id, t.elected.share] as const]
            : [],
        ),
      );
    const sa = shares(a),
      sb = shares(b);
    expect(sa.size, where).toBeGreaterThan(1);
    // One figure per office kind was the copy; a drawn share is its own.
    expect(new Set(sa.values()).size, where).toBe(sa.size);
    for (const [id, share] of sa)
      if (sb.has(id)) expect(share, `${where} ${id}`).not.toBe(sb.get(id));
  });

  it("house prices, the old core's county home value, HUD rents, shelter beds and permits (audit rows 5, 7, 8, 9)", () => {
    const differs = (
      what: string,
      mine: number,
      real: number,
      other: number,
    ) => {
      expect(mine, `${where} ${what}: published`).not.toBe(real);
      expect(mine, `${where} ${what}: other world`).not.toBe(other);
    };
    const usps = place.state.slice(3);
    const jurisdiction = corePlaceByKey(place.key)!.context.jurisdiction.id;
    // Row 5: how far a home's price moved from the ACS value date to the
    // start: this world's own price level (the housing engine's step on its
    // own past pay and rates), not the published index, and not another
    // world's.
    const p = housingMacroParameter;
    for (const from of ["2015-07-01", "2022-07-01"])
      differs(
        `home price ratio since ${from}`,
        pastPriceRatio({ startedAt: a.date, seed: a.seed }, from, a.date, p),
        publishedHomePriceRatio(usps, from, a.date),
        pastPriceRatio({ startedAt: a.date, seed: b.seed }, from, a.date, p),
      );
    // Row 7, the old core's county median home value, is checked beside its
    // reader (the old engine's county-home-value-world.test.ts): nothing here
    // imports the old core.
    // Row 8: HUD fair market rents and the very low income limit, the place's
    // area (the state's average where HUD has none) at every bedroom count.
    const rows = (
      read: (s?: string) => ReturnType<typeof hudStateRentRow> | null,
    ) => ({
      mine: read(a.seed)!,
      real: read()!,
      other: read(b.seed)!,
    });
    const area = rows((s) =>
      s === undefined
        ? (publishedHudRentRowFor(jurisdiction) ??
          publishedHudStateRentRow(place.state))
        : (hudRentRowFor(jurisdiction, s) ?? hudStateRentRow(place.state, s)),
    );
    // One factor moves an area's whole row and each cell is rounded to the
    // dollar, so two worlds with close factors can share a cell (Cataula,
    // Georgia, seed 80e1c5b9f2b35bea: a $924 studio in both). Each cell is
    // off the published one (the floor share guarantees it); the worlds'
    // rows, income limits included, differ as a whole.
    area.mine.rents.forEach((rent, bedrooms) =>
      expect(
        rent,
        `${where} HUD rent, ${bedrooms} bedrooms (${area.mine.area}): published`,
      ).not.toBe(area.real.rents[bedrooms]!),
    );
    const whole = (row: typeof area.mine) =>
      JSON.stringify([row.rents, row.veryLow4, row.low4]);
    expect(
      whole(area.mine),
      `${where} HUD row (${area.mine.area}): other world`,
    ).not.toBe(whole(area.other));
    // Row 9: shelter beds and permits per the state's people.
    differs(
      `shelter beds per 10,000 in ${usps}`,
      shelterRateFor(usps, a.seed),
      publishedShelterRateFor(usps),
      shelterRateFor(usps, b.seed),
    );
    for (const kind of ["singlePerThousand", "multiPerThousand"] as const)
      differs(
        `permits ${kind} in ${usps}`,
        permitRates(usps, a.seed)[kind],
        publishedPermitRates(usps)[kind],
        permitRates(usps, b.seed)[kind],
      );
  });

  it("seasonal staffing, employment rates, pay, sector mix and place earnings (audit rows 4, 10, 11, 12, 13)", () => {
    const differs = (
      what: string,
      mine: number,
      real: number,
      other: number,
    ) => {
      expect(mine, `${where} ${what}: published`).not.toBe(real);
      expect(mine, `${where} ${what}: other world`).not.toBe(other);
    };
    // Row 4: each industry's season (the age bands' unemployment ratios are gone: the opening's jobless come from the people's own entry choice).
    for (const kind of Object.keys(seasonal.kinds)) {
      const at = (s?: string) =>
        seasonalStaffing(kind, "2027-07-15", "2027-01-15", s);
      differs(`season of ${kind}`, at(a.seed), at(), at(b.seed));
    }
    // Row 10: every age band's employed share, read from the opening's receipt.
    const bands = (core: CoreState) =>
      new Map(
        (
          JSON.parse(
            core.placeMetadata!.openingEmploymentReceipt!,
          ) as OpeningEmploymentAllocation["receipt"]
        ).ageTargets.map((row) => [row.key, row]),
      );
    const rowsA = bands(a),
      rowsB = bands(b);
    expect(rowsA.size, where).toBeGreaterThan(0);
    for (const [key, row] of rowsA) {
      const [county, ageId] = key.split(":") as [string, string];
      const def = [
        ...DEFAULT_RESIDENT_EMPLOYMENT.countyAgeRows,
        ...DEFAULT_RESIDENT_EMPLOYMENT.nationalAgeRows,
      ].find((r) => r.id === ageId)!;
      const real = publishedResidentEmploymentRate(
        parameter(def.minimumAgeParameter),
        county === "missing-county" ? undefined : county,
      )!;
      differs(
        `employed share ${key}`,
        row.rate,
        real.rate,
        rowsB.get(key)?.rate ?? NaN,
      );
    }
    // Row 11: pay for every occupation in the place, and the tenure rule.
    const jurisdiction = corePlaceByKey(place.key)!.context.jurisdiction.id;
    const localA: number[] = [],
      localB: number[] = [];
    for (const occupation of Object.keys(TOWN_JOB_SOC)) {
      const national = nationalMedianAnnualWage(occupation);
      if (national !== null)
        differs(
          `national pay ${occupation}`,
          nationalMedianAnnualWage(occupation, a.seed)!,
          national,
          nationalMedianAnnualWage(occupation, b.seed)!,
        );
      const local = (s?: string) =>
        townJobRate(occupation, jurisdiction, 50, 0, s)?.hourlyMinor;
      if (local() !== undefined) {
        expect(
          local(a.seed),
          `${where} local pay ${occupation}: published`,
        ).not.toBe(local());
        localA.push(local(a.seed)!);
        localB.push(local(b.seed)!);
      }
    }
    // An hourly rate rounds to the cent, so two worlds can share one
    // occupation's rate (Southgate, Michigan, seed 724f31c69c6190c5: a hotel
    // clerk at $17.18 in both); the worlds' local pay differs as a whole. A
    // territory outside the BLS wage areas has no local rate for any
    // occupation, so its row is empty in both worlds for a data reason and
    // its jobs read the national pay checked above (Leusoali'i, American
    // Samoa, seed 1564c1a4803378be).
    if (localA.length === 0)
      expect(
        townPayAreas(jurisdiction),
        `${where} local pay: empty with a wage area`,
      ).toEqual([]);
    else
      expect(localA.join(), `${where} local pay: other world`).not.toBe(
        localB.join(),
      );
    for (const years of [0, 5, 20])
      differs(
        `pay percentile at ${years} years`,
        townPayPercentile(years, a.seed),
        townPayPercentile(years),
        townPayPercentile(years, b.seed),
      );
    // Row 12: the weight of every workplace kind the town's mix puts jobs in.
    const real = publishedTownWorkplaceWeights(jurisdiction);
    const wa = townWorkplaceWeights(jurisdiction, a.seed),
      wb = townWorkplaceWeights(jurisdiction, b.seed);
    for (const [kind, weight] of real)
      if (weight > 0)
        differs(
          `workplace weight ${kind}`,
          wa.get(kind)!,
          weight,
          wb.get(kind)!,
        );
    // Row 13: median earnings of every place with a published figure.
    for (const key of Object.keys(PLACE_EARNINGS.byPlace))
      differs(
        `place earnings ${key}`,
        placeEarningsOf(key, a.seed)!,
        publishedPlaceEarnings(key)!,
        placeEarningsOf(key, b.seed)!,
      );
    // The played world reads it: the counted workers the opening left unplaced
    // are paid the place's median earnings as this world draws them. The
    // residents engine re-spreads a flow's workers over the jobless records it
    // finds (modules/residents.ts, unplacedPerWorker), so the pay a worker is
    // checked against the published figure, not to the cent against the draw.
    const earned = publishedPlaceEarnings(place.key);
    const flows = [...(residentsRuntime(a)?.flows.values() ?? [])].filter(
      (flow) =>
        flow.id.startsWith("residents:unplaced-wages:") &&
        (flow.unplacedWorkers ?? 0) > 0,
    );
    if (earned !== undefined)
      for (const flow of flows) {
        const annual =
          (flow.amountMinor * 365) / (14 * (flow.unplacedWorkers ?? 1)) / 100;
        expect(annual, `${where} ${flow.id}`).not.toBeCloseTo(earned, 0);
      }
  });

  it("each world's birth, moving, chronic-condition and college-going tables differ from the published ones and from the other world (audit rows 32 to 36)", () => {
    const tables: BaseRateTable[] = [
      "natality",
      "movers",
      "conditions",
      "collegeEnrollment",
      "collegeCompletion",
    ];
    for (const table of tables) {
      const fa = worldRateFactor(coreAPI(a).state.seed, table);
      const fb = worldRateFactor(coreAPI(b).state.seed, table);
      expect(fa, `${where} ${table}`).not.toBe(1);
      expect(fa, `${where} ${table}`).not.toBe(fb);
    }
    // The chronic-condition rate a person is held to, read through the
    // function play uses, differs per world and from the published share.
    const age = 55;
    for (const condition of CONDITION_PACK.filter(
      (c) => !c.infant && !c.childhood,
    )) {
      const published = conditionPrevalence(condition, age, "equal-mixture");
      if (published === 0 || published >= 1) continue;
      const ra = conditionPrevalence(
        condition,
        age,
        "equal-mixture",
        worldRateFactor(coreAPI(a).state.seed, "conditions"),
      );
      const rb = conditionPrevalence(
        condition,
        age,
        "equal-mixture",
        worldRateFactor(coreAPI(b).state.seed, "conditions"),
      );
      expect(ra, `${where} ${condition.key}`).not.toBe(published);
      expect(ra, `${where} ${condition.key}`).not.toBe(rb);
    }
  });

  it("every play reader of those tables reads the world's factor", () => {
    for (const file of [
      "births-counted.ts",
      // counted-moves.ts reads no ACS mover table since Pins family 29: its
      // rates are the country tier's, its arrivals from abroad the tier's month.
      "modules/health.ts",
      "modules/moves.ts",
      "school-outcomes.ts",
    ])
      expect(
        readFileSync(
          new URL(
            `./${file}`,
            new URL(
              "../../../src/core2/realistic-not-real.test.ts",
              import.meta.url,
            ).href,
          ),
          "utf8",
        ),
        file,
      ).toContain("worldRateFactor(");
  });
  it("household money: opening cash, living costs and goods, Social Security, the town bank, private schools (audit rows 14 to 18)", () => {
    const pay = 60_000;
    const cash = (core: CoreState) => medianTransactionBalance(pay, core.seed);
    expect(cash(a), `${where} row 14`).not.toBe(
      publishedTransactionBalance(pay),
    );
    expect(cash(a), `${where} row 14`).not.toBe(cash(b));
    const region = "national" as const;
    const living = (core: CoreState) =>
      worldMonthlyHouseholdLivingCosts(core.seed, region, 3).monthlyMinor;
    expect(living(a), `${where} row 15`).not.toBe(
      publishedMonthlyHouseholdLivingCosts(region, 3).monthlyMinor,
    );
    expect(living(a), `${where} row 15`).not.toBe(living(b));
    const fuel = (core: CoreState) =>
      worldGoods(core.seed).goods.fuel.ceAnnualMinor;
    expect(fuel(a), `${where} row 15 goods`).not.toBe(
      goodsData.goods.fuel.ceAnnualMinor,
    );
    expect(fuel(a), `${where} row 15 goods`).not.toBe(fuel(b));
    const benefit = (core: CoreState) =>
      worldBenefitMonthlyMinor(190_000, core.seed);
    expect(benefit(a), `${where} row 16`).not.toBe(190_000);
    // Two worlds differ in their draw, not always in the rounded cent: at
    // seed 03071ca4f722a322, Roebling, New Jersey, worlds a and b drew
    // 0.632667 and 0.632696 of the spread, and both round to 180,383. The
    // check reads the draw the benefit is made from.
    expect(
      worldOffsetUnit(a.seed, "world-benefit-level"),
      `${where} row 16`,
    ).not.toBe(worldOffsetUnit(b.seed, "world-benefit-level"));
    const bank = (core: CoreState) =>
      (
        coreAPI(core)
          .moduleState(CREDIT_MODULE_ID)
          .table("banks")
          .get("credit:bank") as { openingEquityMinor: number } | undefined
      )?.openingEquityMinor;
    if (bank(a) !== undefined)
      expect(bank(a), `${where} row 17 credit:bank`).not.toBe(bank(b));
    const key = a.placeMetadata.placeKey;
    const share = (core: CoreState) =>
      privateShareOf(undefined, key, core.seed);
    expect(share(a), `${where} row 18`).not.toBe(
      publishedPrivateShareOf(undefined, key),
    );
    expect(share(a), `${where} row 18`).not.toBe(share(b));
    expect(worldPrivateTuitionAnnualUsd(a.seed), `${where} row 18`).not.toBe(
      worldPrivateTuitionAnnualUsd(b.seed),
    );
    process.stdout.write(
      `MONEY ${where}: cash ${Math.round(cash(a))} against ${Math.round(cash(b))}, bank ${bank(a)} against ${bank(b)}\n`,
    );
  });

  it("the town's population (audit row 28)", () => {
    const town = corePlaceByKey(place.key);
    const geoid = town?.sourceGeoid;
    const real = geoid
      ? publishedPlaceReferencePopulation(geoid)?.value
      : undefined;
    const size = (core: CoreState) =>
      Number(core.placeMetadata.referencePopulation);
    if (real === undefined || !town) return;
    // A place the Census holds as empty stays 0 in every world: there is
    // nothing to spread around zero (worldPopulationOf). Every place with
    // people opens off its published count.
    if (real > 0)
      expect(size(a), `${where} referencePopulation: published`).not.toBe(real);
    expect(size(a), `${where} referencePopulation: the engine's draw`).toBe(
      placeReferencePopulation(geoid!, a.seed)?.value,
    );
    // A count is whole and a small town's spread is a few people, so two
    // worlds can draw one town's count alike (Branchville, Virginia, seed
    // 709839a49d0953f4: 116 in both against 119 published). The world's
    // populations differ as a row: the town with the other places of its
    // state, which the coarse-place engine draws by the same rule.
    const others = [
      ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
        stateJurisdictionKey: town.stateJurisdictionKey,
        scope: "locality",
      }),
    ]
      .filter(
        (p) =>
          p.key !== town.key &&
          p.sourceGeoid &&
          publishedPlaceReferencePopulation(p.sourceGeoid),
      )
      .sort((p, q) => p.key.localeCompare(q.key))
      .slice(0, 12)
      .map((p) => p.sourceGeoid!);
    const row = (core: CoreState) =>
      [
        size(core),
        ...others.map((g) => placeReferencePopulation(g, core.seed)?.value),
      ].join();
    expect(row(a), `${where} populations: other world`).not.toBe(row(b));
    process.stdout.write(
      `POPULATION ${where}: ${size(a)} and ${size(b)} against ${real} published; ${others.length} other places in the row\n`,
    );
  });

  it("business closures and outside ownership, union membership, IRS ratios, local news outlets and campaign prices (audit rows 21, 22, 24, 26, 27)", () => {
    const differs = (
      what: string,
      mine: number,
      real: number,
      other: number,
    ) => {
      expect(mine, `${where} ${what}: published`).not.toBe(real);
      expect(mine, `${where} ${what}: other world`).not.toBe(other);
    };
    const apiA = coreAPI(a),
      apiB = coreAPI(b);
    // Row 21: the share of businesses that close in a year, and of jobs in outside-owned firms.
    differs(
      "exit share",
      stateExitShare(apiA),
      publishedStateExitShare(apiA),
      stateExitShare(apiB),
    );
    differs(
      "outside-owned share",
      outsideOwnedShare(apiA),
      publishedOutsideOwnedShare(apiA),
      outsideOwnedShare(apiB),
    );
    // Row 22: the state's union membership rate.
    const state = a.placeMetadata?.housingState;
    differs(
      "union rate",
      worldUnionRatePct(a.seed, state),
      publishedUnionRatePct(state),
      worldUnionRatePct(b.seed, state),
    );
    // Row 24: margin, payroll share and sales-sensitive cost share of every kind of business.
    const p = housingMacroParameter;
    for (const kind of DEFAULT_BUSINESS_BOOKS_DATA.kinds)
      for (const which of [
        "margin",
        "payrollShare",
        "salesCostShare",
      ] as BookRatio[])
        differs(
          `${kind.id} ${which}`,
          worldBookRatio(a.seed, kind, which, p),
          publishedBookRatio(kind, which, p),
          worldBookRatio(b.seed, kind, which, p),
        );
    // Row 26: outlets of each kind across the states' counts (a town that has the whole state's share).
    const places = Object.values(
      (newsData as unknown as { places: Record<string, PlaceNews> }).places,
    );
    expect(places.length, where).toBeGreaterThan(0);
    // A state's count is whole and most states hold a few stations, so two
    // worlds' totals can coincide (Aunu'u, American Samoa, seed
    // 0099ec5284330be1: 325 television stations in both); each kind's total
    // differs from the published one, and the states' counts differ between
    // worlds as a row.
    for (const kind of ["newspaper", "television", "radio"] as const) {
      const total = (read: (counts: PlaceNews) => number) =>
        places.reduce((sum, counts) => sum + read(counts), 0);
      expect(
        total((c) => worldOutletCounts(a.seed, c, 1)[kind]),
        `${where} ${kind} outlets across states: published`,
      ).not.toBe(total((c) => Math.round(publishedOutletLevels(c, 1)[kind])));
    }
    const outletRow = (seed: string) =>
      places
        .map((c) => {
          const n = worldOutletCounts(seed, c, 1);
          return `${n.newspaper}/${n.television}/${n.radio}`;
        })
        .join();
    expect(outletRow(a.seed), `${where} outlets: other world`).not.toBe(
      outletRow(b.seed),
    );
    // Row 27: every price the market sets; what the Postal Service or a law sets stays as published.
    const marketA: number[] = [],
      marketB: number[] = [];
    for (const [kind, row] of Object.entries(
      (
        unitPriceData as unknown as {
          prices: Record<string, { setByLaw?: boolean }>;
        }
      ).prices,
    ))
      if (row.setByLaw) {
        expect(unitPrice(apiA, kind), `${where} ${kind}`).toBe(
          publishedUnitPrice(kind),
        );
        expect(unitPrice(apiB, kind), `${where} ${kind}`).toBe(
          publishedUnitPrice(kind),
        );
      } else {
        expect(
          unitPrice(apiA, kind),
          `${where} price of ${kind}: published`,
        ).not.toBe(publishedUnitPrice(kind));
        marketA.push(unitPrice(apiA, kind));
        marketB.push(unitPrice(apiB, kind));
      }
    // A price rounds to the cent, so two worlds can share one small price
    // (Branchville, Virginia, seed 709839a49d0953f4: a 16-cent mailer in both
    // against 20 published); the market's prices differ as a whole.
    expect(marketA.length, `${where} market prices`).toBeGreaterThan(0);
    expect(marketA.join(), `${where} market prices: other world`).not.toBe(
      marketB.join(),
    );
  });
  it("the federal debt, its holders, the payees' and charges' mixes and the states' federal stakes (audit rows 51 and 52)", () => {
    // What each holder held at the opening: its balance less what it lent since.
    const debt = (core: CoreState) =>
      new Map(
        federalDebtOf(coreAPI(core)).map((r) => [
          r.id,
          debtBalanceMinor(r) - debtBorrowedMinor(r),
        ]),
      );
    const da = debt(a),
      db = debt(b);
    const held = Math.round(
      federalBudget.debtHeldByPublic[
        debtData.balanceAsOf as keyof typeof federalBudget.debtHeldByPublic
      ]! * 100,
    );
    expect(da.size, where).toBeGreaterThan(1);
    for (const h of debtData.holders) {
      const opening = da.get(h.id)!;
      expect(opening, `${where} federal-debt ${h.id}`).not.toBe(db.get(h.id));
      expect(
        opening,
        `${where} federal-debt ${h.id} against the published share`,
      ).not.toBe(Math.round(held * h.share));
    }
    const total = (m: Map<string, number>) =>
      [...m.values()].reduce((x, y) => x + y, 0);
    expect(total(da), `${where} federal debt`).not.toBe(total(db));
    expect(total(da), `${where} federal debt against the published`).not.toBe(
      held,
    );
    // Each government's charges mix, by service.
    const charges = (core: CoreState) =>
      new Map(
        serviceChargeShares(coreAPI(core)).flatMap((row) =>
          row.services.map((s) => [`${row.id}:${s.service}`, s.share] as const),
        ),
      );
    const ca = charges(a),
      cb = charges(b);
    for (const [id, share] of ca)
      if (cb.has(id)) expect(share, `${where} ${id}`).not.toBe(cb.get(id));
    // The state's stake in each federal line it has one in.
    const stateKey = lawChain(coreAPI(a)).stateKey;
    let stakes = 0;
    for (const line of [
      "nationalDefense",
      "health",
      "socialSecurity",
      "medicare",
      "transportation",
    ]) {
      const q = `budget-line:${line}`;
      const real = publishedStateStake(stateKey, q);
      if (real === 1) continue;
      stakes += 1;
      const sa = stateStake(coreAPI(a), stateKey, q);
      expect(sa, `${where} ${stateKey} ${q}`).not.toBe(real);
      expect(sa, `${where} ${stateKey} ${q}`).not.toBe(
        stateStake(coreAPI(b), stateKey, q),
      );
    }
    process.stdout.write(
      `TREASURY ${where}: ${da.size} debt holders, ${ca.size} charge shares, ${stakes} stakes\n`,
    );
  });

  it("the schools people went to are their world's own (audit row 37)", () => {
    // The real school directory is gone from play: a school a person went to
    // is a school organization of the world, named by its own record.
    for (const core of [a, b]) {
      const named = [...core.people.keys()].flatMap((id) =>
        schoolsAttended(core, id).filter((row) => row.name),
      );
      // A town whose opening holds no school district of its own (its
      // children went to another place's schools, which the world keeps no
      // organization for: the Nov 10 ruling, "the estimate stays as the game's
      // answer") has no school to name, so the claim is shown only where the
      // world holds a district; the place is named when it is passed over.
      const district = [...core.organizations.values()].some(
        (org) => org.classification === "service:school",
      );
      if (!district) {
        process.stdout.write(
          `${where} row 37: no school district organization in this world; ${[...core.people.keys()].flatMap((id) => schoolsAttended(core, id)).length} school years are unnamed by the Nov 10 ruling\n`,
        );
        continue;
      }
      expect(named.length, `${where} row 37: named schools`).toBeGreaterThan(0);
      for (const row of named)
        expect(
          core.organizations.get(row.schoolId)?.name,
          `${where} row 37 ${row.recordId}`,
        ).toBe(row.name);
    }
    const first = [...a.people.keys()]
      .flatMap((id) => schoolsAttended(a, id).filter((row) => row.name))
      .at(0);
    if (first)
      process.stdout.write(
        `SCHOOLS ${where}: ${first.recordId} names ${first.name} (${first.schoolId})\n`,
      );
  });

  it("past races' votes cast and the national polls on policy questions (audit rows 44 and 48)", () => {
    // Row 44: every race before the start both worlds hold, as the paper
    // printed it (the one place the game keeps a past race's votes cast).
    // Each world's count is drawn once around the count it stands on (the
    // recorded total, or the electorate's ballots times turnout), which no
    // world prints as its own (CTO, Nov 12, 2026, on the owner's "realistic,
    // not real"). Two worlds' counts of the same race may land on the same
    // whole number by chance (a band of a few percent around 6,845 votes
    // holds about 360 counts), so across the large races only a small share
    // may coincide: SAME_COUNT_SHARE, measured over ten draws.
    const races = (core: CoreState) =>
      new Map(
        coreAPI(core)
          .moduleState(NEWS_MODULE_ID)
          .table("stories")
          .rows()
          .map((row) => row.facts as Record<string, string>)
          .filter((facts) => facts.recordKind === "election-result")
          .map((facts) => [facts.contestId!, Number(facts.totalVotes)]),
      );
    const sources = (core: CoreState) =>
      new Map(
        coreAPI(core)
          .moduleState(NEWS_MODULE_ID)
          .table("stories")
          .rows()
          .map((row) => row.facts as Record<string, string>)
          .filter((facts) => facts.recordKind === "election-result")
          .map((facts) => [facts.contestId!, facts.sourceVotes]),
      );
    const racesA = races(a),
      racesB = races(b);
    const shared = [...racesA.keys()].filter((id) => racesB.has(id));
    expect(shared.length, `${where} row 44: past races`).toBeGreaterThan(0);
    const large = shared.filter(
      (id) => racesA.get(id)! >= 1000 && racesB.get(id)! >= 1000,
    );
    // A race the century counted cites its century record; its count must be that record's.
    const centuryCounts = (core: CoreState) =>
      new Map(
        coreAPI(core)
          .moduleState(NEWS_MODULE_ID)
          .table("stories")
          .rows()
          .map((row) => row.facts as Record<string, string>)
          .filter(
            (facts) =>
              facts.recordKind === "election-result" && facts.centuryRecordId,
          )
          .map((facts) => [
            facts.contestId!,
            {
              recordId: facts.centuryRecordId!,
              count: centuryRecordVotes(core.seed, facts.centuryRecordId!),
            },
          ]),
      );
    for (const [world, held] of [
      [a, racesA],
      [b, racesB],
    ] as const) {
      expect(
        sourceCountProblems(large, held, sources(world), centuryCounts(world)),
        `${where} row 44: races with no source count or printing it`,
      ).toEqual([]);
    }
    const same = large.filter((id) => racesA.get(id) === racesB.get(id));
    expect(
      same.length,
      `${where} row 44: ${same.length} of ${large.length} large races share a count between the two worlds (${same.join(", ")})`,
    ).toBeLessThanOrEqual(Math.ceil(large.length * SAME_COUNT_SHARE));
    const cast = (held: Map<string, number>) =>
      shared.reduce((n, id) => n + held.get(id)!, 0);
    // Row 48: every question's national polled share.
    const questions = Object.keys(
      (supportData as unknown as { questions: Record<string, unknown> })
        .questions,
    );
    expect(questions.length, where).toBeGreaterThan(0);
    for (const question of questions) {
      expect(
        supportShare(a.seed, question),
        `${where} row 48 ${question}`,
      ).not.toBe(publishedSupportShare(question));
      expect(
        supportShare(a.seed, question),
        `${where} row 48 ${question}`,
      ).not.toBe(supportShare(b.seed, question));
    }
    process.stdout.write(
      `VOTES-AND-POLLS ${where}: ${shared.length} past races (${large.length} of a thousand votes or more) cast ${cast(racesA)} and ${cast(racesB)} votes; ${questions[0]} polls ${supportShare(a.seed, questions[0]!).toFixed(3)} and ${supportShare(b.seed, questions[0]!).toFixed(3)} against ${publishedSupportShare(questions[0]!)}\n`,
    );
  });

  it("the 2024 vote by state and county, its turnout, the town's citizen share and the contested map (audit row 42)", () => {
    const states = (
      electoralCorpus as unknown as {
        presidentialByState: {
          stateUsps: string;
          totalsByParty: Record<string, number>;
        }[];
      }
    ).presidentialByState;
    expect(states.length, where).toBeGreaterThan(0);
    for (const { stateUsps: usps, totalsByParty } of states) {
      const dem = totalsByParty.democratic ?? 0,
        rep = totalsByParty.republican ?? 0;
      const shareA = stateRightShare(usps, a.seed)!,
        shareB = stateRightShare(usps, b.seed)!;
      expect(shareA, `${where} row 42 ${usps} share`).not.toBeCloseTo(
        rep / (dem + rep),
        6,
      );
      expect(shareA, `${where} row 42 ${usps} share`).not.toBe(shareB);
      expect(
        stateTwoPartyVotes(usps, a.seed),
        `${where} row 42 ${usps} votes`,
      ).not.toBe(stateTwoPartyVotes(usps, b.seed));
    }
    const usps = lawChain(coreAPI(a)).stateKey.slice(3);
    const placeKey = a.placeMetadata.placeKey as string | undefined;
    const published = publishedCitizenShareOf(placeKey, usps);
    if (published < 1) {
      expect(
        citizenShareOf(placeKey, usps, a.seed),
        `${where} row 42 citizens`,
      ).not.toBe(published);
      expect(
        citizenShareOf(placeKey, usps, a.seed),
        `${where} row 42 citizens`,
      ).not.toBe(citizenShareOf(placeKey, usps, b.seed));
    }
    // The campaigns engine's starting town lean: the House district's 2024
    // vote as each world's swing moved it.
    const townLean = (core: CoreState) =>
      (
        coreAPI(core)
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("town")
          .get("town") as unknown as { lean: number } | undefined
      )?.lean;
    const leanA = townLean(a),
      leanB = townLean(b);
    expect(leanA, `${where} row 42 town lean`).toBeDefined();
    if (leanA !== 0 && Math.abs(leanA!) < 1)
      expect(leanA, `${where} row 42 town lean`).not.toBe(leanB);
    const map = (seed: string) =>
      contestedStates2024(seed)
        .map((s) => `${s.usps}:${s.democraticTwoPartyShare.toFixed(6)}`)
        .join(" ");
    expect(map(a.seed), `${where} row 42 contested map`).not.toBe(map(b.seed));
    process.stdout.write(
      `VOTE-2024 ${where}: town lean ${leanA?.toFixed(4)} and ${leanB?.toFixed(4)}; ${usps} opens at ${stateRightShare(usps, a.seed)?.toFixed(4)} and ${stateRightShare(usps, b.seed)?.toFixed(4)} Republican; contested ${contestedStates2024(
        a.seed,
      )
        .map((s) => s.usps)
        .join(",")} and ${contestedStates2024(b.seed)
        .map((s) => s.usps)
        .join(",")}\n`,
    );
  });

  it("who holds the legislatures, Congress and the governorships (audit row 45)", () => {
    // Every chamber's party counts and every congressional seat's holder.
    const seats = (roster: ReturnType<typeof worldRoster>) =>
      [
        ...Object.entries(roster.places).flatMap(([state, chambers]) =>
          Object.entries(chambers).map(
            ([chamber, row]) =>
              `${state}:${chamber}:${Object.entries(row.parties)
                .filter(([, n]) => n > 0)
                .sort()
                .map(([party, n]) => `${party}=${n}`)
                .join(",")}`,
          ),
        ),
        ...Object.entries(roster.congress).flatMap(([state, held]) =>
          Object.entries(held).map(
            ([seat, parties]) => `${state}:${seat}:${parties.join(",")}`,
          ),
        ),
      ].join(";");
    const published = seats(
      partyCountsData as unknown as ReturnType<typeof worldRoster>,
    );
    const worldA = seats(worldRoster(a.seed)),
      worldB = seats(worldRoster(b.seed));
    expect(worldA, `${where} row 45`).not.toBe(published);
    expect(worldA, `${where} row 45`).not.toBe(worldB);
    // The played world's own members of Congress carry its holders: every
    // official the officials engine seats in the House or Senate (the town's
    // state through the offices engine's terms, every other state from the
    // roster) is of the party the world roster holds, and some seat changed
    // hands from the published roster.
    const world = worldRoster(a.seed).congress;
    const real = (partyCountsData as unknown as ReturnType<typeof worldRoster>)
      .congress;
    const holderIn = (
      congress: ReturnType<typeof worldRoster>["congress"],
      seatId: string,
    ) => {
      const [, stateKey, kind, last] = seatId.split(":");
      const seats = congress[stateKey!] ?? {};
      // The census numbers a district from 1, an at-large seat 0 (or 00) and
      // a non-voting delegate's seat 98 (Puerto Rico's resident commissioner,
      // the island areas' and D.C.'s delegates); the roster keeps both
      // at-large kinds under "0" (Moca, Puerto Rico, seed 08477dec014e6c2e:
      // seat:US-PR:us-house:98 was read as no holder).
      const district = /^\d+$/.test(last!) ? Number(last) : 0;
      return kind === "us-senate"
        ? seats.senate?.[Number(last)]
        : seats[String(district === DELEGATE_DISTRICT ? 0 : district)]?.[0];
    };
    const members = (
      allOfficials(coreAPI(a)) as unknown as {
        seatId: string;
        party: string | null;
      }[]
    ).filter((row) => /^seat:US-[A-Z]{2}:us-(house|senate):/.test(row.seatId));
    expect(
      members.length,
      `${where} row 45: members of Congress`,
    ).toBeGreaterThan(400);
    const moved: string[] = [];
    for (const row of members) {
      const held = holderIn(world, row.seatId);
      expect(partyName(row.party), `${where} row 45 ${row.seatId}`).toBe(
        partyName(held ?? null),
      );
      if (
        partyName(held ?? null) !==
        partyName(holderIn(real, row.seatId) ?? null)
      )
        moved.push(`${row.seatId} ${partyName(held ?? null)}`);
    }
    expect(
      moved.length,
      `${where} row 45: seats that changed hands`,
    ).toBeGreaterThan(0);
    const changed = (left: string, right: string) => {
      const l = left.split(";"),
        r = right.split(";");
      return l.filter((x, i) => x !== r[i]).length;
    };
    process.stdout.write(
      `ROSTER ${where}: ${members.length} members of Congress, ${moved.length} seats changed hands (${moved.slice(0, 3).join(", ")}); ${changed(worldA, published)} chambers and seats differ from the published roster in one world, ${changed(worldB, published)} in the other\n`,
    );
  });

  it("lists every audited statistic still copied, with the item that fixes it", () => {
    const rowsLeft = Object.values(NOT_YET).flat();
    expect(new Set(rowsLeft).size).toBe(rowsLeft.length);
    process.stdout.write(
      `REALISTIC ${where}: ${rowsLeft.length} audited rows still copied, in ${Object.keys(NOT_YET).length} items\n`,
    );
  });
});
