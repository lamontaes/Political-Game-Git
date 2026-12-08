/**
 * How long a person's own acts take, from their own day. The one read every
 * engine makes for an act's length (`actHours`): an act whose effortParameter
 * names a rule in `src/core2/data/day-hours.json` takes a share of the person's open
 * day (`openDayHours`: the day less their sleep, their job's hours averaged
 * over its week, and their own and their home's upkeep), leaned by their
 * temperament toward the act's own kinds, plus, for care, hours for the need
 * of the person they care for. Any other key is a plain parameter. Two people
 * with different jobs, homes or temperaments spend different lengths on the
 * same act; the shares and weights are strengths fitted once so the played
 * world lands near the survey's hours (tests/src/core2/day-hours.test.ts).
 */
import rules from "./data/day-hours.json" with { type: "json" };
import { careNeedOf } from "./care-need";
import { closenessBetween, homeMinutesPerDay, homeUpkeep } from "./closeness";
import { daysBetween, daysBetweenText, makeIsoDate } from "./kernel/dates";
import { stopgap } from "./stopgaps";
import { registerActHours } from "./act-hours";
import { traitLeanBetween } from "./trait-decisions";
import type { ActionDefinition, CoreAPI, PersonState } from "./types";

interface LengthRule {
  openDayShareParameter?: string;
  needHoursParameter?: string;
  overKinds: readonly string[];
}

/** What an act's length reads: the world and its parameters. */
type DayReads = Pick<CoreAPI, "state" | "parameter">;

const ACTS = rules.acts as Readonly<Record<string, LengthRule>>;

/** The strengths an act's length reads, by its key (the key itself for a plain parameter). */
export function actLengthParameters(key: string): readonly string[] {
  const rule = ACTS[key];
  if (!rule) return [key];
  return [
    ...(rule.openDayShareParameter ? [rule.openDayShareParameter] : []),
    ...(rule.needHoursParameter ? [rule.needHoursParameter] : []),
    rules.traitWeightParameter,
  ];
}

/** Whether an act's length reads the person it is for (care), so it differs by target. */
export function actLengthReadsTarget(key: string): boolean {
  return ACTS[key]?.needHoursParameter !== undefined;
}

/**
 * The hours a day a person has open for their own acts: the day less their
 * sleep and their job's hours (`homeMinutesPerDay`), less their own and
 * their home's upkeep (`reserveHours`).
 */
export function openDayHours(
  api: DayReads,
  actor: Readonly<PersonState>,
): number {
  return Math.max(
    api.parameter("zero"),
    homeMinutesPerDay(api.state, actor.id) / api.parameter("minutesPerHour") -
      reserveHours(api, actor),
  );
}

/**
 * The hours this person's act takes. `definition` is the act; `targetId`
 * the person it is for (care reads that person's need). An act whose key is
 * not a length rule takes its parameter.
 */
export function actHours(
  api: DayReads,
  actor: Readonly<PersonState> | undefined,
  definition: Pick<ActionDefinition, "effortParameter" | "actKinds">,
  targetId?: string,
  open?: number,
): number {
  const key = definition.effortParameter;
  const rule = ACTS[key];
  if (!rule) return api.parameter(key);
  if (!actor) throw new Error(`The act length ${key} needs the person.`);
  const p = (name: string) => api.parameter(name);
  const day = open ?? openDayHours(api, actor);
  let hours = rule.openDayShareParameter
    ? p(rule.openDayShareParameter) * day
    : p("zero");
  if (rule.needHoursParameter && targetId)
    hours += p(rule.needHoursParameter) * dependentNeed(api, actor, targetId);
  stopgap(rules.traitStopgapId);
  const lean = traitLeanBetween(
    api.state,
    actor,
    definition.actKinds,
    rule.overKinds,
  );
  return Math.min(day, hours * Math.exp(p(rules.traitWeightParameter) * lean));
}

/**
 * A person's own upkeep a day (personal care beyond the sleep the schedule
 * reserves, and meals), from their own record and their home: their own
 * part, more for each other adult at home they eat with, less where a child
 * lives there (meals with children run shorter), more for each year past
 * adulthood, and more as their own health asks for care (`careNeedOf`, the
 * health engine's read). ATUS fits only how strongly age, health and the
 * household count, so the average adult lands near the survey's day; two
 * people of different age, health or home differ (CTO, #9747 05:40Z). The
 * parts are returned for dev mode's trace.
 */
export function ownUpkeep(
  api: Pick<CoreAPI, "state" | "parameter">,
  actor: Readonly<PersonState>,
): {
  base: number;
  household: number;
  age: number;
  careNeed: number;
  hours: number;
} {
  const p = (key: string) => api.parameter(key);
  const years =
    daysBetweenText(actor.birthDate, api.state.date) / p("daysPerMeanYear");
  const yearsGrown = Math.max(p("zero"), years - p("votingAge"));
  const careNeed = careNeedOf(api.state, actor.id);
  const base = p("ownUpkeepBaseHours");
  // The home they eat in: the other adults at table, and whether a child lives there.
  const home = homeUpkeep(api.state, actor.householdId);
  const adult = years >= p("votingAge");
  const otherAdults = Math.max(
    p("zero"),
    home.adults - (adult ? p("one") : p("zero")),
  );
  const children = home.members - home.adults - (adult ? p("zero") : p("one"));
  const household =
    p("ownUpkeepHoursPerOtherAdult") * otherAdults +
    (children > p("zero") ? p("ownUpkeepHoursWithChildren") : p("zero"));
  return {
    base,
    household,
    age: years,
    careNeed,
    hours:
      base +
      household +
      p("ownUpkeepHoursPerYear") * yearsGrown +
      p("ownUpkeepCareHours") * careNeed,
  };
}

/**
 * The person's daily hours of what the game does not model as acts: their
 * own upkeep (`ownUpkeep`) and, for an adult, their share of their home's
 * upkeep (`homeUpkeep`). School, work and care for the people at home are
 * acts or commitments of their own, so they are not reserved here.
 */
export function reserveHours(
  api: Pick<CoreAPI, "state" | "parameter">,
  actor: Readonly<PersonState>,
): number {
  const own = ownUpkeep(api, actor).hours;
  const adult =
    daysBetweenText(actor.birthDate, api.state.date) /
      api.parameter("daysPerMeanYear") >=
    api.parameter("votingAge");
  return adult
    ? own + homeUpkeep(api.state, actor.householdId).upkeepHoursPerAdult
    : own;
}

/**
 * How much care one relative at home asks of this person today, from 0 to
 * 1: a child by age, a grown relative by health and by how close the two
 * are. Zero for anyone not living at home or not alive.
 */
export function dependentNeed(
  api: Pick<CoreAPI, "state" | "parameter">,
  actor: Readonly<PersonState>,
  otherId: string,
): number {
  const zero = api.parameter("zero");
  const other = api.state.people.get(otherId);
  if (!other?.alive || other.householdId !== actor.householdId) return zero;
  const years =
    daysBetween(makeIsoDate(other.birthDate), makeIsoDate(api.state.date)) /
    api.parameter("daysPerMeanYear");
  const childNeed =
    api.parameter("one") - years / api.parameter("householdChildAgeYears");
  // A child needs care by age. A grown relative needs it by health, and how
  // much of it this person gives follows how close the two are.
  const need =
    childNeed > zero
      ? childNeed
      : careNeedOf(api.state, otherId) *
        closenessBetween(api.state, actor.id, otherId);
  return Math.max(zero, need);
}

registerActHours({
  actHours,
  actLengthReadsTarget,
  openDayHours,
  reserveHours,
});
