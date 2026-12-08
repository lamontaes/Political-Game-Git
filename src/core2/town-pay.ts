/**
 * What a town job pays: where the occupation's pay sits against an hour of the nation's average
 * pay (`TOWN_PAY_SHAPE`, a relationship calibrated on BLS OEWS), times this world's own average
 * pay on its first day (`dollarsOfPayHours`), where a worker sits in that spread by tenure, the
 * minimum-wage floor and the hours a role is paid for (owner, Dec 7, 2026: "no real figures in my
 * game. Every number comes from the world's own simulation, run from 1925"). No area's published
 * wage is read and no seed moves a published figure: worlds differ because their economies did.
 * The opening's jobs read it to set their pay, and play moves it with the place's pay level.
 */
import { TOWN_JOB_SOC } from "./reference/town-job-soc";
import { TOWN_PAY_SHAPE } from "./reference/town-pay-shape";
import { parameter as p } from "./parameters";
import { stopgap } from "./stopgaps";
import { dollarsOfPayHours } from "./world-opening-scale";

export const HOURS_PER_YEAR = 2_080;

const PERCENTILE_POINTS = [10, 25, 50, 75, 90] as const;
type Cells = readonly (number | null)[];

/** The world a wage is paid in: its seed and the day it starts, which fix its own pay level. */
export interface PayWorld {
  readonly seed: string;
  readonly startedAt: string;
}

/** The annual dollars of one year of this world's average pay. */
function averageYear(world: PayWorld): number {
  return dollarsOfPayHours(HOURS_PER_YEAR, world.seed, world.startedAt);
}

/**
 * GAME ASSUMPTION, labeled: where a worker sits in their occupation's wage distribution. A new
 * hire starts at the starting percentile and moves toward the ending one over the tenure years at
 * the employer. Recorded credentials select actual paid peers for an observed hourly mean, never a
 * fixed degree premium.
 */
export function townPayPercentile(tenureYears: number): number {
  const start = p("townPayStartPercentile");
  const end = p("townPayEndPercentile");
  const years = p("townPayTenureYears");
  return start + (end - start) * Math.min(1, Math.max(0, tenureYears) / years);
}

/** The share of a year of average pay at `percentile` in the cells, or null when BLS withheld it. */
function interpolate(cells: Cells, percentile: number): number | null {
  for (let i = 0; i + 1 < PERCENTILE_POINTS.length; i += 1) {
    const low = PERCENTILE_POINTS[i]!;
    const high = PERCENTILE_POINTS[i + 1]!;
    if (percentile < low || percentile > high) continue;
    const a = cells[i];
    const b = cells[i + 1];
    if (a === null || a === undefined || b === null || b === undefined)
      return null;
    return a + ((b - a) * (percentile - low)) / (high - low);
  }
  return null;
}

/**
 * The median annual wage for `occupation` in this world: the occupation's place against average
 * pay times the world's own average pay; null for an occupation the relationship has no row for.
 */
export function nationalMedianAnnualWage(
  occupation: string,
  world: PayWorld,
): number | null {
  const soc = TOWN_JOB_SOC[occupation];
  const median = soc
    ? TOWN_PAY_SHAPE[soc]?.[PERCENTILE_POINTS.indexOf(50)]
    : undefined;
  return median === null || median === undefined
    ? null
    : median * averageYear(world);
}

export interface TownJobRate {
  readonly soc: string;
  readonly percentile: number;
  /** Cents an hour, after the minimum-wage floor. */
  readonly hourlyMinor: number;
  readonly floored: boolean;
}

/**
 * What a job classified as `occupation` pays an hour in this world for a worker at `percentile`;
 * null when the occupation has no row. Every place in a world opens on the nation's pay for the
 * work (stopgap `SG-LABOR-pay-place-level-national`): a place's own level comes from its state's
 * economy once the regional economy runs from 1925, and in play from the place's pay level.
 */
export function townJobRate(
  occupation: string | null,
  percentile: number,
  /** The minimum wage where the job is, in dollars an hour: the law in force in play (`minimumHourlyAt`, wage-floor.ts), the starting law at an opening (`startingMinimumHourlyAt`, laws-in-force.ts). Null where no floor stands (a world whose history set none): the job pays its market rate. */
  minimum: number | null,
  world: PayWorld,
): TownJobRate | null {
  const soc = occupation ? TOWN_JOB_SOC[occupation] : undefined;
  const cells = soc ? TOWN_PAY_SHAPE[soc] : undefined;
  if (!soc || !cells) return null;
  const share = interpolate(cells, percentile);
  if (share === null) return null;
  // stopgapId: SG-LABOR-pay-place-level-national
  stopgap("SG-LABOR-pay-place-level-national");
  const hourly = (share * averageYear(world)) / HOURS_PER_YEAR;
  return {
    soc,
    percentile,
    hourlyMinor: Math.round(
      (minimum === null ? hourly : Math.max(hourly, minimum)) * 100,
    ),
    floored: minimum !== null && hourly < minimum,
  };
}

/** The hours a week a town job is paid for. */
export function weeklyHoursOf(role: {
  readonly timeDemand: {
    readonly expectedWeekly: {
      readonly minimumHours: number;
      readonly maximumHours: number;
    };
  };
}): number {
  const { minimumHours, maximumHours } = role.timeDemand.expectedWeekly;
  return (minimumHours + maximumHours) / 2;
}
