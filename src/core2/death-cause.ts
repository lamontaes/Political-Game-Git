/**
 * What a death was. One rule for both tiers: a full person's death
 * (modules/health.ts) and a counted person's (births-counted.ts) take a cause
 * from the hazard each cause bears on them at their age, over the all-cause
 * chance of dying at that age (data/health/death-causes.json; the life-table
 * shape in health-mortality-table.ts). An overdose follows the person's own
 * record: a full person holding the substance-use-disorder condition carries
 * the per-holder hazard, one who does not carries none, and a counted person
 * carries it times the condition pack's own share holding it at their age.
 * The outcome web's factor for each cause (every web outcome the cause reads:
 * firearm homicide reads the youth firearm deaths and the crime outcome of the
 * stand-your-ground and permit laws) multiplies that cause's share, so the
 * death hazard rises by the share the web moved.
 *
 * The cause is assigned, never rolled: every death adds each cause's share
 * to the place's carry for the age band, and the death takes the cause the
 * band is owed the most among those that bear on the person (ties by cause
 * id), paying one back. A person with the substance-use-disorder condition
 * takes an overdose first whenever the band is owed one.
 */
import causeData from "./data/health/death-causes.json" with { type: "json" };
import { conditionShare, MIDDLE_CAUSES, packCondition } from "./condition-pack";
import { ssa2023AnnualProbability } from "./health-mortality-table";
import { keptDeathCauses, registerOpeningReader } from "./outcome-web-model";
import { webDayCache, webReach, type Subject } from "./outcome-web-reach";
import { registerWorldMapPart } from "./snapshot";
import type { CoreAPI, CoreState } from "./types";

export const OTHER_CAUSE = "other";
export const OVERDOSE_CAUSE = "drug-overdose";
/** The event fact a death carries its cause under. */
export const DEATH_CAUSE_FACT_KEY = "causeOfDeath";
export const SUBSTANCE_CONDITION = "substance-use-disorder";
const HALF = 2;
const PER_HUNDRED_THOUSAND = 100_000;
/** The age the condition and rising shapes are measured from. */
const SHAPE_AGE = 30;

/** How strongly a cause bears on a person, per year, by age. */
type Hazard =
  | {
      readonly kind: "condition";
      readonly condition: string;
      readonly perHolderPerYearAt30: number;
      readonly logPerYearFrom30: number;
      readonly logPerYearSquaredFrom30: number;
    }
  | {
      readonly kind: "rising";
      readonly perYearAt30: number;
      readonly logPerYearOfAge: number;
      /** The age by which half the hazard has arrived, and the span of the turn. */
      readonly riseAge: number;
      readonly riseSpreadYears: number;
    }
  | {
      readonly kind: "rise-and-bump";
      readonly perYearAfterRise: number;
      readonly riseAge: number;
      readonly riseSpreadYears: number;
      readonly bumpSize: number;
      readonly bumpAge: number;
      readonly bumpSpreadYears: number;
    };
/** A web outcome a cause reads, and the ages it lands on (every age where null). */
interface CauseRead {
  readonly measure: string;
  readonly ages: { readonly min: number; readonly max: number } | null;
}
interface CauseRow {
  readonly id: string;
  readonly reads: readonly CauseRead[];
  readonly hazard: Hazard;
}
const CAUSES = (causeData.causes as readonly CauseRow[])
  .slice()
  .sort((a, b) => (a.id < b.id ? -1 : 1));
const BAND_EDGES = causeData.carryBandEdges as readonly number[];

/** Every cause id a death can carry, in tie order. */
export const DEATH_CAUSE_IDS: readonly string[] = [
  ...CAUSES.map((cause) => cause.id),
  OTHER_CAUSE,
].sort();

/** The carry's age band an age falls in. */
export function ageBandOf(age: number): number {
  const at = BAND_EDGES.findIndex((edge) => age < edge);
  return at < 0 ? BAND_EDGES.length : at;
}

