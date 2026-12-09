/**
 * What a federal budget line sends each state, per resident, against the
 * national average (1 = average), from the world's own states: each line
 * follows a count of the state's people or jobs (src/core2/data/country/federal-stakes.json),
 * and the state's stake is its count per resident over the nation's. The
 * country tier shares each line among the states by it (country-law.ts), and a
 * member of Congress weighs it when a bill raises or cuts the line.
 */
import { budgetsOf, governmentOfJurisdiction } from "./modules/budgets";
import type { CoreAPI } from "./types";
import {
  COUNTRY_AGE_BANDS,
  COUNTRY_SECTORS,
  countryPeople,
  type CountrySector,
  type CountryState,
} from "./country-model";
import { allCountryStates } from "./macro-reads";
import federalStakes from "./data/country/federal-stakes.json" with { type: "json" };
import revenueLines from "./data/legislature/revenue-lines.json" with { type: "json" };

const REVENUE = revenueLines as unknown as {
  questions: Record<string, { line: string; endsOn: number } | undefined>;
  series: Record<string, { line: string } | undefined>;
};

/** One change a bill makes to the law: an answer to a question, or a rate moved from one amount to another. */
export type RevenueChange =
  | { readonly question: string; readonly direction: number }
  | {
      readonly series: string;
      readonly from: number | null;
      readonly to: number;
    };

/** Whether any budget's revenue line rests on this question or series (a cheap test before the budget is read). */
export function carriesRevenue(key: string | undefined): boolean {
  return (
    key !== undefined &&
    (REVENUE.questions[key] !== undefined || REVENUE.series[key] !== undefined)
  );
}

/**
 * The share of a government's planned revenue, in its budget in force, that
 * one change to its own law gives up by ending a tax (0 to 1): the whole line
 * for an answer that ends it, or for a rate set to zero. A member weighing the
 * bill reads it as the hole the change leaves in the budget they must still
 * pass (legislature positionOfMember, the agenda's filingReason). Nothing for
 * a rate lowered but kept, a raise, a government with no such line in its
 * budget (a state with no income tax), or a law no revenue line rests on: a
 * member weighs a cut or a raise by their own view of it, and spending has no
 * counterpart weight, so only ending a tax outright is weighed by its hole.
 */
export function revenueGivenUp(
  api: CoreAPI,
  jurisdiction: string,
  change: RevenueChange,
): number {
  let line: string | undefined;
  let cut = 0;
  if ("question" in change) {
    const row = REVENUE.questions[change.question];
    if (row && Math.sign(change.direction) === row.endsOn) {
      line = row.line;
      cut = 1;
    }
  } else if (change.from !== null && change.from > 0 && change.to <= 0) {
    line = REVENUE.series[change.series]?.line;
    cut = 1;
  }
  if (!line || cut <= 0) return 0;
  const government = governmentOfJurisdiction(api, jurisdiction);
  if (!government) return 0;
  const budget = budgetsOf(api, government.id)
    .filter((b) => b.startsOn <= api.state.date)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .at(-1);
  if (!budget) return 0;
  const planned = Object.values(budget.revenueMinor).reduce((a, v) => a + v, 0);
  const carried = budget.revenueMinor[line] ?? 0;
  return planned > 0 && carried > 0 ? (carried / planned) * cut : 0;
}

/** A count of a state's own people or jobs, as a federal line follows it. */
type Count = (state: CountryState) => number;

/** The count a line's row names (federal-stakes.json): residents, children, people:<age band>, people:bottom-fifth or jobs:<sector>. */
function countOf(line: string, follows: string): Count {
  if (follows === "residents") return countryPeople;
  if (follows === "children") return (state) => state.children;
  const [kind, what] = follows.split(":");
  if (kind === "people" && what === "bottom-fifth")
    return (state) => {
      let people = 0;
      for (const cell of state.cells)
        if (cell.fifth === 0) people += cell.people;
      return people;
    };
  if (kind === "people") {
    const band = (COUNTRY_AGE_BANDS as readonly string[]).indexOf(what ?? "");
    if (band >= 0)
      return (state) => {
        let people = 0;
        for (const cell of state.cells)
          if (cell.band === band) people += cell.people;
        return people;
      };
  }
  if (
    kind === "jobs" &&
    (COUNTRY_SECTORS as readonly string[]).includes(what ?? "")
  )
    return (state) =>
      state.sectors.find((row) => row.sector === (what as CountrySector))
        ?.jobs ?? 0;
  throw new Error(
    `federal-stakes.json: line ${line} follows "${follows}", which no count of a state names`,
  );
}

const COUNTS: ReadonlyMap<string, Count> = new Map(
  Object.entries(
    (
      federalStakes as unknown as {
        lines: Record<string, { follows: string }>;
      }
    ).lines,
  ).map(([line, row]) => [line, countOf(line, row.follows)]),
);

/**
 * Every state's stake in one federal budget line, from the states given: the
 * state's count per resident (federal-stakes.json names the count the line
 * follows) over the nation's, the nation being the states together. A line
 * the table does not name follows residents (every stake 1), as does a nation
 * with none of what the line follows. The one answer to a state's stake: the
 * country tier shares each line by it and a member of Congress weighs it.
 */
export function lineStakes(
  states: readonly CountryState[],
  line: string,
): ReadonlyMap<string, number> {
  const count = COUNTS.get(line);
  const stakes = new Map<string, number>();
  const people = states.map(countryPeople);
  const counts = count ? states.map(count) : people;
  let nationPeople = 0,
    nationCount = 0;
  states.forEach((_, index) => {
    nationPeople += people[index]!;
    nationCount += counts[index]!;
  });
  const nation = nationPeople > 0 ? nationCount / nationPeople : 0;
  states.forEach((state, index) => {
    const own = people[index]!;
    stakes.set(
      state.key,
      nation > 0 && own > 0 ? counts[index]! / own / nation : 1,
    );
  });
  return stakes;
}

/** Each stored tier's stakes by line, kept while its rows stand (the tier writes new rows each month). */
const stakesByTier = new WeakMap<
  object,
  Map<string, ReadonlyMap<string, number>>
>();

/**
 * This world's stake of a state in a federal budget line ("budget-line:<line>"),
 * from the country tier's states as they stand (`lineStakes`); 1 for any other
 * question, a state the tier does not hold, or a world without the tier.
 */
export function stateStake(
  api: CoreAPI,
  stateKey: string,
  question: string,
): number {
  if (!question.startsWith("budget-line:")) return 1;
  const states = allCountryStates(api);
  const first = states[0];
  if (!first) return 1;
  let kept = stakesByTier.get(first);
  if (!kept) stakesByTier.set(first, (kept = new Map()));
  const line = question.slice("budget-line:".length);
  let stakes = kept.get(line);
  if (!stakes) kept.set(line, (stakes = lineStakes(states, line)));
  return stakes.get(stateKey) ?? 1;
}
