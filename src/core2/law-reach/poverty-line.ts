/**
 * The world's own poverty line: the one line every reader uses (the poverty
 * measure in world-poverty.ts, a law's income test, the food benefit, the
 * energy aid limit, the provider's charity-care scale). It is made the way the
 * official measure is made, three times what it costs to feed the household,
 * from this world's own pay and prices; no published dollar figure is read
 * (owner, Dec 7, 2026: "no real figures in my game"). It imports only data
 * and the world's opening scale, so the law reach and the people's engines
 * can both read it without loading each other.
 */
import line from "../data/world-metrics/poverty-line.json" with { type: "json" };
import basket from "../data/living-costs/basket.json" with { type: "json" };
import { parameter, type Parameter } from "../parameters";
import { dollarsOfPayHours } from "../world-opening-scale";
import type { CoreState } from "../types";

const LINE = line as unknown as Readonly<Record<string, Parameter>>;
const at = (key: string) => parameter(key, LINE);

/** A year's food for one person, in points of the price index (the basket's food, one person). */
const ONE_PERSON_FOOD_UNITS = (
  basket.categories as unknown as Record<
    string,
    { annualPriceUnitsBySize: Record<string, number> }
  >
).food!.annualPriceUnitsBySize["1"]!;

/**
 * The line, in minor units a year, for a household in this world. One
 * person's line is the official measure's multiple of a year's food, the
 * basket's food turned into hours of this world's own pay on its first day
 * (`dollarsOfPayHours`, the century's opening month); a household's size, its children and an older householder
 * move it by the measure's shape (src/core2/data/world-metrics/poverty-line.json,
 * ratios only). `priceIndex` is how far this world's prices have moved since
 * it opened (`sinceOpeningIndex`, read once per pass), 1 on day one, so the
 * line moves with this world's economy.
 * stopgapId: SG-WORLD-tax-index-january
 */
export function povertyThresholdMinor(
  world: Pick<CoreState, "seed" | "startedAt">,
  size: number,
  children: number,
  eldestAge: number,
  priceIndex = 1,
): number {
  const people = Math.max(1, Math.min(size, at("povertyLargestSize")));
  const kids = Math.max(0, Math.min(children, size - 1));
  const elder =
    eldestAge >= at("povertyElderAgeFrom") &&
    kids === 0 &&
    size <= at("povertyElderMaxSize");
  const onePerson = dollarsOfPayHours(
    at("povertyFoodMultiple") *
      ONE_PERSON_FOOD_UNITS *
      at("povertyPayHoursPerPricePoint"),
    world.seed,
    world.startedAt,
  );
  const dollars =
    onePerson *
    (people <= 1 ? 1 : at(`povertySizeRatio${people}`)) *
    at("povertyRatioPerChild") ** kids *
    (elder ? at("povertyElderRatio") : 1);
  return Math.round(dollars * parameter("minorPerDollar") * priceIndex);
}

/** How many of these ages are children by the measure (under its adult age). */
export function povertyChildren(ages: readonly number[]): number {
  return ages.filter((a) => a < at("povertyAdultAgeFrom")).length;
}

/**
 * The same line in dollars a year for a household of these members' ages: its
 * size, its children and its eldest member read from the ages, as the poverty
 * measure reads them. `priceIndex` as for `povertyThresholdMinor`.
 */
export function povertyLineDollars(
  world: Pick<CoreState, "seed" | "startedAt">,
  ages: readonly number[],
  priceIndex = 1,
): number {
  return (
    povertyThresholdMinor(
      world,
      Math.max(1, ages.length),
      povertyChildren(ages),
      ages.length ? Math.max(...ages) : 0,
      priceIndex,
    ) / parameter("minorPerDollar")
  );
}
