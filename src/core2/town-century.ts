/**
 * Every town's people, grown from 1925 (owner, Dec 7: "no real figures in my
 * game. Every number comes from the world's own simulation, run from 1925...
 * Town names and the map stay real"). A town's size, ages, origins, who was
 * born abroad, who is a citizen, its household shapes and the people in its
 * group quarters on day one are what a century of this world's births, deaths,
 * moves and arrivals left there, a year at a step from 1925 to the year before
 * the start, never a published count.
 *
 * What the century starts from is seeded generation of what existed in 1925:
 * a town's 1925 size follows its land on the map (a town with more land held
 * more people) with a spread drawn once from the seed, and its people's ages
 * and origins are drawn the same way. Every year after follows from the one
 * before and from this world's own economy (macro-model.ts, `centuryMonths`):
 * real pay per hour sets how likely each age is to die and how many children
 * are born, the jobless rate holds births and arrivals back, and a town's own
 * pull and size decide who moves in. Real data sets only how strongly one
 * thing moves another (the parameter table's citations, data/people/century.json).
 *
 * The run is a pure read of the place, the seed and the strengths, worked out
 * once per world and place, so every engine that reads a town reads the same
 * figures and a person filled in later matches them.
 */
import centuryData from "./data/people/century.json" with { type: "json" };
import { default as macroParameters } from "./data/macro/parameters.json";
import { default as countryParameters } from "./data/country/parameters.json";
import { centuryMonths } from "./macro-model";
import { parameter, type Parameter } from "./parameters";
import { ssa2023AnnualProbability } from "./health-mortality-table";
import {
  allPlaces,
  placeCountyLandShares,
  placeRow,
  placeStateKey,
} from "./place-map";
import { corePlaceByKey } from "./place-lookup";
import { seededUnit } from "./seeded";
import { gameStartDate } from "./game-start";
import { PLACE_COUNTY_RELATIONS_ROWS } from "./reference/place-county-relations.generated";
import {
  GROUP_QUARTERS_TYPES,
  type GroupQuartersType,
} from "./group-quarters-types";
import type { HouseholdShape } from "./household-shape";

const CENTURY = centuryData.parameters as unknown as Readonly<
  Record<string, Parameter>
>;
const MACRO = {
  ...macroParameters,
  ...countryParameters,
} as unknown as Readonly<Record<string, Parameter>>;

/** A strength of the town century (data/people/century.json). */
export function centuryParameter(name: string): number {
  return CENTURY[name] ? parameter(name, CENTURY) : parameter(name);
}
const c = centuryParameter;
const macroP = (name: string) =>
  MACRO[name] ? parameter(name, MACRO) : parameter(name);

/** Where a town's people come from, in the order every origin table lists them. */
export const ORIGINS = [
  "white",
  "hispanic",
  "black",
  "asian",
  "other",
] as const;
export type Origin = (typeof ORIGINS)[number];

/** Five-year age bands, 0-4 to 80-84, then 85 and over. */
export const AGE_BAND_YEARS = 5;
export const AGE_BANDS = 18;

/** The record every reader cites for a town's people. */
export const TOWN_CENTURY_SOURCE = {
  tag: "ESTIMATED" as const,
  citation:
    "This world's own century of births, deaths, moves and arrivals, a year at a step from 1925 (town-century.ts); the strengths are the parameter table's (data/people/century.json).",
};

export interface TownCentury {
  /** People living in the town on day one, whole. */
  readonly population: number;
  /** People by five-year age band (0-4 ... 80-84, 85+), summing to `population`. */
  readonly ageBands: readonly number[];
  /** Share of the town's people of each origin, in `ORIGINS` order, summing to 1. */
  readonly originShares: readonly number[];
  /** Share of the town's people born abroad. */
  readonly foreignBornShare: number;
  /** Share of the town's people born in another state or territory of the country. */
  readonly bornOtherStateShare: number;
  /** Share of the town's adults who are citizens. */
  readonly adultCitizenShare: number;
  /** Adults (18 and over). */
  readonly adults: number;
  /** Share of households of each shape, in `TOWN_HOUSEHOLD_SHAPES` order. */
  readonly householdShares: readonly number[];
  /** People living in group quarters, by type. */
  readonly groupQuarters: Readonly<Record<GroupQuartersType, number>>;
  /** The town's people at the end of each year from 1925, oldest first. */
  readonly populationByYear: readonly number[];
  readonly firstYear: number;
}

export const TOWN_HOUSEHOLD_SHAPES: readonly HouseholdShape[] = [
  "alone",
  "couple",
  "couple-with-children",
  "parent-with-children",
  "housemates",
];

