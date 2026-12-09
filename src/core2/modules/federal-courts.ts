/**
 * The federal courts, as a national flow and a stock (Nation, Nov 8, 2026).
 * No case, judge or defendant is kept: the federal courts are results and
 * counts, and who was sentenced is built when someone opens the case
 * (pool item justice-federal-case-stream). Each month, for each offense
 * group, the nation's own offending (each adult's age-band arrest strength
 * times their income fifth's hardship, the crime engine's weights, over the
 * country tier's people) brings federal cases at the group's case strength
 * (src/core2/data/justice/federal-groups.json and src/core2/data/justice/federal-courts.json).
 * The case engine decides them by the one rule the states' courts use
 * (src/core2/justice-counted.ts): a federal case is charged on a finished
 * investigation, so its evidence is whole; the defendants' prior arrests at
 * the offending's own mean age set the place in the statute's range, and the
 * share that pleads cuts it. Everyone sent to custody serves the term less
 * the good time the statute allows (18 U.S.C. 3624(b)). The opening stock is
 * where that flow rests (each month's admissions times the months served),
 * so the stock is the world's own; the Sentencing Commission's admissions and
 * mean sentences and the Bureau of Prisons' stock are checks in tests.
 * The reduce-mandatory-minimums law in force, once Congress enacts it, takes
 * the sentence of the cases still subject to a minimum down to the mean of
 * cases relieved of it, in the group's mandatory-minimum share of cases, for
 * the admissions after the law took effect: the stock falls as the people
 * sentenced under it, not the ones already inside, leave.
 */
import ussc from "../../../data/research/justice/ussc-federal-sentencing-fy2025.json" with { type: "json" };
import groups from "../data/justice/federal-groups.json" with { type: "json" };
import causes from "../data/justice/federal-courts.json" with { type: "json" };
import { addDays, makeIsoDate } from "../kernel/dates";
import { lawApplied } from "../law-reach/applied";
import { allCountryStates } from "../macro-reads";
import { COUNTRY_AGE_BANDS } from "../country-model";
import {
  countedVerdict,
  priorArrests,
  sentenceFromRange,
} from "../justice-counted";
import { offendingWeight } from "../crime-offending";
import type { CoreAPI, CoreModule, CoreState } from "../types";
import { lawInForce } from "./laws";

const FEDERAL_COURTS_MODULE_ID = "federal-courts";
const RUN_KIND = "federal-courts";
const MONTHS_PER_YEAR = 12;
const DAYS_PER_YEAR = 365;
const DAYS_PER_MONTH = DAYS_PER_YEAR / MONTHS_PER_YEAR;
export const REDUCE_MANDATORY_MINIMUMS =
  "us-federal-positions:justice-rights.reduce-mandatory-minimums";

const GROUPS = groups as unknown as Readonly<
  Record<
    "Drug" | "Weapons" | "Immigration" | "SexOffenses" | "Fraud" | "Robbery",
    { readonly bop: readonly string[]; readonly ussc: readonly string[] }
  >
>;
export type FederalGroup = keyof typeof GROUPS;
type Group = FederalGroup;
export const FEDERAL_GROUPS = Object.keys(GROUPS) as Group[];

interface GroupCause {
  readonly statute: string;
  readonly minMonths: number;
  readonly maxMonths: number;
  readonly caseStrength: number;
}
const CAUSES = causes as unknown as {
  goodTimeDaysPerYear: { value: number };
  recordStrength: { value: number };
  groups: Readonly<Record<Group, GroupCause>>;
};

interface UsscOffense {
  readonly id: string;
  readonly sentenced: number;
}
/** The Commission's mandatory-minimum table: the strength the reduce law works through. */
const USSC = ussc as unknown as {
  offenses: readonly UsscOffense[];
  mandatoryMinimums: {
    stillSubjectAtSentencingPct: number;
    meanMonthsStillSubject: number;
    meanMonthsRelieved: number;
    shareOfMandatoryMinimumCasesByOffensePct: Readonly<Record<string, number>>;
  };
  individualsSentenced: number;
};

/** The USSC offense ids behind a group, as the mandatory-minimum table names them. */
const MM_KEY: Readonly<Record<Group, string>> = {
  Drug: "drug",
  Weapons: "firearms",
  Immigration: "",
  SexOffenses: "sexual-abuse",
  Fraud: "fraud",
  Robbery: "",
};

