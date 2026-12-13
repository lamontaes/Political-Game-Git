/**
 * The climate, through the effect map (Nation, Nov 9, 2026; owner: "do a very
 * basic weather thing that is with the effect map. so we can get some basic
 * climate change effect"). One national warming level and each hazard's level
 * (heat, flood, storm, wildfire, drought), as results, month by month.
 *
 * Emissions come from the simulated laws: the carbon price and the federal
 * power-plant carbon limit in force in every state (read as every state's law
 * is, `stateLawInForce`, against the day the world opened, lagged by the
 * links' own months), weighted by the state's people over the country's. The
 * country's energy CO2 moves by that index and the rest of the world's does
 * not: the rest of the world's CO2 carries on at the world's own trend, drawn
 * from its seed (`restOfWorldTrend`), never a real year's path, so the warming
 * rises with no law changing and the laws move only their own share. The CO2 adds to the warming at the transient climate response
 * (`emissions-to-warming`), and each hazard's level is one plus its link's
 * size times the warming since the world opened (`warming-to-<hazard>-hazard`).
 * The links name this module as the engine that carries them (they are not a
 * place's rate, so the web does not run them). Nothing here draws or limits a
 * level, and nothing moves it but the laws in force.
 *
 * Each county's hazard record (src/core2/data/climate/hazard-history.json,
 * how often each hazard has struck it by season: its geography, like a fault
 * line) sets where its hazard starts; this module keeps what the warming does
 * to it. The national events engine and the town's disasters module read the
 * levels (`hazardRate`) and make the world's own disasters from them.
 */
import emissions from "../data/climate/emissions.json" with { type: "json" };
import history from "../data/climate/hazard-history.json" with { type: "json" };
import damageData from "../data/disasters/damage.json" with { type: "json" };
import lookup from "../data/places/place-lookup.json" with { type: "json" };
import { addDays, makeIsoDate } from "../kernel/dates";
import type { ModuleRow } from "../module-data";
import { seededUnit } from "../seeded";
import type { CoreAPI, CoreModule } from "../types";
import { stateLawInForce } from "./laws-reads";
import { carriedLink, WEB_LINKS } from "../outcome-web-model";
import { residentsOf, STATES } from "./budgets";

export const CLIMATE_MODULE_ID = "climate";
const RUN_KIND = "climate-month";
export const HAZARDS = [
  "heat",
  "flood",
  "storm",
  "wildfire",
  "drought",
] as const;
export type Hazard = (typeof HAZARDS)[number];

const MONTHS_PER_YEAR = 12;
const DAYS_PER_MONTH = 30.44;

export interface ClimateMonth {
  readonly id: string;
  readonly month: string;
  /** The country's CO2 against the opening's, from the carbon laws in force (1 = unchanged). */
  readonly usIndex: number;
  /** The world's fossil CO2 a year at this month's pace, Gt. */
  readonly fossilGt: number;
  /** Gigatons of CO2 the world emitted this month. */
  readonly worldGt: number;
  /** Gigatons emitted since the world opened. */
  readonly cumulativeGt: number;
  /** Degrees C of warming since the world opened. */
  readonly warmingC: number;
  /** Each hazard's level against the opening's (1 = the hazard record's own). */
  readonly hazard: Readonly<Record<Hazard, number>>;
}

const table = (api: CoreAPI, name: string) =>
  api.moduleState(CLIMATE_MODULE_ID).table(name);
const monthOf = (date: string) => date.slice(0, "YYYY-MM".length);

/** The weights of the country's states: each state's people in this world over all of them. */
function stateWeights(seed: string): [string, number][] {
  const rows = Object.keys(STATES)
    .map((key) => [key, residentsOf(key, seed)] as [string, number])
    .filter(([, people]) => people > 0)
    .sort((a, b) => a[0].localeCompare(b[0]));
  const total = rows.reduce((n, [, people]) => n + people, 0);
  return rows.map(([key, people]) => [key, people / total]);
}
const weights = new Map<string, [string, number][]>();
/** A world's weights, built on first use and kept for the last world asked. */
function weightsOf(seed: string): [string, number][] {
  let kept = weights.get(seed);
  if (!kept) {
    weights.clear();
    kept = stateWeights(seed);
    weights.set(seed, kept);
  }
  return kept;
}

/** A law cause's change since the day the world opened, as of `lag` months before today (0 where unrecorded). */
function lawChange(
  api: CoreAPI,
  stateKey: string,
  from: string,
  lagMonths: number,
): number {
  const series = from.replace(/^law:/, "");
  const opened = api.state.startedAt;
  const lagged = addDays(
    makeIsoDate(api.state.date),
    -Math.round(lagMonths * DAYS_PER_MONTH),
  );
  const at = lagged > opened ? lagged : opened;
  const now = stateLawInForce(api, stateKey, series, at).value ?? 0;
  const start = stateLawInForce(api, stateKey, series, opened).value ?? 0;
  return now - start;
}

