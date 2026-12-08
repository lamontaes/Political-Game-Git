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
 * The police a patrol month row says the town has: the patrol engine's paid
 * hours (its staff's, limited by what the lines in force pay), and the
 * officers those hours are at its staff's own hours each. A department with
 * no one on it has no hours.
 */
export function fundedPolice(patrol: PatrolMonth | undefined): {
  hours: number;
  officers: number;
} {
  if (!patrol || patrol.staff <= 0 || patrol.staffHours <= 0)
    return { hours: 0, officers: 0 };
  return {
    hours: patrol.hours,
    officers: patrol.hours / (patrol.staffHours / patrol.staff),
  };
}