export interface FederalCourtsRow {
  readonly id: string;
  readonly month: string;
  readonly group: string;
  /** Federal cases sentenced this month, and of them, admitted to prison. */
  readonly sentenced: number;
  readonly admitted: number;
  /** Months each admission serves (the term less good time), before the reduce law's factor. */
  readonly servedMonths: number;
  readonly released: number;
  readonly stock: number;
  /** The people sentenced before the law reduced minimums, and under it. */
  readonly oldStock: number;
  readonly newStock: number;
  /** The reduce-mandatory-minimums law's factor on the admissions' sentence (1 where not in force). */
  readonly sentenceFactor: number;
  readonly lawIds: readonly string[];
}

const monthOf = (date: string) => date.slice(0, "YYYY-MM".length);
const table = (api: CoreAPI, name: string) =>
  api.moduleState(FEDERAL_COURTS_MODULE_ID).table(name);

/** The middle age of each country age band, the age its people offend at. */
const BAND_AGE: readonly number[] = COUNTRY_AGE_BANDS.map((band) => {
  const [from, to] = band.split("-");
  const low = Number.parseInt(from!, 10);
  const high = to === "plus" || to === undefined ? low + 15 : Number(to);
  return (low + high + 1) / 2;
});

/**
 * The nation's offending: every adult in the country tier at their age band's
 * arrest strength times their income fifth's hardship (the crime engine's
 * weights), and the mean age that offending is at.
 */
export function nationalOffending(api: CoreAPI): {
  weight: number;
  meanAge: number;
} {
  let weight = 0,
    aged = 0;
  for (const state of allCountryStates(api))
    for (const cell of state.cells) {
      const age = BAND_AGE[cell.band] ?? BAND_AGE[0]!;
      const w = cell.people * offendingWeight(age, cell.fifth);
      weight += w;
      aged += w * age;
    }
  return { weight, meanAge: weight > 0 ? aged / weight : 0 };
}

/**
 * A group's federal cases this month and how they end: sentenced at the
 * group's case strength on the nation's offending, convicted on a whole
 * investigation's evidence (appointed counsel, no money of their own), and
 * sentenced in the statute's range by the case engine at the defendants'
 * prior arrests; the custody term less good time is the months served.
 */
export function federalFlow(
  api: CoreAPI,
  group: Group,
  offending = nationalOffending(api),
): { sentenced: number; admitted: number; servedMonths: number } {
  const cause = CAUSES.groups[group];
  const sentenced = (cause.caseStrength * offending.weight) / MONTHS_PER_YEAR;
  if (sentenced <= 0) return { sentenced: 0, admitted: 0, servedMonths: 0 };
  const verdict = countedVerdict(api, 1, 0);
  const sentence = sentenceFromRange(
    api,
    cause.minMonths,
    cause.maxMonths,
    priorArrests(api.state, offending.meanAge),
    verdict.share,
    { statute: cause.statute },
    CAUSES.recordStrength.value,
  );
  // Federal custody is prison, whatever the term; a term over a year earns
  // good time, a shorter one is served in full.
  const long = sentence.prison;
  const kept = 1 - CAUSES.goodTimeDaysPerYear.value / DAYS_PER_YEAR;
  const servedDays =
    (1 - long) * sentence.jailDays + long * sentence.prisonDays * kept;
  return {
    sentenced,
    admitted: sentenced * sentence.incarcerated,
    servedMonths: servedDays / DAYS_PER_MONTH,
  };
}

const sum = (ids: readonly string[], pick: (o: UsscOffense) => number) =>
  USSC.offenses
    .filter((o) => ids.includes(o.id))
    .reduce((n, o) => n + pick(o), 0);

/**
 * How far the reduce-mandatory-minimums law takes the group's mean sentence:
 * the share of its cases still subject to a minimum (the Commission's share
 * of all cases still subject, times the group's share of those cases, over
 * the group's own cases) moves from the mean sentence of cases still subject
 * to that of cases relieved of it.
 */
export function reductionFactor(group: Group): number {
  const mm = USSC.mandatoryMinimums;
  const share =
    (mm.shareOfMandatoryMinimumCasesByOffensePct[MM_KEY[group]] ?? 0) / 100;
  const ids = GROUPS[group].ussc as readonly string[];
  const cases = sum(ids, (o) => o.sentenced);
  if (!cases || !share) return 1;
  const subject = Math.min(
    1,
    (USSC.individualsSentenced *
      (mm.stillSubjectAtSentencingPct / 100) *
      share) /
      cases,
  );
  return 1 - subject * (1 - mm.meanMonthsRelieved / mm.meanMonthsStillSubject);
}