/* ---------------------------------------------------------------- land */

let landByPlace: ReadonlyMap<string, number> | null = null;

/** A town's land on the map, square kilometers (the Census place-in-county files' land area). */
function placeLandKm2(geoid: string): number | null {
  if (!landByPlace) {
    const map = new Map<string, number>();
    for (const [place, , land] of JSON.parse(PLACE_COUNTY_RELATIONS_ROWS) as [
      string,
      string,
      number,
      number,
    ][])
      map.set(place, (map.get(place) ?? 0) + land);
    landByPlace = map;
  }
  const square = c("squareMetersPerSquareKilometer");
  const land = landByPlace.get(geoid);
  return land === undefined || !(land > 0) ? null : land / square;
}

/* ------------------------------------------------- the country's years */

interface CenturyYear {
  readonly year: number;
  /** Death chance by band this year. */
  readonly deathChance: Float64Array;
  /** Births per woman of mothering age per year (the general fertility rate). */
  readonly birthsPerWoman: number;
  /** How much this year's economy draws arrivals from abroad, 1 at the century's mean jobless rate. */
  readonly arrivalPull: number;
  /** How much this year's economy moves people between towns, 1 at the century's mean jobless rate. */
  readonly movePull: number;
}

const countryYears = new Map<string, readonly CenturyYear[]>();

/** A person's chance of dying this year at an age, the two sexes alike, at the opening's mortality. */
function modernDeathChance(age: number): number {
  const female = Number(ssa2023AnnualProbability(age, "female"));
  const male = Number(ssa2023AnnualProbability(age, "male"));
  return (female + male) / c("two");
}

const modernBandDeaths = (() => {
  let kept: Float64Array | null = null;
  return () => {
    if (kept) return kept;
    kept = new Float64Array(AGE_BANDS);
    for (let band = 0; band < AGE_BANDS; band += 1) {
      const from = band * AGE_BAND_YEARS;
      const to = band === AGE_BANDS - 1 ? c("oldestBandLastAge") : from + 4;
      let sum = 0;
      for (let age = from; age <= to; age += 1) sum += modernDeathChance(age);
      kept[band] = sum / (to - from + 1);
    }
    return kept;
  };
})();

/** The country's years from 1925 to the year before the start: what each year's economy did to deaths, births and moves. */
function centuryYears(seed: string): readonly CenturyYear[] {
  const kept = countryYears.get(seed);
  if (kept) return kept;
  const months = centuryMonths(gameStartDate(), seed, macroP);
  const byYear = new Map<
    number,
    { wage: number; jobless: number; n: number }
  >();
  for (const month of months) {
    const year = Number(month.month.slice(0, 4));
    const row = byYear.get(year) ?? { wage: 0, jobless: 0, n: 0 };
    row.wage += month.hourlyEarnings / month.priceIndex;
    row.jobless += month.unemploymentPct;
    row.n += 1;
    byYear.set(year, row);
  }
  const startYear = Number(gameStartDate().slice(0, 4));
  const years = [...byYear.keys()]
    .filter((year) => year < startYear)
    .sort((a, b) => a - b);
  const wageOf = (year: number) => byYear.get(year)!.wage / byYear.get(year)!.n;
  const joblessOf = (year: number) =>
    byYear.get(year)!.jobless / byYear.get(year)!.n;
  const lastWage = wageOf(years.at(-1)!);
  const meanJobless =
    years.reduce((sum, year) => sum + joblessOf(year), 0) / years.length;
  const modern = modernBandDeaths();
  const rows = years.map((year) => {
    // Real pay against the opening year's: a poorer year dies younger and
    // has more children (Preston curve; demographic transition).
    const prosperity = Math.max(c("prosperityFloor"), wageOf(year) / lastWage);
    const mortality = prosperity ** -c("mortalityPerProsperity");
    const deathChance = new Float64Array(AGE_BANDS);
    for (let band = 0; band < AGE_BANDS; band += 1)
      deathChance[band] = Math.min(c("one"), modern[band]! * mortality);
    const slack = (joblessOf(year) - meanJobless) / c("percent");
    const birthsPerWoman =
      c("birthsPerWomanYearAtOpening") *
      prosperity ** -c("birthsPerProsperity") *
      Math.max(c("zero"), c("one") - c("birthsPerJoblessShare") * slack);
    return {
      year,
      deathChance,
      birthsPerWoman,
      arrivalPull: Math.max(
        c("zero"),
        c("one") - c("arrivalsPerJoblessShare") * slack,
      ),
      movePull: Math.max(
        c("zero"),
        c("one") - c("movesPerJoblessShare") * slack,
      ),
    };
  });
  if (countryYears.size >= c("worldsKept"))
    countryYears.delete(countryYears.keys().next().value!);
  countryYears.set(seed, rows);
  return rows;
}

