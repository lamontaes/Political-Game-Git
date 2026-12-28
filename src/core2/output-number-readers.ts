/**
 * Reading a registered output number (src/core2/output-numbers.ts) for a
 * place: the kept year row where world-metrics keeps the figure, or the
 * owning engine's own dated record where that engine keeps the rows itself
 * (the nation's months, the country tier's state months, the budgets' fiscal
 * years, the jobs engine's live records). One read
 * per figure, each a lookup; a screen words what comes back and counts
 * nothing. A figure the owner holds no value for reads null, and so does a
 * last year no record holds.
 */
import {
  historyMonths,
  monthKey,
  shiftMonth,
  type MacroMonth,
} from "./macro-model";
import { budgetsOf, governments, type GovernmentRow } from "./modules/budgets";
import { countryStateMonth, openingStateMonth } from "./modules/macro";
import type { EntityId } from "./kernel/brands";
import { corePlaceByJurisdictionId } from "./place-lookup";
import { macroMonthAt, macroMonthCount } from "./macro-reads";
import { LATEST_MONTH_LAG, regionOfPlace } from "./modules/regional";
import {
  keptOutputHistory,
  keptOutputNumber,
  outputNumber,
  type OutputReading,
} from "./output-numbers";
import { REGIONS } from "./regional-model";
import { coreAPI } from "./state";
import type { CoreAPI, CoreState } from "./types";

type Reading = OutputReading | null;

/** What one screen's reads share, so an engine's record is read once for all its figures. */
export interface OutputReads {
  readonly core: CoreState;
  readonly api: CoreAPI;
  readonly placeId: string;
  readonly memo: Map<string, unknown>;
}

export function outputReads(core: CoreState, placeId: string): OutputReads {
  return { core, api: coreAPI(core), placeId, memo: new Map() };
}

function once<T>(reads: OutputReads, key: string, make: () => T): T {
  if (!reads.memo.has(key)) reads.memo.set(key, make());
  return reads.memo.get(key) as T;
}

const reading = (
  now: number,
  before: number | null | undefined,
  recordId: string,
  beforeRecordId: string | null | undefined,
  inputs: Readonly<Record<string, number | string>> = {},
): OutputReading => ({
  now,
  before: before ?? null,
  recordId,
  beforeRecordId: before == null ? null : (beforeRecordId ?? null),
  inputs,
});

/** How many months back the latest recorded month can sit (the macro engine records a month once it has ended). */
const MONTHS_BACK = LATEST_MONTH_LAG;

/**
 * The nation's latest month and the same month a year before: the macro
 * engine's recorded rows, each fetched by its id. Before the engine's first
 * day it has recorded nothing, and the months are the ones it opens from
 * (`historyMonths`, the rows its first day writes), so the opening day reads
 * what day two will.
 */
function nationMonths(reads: OutputReads) {
  return once(reads, "macro", () => {
    const { core, api } = reads;
    const p = (key: string) => api.parameter(key);
    const yearBack = (month: string) =>
      shiftMonth(month, -p("macroMonthsPerYear"), p);
    const recorded = (month: string) => macroMonthAt(api, month);
    for (let back = 0; back <= MONTHS_BACK; back += 1) {
      const now = recorded(shiftMonth(monthKey(core.date), -back, p));
      if (now) return { now, before: recorded(yearBack(now.month)) };
    }
    if (macroMonthCount(api)) return null;
    const opening = historyMonths(core.startedAt, core.seed, p);
    const now = opening
      .filter((row) => row.month <= monthKey(core.date))
      .sort((a, b) => a.month.localeCompare(b.month))
      .at(-1);
    return now
      ? {
          now,
          before: opening.find((row) => row.month === yearBack(now.month)),
        }
      : null;
  });
}

/**
 * The state the town is in, this month and a year before, from the country
 * tier's kept months for that state (the tier holds every state's people,
 * jobs, pay and prices once; the town's regions are its place inside the
 * state, never the state). Before the tier's first day it reads the tier's opening.
 */
