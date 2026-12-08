/**
 * The work a town does, grown from 1925 in each world's own economy (owner,
 * Dec 7: "no real figures in my game. Every number comes from the world's own
 * simulation, run from 1925"). Two causes make it:
 *
 * - The country's shift: as the world's own output per job grows over its
 *   century (macro-model.ts centuryMonths), farm and factory work shrink in
 *   share and health, schooling, trade and offices grow, each class of work as
 *   strongly as the record says it does (data/jobs/industry-growth.json, its
 *   curves fitted to the 1929 and 2025 record as calibration only). A world
 *   whose economy grew less opens with more of its people on farms and in mills.
 * - Each county's own base: what its land and mills could sell beyond it in
 *   1925 (farming, mining, manufacturing), set when the world is made, and held
 *   since (stopgap SG-LABOR-industry-base-held-from-1925). Work that serves the
 *   town's own people follows the country's shift.
 *
 * Which workplaces stand for a sector, and in what shares, are GAME
 * ASSUMPTIONS.
 */

import { placeCountyGeoids } from "./place-map";
import { corePlaceByJurisdictionId } from "./place-lookup";
import { centuryMonths, type MacroParameter } from "./macro-model";
import { MACRO_PARAMETERS } from "./macro-reads";
import { parameter } from "./parameters";
import { seededUnit } from "./seeded";
import growth from "./data/jobs/industry-growth.json" with { type: "json" };
import type { EntityId } from "./kernel/brands";
import { stopgap } from "./stopgaps";

/** Two-digit NAICS sectors of private work. */
export const SECTORS = [
  "11",
  "21",
  "22",
  "23",
  "31",
  "42",
  "44",
  "48",
  "51",
  "52",
  "53",
  "54",
  "55",
  "56",
  "61",
  "62",
  "71",
  "72",
  "81",
] as const;
/** Local government's major occupation groups. */
export const LOCAL_GROUPS = [
  "11",
  "13",
  "21",
  "25",
  "29",
  "31",
  "33",
  "37",
  "43",
  "47",
  "49",
  "53",
] as const;
type Sector = (typeof SECTORS)[number];
type LocalGroup = (typeof LOCAL_GROUPS)[number];

/** Where the work comes from, for the records that cite it. */
export const TOWN_INDUSTRY_SOURCE = `The world's own century of output per job, each class of work moving with it as strongly as the record says (${growth.source.citation}), and each county's own 1925 base of farming, mining and manufacturing.`;

interface WorkClass {
  readonly level: number;
  readonly incomeExponent: number;
  readonly sectors?: Readonly<Record<string, number>>;
  readonly public?: string;
  readonly tradable?: { readonly spread: number };
}
const CLASSES = Object.entries(growth.classes) as [string, WorkClass][];

/** The world a town's work is read in: its seed and start. */
export interface IndustryWorld {
  readonly seed: string;
  readonly startedAt: string;
}

const p: MacroParameter = (key) =>
  MACRO_PARAMETERS[key]?.value ?? parameter(key);

const nationKept = new Map<string, ReadonlyMap<string, number>>();
/**
 * Each class of work's weight in the country on the opening: its curve read at
 * the world's own output per job, as a multiple of its 1925 mark (the average
 * of the century's first and last twelve months).
 */
function nationalClasses(world: IndustryWorld): ReadonlyMap<string, number> {
  const key = `${world.seed}|${world.startedAt}`;
  const kept = nationKept.get(key);
  if (kept) return kept;
  const months = centuryMonths(world.startedAt, world.seed, p);
  const year = p("macroMonthsPerYear");
  const perJob = (rows: readonly (typeof months)[number][]) =>
    rows.reduce((n, row) => n + row.realOutput / row.payrollJobsThousands, 0) /
    rows.length;
  const grown =
    months.length >= year
      ? perJob(months.slice(-year)) / perJob(months.slice(0, year))
      : 1;
  const out = new Map(
    CLASSES.map(([name, row]) => [
      name,
      row.level * Math.max(grown, Number.MIN_VALUE) ** row.incomeExponent,
    ]),
  );
  if (nationKept.size > 64) nationKept.delete(nationKept.keys().next().value!);
  nationKept.set(key, out);
  return out;
}