/* ------------------------------------------------------------- drawing */

/** A standard normal number fixed by the seed and key (generation of what existed). */
function seededNormal(seed: string, key: string): number {
  const u = Math.max(Number.EPSILON, seededUnit(seed, `${key}:u`));
  const v = seededUnit(seed, `${key}:v`);
  return Math.sqrt(-c("two") * Math.log(u)) * Math.cos(c("two") * Math.PI * v);
}

const ORIGIN_START = ORIGINS.map((origin) => `originShare1925_${origin}`);
const ORIGIN_SPREAD = ORIGINS.map((origin) => `originSpread1925_${origin}`);
const ORIGIN_ARRIVALS = ORIGINS.map((origin) => `arrivalShare_${origin}`);
const ORIGIN_BIRTHS = ORIGINS.map((origin) => `birthsRelative_${origin}`);

/** The weight each age band carries among people who move, by its first year of age. */
function moverWeight(band: number): number {
  const age = band * AGE_BAND_YEARS + c("two");
  const peak = c("moverPeakAge");
  const width = c("moverAgeWidth");
  const young = band < c("childBands") ? c("moverChildWeight") : c("one");
  return young * Math.exp(-(((age - peak) / width) ** 2));
}

const moverWeights = (() => {
  let kept: Float64Array | null = null;
  return () => {
    if (kept) return kept;
    kept = new Float64Array(AGE_BANDS);
    let total = 0;
    for (let band = 0; band < AGE_BANDS; band += 1) {
      kept[band] = moverWeight(band);
      total += kept[band]!;
    }
    for (let band = 0; band < AGE_BANDS; band += 1) kept[band]! /= total;
    return kept;
  };
})();

/* ------------------------------------------------------------- the run */

/** Each world's towns, by Census id: a world's towns go together when the kept count is full. */
const towns = new Map<string, Map<string, TownCentury>>();
let townsHeld = 0;

let formsById: ReadonlyMap<string, string> | null = null;

/** A town's form, by its Census id; an island town the map keys by name is found by its id. */
function placeForm(geoid: string): string {
  const own = placeRow(geoid)?.form;
  if (own) return own;
  if (!formsById) {
    const forms = new Map<string, string>();
    for (const row of allPlaces())
      if (row.level === "town" && !/^\d+$/.test(row.id)) {
        const id = corePlaceByKey(row.id)?.sourceGeoid;
        if (id) forms.set(id, row.form);
      }
    formsById = forms;
  }
  return formsById.get(geoid) ?? "none";
}

function startingSize(geoid: string, seed: string): number {
  const form = placeForm(geoid) === "municipality" ? "Municipality" : "Place";
  const land = placeLandKm2(geoid) ?? c(`medianLandKm2${form}`);
  const level =
    c(`logPeople1925AtOneKm2${form}`) +
    c(`peoplePerLandElasticity${form}`) *
      (Math.log(land) - Math.log(c("one") + land / c("landSaturationKm2"))) +
    c(`logPeopleSpread${form}`) *
      seededNormal(seed, `town-century:size:${geoid}`);
  return Math.max(c("fewestPeople1925"), Math.exp(level));
}

/** A place's key or Census id, as the Census id its century runs under. */
function townGeoid(place: string): string {
  return /^\d+$/.test(place)
    ? place
    : (corePlaceByKey(place)?.sourceGeoid ?? place);
}

/**
 * The town's century, run once per world and place. Every town on the map has
 * one (never unknown); `place` is the place's Census id or its key.
 */
export function townCentury(place: string, seed: string): TownCentury {
  // A place's key and its Census id name one town, so both run one century.
  const geoid = townGeoid(place);
  const world = towns.get(seed);
  const known = world?.get(geoid);
  if (known) return known;
  const grown = runTown(geoid, seed, true);
  const people = peopleOf(grown);
  const years = centuryYears(seed);
  const originTotal = Array.from(grown.origins!).reduce((sum, n) => sum + n, 0);
  const result: TownCentury = {
    population: people.population,
    ageBands: people.ageBands,
    originShares: Array.from(grown.origins!).map((n) => n / originTotal),
    foreignBornShare: people.foreignBornShare,
    bornOtherStateShare: people.bornOtherStateShare,
    adultCitizenShare: people.adultCitizenShare,
    adults: people.adults,
    householdShares: householdSharesOf(people.ageBands, years),
    groupQuarters: groupQuartersOf(
      geoid,
      seed,
      people.ageBands,
      people.population,
    ),
    populationByYear: grown.populationByYear!.map((n) => Math.round(n)),
    firstYear: years[0]!.year,
  };
  // The oldest world goes whole when the kept count is full, so no world is
  // left with some towns kept and the rest run again one at a time.
  if (!world && townsHeld >= c("townsKept")) {
    for (const [oldest, held] of towns) {
      if (townsHeld < c("townsKept")) break;
      towns.delete(oldest);
      townsHeld -= held.size;
    }
  }
  const kept = towns.get(seed) ?? new Map<string, TownCentury>();
  if (!kept.size) towns.set(seed, kept);
  kept.set(geoid, result);
  townsHeld += 1;
  return result;
}

