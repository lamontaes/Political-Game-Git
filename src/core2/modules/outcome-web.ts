/**
 * The outcome web on the new core (M3-04, "the bread and butter"): one area
 * of the world moves another, for every researched link that has both its
 * measures here.
 *
 * On the 3rd of each month (the day after world-metrics writes the town's
 * economic row), and again the day a law takes effect, each place gets one
 * dated record: every cause the links read (engine records, the law in
 * force) and every outcome the web keeps. An outcome is a kept level: its
 * place's opening level in the first month, and after that last month's
 * level moved by the month's change in its links' push, so whatever else
 * moved it (the town's own election, for turnout) stays in it. A link reads
 * its cause as it stood `lagMonths` ago; an outcome a link moves feeds the
 * links that start from it the next month.
 *
 * Nothing here draws a level or limits a factor. Engines that set a measure
 * themselves read the web's factor for it through `outcomeWebFactor`.
 */
import { addDays, makeIsoDate } from "../kernel/dates";
import { placeStateKey } from "../place-map";
import {
  awaitedRateOf,
  derivedOf,
  engineMeasure,
  engineOwned,
  fixedBaseline,
  isLaw,
  KEPT_OUTCOMES,
  keptOutcome,
  LAW_PREFIX,
  linkEffect,
  OUTCOME_WEB_MODULE_ID,
  moderatorScale,
  openingOf,
  scaleOf,
  sizeIn,
  WEB_LINKS,
  WEB_SETTINGS,
  WEB_VERSION,
  WIRED_INTO,
  type WebLink,
} from "../outcome-web-model";
import type { ModuleRow } from "../module-data";
import type { CoreAPI, CoreEventInput, CoreModule, CoreState } from "../types";
import { townMetrics, WORLD_METRICS_MODULE_ID } from "./world-metrics";
import { JOBS_MODULE_ID, laborGroupShares } from "../labor-facts";
import { townFiguresByPlace } from "../housing-reads";
import { schoolMeasure } from "../school-measures";
import { propertyTaxRateInForce } from "../housing-reads";
import { schoolsLineAboveBase } from "../budgets-treasury";
import { inTownChain } from "../laws-resolve";
import { lawChain, lawInForce, LAWS_MODULE_ID } from "./laws";
import {
  budgetLineAddedPct,
  defenseBoostPct,
  federalDeficitChangePct,
  GOV_MEASURES,
  govMeasure,
  govMeasureRecord,
  snapMaximumChangePct,
} from "../gov-measures";
import { monthEvent } from "./press";
import { closedNewspapers } from "./press";
import severityData from "../data/disasters/severity.json" with { type: "json" };
import { ELECTIONS_MODULE_ID } from "../elections-reads";
import { VOTING_MODULE_ID } from "../voting-module-id";
import { store } from "./outcome-web-reads";
export { outcomeWebFactor, placeOutcome } from "./outcome-web-reads";

/** The disasters engine's news event for a disaster, which carries its severity (src/core2/modules/disasters.ts). */
const DISASTER_KIND = "hazard.disaster";

/**
 * The outcome web's `disaster.severe` for the town, read from the disasters
 * engine's news events: the severity of the most severe disaster that began
 * here since the world opened, within the years a severe disaster is read to
 * last (Boustan, Kahn, Rhode and Yanguas 2020 pool disasters by decade),
 * citing that disaster's news event. Zero while none has; null for a place
 * the disasters engine keeps no records of.
 */
function severeDisasterReading(
  api: CoreAPI,
  placeId: string,
): { value: number; recordId: string | null } | null {
  const core = api.state;
  if (core.people.get(core.playerId ?? "")?.placeId !== placeId) return null;
  // stopgapId: SG-WEB-disaster-severity-damage-proxy
  api.stopgap("SG-WEB-disaster-severity-damage-proxy");
  const since = addDays(
    makeIsoDate(core.date),
    -Math.round(
      severityData.effectYears.value * api.parameter("daysPerMeanYear"),
    ),
  );
  let value = 0,
    recordId: string | null = null;
  for (const id of core.logByKind.get(DISASTER_KIND) ?? []) {
    const event = core.durableLog.get(id);
    const severity = Number(event?.facts?.severity);
    if (!event || event.placeId !== placeId || !(event.date > since)) continue;
    if (severity > value) [value, recordId] = [severity, event.id];
  }
  return { value, recordId };
}

/** The outcomes whose level the school engine measures (spending is not here: the web keeps no spending figure; the school engine's row is the one figure). */
const SCHOOL_MEASURED = new Set([
  "school.math-proficient-pct",
  "school.reading-proficient-pct",
  "school.graduation-pct",
]);