const lifeTable = new Map<number, number>();
const allCauseProbability = (whole: number) => {
  let found = lifeTable.get(whole);
  if (found === undefined) {
    found =
      (Number(ssa2023AnnualProbability(Math.min(whole, 119), "male")) +
        Number(ssa2023AnnualProbability(Math.min(whole, 119), "female"))) /
      HALF;
    lifeTable.set(whole, found);
  }
  return found;
};

/**
 * The hazard a cause bears per year at a whole age. `holds` is the share of
 * the person holding the condition a condition-kind cause follows: one or
 * zero for a full person's record, the pack's share for a counted person.
 */
function hazardAt(hazard: Hazard, whole: number, holds: number): number {
  switch (hazard.kind) {
    case "condition": {
      const from = whole - SHAPE_AGE;
      return (
        holds *
        hazard.perHolderPerYearAt30 *
        Math.exp(
          hazard.logPerYearFrom30 * from -
            hazard.logPerYearSquaredFrom30 * from * from,
        )
      );
    }
    case "rising":
      return (
        (hazard.perYearAt30 *
          Math.exp(hazard.logPerYearOfAge * (whole - SHAPE_AGE))) /
        (1 + Math.exp(-(whole - hazard.riseAge) / hazard.riseSpreadYears))
      );
    case "rise-and-bump":
      return (
        (hazard.perYearAfterRise /
          (1 + Math.exp(-(whole - hazard.riseAge) / hazard.riseSpreadYears))) *
        (1 +
          hazard.bumpSize *
            Math.exp(
              -0.5 * ((whole - hazard.bumpAge) / hazard.bumpSpreadYears) ** 2,
            ))
      );
  }
}

/**
 * A kept outcome's rate per 100,000 people a year as this engine's own
 * hazards make it: each cause the outcome counts (outcome-web.json
 * `deathCauses`), at each whole age it counts weighted alike, before the web
 * moves any. The outcome web opens the youth firearm measures here, and the
 * public-safety engine reads it where the web keeps none. Zero for an outcome
 * this engine does not make.
 */
export function deathCauseRate(measure: string): number {
  const counted = keptDeathCauses(measure);
  if (!counted) return 0;
  const rows = CAUSES.filter((cause) => counted.causes.includes(cause.id));
  let sum = 0,
    ages = 0;
  for (let whole = counted.ages.min; whole < counted.ages.max; whole += 1) {
    ages += 1;
    for (const cause of rows)
      sum += hazardAt(cause.hazard, whole, countedHolding(cause.hazard, whole));
  }
  return ages ? (sum / ages) * PER_HUNDRED_THOUSAND : 0;
}
registerOpeningReader("death-cause", (_api, _placeId, measure) =>
  deathCauseRate(measure),
);

/** The share of people at an age holding a condition-kind cause's condition, from the pack's own onset model. */
const holdingCache = new Map<string, number>();
function countedHolding(hazard: Hazard, whole: number): number {
  if (hazard.kind !== "condition") return 1;
  const key = `${hazard.condition}|${whole}`;
  let found = holdingCache.get(key);
  if (found === undefined) {
    const condition = packCondition(hazard.condition);
    found = condition ? conditionShare(condition, whole, MIDDLE_CAUSES) : 0;
    holdingCache.set(key, found);
  }
  return found;
}

/** Each cause's share of one death at a whole age, given what the person holds, with the rest as `other`. */
function sharesFor(
  whole: number,
  holds: (cause: CauseRow) => number,
): Record<string, number> {
  const all = allCauseProbability(whole);
  const raw = CAUSES.map((cause) =>
    Math.min(1, hazardAt(cause.hazard, whole, holds(cause)) / all),
  );
  const sum = raw.reduce((n, share) => n + share, 0);
  const squeeze = sum > 1 ? 1 / sum : 1;
  const shares: Record<string, number> = {};
  CAUSES.forEach((cause, i) => (shares[cause.id] = raw[i]! * squeeze));
  shares[OTHER_CAUSE] = Math.max(0, 1 - sum * squeeze);
  return shares;
}

