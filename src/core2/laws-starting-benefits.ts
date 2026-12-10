/**
 * The payroll taxes and benefits a world's law opens with (owner, Dec 7, 2026: "No real figures
 * in my game"; "It's all simulated by the game"). The rates and amounts the century's sessions
 * vote on from 1925 (Social Security, Medicare, the federal and state unemployment taxes, the
 * SSI federal benefit rate) are each a share the century left, written in the world's own pay;
 * the wage bases are shares of the world's own annual pay. The two that real law works out by a
 * formula are worked out the same way from the world itself on its first day: the Medicaid match
 * from each state's pay per resident against the nation's, and the SNAP maximum from the world's
 * own food prices. Every shape is in `data/laws/century-amounts.json` payrollAndBenefitShapes.
 */
import centuryAmounts from "./data/laws/century-amounts.json" with { type: "json" };
import regionalParameters from "./data/regional/parameters.json" with { type: "json" };
import type { LawRowInput, StartingLawRow } from "./laws-starting";
import { historyMonths } from "./macro-model";
import { MACRO_PARAMETERS } from "./macro-reads";
import { parameter } from "./parameters";
import { worldMonthlyHouseholdLivingCosts } from "./reference/living-costs-data";
import {
  REGION_STATES,
  earnedPerResident,
  openingRegionMonths,
  stateFigures,
} from "./regional-model";

interface Shape {
  readonly value: number;
}
interface Places {
  readonly places: readonly string[];
}
const SHAPES = (
  centuryAmounts as unknown as {
    payrollAndBenefitShapes: {
      socialSecurityWageBaseAnnualPay: Shape;
      medicareAddedRateShare: Shape;
      medicareAddedOverAnnualPay: Shape;
      unemploymentWageBaseAnnualPay: Shape;
      federalUnemploymentStateCreditShare: Shape;
      federalUnemploymentNotCovered: Places;
      ssiCoupleShare: Shape;
      medicaidMatch: { incomeWeight: Shape; floor: Shape; ceiling: Shape };
      snapMaximum: {
        fourPersonFoodShare: Shape;
        byHouseholdSize: Readonly<Record<string, Shape>>;
        addedPersonShare: Shape;
        notCovered: Places;
      };
    };
  }
).payrollAndBenefitShapes;

/** Hours of pay in a working year: 52 weeks of 40 hours. */
const HOURS_A_YEAR = 2080;
const MONTHS_A_YEAR = 12;

/** What `openingAmountRows` hands over: the century's shares at the place, their years and records. */
export interface OpeningAmountReads {
  readonly shareOf: (series: string) => number;
  readonly since: (...series: string[]) => string;
  readonly ids: (...series: string[]) => string[];
  readonly rowId: (
    jurisdiction: string,
    row: Pick<StartingLawRow, "series" | "tier" | "effectiveDate" | "level">,
  ) => string;
}

/**
 * The payroll tax and benefit rows a place's law opens with. The nation: Social Security,
 * Medicare, the federal unemployment tax and the SSI federal benefit rate. A state or territory:
 * the federal Medicaid match and SNAP maximum that apply there (federal law, kept with the
 * place), and its own unemployment tax where its century left it an unemployment program.
 */