export { OUTCOME_WEB_MODULE_ID, WEB_LINKS };
export { carriedLink } from "../outcome-web-model";
/** The factor an engine in another family multiplies its own rate by (medical-bills.ts). */
export { webReach, type WebReach } from "../outcome-web-reach";
// The trace of laws the web carries into business prices, for the price engine.
export {
  traceWebPriceLaws,
  WEB_PRICE_ENGINE,
  WEB_PRICE_WHAT,
} from "../law-reach/web-price-trace";
const STATE_ID = "outcome-web:state";
const RUN_KIND = "outcome-web";
const SETTINGS = WEB_SETTINGS;
const MONTHS = SETTINGS.schedule.monthsPerYear;

/** One place's month: every cause read and every kept outcome, with each link's effect. */
export interface WebMonth {
  readonly id: string;
  readonly placeId: string;
  readonly month: string;
  readonly date: string;
  readonly values: Readonly<Record<string, number>>;
  readonly bases: Readonly<Record<string, number>>;
  /** Each running link's effect: a proportional change, or for a level outcome, units added. */
  readonly effects: Readonly<Record<string, number>>;
  /**
   * Each kept outcome's push from its links this month: the product of their factors, or
   * for a level outcome the units they add. Next month's level is this month's moved by
   * the change in it.
   */
  readonly pushes?: Readonly<Record<string, number>>;
  /** Dated producer rows; null means the opening was read directly from live engine records. */
  readonly engineSources: Readonly<Record<string, string | null>>;
}

interface WebState {
  readonly id: string;
  readonly openedAt: string;
  readonly openingMonth: string;
  readonly stateKey: string;
}

const monthIndex = (month: string) =>
  Number(month.slice(0, "YYYY".length)) * MONTHS +
  Number(month.slice("YYYY-".length, "YYYY-MM".length)) -
  1;
const monthKey = (index: number) =>
  `${Math.floor(index / MONTHS)}-${String((index % MONTHS) + 1).padStart(2, "0")}`;
const LAST_SAFE_DAY = "28";
/** The same day `months` earlier (days past the 28th read as the 28th). */
function dateMonthsBefore(date: string, months: number): string {
  const day = date.slice("YYYY-MM-".length);
  const index = monthIndex(date.slice(0, "YYYY-MM".length)) - months;
  return `${monthKey(index)}-${day > LAST_SAFE_DAY ? LAST_SAFE_DAY : day}`;
}

const webState = (api: CoreAPI) =>
  store(api).table("state").get(STATE_ID) as WebState | undefined;
/**
 * The day the web measures law from: the day before it opened. A law in force
 * then is part of every outcome's opening level; only a change from it moves
 * an outcome.
 */
export function webLawBase(api: CoreAPI): string | undefined {
  const state = webState(api);
  return state && addDays(makeIsoDate(state.openedAt), -1);
}
const monthRow = (api: CoreAPI, placeId: string, month: string) =>
  store(api).table("months").get(`web:${placeId}:${month}`) as
    WebMonth | undefined;

/**
 * The places the web keeps: the town (the player's place, or where most
 * households live) and every place the economy records businesses in.
 * Relatives living elsewhere don't make their place one the town models.
 */