/** The two carbon laws' links: the researched size per law in force, the law and the months it takes. */
const CARBON_LINKS = [
  "carbon-price-to-emissions",
  "power-plant-carbon-to-emissions",
].map((key) => {
  const link = WEB_LINKS.find((row) => row.key === key);
  if (!link || link.size === null)
    throw new Error(`${key} has no researched size for the climate`);
  return { size: link.size, from: link.from, lagMonths: link.lagMonths };
});

/** The country's CO2 against the opening's: each carbon law's size per law, in each state, by people. */
function usIndex(api: CoreAPI): number {
  let index = 0;
  for (const [stateKey, weight] of weightsOf(api.state.seed)) {
    let factor = 1;
    for (const link of CARBON_LINKS)
      factor *=
        1 + link.size * lawChange(api, stateKey, link.from, link.lagMonths);
    index += weight * factor;
  }
  return index;
}

/** This world's own steady yearly change of the rest of the world's fossil CO2, drawn once from its seed within the span the scenarios cover. */
export function restOfWorldTrend(api: CoreAPI): number {
  const { low, high } = emissions.restOfWorldTrendPerYear;
  return low + (high - low) * seededUnit(api.state.seed, "climate:rest-trend");
}

function writeMonth(api: CoreAPI, opening: boolean): void {
  const month = monthOf(api.state.date);
  const state = table(api, "state");
  const previous = state.get("climate:state") as
    { latestId: string } | undefined;
  const last = previous
    ? (table(api, "months").get(previous.latestId) as unknown as
        ClimateMonth | undefined)
    : undefined;
  const index = opening ? 1 : usIndex(api);
  // The world's fossil CO2 carries on from last month at this world's own trend; the country's share of it follows its laws.
  const fossil = last
    ? last.fossilGt * (1 + restOfWorldTrend(api)) ** (1 / MONTHS_PER_YEAR)
    : emissions.worldFossilOpeningGt.value;
  const us = fossil * emissions.usShareOfFossil.value;
  const worldGt =
    (fossil - us + us * index + emissions.landUseCo2GtPerYear.value) /
    MONTHS_PER_YEAR;
  const cumulativeGt = (last?.cumulativeGt ?? 0) + (opening ? 0 : worldGt);
  const warmingC = carriedLink("emissions-to-warming").size! * cumulativeGt;
  const hazard = Object.fromEntries(
    HAZARDS.map((name) => [
      name,
      1 + carriedLink(`warming-to-${name}-hazard`).size! * warmingC,
    ]),
  ) as Record<Hazard, number>;
  const row: ClimateMonth = {
    id: `climate:${month}`,
    month,
    usIndex: index,
    fossilGt: fossil,
    worldGt,
    cumulativeGt,
    warmingC,
    hazard,
  };
  table(api, "months").put(row as unknown as ModuleRow);
  state.put({ id: "climate:state", latestId: row.id });
}

function schedule(api: CoreAPI): void {
  const next =
    addDays(makeIsoDate(`${monthOf(api.state.date)}-01`), 32).slice(
      0,
      "YYYY-MM".length,
    ) + "-09";
  api.moduleCalendar(CLIMATE_MODULE_ID).schedule({
    key: `${RUN_KIND}:${next}`,
    date: next,
    kind: RUN_KIND,
    source: {
      tag: "SOURCED",
      asOf: api.state.date,
      citation:
        "IPCC AR6 transient climate response; Global Carbon Budget 2024; the carbon laws in force.",
    },
    sourceRecordIds: ["climate:state"],
  });
}

export const CLIMATE_MODULE: CoreModule = {
  id: CLIMATE_MODULE_ID,
  state: { schemaVersion: 1, tables: { state: {}, months: {} } },
  onCalendarWork(api, work) {
    if (work.kind !== RUN_KIND) return;
    writeMonth(api, false);
    schedule(api);
  },
  onDay(api) {
    if (table(api, "state").get("climate:state")) return;
    writeMonth(api, true);
    schedule(api);
  },
};

/** The latest month the climate keeps. */
export function climateNow(api: CoreAPI): ClimateMonth | null {
  // A world that has not opened the climate has no month: levels read as the hazard record's own.
  if (!api.state.modules.has(CLIMATE_MODULE_ID)) return null;
  const state = table(api, "state").get("climate:state") as
    { latestId: string } | undefined;
  return state
    ? ((table(api, "months").get(state.latestId) as unknown as
        ClimateMonth | undefined) ?? null)
    : null;
}

/** Degrees C of warming since the world opened. */
export function warmingNow(api: CoreAPI): number {
  return climateNow(api)?.warmingC ?? 0;
}

/** A hazard's level against the hazard record's own (1 before the climate has a month). */
export function hazardFactor(api: CoreAPI, hazard: Hazard): number {
  return climateNow(api)?.hazard[hazard] ?? 1;
}

/** The season a calendar month (1 to 12) falls in: 0 winter (Dec to Feb), 1 spring, 2 summer, 3 fall. */
export function seasonOf(month: number): 0 | 1 | 2 | 3 {
  return ([0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0] as const)[month - 1]!;
}