const baseCache = new Map<number, Readonly<Record<string, number>>>();
/**
 * Each cause's share of deaths at a whole age before the web moves any, for
 * a person whose own records are not read (a counted person: a condition-kind
 * cause at the pack's share holding it), with the rest as `other`.
 */
export function baseCauseShares(age: number): Readonly<Record<string, number>> {
  const whole = Math.max(0, Math.floor(age));
  let found = baseCache.get(whole);
  if (!found) {
    found = sharesFor(whole, (cause) => countedHolding(cause.hazard, whole));
    baseCache.set(whole, found);
  }
  return found;
}

/**
 * The same shares for a full person whose substance-use-disorder record is
 * read: the overdose cause at the per-holder hazard when they hold it, at
 * none when they do not.
 */
export function ownCauseShares(
  age: number,
  substanceUse: boolean,
): Readonly<Record<string, number>> {
  const whole = Math.max(0, Math.floor(age));
  return sharesFor(whole, (cause) =>
    cause.hazard.kind === "condition" &&
    cause.hazard.condition === SUBSTANCE_CONDITION
      ? substanceUse
        ? 1
        : 0
      : 1,
  );
}

export interface CauseMix {
  /** The multiplier on the death hazard from the causes the web moved (1 where nothing moves). */
  readonly factor: number;
  /** Each cause's share of the deaths now, after the web, adding to one. */
  readonly shares: Readonly<Record<string, number>>;
  /** The web factor on each cause's outcome. */
  readonly causeFactors: Readonly<Record<string, number>>;
  /** The first web month row a cause's factor stands on, or null. */
  readonly recordId: string | null;
}

/**
 * The web's factor on every cause for a person of this age and income fifth,
 * cached by place, age and fifth for the day. The hazard factor is the base
 * shares times these, with the rest at one.
 */
export function causeMix(
  api: CoreAPI,
  placeId: string,
  age: number,
  incomeFifth?: number,
): CauseMix {
  const cache = webDayCache<CauseMix>(api, "cause-mix");
  const whole = Math.max(0, Math.floor(age));
  const key = `${placeId}|${whole}|${incomeFifth ?? "-"}`;
  const found = cache.get(key);
  if (found) return found;
  const subject: Subject = {
    age: whole,
    ...(incomeFifth === undefined ? {} : { incomeFifth }),
  };
  const base = baseCauseShares(whole);
  const causeFactors: Record<string, number> = {};
  let recordId: string | null = null;
  let factor = 1;
  for (const cause of CAUSES) {
    // Each outcome the cause reads moves it at its ages; the factors multiply.
    let moved = 1;
    for (const read of cause.reads) {
      if (read.ages && (whole < read.ages.min || whole >= read.ages.max))
        continue;
      const reach = webReach(api, placeId, read.measure, subject);
      moved *= reach.factor;
      if (reach.factor !== 1) recordId ??= reach.recordId;
    }
    causeFactors[cause.id] = moved;
    factor += base[cause.id]! * (moved - 1);
  }
  const shares: Record<string, number> = {
    [OTHER_CAUSE]: base[OTHER_CAUSE]! / factor,
  };
  for (const cause of CAUSES)
    shares[cause.id] = (base[cause.id]! * causeFactors[cause.id]!) / factor;
  const result: CauseMix = { factor, shares, causeFactors, recordId };
  cache.set(key, result);
  return result;
}

/** A person's own shares moved by the place's web factors, adding to one. */
function ownMix(
  own: Readonly<Record<string, number>>,
  mix: CauseMix,
): Readonly<Record<string, number>> {
  let factor = 1;
  for (const cause of CAUSES)
    factor += own[cause.id]! * (mix.causeFactors[cause.id]! - 1);
  const shares: Record<string, number> = {
    [OTHER_CAUSE]: own[OTHER_CAUSE]! / factor,
  };
  for (const cause of CAUSES)
    shares[cause.id] = (own[cause.id]! * mix.causeFactors[cause.id]!) / factor;
  return shares;
}

