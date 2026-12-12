/**
 * The country's births and deaths a year, by adult age band and income fifth,
 * from causes (owner, Dec 7, 2026: no real figures in the game): the birth
 * strength along the age relationship, and the mortality age curve. The
 * country tier's month (`country-model.ts`) and the economy's century
 * (`macro-model.ts`) read the same rates, so the labor force the century
 * grows is the one the tier's people make.
 */

/** A strength by its parameter name. */
type Strength = (key: string) => number;

/** Income fifths in each band. */
export const COUNTRY_FIFTHS = 5;

/** The country tier's adult age bands, youngest first. */
export const COUNTRY_AGE_BANDS = [
  "18-29",
  "30-44",
  "45-64",
  "65-plus",
] as const;

/** Each band's suffix on the tier's parameter names (`countryParticipationAge18To29`), in band order. */
export const COUNTRY_BAND_KEYS = [
  "Age18To29",
  "Age30To44",
  "Age45To64",
  "Age65Plus",
] as const;

/** The first and last age each band holds (the oldest runs to the end of the mortality curve). */
export const COUNTRY_BAND_AGES: readonly (readonly [number, number])[] = [
  [18, 29],
  [30, 44],
  [45, 64],
  [65, 110],
];

/**
 * Births a year per adult in each band and income fifth, from causes, not
 * a published rate (owner, Dec 7, 2026): the birth strength times the age
 * relationship (how births fall away from the age they peak at, averaged
 * over the band's ages), moved on the log scale by how far the fifth's
 * household income sits below the middle (lower incomes have more children).
 */
export function bandBirths(p: Strength): number[][] {
  const center = p("countryBirthAgeCenter");
  const spread = p("countryBirthAgeSpread");
  const perFifth = p("countryBirthLogPerIncomeFifth");
  return COUNTRY_BAND_AGES.map(([from, to]) => {
    let shape = 0;
    for (let age = from; age <= to; age += 1) {
      const d = (age + 0.5 - center) / spread;
      shape += Math.exp(-(d * d) / 2);
    }
    shape /= to - from + 1;
    return Array.from(
      { length: COUNTRY_FIFTHS },
      (_, fifth) =>
        p("countryBirthStrength") *
        shape *
        Math.exp(perFifth * ((COUNTRY_FIFTHS - 1) / 2 - fifth)),
    );
  });
}

/**
 * Deaths a year per person in each band and income fifth, from the
 * mortality age curve's shape (a Gompertz-Makeham curve: a floor that does
 * not climb with age, and a part that climbs at a fixed log rate per year),
 * averaged over the band's ages by how many live to each, moved on the log
 * scale by how far the fifth's income sits below the middle.
 */
export function bandDeaths(p: Strength): number[][] {
  const floor = p("countryDeathFloorPerYear");
  const at30 = p("countryDeathAt30PerYear");
  const climb = p("countryDeathLogPerYearOfAge");
  const perFifth = p("countryDeathLogPerIncomeFifth");
  return COUNTRY_BAND_AGES.map(([from, to]) => {
    let living = 1;
    let dying = 0;
    let lived = 0;
    for (let age = from; age <= to; age += 1) {
      const q = Math.min(1, floor + at30 * Math.exp(climb * (age - 30)));
      dying += living * q;
      lived += living;
      living *= 1 - q;
    }
    const rate = dying / lived;
    return Array.from({ length: COUNTRY_FIFTHS }, (_, fifth) =>
      Math.min(
        1,
        rate * Math.exp(perFifth * ((COUNTRY_FIFTHS - 1) / 2 - fifth)),
      ),
    );
  });
}
