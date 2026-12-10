/**
 * How much care a person's health asks (`careNeedOf`), read from the health
 * engine's runtime (modules/health.ts writes it and saves it as the
 * "health-runtime" part). Kept apart from the health engine so the reads of a
 * person's day (day-hours.ts) need not import the engine.
 */
import { MULTIPLIER_ONE } from "./health-hazard";
import { parameter } from "./parameters";
import type { HealthRuntime } from "./modules/health";
import type { CoreState, PersonId } from "./types";

/** The health engine's runtime, by world. */
export const healthRuntimes = new WeakMap<object, HealthRuntime>();

/**
 * How much care a person's health asks of the people close to them today,
 * from 0 up toward 1. A serious illness under way asks for all of it. Short
 * of that, held conditions ask for a share that grows with their combined
 * hazard weight above ordinary health (the weight that sets the onset):
 * excess / (excess + the excess that asks for half). A sliding scale; no
 * threshold, and nothing here rolls a die. Zero for someone with no health
 * record, or where the health module is not installed.
 */
export function careNeedOf(
  state: Readonly<CoreState>,
  personId: PersonId,
): number {
  const row = healthRuntimes.get(state);
  const zero = parameter("zero", state.data.parameters);
  if (!row) return zero;
  if (row.cases.get(personId)?.onsetEventId)
    return parameter("one", state.data.parameters);
  const plan = row.plans.get(personId);
  if (!plan) return zero;
  const excess = Math.max(zero, plan.micros / MULTIPLIER_ONE - 1);
  return (
    excess /
    (excess + parameter("careNeedHalfExcessHazard", state.data.parameters))
  );
}