const COUNTY_CELLS = history.byCounty as unknown as Record<string, number[][]>;

/**
 * Disasters per month the county's hazard record gives for a hazard in a
 * calendar month's season (its season's count over the record's years, spread
 * over the season's three months); none where the county or the hazard has no
 * record.
 */
export function recordedHazardRate(
  countyGeoid: string,
  hazard: Hazard,
  month: number,
): number {
  const at = (history.hazards as readonly string[]).indexOf(hazard);
  const cell = COUNTY_CELLS[countyGeoid]?.[at];
  if (!cell) return 0;
  return cell[seasonOf(month)]! / history.years / 3;
}

/**
 * Disasters per month a county's hazard now gives in a calendar month: the
 * hazard record's rate times the climate's level for the hazard, which moves
 * only with the carbon laws in force.
 */
export function hazardRate(
  api: CoreAPI,
  countyGeoid: string,
  hazard: Hazard,
  month: number,
): number {
  return (
    recordedHazardRate(countyGeoid, hazard, month) * hazardFactor(api, hazard)
  );
}

/** A county's disasters of a hazard over the record's years, summed over the seasons. */
const recordTotal = (cell: readonly number[] | undefined) =>
  cell ? cell.reduce((n, count) => n + count, 0) : 0;

/**
 * How hard a disaster of a hazard hits in a county in a calendar month, before
 * it is divided by its mean: the season's share of the county's record for the
 * hazard (its season count over an even quarter) to the season power, times
 * the county's record over the mean of the counties the hazard has struck to
 * the proneness power (damage.json intensity). Zero where the record has none.
 */
function rawIntensity(
  cell: readonly number[] | undefined,
  season: number,
  countyMean: number,
): number {
  const total = recordTotal(cell);
  if (!cell || total <= 0 || countyMean <= 0) return 0;
  const { seasonConcentration, countyProneness } = damageData.intensity;
  return (
    (cell[season]! / (total / 4)) ** seasonConcentration.value *
    (total / countyMean) ** countyProneness.value
  );
}

let intensityMeans:
  Map<string, { countyMean: number; mean: number }> | undefined;
/**
 * Per hazard, the mean of the counties' records over the counties it has
 * struck, and the mean of the raw intensity over every disaster the record
 * makes (each county and season weighted by its count), built once from the
 * hazard record.
 */
function intensityMeansOf(hazard: Hazard) {
  if (!intensityMeans) {
    intensityMeans = new Map();
    (history.hazards as readonly string[]).forEach((name, at) => {
      const cells = Object.values(COUNTY_CELLS)
        .map((cells) => cells[at])
        .filter((cell): cell is number[] => recordTotal(cell) > 0);
      const countyMean =
        cells.reduce((n, cell) => n + recordTotal(cell), 0) /
        Math.max(1, cells.length);
      let weighted = 0,
        disasters = 0;
      for (const cell of cells)
        for (let season = 0; season < 4; season++) {
          weighted += cell[season]! * rawIntensity(cell, season, countyMean);
          disasters += cell[season]!;
        }
      intensityMeans!.set(name, {
        countyMean,
        mean: disasters > 0 ? weighted / disasters : 0,
      });
    });
  }
  return intensityMeans.get(hazard);
}

/**
 * How hard a disaster of a hazard that begins in a county in a calendar month
 * hits, against the hazard's mean damage per resident (1 = the mean): from the
 * county's own hazard record, the season's share of it and the county's record
 * against the other counties', each a sliding power (damage.json intensity),
 * divided by their mean over every disaster the record makes so the hazard's
 * damage over the years keeps its mean. Zero where the record gives the
 * hazard no disaster in that county and season. Nothing is drawn. One
 * disaster's own weather is not simulated. stopgapId: SG-NATION-disaster-intensity
 */
export function hazardIntensity(
  countyGeoid: string,
  hazard: Hazard,
  month: number,
): number {
  const at = (history.hazards as readonly string[]).indexOf(hazard);
  const means = intensityMeansOf(hazard);
  if (at < 0 || !means || means.mean <= 0) return 0;
  return (
    rawIntensity(
      COUNTY_CELLS[countyGeoid]?.[at],
      seasonOf(month),
      means.countyMean,
    ) / means.mean
  );
}

let stateCounties: Map<string, string[]> | undefined;
/** The counties of a state (USPS code) that have a hazard record, in code order. */
export function countiesWithHazards(usps: string): readonly string[] {
  if (!stateCounties) {
    stateCounties = new Map();
    for (const [geoid, , rowState] of lookup.counties.rows as [
      string,
      string,
      string,
    ][]) {
      if (!COUNTY_CELLS[geoid]) continue;
      stateCounties.set(rowState, [
        ...(stateCounties.get(rowState) ?? []),
        geoid,
      ]);
    }
    for (const list of stateCounties.values()) list.sort();
  }
  return stateCounties.get(usps) ?? [];
}
