/**
 * The national month as the game reads it. Before the start, each world runs its own century
 * from 1925 (owner, Nov 16: "Oh, 1925? ... Absolutely."; Dec 7: "no real figures in my game.
 * Every number comes from the world's own simulation, run from 1925"): credit and stock swings,
 * demand, prices, jobs, pay and the central bank's rate follow from one another, a month at a
 * step. Each month since the start comes from the sum of the states (country-model.ts). Real
 * series only set how strongly one thing moves another (the parameter table's citations); no
 * published month is read.
 */
import regions from "./data/regional/regions.json" with { type: "json" };
import { default as macroParameters } from "./data/macro/parameters.json";
import { default as countryParameters } from "./data/country/parameters.json";
import type { Parameter } from "./parameters";
import { seededUnit } from "./seeded";
import { bandBirths, bandDeaths } from "./country-vital";

export type MacroParameter = (key: string) => number;

/** The national economy's numbers: the central bank's and the published past's, and the country tier's (data/country). Kept here, beside the century they drive, so a reader that needs only the numbers loads no engine. */
export const MACRO_PARAMETERS = {
  ...macroParameters,
  ...countryParameters,
} as unknown as Readonly<Record<string, Parameter>>;

export interface MacroMonth {
  id: string;
  month: string;
  kind: "history" | "simulated";
  unemploymentPct: number;
  priceIndex: number;
  inflationPct: number;
  payrollJobsThousands: number;
  hourlyEarnings: number;
  realOutput: number;
  outputGapPct: number;
  policyRatePct: number;
  primeRatePct: number;
  treasury10Pct: number;
  mortgage30Pct: number;
  /** The unemployment rate the economy has come to treat as normal, percent: it drifts toward the rate people have lived at (hysteresis), so it has no fixed resting point. */
  naturalUnemploymentPct: number;
  /** The real interest rate the economy has come to treat as neutral, percent: it follows the real long-term rate people have lived with (the 10-year yield less inflation), so it has no fixed resting point. */
  neutralRealRatePct: number;
  /** The inflation rate people expect, percent: it follows the inflation they have experienced, so inflation has no fixed anchor. */
  expectedInflationPct: number;
}

/** Where the century's figures come from, for the records the history writes. */
export const MACRO_CENTURY_SOURCE = {
  tag: "ESTIMATED",
  citation:
    "This world's own economy, run a month at a step from January 1925 (macro-model.ts, centuryMonths); the strengths are the parameter table's (data/macro/parameters.json).",
  estimatedFrom:
    "A coarse national run: credit and inventory swings drive demand, demand moves unemployment (Okun) and prices (the country tier's price response), and the central bank sets its rate by its rule; the country tier steps the months after the start.",
} as const;

export function monthKey(date: string): string {
  return date.slice(0, "YYYY-MM".length);
}

export function shiftMonth(month: string, by: number, p: MacroParameter) {
  const [year, part] = month.split("-").map(Number) as [number, number];
  const index = year * p("macroMonthsPerYear") + part - p("one") + by;
  const y = Math.floor(index / p("macroMonthsPerYear"));
  const m = index - y * p("macroMonthsPerYear") + p("one");
  return `${y}-${String(m).padStart("MM".length, "0")}`;
}

export function quarterOf(month: string, p: MacroParameter): string {
  const [year, part] = month.split("-").map(Number) as [number, number];
  const quarter = Math.ceil(part / p("macroMonthsPerQuarter"));
  return `${year}-Q${quarter}`;
}

/** The opening month: the last complete month before the start. */
function openingMonth(startedAt: string, p: MacroParameter): string {
  return shiftMonth(monthKey(startedAt), -p("one"), p);
}

const AGE_BANDS = ["Age18To29", "Age30To44", "Age45To64", "Age65Plus"] as const;

/** The strengths the country tier's birth and death rates are made from (`country-vital.ts`). */
const VITAL_KEYS = [
  "countryBirthAgeCenter",
  "countryBirthAgeSpread",
  "countryBirthLogPerIncomeFifth",
  "countryBirthStrength",
  "countryDeathFloorPerYear",
  "countryDeathAt30PerYear",
  "countryDeathLogPerYearOfAge",
  "countryDeathLogPerIncomeFifth",
];