/** The latest month's row for a group, or undefined. */
export function federalCourtsFor(
  api: CoreAPI,
  group: string,
): FederalCourtsRow | undefined {
  if (!(api.state as CoreState).modules.has(FEDERAL_COURTS_MODULE_ID))
    return undefined;
  const latest = (
    table(api, "state").get("federal-courts:state") as unknown as
      { latest?: Record<string, string> } | undefined
  )?.latest?.[group];
  return latest
    ? (table(api, "months").get(latest) as unknown as FederalCourtsRow)
    : undefined;
}

function run(api: CoreAPI): void {
  const month = monthOf(api.state.date);
  const months = table(api, "months");
  const stateRow =
    (table(api, "state").get("federal-courts:state") as unknown as
      { latest?: Record<string, string> } | undefined) ?? {};
  const latest: Record<string, string> = { ...(stateRow.latest ?? {}) };
  const law = lawInForce(api, REDUCE_MANDATORY_MINIMUMS);
  const inForce = (law.value ?? 0) > 0;
  const lawIds = inForce && law.governing ? [law.governing.id] : [];
  const offending = nationalOffending(api);
  for (const group of FEDERAL_GROUPS) {
    const flow = federalFlow(api, group, offending);
    if (!flow.admitted) continue;
    const previous = latest[group]
      ? (months.get(latest[group]!) as unknown as FederalCourtsRow)
      : undefined;
    // Two cohorts: those sentenced before the law (the opening stock and the
    // admissions while it was not in force) and those sentenced under it, who
    // serve the shortened sentence. People leave each cohort at its own rate.
    // The opening stock is where the world's own flow rests: a month's
    // admissions times the months each serves.
    const admitted = flow.admitted;
    const served = flow.servedMonths || 1;
    const old = previous?.oldStock ?? admitted * served;
    const recent = previous?.newStock ?? 0;
    const factor = inForce ? reductionFactor(group) : 1;
    const oldReleased = old / served;
    const newReleased =
      recent / (served * (previous?.sentenceFactor ?? factor));
    const oldStock = Math.max(0, old - oldReleased + (inForce ? 0 : admitted));
    const newStock = Math.max(
      0,
      recent - newReleased + (inForce ? admitted : 0),
    );
    const released = oldReleased + newReleased;
    const row: FederalCourtsRow = {
      id: `federal-courts:${group}:${month}`,
      month,
      group,
      sentenced: flow.sentenced,
      admitted,
      servedMonths: served,
      released,
      stock: oldStock + newStock,
      oldStock,
      newStock,
      sentenceFactor: factor,
      lawIds,
    };
    months.put(row as unknown as { id: string });
    latest[group] = row.id;
    // stopgapId: SG-JUSTICE-federal-prison-cost-flat (the shorter stock saves the Treasury nothing)
    // The law reached the group's people sentenced under it: the engine read
    // it to shorten their sentence. The count is who serves the shorter term.
    if (inForce && law.governing && factor < 1)
      lawApplied(api, {
        key: REDUCE_MANDATORY_MINIMUMS,
        lawId: law.governing.id,
        targetId: `federal-courts:${group}`,
        target: "group",
        engine: FEDERAL_COURTS_MODULE_ID,
        what: "federal-sentence-shortened",
        count: Math.max(1, Math.round(newStock)),
      });
  }
  table(api, "state").put({
    id: "federal-courts:state",
    latest,
  } as unknown as { id: string });
}

function schedule(api: CoreAPI): void {
  const next =
    addDays(makeIsoDate(`${monthOf(api.state.date)}-01`), 32).slice(
      0,
      "YYYY-MM".length,
    ) + "-12";
  api.moduleCalendar(FEDERAL_COURTS_MODULE_ID).schedule({
    key: `${RUN_KIND}:${next}`,
    date: next,
    kind: RUN_KIND,
    source: {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation:
        "The nation's own offending at each group's federal case strength, decided by the case engine in the statute's range (src/core2/data/justice/federal-courts.json).",
      estimatedFrom:
        "The country tier's adults by age band and income fifth, the crime engine's offending weights and the federal statutes.",
    },
    sourceRecordIds: ["federal-courts:state"],
  });
}

export const FEDERAL_COURTS_MODULE: CoreModule = {
  id: FEDERAL_COURTS_MODULE_ID,
  state: { schemaVersion: 1, tables: { state: {}, months: {} } },
  onCalendarWork(api, work) {
    if (work.kind !== RUN_KIND) return;
    run(api);
    schedule(api);
  },
  onDay(api) {
    const state = table(api, "state");
    if (state.get("federal-courts:state")) return;
    state.put({ id: "federal-courts:state", latest: {} } as unknown as {
      id: string;
    });
    run(api);
    schedule(api);
  },
};