function stateMonths(reads: OutputReads) {
  return once(reads, "country-state", () => {
    const { core, api, placeId } = reads;
    const months = nationMonths(reads);
    if (!months || !core.modules.has("macro")) return null;
    const regionId = regionOfPlace(placeId);
    const fips = REGIONS.find((region) => region.id === regionId)?.stateFips;
    if (!fips) return null;
    // Before the tier's first day it has kept nothing, and the state reads from the tier's own opening.
    const now =
      countryStateMonth(api, fips, months.now.month) ??
      (macroMonthCount(api) ? null : openingStateMonth(api, months.now, fips));
    if (!now) return null;
    const before = months.before
      ? countryStateMonth(api, fips, months.before.month)
      : null;
    return { now, before, fips };
  });
}

/**
 * The played town's own government: the city, township or county whose
 * jurisdiction is the place. A county beside a city carries the county's own
 * jurisdiction, so it is never picked for a town that has a city; a town with
 * no city government is run by its county, which then carries the town's
 * jurisdiction, and a screen names that government as the county it is.
 * Never another town's.
 */
export function townGovernment(
  api: CoreAPI,
  placeId: string,
): GovernmentRow | undefined {
  if (!(api.state as CoreState).modules.has("core2-budgets-v1"))
    return undefined;
  const local = governments(api).filter(
    (row) => row.jurisdictionId === placeId,
  );
  return (
    local.find((row) => row.level === "city") ??
    local.find((row) => row.level === "county")
  );
}

/** The state's own government: the budgets module files it under the state's key. */
function stateGovernment(
  api: CoreAPI,
  placeId: string,
): GovernmentRow | undefined {
  if (!(api.state as CoreState).modules.has("core2-budgets-v1"))
    return undefined;
  const key = corePlaceByJurisdictionId(
    placeId as EntityId,
  )?.stateJurisdictionKey;
  return governments(api).find(
    (row) => row.level === "state" && row.id === key,
  );
}

/** Whose budget a budget reader means. */
const BUDGET_OF = {
  "town-budget": townGovernment,
  "state-budget": stateGovernment,
};
type BudgetReader = keyof typeof BUDGET_OF;

/** That government's budget in force and the fiscal year before it, each line summed. */
function budgetNow(reads: OutputReads, name: BudgetReader) {
  return once(reads, name, () => {
    const gov = BUDGET_OF[name](reads.api, reads.placeId);
    if (!gov) return null;
    const years = [...budgetsOf(reads.api, gov.id)].sort(
      (a, b) => b.fiscalYear - a.fiscalYear,
    );
    const latest = years[0];
    if (!latest) return null;
    // Last year is the fiscal year just before, and only that one.
    const prior =
      years[1]?.fiscalYear === latest.fiscalYear - 1 ? years[1] : undefined;
    const sum = (lines: Readonly<Record<string, number>>) =>
      Object.values(lines).reduce((total, minor) => total + minor, 0);
    const figures = (row: typeof latest) => ({
      revenueMinor: sum(row.revenueMinor),
      spendingMinor: sum(row.spendingMinor),
    });
    return {
      now: figures(latest),
      before: prior ? figures(prior) : null,
      recordId: latest.id,
      beforeRecordId: prior?.id ?? null,
      fiscalYear: latest.fiscalYear,
      government: gov.name,
      governmentId: gov.id,
    };
  });
}

function budgetReading(name: BudgetReader) {
  return (reads: OutputReads, field: string): Reading => {
    const budget = budgetNow(reads, name);
    const key = field as "revenueMinor" | "spendingMinor";
    return budget
      ? reading(
          budget.now[key],
          budget.before?.[key],
          budget.recordId,
          budget.beforeRecordId,
          {
            fiscalYear: budget.fiscalYear,
            government: budget.government,
            governmentId: budget.governmentId,
          },
        )
      : null;
  };
}

const READERS: Readonly<
  Record<string, (reads: OutputReads, field: string) => Reading>
> = {
  "macro-month": (reads, field) => {
    const months = nationMonths(reads);
    const now = months?.now[field as keyof MacroMonth];
    const before = months?.before?.[field as keyof MacroMonth];
    return typeof now === "number"
      ? reading(
          now,
          typeof before === "number" ? before : null,
          months!.now.id,
          months!.before?.id,
        )
      : null;
  },
  "country-state": (reads, field) => {
    const state = stateMonths(reads);
    const key = field as
      "unemploymentPct" | "hourlyPay" | "jobs" | "population";
    return state
      ? reading(
          state.now[key],
          state.before?.[key],
          state.now.id,
          state.before?.id,
        )
      : null;
  },
  "town-budget": budgetReading("town-budget"),
  "state-budget": budgetReading("state-budget"),
};

