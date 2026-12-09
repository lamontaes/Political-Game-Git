/**
 * The law a world opens with, for every level that covers a place.
 *
 * The amounts the century's bodies set (the minimum wage and unemployment
 * insurance so far) come from the world's own history from 1925
 * (`centuryAmount`), as a share of the world's own opening pay (owner, Dec 7,
 * 2026: "No real figures in my game"). The series not yet moved there still
 * come from `data/laws/starting-law.json`. A place's chain is federal, its
 * state (or district or territory), its county areas, the township over it
 * where one governs, and the place itself; only those jurisdictions' rows
 * load, so a world never carries another place's law.
 */
import type { GovernmentLevelWithTownship } from "./government-level";
import startingLaw from "./data/laws/starting-law.json" with { type: "json" };
import { placeCounty, placeRow, placeStateKey } from "./place-map";
import { corePlaceByKey } from "./place-lookup";
import { placeLocalGovernmentUnits } from "./gov-rules/local-governments";
import { worldOpeningScale } from "./world-opening-scale";
import { parameter } from "./parameters";
import centuryAmounts from "./data/laws/century-amounts.json" with { type: "json" };

export type LawLevelName = GovernmentLevelWithTownship;

export interface LawChainLevel {
  readonly level: LawLevelName;
  readonly jurisdiction: string;
}

export interface LawChain {
  readonly placeKey: string;
  readonly placeName: string;
  /** The town's place id in a world: its jurisdiction entity id. */
  readonly townPlaceId: string;
  readonly stateKey: string;
  /** County areas the place lies in, largest land share first. */
  readonly countyGeoids: readonly string[];
  /** A municipality governs the place; false for an unincorporated community. */
  readonly incorporated: boolean;
  readonly levels: readonly LawChainLevel[];
}

export interface StartingLawRow {
  readonly level: LawLevelName;
  readonly series: string;
  readonly tier: string;
  readonly value: number | null;
  readonly effectiveDate: string;
  readonly endDate: string | null;
  readonly source: string | readonly string[];
  readonly retrieved: string;
  readonly estimate: boolean;
  readonly unit?: string;
  readonly terms?: Readonly<Record<string, unknown>>;
  readonly note?: string;
}

/** A dated resolver input (law or calibration): jurisdiction and a stable id added. */
export interface LawRowInput extends StartingLawRow {
  readonly id: string;
  readonly jurisdiction: string;
}

interface PropertyTaxTable {
  readonly series: string;
  readonly unit: string;
  readonly source: readonly string[];
  readonly method: string;
  readonly retrieved: string;
  readonly states: Readonly<
    Record<
      string,
      {
        rate: number;
        spreadLow: number;
        spreadHigh: number;
        source?: string;
        basis?: string;
      }
    >
  >;
  readonly counties: Readonly<Record<string, number>>;
}

const data = startingLaw as unknown as {
  jurisdictions: Readonly<Record<string, readonly StartingLawRow[]>>;
  calibrations: Readonly<Record<string, readonly StartingLawRow[]>>;
  propertyTax: PropertyTaxTable;
};

export function lawChainForPlace(placeKey: string): LawChain {
  const place = corePlaceByKey(placeKey);
  if (!place) throw new Error(`Law chain needs a recorded place: ${placeKey}`);
  const stateKey = placeStateKey(placeKey);
  if (!stateKey)
    throw new Error(`Law chain needs the place's state: ${placeKey}`);
  const geoid = place.sourceGeoid ?? place.key;
  // The one place map holds the county area a town sits in; a county place has none above it.
  const row = placeRow(placeKey);
  const county = row?.level === "town" ? placeCounty(placeKey) : null;
  const counties = county ? [county.id.slice("county:".length)] : [];
  return {
    placeKey,
    placeName: place.displayName,
    townPlaceId: place.context.jurisdiction.id,
    stateKey,
    countyGeoids: counties,
    incorporated: row?.form === "municipality",
    levels: [
      { level: "federal", jurisdiction: "US" },
      { level: "state", jurisdiction: stateKey },
      ...counties.map((county): LawChainLevel => ({
        level: "county",
        jurisdiction: `county:${county}`,
      })),
      // A township over the place makes its own law, between its county's and the city's.
      ...placeLocalGovernmentUnits(place)
        .townships.slice(0, 1)
        .map((unit): LawChainLevel => ({
          level: "township",
          jurisdiction: unit.id,
        })),
      { level: "city", jurisdiction: `place:${geoid}` },
    ],
  };
}

export function lawRowId(
  jurisdiction: string,
  row: Pick<StartingLawRow, "series" | "tier" | "effectiveDate" | "level">,
): string {
  return `law:${jurisdiction}:${row.level}:${row.series}:${row.tier}:${row.effectiveDate}`;
}

