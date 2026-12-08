/**
 * The country tier's day one, from the figures the repository already holds: each state's people,
 * jobs by sector and surveyed moves. A state's budget is its own taxes on its own pay
 * (`budget-world-base.ts`). The share out of work, pay and prices are the
 * world's own opening figures (the regional rows, already moved by the world's draw), passed in.
 */
import moverRates from "../../data/research/migration/mover-rates-acs-2024.json" with { type: "json" };
import {
  COUNTRY_SECTORS,
  type CountryOpening,
  type CountrySector,
  type CountryStateOpening,
} from "./country-model";
import type { MacroParameter } from "./macro-model";
import { worldStateAndLocalSpendingPerResident } from "./budget-world-base";
import type { LawInForceAnswer } from "./laws-in-force";
import { REGIONS, REGION_STATES } from "./regional-model";

/** The survey's age bands that make up each of the tier's four. */
const MOVE_BANDS = [
  ["18-19", "20-24", "25-29"],
  ["30-34", "35-39", "40-44"],
  ["45-49", "50-54", "55-59", "60-64"],
  ["65-69", "70-74", "75+"],
] as const;

interface MoverPlace {
  departurePerYearByAge: Record<string, number>;
  /** Newcomers from another county, state or abroad, for each resident. */
  arrivalsPerResidentPerYear: number;
  abroadPerResidentPerYear: number;
}
type MoverLines = Partial<MoverPlace>;
const MOVERS = moverRates as unknown as {
  national: MoverPlace;
  places: Record<string, MoverLines>;
};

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
      // A place the survey gives no line for takes the nation's.
      const movers = { ...MOVERS.national, ...MOVERS.places[key] };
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
        leaveYear: MOVE_BANDS.map(
          (ages) =>
            (ages.reduce(
              (sum, age) =>
                sum +
                (movers.departurePerYearByAge[age] ??
                  MOVERS.national.departurePerYearByAge[age]!),
              0,
            ) /
              ages.length) *
            interstate,
        ),
        // Arrivals from other states only: those from abroad are a flow into the nation.
        arrivalsYear:
          Math.max(
            0,
            movers.arrivalsPerResidentPerYear - movers.abroadPerResidentPerYear,
          ) *
          interstate *
          state.population,
        abroadYear: movers.abroadPerResidentPerYear,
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