export function openingBenefitRows(
  seed: string,
  place: string,
  startedAt: string,
  hourlyEarnings: number,
  reads: OpeningAmountReads,
): readonly LawRowInput[] {
  const { shareOf, since, ids, rowId } = reads;
  const openingYear = Number(startedAt.slice(0, 4));
  const annualPay = hourlyEarnings * HOURS_A_YEAR;
  const percent = (share: number) => Math.round(share * 10000) / 100;
  const roundTo = (amount: number, step: number) =>
    Math.round(amount / step) * step;
  const row = (
    level: "federal" | "state",
    series: string,
    value: number,
    unit: string,
    effectiveDate: string,
    source: string | readonly string[],
    terms: Readonly<Record<string, unknown>>,
  ): LawRowInput => {
    const base = {
      level,
      series,
      tier: "general",
      value,
      effectiveDate,
      endDate: null,
      source,
      retrieved: startedAt,
      estimate: false,
      unit,
      terms,
    };
    return { ...base, jurisdiction: place, id: rowId(place, base) };
  };
  const century = (records: readonly string[]) => ({
    centuryRecordIds: records,
  });
  const out: LawRowInput[] = [];
  // Every wage base and threshold is a share of the world's own annual pay.
  // stopgapId: SG-LAWS-payroll-tax-shape
  const unemploymentBase = roundTo(
    SHAPES.unemploymentWageBaseAnnualPay.value * annualPay,
    100,
  );
  if (place === "US") {
    const social = percent(shareOf("social-security-tax-rate"));
    if (social > 0) {
      const records = ids("social-security-tax-rate");
      out.push(
        row(
          "federal",
          "social-security-tax",
          social,
          "percent-of-wages",
          since("social-security-tax-rate"),
          records,
          {
            ...century(records),
            wageBase: roundTo(
              SHAPES.socialSecurityWageBaseAnnualPay.value * annualPay,
              300,
            ),
            indexed: { dollarYear: openingYear, wageBase: "wages" },
          },
        ),
      );
    }
    const medicare = percent(shareOf("medicare-tax-rate"));
    if (medicare > 0) {
      const records = ids("medicare-tax-rate");
      out.push(
        row(
          "federal",
          "medicare-tax",
          medicare,
          "percent-of-wages",
          since("medicare-tax-rate"),
          records,
          {
            ...century(records),
            additionalRate:
              Math.round(medicare * SHAPES.medicareAddedRateShare.value * 100) /
              100,
            additionalOver: roundTo(
              SHAPES.medicareAddedOverAnnualPay.value * annualPay,
              1000,
            ),
          },
        ),
      );
    }
    const gross = percent(shareOf("federal-unemployment-tax-rate"));
    if (gross > 0) {
      const records = ids("federal-unemployment-tax-rate");
      const credit =
        Math.round(
          gross * SHAPES.federalUnemploymentStateCreditShare.value * 100,
        ) / 100;
      out.push(
        row(
          "federal",
          "federal-unemployment-tax",
          Math.round((gross - credit) * 100) / 100,
          "percent-of-wages",
          since("federal-unemployment-tax-rate"),
          records,
          {
            ...century(records),
            wageBase: unemploymentBase,
            grossRate: gross,
            stateCredit: credit,
            notCovered: SHAPES.federalUnemploymentNotCovered.places,
          },
        ),
      );
    }
    const ssi = Math.round(
      shareOf("ssi-federal-benefit-rate") * hourlyEarnings,
    );
    if (ssi > 0) {
      const records = ids("ssi-federal-benefit-rate");
      out.push(
        row(
          "federal",
          "ssi-federal-benefit-rate",
          ssi,
          "USD/month",
          since("ssi-federal-benefit-rate"),
          records,
          {
            ...century(records),
            coupleDollars: Math.round(ssi * SHAPES.ssiCoupleShare.value),
          },
        ),
      );
    }
    return out;
  }
  // The federal fiscal year in force on the first day, when a match or an allotment year begins.
  const fiscalYear = `${startedAt.slice(5) >= "10-01" ? openingYear : openingYear - 1}-10-01`;
  const match = medicaidMatchPercent(seed, startedAt, place);
  if (match !== null)
    out.push(
      row(
        "federal",
        "medicaid-match",
        match,
        "percent",
        fiscalYear,
        "The federal share of Medicaid, from this state's pay per resident against the nation's on the world's first day (42 U.S.C. 1396d(b)'s rule)",
        {},
      ),
    );
  if (!SHAPES.snapMaximum.notCovered.places.includes(place)) {
    const sizes = snapAllotments(seed, startedAt);
    out.push(
      row(
        "federal",
        "snap-maximum",
        sizes.byHouseholdSize["1"]!,
        "USD/month",
        fiscalYear,
        "The SNAP maximum allotment, from this world's own food prices on its first day (7 U.S.C. 2017(a)'s rule)",
        sizes,
      ),
    );
  }
  // A state's unemployment tax pays for the program its century left it, at the rate it set.
  const program =
    shareOf("unemployment-weekly-maximum") > 0 &&
    Math.round(shareOf("unemployment-max-weeks")) > 0;
  const stateRate = percent(shareOf("state-unemployment-tax-rate"));
  if (program && stateRate > 0) {
    const records = ids("state-unemployment-tax-rate");
    out.push(
      row(
        "state",
        "state-unemployment-tax",
        stateRate,
        "percent-of-wages",
        since("state-unemployment-tax-rate"),
        records,
        { ...century(records), wageBase: unemploymentBase },
      ),
    );
  }
  return out;
}

