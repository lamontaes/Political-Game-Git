/**
 * The local taxes a world opens with, and the state's grant of the power to levy them (owner,
 * Dec 7, 2026: "No real figures in my game"; "It's all simulated by the game").
 *
 * A state's grant of local income-tax authority is its own century's law on home rule: a state
 * whose sessions broadened its places' authority lets them tax income (stopgap
 * SG-HIST-century-local-tax-authority-question). The century sits no county or town sessions yet,
 * so a county's and a town's own taxes are the opening state of the world, drawn from its seed
 * inside each band of `century-amounts.json` openingLocalTaxes, as a share of the state's own
 * opening law (stopgap SG-LAWS-opening-local-taxes), levied by the government closest to the
 * people that has one: a local income tax only where the state grants the power and taxes income
 * itself, a local sales tax only where the state has one. The
 * combined property tax on a home is drawn the same way for the county the town lies in.
 */
import type {
  LawChain,
  LawChainLevel,
  LawRowInput,
  StartingLawRow,
} from "./laws-starting";
import { seededUnit } from "./seeded";
import { corePlaceByKey } from "./place-lookup";
import { placeLocalGovernmentUnits } from "./gov-rules/local-governments";
import centuryAmounts from "./data/laws/century-amounts.json" with { type: "json" };

/** The century's law on a policy question at a place: its record, or null where none is in force. */
export type CenturyQuestionRead = (
  seed: string,
  place: string,
  question: string,
) => { readonly id: string; readonly changedYear: number } | null;

type RowId = (
  jurisdiction: string,
  row: Pick<StartingLawRow, "series" | "tier" | "effectiveDate" | "level">,
) => string;

interface Band {
  readonly value: number;
  readonly spread: readonly [number, number];
}
const LOCAL = (
  centuryAmounts as unknown as {
    openingLocalTaxes: {
      incomeTaxShareOfStateTop: Band;
      salesTaxShareOfStateRate: Band;
      propertyTaxPercentOfValue: Band;
    };
  }
).openingLocalTaxes;

/** The home-rule question whose state law grants local income-tax authority. */
export const HOME_RULE_QUESTION =
  "us-policy-positions:government-operations.broaden-local-authority";

/** A point inside a band, fixed by the world's seed and what it is for: the opening state, never a choice in play. */
function drawIn(band: Band, seed: string, key: string): number {
  const [low, high] = band.spread;
  return low + (high - low) * seededUnit(seed, `opening-local-tax:${key}`);
}

const hundredths = (value: number) => Math.round(value * 100) / 100;

/** The world's opening property tax on a home in a jurisdiction, as an annual share of value: drawn from the seed, never a real rate. */
export function worldPropertyTaxShare(
  seed: string,
  jurisdiction: string,
): number {
  return (
    hundredths(
      drawIn(
        LOCAL.propertyTaxPercentOfValue,
        seed,
        `property-tax:${jurisdiction}`,
      ),
    ) / 100
  );
}

/**
 * The government closest to the people that can levy a tax on the place: the town where it is
 * incorporated, else the township over it, else its county where the county has a government.
 * None where no local government serves the place (an unorganized area, a territory's village).
 */
function governingLocal(chain: LawChain): LawChainLevel | undefined {
  const at = (level: LawChainLevel["level"]) =>
    chain.levels.find((l) => l.level === level);
  if (chain.incorporated) return at("city");
  const township = at("township");
  if (township) return township;
  const county = at("county");
  if (!county) return undefined;
  const units = placeLocalGovernmentUnits(corePlaceByKey(chain.placeKey));
  return units.countyStatus === "established" ? county : undefined;
}

/**
 * The state's grant of local income-tax authority, and the county's and town's own income and
 * sales taxes, as a world with this seed opens them. `stateRows` are the state's and the
 * nation's opening rows already built, read for the state's own income and sales taxes.
 */