/** What each place owes by age band and cause: the carry that assigns causes. */
const carries = new WeakMap<object, Map<string, number>>();
registerWorldMapPart("death-cause-carry", carries);

export interface DeathCause {
  readonly cause: string;
  /** The web month row the cause mix stands on, or null where the web moved nothing. */
  readonly recordId: string | null;
}

/**
 * The cause of one death (or of `weight` real people a counted death stands
 * for): among the causes that bear on the person, the one the place's age
 * band is owed the most, an overdose first for a person with the
 * substance-use-disorder condition. `substanceUse` is a full person's own
 * record; left out (a counted person), the pack's share holding it stands in.
 */
export function assignDeathCause(
  api: CoreAPI,
  input: {
    placeId: string;
    age: number;
    incomeFifth?: number;
    substanceUse?: boolean;
    weight?: number;
  },
): DeathCause {
  const core = api.state as CoreState;
  let carry = carries.get(core);
  if (!carry) carries.set(core, (carry = new Map()));
  const weight = input.weight ?? 1;
  const mix = causeMix(api, input.placeId, input.age, input.incomeFifth);
  const shares =
    input.substanceUse === undefined
      ? mix.shares
      : ownMix(ownCauseShares(input.age, input.substanceUse), mix);
  const band = ageBandOf(input.age);
  const keyOf = (cause: string) => `${input.placeId}|${band}|${cause}`;
  for (const cause of DEATH_CAUSE_IDS)
    carry.set(
      keyOf(cause),
      (carry.get(keyOf(cause)) ?? 0) + shares[cause]! * weight,
    );
  let pick = OTHER_CAUSE;
  let best = -Infinity;
  for (const cause of DEATH_CAUSE_IDS) {
    if (!(shares[cause]! > 0)) continue;
    const owed = carry.get(keyOf(cause))!;
    if (owed > best) {
      best = owed;
      pick = cause;
    }
  }
  if (input.substanceUse && carry.get(keyOf(OVERDOSE_CAUSE))! > 0)
    pick = OVERDOSE_CAUSE;
  carry.set(keyOf(pick), carry.get(keyOf(pick))! - weight);
  return { cause: pick, recordId: mix.recordId };
}

/**
 * PLACEHOLDER(research: how-long-a-serious-illness-lasts-by-age). How many
 * days a serious episode runs before the death it ends in: the longest for a
 * young person with no recorded condition, shrinking smoothly with age, with
 * the recorded conditions that multiplied their strain, and without coverage.
 */
export const SERIOUS_EPISODE_REMAINING_DAYS = {
  shortest: 30,
  longest: 300,
  /** The age at which the age share is one half, and the span of its turn. */
  ageTurn: { atAge: 75, widthYears: 40 },
  /** How much of the days a person whose coverage record says uncovered keeps. */
  uncoveredDaysFactor: 0.75,
} as const;

/**
 * The days a serious episode runs before the death it ends in. `severity` is
 * the product of the recorded multipliers on the person's strain (1 when
 * nothing is recorded); `covered` is their coverage record, or null when none
 * exists. Smooth in age and severity; at least one day.
 */
export function remainingDaysAfterOnset(input: {
  readonly age: number;
  readonly severity: number;
  readonly covered: boolean | null;
}): number {
  const days = SERIOUS_EPISODE_REMAINING_DAYS;
  const youth =
    1 /
    (1 +
      Math.exp(
        (input.age - days.ageTurn.atAge) / (days.ageTurn.widthYears / 4),
      ));
  const share =
    (youth / Math.max(1, input.severity)) *
    (input.covered === false ? days.uncoveredDaysFactor : 1);
  return Math.max(
    1,
    Math.round(days.shortest + (days.longest - days.shortest) * share),
  );
}