/** A town's adults and the citizen share of them on day one: the century's `adults` and `adultCitizenShare`. */
export interface TownAdults {
  readonly adults: number;
  readonly adultCitizenShare: number;
}

/**
 * A town's adults and citizen share, the same figures `townCentury` gives,
 * for a reader that sums every town on the map (a county's voters): the
 * century's ages, births, deaths, moves and arrivals without the town's
 * origins, households or group quarters, which these figures never read.
 * Nothing is kept beyond a town already run whole.
 */
export function townAdults(place: string, seed: string): TownAdults {
  const geoid = townGeoid(place);
  const known = towns.get(seed)?.get(geoid);
  if (known) return known;
  return peopleOf(runTown(geoid, seed, false));
}

/** The strengths a run reads, looked up once per run rather than once a year. */
function strengths<const N extends readonly string[]>(
  names: N,
): { readonly [K in N[number]]: number } {
  const out: Record<string, number> = {};
  for (const name of names) out[name] = c(name);
  return out as { readonly [K in N[number]]: number };
}

/** What a century leaves a town: its people by age band, born abroad and not citizens, and (when asked) by origin and by year. */
interface GrownTown {
  readonly bands: Float64Array;
  readonly foreignBorn: number;
  readonly bornOtherState: number;
  readonly noncitizens: number;
  readonly origins: Float64Array | null;
  readonly populationByYear: number[] | null;
  readonly adultShareOfBand15To19: number;
  readonly childBands: number;
}

/**
 * The town's century, a year at a step. Its origins and its people by year
 * are run only when `whole` (they never feed the ages, births, deaths, moves
 * or arrivals), so a reader of adults alone takes the same figures for less.
 */