/** Every number the century reads, so a changed strength runs a new century rather than reusing an old one. */
const CENTURY_KEYS = [
  "one",
  "zero",
  "macroMonthsPerYear",
  "macroMonthsPerQuarter",
  "macroHundred",
  "macroThousand",
  "macroCenturyFirstYear",
  "macroCreditCycleYears",
  "macroCreditCycleSpreadYears",
  "macroStockCycleYears",
  "macroStockCycleSpreadYears",
  "macroCreditCycleSelfExcitation",
  "macroStockCycleSelfExcitation",
  "macroCreditCycleSwingPct",
  "macroStockCycleSwingPct",
  "macroCreditCycleDemandWeight",
  "macroStockCycleDemandWeight",
  "macroCreditRealRatePull",
  "macroCycleOutputFeedback",
  "macroOutputGapPersistenceMonths",
  "macroRealRateDemandResponse",
  "macroCenturyFirstHourlyEarnings",
  "countryPriceBusyPerYear",
  "countryProductivityGrowthYear",
  "macroOkunOutputPerUnemploymentPoint",
  "macroNaturalUnemploymentPct",
  "macroNaturalHysteresisMonths",
  "macroInflationExpectationMonths",
  "macroNeutralRealRatePct",
  "macroNeutralRateMonths",
  "macroInflationGoalPct",
  "macroCpiOverPceWedgePct",
  "macroTaylorInflationResponse",
  "macroTaylorGapResponse",
  "macroSmoothingBase",
  "macroPolicyLowerBoundPct",
  "macroPolicyStepPct",
  "macroPrimeSpreadPct",
  "macroTreasuryIntercept",
  "macroTreasuryPersistence",
  "macroTreasuryPerPolicy",
  "macroMortgageIntercept",
  "macroMortgagePersistence",
  "macroMortgagePerPolicy",
  ...AGE_BANDS.flatMap((band) => [
    `countryAdultShare${band}`,
    `countryParticipation${band}`,
  ]),
  ...VITAL_KEYS,
];

/** The last few centuries run, by start, seed and strengths: every pass before the start reads the same one. */
const centuries = new Map<string, readonly MacroMonth[]>();
const CENTURIES_KEPT = 8;

/**
 * This world's century: every month from January of the first year to the opening month (the
 * last complete month before the start). A pure read of the start date, the seed and the
 * strengths, so every pass before the start and the first day read the same months.
 *
 * Seeded generation sets only what kind of economy the world has (how long its credit and
 * inventory swings run and where each stood in 1925); every month after follows from the one
 * before. Two swings that pull on each other and on demand never repeat exactly, so no
 * downturn comes on a schedule: it comes when credit has run up and turns (register, Sept 21:
 * crises from conditions, never periodic).
 */
export function centuryMonths(
  startedAt: string,
  seed: string,
  p: MacroParameter,
): readonly MacroMonth[] {
  const key = `${monthKey(startedAt)}|${seed}|${CENTURY_KEYS.map((name) => p(name)).join(",")}`;
  const kept = centuries.get(key);
  if (kept) return kept;
  const months = runCentury(openingMonth(startedAt, p), seed, p);
  if (centuries.size >= CENTURIES_KEPT)
    centuries.delete(centuries.keys().next().value!);
  centuries.set(key, months);
  return months;
}

