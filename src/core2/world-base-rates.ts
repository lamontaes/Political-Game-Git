/**
 * How often a world's people move, by the world's own rule (owner, Dec 7,
 * 2026: "no real figures in my game. Every number comes from the world's own
 * simulation, run from 1925."): the world's base propensity to leave one's
 * county, or to move to another home inside it, times how strongly a person's
 * age weighs on moving. Both are relationship rows in the moves parameters,
 * never a published place's rate. What moves a place or a person off the base
 * is the world as it runs: the country tier's push from each state's own pay,
 * prices and work against everywhere else (country-model.ts), a region's work
 * against its state's and each person's ties and pushes (modules/moves.ts).
 * The rate checks totals and sets how strongly age weighs; it never picks one
 * person's move (no dice). One rule for every reader: the moves engine, the
 * country tier's opening, the opening's kin and years in place, the past's
 * moves and the voter rolls.
 */
import moveRows from "./data/moves/parameters.json" with { type: "json" };

const ROWS = moveRows as unknown as Readonly<
  Record<string, { readonly value: number }>
>;

/** The age bands moving is weighed in, youngest first; nobody under the youngest moves on their own. */
export const MOVING_AGE_BANDS = [
  "18-19",
  "20-24",
  "25-29",
  "30-34",
  "35-39",
  "40-44",
  "45-49",
  "50-54",
  "55-59",
  "60-64",
  "65-69",
  "70-74",
  "75+",
] as const;
export type MovingAgeBand = (typeof MOVING_AGE_BANDS)[number];

/** Leaving one's county, or moving to another home inside it. */
export type MovingKind = "leaving" | "within";

const BOUNDS = MOVING_AGE_BANDS.map((band) => {
  const [low, high] = band.split(/[-+]/);
  return {
    band,
    low: Number(low),
    high: high ? Number(high) : Number.POSITIVE_INFINITY,
  };
});

/** The band an age is in, or null below the youngest. */
export function movingBandOf(age: number): MovingAgeBand | null {
  for (const { band, low, high } of BOUNDS)
    if (age >= low && age <= high) return band;
  return null;
}

const LABEL: Readonly<Record<MovingKind, string>> = {
  leaving: "Leaving",
  within: "Within",
};

/** A row's value; a missing row is a defect in the moves parameters, never zero. */
function row(key: string): number {
  const found = ROWS[key];
  if (!found) throw new Error(`moves parameter ${key} is missing`);
  return found.value;
}

/** The world's yearly share of people in an age band who move, by kind: the base propensity times the band's weight. */
export function movingRateOfBand(
  kind: MovingKind,
  band: MovingAgeBand,
): number {
  const label = LABEL[kind];
  const suffix = band.replace("+", "Plus").replace("-", "To");
  return (
    row(`moves${label}PeakPerYear`) * row(`moves${label}AgeWeight${suffix}`)
  );
}

/** The world's yearly share of people of an age who move, by kind; none below the youngest band. */
export function movingRateAt(kind: MovingKind, age: number): number {
  const band = movingBandOf(age);
  return band ? movingRateOfBand(kind, band) : 0;
}

/** The world's yearly rates by age band ("18-19" ... "75+"), for readers that hold a band table. */
export function movingRatesByBand(
  kind: MovingKind,
): Readonly<Record<MovingAgeBand, number>> {
  return Object.fromEntries(
    MOVING_AGE_BANDS.map((band) => [band, movingRateOfBand(kind, band)]),
  ) as Record<MovingAgeBand, number>;
}
