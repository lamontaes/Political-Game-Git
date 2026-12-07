/**
 * The one reading of what a place's police can do with the reports they get,
 * shared by public safety (arrests) and the crime engine (whether a victim
 * bothers to tell the police): the hours the police lines buy (the patrol
 * engine's month row) and the share of a kind's reports those hours clear.
 */
import parameters from "./data/public-safety/parameters.json" with { type: "json" };
import type { PatrolMonth } from "./modules/police-patrol";
import type { CoreAPI } from "./types";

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
 * The police a patrol month row says the town's lines buy: the line's wage
 * money at the department's own pay an hour (its staff's pay over their
 * hours), and the officers those hours are at its staff's own hours each.
 * Where no budget is in force the staff's paid hours stand; a department with
 * no one on it has no pay to read and buys nothing.
 */
export function fundedPolice(
  api: CoreAPI,
  patrol: PatrolMonth | undefined,
): {
  hours: number;
  officers: number;
} {
  if (!patrol || patrol.staff <= 0 || patrol.staffHours <= 0)
    return { hours: 0, officers: 0 };
  // stopgapId: SG-JUSTICE-police-hours-from-line-money
  api.stopgap("SG-JUSTICE-police-hours-from-line-money");
  const hoursEach = patrol.staffHours / patrol.staff;
  if (patrol.lineWagesMinor === null || patrol.staffPayMinor <= 0)
    return { hours: patrol.hours, officers: patrol.hours / hoursEach };
  const hours =
    patrol.lineWagesMinor / (patrol.staffPayMinor / patrol.staffHours);
  return { hours, officers: hours / hoursEach };
}