/**
 * A county's 1925 base in one class of selling work: how much more or less of
 * it the county had than the country, set when the world is made (a log-normal
 * multiple with mean one, as spread as the record's counties).
 */
function base(seed: string, county: string, name: string, spread: number) {
  const u = Math.max(seededUnit(seed, `industry:${county}:${name}:a`), 1e-12);
  const v = seededUnit(seed, `industry:${county}:${name}:b`);
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.exp(spread * z - (spread * spread) / 2);
}

/** Every class's weight in one county (or the country, with no county). */
function classesIn(
  world: IndustryWorld,
  county: string | null,
): Map<string, number> {
  // stopgapId: SG-LABOR-industry-base-held-from-1925 (a county's 1925 base holds; its firms do not yet grow or lose it from their own sales)
  stopgap("SG-LABOR-industry-base-held-from-1925");
  const nation = nationalClasses(world);
  return new Map(
    CLASSES.map(([name, row]) => [
      name,
      nation.get(name)! *
        (county && row.tradable
          ? base(world.seed, county, name, row.tradable.spread)
          : 1),
    ]),
  );
}

/** Where a town's base was read from. */
export type TownEmploymentBasis = "county" | "state" | "national";

export interface TownEmploymentMix {
  readonly basis: TownEmploymentBasis;
  /** Private work by two-digit sector, as weights. */
  readonly sectors: ReadonlyMap<Sector, number>;
  /** Public work on the same scale as `sectors`. */
  readonly federal: number;
  readonly state: number;
  readonly local: ReadonlyMap<LocalGroup, number>;
}

function mixOf(
  classes: ReadonlyMap<string, number>,
  basis: TownEmploymentBasis,
): TownEmploymentMix {
  // stopgapId: SG-LABOR-public-jobs-national-split (state against local, and local government's staff by group, split as in the national record until the town's own budget lines hire)
  stopgap("SG-LABOR-public-jobs-national-split");
  const sectors = new Map<Sector, number>();
  let federal = 0;
  let stateLocal = 0;
  for (const [name, row] of CLASSES) {
    const weight = classes.get(name) ?? 0;
    if (row.public === "federal") federal += weight;
    else if (row.public) stateLocal += weight;
    else
      for (const [sector, share] of Object.entries(row.sectors ?? {}))
        sectors.set(
          sector as Sector,
          (sectors.get(sector as Sector) ?? 0) + weight * share,
        );
  }
  const stateShare = growth.stateShareOfStateLocal.value;
  const local = new Map<LocalGroup, number>(
    LOCAL_GROUPS.map((group) => [
      group,
      stateLocal *
        (1 - stateShare) *
        (growth.localGroups.shares as Record<string, number>)[group]!,
    ]),
  );
  return {
    basis,
    sectors,
    federal,
    state: stateLocal * stateShare,
    local,
  };
}

/**
 * The town's work: the country's shift in this world, moved by the base of
 * each county the town lies in, evenly (a county's size is not its share of
 * the town's jobs). Pure, and cheap after the first call.
 */
export function townEmploymentMix(
  town: EntityId,
  world: IndustryWorld,
): TownEmploymentMix {
  const place = corePlaceByJurisdictionId(town);
  const geoid = place?.sourceGeoid ?? null;
  const counties = geoid ? placeCountyGeoids(geoid) : [];
  if (counties.length > 0) {
    const sum = new Map<string, number>();
    for (const county of counties)
      for (const [name, weight] of classesIn(world, county))
        sum.set(name, (sum.get(name) ?? 0) + weight / counties.length);
    return mixOf(sum, "county");
  }
  const state = geoid?.slice(0, 2) ?? null;
  return state
    ? mixOf(classesIn(world, `state:${state}`), "state")
    : mixOf(classesIn(world, null), "national");
}

