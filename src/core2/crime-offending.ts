/**
 * A person's offending weight (`offendingWeight`): their age band's arrest
 * strength times their household's hardship by income fifth. The one rule
 * the live crime engine (modules/crime.ts), the past a person is opened with
 * (past-justice.ts) and the federal courts offend by; a file of its own so
 * those readers need not import the crime engine.
 */
import data from "./data/crime/victimization.json" with { type: "json" };
import safety from "./data/public-safety/parameters.json" with { type: "json" };

/** The arrest strength of each age band (one table with public safety's arrests). */
const OFFENDING_AGES = safety.ageProfile.bands;
/** The middle of the five income fifths. */
const MIDDLE_FIFTH = 2;
const FIFTHS = [0, 1, 2, 3, 4];
/**
 * Each income fifth's hardship: offending moves by the hardship strength per
 * fifth below the middle, scaled so the nation's five equal fifths average 1
 * (src/core2/data/crime/victimization.json `offending`).
 */
const HARDSHIP = (() => {
  const pull = FIFTHS.map((fifth) =>
    Math.exp(-data.offending.hardshipLogPerFifth * (fifth - MIDDLE_FIFTH)),
  );
  const mean = pull.reduce((a, b) => a + b, 0) / pull.length;
  return pull.map((value) => value / mean);
})();

/**
 * One person's offending weight: their age band's arrest strength times their
 * household's hardship by income fifth (0 under the youngest band).
 */
export function offendingWeight(age: number, incomeFifth: number): number {
  const band = OFFENDING_AGES.find((b) => age >= b.from && age < b.below);
  return band ? band.ratio * (HARDSHIP[incomeFifth] ?? 1) : 0;
}