function runCentury(
  opening: string,
  seed: string,
  p: MacroParameter,
): MacroMonth[] {
  const one = p("one"),
    zero = p("zero"),
    two = one + one,
    hundred = p("macroHundred"),
    perYear = p("macroMonthsPerYear");
  const dt = one / perYear;
  const unit = (name: string) =>
    seededUnit(seed, `macro-century:${name}`) * two - one;
  // The world's kind of economy: how long its swings run, and where each stood at the start.
  const creditYears =
    p("macroCreditCycleYears") +
    p("macroCreditCycleSpreadYears") * unit("credit-years");
  const stockYears =
    p("macroStockCycleYears") +
    p("macroStockCycleSpreadYears") * unit("stock-years");
  const creditPace = (two * Math.PI) / creditYears,
    stockPace = (two * Math.PI) / stockYears;
  const creditSwing = p("macroCreditCycleSwingPct"),
    stockSwing = p("macroStockCycleSwingPct");
  let credit = creditSwing * unit("credit-at"),
    creditMove = creditPace * creditSwing * unit("credit-moving");
  let stock = stockSwing * unit("stock-at"),
    stockMove = stockPace * stockSwing * unit("stock-moving");
  // The labor force grows by births less deaths among adults, at the country tier's own rates
  // from causes (each band's fifths are equal shares of it); output per worker by the tier's
  // productivity growth.
  const births = bandBirths(p),
    deaths = bandDeaths(p);
  const mean = (row: readonly number[]) =>
    row.reduce((n, v) => n + v, zero) / row.length;
  let adults = zero,
    working = zero,
    added = zero;
  AGE_BANDS.forEach((band, index) => {
    const share = p(`countryAdultShare${band}`);
    adults += share;
    working += share * p(`countryParticipation${band}`);
    added += share * (mean(births[index]!) - mean(deaths[index]!));
  });
  const laborGrowth = adults > zero ? added / adults : zero;
  const productivity = p("countryProductivityGrowthYear");
  const firstYear = p("macroCenturyFirstYear");
  const first = `${firstYear}-01`;
  const [openingYear, openingPart] = opening.split("-").map(Number) as [
    number,
    number,
  ];
  const count = (openingYear - firstYear) * perYear + openingPart;
  const spanYears = (count - one) / perYear;
  // Payroll jobs: the country's people times the share at work, grown back from the opening by the labor force.
  const peopleThousands = regions.nation.population / p("macroThousand");
  const persistence = Math.exp(-one / p("macroOutputGapPersistenceMonths"));
  const goal = p("macroInflationGoalPct") + p("macroCpiOverPceWedgePct");
  const okun = p("macroOkunOutputPerUnemploymentPoint");
  const priceResponse = p("countryPriceBusyPerYear");
  const smoothing = p("macroSmoothingBase") / p("macroMonthsPerQuarter");
  const floor = p("macroPolicyLowerBoundPct"),
    step = p("macroPolicyStepPct");
  // The bank's target moves in whole steps from the lowest range it sets; between meetings it holds.
  const target = (rate: number) =>
    Math.max(floor, floor + Math.round((rate - floor) / step) * step);
  let gap = zero,
    normal = p("macroNaturalUnemploymentPct"),
    expected = goal,
    neutral = p("macroNeutralRealRatePct"),
    aimed = neutral + expected,
    policy = target(aimed),
    price = hundred;
  // The long rates start where their own rules settle at the first policy rate.
  let treasury =
    (p("macroTreasuryIntercept") + p("macroTreasuryPerPolicy") * policy) /
    (one - p("macroTreasuryPersistence"));
  let mortgage =
    (p("macroMortgageIntercept") + p("macroMortgagePerPolicy") * policy) /
    (one - p("macroMortgagePersistence"));
  const out: MacroMonth[] = [];
  for (let index = zero; index < count; index++) {
    const month = shiftMonth(first, index, p);
    const realGap = policy - expected - neutral;
    // The swings: each feeds on itself while small and tires when large; dear credit pulls the credit swing down, and demand feeds both.
    creditMove +=
      dt *
      (p("macroCreditCycleSelfExcitation") *
        (one - (credit / creditSwing) ** two) *
        creditMove -
        creditPace * creditPace * credit -
        p("macroCreditRealRatePull") * realGap +
        p("macroCycleOutputFeedback") * gap);
    credit += dt * creditMove;
    stockMove +=
      dt *
      (p("macroStockCycleSelfExcitation") *
        (one - (stock / stockSwing) ** two) *
        stockMove -
        stockPace * stockPace * stock +
        p("macroCycleOutputFeedback") * gap);
    stock += dt * stockMove;
    const demand =
      p("macroCreditCycleDemandWeight") * creditMove +
      p("macroStockCycleDemandWeight") * stockMove -
      p("macroRealRateDemandResponse") * realGap;
    gap = persistence * gap + (one - persistence) * demand;
    // Unemployment by Okun's law around the rate people treat as normal; it never reaches zero.
    const unemployment = normal * Math.exp(-gap / (okun * normal));
    const inflation = expected + priceResponse * gap;
    price *= (one + inflation / hundred) ** dt;
    const yearEarlier = out[index - perYear];
    const years = index / perYear;
    const grown = Math.exp(productivity * years);
    out.push({
      id: `macro-month:${month}`,
      month,
      kind: "history",
      unemploymentPct: unemployment,
      priceIndex: price,
      inflationPct: yearEarlier
        ? (price / yearEarlier.priceIndex - one) * hundred
        : inflation,
      payrollJobsThousands:
        peopleThousands *
        working *
        Math.exp(laborGrowth * (years - spanYears)) *
        (one - unemployment / hundred),
      hourlyEarnings:
        p("macroCenturyFirstHourlyEarnings") * (price / hundred) * grown,
      realOutput:
        hundred * grown * Math.exp(laborGrowth * years) * (one + gap / hundred),
      outputGapPct: gap,
      naturalUnemploymentPct: normal,
      neutralRealRatePct: neutral,
      expectedInflationPct: expected,
      policyRatePct: policy,
      primeRatePct: policy + p("macroPrimeSpreadPct"),
      treasury10Pct: treasury,
      mortgage30Pct: mortgage,
    });
    // What people treat as normal follows what they lived; the bank sets next month's rate by its rule.
    normal = driftNormal(
      normal,
      unemployment,
      p("macroNaturalHysteresisMonths"),
    );
    expected = drift(expected, inflation, p("macroInflationExpectationMonths"));
    neutral = drift(neutral, treasury - inflation, p("macroNeutralRateMonths"));
    const rule =
      neutral +
      expected +
      p("macroTaylorInflationResponse") * (inflation - goal) +
      p("macroTaylorGapResponse") * gap;
    aimed += smoothing * (rule - aimed);
    policy = target(aimed);
    treasury =
      p("macroTreasuryIntercept") +
      p("macroTreasuryPersistence") * treasury +
      p("macroTreasuryPerPolicy") * policy;
    mortgage =
      p("macroMortgageIntercept") +
      p("macroMortgagePersistence") * mortgage +
      p("macroMortgagePerPolicy") * policy;
  }
  return out;
}

