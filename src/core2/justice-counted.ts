/**
 * How the courts decide the counted cases (the one justice path's rule for
 * defendants the world keeps as counts, beside the person path in
 * modules/justice.ts): from each case's own records, never a published share.
 *
 * - The evidence is the police time behind the arrest: the place's patrol
 *   hours per reported crime that month, at the offense's clearance strength
 *   (`clearedShare`), spread over the cases they cleared. A department with
 *   more hours a report builds stronger cases.
 * - The verdict weighs that evidence against what the defendants' money buys
 *   in defense and the standard of proof, with the person path's own
 *   strengths (`convictionBar`, `defenseWeight`, `defenseCostMinor`); the
 *   batch's cases spread around that margin, so the share convicted slides
 *   with it and never flips.
 * - The sentence is set inside the state's own statutory range for the
 *   offense (`offenseRange`), placed by the defendants' prior record (the
 *   arrests the past's rule gives their age) and cut by the plea discount for
 *   those who plead; the batch's sentences spread around it. Those above the
 *   probation-only range serve, those above a year serve in prison, and their
 *   days are each part's own mean.
 * - Where money bail has ended, a violent case is held for danger by the
 *   defendants' felony record.
 */
import { clearedShare } from "./police-clearance";
import { justiceParameter } from "./justice-parameters";
import { offenseRange } from "./justice-law";
import {
  pastArrestsExpected,
  pastFelonyLikelihood,
  PAST_MIDDLE_FIFTH,
} from "./past-justice";
import { addDays, makeIsoDate } from "./kernel/dates";
import type { CoreAPI, CoreState } from "./types";

const p = justiceParameter;

/** The statute each counted offense is sentenced on: the minor and property offenses on the lowest grade the statutes read (vandalism, a misdemeanor in most places). */
const STATUTE: Readonly<Record<string, string>> = {
  assault: "crime:assault",
  robbery: "crime:robbery",
  burglary: "crime:burglary",
  property: "crime:vandalism",
  lowlevel: "crime:vandalism",
};
/** The clearance strength each offense's evidence stands on: the minor offenses police start take the lowest-grade one's, property. */
const CLEARED_AS: Readonly<Record<string, string>> = {
  assault: "assault",
  robbery: "robbery",
  burglary: "burglary",
  property: "property",
  lowlevel: "property",
};

function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-x * x);
  return x >= 0 ? y : -y;
}
/** The standard normal distribution function. */
const cdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

/**
 * The evidence behind a month's arrests, 0 to 1: the police work each cleared
 * case got (the hours per report at the offense's clearance strength, over
 * the share they cleared), as the chance that work turned up proof.
 */
export function countedEvidence(
  offense: string,
  hoursPerReport: number,
): number {
  const cleared = clearedShare(
    CLEARED_AS[offense] ?? "property",
    hoursPerReport,
  );
  if (cleared <= 0) return 1 - Math.exp(-1);
  return 1 - Math.exp(Math.log(1 - cleared) / cleared);
}

/**
 * The share of a batch convicted: the evidence net of the defense the
 * defendants' money buys, against the standard of proof, read over the
 * spread of case strength in the batch.
 */
export function countedVerdict(
  api: CoreAPI,
  evidence: number,
  cashPerDefendant: number,
): { share: number; reasons: Record<string, number> } {
  const resources = Math.max(
    0,
    Math.min(1, cashPerDefendant / p(api, "defenseCostMinor")),
  );
  const defense = p(api, "defenseWeight") * resources;
  const margin = evidence - defense - p(api, "convictionBar");
  return {
    share: cdf(margin / p(api, "countedCaseSpread")),
    reasons: {
      evidence,
      defense: -defense,
      bar: -p(api, "convictionBar"),
      margin,
    },
  };
}

/** A birth date for the middle of an age band, for reading a record by age. */
function bornAtAge(core: Readonly<CoreState>, age: number): string {
  return addDays(makeIsoDate(core.date), -Math.round(age * 365.25)) as string;
}

