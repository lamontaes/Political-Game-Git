/**
 * Every place other than the player's town keeps a coarse population (the
 * owner's two-level rule): counts of its workers by age and by job, read from
 * the same tables the player's town is built from, never a second simulation.
 * Nothing here is stored or stepped: the counts are a pure reading of the
 * place's population, the world's employment by age, its industry mix and
 * the world's pay for each kind of work, and a person met there is filled in
 * from them (`metResident`): the same person every time for the same world
 * seed, place and ordinal, with an age, a job and a wage the counts show.
 *
 * Estimate: the place's workers are the country tier's adult age bands, each
 * at the share of it the world's own opening month employs, scaled to the
 * place. Age and job are drawn
 * independently except that a role's minimum age is honored.
 */
import { SeededRng } from "./kernel/rng";
import { stableHash } from "./kernel/ids";
import { corePlaceByKey } from "./place-lookup";
import { parameter as p } from "./parameters";
import { TOWN_WORKPLACES, type Role } from "./town-workplaces";
import { townJobRate } from "./town-pay";
import { startingMinimumHourlyAt } from "./laws-resolve";
import { gameStartDate } from "./game-start";
import { openingEmploymentBands } from "./world-opening-scale";
import { placeReferencePopulation } from "./gov-rules/place-population";
import { townWorkplaceWeights } from "./modules/jobs";

/** Ages above the last row's start are drawn up to this age. */
const oldestAge = () => p("coarsePlaceOldestWorkingAge");
/** The percentile a met worker is paid at: the median of their occupation. */
const wagePercentile = () => p("coarsePlaceWagePercentile");

export interface CoarseAgeRow {
  readonly id: string;
  readonly minAge: number;
  /** Exclusive. */
  readonly maxAge: number;
  /** Workers in the place in this age row, fractional. */
  readonly workers: number;
}

export interface CoarseJobRow {
  readonly workplace: string;
  readonly title: string;
  readonly occupation: string;
  readonly minAge: number;
  /** Jobs of this kind in the place, fractional. */
  readonly count: number;
  /** Null where no published wage covers the occupation. */
  readonly hourlyMinor: number | null;
  readonly weeklyHours: number;
}

export interface CoarsePlace {
  readonly placeKey: string;
  readonly jurisdictionId: string;
  readonly residents: number;
  readonly workers: number;
  readonly ages: readonly CoarseAgeRow[];
  readonly jobs: readonly CoarseJobRow[];
  readonly basis: string;
}

const cache = new Map<string, CoarsePlace | null>();

function ageRowsOf(
  residents: number,
  seed: string,
  startedAt: string,
): { rows: CoarseAgeRow[]; basis: string } {
  return {
    rows: openingEmploymentBands(seed, startedAt).map((band, index, all) => ({
      id: band.id,
      minAge: band.ages[0],
      // The oldest band's workers are drawn up to the oldest working age.
      maxAge: index === all.length - 1 ? oldestAge() : band.ages[1] + 1,
      workers: residents * band.residentShare * band.employedShare,
    })),
    basis:
      "the country tier's adult age bands at the world's own opening employment, scaled by the place's population",
  };
}