/** A registered figure for the place, this year beside last, or null where its owner holds none. */
export function readOutputNumber(reads: OutputReads, id: string): Reading {
  const number = outputNumber(id);
  if (!number) throw new Error(`No output number "${id}".`);
  if (number.kept)
    return keptOutputNumber(reads.core, reads.api, id, reads.placeId);
  const [name, field] = (number.reader ?? "").split(":") as [string, string];
  return READERS[name]?.(reads, field) ?? null;
}

/** A figure's year-by-year record, oldest first and ending with the figure shown today. */
export interface OutputPoint {
  readonly year: number;
  readonly value: number;
}

const yearOfMonth = (month: string) => Number(month.slice(0, "YYYY".length));

function budgetHistory(name: BudgetReader) {
  return (reads: OutputReads, field: string, limit: number): OutputPoint[] => {
    const gov = BUDGET_OF[name](reads.api, reads.placeId);
    if (!gov) return [];
    const byYear = new Map(
      budgetsOf(reads.api, gov.id).map((row) => [row.fiscalYear, row]),
    );
    const lines = field as "revenueMinor" | "spendingMinor";
    const points: OutputPoint[] = [];
    let year = Math.max(...byYear.keys());
    for (let row = byYear.get(year); row && points.length < limit;) {
      points.unshift({
        year,
        value: Object.values(row[lines]).reduce((sum, n) => sum + n, 0),
      });
      year -= 1;
      row = byYear.get(year);
    }
    return points;
  };
}

const HISTORIES: Readonly<
  Record<
    string,
    (reads: OutputReads, field: string, limit: number) => OutputPoint[]
  >
> = {
  // The same month of each earlier year, back to the first one the economy did not keep.
  "macro-month": (reads, field, limit) => {
    const months = nationMonths(reads);
    if (!months) return [];
    const p = (key: string) => reads.api.parameter(key);
    const points: OutputPoint[] = [];
    for (let back = 0; back < limit; back += 1) {
      const month = shiftMonth(
        months.now.month,
        -back * p("macroMonthsPerYear"),
        p,
      );
      const row =
        back === 0
          ? months.now
          : (macroMonthAt(reads.api, month) ??
            (back === 1 ? months.before : undefined));
      const value = row?.[field as keyof MacroMonth];
      if (typeof value !== "number") break;
      points.unshift({ year: yearOfMonth(month), value });
    }
    return points;
  },
  "country-state": (reads, field, limit) => {
    const state = stateMonths(reads);
    if (!state) return [];
    const p = (key: string) => reads.api.parameter(key);
    const key = field as
      "unemploymentPct" | "hourlyPay" | "jobs" | "population";
    const points: OutputPoint[] = [];
    for (let back = 0; back < limit; back += 1) {
      const month = shiftMonth(
        state.now.month,
        -back * p("macroMonthsPerYear"),
        p,
      );
      const row =
        back === 0
          ? state.now
          : (countryStateMonth(reads.api, state.fips, month) ??
            (back === 1 ? state.before : null));
      if (!row) break;
      points.unshift({ year: yearOfMonth(month), value: row[key] });
    }
    return points;
  },
  "town-budget": budgetHistory("town-budget"),
  "state-budget": budgetHistory("state-budget"),
};

/**
 * A registered figure's years for the place: the kept year rows, or the
 * owning engine's own dated records. A year nothing kept is not there.
 */
export function readOutputHistory(
  reads: OutputReads,
  id: string,
  limit: number,
): OutputPoint[] {
  const number = outputNumber(id);
  if (!number) throw new Error(`No output number "${id}".`);
  if (number.kept)
    return keptOutputHistory(reads.core, reads.api, id, reads.placeId, limit);
  const [name, field] = (number.reader ?? "").split(":") as [string, string];
  const history = HISTORIES[name];
  if (!history) throw new Error(`No history reader for "${number.reader}".`);
  return history(reads, field, limit);
}