/* -------------------------------------------------------------------------- */
/* Workplaces and roles (GAME ASSUMPTION)                                      */
/** GAME ASSUMPTION: which workplaces stand for each sector, and in what shares. */
const SECTOR_WORKPLACES: Readonly<
  Record<Sector, readonly (readonly [string, number])[]>
> = {
  "11": [["farm", 1]],
  "21": [["quarry", 1]],
  "22": [["utility", 1]],
  "23": [["construction", 1]],
  "31": [["manufacturing", 1]],
  "42": [["wholesale", 1]],
  "44": [["retail", 1]],
  "48": [["trucking", 1]],
  "51": [["information", 1]],
  "52": [
    ["bank", 2],
    ["insurance", 1],
  ],
  "53": [["realty", 1]],
  "54": [["professional", 1]],
  "55": [["regional-office", 1]],
  "56": [["building-services", 1]],
  "61": [["private-school", 1]],
  "62": [
    ["hospital", 4],
    ["clinic", 3],
    ["care-home", 2],
  ],
  "71": [["recreation", 1]],
  "72": [
    ["restaurant", 6],
    ["inn", 1],
  ],
  "81": [
    ["repair", 3],
    ["personal-care", 2],
    ["congregation", 2],
    ["organizing", 1],
    ["union", 1],
    ["party-office", 1],
    ["campaign-staff", 1],
  ],
};

/** The other workplaces of a workplace's own private sector, with their shares of it. */
export function sectorSiblingWorkplaces(
  key: string,
): readonly (readonly [string, number])[] {
  const sector = Object.values(SECTOR_WORKPLACES).find((places) =>
    places.some(([place]) => place === key),
  );
  return sector?.filter(([place]) => place !== key) ?? [];
}

/** GAME ASSUMPTION: which local workplaces each major group works in. */
const LOCAL_GROUP_WORKPLACES: Readonly<
  Record<LocalGroup, readonly (readonly [string, number])[]>
> = {
  "11": [
    ["city-hall", 1],
    ["public-school", 1],
  ],
  "13": [["city-hall", 1]],
  "21": [["public-health", 1]],
  "25": [["public-school", 1]],
  "29": [["public-health", 1]],
  "31": [["public-health", 1]],
  "33": [
    ["police", 3],
    ["fire", 2],
  ],
  "37": [
    ["public-works", 1],
    ["public-school", 1],
  ],
  "43": [["city-hall", 1]],
  "47": [["public-works", 1]],
  "49": [["public-works", 1]],
  "53": [["public-works", 1]],
};

/**
 * Every workplace's share of the town's jobs: the work its counties grew in
 * this world, read as a shape (each sector's share), never as a count.
 */
export function townWorkplaceWeights(
  town: EntityId,
  world: IndustryWorld,
): ReadonlyMap<string, number> {
  const mix = townEmploymentMix(town, world);
  const weights = new Map<string, number>();
  const spread = (
    amount: number,
    places: readonly (readonly [string, number])[],
  ) => {
    const sum = places.reduce((total, [, share]) => total + share, 0);
    for (const [key, share] of places)
      weights.set(key, (weights.get(key) ?? 0) + (amount * share) / sum);
  };
  for (const [sector, amount] of mix.sectors)
    spread(amount, SECTOR_WORKPLACES[sector]);
  for (const [group, amount] of mix.local)
    spread(amount, LOCAL_GROUP_WORKPLACES[group]);
  spread(mix.state, [["state-office", 1]]);
  spread(mix.federal, [["post-office", 1]]);
  return weights;
}

/** A county's private work by two-digit sector, as weights, grown as a town's is. */
export function countySectorEmployment(
  countyGeoid: string,
  world: IndustryWorld,
): ReadonlyMap<string, number> {
  return mixOf(classesIn(world, countyGeoid), "county").sectors;
}