function runTown(geoid: string, seed: string, whole: boolean): GrownTown {
  const k = strengths([
    "adultShareOfBand15To19",
    "ageShape1925BandRatio",
    "agglomerationMoveRate",
    "agglomerationScale",
    "arrivalRate",
    "arrivalsPerForeignBornShare",
    "arrivalsPerPull",
    "arrivalsPerSize",
    "mostArrivalShare",
    "childBands",
    "foreignBornShare1925",
    "foreignBornSpread1925",
    "half",
    "mostForeignBornShare",
    "mostLeaveShare",
    "motherFirstBand",
    "motherLastBand",
    "moveRateAtPull",
    "naturalizedPerYear",
    "noncitizenShareOfArrivals",
    "noncitizenShareOfForeignBorn1925",
    "one",
    "referenceTownPeople",
    "townPullSpread",
    "zero",
  ] as const);
  const years = centuryYears(seed);
  const size0 = startingSize(geoid, seed);
  // 1925's ages: a young country, each band a share of the one below.
  const bands = new Float64Array(AGE_BANDS);
  {
    const step = k.ageShape1925BandRatio;
    let weight = 1;
    let total = 0;
    for (let band = 0; band < AGE_BANDS; band += 1) {
      bands[band] = weight;
      total += weight;
      weight *= step;
    }
    for (let band = 0; band < AGE_BANDS; band += 1)
      bands[band] = (bands[band]! / total) * size0;
  }
  // 1925's origins: the country's mix, each town's own spread from the seed.
  const origins = whole ? new Float64Array(ORIGINS.length) : null;
  if (origins) {
    let total = 0;
    ORIGINS.forEach((origin, i) => {
      const share =
        c(ORIGIN_START[i]!) *
        Math.exp(
          c(ORIGIN_SPREAD[i]!) *
            seededNormal(seed, `town-century:origin:${origin}:${geoid}`),
        );
      origins[i] = share;
      total += share;
    });
    for (let i = 0; i < origins.length; i += 1)
      origins[i] = (origins[i]! / total) * size0;
  }
  const zero = k.zero;
  const one = k.one;
  const half = k.half;
  const mostForeignBornShare = k.mostForeignBornShare;
  let foreignBorn =
    size0 *
    k.foreignBornShare1925 *
    Math.exp(
      k.foreignBornSpread1925 *
        seededNormal(seed, `town-century:foreign-born:${geoid}`),
    );
  foreignBorn = Math.min(foreignBorn, size0 * mostForeignBornShare);
  let noncitizens = foreignBorn * k.noncitizenShareOfForeignBorn1925;
  // People born in another state: none counted in 1925. The century makes
  // them from its own moves, and those alive in 1925 are gone by day one.
  let bornOtherState = 0;
  // The town's own pull on movers and arrivals (its setting, its harbor or
  // crossroads): generation of what the place is, fixed for the century.
  const pull =
    k.townPullSpread * seededNormal(seed, `town-century:pull:${geoid}`);
  const reference = k.referenceTownPeople;
  const agglomerationScale = k.agglomerationScale;
  const moveAtPull = k.moveRateAtPull * pull;
  const agglomerationMoveRate = k.agglomerationMoveRate;
  const mostLeaveShare = k.mostLeaveShare;
  const mostArrivalShare = k.mostArrivalShare;
  const arrivalRate = k.arrivalRate;
  const arrivalsAtPull = k.arrivalsPerPull * pull;
  const arrivalsPerSize = k.arrivalsPerSize;
  const arrivalsPerForeignBornShare = k.arrivalsPerForeignBornShare;
  const naturalizedPerYear = k.naturalizedPerYear;
  const noncitizenShareOfArrivals = k.noncitizenShareOfArrivals;
  const movers = moverWeights();
  const motherFrom = k.motherFirstBand;
  const motherTo = k.motherLastBand;
  const populationByYear: number[] | null = whole ? [] : null;
  const originBirths = ORIGIN_BIRTHS.map((name) => c(name));
  const originArrivals = ORIGIN_ARRIVALS.map((name) => c(name));
  const birthWeights = new Float64Array(ORIGINS.length);
  // Of the town's net movers, the share who cross a state line (the country tier's own strength).
  const interstateShare = macroP("countryInterstateShareOfMoves");

  // The town's people and its women of mothering age (half of each band),
  // summed from the bands at the start of each year; each year's last pass
  // over the bands sums them for the next.
  let total = 0;
  for (let band = 0; band < AGE_BANDS; band += 1) total += bands[band]!;
  let mothers = 0;
  for (let band = motherFrom; band <= motherTo; band += 1)
    mothers += bands[band]! * half;
  for (const year of years) {
    if (!(total > 0)) {
      populationByYear?.push(0);
      continue;
    }
    // Births: women of mothering age times the year's rate.
    const births = mothers * year.birthsPerWoman;
    // Each origin's children, by its share of the town and how many children it has.
    let weightTotal = 0;
    if (origins)
      for (let i = 0; i < origins.length; i += 1) {
        const w = origins[i]! * originBirths[i]!;
        birthWeights[i] = w;
        weightTotal += w;
      }
    // Deaths by band, then the year ages everyone: a fifth of each band
    // moves up, the oldest band keeps its own.
    const deathChance = year.deathChance;
    let deaths = 0;
    for (let band = 0; band < AGE_BANDS; band += 1) {
      const died = bands[band]! * deathChance[band]!;
      bands[band] = bands[band]! - died;
      deaths += died;
    }
    for (let band = AGE_BANDS - 2; band >= 0; band -= 1) {
      const up = bands[band]! / AGE_BAND_YEARS;
      bands[band] = bands[band]! - up;
      bands[band + 1] = bands[band + 1]! + up;
    }
    bands[0] = bands[0]! + births;
    // Moves between towns: the town's pull and how big it already is
    // (bigger towns draw more, with diminishing pull), in good years more.
    const scale = Math.tanh(Math.log(total / reference) / agglomerationScale);
    const moveRate =
      year.movePull * (moveAtPull + agglomerationMoveRate * scale);
    const netMoves = Math.max(-total * mostLeaveShare, total * moveRate);
    // Arrivals from abroad: the year's economy, the town's pull and size, and
    // how many who came before already live there.
    const foreignShare = foreignBorn / total;
    const arrivals =
      total *
      Math.min(
        mostArrivalShare,
        arrivalRate *
          year.arrivalPull *
          Math.exp(
            arrivalsAtPull +
              arrivalsPerSize * scale +
              arrivalsPerForeignBornShare * foreignShare,
          ),
      );
    const moved = netMoves + arrivals;
    let nextTotal = 0;
    let nextMothers = 0;
    for (let band = 0; band < AGE_BANDS; band += 1) {
      const people = Math.max(zero, bands[band]! + moved * movers[band]!);
      bands[band] = people;
      nextTotal += people;
      if (band >= motherFrom && band <= motherTo) nextMothers += people * half;
    }
    // Origins: deaths and moves take each origin by its share; births and
    // arrivals add by their own mixes.
    const after = total - deaths + births + netMoves + arrivals;
    const keepShare = Math.max(
      zero,
      (total - deaths + Math.min(0, netMoves)) / total,
    );
    if (origins)
      for (let i = 0; i < origins.length; i += 1) {
        origins[i] =
          origins[i]! * keepShare +
          (weightTotal > 0 ? (births * birthWeights[i]!) / weightTotal : 0) +
          (Math.max(0, netMoves) * origins[i]!) / total +
          arrivals * originArrivals[i]!;
      }
    // Born abroad: arrivals come in, people born abroad die and move with the
    // town, and noncitizens naturalize.
    const adultDeathShare = deaths / total;
    foreignBorn = Math.max(
      zero,
      foreignBorn * (one - adultDeathShare) * (netMoves < 0 ? keepShare : 1) +
        arrivals,
    );
    noncitizens = Math.max(
      zero,
      noncitizens *
        (one - adultDeathShare - naturalizedPerYear) *
        (netMoves < 0 ? keepShare : 1) +
        arrivals * noncitizenShareOfArrivals,
    );
    foreignBorn = Math.min(foreignBorn, after);
    noncitizens = Math.min(noncitizens, foreignBorn);
    // Born in another state: they die and move away with the town, and of
    // the town's own net movers in, the share who come across a state line.
    // Children born in the town are born here.
    bornOtherState = Math.max(
      zero,
      Math.min(
        after - foreignBorn,
        bornOtherState *
          (one - adultDeathShare) *
          (netMoves < 0 ? keepShare : 1) +
          Math.max(0, netMoves) * interstateShare,
      ),
    );
    populationByYear?.push(after);
    total = nextTotal;
    mothers = nextMothers;
  }
  return {
    bands,
    foreignBorn,
    bornOtherState,
    noncitizens,
    origins,
    populationByYear,
    adultShareOfBand15To19: k.adultShareOfBand15To19,
    childBands: k.childBands,
  };
}