/** Sourced fallback estimates, kept separately from statutes and ordinances. */
export function startingCalibrationRows(
  chain: LawChain,
): readonly LawRowInput[] {
  const rows = chain.levels.flatMap(({ jurisdiction }) =>
    (data.calibrations[jurisdiction] ?? []).map((row) => ({
      ...row,
      jurisdiction,
      id: `estimate:${lawRowId(jurisdiction, row).slice("law:".length)}`,
    })),
  );
  return [
    ...rows,
    ...propertyTaxRows(chain).map((row) => ({
      ...row,
      id: `estimate:${row.id.slice("law:".length)}`,
    })),
  ];
}

/** An amount the century left in a place's law, as a share of its scale on the world's first day. */
export interface OpeningAmount {
  /** The century's record of it. */
  readonly id: string;
  readonly share: number;
  /** The year its last change took force, or null when none did. */
  readonly changedYear: number | null;
}

type AmountReader = (
  seed: string,
  place: string,
  series: string,
  openingYear: number,
) => OpeningAmount | null | undefined;

let amountReader: AmountReader | undefined;

/** The century hands its amounts over here when it loads (`electorate-century.ts`), so the law rows need not load it. */
export function setCenturyAmountReader(read: AmountReader): void {
  amountReader = read;
}

/** A policy question's law the century left at a place: its record, or null where none is in force. */
type QuestionReader = (
  seed: string,
  place: string,
  question: string,
) => { readonly id: string; readonly changedYear: number } | null;

let questionReader: QuestionReader | undefined;

/** The century hands its question laws over here too, beside its amounts. */
export function setCenturyQuestionReader(read: QuestionReader): void {
  questionReader = read;
}

const ADOPT_INCOME_TAX = "us-policy-positions:fiscal.adopt-income-tax";
const GRADUATED_INCOME_TAX = "us-policy-positions:fiscal.graduated-income-tax";

interface ScheduleParameter {
  readonly value: number;
}
const SCHEDULE = (
  centuryAmounts as unknown as {
    incomeTaxSchedule: {
      standardDeductionAnnualPay: ScheduleParameter;
      brackets: readonly {
        overAnnualPay: ScheduleParameter;
        topRateShare: ScheduleParameter;
      }[];
    };
  }
).incomeTaxSchedule;

/** Where a territory's own income tax stands in place of the federal one (a place fact, in data). */
const IN_PLACE_OF_FEDERAL: ReadonlySet<string> = new Set(
  (
    centuryAmounts as unknown as {
      taxCodeInPlaceOfFederal: { places: readonly string[] };
    }
  ).taxCodeInPlaceOfFederal.places,
);

/** Hours of pay in a working year: 52 weeks of 40 hours. */
const HOURS_A_YEAR = 2080;

/**
 * An income tax schedule in the world's own dollars: the top rate the century set, on the
 * schedule's shape over the world's opening annual pay (`century-amounts.json`
 * incomeTaxSchedule). One bracket when the law is flat. Joint filers get every amount doubled.
 */
function incomeTaxSchedules(
  topRate: number,
  graduated: boolean,
  annualPay: number,
): Record<string, unknown> {
  const dollars = (share: number) => Math.round(share * annualPay);
  const single = {
    standardDeduction: dollars(SCHEDULE.standardDeductionAnnualPay.value),
    brackets: graduated
      ? SCHEDULE.brackets.map((b) => ({
          over: dollars(b.overAnnualPay.value),
          rate: Math.round(b.topRateShare.value * topRate * 100) / 100,
        }))
      : [{ over: 0, rate: topRate }],
  };
  return {
    single,
    "married-filing-jointly": {
      standardDeduction: single.standardDeduction * 2,
      brackets: single.brackets.map((b) => ({ ...b, over: b.over * 2 })),
    },
  };
}

/** Every starting-law row for the jurisdictions in a place's chain, in a world with this seed. */
export function startingLawRows(
  chain: LawChain,
  seed: string,
  startedAt: string,
): readonly LawRowInput[] {
  if (!seed) throw new Error("A world's opening law needs its seed.");
  const rows: LawRowInput[] = [];
  for (const { jurisdiction } of chain.levels)
    for (const row of data.jurisdictions[jurisdiction] ?? [])
      rows.push({ ...row, jurisdiction, id: lawRowId(jurisdiction, row) });
  for (const { level, jurisdiction } of chain.levels)
    if (level === "federal" || level === "state")
      rows.push(...openingAmountRows(seed, jurisdiction, startedAt));
  return rows;
}

/**
 * The amounts a place's law opens with, as the century's bodies left them: each a share of the
 * world's own opening scale, written in the row's unit only here. None where no session set one
 * (a state with no minimum wage of its own, or no unemployment program).
 */