/** The prior arrests defendants of this age carry, by the past's own rule. */
export function priorArrests(core: Readonly<CoreState>, age: number): number {
  return pastArrestsExpected(core, bornAtAge(core, age), PAST_MIDDLE_FIFTH, {});
}

/** The share of defendants of this age with a felony on record: those a court holds for danger where money bail has ended. */
export function dangerHeldShare(
  core: Readonly<CoreState>,
  age: number,
): number {
  return pastFelonyLikelihood(
    core,
    bornAtAge(core, age),
    PAST_MIDDLE_FIFTH,
    {},
  );
}

/** E[X; X in (a, b)] and P(X in (a, b)) for a lognormal X with log-mean mu and spread s. */
function lognormalPart(mu: number, s: number, a: number, b: number) {
  const z = (x: number) =>
    x <= 0 ? -Infinity : x === Infinity ? Infinity : (Math.log(x) - mu) / s;
  const share = cdf(z(b)) - cdf(z(a));
  const mean = Math.exp(mu + (s * s) / 2) * (cdf(z(b) - s) - cdf(z(a) - s));
  return { share, mean: share > 0 ? mean / share : 0 };
}

export interface CountedSentence {
  /** Of the convicted, the share who serve a term, and of those, the share in prison. */
  incarcerated: number;
  prison: number;
  jailDays: number;
  prisonDays: number;
  reasons: Record<string, number | string>;
}

/**
 * The sentence for a convicted batch: the state's range for the offense, the
 * place in it the defendants' prior arrests earn, cut by the plea discount
 * for the share that pleads; the batch's terms spread around that.
 */
export function countedSentence(
  api: CoreAPI,
  stateKey: string,
  offense: string,
  priors: number,
  pleaShare: number,
): CountedSentence {
  const range = offenseRange(
    api,
    stateKey,
    STATUTE[offense] ?? "crime:vandalism",
  );
  return sentenceFromRange(
    api,
    range?.minMonths ?? 0,
    range?.maxMonths ?? 0,
    priors,
    pleaShare,
    { statute: STATUTE[offense] ?? "" },
  );
}

/**
 * The sentence the court gives a convicted batch under a statutory range in
 * months: the place in the range its prior arrests earn, cut by the plea
 * discount for the share that pleads; the batch's terms spread around that
 * (one rule for the states' courts and the federal courts, each court with
 * its own strength for how far a record moves a term up the range).
 */
export function sentenceFromRange(
  api: CoreAPI,
  min: number,
  max: number,
  priors: number,
  pleaShare: number,
  cited: Record<string, string> = {},
  recordStrength = p(api, "sentenceRecordStrength"),
): CountedSentence {
  const position = 1 - Math.exp(-recordStrength * priors);
  const months =
    (min + (max - min) * position) *
    (1 - p(api, "pleaDiscount") * Math.max(0, Math.min(1, pleaShare)));
  const reasons: Record<string, number | string> = {
    ...cited,
    rangeMinMonths: min,
    rangeMaxMonths: max,
    priors,
    position,
    pleaShare,
    courtMonths: months,
  };
  if (months <= 0)
    return { incarcerated: 0, prison: 0, jailDays: 0, prisonDays: 0, reasons };
  const mu = Math.log(months);
  const s = p(api, "countedSentenceSpread");
  const days = p(api, "daysPerMonth");
  // A statutory minimum leaves no one on probation alone.
  const floor = min > 0 ? 0 : p(api, "custodyFloorMonths");
  const year = p(api, "prisonTermOverMonths");
  const jail = lognormalPart(mu, s, floor, max > year ? year : Infinity);
  const prison =
    max > year ? lognormalPart(mu, s, year, Infinity) : { share: 0, mean: 0 };
  const incarcerated = jail.share + prison.share;
  return {
    incarcerated,
    prison: incarcerated > 0 ? prison.share / incarcerated : 0,
    jailDays: jail.mean * days,
    prisonDays: prison.mean * days,
    reasons,
  };
}