/** Day one's people from a run: whole people by age band, summing to the town's count, its adults and its shares born abroad and citizen. */
function peopleOf(grown: GrownTown): {
  readonly population: number;
  readonly ageBands: number[];
  readonly adults: number;
  readonly foreignBornShare: number;
  readonly bornOtherStateShare: number;
  readonly adultCitizenShare: number;
} {
  const one = c("one");
  const zero = c("zero");
  const childBands = grown.childBands;
  const raw = Array.from(grown.bands);
  const total = raw.reduce((sum, n) => sum + n, 0);
  const population = Math.max(one, Math.round(total));
  const ageBands = wholeParts(raw, population);
  let adults = 0;
  for (let band = 0; band < AGE_BANDS; band += 1)
    adults += band < childBands ? 0 : ageBands[band]!;
  // The 15-19 band is two-fifths adult.
  adults += (ageBands[childBands - 1] ?? 0) * grown.adultShareOfBand15To19;
  adults = Math.round(adults);
  const foreignBornShare = Math.min(one, grown.foreignBorn / total);
  const bornOtherStateShare = Math.min(
    one - foreignBornShare,
    grown.bornOtherState / total,
  );
  const adultCitizenShare =
    adults > 0
      ? Math.min(
          one,
          Math.max(
            zero,
            one - (grown.noncitizens / total) * (population / adults),
          ),
        )
      : one;
  return {
    population,
    ageBands,
    adults,
    foreignBornShare,
    bornOtherStateShare,
    adultCitizenShare,
  };
}

/** Whole counts in proportion to `parts`, summing to `total` (largest remainders). */
function wholeParts(parts: readonly number[], total: number): number[] {
  const sum = parts.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return parts.map((_, i) => (i === 0 ? total : 0));
  const exact = parts.map((n) => (n / sum) * total);
  const whole = exact.map(Math.floor);
  let left = total - whole.reduce((a, b) => a + b, 0);
  const order = exact
    .map((n, i) => [n - Math.floor(n), i] as const)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    whole[i] = (whole[i] ?? 0) + 1;
    left -= 1;
  }
  return whole;
}

/**
 * Household shapes from who lives in the town: the children need families
 * (a share of them with one parent, more after jobless years), the old live
 * alone more than the middle-aged, the young share a house, and the rest are
 * couples. Shares of households, in `TOWN_HOUSEHOLD_SHAPES` order.
 */
