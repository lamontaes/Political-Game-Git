/**
 * The patrol engine's month rows as other engines read them: a place's row
 * for a month (`patrolMonth`), and its police as a row would hold them today
 * (`patrolToday`, which modules/police-patrol.ts registers when it loads). A
 * file of its own so the crime engine can read police hours without
 * importing the patrol engine, which reads the budgets, jobs and residents.
 */
import type { CoreAPI, CoreState } from "./types";

export const PATROL_MODULE_ID = "core2-patrol-v1";

export interface PatrolMonth {
  /** patrol:<place>:<month> */
  id: string;
  placeId: string;
  month: string;
  date: string;
  /** The governments whose police line pays the place's police. */
  governmentIds: string[];
  /** People on the police line (a counted job for its heads). */
  staff: number;
  /** Hours the staff's jobs are paid for this month. */
  staffHours: number;
  /** What the staff are paid this month, in minor units. */
  staffPayMinor: number;
  /** The month's wage money the police lines in force send the town (each at the town's share of its government's people), in minor units (null where no budget is in force). */
  lineWagesMinor: number | null;
  /** Patrol hours: the staff's hours, limited by what the line's wages pay. */
  hours: number;
}

/** The patrol engine's month rows. */
export const patrolTable = (api: CoreAPI) =>
  api.moduleState(PATROL_MODULE_ID).table("months");

/** A place's patrol-hours row for a month (YYYY-MM), by its id. */
export function patrolMonth(
  api: CoreAPI,
  placeId: string,
  month: string,
): PatrolMonth | undefined {
  if (!(api.state as CoreState).modules.has(PATROL_MODULE_ID)) return undefined;
  return patrolTable(api).get(`patrol:${placeId}:${month}`) as unknown as
    PatrolMonth | undefined;
}

type PatrolToday = (api: CoreAPI, placeId: string) => PatrolMonth | undefined;

let today: PatrolToday | undefined;

/** The patrol engine registers its read of a place's police today. */
export function registerPatrolToday(read: PatrolToday): void {
  today = read;
}

/**
 * A place's police as a month row would hold them today, without writing
 * it (modules/police-patrol.ts `patrolToday`, registered when that file
 * loads; the world's module list loads it).
 */
export function patrolToday(
  api: CoreAPI,
  placeId: string,
): PatrolMonth | undefined {
  if (!today)
    throw new Error("The patrol engine (police-patrol.ts) is not loaded.");
  return today(api, placeId);
}
