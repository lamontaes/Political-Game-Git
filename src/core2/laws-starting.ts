/**
 * The start date's real law for every level that covers a place.
 *
 * Rows come from `data/laws/starting-law.json`, which
 * `scripts/research/build-starting-law.py` builds from the sourced research
 * files. A place's chain is federal, its state (or district or territory), its
 * county areas, the township over it where one governs, and the place itself; only those jurisdictions' rows load, so a
 * world never carries another place's law.
 */
import type { GovernmentLevelWithTownship } from "./government-level";
import startingLaw from "./data/laws/starting-law.json" with { type: "json" };
import { placeCounty, placeRow, placeStateKey } from "./place-map";
import { corePlaceByKey } from "./place-lookup";
import { placeLocalGovernmentUnits } from "./gov-rules/local-governments";
import { parameter as p } from "./parameters";
import { worldOffsetShare, worldRate } from "./world-draw";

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

const data = startingLaw as unknown as {
  jurisdictions: Readonly<Record<string, readonly StartingLawRow[]>>;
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

/** The world's opening estimates, kept separately from statutes and ordinances. */
export function startingCalibrationRows(
  chain: LawChain,
  seed: string,
): readonly LawRowInput[] {
  return [
    ...worldLocalSalesTaxRows(chain, seed),
    ...worldPropertyTaxRows(chain, seed),
  ];
}

const OPENING_ESTIMATE = {
  tier: "general",
  effectiveDate: "1925-01-01",
  endDate: null,
  estimate: true,
} as const;

/**
 * A world's property-tax rate for a place (a county, or a state for its places
 * outside the played county): the model's typical rate on a home, moved once
 * by the world's seed at game start. No real place's rate is read.
 */
export function worldPropertyTaxShare(seed: string, placeKey: string): number {
  // stopgapId: SG-GOV-world-property-tax-rate
  return worldRate(
    p("propertyTaxEffectiveShare"),
    seed,
    `property-tax:${placeKey}`,
    "propertyTaxPlaceSpreadShare",
  );
}

/** The world's property tax at a place, in percent of a home's value, to the hundredth as a rate is published. */
export function worldPropertyTaxPercent(
  seed: string,
  placeKey: string,
): number {
  return toHundredths(worldPropertyTaxShare(seed, placeKey) * p("percent"));
}

/** The local sales tax a state's places add on, on average, in this world, in percent: the model's typical add-on moved once by the world's seed. */
export function worldLocalSalesTaxPercent(
  seed: string,
  stateKey: string,
): number {
  // stopgapId: SG-GOV-world-local-sales-tax
  return toHundredths(
    p("localSalesTaxAveragePercent") *
      (p("one") +
        worldOffsetShare(
          seed,
          `local-sales-tax:${stateKey}`,
          "localSalesTaxStateSpreadShare",
        )),
  );
}

function toHundredths(value: number): number {
  return Math.round(value * p("percent")) / p("percent");
}

/** The world's property tax on the town's homes, every level together, at its county (else its state). */
function worldPropertyTaxRows(
  chain: LawChain,
  seed: string,
): readonly LawRowInput[] {
  const county = chain.countyGeoids[0];
  const jurisdiction = county ? `county:${county}` : chain.stateKey;
  const row = {
    ...OPENING_ESTIMATE,
    level: county ? ("county" as const) : ("state" as const),
    series: "property-tax",
    unit: "percent-of-home-value",
    value: worldPropertyTaxPercent(seed, jurisdiction),
    source: "The world's opening property tax, set at game start",
    retrieved: "1925-01-01",
  };
  return [
    {
      ...row,
      jurisdiction,
      id: `estimate:${lawRowId(jurisdiction, row).slice("law:".length)}`,
    },
  ];
}

/** The state's average local sales tax in this world, as the estimate a place without its own rate reads. */
function worldLocalSalesTaxRows(
  chain: LawChain,
  seed: string,
): readonly LawRowInput[] {
  const row = {
    ...OPENING_ESTIMATE,
    level: "state" as const,
    series: "local-sales-tax-average",
    unit: "percent",
    value: worldLocalSalesTaxPercent(seed, chain.stateKey),
    source: "The world's opening local sales tax, set at game start",
    retrieved: "1925-01-01",
  };
  return [
    {
      ...row,
      jurisdiction: chain.stateKey,
      id: `estimate:${lawRowId(chain.stateKey, row).slice("law:".length)}`,
    },
  ];
}

/** Every starting-law row for the jurisdictions in a place's chain. */
export function startingLawRows(chain: LawChain): readonly LawRowInput[] {
  const rows: LawRowInput[] = [];
  for (const { jurisdiction } of chain.levels)
    for (const row of data.jurisdictions[jurisdiction] ?? [])
      rows.push({ ...row, jurisdiction, id: lawRowId(jurisdiction, row) });
  return rows;
}