export function openingAmountRows(
  seed: string,
  place: string,
  startedAt: string,
): readonly LawRowInput[] {
  if (!amountReader)
    throw new Error("The century is not loaded to open a world's law amounts.");
  const read = amountReader;
  const federal = place === "US";
  const level = federal ? ("federal" as const) : ("state" as const);
  const scale = worldOpeningScale(seed, startedAt);
  const openingYear = Number(startedAt.slice(0, 4));
  const amounts = new Map<string, OpeningAmount>();
  const shareOf = (series: string): number => {
    const amount = read(seed, place, series, openingYear);
    if (!amount) return 0;
    amounts.set(series, amount);
    return amount.share;
  };
  const since = (...series: string[]): string => {
    const years = series
      .map((s) => amounts.get(s)?.changedYear)
      .filter((y): y is number => typeof y === "number");
    const at = `${years.length ? Math.max(...years) : openingYear}-01-01`;
    return at < startedAt ? at : startedAt;
  };
  const row = (
    series: string,
    value: number,
    unit: string,
    effectiveDate: string,
    records: readonly string[],
    terms?: Readonly<Record<string, unknown>>,
  ): LawRowInput => {
    const base = {
      level,
      series,
      tier: "general",
      value,
      effectiveDate,
      endDate: null,
      source: records,
      retrieved: startedAt,
      estimate: false,
      unit,
      terms: { centuryRecordIds: records, ...terms },
    };
    return { ...base, jurisdiction: place, id: lawRowId(place, base) };
  };
  const out: LawRowInput[] = [];
  const ids = (...series: string[]) =>
    series.flatMap((s) => {
      const id = amounts.get(s)?.id;
      return id ? [id] : [];
    });
  const wage = Math.round(
    shareOf("minimum-wage") *
      scale.hourlyEarnings *
      parameter("minorPerDollar"),
  );
  if (wage > 0)
    out.push(
      row(
        "minimum-wage",
        wage,
        "minor/hour",
        since("minimum-wage"),
        ids("minimum-wage"),
      ),
    );
  out.push(
    ...openingTaxRows(
      seed,
      place,
      startedAt,
      scale.hourlyEarnings,
      shareOf,
      since,
      ids,
      row,
    ),
  );
  if (!federal) {
    const weekly = Math.round(
      shareOf("unemployment-weekly-maximum") * scale.hourlyEarnings,
    );
    const weeks = Math.round(shareOf("unemployment-max-weeks"));
    if (weekly > 0 && weeks > 0) {
      // The program's other terms are the jobs engine's parameters.
      // stopgapId: SG-LAWS-unemployment-program-terms
      const both = ["unemployment-weekly-maximum", "unemployment-max-weeks"];
      const at = since(...both);
      out.push(
        row("unemployment-insurance", 1, "program", at, ids(...both), {
          hasProgram: true,
          maxWeeks: weeks,
        }),
        row(
          "unemployment-weekly-maximum",
          weekly,
          "USD/week",
          at,
          ids("unemployment-weekly-maximum"),
        ),
      );
    }
  }
  return out;
}

/**
 * The taxes a place's law opens with, as the century's bodies left them: an income tax at the
 * top rate they set (the nation always; a state where its law adopted one, graduated where its law
 * says so, else flat), a corporate tax beside it, a state's sales tax, and an estate tax above the
 * exemption they set wherever its rate is above nothing. Every amount comes from the world's
 * history and its own pay; none is a published figure.
 */
