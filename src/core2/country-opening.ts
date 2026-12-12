/**
 * The country tier's day one, from the figures the repository already holds: each state's people
 * and jobs by sector. A state's budget is its own taxes on its own pay
 * (`budget-world-base.ts`). The share out of work, pay and prices are the
 * world's own opening figures (the regional rows, already moved by the world's draw), passed in.
 * How many leave a state starts from the world's own moving rule by age (world-base-rates.ts),
 * alike in every state; the tier's own push from each state's pay, prices and work against
 * everywhere else (country-model.ts) sets how far each state's leaving sits from it, from the
 * first month.
 */
import {
  COUNTRY_SECTORS,
  type CountryOpening,
  type CountrySector,
  type CountryStateOpening,
} from "./country-model";
import type { MacroParameter } from "./macro-model";
import { worldStateAndLocalSpendingPerResident } from "./budgets-reads";
import type { LawInForceAnswer } from "./laws-in-force";
import { REGIONS, REGION_STATES } from "./regional-model";
import { type MovingAgeBand, movingRateOfBand } from "./world-base-rates";

/** The moving rule's age bands that make up each of the tier's four. */
const MOVE_BANDS: readonly (readonly MovingAgeBand[])[] = [
  ["18-19", "20-24", "25-29"],
  ["30-34", "35-39", "40-44"],
  ["45-49", "50-54", "55-59", "60-64"],
  ["65-69", "70-74", "75+"],
];

/** What a state's figures were at the world's opening month, by state FIPS. */
export interface StateOpeningFigures {
  unemploymentPct: number;
  hourlyPay: number;
  /** Prices against the nation's, percent (100 is the nation). */
  priceLevelPct: number;
}

/** Every state's day one for the tier. */
export function countryOpening(
  figures: (stateFips: string) => StateOpeningFigures,
  national: {
    unemploymentPct: number;
    policyRatePct: number;
    expectedInflationPct: number;
    /** Payroll jobs in the opening month, thousands. */
    payrollJobsThousands: number;
  },
  p: MacroParameter,
  /** The law each state began with: its taxes write its opening budget. */
  law: (stateKey: string, series: string) => LawInForceAnswer,
): CountryOpening {
  const hundred = p("macroHundred");
  const interstate = p("countryInterstateShareOfMoves");
  // The share of each of the tier's bands that leaves for another state in a year: the world's
  // own rate of leaving the county at the band's ages, the part that leaves the state. The same
  // in every state at the opening; the tier's push from each state's own figures moves it.
  const leaveYear = MOVE_BANDS.map(
    (ages) =>
      (ages.reduce((sum, age) => sum + movingRateOfBand("leaving", age), 0) /
        ages.length) *
      interstate,
  );
  const abroadYear = p("countryAbroadArrivalsPerResidentYear");
  // The nation's payroll jobs over its people: the workers a resident's taxes are paid on.
  const nationPeople = Object.values(REGION_STATES).reduce(
    (sum, state) => sum + state.population,
    0,
  );
  const workersPerResident =
    (national.payrollJobsThousands * p("macroThousand")) / nationPeople;
  const states = Object.entries(REGION_STATES).map(
    ([fips, state]): CountryStateOpening => {
      const key = `US-${state.usps}`;
      // The state's jobs by sector: its regions' mixes weighted by their people.
      const mix: Partial<Record<CountrySector, number>> = {};
      let weight = 0;
      for (const region of REGIONS) {
        if (region.stateFips !== fips || !Object.keys(region.mix).length)
          continue;
        weight += region.population;
        for (const sector of COUNTRY_SECTORS)
          mix[sector] =
            (mix[sector] ?? 0) + (region.mix[sector] ?? 0) * region.population;
      }
      if (weight > 0)
        for (const sector of COUNTRY_SECTORS) mix[sector]! /= weight;
      const own = figures(fips);
      // State and local spending together, from the state's own pay and the taxes it began with.
      const read = (series: string) => law(key, series);
      const perHead = worldStateAndLocalSpendingPerResident(
        {
          annualPayPerWorker: own.hourlyPay * p("countryHoursPerYear"),
          workersPerResident,
        },
        {
          incomeTax: read("income-tax"),
          socialSecurity: read("social-security-tax"),
          medicare: read("medicare-tax"),
          salesTax: read("sales-tax"),
          corporateIncomeTax: read("corporate-income-tax"),
          propertyTaxPercent: read("property-tax").value,
        },
      );
      return {
        key,
        fips,
        usps: state.usps,
        population: state.population,
        unemploymentPct: own.unemploymentPct,
        hourlyPay: own.hourlyPay,
        priceLevel: own.priceLevelPct / hundred,
        mix,
        budgetYear: perHead * state.population,
        leaveYear,
        abroadYear,
      };
    },
  );
  // The states' shares out of work, weighted by their people, are the nation's on day one: every
  // state's is scaled alike so the sum of the states opens on the national figure.
  const people = states.reduce((sum, state) => sum + state.population, 0);
  const summed =
    states.reduce(
      (sum, state) => sum + state.unemploymentPct * state.population,
      0,
    ) / (people || 1);
  if (summed > 0)
    for (const state of states)
      state.unemploymentPct *= national.unemploymentPct / summed;
  return {
    states,
    policyRate: national.policyRatePct / hundred,
    expectedInflation: national.expectedInflationPct / hundred,
  };
}
