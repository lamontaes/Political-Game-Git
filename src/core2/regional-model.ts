/** State and metro figures: the opening made from the world's own national month and each region's makeup; each month since from the region's state in the country tier. */
import regions from "./data/regional/regions.json" with { type: "json" };
import type { MacroMonth, MacroParameter } from "./macro-model";
import { stopgap } from "./stopgaps";

export interface RegionRow {
  id: string;
  stateFips: string;
  stateUsps: string;
  kind: "metro" | "rest-of-state" | "territory";
  cbsaCode?: string;
  title?: string;
  counties: string[];
  population: number;
  mix: Record<string, number>;
  perCapitaIncome: number | null;
  lausMetroCode: string | null;
}

export interface RegionMonth {
  id: string;
  regionId: string;
  stateFips: string;
  month: string;
  unemploymentPct: number;
  jobsThousands: number;
  hourlyEarnings: number;
  /** The region's price level, nation = 100. */
  priceLevelPct: number;
  /** Unemployment less the nation's at the opening; wages answer its change. */
  openingGapPct: number;
  /** People living in the region; moves with net migration from its relative unemployment. */
  population: number;
}

const DATA = regions as unknown as {
  regions: RegionRow[];
  states: Record<
    string,
    {
      usps: string;
      perCapitaIncome: number | null;
      population: number;
    }
  >;
  countyRegion: Record<string, string>;
  nation: { perCapitaIncome: number; population: number };
  source: { citation: string };
};
export const REGIONS = DATA.regions;
/** Every state and territory by FIPS code, with its people at the opening. */
export const REGION_STATES = DATA.states;
export const REGION_SOURCE = DATA.source;
export const COUNTY_REGION = DATA.countyRegion;

/** The parameter row for a sector's unemployment weight: "mining-logging" reads regionalSectorUnemploymentWeightMiningLogging. */
function sectorWeightKey(sector: string): string {
  return `regionalSectorUnemploymentWeight${sector
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join("")}`;
}

/** A region's industry-mix weight: its sectors' unemployment weights by their shares; undefined with no mix. */
function mixWeight(row: RegionRow, p: MacroParameter): number | undefined {
  let share = p("zero"),
    weighted = p("zero");
  for (const [sector, part] of Object.entries(row.mix)) {
    share += part;
    weighted += part * p(sectorWeightKey(sector));
  }
  return share > p("zero") ? weighted / share : undefined;
}

/** A region's per-capita income against the nation's; one when the data has no income for it. */
function incomeRatio(row: RegionRow, p: MacroParameter): number {
  return row.perCapitaIncome && DATA.nation.perCapitaIncome
    ? row.perCapitaIncome / DATA.nation.perCapitaIncome
    : p("one");
}

/** What every opening reads from the regions' makeup alone. */
interface Makeup {
  /** Each region's unemployment against the nation's: its mix weight over the people-weighted national one. */
  unemploymentRatio: number[];
  /** Each region's price level, nation = 100 (people-weighted mean over the regions). */
  priceLevelPct: number[];
  /** Each region's hourly pay against the nation's. */
  payRatio: number[];
  /** Each region's share of the people. */
  peopleShare: number[];
}

function makeupOf(p: MacroParameter): Makeup {
  const people = REGIONS.reduce((sum, row) => sum + row.population, 0);
  const weights = REGIONS.map((row) => mixWeight(row, p));
  // The nation's mix weight: the regions with a mix, weighted by their people.
  let mixedPeople = p("zero"),
    mixedWeight = p("zero");
  for (const [i, row] of REGIONS.entries()) {
    const weight = weights[i];
    if (weight === undefined) continue;
    mixedPeople += row.population;
    mixedWeight += weight * row.population;
  }
  const nationWeight =
    mixedPeople > p("zero") ? mixedWeight / mixedPeople : p("one");
  // A region with no mix (the island areas, and any region the business
  // patterns leave out) reads the nation's rate.
  const unemploymentRatio = weights.map((weight) =>
    weight === undefined ? p("one") : weight / nationWeight,
  );
  const raw = REGIONS.map(
    (row) => incomeRatio(row, p) ** p("regionalPriceIncomeElasticity"),
  );
  const rawMean =
    people > p("zero")
      ? REGIONS.reduce((sum, row, i) => sum + raw[i]! * row.population, 0) /
        people
      : p("one");
  return {
    unemploymentRatio,
    priceLevelPct: raw.map((value) => (p("macroHundred") * value) / rawMean),
    payRatio: REGIONS.map((row) => incomeRatio(row, p)),
    peopleShare: REGIONS.map((row) =>
      people > p("zero") ? row.population / people : p("zero"),
    ),
  };
}

