import pack from "../../data/research/health/chronic-condition-pack-2026.json" with { type: "json" };
import { stableHash } from "./kernel/ids";
import { MULTIPLIER_ONE } from "./health-hazard";

/**
 * The installed condition pack (Ruling 38): chronic conditions a person's
 * health record can hold, the strengths their onset is built from, and how
 * heavily each weighs on mortality strain. One data file holds every number:
 * data/research/health/chronic-condition-pack-2026.json. No published share
 * is stored or read (owner, Dec 7, 2026): a condition begins from causes. Each
 * year from the condition's start age a person's onset hazard (its strength,
 * shaped by age, moved by their household income fifth and, for the
 * conditions behavior drives, their conscientiousness) adds to a pull; they
 * hold the condition when the pull integrated over their own past years
 * reaches their own seeded line for it, as past-justice.ts does for arrests.
 * Seeded generation of who a person is; no roll decides what anyone does.
 */

type EntityId = string;

interface Strength {
  readonly value: number;
}

interface ConditionOnset {
  /** The first age onset is counted from. */
  readonly startAge?: number;
  /** A condition of childhood is held only below this age. */
  readonly belowAge?: number;
  /** A condition of birth: the pull a birth carries. */
  readonly atBirth?: Strength;
  /** A condition of childhood: the pull a child carries from the start age. */
  readonly atStart?: Strength;
  /** Yearly onset hazard at the start age for a middle-income person of ordinary conscientiousness. */
  readonly strengthPerYear?: Strength;
  /** How much the log hazard climbs each year of age (to the peak, if any). */
  readonly logPerYearOfAge?: Strength;
  readonly peakAge?: Strength;
  readonly logDeclinePerYearAfterPeak?: Strength;
  /** A condition held only while an onset falls within this many years. */
  readonly episodeYears?: Strength;
  /** Log hazard per income fifth below the world's middle. */
  readonly logPerIncomeFifth: Strength;
}

interface PackCondition {
  readonly key: string;
  readonly label: string;
  readonly infant?: boolean;
  /** A condition of childhood: held below its onset's `belowAge` only. */
  readonly childhood?: boolean;
  /** A condition that takes no severity grade or age factor. */
  readonly ungraded?: boolean;
  readonly onset: ConditionOnset;
  readonly mortalityWeight: { readonly value: number; readonly status: string };
}

export const CONDITION_PACK_KEY = pack.packKey;
export const CONDITION_PACK: readonly PackCondition[] =
  pack.conditions as unknown as readonly PackCondition[];

export function packCondition(key: string): PackCondition | null {
  return CONDITION_PACK.find((condition) => condition.key === key) ?? null;
}

/** The plain words a person's record uses for a pack condition. */
export function conditionLabel(key: string): string | null {
  return packCondition(key)?.label ?? null;
}

/** What moves one person's onset of a condition, beside their age. */
export interface ConditionCauses {
  /** Income fifths their household sits below the world's middle income (-2.5 to 2.5); zero when the world records none. */
  readonly incomeFifthsBelowMiddle: number;
  /** Their conscientiousness level (-2..2); zero when they carry none. */
  readonly conscientiousness: number;
}

/** The middle person: middle income, ordinary conscientiousness. */
export const MIDDLE_CAUSES: ConditionCauses = {
  incomeFifthsBelowMiddle: 0,
  conscientiousness: 0,
};

/** The integral of e^(k (x - from)) over [x0, x1]. */
function grown(k: number, from: number, x0: number, x1: number): number {
  if (x1 <= x0) return 0;
  if (k === 0) return x1 - x0;
  return (Math.exp(k * (x1 - from)) - Math.exp(k * (x0 - from))) / k;
}

/**
 * The onset pull a person of this age has built for a condition: their
 * yearly hazard integrated over the years that count (from the start age, or
 * over the last episode window), times their causes. `behaviorLogPerLevel`
 * is the condition's log hazard per conscientiousness level, for the
 * conditions behavior drives (src/core2/data/health.json behaviorConditions).
 */
export function conditionPull(
  condition: PackCondition,
  age: number,
  causes: ConditionCauses,
  behaviorLogPerLevel = 0,
): number {
  const onset = condition.onset;
  const moved = Math.exp(
    onset.logPerIncomeFifth.value * causes.incomeFifthsBelowMiddle +
      behaviorLogPerLevel * causes.conscientiousness,
  );
  if (onset.atBirth) return age < 1 ? onset.atBirth.value * moved : 0;
  const start = onset.startAge ?? 0;
  if (onset.atStart)
    return age >= start && age < (onset.belowAge ?? Infinity)
      ? onset.atStart.value * moved
      : 0;
  if (age <= start) return 0;
  const strength = onset.strengthPerYear?.value ?? 0;
  const k = onset.logPerYearOfAge?.value ?? 0;
  const peak = onset.peakAge?.value ?? Infinity;
  const decline = onset.logDeclinePerYearAfterPeak?.value ?? 0;
  const from = onset.episodeYears
    ? Math.max(start, age - onset.episodeYears.value)
    : start;
  // Rising (or flat) to the peak, then falling at the decline.
  const rising = grown(k, start, from, Math.min(age, peak));
  const atPeak = Math.exp(k * (peak - start));
  const falling =
    age > peak ? atPeak * grown(-decline, peak, Math.max(from, peak), age) : 0;
  return strength * moved * (rising + falling);
}