/** A place's coarse population, or null where the place has no Census population. */
export function coarsePlace(
  placeKey: string,
  seed: string,
): CoarsePlace | null {
  // Its jobs and pay are this world's (drawn from the seed), so the cache is per world.
  const cacheKey = `${seed}|${placeKey}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;
  const place = corePlaceByKey(placeKey);
  const geoid = place?.sourceGeoid;
  const residents = geoid
    ? placeReferencePopulation(geoid, seed)?.value
    : undefined;
  if (!place || !geoid || !residents || residents <= 0) {
    cache.set(cacheKey, null);
    return null;
  }
  const jurisdictionId = place.context.jurisdiction.id;
  // Built from the place's opening, before its own world runs.
  const startedAt = gameStartDate();
  const { rows, basis } = ageRowsOf(residents, seed, startedAt);
  const workers = rows.reduce((sum, row) => sum + row.workers, 0);
  const weights = townWorkplaceWeights(jurisdictionId, { seed, startedAt });
  const weightTotal = [...weights.values()].reduce(
    (sum, value) => sum + Math.max(0, value),
    0,
  );
  const jobs: CoarseJobRow[] = [];
  // The starting law's minimum.
  const minimum = startingMinimumHourlyAt(seed, placeKey, startedAt);
  for (const workplace of TOWN_WORKPLACES) {
    const weight = Math.max(0, weights.get(workplace.key) ?? 0);
    if (weight <= 0 || weightTotal <= 0) continue;
    const roleTotal = workplace.roles.reduce((sum, r) => sum + r.weight, 0);
    for (const role of workplace.roles as readonly Role[]) {
      const median = townJobRate(role.occupation, wagePercentile(), minimum, {
        seed,
        startedAt,
      });
      jobs.push({
        workplace: workplace.key,
        title: role.title,
        occupation: role.occupation,
        minAge: role.minAge ?? 0,
        count: (workers * (weight / weightTotal) * role.weight) / roleTotal,
        hourlyMinor: median?.hourlyMinor ?? null,
        weeklyHours: role.hours
          ? (role.hours[0] + role.hours[1]) / 2
          : p("fullTimeWeeklyHours"),
      });
    }
  }
  const result: CoarsePlace = {
    placeKey,
    jurisdictionId,
    residents,
    workers,
    ages: rows,
    jobs,
    basis,
  };
  cache.set(cacheKey, result);
  return result;
}

export interface MetResident {
  readonly age: number;
  readonly ageRowId: string;
  readonly job: CoarseJobRow;
}

const pick = <T>(
  rows: readonly T[],
  weight: (row: T) => number,
  position: number,
): T | undefined => {
  const total = rows.reduce((sum, row) => sum + weight(row), 0);
  if (total <= 0) return undefined;
  let edge = position * total;
  for (const row of rows) {
    edge -= weight(row);
    if (edge < 0) return row;
  }
  return rows[rows.length - 1];
};

/**
 * The `ordinal`th worker met in a place, drawn from its counts: an age row by
 * its workers, an age within it, then a job among those open at that age by
 * its count. Seeded from the world, the place and the ordinal, so the same
 * person comes back every time; who exists is generated, not rolled for what
 * they do.
 */
export function metResident(
  coarse: CoarsePlace,
  worldSeed: string,
  key: string,
): MetResident | undefined {
  const rng = new SeededRng(
    `coarse-resident:${stableHash(`${worldSeed}:${coarse.placeKey}:${key}`)}`,
  );
  const band = pick(coarse.ages, (row) => row.workers, rng.next());
  if (!band) return undefined;
  const age = Math.min(
    oldestAge(),
    band.minAge + rng.integer(0, Math.max(1, band.maxAge - band.minAge)),
  );
  const job = pick(
    coarse.jobs.filter((row) => row.minAge <= age),
    (row) => row.count,
    rng.next(),
  );
  if (!job) return undefined;
  return { age, ageRowId: band.id, job };
}

/** The work a person met in a coarse place holds, as their identity keeps it. */
export interface CountedWork {
  readonly workplace: string;
  readonly title: string;
  readonly occupation: string;
  readonly hourlyMinor: number | null;
  readonly weeklyHours: number;
}

/** A met resident's job, as the work a filled-in identity keeps. */
export function metWork(met: MetResident): CountedWork {
  return {
    workplace: met.job.workplace,
    title: met.job.title,
    occupation: met.job.occupation,
    hourlyMinor: met.job.hourlyMinor,
    weeklyHours: met.job.weeklyHours,
  };
}

/**
 * The work a person who lives in another town holds, from that town's counts
 * (`metResident`): the one rule every fill-in of a person far from the played
 * town uses (a running mate offered, a cabinet pick, a person met on a trip),
 * so nobody filled in there is jobless by default. Seeded by the world, the
 * town and `key`, so the same person holds the same work every time. None
 * where the town keeps no counts.
 */
export function workFromHome(
  seed: string,
  homeKey: string,
  key: string,
): CountedWork | undefined {
  const coarse = coarsePlace(homeKey, seed);
  const met = coarse ? metResident(coarse, seed, key) : undefined;
  return met ? metWork(met) : undefined;
}
