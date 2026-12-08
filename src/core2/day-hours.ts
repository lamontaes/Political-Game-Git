/**
 * How long a person's own acts take, from their own day. The one read every
 * engine makes for an act's length (`actHours`): an act whose effortParameter
 * names a rule in `data/day-hours.json` takes a share of the person's open
 * day (`openDayHours`: the day less their sleep, their job's hours averaged
 * over its week, and their own and their home's upkeep), leaned by their
 * temperament toward the act's own kinds, plus, for care, hours for the need
 * of the person they care for. Any other key is a plain parameter. Two people
 * with different jobs, homes or temperaments spend different lengths on the
 * same act; the shares and weights are strengths fitted once so the played
 * world lands near the survey's hours (tests/src/core2/day-hours.test.ts).
 */
import rules from "./data/day-hours.json" with { type: "json" };
import { homeMinutesPerDay } from "./closeness";
import { reserveHours } from "./free-block";
import { dependentNeed } from "./modules/people";
import { stopgap } from "./stopgaps";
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