/**
 * This world's opening month and the months before it that play keeps: the last years of its
 * own century (at least the opening month and the twelve before it, so every first-year
 * 12-month change has its base).
 */
export function historyMonths(
  startedAt: string,
  seed: string,
  p: MacroParameter,
): MacroMonth[] {
  const months = centuryMonths(startedAt, seed, p);
  const openingYear = Number(months.at(-p("one"))!.month.slice(0, 4));
  const from = `${openingYear - p("macroHistoryKeptYears")}-01`;
  const since = months.length - months.findIndex((row) => row.month >= from);
  return months.slice(
    -Math.min(months.length, Math.max(since, p("macroHistoryMonths"))),
  );
}

/** A past month of this world's century, or undefined for a month before its first or after its opening. */
export function worldMonth(
  month: string,
  startedAt: string,
  seed: string,
  p: MacroParameter,
): Readonly<MacroMonth> | undefined {
  const index =
    (Number(month.slice(0, 4)) - p("macroCenturyFirstYear")) *
      p("macroMonthsPerYear") +
    Number(month.slice(5, 7)) -
    p("one");
  if (index < p("zero")) return undefined;
  return centuryMonths(startedAt, seed, p)[index];
}

/** A year's price index in this world's century (the mean of its months), or undefined for a year it did not run whole. */
export function worldYearPriceIndex(
  year: number,
  startedAt: string,
  seed: string,
  p: MacroParameter,
): number | undefined {
  return yearPriceIndex(centuryMonths(startedAt, seed, p), year, p);
}

/** A year's price index in a run of months that starts in January of the century's first year, or undefined for a year it did not run whole. */
export function yearPriceIndex(
  months: readonly MacroMonth[],
  year: number,
  p: MacroParameter,
): number | undefined {
  const perYear = p("macroMonthsPerYear");
  const first = (year - p("macroCenturyFirstYear")) * perYear;
  if (first < p("zero") || first + perYear > months.length) return undefined;
  let sum = p("zero");
  for (let part = p("zero"); part < perYear; part++)
    sum += months[first + part]!.priceIndex;
  return sum / perYear;
}

