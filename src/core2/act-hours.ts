/**
 * How long a person's act takes, and the hours of their day it leaves open:
 * the reads the core's choice and life step ask of the people engine's day
 * (day-hours.ts), which registers them when it loads (state.ts loads it
 * through opening-ties.ts). A file of its own so the core reads a person's
 * day without importing an engine.
 */
import type { ActionDefinition, CoreAPI, PersonState } from "./types";

type DayReads = Pick<CoreAPI, "state" | "parameter">;

interface ActHoursReads {
  actHours(
    api: DayReads,
    actor: Readonly<PersonState> | undefined,
    definition: Pick<ActionDefinition, "effortParameter" | "actKinds">,
    targetId?: string,
    open?: number,
  ): number;
  actLengthReadsTarget(key: string): boolean;
  openDayHours(api: DayReads, actor: Readonly<PersonState>): number;
  reserveHours(api: DayReads, actor: Readonly<PersonState>): number;
}

let reads: ActHoursReads | undefined;

/** The people engine's day (day-hours.ts) registers its reads. */
export function registerActHours(engine: ActHoursReads): void {
  reads = engine;
}

function engine(): ActHoursReads {
  if (!reads)
    throw new Error("The people engine's day (day-hours.ts) is not loaded.");
  return reads;
}

/** The hours this person's act takes (day-hours.ts). */
export function actHours(
  api: DayReads,
  actor: Readonly<PersonState> | undefined,
  definition: Pick<ActionDefinition, "effortParameter" | "actKinds">,
  targetId?: string,
  open?: number,
): number {
  return engine().actHours(api, actor, definition, targetId, open);
}

/** Whether an act's length reads the person it is for (day-hours.ts). */
export function actLengthReadsTarget(key: string): boolean {
  return engine().actLengthReadsTarget(key);
}

/** The hours a day a person has open for their own acts (day-hours.ts). */
export function openDayHours(
  api: DayReads,
  actor: Readonly<PersonState>,
): number {
  return engine().openDayHours(api, actor);
}

/** The hours a day a person keeps for their own and their home's upkeep (day-hours.ts). */
export function reserveHours(
  api: DayReads,
  actor: Readonly<PersonState>,
): number {
  return engine().reserveHours(api, actor);
}