function householdSharesOf(
  ageBands: readonly number[],
  years: readonly CenturyYear[],
): number[] {
  const childBands = c("childBands");
  const youngTo = c("youngAdultLastBand");
  const oldFrom = c("oldFirstBand");
  let children = 0;
  let young = 0;
  let middle = 0;
  let old = 0;
  ageBands.forEach((n, band) => {
    if (band < childBands - 1) children += n;
    else if (band === childBands - 1) {
      const adultPart = n * c("adultShareOfBand15To19");
      children += n - adultPart;
      young += adultPart;
    } else if (band <= youngTo) young += n;
    else if (band < oldFrom) middle += n;
    else old += n;
  });
  const recent = years.slice(-c("recentYearsForFamilies"));
  const recentPull =
    recent.reduce((sum, year) => sum + year.movePull, 0) /
    Math.max(1, recent.length);
  const singleParentShare = Math.min(
    c("mostSingleParentShare"),
    c("singleParentShareOfFamilies") * (c("two") - recentPull),
  );
  const families = children / c("childrenPerFamily");
  const singleParents = families * singleParentShare;
  const coupleParents = families - singleParents;
  let parents = singleParents + coupleParents * c("two");
  // Parents come from the young and middle bands, in proportion.
  const parentPool = young + middle;
  parents = Math.min(parents, parentPool * c("mostParentShare"));
  const youngLeft = young - parents * (parentPool > 0 ? young / parentPool : 0);
  const middleLeft =
    middle - parents * (parentPool > 0 ? middle / parentPool : 0);
  const alone =
    youngLeft * c("aloneShareYoung") +
    middleLeft * c("aloneShareMiddle") +
    old * c("aloneShareOld");
  // Adults who neither live alone nor raise children live with a partner,
  // or with housemates or other family (two to a household).
  const youngNotAlone = youngLeft * (c("one") - c("aloneShareYoung"));
  const middleNotAlone = middleLeft * (c("one") - c("aloneShareMiddle"));
  const oldNotAlone = old * (c("one") - c("aloneShareOld"));
  const sharing =
    youngNotAlone * c("housemateShareYoung") +
    middleNotAlone * c("housemateShareMiddle") +
    oldNotAlone * c("housemateShareOld");
  const housemates = sharing / c("two");
  const couples =
    (youngNotAlone + middleNotAlone + oldNotAlone - sharing) / c("two");
  const counts = [alone, couples, coupleParents, singleParents, housemates].map(
    (n) => Math.max(c("zero"), n),
  );
  const total = counts.reduce((a, b) => a + b, 0);
  return total > 0
    ? counts.map((n) => n / total)
    : counts.map((_, i) => (i === 0 ? 1 : 0));
}

/**
 * People in group quarters, by type: each type's share of the people it
 * serves (the young for college housing and the military, the oldest for
 * nursing homes, everyone for the rest), times how much of it the town hosts
 * (a college, a prison or a base sits in some towns and not others: drawn once
 * per world and place, generation of what the town is).
 */
function groupQuartersOf(
  geoid: string,
  seed: string,
  ageBands: readonly number[],
  population: number,
): Record<GroupQuartersType, number> {
  const youngFrom = c("childBands") - 1;
  const youngTo = c("youngAdultLastBand");
  let young = 0;
  for (let band = youngFrom; band <= youngTo; band += 1)
    young += ageBands[band]!;
  const oldest = ageBands[AGE_BANDS - 1]! + ageBands[AGE_BANDS - 2]!;
  const out = {} as Record<GroupQuartersType, number>;
  let used = 0;
  for (const type of GROUP_QUARTERS_TYPES) {
    const served =
      type === "college" || type === "military"
        ? young
        : type === "nursing"
          ? oldest
          : population;
    const hosted = Math.exp(
      c(`groupQuartersHostSpread_${type}`) *
        seededNormal(seed, `town-century:group-quarters:${type}:${geoid}`) -
        c(`groupQuartersHostSpread_${type}`) ** 2 / c("two"),
    );
    const count = Math.round(served * c(`groupQuartersShare_${type}`) * hosted);
    out[type] = Math.max(0, Math.min(count, population - used));
    used += out[type];
  }
  return out;
}

/* ------------------------------------------------------- a state's towns */

let townsByState: ReadonlyMap<string, readonly string[]> | null = null;

/** The towns on the map in a state (its key, "US-GA"), in map order. */
export function stateTownIds(stateKey: string): readonly string[] {
  if (!townsByState) {
    const map = new Map<string, string[]>();
    for (const row of allPlaces()) {
      if (row.level !== "town") continue;
      const state = placeStateKey(row.id);
      if (!state) continue;
      const list = map.get(state);
      if (list) list.push(row.id);
      else map.set(state, [row.id]);
    }
    townsByState = map;
  }
  return townsByState.get(stateKey) ?? [];
}