export function openingLocalRows(
  chain: LawChain,
  seed: string,
  startedAt: string,
  stateRows: readonly LawRowInput[],
  readQuestion: CenturyQuestionRead | undefined,
  idOf: RowId,
): readonly LawRowInput[] {
  if (!readQuestion)
    throw new Error("The century is not loaded to open a world's local law.");
  const state = chain.stateKey;
  const yearStart = `${startedAt.slice(0, 4)}-01-01`;
  const opening = yearStart < startedAt ? yearStart : startedAt;
  const build = (
    level: LawRowInput["level"],
    jurisdiction: string,
    series: string,
    value: number,
    unit: string | undefined,
    effectiveDate: string,
    source: string,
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
      ...(unit ? { unit } : {}),
      terms,
    };
    return { ...base, jurisdiction, id: idOf(jurisdiction, base) };
  };
  // stopgapId: SG-HIST-century-local-tax-authority-question
  const grant = readQuestion(seed, state, HOME_RULE_QUESTION);
  const grantSince = grant
    ? `${grant.changedYear}-01-01` < startedAt
      ? `${grant.changedYear}-01-01`
      : startedAt
    : opening;
  const out: LawRowInput[] = [
    build(
      "state",
      state,
      "local-income-tax-authority",
      grant ? 1 : 0,
      undefined,
      grantSince,
      grant
        ? `The state's home-rule law of the century (${grant.id})`
        : "The century's sessions: no home-rule law in force",
      grant ? { centuryRecordIds: [grant.id] } : {},
    ),
  ];
  const stateRow = (series: string) =>
    stateRows.find(
      (row) =>
        row.jurisdiction === state &&
        row.level === "state" &&
        row.series === series &&
        row.effectiveDate <= startedAt &&
        (row.endDate === null || startedAt < row.endDate),
    );
  const local = governingLocal(chain);
  // stopgapId: SG-LAWS-opening-local-taxes
  const income = stateRow("income-tax");
  // A territory's code in place of the federal one is the nation's rate, not a state's own to share.
  const stateTop =
    income?.terms?.replacesFederal === true ? 0 : (income?.value ?? 0);
  if (grant && local && stateTop > 0) {
    const rate = hundredths(
      stateTop *
        drawIn(
          LOCAL.incomeTaxShareOfStateTop,
          seed,
          `income-tax:${local.jurisdiction}`,
        ),
    );
    if (rate > 0)
      out.push(
        build(
          local.level,
          local.jurisdiction,
          "income-tax",
          rate,
          "percent-flat",
          opening,
          `The world's opening ${local.level} income tax, a share of the state's top rate (${income!.id})`,
          {
            base: "wages",
            kind: local.level,
            nonresidentRate: rate,
            centuryRecordIds: [grant.id],
          },
        ),
      );
  }
  const sales = stateRow("sales-tax");
  const stateSales = sales?.value ?? 0;
  if (local && stateSales > 0) {
    const rate = hundredths(
      stateSales *
        drawIn(
          LOCAL.salesTaxShareOfStateRate,
          seed,
          `sales-tax:${local.jurisdiction}`,
        ),
    );
    if (rate > 0)
      out.push(
        build(
          local.level,
          local.jurisdiction,
          "sales-tax",
          rate,
          "percent",
          opening,
          `The world's opening local sales tax, a share of the state's rate (${sales!.id})`,
          { includes: "every local level together" },
        ),
      );
  }
  return out;
}

/**
 * The combined tax on a home, every level's together, a percent of its value a year, for the
 * county the town lies in (the town itself where it has none): an estimate the first dated
 * property-tax law replaces.
 */
export function openingPropertyTaxRows(
  chain: LawChain,
  seed: string,
  startedAt: string,
  idOf: RowId,
): readonly LawRowInput[] {
  const where =
    chain.levels.find((l) => l.level === "county") ??
    chain.levels.find((l) => l.level === "city");
  if (!where) return [];
  const yearStart = `${startedAt.slice(0, 4)}-01-01`;
  // stopgapId: SG-LAWS-opening-local-taxes
  const base = {
    level: where.level,
    series: "property-tax",
    tier: "general",
    value: hundredths(
      drawIn(
        LOCAL.propertyTaxPercentOfValue,
        seed,
        `property-tax:${where.jurisdiction}`,
      ),
    ),
    effectiveDate: yearStart < startedAt ? yearStart : startedAt,
    endDate: null,
    source:
      "The world's opening tax on a home, every level's together (century-amounts.json openingLocalTaxes)",
    retrieved: startedAt,
    estimate: true,
    unit: "percent-of-home-value",
    terms: { method: "every level's tax on a home together" },
  };
  return [
    {
      ...base,
      jurisdiction: where.jurisdiction,
      id: `estimate:${idOf(where.jurisdiction, base).slice("law:".length)}`,
    },
  ];
}