function openingTaxRows(
  seed: string,
  place: string,
  startedAt: string,
  hourlyEarnings: number,
  shareOf: (series: string) => number,
  since: (...series: string[]) => string,
  ids: (...series: string[]) => string[],
  row: (
    series: string,
    value: number,
    unit: string,
    effectiveDate: string,
    records: readonly string[],
    terms?: Readonly<Record<string, unknown>>,
  ) => LawRowInput,
): readonly LawRowInput[] {
  if (!questionReader)
    throw new Error("The century is not loaded to open a world's tax law.");
  const federal = place === "US";
  const openingYear = Number(startedAt.slice(0, 4));
  const percent = (share: number) => Math.round(share * 10000) / 100;
  const annualPay = hourlyEarnings * HOURS_A_YEAR;
  const adopted = federal
    ? null
    : questionReader(seed, place, ADOPT_INCOME_TAX);
  const graduated = questionReader(seed, place, GRADUATED_INCOME_TAX);
  const lawIds = [adopted?.id, graduated?.id].filter(
    (id): id is string => !!id,
  );
  const lawSince = (at: string): string => {
    const years = [adopted, graduated].flatMap((law) =>
      law ? [law.changedYear] : [],
    );
    const latest = `${Math.max(Number(at.slice(0, 4)), ...years)}-01-01`;
    return latest < startedAt ? latest : startedAt;
  };
  const out: LawRowInput[] = [];
  // A territory whose own code stands in place of the federal one mirrors the federal rates.
  const mirrors = IN_PLACE_OF_FEDERAL.has(place);
  const federalRecords = new Map<string, string>();
  const federalShare = (series: string): number => {
    const amount = amountReader?.(seed, "US", series, openingYear);
    if (amount) federalRecords.set(series, amount.id);
    return amount?.share ?? 0;
  };
  const records = (series: string) =>
    mirrors
      ? [federalRecords.get(series)].filter((id): id is string => !!id)
      : ids(series);
  const taxesIncome = federal || mirrors || !!adopted;
  const mirrored = mirrors ? { replacesFederal: true } : {};
  const top = percent(
    mirrors
      ? federalShare("income-tax-top-rate")
      : shareOf("income-tax-top-rate"),
  );
  const indexed = {
    dollarYear: openingYear,
    brackets: "wages",
    standardDeduction: "wages",
  };
  if (taxesIncome && top > 0) {
    // stopgapId: SG-LAWS-income-tax-schedule-shape
    const system = federal || mirrors || graduated ? "graduated" : "flat";
    out.push(
      row(
        "income-tax",
        top,
        "percent-top-rate",
        lawSince(since("income-tax-top-rate")),
        [...records("income-tax-top-rate"), ...lawIds],
        {
          system,
          schedules: incomeTaxSchedules(top, system === "graduated", annualPay),
          indexed,
          ...mirrored,
        },
      ),
    );
  } else if (!federal)
    out.push(
      row(
        "income-tax",
        0,
        "percent-top-rate",
        lawSince(`${openingYear}-01-01`),
        lawIds,
        {
          system: "none",
          schedules: { single: { standardDeduction: null, brackets: [] } },
        },
      ),
    );
  const corporate = percent(
    mirrors
      ? federalShare("corporate-income-tax-rate")
      : shareOf("corporate-income-tax-rate"),
  );
  if (taxesIncome && corporate > 0)
    out.push(
      row(
        "corporate-income-tax",
        corporate,
        "percent-flat",
        lawSince(since("corporate-income-tax-rate")),
        [...records("corporate-income-tax-rate"), ...lawIds],
        {
          system: "flat",
          brackets: [{ over: 0, rate: corporate }],
          ...mirrored,
        },
      ),
    );
  if (!federal) {
    const sales = percent(shareOf("sales-tax-rate"));
    if (sales > 0)
      out.push(
        row(
          "sales-tax",
          sales,
          "percent",
          since("sales-tax-rate"),
          ids("sales-tax-rate"),
          { kind: "general sales and use tax" },
        ),
      );
  }
  // A rate rounded to a tenth of a point: a session that left a sliver leaves no tax.
  const estate = Math.round(shareOf("estate-tax-top-rate") * 1000) / 10;
  if (estate > 0) {
    const exemption =
      Math.round((shareOf("estate-tax-exemption") * hourlyEarnings) / 10000) *
      10000;
    const both = ["estate-tax-top-rate", "estate-tax-exemption"];
    out.push(
      row(
        "estate-tax",
        estate,
        "percent-top-rate",
        since(...both),
        ids(...both),
        { exemption, minRate: estate, slideOver: 0 },
      ),
    );
  }
  return out;
}

/**
 * Property tax is a survey estimate of every level's tax on a home together:
 * median taxes paid over median value, by county, from the Census Bureau's
 * American Community Survey; the state figure where the county is not
 * published, with the state's middle half of county rates as its spread.
 */
function propertyTaxRows(chain: LawChain): readonly LawRowInput[] {
  const table = data.propertyTax;
  const state = table.states[chain.stateKey];
  const county = chain.countyGeoids.find((id) => id in table.counties);
  const base = {
    series: "property-tax",
    tier: "general",
    effectiveDate: "2026-01-01",
    endDate: null,
    retrieved: table.retrieved,
    estimate: true,
    unit: "percent-of-home-value",
  };
  if (county !== undefined) {
    const jurisdiction = `county:${county}`;
    const row = {
      ...base,
      level: "county" as const,
      value: table.counties[county]!,
      source: table.source,
      terms: {
        method: table.method,
        spreadLow: state?.spreadLow ?? null,
        spreadHigh: state?.spreadHigh ?? null,
      },
    };
    return [{ ...row, jurisdiction, id: lawRowId(jurisdiction, row) }];
  }
  if (!state) return [];
  const jurisdiction = chain.stateKey;
  const row = {
    ...base,
    level: "state" as const,
    value: state.rate,
    source: state.source ?? table.source,
    terms: {
      method: state.basis ?? table.method,
      spreadLow: state.spreadLow,
      spreadHigh: state.spreadHigh,
      appliesAs: "state estimate: the county is not published",
    },
  };
  return [{ ...row, jurisdiction, id: lawRowId(jurisdiction, row) }];
}
