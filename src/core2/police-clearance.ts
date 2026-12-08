/**
 * The one reading of what a place's police can do with the reports they get,
 * shared by public safety (arrests) and the crime engine (whether a victim
 * bothers to tell the police): the hours the police are paid for (the patrol
 * engine's month row) and the share of a kind's reports those hours clear.
 */
import parameters from "./data/public-safety/parameters.json" with { type: "json" };
import type { PatrolMonth } from "./modules/police-patrol";

const PARAMS = parameters.parameters as unknown as Readonly<
  Record<string, { readonly value: number }>
>;

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/**
 * The share of an offense's reported crimes the police clear:
 * 1 - exp(-strength x hours per report). The hours are the world's own (what
 * the police lines pay), the reports its own people's; the strength is how
 * strongly police time clears a report. Offenses are assault, robbery,
 * burglary and property.
 */
export const clearedShare = (offense: string, hoursPerReport: number): number =>
  1 -
  Math.exp(
    -(PARAMS[`clearancePerHourPerReport${cap(offense)}`]?.value ?? 0) *
      hoursPerReport,
  );

/**
 * The police hours a patrol month row says the town has: the patrol engine's
 * paid hours (its staff's, limited by what the lines in force pay). A
 * department with no one on it has no hours.
 */
export function fundedPoliceHours(patrol: PatrolMonth | undefined): number {
  return !patrol || patrol.staff <= 0 || patrol.staffHours <= 0
    ? 0
    : patrol.hours;
}

/**
 * The officers the lines in force pay for (the department's authorized
 * strength): the line's wage money at the department's own pay a head. The
 * outcome web reads this as the town's police, so a raise or a cut moves
 * crime when the line moves, and a department still hiring up to its line
 * (a world's opening months) is not read as police multiplying. A department
 * with no line, or no one on it to read a pay from, stands at its staff.
 */
export function authorizedOfficers(patrol: PatrolMonth | undefined): number {
  if (!patrol || patrol.staff <= 0) return 0;
  if (patrol.lineWagesMinor === null || patrol.staffPayMinor <= 0)
    return patrol.staff;
  return (patrol.lineWagesMinor * patrol.staff) / patrol.staffPayMinor;
}