/**
 * Each region's month in this world, from the world's own national month (its
 * century run from 1925) and the region's makeup (owner, Dec 7, 2026: no real
 * figures; real data only calibrates the relationships). Unemployment is the
 * nation's moved by the region's industry mix, the price level and pay follow
 * the region's income against the nation's, and jobs are the nation's by the
 * region's share of the people. Two worlds differ because their national
 * months differ; `startedAt` and `seed` are the world's, kept for callers.
 */
export function openingRegionMonths(
  national: Readonly<MacroMonth>,
  startedAt: string,
  seed: string,
  p: MacroParameter,
): RegionMonth[] {
  const month = national.month;
  const makeup = makeupOf(p);
  return REGIONS.map((row, i) => {
    // Island areas have no industry mix or income in the data: the nation's figures.
    if (row.kind === "territory")
      stopgap("SG-WORLD-regional-territory-estimate");
    const unemploymentPct =
      national.unemploymentPct * makeup.unemploymentRatio[i]!;
    return {
      id: `${row.id}:${month}`,
      regionId: row.id,
      stateFips: row.stateFips,
      month,
      unemploymentPct,
      jobsThousands: national.payrollJobsThousands * makeup.peopleShare[i]!,
      hourlyEarnings: national.hourlyEarnings * makeup.payRatio[i]!,
      priceLevelPct: makeup.priceLevelPct[i]!,
      openingGapPct: unemploymentPct - national.unemploymentPct,
      population: row.population,
    };
  });
}

/** A state's figures in the country tier, now and at the opening (modules/macro.ts keeps both). */
export interface StateMove {
  unemploymentPct: number;
  /** The state's share out of work at the opening, in the tier. */
  unemploymentAtStartPct: number;
  /** How far the state's jobs, pay, people and prices (against the nation's) have moved since the opening: 1 is no change. */
  jobs: number;
  pay: number;
  people: number;
  prices: number;
}

/**
 * One month for one region, from its state's month in the country tier. A
 * region inside a state has no cells of its own yet
 * (SG-NATION-regions-read-their-state): it keeps the difference from its
 * state it opened with, and its jobs, pay, people and prices move as its
 * state's do.
 */
export function regionMonthFromState(
  first: Readonly<RegionMonth>,
  state: Readonly<StateMove>,
  month: string,
): RegionMonth {
  // What the region's share out of work was above its state's on day one.
  const aboveState = first.unemploymentPct - state.unemploymentAtStartPct;
  return {
    ...first,
    id: `${first.regionId}:${month}`,
    month,
    unemploymentPct: Math.max(0, state.unemploymentPct + aboveState),
    jobsThousands: first.jobsThousands * state.jobs,
    hourlyEarnings: first.hourlyEarnings * state.pay,
    priceLevelPct: first.priceLevelPct * state.prices,
    population: first.population * state.people,
  };
}

/**
 * What the regions' jobs pay in a month for each resident, in the series' own
 * units (jobs times hourly earnings over people): the figure a state's or the
 * country's household income is read from. A ratio, so only how it moves is
 * meaningful; zero when the regions hold no people.
 */
export function earnedPerResident(months: readonly RegionMonth[]): number {
  let earned = 0,
    people = 0;
  for (const row of months) {
    earned += row.jobsThousands * row.hourlyEarnings;
    people += row.population;
  }
  return people > 0 ? earned / people : 0;
}

/** A state's figures from its regions: jobs summed, unemployment and pay weighted by population. */
export function stateFigures(
  months: readonly RegionMonth[],
  stateFips: string,
): {
  jobsThousands: number;
  unemploymentPct: number;
  hourlyEarnings: number;
  priceLevelPct: number;
  earnedPerResident: number;
} {
  const rows = months.filter((row) => row.stateFips === stateFips);
  const weights = rows.map(
    (row) =>
      REGIONS.find((region) => region.id === row.regionId)!.population || 1,
  );
  const total = weights.reduce((sum, value) => sum + value, 0);
  return {
    jobsThousands: rows.reduce((sum, row) => sum + row.jobsThousands, 0),
    unemploymentPct:
      rows.reduce((sum, row, i) => sum + row.unemploymentPct * weights[i]!, 0) /
      total,
    hourlyEarnings:
      rows.reduce((sum, row, i) => sum + row.hourlyEarnings * weights[i]!, 0) /
      total,
    priceLevelPct:
      rows.reduce((sum, row, i) => sum + row.priceLevelPct * weights[i]!, 0) /
      total,
    earnedPerResident: earnedPerResident(rows),
  };
}