const regionMonthsKept = new Map<
  string,
  ReturnType<typeof openingRegionMonths>
>();

/** The world's regions on its first day (the same opening the regional and macro modules read). */
function openingRegions(
  seed: string,
  startedAt: string,
): ReturnType<typeof openingRegionMonths> {
  const key = `${seed}|${startedAt}`;
  let months = regionMonthsKept.get(key);
  if (!months) {
    const regional = regionalParameters as unknown as Readonly<
      Record<string, Shape | undefined>
    >;
    const p = (name: string) =>
      regional[name]?.value ?? MACRO_PARAMETERS[name]?.value ?? parameter(name);
    const national = historyMonths(startedAt, seed, p).at(-1);
    if (!national) throw new Error(`No opening month for ${startedAt}`);
    months = openingRegionMonths(national, startedAt, seed, p);
    regionMonthsKept.set(key, months);
  }
  return months;
}

/**
 * The regular federal share of Medicaid at a state or territory, in percent: one less the
 * weight times the square of its pay per resident over the nation's, held between the floor
 * and the ceiling. Null for a place the regions do not hold.
 * stopgapId: SG-LAWS-medicaid-match-formula
 */
function medicaidMatchPercent(
  seed: string,
  startedAt: string,
  place: string,
): number | null {
  const fips = Object.entries(REGION_STATES).find(
    ([, state]) => `US-${state.usps}` === place,
  )?.[0];
  if (!fips) return null;
  const months = openingRegions(seed, startedAt);
  const nation = earnedPerResident(months);
  if (nation <= 0) return null;
  const ratio = stateFigures(months, fips).earnedPerResident / nation;
  const { incomeWeight, floor, ceiling } = SHAPES.medicaidMatch;
  const share = Math.min(
    ceiling.value,
    Math.max(floor.value, 1 - incomeWeight.value * ratio * ratio),
  );
  return Math.round(share * 10000) / 100;
}

/**
 * The SNAP maximum allotment by household size, dollars a month: a thrifty diet for four from
 * the world's own food prices on its first day, and each size as a share of it.
 * stopgapId: SG-LAWS-snap-maximum-food-plan
 */
function snapAllotments(
  seed: string,
  startedAt: string,
): {
  readonly byHouseholdSize: Readonly<Record<string, number>>;
  readonly additionalPerson: number;
} {
  const food = worldMonthlyHouseholdLivingCosts(
    seed,
    startedAt,
    4,
  ).categories.find((row) => row.key === "food");
  if (!food) throw new Error("The world's living costs have no food.");
  const four =
    (food.annualMeanUsd / MONTHS_A_YEAR) *
    SHAPES.snapMaximum.fourPersonFoodShare.value;
  const byHouseholdSize = Object.fromEntries(
    Object.entries(SHAPES.snapMaximum.byHouseholdSize).map(([size, share]) => [
      size,
      Math.round(four * share.value),
    ]),
  );
  return {
    byHouseholdSize,
    additionalPerson: Math.round(
      four * SHAPES.snapMaximum.addedPersonShare.value,
    ),
  };
}
