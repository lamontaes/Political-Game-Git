// The federal day's world parts, in a module of their own with no imports. A federal part registers when
// its file loads (the president's file adds the Senate's votes on nominations), and that file and
// office-day-federal.ts import each other: a list declared inside office-day-federal.ts is not yet
// initialized when the president's file registers into it ("Cannot access 'worldParts' before
// initialization"). Here the list always exists before either file runs.
import type { CoreAPI } from "./types";

type WorldPart = (api: CoreAPI) => void;
export const worldParts: WorldPart[] = [];

/** A federal part adds what happens each day whoever the player controls (the Senate's votes on nominations). */
export function addFederalWorldPart(part: WorldPart): void {
  if (!worldParts.includes(part)) worldParts.push(part);
}

type DayPart = (api: CoreAPI, personId: string) => void;
export const dayParts: DayPart[] = [];

/** A federal part adds what it does each day for the controlled holder (the president's duties). */
export function addFederalDayPart(part: DayPart): void {
  if (!dayParts.includes(part)) dayParts.push(part);
}

/** One dated thing ahead of a federal officeholder. */
export interface FederalDuty {
  readonly id: string;
  readonly kind:
    | "chamber-session"
    | "daily-brief"
    | "budget-request"
    | "joint-address"
    | "nomination"
    | "nomination-vote";
  readonly date: string;
  /** What it is about: the chamber, or the cabinet post. */
  readonly subject: string;
}

type AheadPart = (
  api: CoreAPI,
  personId: string,
  date: string,
  first: boolean,
) => readonly Omit<FederalDuty, "id" | "date">[];
export const aheadParts: AheadPart[] = [];
/** A federal part adds what a date ahead holds for its officeholder (the president's duties); `first` is the first day asked. */
export function addFederalAhead(part: AheadPart): void {
  if (!aheadParts.includes(part)) aheadParts.push(part);
}