/**
 * The share (0 to 1) of people of this age and these causes who hold the
 * condition: one less the chance their own line lies past the pull. For
 * readers that count people with no lines of their own (the counted tier)
 * and for the band checks in tests.
 */
export function conditionShare(
  condition: PackCondition,
  age: number,
  causes: ConditionCauses = MIDDLE_CAUSES,
  behaviorLogPerLevel = 0,
): number {
  return (
    1 - Math.exp(-conditionPull(condition, age, causes, behaviorLogPerLevel))
  );
}

/** A person's own seeded line for a condition: the pull that must build before it begins (a unit exponential read at their stable key). */
export function conditionLine(
  seed: string,
  personId: EntityId,
  key: string,
): number {
  const hex = stableHash(
    JSON.stringify([CONDITION_PACK_KEY, seed, personId, key]),
  ).slice(0, 12);
  return -Math.log(1 - parseInt(hex, 16) / 16 ** 12);
}

/** A condition a person holds, and how far their pull has run past their line (0 to 1: near one, it began long ago or their causes weigh heavily). */
export interface HeldCondition {
  readonly key: string;
  readonly past: number;
}

/**
 * The conditions a person holds at this age: each whose pull from their own
 * causes has reached their own line. The same person, age and causes give
 * the same answer on any day.
 */
export function conditionsHeld(
  seed: string,
  personId: EntityId,
  age: number,
  causes: ConditionCauses,
  behaviorSlopes: ReadonlyMap<string, number> = new Map(),
): readonly HeldCondition[] {
  const held: HeldCondition[] = [];
  for (const condition of CONDITION_PACK) {
    const pull = conditionPull(
      condition,
      age,
      causes,
      behaviorSlopes.get(condition.key) ?? 0,
    );
    if (pull <= 0) continue;
    const line = conditionLine(seed, personId, condition.key);
    if (line <= pull) held.push({ key: condition.key, past: 1 - line / pull });
  }
  return held;
}

/**
 * Where a household's income sits among the world's household incomes, as
 * fifths below the middle (-2.5 for the richest, 2.5 for the poorest): its
 * place in the sorted list the world recorded. Null income is the middle.
 */
export function incomeFifthsBelowMiddle(
  income: number | null,
  sortedIncomes: readonly number[],
): number {
  if (income === null || !sortedIncomes.length) return 0;
  let low = 0;
  let high = sortedIncomes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sortedIncomes[middle]! < income) low = middle + 1;
    else high = middle;
  }
  let upper = low;
  while (upper < sortedIncomes.length && sortedIncomes[upper] === income)
    upper += 1;
  const rank = (low + upper) / 2 / sortedIncomes.length;
  return (0.5 - rank) * 5;
}

interface SeverityGrade {
  readonly key: string;
  readonly share: number;
  readonly weight: number;
}

/** The severity grades a held condition can carry, most severe first. */
export const SEVERITY_GRADES: readonly SeverityGrade[] =
  pack.severityGrades.grades;
const AGE_FACTOR = pack.ageFactor;

/**
 * The grade a person holds a condition at, from how far their pull has run
 * past their line (`HeldCondition.past`): the people whose causes weigh most,
 * or whose condition began longest ago, hold the severe grades, against the
 * grades' shares. A condition of birth or childhood carries no grade.
 */
export function conditionGrade(
  key: string,
  past: number,
): SeverityGrade | null {
  const condition = packCondition(key);
  if (condition?.infant || condition?.childhood || condition?.ungraded)
    return null;
  let above = 0;
  for (const grade of SEVERITY_GRADES) {
    above += grade.share;
    if (1 - past < above) return grade;
  }
  return SEVERITY_GRADES.at(-1)!;
}

/**
 * How much more a condition weighs when it is recorded at `age`: smoothly
 * from the young factor down to one, read once at recording.
 */
export function conditionAgeFactor(age: number): number {
  return (
    1 +
    (AGE_FACTOR.youngFactor - 1) /
      (1 + Math.exp((age - AGE_FACTOR.turnAge) / AGE_FACTOR.widthYears))
  );
}

/**
 * The weight and basis a condition is recorded with: its own weight, times
 * its grade's weight and the factor for the age it is recorded at.
 */
export function conditionHazard(
  held: HeldCondition,
  age: number,
): { readonly micros: number; readonly basis: string } {
  const condition = packCondition(held.key)!;
  const grade = conditionGrade(held.key, held.past);
  const factor = grade ? grade.weight * conditionAgeFactor(age) : 1;
  const weight = condition.mortalityWeight.value * factor;
  return {
    micros: Math.round(weight * MULTIPLIER_ONE),
    basis: grade
      ? `${CONDITION_PACK_KEY}: ${condition.label}, ${grade.key}, recorded at age ${Math.floor(age)}, multiplies mortality strain by ${weight.toFixed(2)} (PLACEHOLDER).`
      : `${CONDITION_PACK_KEY}: ${condition.label} multiplies mortality strain by ${weight} (${condition.mortalityWeight.status}).`,
  };
}