export interface PeopleSummary {
  readonly population: number;
  readonly adults: number;
  /** In `ORIGINS` order, summing to 1. */
  readonly originShares: readonly number[];
  readonly foreignBornShare: number;
  readonly bornOtherStateShare: number;
  readonly adultCitizenShare: number;
}

const summaries = new Map<string, PeopleSummary>();

/** A state's towns summed: its people, origins, share born abroad and citizen share of adults. Null for a key with no towns on the map. */
export function stateTownsSummary(
  stateKey: string,
  seed: string,
): PeopleSummary | null {
  const key = `${seed}|${stateKey}`;
  const known = summaries.get(key);
  if (known) return known;
  const ids = stateTownIds(stateKey);
  if (!ids.length) return null;
  let population = 0;
  let adults = 0;
  let foreignBorn = 0;
  let bornOtherState = 0;
  let citizens = 0;
  const origins = ORIGINS.map(() => 0);
  for (const id of ids) {
    const town = townCentury(id, seed);
    population += town.population;
    adults += town.adults;
    foreignBorn += town.foreignBornShare * town.population;
    bornOtherState += town.bornOtherStateShare * town.population;
    citizens += town.adultCitizenShare * town.adults;
    town.originShares.forEach((share, i) => {
      origins[i] = origins[i]! + share * town.population;
    });
  }
  const summary: PeopleSummary = {
    population,
    adults,
    originShares: origins.map((n) => (population > 0 ? n / population : 0)),
    foreignBornShare: population > 0 ? foreignBorn / population : 0,
    bornOtherStateShare: population > 0 ? bornOtherState / population : 0,
    adultCitizenShare: adults > 0 ? citizens / adults : 1,
  };
  if (summaries.size >= c("worldsKept") * c("statesAndTerritoriesKept"))
    summaries.delete(summaries.keys().next().value!);
  summaries.set(key, summary);
  return summary;
}

let townsByCounty: ReadonlyMap<
  string,
  readonly (readonly [town: string, share: number])[]
> | null = null;

/** Each county's towns on the map, with the share of each town's land that lies in it. */
function countyTowns(
  countyGeoid: string,
): readonly (readonly [town: string, share: number])[] {
  if (!townsByCounty) {
    const map = new Map<string, [string, number][]>();
    for (const row of allPlaces()) {
      if (row.level !== "town") continue;
      for (const [county, share] of placeCountyLandShares(row.id)) {
        const list = map.get(county);
        if (list) list.push([row.id, share]);
        else map.set(county, [[row.id, share]]);
      }
    }
    townsByCounty = map;
  }
  return townsByCounty.get(countyGeoid) ?? [];
}

const counties = new Map<string, number>();

/**
 * A county's people in this world: its towns' centuries, each town counted by
 * the share of its land that lies in the county. Zero for a county with no
 * town on the map.
 */
export function countyCentury(countyGeoid: string, seed: string): number {
  const key = `${seed}|${countyGeoid}`;
  const known = counties.get(key);
  if (known !== undefined) return known;
  let people = 0;
  for (const [town, share] of countyTowns(countyGeoid))
    people += townCentury(town, seed).population * share;
  people = Math.round(people);
  if (counties.size >= c("townsKept"))
    counties.delete(counties.keys().next().value!);
  counties.set(key, people);
  return people;
}

/** The age, whole years, of a person drawn from a town's own people at or above `youngest` (generation of who exists): a band by its count, then a year inside it. */
export function townAgeDraw(
  town: TownCentury,
  unitBand: number,
  unitYear: number,
  youngest: number,
  oldest = c("oldestBandLastAge"),
): number {
  let total = 0;
  const weights = town.ageBands.map((n, band) => {
    const from = band * AGE_BAND_YEARS;
    const to = band === AGE_BANDS - 1 ? oldest : from + AGE_BAND_YEARS - 1;
    const lo = Math.max(from, youngest);
    const hi = Math.min(to, oldest);
    const w = hi < lo ? 0 : (n * (hi - lo + 1)) / (to - from + 1);
    total += w;
    return [w, lo, hi] as const;
  });
  if (!(total > 0)) return youngest;
  let point = unitBand * total;
  for (const [w, lo, hi] of weights) {
    if (w <= 0) continue;
    point -= w;
    if (point < 0)
      return lo + Math.min(hi - lo, Math.floor(unitYear * (hi - lo + 1)));
  }
  const last = weights.filter(([w]) => w > 0).at(-1)!;
  return last[2];
}