function placesOf(api: CoreAPI): string[] {
  const core = api.state as CoreState;
  const counts = new Map<string, number>();
  for (const row of core.households.values())
    counts.set(row.placeId, (counts.get(row.placeId) ?? 0) + 1);
  const town =
    (core.playerId && core.people.get(core.playerId)?.placeId) ??
    [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
  const places = new Set(town ? [town] : []);
  if (core.modules.has(WORLD_METRICS_MODULE_ID))
    for (const row of api
      .moduleState(WORLD_METRICS_MODULE_ID)
      .table("months")
      .rows() as unknown as readonly {
      placeId: string;
      date: string;
      businessesOpen: number;
    }[])
      if (
        row.businessesOpen > 0 &&
        row.date.slice(0, "YYYY-MM".length) ===
          core.date.slice(0, "YYYY-MM".length)
      )
        places.add(row.placeId);
  return [...places].sort();
}

/**
 * The law on a policy question for the town on a date: 1 when any level's
 * latest row in force says yes, else 0. Rows are OPUS-GOV's laws module's
 * (every level's law, opened from the world's own century); where that
 * module is not open, the law-took-effect events this module recorded.
 */
export function lawValue(api: CoreAPI, series: string, date: string): number {
  const laws = SETTINGS.lawsModule;
  const open = (api.state as CoreState).modules.has(laws.moduleId);
  const rows = (open
    ? api
        .moduleState(laws.moduleId)
        .table(laws.table)
        .query(laws.index, [series])
    : store(api)
        .table("laws")
        .query("bySeries", [series])) as unknown as readonly {
    jurisdiction: string;
    value: unknown;
    effectiveDate: string;
  }[];
  const latest = new Map<string, { value: unknown; effectiveDate: string }>();
  // The town's law is its own chain's: a law another state's legislature
  // passed is that state's, not the town's.
  const chain = open ? lawChain(api) : null;
  for (const row of rows) {
    if (row.effectiveDate > date) continue;
    if (
      chain &&
      row.jurisdiction !== "US" &&
      !inTownChain(chain, row.jurisdiction)
    )
      continue;
    const held = latest.get(row.jurisdiction);
    if (!held || row.effectiveDate >= held.effectiveDate)
      latest.set(row.jurisdiction, row);
  }
  return [...latest.values()].some((row) => Number(row.value) === 1) ? 1 : 0;
}

/** Engine records outside the economy's monthly rows, read by name: the engine's own table. */
const ENGINE_READERS: Readonly<
  Record<
    string,
    (
      api: CoreAPI,
      placeId: string,
    ) => { value: number; recordId: string | null } | null
  >
> = {
  "property-tax-rate": (api, placeId) => {
    const rate = propertyTaxRateInForce(api, placeId);
    return rate ? { value: rate.share, recordId: rate.recordId } : null;
  },
  // The press module's own outlets: how many of the place's local newspapers
  // have closed (press.local-newspaper), counted from the finance ledger's
  // closing dates; null where the press keeps no outlet for the place.
  "newspapers-closed": (api, placeId) => {
    const closed = closedNewspapers(api, placeId);
    return closed ? { value: closed.count, recordId: closed.recordId } : null;
  },
  // A budget line above its Census base (gov-measures keeps the readings).
  "parks-added-pct": (api) => lineAddedPct(api, "budget.parks-added-pct"),
  "highways-added-pct": (api) => lineAddedPct(api, "budget.highways-added-pct"),
  // The SNAP maximum and the budget lines the health, assistance and schools
  // laws set, as the town's treasuries and law rows record them.
  "snap-maximum-change": (api) => snapMaximumChangePct(api),
  ...Object.fromEntries(
    [
      "healthAndHospitals",
      "welfareAndMedicaid",
      "higherEducation",
      "naturalResources",
    ].map((line) => [
      `budget-line-added:${line}`,
      (api: CoreAPI) => budgetLineAddedPct(api, line),
    ]),
  ),
  // The severity of the town's most severe disaster in the last decade, from the disasters engine's news events.
  "disaster-severity": (api, placeId) => severeDisasterReading(api, placeId),
  "schools-line-above-base": (api, placeId) => {
    const line = schoolsLineAboveBase(api, placeId);
    return line ? { value: line.pct, recordId: line.recordId } : null;
  },
  // The federal defense line above its base, as the extra defense money the
  // town's state draws by its government jobs; the web keeps one state key, the town's.
  "defense-boost-pct": (api, placeId) =>
    api.state.placeMetadata?.housingTown === placeId
      ? defenseBoostPct(
          api,
          placeStateKey(api.state.placeMetadata.placeKey) ?? "",
        )
      : null,
  // The federal budget row in force against its base: the deficit's change in
  // points of what the nation produces (the nation's, read once for every place).
  "federal-deficit-change": (api) => federalDeficitChangePct(api),
  // The corporate rate in force is the town's state law; other places keep
  // their own. A state with no corporate income tax reads zero.
  "state-corporate-rate": (api, placeId) => {
    if (!readsTownLaw(api, placeId)) return null;
    const state = lawInForce(api, "corporate-income-tax").levels.find(
      (level) => level.level === "state" && !level.setAside,
    );
    return { value: state?.row?.value ?? 0, recordId: state?.row?.id ?? null };
  },
};

/**
 * The level a law-read cause is measured from: the law in force the day
 * before the web opened (the starting law), in the measure's own unit.
 */
const BASELINE_READERS: Readonly<
  Record<
    string,
    (api: CoreAPI, placeId: string, openedAt: string) => number | undefined
  >
> = {
  "state-corporate-rate": (api, placeId, openedAt) => {
    if (!readsTownLaw(api, placeId)) return undefined;
    const day = addDays(makeIsoDate(openedAt), -1);
    const state = lawInForce(api, "corporate-income-tax", day).levels.find(
      (level) => level.level === "state" && !level.setAside,
    );
    return state?.row?.value ?? 0;
  },
  "property-tax-rate": (api, placeId, openedAt) => {
    if (!readsTownLaw(api, placeId)) return undefined;
    return (
      lawInForce(api, "property-tax", addDays(makeIsoDate(openedAt), -1))
        .value ?? undefined
    );
  },
};

/** The laws module's chain is the town's: other places keep their own laws. */
function readsTownLaw(api: CoreAPI, placeId: string): boolean {
  return (
    api.state.placeMetadata?.housingTown === placeId &&
    (api.state as CoreState).modules.has(LAWS_MODULE_ID)
  );
}

function lineAddedPct(
  api: CoreAPI,
  measure: string,
): { value: number; recordId: string | null } | null {
  const value = govMeasure(api, measure);
  return value === null
    ? null
    : { value, recordId: govMeasureRecord(api, measure) };
}

/** An engine's record for a measure in a place today, or null where it keeps none. */
function readEngine(
  api: CoreAPI,
  placeId: string,
  measure: string,
): { value: number; recordId: string | null } | null {
  const definition = engineMeasure(measure);
  if (!definition) return null;
  if (definition.reader) {
    const read = ENGINE_READERS[definition.reader]?.(api, placeId);
    return read
      ? { value: read.value * definition.unitScale, recordId: read.recordId }
      : null;
  }
  // Engine measures are read from the economy's monthly rows (world-metrics),
  // or from the month rows of the engine that owns them.
  const owner = definition.module ?? WORLD_METRICS_MODULE_ID;
  if (!(api.state as CoreState).modules.has(owner)) return null;
  const recorded = api
    .moduleState(owner)
    .table(definition.table ?? "months")
    .query("byPlace", [placeId]) as unknown as readonly ({
    date: string;
    id: string;
  } & Record<string, unknown>)[];
  const latest = recorded
    .filter((row) => row.date <= api.state.date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const row = (latest ??
    townMetrics(api).find((metrics) => metrics.placeId === placeId)) as
    Record<string, unknown> | undefined;
  const value = row?.[definition.field];
  return typeof value === "number"
    ? { value: value * definition.unitScale, recordId: latest?.id ?? null }
    : null;
}

const ENGINE_CAUSES = [
  ...new Set(
    WEB_LINKS.flatMap((link) => [link.from, link.moderator?.measure ?? ""]),
  ),
]
  .filter((measure) => engineMeasure(measure))
  .sort();
const GOV_CAUSES = [
  ...new Set(
    WEB_LINKS.flatMap((link) => [link.from, link.moderator?.measure ?? ""]),
  ),
]
  .filter(
    (measure) =>
      (GOV_MEASURES as readonly string[]).includes(measure) &&
      // One that is also an engine measure is read as one (ENGINE_READERS).
      !engineMeasure(measure),
  )
  .sort();
const LAW_CAUSES = [
  ...new Set(
    WEB_LINKS.flatMap((link) => [link.from, link.moderator?.measure ?? ""]),
  ),
]
  .filter(isLaw)
  .sort();

interface Reading {
  readonly api: CoreAPI;
  readonly placeId: string;
  readonly stateKey: string;
  /** The day before the web opened: the law a law cause is measured from. */
  readonly lawBase: string;
  readonly index: number;
  readonly openingIndex: number;
  readonly values: Record<string, number>;
  /** Each engine cause as first read at the opening (the baselines row). */
  readonly first: Readonly<Record<string, number>>;
}

/** The place's record for a month, or the nearest earlier one back to the opening. */
function rowAt(r: Reading, index: number): WebMonth | undefined {
  for (let at = index; at >= r.openingIndex; at -= 1) {
    const row = monthRow(r.api, r.placeId, monthKey(at));
    if (row) return row;
  }
  return undefined;
}

/** A cause's value as it stood in month `index` (today's date shifted back for a law). */
function causeAt(r: Reading, measure: string, index: number): number | null {
  if (isLaw(measure)) {
    // A date before the web opened reads the law the world opened with, the
    // law it is measured from: a place that repeals a law it began with feels
    // the repeal a lag later, and a law the century changed just before the
    // opening is part of where the place began, not a change.
    const date = dateMonthsBefore(r.api.state.date, r.index - index);
    return lawValue(
      r.api,
      measure.slice(LAW_PREFIX.length),
      date < r.lawBase ? r.lawBase : date,
    );
  }
  const derived = derivedOf(measure);
  const kept = derived?.measure ?? measure;
  if (index >= r.index && !keptOutcome(kept)) return r.values[measure] ?? null;
  const row =
    index >= r.openingIndex
      ? rowAt(r, Math.min(index, r.index - 1))
      : undefined;
  if (keptOutcome(kept)) {
    // Measured against the place's own opening level, made by the world.
    const base = r.first[kept];
    if (base === undefined) return null;
    const value = row?.values[kept] ?? base;
    if (!derived) return value;
    if (derived.suffix === ":pct-of-start")
      return (value / base) * SETTINGS.indexStart;
    if (derived.suffix === ":moved-by-causes") return value - base;
    // A level adds its causes rather than multiplying, so it has no percent.
    return scaleOf(kept) === "level"
      ? null
      : (value / base - 1) * SETTINGS.indexStart;
  }
  // An engine record before the web opened reads as it was first read at the
  // opening. The opening month's row is rewritten when a law or a budget
  // change takes effect that month, and reading that row back would carry the
  // change into every earlier month a phased link averages.
  if (index < r.openingIndex) {
    // A cause set by law reads as the law stood the day before the web
    // opened (its baseline reader), not as first read: a rate raised in the
    // opening month is already in the first reading, and a lagged link must
    // not see it before its lag has passed.
    const lawLevel = engineMeasure(measure)?.baselineReader
      ? baselineOf(r, measure)
      : undefined;
    if (lawLevel !== undefined) return lawLevel;
    if (r.first[measure] !== undefined) return r.first[measure];
  }
  return (
    (row ?? rowAt(r, r.openingIndex))?.values[measure] ??
    r.values[measure] ??
    null
  );
}

/**
 * The level a cause is measured from: where the world stood when the web
 * opened. A law reads the law the world opened with; a line above its base
 * is zero by definition; every other cause reads its own first reading.
 */
function baselineOf(r: Reading, measure: string): number | undefined {
  if (isLaw(measure))
    return lawValue(r.api, measure.slice(LAW_PREFIX.length), r.lawBase);
  const reader = engineMeasure(measure)?.baselineReader;
  const opened = webState(r.api)?.openedAt;
  const lawLevel =
    reader && opened
      ? BASELINE_READERS[reader]?.(r.api, r.placeId, opened)
      : undefined;
  if (lawLevel !== undefined) return lawLevel;
  return (
    fixedBaseline(measure) ??
    (
      store(r.api).table("baselines").get(r.placeId) as unknown as
        { values: Record<string, number> } | undefined
    )?.values[measure] ??
    rowAt(r, r.openingIndex)?.values[measure] ??
    r.values[measure]
  );
}

/** The cause a link reads: as it stood after the lag, averaged over the link's phase-in months. */
function phasedCause(r: Reading, link: WebLink, index: number): number | null {
  const months = Math.max(1, link.phaseInMonths ?? 1);
  let sum = 0;
  for (let k = 0; k < months; k += 1) {
    const value = causeAt(r, link.from, index - k);
    if (value === null) return k ? sum / k : null;
    sum += value;
  }
  return sum / months;
}

/** One link's effect this month, or null when its cause can't be read. */
function effectOf(r: Reading, link: WebLink): number | null {
  // An outcome feeds the links from it the month after it moves.
  const chained = keptOutcome(derivedOf(link.from)?.measure ?? link.from);
  const index = r.index - Math.max(link.lagMonths, chained ? 1 : 0);
  const value = phasedCause(r, link, index);
  // A level that opens at zero counts all its causes have added (container
  // recycling, borrowing cost, the corporate rate): a law already in force
  // when the web opened adds its full effect from day one, measured from no
  // law, so the opening is the world's own law and not a published level.
  const baseline =
    isLaw(link.from) && openingOf(link.to) === "zero"
      ? 0
      : baselineOf(r, link.from);
  if (value === null || baseline === undefined) return null;
  // A lagged law effect does not outlast the law: once the law is back where
  // the place began, the effect ends that day, not a lag later.
  if (
    link.lagMonths > 0 &&
    isLaw(link.from) &&
    value !== baseline &&
    causeAt(r, link.from, r.index) === baseline
  )
    return 0;
  let effect = linkEffect(link, sizeIn(link, r.stateKey), value, baseline);
  if (link.moderator) {
    const level = causeAt(r, link.moderator.measure, index);
    if (level === null)
      return link.moderator.mode === "only-when" ? null : effect;
    effect *= moderatorScale(link.moderator, level);
  }
  // No move is a plain zero (a negative size times zero gives -0).
  return effect === 0 ? 0 : effect;
}

/**
 * The town's presidential turnout, from its own count: the share of the eligible voters
 * the count reached, named and counted alike (the voting module's result row), for a
 * presidential general election held after `since`. Null where none was.
 */
function townPresidentialTurnout(
  api: CoreAPI,
  placeId: string,
  since: string | null,
): { value: number; recordId: string } | null {
  const core = api.state as CoreState;
  if (
    !core.modules.has(ELECTIONS_MODULE_ID) ||
    !core.modules.has(VOTING_MODULE_ID) ||
    core.people.get(core.playerId ?? "")?.placeId !== placeId
  )
    return null;
  const results = api.moduleState(VOTING_MODULE_ID).table("results");
  let found: { value: number; recordId: string; date: string } | null = null;
  for (const contest of api
    .moduleState(ELECTIONS_MODULE_ID)
    .table("contests")
    .rows() as unknown as readonly {
    id: string;
    officeId: string;
    electionDate: string;
  }[]) {
    if (contest.officeId !== "office:US:president") continue;
    const date = contest.electionDate;
    if (date > core.date || (since !== null && date <= since)) continue;
    const result = results.get(`result:${contest.id}`) as unknown as
      | {
          id: string;
          namedTurnout: number;
          namedEligible: number;
          countedTurnout: number;
          countedEligible: number;
        }
      | undefined;
    const eligible =
      (result?.namedEligible ?? 0) + (result?.countedEligible ?? 0);
    if (!result || eligible <= 0) continue;
    if (found && found.date >= date) continue;
    found = {
      value:
        (SETTINGS.indexStart * (result.namedTurnout + result.countedTurnout)) /
        eligible,
      recordId: result.id,
      date,
    };
  }
  return found && { value: found.value, recordId: found.recordId };
}

/** Outcomes the town's own records set when they are made: the level is then the record. */
const OWN_RECORDS: Readonly<
  Record<
    string,
    (
      api: CoreAPI,
      placeId: string,
      since: string | null,
    ) => { value: number; recordId: string } | null
  >
> = { "voting.turnout-pct": townPresidentialTurnout };

const PERCENT = 100;
const PER_TEN_THOUSAND = 10_000;
const MINOR_PER_DOLLAR = 100;

/**
 * A kept outcome's level in a place as the world's own records put it when
 * the web opens, by the outcome's `opening` (outcome-web.json): null where
 * the engine keeps no record of it here yet.
 */
function madeOpening(
  api: CoreAPI,
  placeId: string,
  outcome: string,
  values: Readonly<Record<string, number>>,
): number | null {
  // The economy's monthly rows hold the town's people, homes and pay; with
  // no economy installed there is nothing to read yet.
  const economy = (api.state as CoreState).modules.has(WORLD_METRICS_MODULE_ID);
  const metrics = () =>
    (economy
      ? townMetrics(api).find((row) => row.placeId === placeId)
      : undefined) as
      (Record<string, number | undefined> & { placeId: string }) | undefined;
  switch (openingOf(outcome)) {
    case "engine":
      return (
        values[outcome] ?? readEngine(api, placeId, outcome)?.value ?? null
      );
    case "own-record":
      return OWN_RECORDS[outcome]?.(api, placeId, null)?.value ?? null;
    case "homeless-per-10k": {
      const row = metrics();
      const people = row?.people ?? 0;
      return people > 0 && row?.peopleWithoutHome !== undefined
        ? (row.peopleWithoutHome * PER_TEN_THOUSAND) / people
        : null;
    }
    case "renter-share": {
      const households = metrics()?.households ?? 0;
      if (households <= 0) return null;
      const renters = townFiguresByPlace(api, new Set([placeId])).get(
        placeId,
      )?.renters;
      return households > 0 && renters !== undefined
        ? (renters * PERCENT) / households
        : null;
    }
    case "labor-group": {
      if (!(api.state as CoreState).modules.has(JOBS_MODULE_ID)) return null;
      const group = laborGroupShares(api, placeId)[
        outcome as keyof ReturnType<typeof laborGroupShares>
      ];
      return group && group.of > 0 ? (group.at * PERCENT) / group.of : null;
    }
    case "median-hourly": {
      const minor = metrics()?.medianHourlyMinor ?? 0;
      return minor > 0 ? minor / MINOR_PER_DOLLAR : null;
    }
    default:
      return null;
  }
}

/**
 * A kept outcome's opening level in a place: what the world's records make
 * it (madeOpening); an index of 100 at the place's own opening where no
 * engine keeps the outcome (or none has a record here yet, a stand-in the
 * engine's first record replaces); zero for a level that counts only what its
 * causes add; or, for the few rates an engine still starts from, the
 * published rate (SG-WEB-absolute-rates-await-engines).
 */
function openingLevel(
  api: CoreAPI,
  placeId: string,
  stateKey: string,
  outcome: string,
  values: Readonly<Record<string, number>>,
): { value: number; standIn: boolean } {
  const opening = openingOf(outcome);
  if (opening === "awaited") {
    // stopgapId: SG-WEB-absolute-rates-await-engines
    api.stopgap("SG-WEB-absolute-rates-await-engines");
    return { value: awaitedRateOf(outcome, stateKey).value, standIn: false };
  }
  if (opening === "zero") return { value: 0, standIn: false };
  if (opening === "index")
    return { value: SETTINGS.indexStart, standIn: false };
  const made = madeOpening(api, placeId, outcome, values);
  if (made !== null) return { value: made, standIn: false };
  return {
    value: scaleOf(outcome) === "level" ? 0 : SETTINGS.indexStart,
    standIn: true,
  };
}

/** Compute and record one place's month. */
function recordMonth(api: CoreAPI, placeId: string, state: WebState): WebMonth {
  const date = api.state.date;
  const month = date.slice(0, "YYYY-MM".length);
  const baselines = store(api).table("baselines");
  const opening = baselines.get(placeId) as unknown as
    | {
        id: string;
        date: string;
        values: Record<string, number>;
        standIns?: readonly string[];
      }
    | undefined;
  const bases: Record<string, number> = { ...opening?.values };
  // Outcomes that opened as an index because their engine had no record yet:
  // the first record the engine makes becomes the level (rebase, below).
  const standIns = new Set(opening?.standIns ?? []);
  const r: Reading = {
    api,
    placeId,
    stateKey: state.stateKey,
    lawBase: addDays(makeIsoDate(state.openedAt), -1),
    index: monthIndex(month),
    openingIndex: monthIndex(state.openingMonth),
    values: {},
    first: bases,
  };
  const engineSources: Record<string, string | null> = {};
  let newBaseline = false;
  for (const measure of ENGINE_CAUSES) {
    const reading = readEngine(api, placeId, measure);
    if (reading === null) continue;
    r.values[measure] = reading.value;
    engineSources[measure] = reading.recordId;
    // A later law event can rewrite the opening month's web row. Keep the
    // first engine reading separately so that it cannot erase the change.
    if (bases[measure] === undefined) {
      bases[measure] = reading.value;
      newBaseline = true;
    }
  }
  // The government's own measures (minimum wage, a budget line): the same
  // reading, from the engines' records, citing the record the value stands on.
  for (const measure of GOV_CAUSES) {
    const value = govMeasure(api, measure);
    if (value === null) continue;
    r.values[measure] = value;
    engineSources[measure] = govMeasureRecord(api, measure);
    if (bases[measure] === undefined) {
      bases[measure] = value;
      newBaseline = true;
    }
  }
  for (const measure of LAW_CAUSES)
    r.values[measure] = lawValue(api, measure.slice(LAW_PREFIX.length), date);
  const effects: Record<string, number> = {};
  const pushes: Record<string, number> = {};
  // Last month's record (the nearest earlier one): each outcome carries on from it.
  const before = rowAt(r, r.index - 1);
  // Each outcome's opening level in the place, made by the world and read
  // once, before any link reads it: an engine's own record where one is kept,
  // else an index of 100 at the place's own opening (openingLevel).
  for (const outcome of KEPT_OUTCOMES) {
    if (bases[outcome] !== undefined) continue;
    const made = openingLevel(api, placeId, state.stateKey, outcome, r.values);
    bases[outcome] = made.value;
    if (made.standIn) standIns.add(outcome);
    newBaseline = true;
  }
  /** The engine's first record of an outcome that opened as a stand-in becomes its level. */
  const rebase = (outcome: string, value: number, push: number) => {
    if (!standIns.delete(outcome)) return;
    bases[outcome] =
      scaleOf(outcome) === "level"
        ? value - push
        : push > 0
          ? value / push
          : value;
    newBaseline = true;
  };
  for (const outcome of KEPT_OUTCOMES) {
    // An engine's own record of the outcome stands as read (poverty).
    if (engineOwned(outcome) && r.values[outcome] !== undefined) {
      rebase(outcome, r.values[outcome]!, 1);
      continue;
    }
    const level = scaleOf(outcome) === "level";
    let product = 1,
      added = 0;
    for (const link of WIRED_INTO.get(outcome) ?? []) {
      const effect = effectOf(r, link);
      if (effect === null) continue;
      effects[link.key] = effect;
      if (level) added += effect;
      else product *= 1 + effect;
    }
    const push = level ? added : product;
    pushes[outcome] = push;
    const base = bases[outcome]!;
    const last = before?.values[outcome];
    const lastPush = before?.pushes?.[outcome];
    r.values[outcome] =
      last === undefined || lastPush === undefined
        ? level
          ? base + added
          : base * product
        : level
          ? last + (push - lastPush)
          : lastPush > 0
            ? last * (push / lastPush)
            : base * product;
    // The town's own record of the outcome, where one was made since last month, is
    // the level from now on (the links go on moving it from there).
    const own = OWN_RECORDS[outcome]?.(api, placeId, before?.date ?? null);
    if (own) {
      rebase(outcome, own.value, push);
      r.values[outcome] = own.value;
      engineSources[outcome] = own.recordId;
    }
    // An outcome the school engine measures stands on its records: the share
    // its students reached last school year, citing that record.
    const measured = SCHOOL_MEASURED.has(outcome)
      ? schoolMeasure(api, placeId, outcome)
      : null;
    if (measured) {
      rebase(outcome, measured.value, push);
      r.values[outcome] = measured.value;
      engineSources[outcome] = measured.recordId;
    }
  }
  if (newBaseline)
    baselines.put({
      id: placeId,
      date: opening?.date ?? date,
      values: { ...bases },
      standIns: [...standIns].sort(),
    });
  const row: WebMonth = {
    id: `web:${placeId}:${month}`,
    placeId,
    month,
    date,
    values: r.values,
    bases,
    effects,
    pushes,
    engineSources,
  };
  store(api)
    .table("months")
    .put(row as unknown as ModuleRow);
  return row;
}

/** The month's one public record for a place: what moved since the month before (the town hears it through the press and the news). */
function announce(api: CoreAPI, row: WebMonth): void {
  const before = monthRow(
    api,
    row.placeId,
    monthKey(monthIndex(row.month) - 1),
  );
  const made = monthEvent(api, row, before?.values ?? {});
  if (made) api.emit(made.event);
}

function run(api: CoreAPI, announced = false): void {
  const state = webState(api);
  if (!state) return;
  // Kept outcomes hold at their base apart from their causes; see the stopgap.
  api.stopgap("SG-WEB-outcome-drift");
  // No field counts the SNAP benefit's recipients into SNAP receipt, and no engine keeps food insecurity; both stay ledger numbers.
  api.stopgap("SG-WEB-snap-receipt-ledger");
  api.stopgap("SG-WEB-food-insecurity-ledger");
  // A cause of poverty that reaches no incomes yet (poverty itself is the engine's).
  api.stopgap("SG-WEB-poverty-licensing-no-engine");
  api.stopgap("SG-WEB-housing-links-unsized");
  for (const placeId of placesOf(api)) {
    const row = recordMonth(api, placeId, state);
    if (announced) announce(api, row);
  }
}

function schedule(api: CoreAPI): void {
  const date = api.state.date;
  const day = String(SETTINGS.schedule.dayOfMonth).padStart(2, "0");
  const thisMonth = `${date.slice(0, "YYYY-MM".length)}-${day}`;
  const next =
    thisMonth > date
      ? thisMonth
      : `${monthKey(monthIndex(date.slice(0, "YYYY-MM".length)) + 1)}-${day}`;
  api.moduleCalendar(OUTCOME_WEB_MODULE_ID).schedule({
    key: `outcome-web:${next}`,
    date: next,
    kind: RUN_KIND,
    source: {
      tag: "SOURCED",
      asOf: date,
      citation: `${WEB_VERSION}: data/research/outcome-web/links.json.`,
    },
    sourceRecordIds: [STATE_ID],
  });
}

/** Record a law-took-effect event (the laws module's own rows win where it is open). */
function recordLaw(api: CoreAPI, event: Readonly<CoreEventInput>): void {
  const facts = event.facts ?? {};
  if (!facts.series) return;
  store(api)
    .table("laws")
    .put({
      id: facts.lawId || event.id,
      series: facts.series,
      jurisdiction: facts.jurisdiction ?? event.placeId,
      value: Number(facts.value),
      effectiveDate: event.date,
    });
}

export const OUTCOME_WEB_MODULE: CoreModule = {
  id: OUTCOME_WEB_MODULE_ID,
  state: {
    schemaVersion: 1,
    tables: {
      state: {},
      baselines: {},
      months: { indexes: { byPlace: { fields: ["placeId"] } } },
      laws: { indexes: { bySeries: { fields: ["series"] } } },
    },
  },
  eventKinds: [SETTINGS.lawsModule.eventKind],
  onEvent(api, event) {
    // Another state's act is a national event, not the town's law: the web reads
    // the town's laws, so it neither records it nor rewrites the month for it
    // (the rewrite would overwrite what the month's other readers laid on it).
    if (String(event.placeId).startsWith("national:")) return;
    recordLaw(api, event);
    // A law moves the record the day it takes effect, not at month's end.
    run(api);
  },
  onCalendarWork(api, work) {
    if (work.kind !== RUN_KIND) return;
    run(api, true);
    schedule(api);
  },
  onDay(api) {
    if (webState(api)) return;
    const core = api.state as CoreState;
    store(api)
      .table("state")
      .put({
        id: STATE_ID,
        openedAt: core.date,
        openingMonth: core.date.slice(0, "YYYY-MM".length),
        stateKey: placeStateKey(core.placeMetadata.placeKey) ?? "",
      });
    run(api);
    schedule(api);
  },
};
