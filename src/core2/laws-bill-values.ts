/** A drafting reader: the law or budget of the government making the bill. */
import type { CoreAPI } from "./types";
import {
  FEE_LEVEL_BASELINE,
  FEE_LEVEL_UNIT,
  isFeeLevelSeries,
} from "./fee-levels";
import type { LawRowInput } from "./laws-starting";
import { lawChain, lawInForce } from "./modules/laws-reads";
import { budgetInForce, governmentOfJurisdiction } from "./modules/budgets";

export interface BillSubject {
  readonly kind: string;
  readonly series?: string;
  readonly question?: string;
  readonly line?: string;
  readonly unit?: string;
}

export interface BillValue {
  readonly value: number | null;
  readonly unit: string | null;
  readonly recordId: string | null;
  readonly row: LawRowInput | null;
}

/** Default jurisdiction for a catalog whose caller supplies only a level. */
export function billLevelJurisdiction(
  api: CoreAPI,
  level: "federal" | "state" | "county" | "city",
): string {
  const chain = lawChain(api);
  // A county body's laws are the county's own; with no county in the chain
  // there is no county jurisdiction (an empty one reads no law in force).
  if (level === "county")
    return chain.levels.find((l) => l.level === "county")?.jurisdiction ?? "";
  return level === "federal"
    ? "US"
    : level === "state"
      ? chain.stateKey
      : chain.levels.at(-1)!.jurisdiction;
}

/**
 * Both drafting views read this value and its source record: the law in force
 * today, or on `asOf` (the card of a bill already enacted reads the law the
 * bill replaced, the day before its own row took effect).
 */
export function billValueInForce(
  api: CoreAPI,
  subject: BillSubject,
  jurisdiction: string,
  asOf?: string,
): BillValue {
  if (subject.kind === "budget-line") {
    const government = governmentOfJurisdiction(api, jurisdiction);
    const budget = government && budgetInForce(api, government.id);
    return {
      value:
        budget && subject.line
          ? (budget.spendingMinor[subject.line] ?? 0)
          : null,
      unit: "minor",
      recordId: budget?.id ?? null,
      row: null,
    };
  }
  const series =
    subject.kind === "policy-question" ? subject.question : subject.series;
  if (!series) return { value: null, unit: null, recordId: null, row: null };
  const answer = lawInForce(api, series, asOf);
  let at = answer.levels.findIndex((row) => row.jurisdiction === jurisdiction);
  // A federal law may carry a particular state's matching rate. That state
  // is the law's target; Congress still drafts against the federal level.
  if (at < 0 && jurisdiction === billLevelJurisdiction(api, "federal"))
    at = answer.levels.findIndex((row) => row.level === "federal");
  if (at < 0) {
    // Offices use government-unit keys. A township key already in the law
    // chain stays itself; county and municipal keys resolve via their treasury.
    const government = governmentOfJurisdiction(api, jurisdiction);
    at = answer.levels.findIndex((row) => row.jurisdiction === government?.id);
  }
  if (at < 0) return feeBaseline(series, subject);
  const own = answer.levels[at]!;
  let row: LawRowInput | null = null;
  if (answer.doctrine === "additive") {
    row = own.row;
  } else {
    // Only this jurisdiction and its governing levels apply to this bill.
    // A neighboring county in the place's chain never supplies its baseline.
    const governing = answer.levels
      .slice(0, at + 1)
      .filter(
        (level) =>
          !level.setAside &&
          level.row &&
          (level.level === "federal" ||
            level.level === "state" ||
            level.jurisdiction === own.jurisdiction ||
            own.level === "city"),
      );
    if (answer.doctrine === "floor") {
      for (const level of governing)
        if (!row || (level.row!.value ?? 0) > (row.value ?? 0)) row = level.row;
    } else row = governing.at(-1)?.row ?? null;
  }
  if (!row && isFeeLevelSeries(series)) return feeBaseline(series, subject);
  return {
    value: row ? row.value : answer.doctrine === "additive" ? 0 : null,
    unit: row ? (row.unit ?? null) : (subject.unit ?? null),
    recordId: row?.id ?? null,
    row,
  };
}

/** A fee with no bill is at the schedule its budget assumes. */
function feeBaseline(series: string, subject: BillSubject): BillValue {
  return isFeeLevelSeries(series)
    ? {
        value: FEE_LEVEL_BASELINE,
        unit: FEE_LEVEL_UNIT,
        recordId: null,
        row: null,
      }
    : { value: null, unit: subject.unit ?? null, recordId: null, row: null };
}

/** The treasury already records both its law key and its office unit key. */