/**
 * The 30-year fixed mortgage rate in a past month of this world (its own century). Before the
 * first month, the first month's rate; after the opening, the opening's. A pure read of the
 * month, start date and seed, so a pass that runs before the economy's history (home values and
 * mortgages made at generation) reads the same rate the history records.
 */
export function worldMortgageRate(
  month: string,
  startedAt: string,
  seed: string,
  p: MacroParameter,
): number {
  const months = centuryMonths(startedAt, seed, p);
  const row =
    worldMonth(month, startedAt, seed, p) ??
    (month < months[0]!.month ? months[0]! : months.at(-p("one"))!);
  return row.mortgage30Pct;
}

/**
 * The unemployment rate people treat as normal follows the rate they lived at, by its ratio, so
 * a spell above it and one as far below it (in Okun's sense) leave it where it was.
 */
function driftNormal(normal: number, lived: number, months: number): number {
  return normal * Math.exp(Math.log(lived / normal) / months);
}

/** A belief that follows experience: one month of the way from what it was toward what was lived, over `months`. */
function drift(belief: number, lived: number, months: number): number {
  return belief + (lived - belief) / months;
}

/** What the sum of the states came to in a month, as the national row needs it (country-model.ts). */
export interface NationFigures {
  unemploymentPct: number;
  priceIndex: number;
  jobs: number;
  hourlyPay: number;
  realOutput: number;
  /** Sales asked of firms against what their staff makes at normal hours, less one. */
  busy: number;
}

/**
 * The national month, from the sum of the states. Nothing here moves the
 * economy: the levels are the opening month's figures times how far the
 * states' sums have moved since, the 12-month price change is read from the
 * rows themselves, and the rates a bank quotes follow the central bank's.
 * What people have come to treat as normal (the unemployment rate, the real
 * rate, the price rises they expect) follows what they have lived.
 */
export function countryMacroMonth(
  previous: Readonly<MacroMonth>,
  opening: Readonly<{ row: MacroMonth; nation: NationFigures }>,
  nation: Readonly<NationFigures>,
  yearEarlier: Readonly<MacroMonth> | undefined,
  policyRatePct: number,
  p: MacroParameter,
): MacroMonth {
  const hundred = p("macroHundred"),
    one = p("one");
  const month = shiftMonth(previous.month, one, p);
  const since = (now: number, then: number) => (then > 0 ? now / then : one);
  const priceIndex =
    opening.row.priceIndex *
    since(nation.priceIndex, opening.nation.priceIndex);
  return {
    id: `macro-month:${month}`,
    month,
    kind: "simulated",
    unemploymentPct: nation.unemploymentPct,
    priceIndex,
    inflationPct: yearEarlier
      ? (priceIndex / yearEarlier.priceIndex - one) * hundred
      : previous.inflationPct,
    payrollJobsThousands:
      opening.row.payrollJobsThousands *
      since(nation.jobs, opening.nation.jobs),
    hourlyEarnings:
      opening.row.hourlyEarnings *
      since(nation.hourlyPay, opening.nation.hourlyPay),
    realOutput:
      opening.row.realOutput *
      since(nation.realOutput, opening.nation.realOutput),
    // perception: nobody observes the gap; it is read as the opening month's reading plus how busy firms' staff have become since
    outputGapPct: opening.row.outputGapPct + nation.busy * hundred,
    naturalUnemploymentPct: driftNormal(
      previous.naturalUnemploymentPct,
      previous.unemploymentPct,
      p("macroNaturalHysteresisMonths"),
    ),
    neutralRealRatePct: drift(
      previous.neutralRealRatePct,
      previous.treasury10Pct - previous.inflationPct,
      p("macroNeutralRateMonths"),
    ),
    expectedInflationPct: drift(
      previous.expectedInflationPct,
      previous.inflationPct,
      p("macroInflationExpectationMonths"),
    ),
    policyRatePct,
    primeRatePct: policyRatePct + p("macroPrimeSpreadPct"),
    treasury10Pct:
      p("macroTreasuryIntercept") +
      p("macroTreasuryPersistence") * previous.treasury10Pct +
      p("macroTreasuryPerPolicy") * policyRatePct,
    mortgage30Pct:
      p("macroMortgageIntercept") +
      p("macroMortgagePersistence") * previous.mortgage30Pct +
      p("macroMortgagePerPolicy") * policyRatePct,
  };
}
