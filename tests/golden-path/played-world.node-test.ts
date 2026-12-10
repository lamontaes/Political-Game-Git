/**
 * The played world, alive: builds the town exactly as the player gets it
 * (`buildBenchWorld`, two-level, economy on, every module the bench installs),
 * lets it run on its own the way a character lives through a skip, and fails
 * when the world isn't alive.
 *
 * Each assertion comes from one of the 20 breaks in
 * docs/reports/sim-stories-2026-10-12.md (removed) (branch cto/sim-stories-1905) and
 * names the module responsible. An assertion that fails today is listed in
 * FAILING_TODAY with the session fixing it and is checked the other way round
 * (like `it.fails`): the check stays green while it is broken, and when the
 * fix lands the run fails until the fixer removes the entry, so it becomes a
 * real pass. A break that shows in some towns and not others (births, loan
 * sizes, workers left with no cash) is judged across the nightly's three
 * worlds: it counts as fixed when it is broken in none of them and alive in
 * at least two. An assertion whose
 * subject never came up in this world (no official moved, no business was
 * founded) is skipped and says so.
 *
 * PR run: one world, one game year, seed and place from the golden-path
 * runner (GOLDEN_PATH_SEED, GOLDEN_PATH_PLACE_KEY; a random seed when unset),
 * printed. Nightly (GOLDEN_PATH_MODE=nightly): three worlds of three game
 * years each. PLAYED_WORLD_SEED and PLAYED_WORLD_YEARS override.
 * Run: node --max-old-space-size=8192 --expose-gc --import tsx tests/golden-path/played-world.node-test.ts
 * (plain node:test under tsx: Vitest's transform added a minute to the run).
 */
import { createHash, randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildBenchWorld, PLAYER_MIN_AGE } from "../../src/bench/world";
import { gameStartDate } from "../../src/core2/game-start";
import { drawPlace } from "../../scripts/core2-year/place";
import { advanceCore } from "../../src/core2/life";
import { countedResidents } from "../../src/core2/electorate";
import { coreAPI } from "../../src/core2/state";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import NATALITY from "../../data/research/renewal/natality-2024.json" with { type: "json" };
import { addDays, ageOnDate, makeIsoDate } from "../../src/core2/kernel/dates";
import {
  residentCounts,
  residentPerson,
  residentsRuntime,
} from "../../src/core2/modules/residents";
import { departuresSeen, watchDepartures } from "../../src/core2/modules/moves";
import {
  budgetsOf,
  governments,
  lineChangedInYear,
} from "../../src/core2/modules/budgets";
import { LEGISLATURE_MODULE_ID } from "../../src/core2/modules/legislature";
import { OFFICES_MODULE_ID } from "../../src/core2/modules/offices";
import {
  ELECTIONS_MODULE_ID,
  ballot,
  incumbentOf,
} from "../../src/core2/modules/elections";
import {
  VOTING_MODULE_ID,
  officialCandidateId,
  resultOf,
} from "../../src/core2/modules/voting";
import { worldRacesOpen } from "../../src/core2/modules/voting";
import { WORLD_LEGISLATING_MODULE_ID } from "../../src/core2/modules/world-legislating";
import { OUTCOME_WEB_MODULE_ID } from "../../src/core2/modules/outcome-web";
import { expectedRenterHouseholds } from "../../src/core2/modules/housing";
import type { CoreModule, CoreState } from "../../src/core2/types";
import policies from "../../scripts/core2-guard/policies.json" with { type: "json" };

/** The bench's opening day (scripts/bench/m0-check.ts). */
const OPENING_DATE = gameStartDate();
const nightly = process.env.GOLDEN_PATH_MODE === "nightly";
/** The runner's own draw for its first world, so its receipt names the place that ran. */
const runnerPlace =
  !process.env.PLAYED_WORLD_SEED && process.env.GOLDEN_PATH_PLACE_KEY
    ? process.env.GOLDEN_PATH_PLACE_KEY
    : undefined;
const years = Number(process.env.PLAYED_WORLD_YEARS ?? (nightly ? 3 : 1));
const baseSeed =
  process.env.PLAYED_WORLD_SEED ??
  process.env.GOLDEN_PATH_SEED ??
  randomBytes(20).toString("hex");
const seeds = nightly
  ? [0, 1, 2].map((n) =>
      n
        ? createHash("sha256").update(`${baseSeed}:${n}`).digest("hex")
        : baseSeed,
    )
  : [baseSeed];
/**
 * Retained heap after a forced collection at the end of the run. Measured
 * Oct 13, 2026 on a 4-core cloud machine: 1,151 to 1,258 MB after one year
 * (three towns) and 1,633 to 1,785 MB after three years (two towns). Bound:
 * 1,500 MB plus 500 MB a year, so 2,000 MB for the PR's year and 3,000 MB for
 * the nightly's three, about 1.6 times the largest measured.
 */
const HEAP_BOUND_MB = 1_500 + 500 * years;
/** Retained heap after a forced collection, in MiB (MEMORY-FLAT's ceilings are in MiB). */
function heapMiB(): number {
  const gc = (globalThis as { gc?: () => void }).gc;
  if (!gc)
    throw new Error(
      "Run with --expose-gc so memory is measured after collection.",
    );
  gc();
  return process.memoryUsage().heapUsed / 2 ** 20;
}
/** The engine loaded, before any town (MEMORY-FLAT ceiling heapAfterImportMiB). */
const importHeapMiB = heapMiB();
/**
 * A new business's loan is within the founder's means when the founder puts
 * in at least a tenth of it (SBA 7(a) start-up equity injection, 10%,
 * SOP 50 10 7.1): the loan is at most nine times the founder's own cash.
 */
const LOAN_TO_FOUNDER_CASH = 9;
const SCHOOL_AGES = [5, 17] as const;
const ROUTINE_ACTS = new Set(["rest", "contact-known-person"]);

/**
 * Modules that wait for a cause an ordinary year may not raise (M0-13, CTO
 * ruling Nov 8). Each is listed only because `tests/src/core2/forced-causes.test.ts`
 * forces its cause in a played world and shows the module acting on it. Such a
 * module idle in the year reads "unobserved", not broken. Every other module
 * idle or unchanged is still broken; add a module here only with its forced test.
 */
const CAUSE_GATED: Record<string, string> = {
  "core2-ballot-measures-v1": "a measure placed on a ballot",
  "core2-estates-v1": "a person of means dying",
  "core2-executive-v1": "an appointed post losing its holder",
  // Forced by tests/src/core2/recalls.test.ts (an ordinance starts a recall).
  "core2-recalls-v1":
    "an ordinance that aggrieves enough residents to petition",
  // Forced in a played world by tests/src/core2/succession.test.ts (the president dies).
  "core2-succession-v1": "a president or vice president dying",
  // Forced by tests/src/core2/office-day-federal.test.ts (a federal office day).
  "core2-office-day-federal-v1": "a federal officeholder's working day",
  // Forced by tests/src/bench/dev-bribe.test.ts (dev mode's forced bribe).
  corruption: "an official offered a bribe",
};

/**
 * Assertions failing today, by the session fixing each. When a fix makes one
 * pass, remove its line here in the same PR. `byTown` marks a break that
 * shows in some towns and not others; it counts as fixed only when broken in
 * none of the three nightly worlds and alive in at least two.
 */
const FAILING_TODAY: Record<string, { owner: string; byTown?: true }> = {
  "every module": { owner: "FIXER-WIRE-ALL-MODULES" },
  // State and federal terms are filled since races elsewhere run in the
  // played world; some towns still leave local terms unfilled.
  "every ended term is filled": {
    owner: "FIXER-OFFICES-ELECTIONS",
    byTown: true,
  },
  // Alive where officials move away; unobserved where none do.
  "nobody serves after moving away": { owner: "FIXER-MOVES", byTown: true },
  // Full couples of childbearing age are rare among the full people today
  // (OPUS-CORE, BOARD item 4: a representative sample).
  "a baby is born": { owner: "OPUS-CORE", byTown: true },
  // Some towns decide a race nobody filed for (incumbents who did not run).
  "every race has someone on the ballot": {
    owner: "OPUS-GOV (candidacy)",
    byTown: true,
  },
  "pay reaches a spendable account": { owner: "FIXER-ECONOMY", byTown: true },
  "a new business's loan fits its founder": {
    owner: "FIXER-ECONOMY",
    byTown: true,
  },
  // MEMORY-FLAT's ceilings (docs/packages/MEMORY-FLAT.md): the engine's
  // data tables load at import and the counted people keep their past; the
  // PR says what is left and whose it is.
  "the engine loads under its memory ceiling": { owner: "MEMORY-FLAT" },
  "the opened town is under its memory ceiling": { owner: "MEMORY-FLAT" },
  // Near the ceiling: under it in some towns, over it in others.
  "the town's memory grows under its ceiling": {
    owner: "MEMORY-FLAT",
    byTown: true,
  },
};
/** Each byTown assertion's state in every world so far. */
const byTownStates = new Map<string, Verdict["state"][]>();

type Row = Record<string, unknown>;
const rowsOf = (core: CoreState, moduleId: string, table: string) =>
  coreAPI(core).moduleState(moduleId).table(table).rows() as unknown as Row[];

// Every way the core calls into a module; a module ran when any was called.
const HOOKS = [
  "onCalendarWork",
  "onWorkResult",
  "onWorkAttendance",
  "onWorkPayroll",
  "onAfterDay",
  "onSalesReceipt",
  "onDay",
  "onEvent",
  "onEventAppraisal",
  "onRelationshipChange",
] as const;
const OPERATIONS = [
  "needEvaluators",
  "offerProviders",
  "effectHandlers",
  "eligibilityRules",
  "reasonProviders",
] as const;
let calls = new Map<string, number>();
const wrapped = Symbol("played-world-counted");
/** Counts calls into each module; modules are shared constants, so wrap once. */
function countCalls(core: CoreState): void {
  calls = new Map();
  const count = (id: string) => calls.set(id, (calls.get(id) ?? 0) + 1);
  const wrap = <F extends (...args: never[]) => unknown>(id: string, f: F) =>
    ((...args: Parameters<F>) => {
      count(id);
      return f(...args);
    }) as unknown as F;
  for (const module of core.modules.values()) {
    const target = module as CoreModule & Record<symbol, boolean>;
    if (target[wrapped] || Object.isFrozen(target)) continue;
    const id = module.id;
    const writable = target as unknown as Record<string, unknown>;
    for (const hook of HOOKS) {
      const f = writable[hook];
      if (typeof f === "function")
        writable[hook] = wrap(id, f as (...a: never[]) => unknown);
    }
    for (const category of OPERATIONS) {
      const table = writable[category] as
        Record<string, (...a: never[]) => unknown> | undefined;
      if (!table || Object.isFrozen(table)) continue;
      for (const name of Object.keys(table))
        table[name] = wrap(id, table[name]!);
    }
    target[wrapped] = true;
  }
  // Event subscriptions keep their listener; count it under its module.
  for (const subscribers of [
    core.eventSubscribers,
    core.eventAppraisalSubscribers,
    core.relationshipSubscribers,
  ] as Map<string, (...a: never[]) => unknown>[])
    for (const [key, listener] of subscribers)
      subscribers.set(key, wrap(key.replace(/^module:/, ""), listener));
}
/** Every module table's contents, as a hash. */
/**
 * Rows in every table the world keeps: each module table and each of the
 * core's maps and lists, by count only (no digest), so the memory check can
 * name what grew.
 */
function tableRows(core: CoreState): Map<string, number> {
  const out = new Map<string, number>();
  for (const [field, value] of Object.entries(core))
    if (value instanceof Map || value instanceof Set)
      out.set(`core.${field}`, value.size);
    else if (Array.isArray(value)) out.set(`core.${field}`, value.length);
  for (const module of core.modules.values()) {
    if (!module.state) continue;
    const store = coreAPI(core).moduleState(module.id);
    for (const name of Object.keys(module.state.tables))
      out.set(`${module.id}.${name}`, store.table(name).size);
  }
  return out;
}

/** The five tables that gained the most rows between two counts, largest first. */
function topGrowers(
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
): string {
  return [...after]
    .map(([name, rows]) => ({
      name,
      rows,
      gained: rows - (before.get(name) ?? 0),
    }))
    .filter((row) => row.gained > 0)
    .sort((a, b) => b.gained - a.gained || a.name.localeCompare(b.name))
    .slice(0, 5)
    .map((row) => `${row.name} +${row.gained} to ${row.rows} rows`)
    .join("; ");
}

function moduleRecords(core: CoreState): Map<string, string> {
  const out = new Map<string, string>();
  for (const module of core.modules.values()) {
    if (!module.state) continue;
    const hash = createHash("sha1");
    const store = coreAPI(core).moduleState(module.id);
    for (const name of Object.keys(module.state.tables))
      hash.update(name).update(JSON.stringify(store.table(name).rows()));
    out.set(module.id, hash.digest("hex"));
  }
  return out;
}

interface Verdict {
  state: "alive" | "broken" | "unobserved";
  why: string;
}
const pass = (why: string): Verdict => ({ state: "alive", why });
const fail = (why: string): Verdict => ({ state: "broken", why });
/** The subject never came up in this world, so it can't be judged here. */
const unobserved = (why: string): Verdict => ({ state: "unobserved", why });

/** Builds one played world, runs it, and reads every fact the assertions need. */
function playWorld(seed: string) {
  setBookkeeping(false); // play runs without the debug checks (AGENTS.md)
  const place =
    runnerPlace && seed === baseSeed
      ? { seed, key: runnerPlace }
      : drawPlace(seed, "played-world");
  const buildStarted = performance.now();
  const world = buildBenchWorld(place.seed, OPENING_DATE, {
    twoLevel: true,
    placeKey: place.key,
  });
  const buildSeconds = (performance.now() - buildStarted) / 1000;
  const openingHeapMiB = heapMiB();
  const core = world.core;
  // No engine reads departures in play; the check watches the moved-away event.
  watchDepartures(core);
  const start = core.date;
  const end = addDays(makeIsoDate(start), Math.round(365.25 * years));
  const nextJanuary = `${Number(start.slice(0, 4)) + 1}-01-01`;
  const playerId = world.playerId!;
  const playerBirth = makeIsoDate(core.people.get(playerId)!.birthDate);
  const focusAtStart = new Set(core.focusPersonIds);
  const peopleAtStart = new Set(core.people.keys());
  const actsAtStart = new Map(
    [...core.people.values()].map((p) => [p.id, new Map(p.actsByKind)]),
  );
  const countedAtStart = residentCounts(core).reduce((n, r) => n + r.people, 0);
  // Counted adults are read from the residents' own books, not from the
  // voting engine's output, so a missing counted ballot can't hide itself.
  // Only the town's own vote in its local races: a small town whose people
  // are all filled in has none, though the places around it do.
  const townAdultsCounted = () =>
    residentCounts(core)
      .filter((r) => r.placeId === world.placeId)
      .reduce((n, r) => n + r.adults, 0);
  const countedAdultsAtStart = townAdultsCounted();
  const countedIdsAtStart = new Set(
    [...(residentsRuntime(core)?.households.values() ?? [])].flatMap((h) =>
      h.people.map((p) => p.id),
    ),
  );
  const recordsAtStart = moduleRecords(core);
  const endingTerms = rowsOf(core, OFFICES_MODULE_ID, "terms").filter(
    (t) =>
      t.status === "serving" &&
      typeof t.endDate === "string" &&
      t.endDate >= start &&
      t.endDate <= end,
  );
  countCalls(core);
  // Paychecks after January 1: the withholding entry the journal posts for
  // every paycheck names each tax it withheld in its posting ids
  // (`<id>:tax:<index>:<level>:<tax>`, src/core2/modules/budgets.ts
  // postWithholding); the budgets module keeps its own row only for the
  // player's circle.
  const withheldTaxes = new Set<string>();
  let withheldPaychecks = 0;
  const journalApi = coreAPI(core);
  const postJournal = journalApi.postJournal.bind(journalApi);
  journalApi.postJournal = (entry) => {
    if (
      entry.sourceRef.kind === "budgets:withholding" &&
      entry.date >= nextJanuary
    ) {
      withheldPaychecks++;
      for (const p of entry.postings) {
        // The posting id ends in its level and tax, then the law row it took.
        const named = /:tax:\d+:([a-z]+):([a-z-]+)(?::law:.+)?$/.exec(p.id);
        if (named && p.deltaMinor > 0)
          withheldTaxes.add(`${named[1]}:${named[2]}`);
      }
    }
    return postJournal(entry);
  };

  // Day by day, watching what only shows on the day it happens.
  const cashYesterday = new Map<string, number>();
  const foundings: { id: string; loanMinor: number; meansMinor: number }[] = [];
  const foundingTable = coreAPI(core)
    .moduleState("business")
    .table("foundings");
  const schoolAgeIds = new Set<string>();
  let foundingsSeen = foundingTable.size;
  const runStarted = performance.now();
  // Growth is read from the end of the first month, whose one-time tables
  // (the first payrolls, contests and stories) are not growth.
  const firstMonthEnd = addDays(makeIsoDate(start), 30);
  let firstMonthHeapMiB: number | undefined;
  let firstMonthRows: Map<string, number> | undefined;
  for (let day = start; day < end;) {
    for (const p of core.people.values()) {
      cashYesterday.set(p.id, p.liquidMinor);
      if (!p.alive || p.tier === "husk") continue;
      const age = ageOnDate(makeIsoDate(p.birthDate), makeIsoDate(day));
      if (age >= SCHOOL_AGES[0] && age <= SCHOOL_AGES[1])
        schoolAgeIds.add(p.id);
    }
    const next = addDays(makeIsoDate(day), 1);
    advanceCore(core, next);
    if (firstMonthHeapMiB === undefined && next >= firstMonthEnd) {
      firstMonthHeapMiB = heapMiB();
      firstMonthRows = tableRows(core);
    }
    if (foundingTable.size !== foundingsSeen) {
      foundingsSeen = foundingTable.size;
      for (const row of foundingTable.rows() as unknown as Row[]) {
        if (foundings.some((f) => f.id === row.id)) continue;
        if (typeof row.date !== "string" || row.date < start) continue;
        const founderId = String(row.founderId);
        const residents = residentsRuntime(core);
        const counted = residents?.households
          .get(residents.householdOfPerson.get(founderId) ?? "")
          ?.people.find((p) => p.id === founderId);
        foundings.push({
          id: String(row.id),
          loanMinor: Number(row.loanMinor ?? 0),
          meansMinor: cashYesterday.get(founderId) ?? counted?.liquidMinor ?? 0,
        });
      }
    }
    day = next;
  }
  const runSeconds = (performance.now() - runStarted) / 1000;
  const countedAdultsAtEnd = townAdultsCounted();
  const endHeapMiB = heapMiB();
  const heapMB = (endHeapMiB * 2 ** 20) / 1e6;
  const growthMiBPerMonth =
    (endHeapMiB - firstMonthHeapMiB!) / (years * 12 - 1);

  const api = coreAPI(core);
  const verdicts: Record<string, Verdict> = {};

  // MEMORY-FLAT: a played town costs tens of megabytes. The ceilings are in
  // scripts/core2-guard/policies.json.
  const ceiling = (
    measured: number,
    limit: number,
    what: string,
    where: string,
  ): Verdict =>
    measured < limit
      ? pass(`${what}: ${measured.toFixed(1)} MiB, under ${limit} MiB`)
      : fail(
          `${what}: ${measured.toFixed(1)} MiB, over the ${limit} MiB ceiling (${where}).`,
        );
  verdicts["the engine loads under its memory ceiling"] = ceiling(
    importHeapMiB,
    policies.heapAfterImportMiB,
    "heap after importing the engine",
    "every data table loads at import, as module source and parsed rows; see docs/packages/MEMORY-FLAT.md, step 3",
  );
  verdicts["the opened town is under its memory ceiling"] = ceiling(
    openingHeapMiB,
    policies.heapAfterOpeningMiB,
    "heap after the opening",
    "the engine's import, the counted people's records (src/core2/modules/residents.ts) and the tables built for the opening",
  );
  verdicts["the town's memory grows under its ceiling"] = ceiling(
    growthMiBPerMonth,
    policies.heapGrowthMiBPerMonth,
    `heap growth a month after the first (${years * 12 - 1} months)`,
    `the tables that gained the most rows after the first month: ${topGrowers(firstMonthRows!, tableRows(core))}`,
  );

  // Break 17 and the module audit: every installed module did something.
  const recordsAtEnd = moduleRecords(core);
  // Modules with no hook, operation or table only describe data (journal
  // source providers); there is nothing of theirs to run.
  const engines = [...core.modules.values()]
    .filter(
      (m) =>
        m.state ||
        HOOKS.some((h) => m[h]) ||
        OPERATIONS.some((o) => Object.keys(m[o] ?? {}).length),
    )
    .map((m) => m.id);
  const idle = engines.filter(
    (id) =>
      !calls.get(id) &&
      (!recordsAtEnd.has(id) ||
        recordsAtEnd.get(id) === recordsAtStart.get(id)),
  );
  const unchanged = [...recordsAtEnd.keys()].filter(
    (id) => recordsAtEnd.get(id) === recordsAtStart.get(id),
  );
  const gatedIdle = [...new Set([...idle, ...unchanged])].filter(
    (id) => id in CAUSE_GATED,
  );
  const idleBroken = idle.filter((id) => !(id in CAUSE_GATED));
  const unchangedBroken = unchanged.filter((id) => !(id in CAUSE_GATED));
  const unobservedNote = gatedIdle.length
    ? ` Unobserved (cause did not arise; a forced test proves it): ${gatedIdle.map((id) => `${id} waits for ${CAUSE_GATED[id]}`).join("; ")}.`
    : "";
  verdicts["every module"] =
    idleBroken.length || unchangedBroken.length
      ? fail(
          `Installed modules that never ran: ${idleBroken.join(", ") || "none"}; modules whose records never changed in ${years} year(s): ${unchangedBroken.join(", ") || "none"}.${unobservedNote}`,
        )
      : gatedIdle.length
        ? unobserved(unobservedNote.trim())
        : pass(`all ${engines.length} engines ran and changed their records`);
  const missing = [
    ...(worldRacesOpen(coreAPI(core)) ? [] : ["the world's races"]),
    ...[WORLD_LEGISLATING_MODULE_ID, OUTCOME_WEB_MODULE_ID].filter(
      (id) => !core.modules.has(id),
    ),
  ];
  verdicts["national races, lawmaking and outcomes are installed"] =
    missing.length
      ? fail(
          `The played world (src/bench/world.ts) does not install ${missing.join(", ")}: no president takes office, no policy bill is written and no outcome is measured (breaks 5, 7, 17).`,
        )
      : pass("installed");

  // Break 2: people other than the player live varied days.
  const chosen = new Map<string, number>();
  const choosers = new Set<string>();
  for (const p of core.people.values()) {
    if (p.id === playerId) continue;
    const before = actsAtStart.get(p.id) ?? new Map<string, number>();
    for (const [act, n] of p.actsByKind) {
      const delta = n - (before.get(act) ?? 0);
      if (delta <= 0) continue;
      chosen.set(act, (chosen.get(act) ?? 0) + delta);
      choosers.add(p.id);
    }
  }
  const beyondRoutine = [...chosen.keys()].filter((a) => !ROUTINE_ACTS.has(a));
  const outsideFocus = [...choosers].filter((id) => !focusAtStart.has(id));
  verdicts["people choose varied acts"] =
    beyondRoutine.length && outsideFocus.length
      ? pass(
          `${choosers.size} people chose ${[...chosen.keys()].join(", ")}; ${outsideFocus.length} of them outside the focus set`,
        )
      : fail(
          `Full people other than the player chose only ${[...chosen.keys()].join(", ") || "nothing"} (${choosers.size} people; ${outsideFocus.length} outside the director's focus set of ${focusAtStart.size}). The core's choices (src/core2/life.ts, choice offers) must give people more than rest and contact, and people outside the focus set must choose too.`,
        );

  // Break 2: a new game's player is an adult of the town (owner, Nov 16, as
  // src/bench/world.ts quotes him: "Just do 18 and up right now. Life before
  // 18 will come after early access."). Before that ruling this check was
  // that the player turned 18 in play.
  // The player then ages with the clock: on the run's last anniversary of
  // the opening, the birth record read at the end gives the opening age plus
  // the years played (a birth date rewritten in play, or a clock that did
  // not reach the anniversary, fails it).
  const ageAtStart = ageOnDate(playerBirth, makeIsoDate(start));
  const anniversary = makeIsoDate(
    `${Number(start.slice(0, 4)) + years}${start.slice(4, 10)}`,
  );
  const birthAtEnd = core.people.get(playerId)?.birthDate;
  const ageAtEnd = birthAtEnd
    ? ageOnDate(makeIsoDate(birthAtEnd), anniversary)
    : undefined;
  verdicts["player starts as an adult"] =
    ageAtStart < PLAYER_MIN_AGE
      ? fail(
          `The player character was ${ageAtStart} at the opening; a new game's player is ${PLAYER_MIN_AGE} or older (src/bench/world.ts, entrantOf).`,
        )
      : core.date >= anniversary && ageAtEnd === ageAtStart + years
        ? pass(
            `the player is ${ageAtStart} at the opening and ${ageAtEnd} on ${anniversary}, ${years} year(s) later`,
          )
        : fail(
            `The player was ${ageAtStart} at the opening (${start}) and ${ageAtEnd ?? "missing"} by their birth record on ${anniversary}, ${years} year(s) later, with the clock at ${core.date}; they should be ${ageAtStart + years} (src/core2/life.ts, advanceCore; the person's birthDate).`,
          );

  // School: school-age people go to school.
  const schoolActs = [...schoolAgeIds].filter((id) =>
    [...(core.people.get(id)?.actsByKind.keys() ?? [])].some((a) =>
      /school/.test(a),
    ),
  );
  const schoolKinds = [...core.logByKind.keys()].filter((k) =>
    /school/.test(k),
  );
  // A new game's player is an adult (Break 2), so a full person of school
  // age is in the played world only where the player's household or circle
  // holds one. Where none is, the cause did not arise: unobserved, as for a
  // year in which no term ended.
  verdicts["school-age people attend school"] = !schoolAgeIds.size
    ? unobserved(
        `no full person was of school age (${SCHOOL_AGES[0]} to ${SCHOOL_AGES[1]}) in the run`,
      )
    : schoolActs.length || schoolKinds.length
      ? pass(`${schoolActs.length} of ${schoolAgeIds.size} attended school`)
      : fail(
          `${schoolAgeIds.size} full people were of school age (${SCHOOL_AGES[0]} to ${SCHOOL_AGES[1]}) and none attended school: the core's day (src/core2/life.ts) has no school attendance.`,
        );

  // Break 4: withholding continues after January 1.
  const taxes = withheldTaxes;
  // Residents of the five territories owe no federal income tax on income
  // earned there (26 U.S.C. 931 to 933: Puerto Rico excludes it, and Guam,
  // the Virgin Islands, American Samoa and the Northern Marianas pay their
  // own territorial income tax instead), but Social Security and Medicare
  // still apply. The place record names its state or territory.
  const territory = ["US-AS", "US-GU", "US-MP", "US-PR", "US-VI"].includes(
    world.place.stateJurisdictionKey ?? "",
  );
  const federalWithheld = territory
    ? taxes.has("federal:social-security") && taxes.has("federal:medicare")
    : taxes.has("federal:income") && taxes.has("federal:social-security");
  verdicts["taxes are withheld after January 1"] = federalWithheld
    ? pass(`withheld after ${nextJanuary}: ${[...taxes].join(", ")}`)
    : fail(
        `After ${nextJanuary}, ${withheldPaychecks} paychecks withheld only ${[...taxes].join(", ") || "nothing"}: federal income tax and Social Security stopped. The world's opening tax rows (src/core2/laws-starting.ts startingLawRows, read by src/core2/modules/budgets.ts withhold) must carry forward until a law changes them.`,
      );

  // Break 6: a passed budget changes the adopted spending.
  const bills = rowsOf(core, LEGISLATURE_MODULE_ID, "bills").filter(
    (b) => String(b.introduced) >= start,
  );
  const isBudget = (b: Row) =>
    b.kind === "budget" ||
    ((b.provisions as { kind: string }[]) ?? []).every(
      (p) => p.kind === "budget-line",
    );
  const passedBudgets = bills.filter(
    (b) =>
      isBudget(b) &&
      b.status === "enacted" &&
      ((b.provisions as { value?: number }[]) ?? []).some((p) => p.value),
  );
  // Each passed budget's adopted row names its bill; its spending must
  // differ from the same government's budget the year before.
  const budgets = governments(api).flatMap((g) => budgetsOf(api, g.id));
  // Bill numbers repeat across governments, so a bill counts as reaching
  // spending when any budget adopted under its number changed.
  const unchangedBudgets = passedBudgets.filter(
    (bill) =>
      !budgets.some((adopted) => {
        // A mid-year amendment (a local body's budget-line bill) reaches
        // spending through the budget it amends: that budget names the bill
        // and the government's enacted record carries a change on one of the
        // bill's lines in that fiscal year.
        if (
          adopted.adoptedBy.amendedBy?.includes(String(bill.number)) &&
          ((bill.provisions as { line?: string; value?: number }[]) ?? []).some(
            (p) =>
              p.line &&
              p.value &&
              lineChangedInYear(
                api,
                adopted.governmentId,
                adopted.fiscalYear,
                p.line,
              ) !== 0,
          )
        )
          return true;
        if (
          adopted.adoptedOn < String(bill.introduced) ||
          // Amendments after adoption are listed apart from the vote's own bill.
          adopted.adoptedBy.bill?.number !== String(bill.number)
        )
          return false;
        const before = budgetsOf(api, adopted.governmentId)
          .filter((row) => row.fiscalYear < adopted.fiscalYear)
          .at(-1);
        return (
          before !== undefined &&
          JSON.stringify(before.spendingMinor) !==
            JSON.stringify(adopted.spendingMinor)
        );
      }),
  );
  verdicts["a passed budget changes spending"] = !passedBudgets.length
    ? unobserved(`no budget with line changes passed in ${years} year(s)`)
    : !unchangedBudgets.length
      ? pass(
          `all ${passedBudgets.length} budgets passed with changes changed their government's spending`,
        )
      : fail(
          `${unchangedBudgets.length} of ${passedBudgets.length} budget bills enacted with line changes left the adopted spending as it was the year before (${unchangedBudgets
            .slice(0, 3)
            .map((b) => String(b.number))
            .join(
              ", ",
            )}). An enacted budget's lines must reach the adopted budget (src/core2/modules/budgets.ts, src/core2/modules/legislature.ts councilBudget).`,
        );

  // Break 7: lawmaking runs.
  const policyBills = bills.filter((b) => !isBudget(b));
  verdicts["a non-budget bill is introduced"] = policyBills.length
    ? pass(`${policyBills.length} policy bills introduced`)
    : fail(
        `Of ${bills.length} bills introduced in ${years} year(s), none was anything but a budget: no council, legislature or Congress proposed a law (core2-world-legislating-v1 is not installed in src/bench/world.ts).`,
      );

  // Breaks 5, 8, 9: every term that ends is followed by an election or appointment.
  const terms = rowsOf(core, OFFICES_MODULE_ID, "terms");
  const vacancies = rowsOf(core, OFFICES_MODULE_ID, "vacancies");
  const unfilled = endingTerms.filter(
    (old) =>
      !terms.some(
        (t) =>
          t.seatId === old.seatId &&
          t.id !== old.id &&
          String(t.startDate) >= String(old.startDate),
      ) && !vacancies.some((v) => v.seatId === old.seatId),
  );
  verdicts["every ended term is filled"] = !endingTerms.length
    ? unobserved("no term ended in the run")
    : unfilled.length
      ? fail(
          `${unfilled.length} of ${endingTerms.length} terms ending in the run had no election, appointment or vacancy after them (for example ${unfilled
            .slice(0, 3)
            .map((t) => `${t.officeId} ending ${t.endDate}`)
            .join(
              "; ",
            )}). Offices and elections (src/core2/modules/offices.ts, elections.ts) must schedule a contest or open a vacancy when a term ends.`,
        )
      : pass(`${endingTerms.length} ending terms all followed`);

  // Break 8: nobody keeps an office after moving away.
  const departures = departuresSeen(core).filter((d) => d.date >= start);
  const termsBefore = (id: string, date: string) =>
    terms.some((t) => t.personId === id && String(t.startDate) <= date);
  const movedOfficials = departures.flatMap((d) =>
    [d.personId, ...d.withIds].filter((id) => termsBefore(id, d.date)),
  );
  const movedServing = movedOfficials.filter((id) =>
    terms.some((t) => t.personId === id && t.status === "serving"),
  );
  verdicts["nobody serves after moving away"] = !movedOfficials.length
    ? unobserved(`${departures.length} departures, none by an official`)
    : movedServing.length
      ? fail(
          `${movedServing.length} officials moved away and still serve (${movedServing.slice(0, 3).join(", ")}). Moving away (src/core2/modules/moves.ts) must open a vacancy in the mover's office.`,
        )
      : pass(`${movedOfficials.length} officials moved away and left office`);

  // Break 1: somebody new runs for office.
  const contests = rowsOf(core, ELECTIONS_MODULE_ID, "contests");
  const held = contests.filter((c) => {
    const result = resultOf(api, String(c.id));
    return result && result.date >= start && result.date <= end;
  });
  const challengers = held.flatMap((c) => {
    const incumbent = incumbentOf(api, String(c.id));
    const incumbentId = incumbent
      ? (incumbent.personId ?? officialCandidateId(incumbent.id))
      : undefined;
    return ballot(api, String(c.id)).filter(
      (f) => f.personId !== incumbentId && core.people.has(f.personId),
    );
  });
  // The candidacy engine is calibrated so that few adults run (the stay-out
  // pull sits above almost everyone's run score: a small town can have no
  // challenger in a year with nothing wrong, as in Campbellsville, Kentucky
  // and Venersborg, Washington). So the check is the mechanism: someone other
  // than the incumbent who decided to run must be on the ballot.
  const heldIds = new Set(held.map((c) => String(c.id)));
  const incumbentIds = new Set(
    held.map((c) => {
      const incumbent = incumbentOf(api, String(c.id));
      return incumbent
        ? (incumbent.personId ?? officialCandidateId(incumbent.id))
        : undefined;
    }),
  );
  const decidedToRun = rowsOf(core, "candidacy", "decisions").filter(
    (d) =>
      d.run &&
      heldIds.has(String(d.contestId)) &&
      !incumbentIds.has(String(d.personId)),
  );
  // `ballot` lists only the living, so a decider who died after reaching the
  // ballot ran: their filing reads on-ballot, as in Mashantucket,
  // Connecticut, where a filer for board seat 1 died before the election.
  // A living decider with no ballot row still fails.
  const filings = rowsOf(core, "core2-elections-v1", "filings");
  const diedOnBallot = decidedToRun.filter(
    (d) =>
      core.people.get(String(d.personId))?.alive === false &&
      filings.some(
        (f) =>
          f.personId === d.personId &&
          f.contestId === d.contestId &&
          f.status === "on-ballot",
      ),
  );
  // A decider who died before the clerk decided their filing never reached
  // the ballot: the death withdraws it and refuses the decision
  // (src/core2/modules/candidacy.ts, `endRunsOfTheDead`), as in Mokuleia,
  // Hawaii, where the one challenger for board seat 0 filed and died while
  // gathering signatures.
  // A decider who was a counted adult when they decided and had left the
  // town's counts by the day filing opened (died or moved away: the counts
  // keep no record of which) is refused the same way, as in Crocker,
  // Washington, where a counted adult who decided for board seat 0 on
  // 2025-01-21 was no longer counted when filing opened on 2025-03-10
  // (src/core2/modules/candidacy.ts, `fileRunners`: only those still in the
  // town's counts weigh the seat). One still counted and refused fails.
  const stillCounted = new Set(countedResidents(core).map((v) => v.id));
  const diedBeforeBallot = decidedToRun.filter((d) => {
    const filing = d.filing as
      { status?: string; unmet?: readonly string[] } | undefined;
    const person = core.people.get(String(d.personId));
    return (
      filing?.status === "refused" &&
      (person
        ? person.alive === false
        : filing.unmet?.includes("not-available") &&
          !stillCounted.has(String(d.personId)))
    );
  });
  const wantedToRun = decidedToRun.filter(
    (d) => !diedOnBallot.includes(d) && !diedBeforeBallot.includes(d),
  );
  // A challenger who filed and lost a primary ran too: the primary marks the
  // losing filing withdrawn (src/core2/modules/voting.ts, its `lose`), as in
  // Crosspointe, Virginia, where the one challenger lost the Democratic
  // primary for attorney general to the incumbent. A filing a death withdrew
  // is not a primary's.
  const primaryLosers = rowsOf(core, "core2-elections-v1", "filings").filter(
    (f) =>
      f.status === "withdrawn" &&
      heldIds.has(String(f.contestId)) &&
      !incumbentIds.has(String(f.personId)) &&
      core.people.has(String(f.personId)) &&
      !diedBeforeBallot.some(
        (d) => d.personId === f.personId && d.contestId === f.contestId,
      ),
  );
  verdicts["a named challenger runs"] = !held.length
    ? unobserved("no race was decided in the run")
    : challengers.length
      ? pass(`${challengers.length} named challengers in ${held.length} races`)
      : primaryLosers.length
        ? pass(
            `${primaryLosers.length} named challengers filed and lost a primary in ${held.length} races (${String(primaryLosers[0]!.id)})`,
          )
        : !wantedToRun.length && diedOnBallot.length
          ? pass(
              `${diedOnBallot.length} named challengers reached the ballot and died before the end of the run in ${held.length} races (${String(diedOnBallot[0]!.id)})`,
            )
          : !wantedToRun.length && diedBeforeBallot.length
            ? unobserved(
                `${diedBeforeBallot.length} adults other than the incumbent chose to run in the ${held.length} races decided and died or left the town's counts before reaching the ballot (${String(diedBeforeBallot[0]!.id)})`,
              )
            : !wantedToRun.length
              ? unobserved(
                  `${held.length} races decided and no adult other than an incumbent chose to run (the stay-out pull held)`,
                )
              : fail(
                  `${wantedToRun.length} adults other than the incumbent chose to run in the ${held.length} races decided, and none was on the ballot (${wantedToRun
                    .slice(0, 3)
                    .map((d) => {
                      const f = filings.find(
                        (r) =>
                          r.personId === d.personId &&
                          r.contestId === d.contestId,
                      );
                      const filing = (d.filing ?? {}) as {
                        status?: string;
                        unmet?: string[];
                      };
                      return `${String(d.id)} decided ${String(d.date)}, ${core.people.get(String(d.personId))?.alive === false ? "dead" : core.people.has(String(d.personId)) ? "living" : "counted"}, decision filing ${filing.status ?? "none"}${filing.unmet?.length ? ` (${filing.unmet.join(", ")})` : ""}, filing row ${f ? `${String(f.id)} ${String(f.status)}` : "none"}`;
                    })
                    .join(
                      "; ",
                    )}). Who runs (src/core2/modules/candidacy.ts, filing) must put a decision to run on the ballot.`,
                );

  // Break 10: the counted population votes in local races.
  const local = held.filter(
    (c) => c.level !== "federal" && c.level !== "state",
  );
  // A race nobody filed for has no one to vote for: that is a candidacy
  // matter (who runs), counted under "a named challenger runs", not a silent
  // counted population. Whether counted adults live in the town is read from
  // the residents' books at the start and the end of the run; when they do,
  // every local race with someone on its ballot must keep a counted ballot
  // record. Each record keeps how every counted voter's people divide among
  // the candidates (each one's share of their appeal) and the share of them
  // who turn out; a race is silent when its record is missing, when no
  // counted voter backed anyone, or when the counted votes those ballots add
  // up to are missing from the result. A town whose counted adults add up to under two
  // expected voters (a tiny town is nearly all full people; the result also
  // takes out non-citizens) can record zero votes honestly: that is
  // rounding, not a silent counted population.
  const countedOf = (contestId: string) =>
    rowsOf(core, VOTING_MODULE_ID, "countedBallots").find(
      (r) => r.contestId === contestId,
    ) as
      | {
          split: number[][];
          voted: number[];
        }
      | undefined;
  const countedAdultsLive = countedAdultsAtStart > 0 && countedAdultsAtEnd > 0;
  const judged = countedAdultsLive
    ? local.filter((c) => ballot(api, String(c.id)).length > 0)
    : [];
  // The ballot-by-ballot detail of a race leaves the books countedBallotRetentionDays
  // after its election (play runs with bookkeeping off, `dropOldCountedBallots`),
  // while the result keeps the counted votes: a race past that date is read
  // from its result, and the ballot record is required for the races whose
  // detail is still kept.
  const keptSince = addDays(
    core.date,
    -api.parameter("countedBallotRetentionDays"),
  );
  const detailKept = (c: { date?: unknown; electionDate?: unknown }) =>
    String(c.electionDate ?? c.date) >= keptSince;
  const unkept = judged.filter(
    (c) => detailKept(c) && !countedOf(String(c.id)),
  );
  const silent = judged.filter((c) => {
    const kept = countedOf(String(c.id));
    if (!kept && !detailKept(c)) {
      const result = resultOf(api, String(c.id));
      const recorded = Object.values(result?.countedVotes ?? {}).reduce(
        (n, v) => n + v,
        0,
      );
      return (result?.countedEligible ?? 0) >= 2 && recorded === 0;
    }
    if (!kept) return true;
    const backing = kept.split.map((row) => row.reduce((n, x) => n + x, 0));
    const chose = backing.some((x) => x > 0);
    const expected = backing.reduce((n, x, i) => n + kept.voted[i]! * x, 0);
    const recorded = Object.values(
      resultOf(api, String(c.id))!.countedVotes,
    ).reduce((n, v) => n + v, 0);
    return !chose || (expected >= 2 && recorded === 0);
  });
  const empty = held.filter((c) => !ballot(api, String(c.id)).length);
  verdicts["every race has someone on the ballot"] = !held.length
    ? unobserved("no race was decided in the run")
    : empty.length
      ? fail(
          `${empty.length} of ${held.length} races decided in the run had no one on the ballot (for example ${empty
            .slice(0, 3)
            .map((c) => `${c.title} ${c.electionDate}`)
            .join(
              "; ",
            )}). Who runs (src/core2/modules/candidacy.ts) must put the incumbent or a challenger on every ballot.`,
        )
      : pass(`all ${held.length} races had someone on the ballot`);
  verdicts["counted voters vote in local races"] = !local.length
    ? unobserved("no local race was decided in the run")
    : !judged.length
      ? unobserved(
          countedAdultsLive
            ? `${local.length} local races decided and none had anyone on its ballot`
            : `${local.length} local races decided and the residents' books show no counted adult in the town (${countedAdultsAtStart} at the start, ${countedAdultsAtEnd} at the end)`,
        )
      : !silent.length
        ? pass(
            `counted voters voted in all ${judged.length} local races (${[
              ...new Set(judged.map((c) => c.title)),
            ].join("; ")})`,
          )
        : fail(
            `${silent.length} of ${judged.length} local races decided in the run had no votes from the counted population, ${unkept.length} of them with no counted ballot record although the town has ${countedAdultsAtEnd} counted adults (for example ${silent
              .slice(0, 3)
              .map((c) => c.title)
              .join(
                "; ",
              )}). Voting (src/core2/modules/voting.ts holdElection) must give counted voters choices in races without party labels (a race with no one on its ballot is not counted).`,
          );

  // Break 12: the counted population changes.
  // A full couple's own decision, not a counted birth: counted births are
  // rates applied to totals and show in the counted population's change.
  const births = rowsOf(core, "core2-renewal-v1", "births").filter(
    (b) => String(b.date) >= start && b.counted !== true,
  );
  // Filling in a counted person moves them to the full people; that is not
  // a change in who lives here.
  const filledIn = [...core.people.keys()].filter(
    (id) => !peopleAtStart.has(id) && countedIdsAtStart.has(id),
  ).length;
  const countedAtEnd = residentCounts(core).reduce((n, r) => n + r.people, 0);
  const countedChange = countedAtEnd + filledIn - countedAtStart;
  countedIdsAtStart.clear();
  // The counted engine's own records of the year: births and moves can
  // cancel in the total (Red Hook, U.S. Virgin Islands: 7 counted births and
  // 58 moves, and the count back where it began), so they are read too.
  const countedBirths = rowsOf(core, "core2-renewal-v1", "births").filter(
    (b) => String(b.date) >= start && b.counted === true,
  ).length;
  const countedMoves = rowsOf(core, "core2-counted-moves-v1", "moves").filter(
    (m) => String(m.date) >= start,
  ).length;
  // How many counted births the year should hold at the nation's birth rate
  // per resident (NCHS 2024): a town of three counted people can go a year
  // with none, so the check judges only a counted population that expects a
  // few births. Deaths and moves would add to it, so this is the low side.
  const expectedBirths =
    (countedAtStart *
      NATALITY.areas["United States"].birthsPer1000Residents *
      years) /
    1000;
  // People moved between the tiers are not births, deaths or moves: fill-ins
  // are taken out above, and a household returned to the counts (demotion)
  // adds to them. With the counted engine switched off, Hartland, Wisconsin
  // still changed by 485, with 490 people demoted, so the change alone never
  // passes: the engine's own birth and move records do.
  const demoted = rowsOf(core, "core2-counted-demotion-v1", "demotions").filter(
    (d) => String(d.date) >= start,
  );
  const demotedPeople = demoted.reduce(
    (n, d) => n + ((d.personIds as unknown[] | undefined)?.length ?? 0),
    0,
  );
  verdicts["the counted population changes"] =
    countedBirths || countedMoves
      ? pass(
          `counted population changed by ${countedChange} (${demotedPeople} people returned to the counts), with ${countedBirths} counted births and ${countedMoves} counted moves`,
        )
      : expectedBirths < 2
        ? unobserved(
            `${countedAtStart} counted people expect ${expectedBirths.toFixed(2)} births in ${years} year(s) at the nation's ${NATALITY.areas["United States"].birthsPer1000Residents} per 1,000 residents (NCHS 2024), and none was born, died or moved`,
          )
        : fail(
            `No counted births or moves in ${years} year(s) for ${countedAtStart} counted people, who expect ${expectedBirths.toFixed(0)} births at the nation's rate; the count changed by ${countedChange}, with ${filledIn} people filled in and ${demotedPeople} returned to the counts (src/core2/births-counted.ts, src/core2/modules/counted-moves.ts).`,
          );
  verdicts["a baby is born"] = births.length
    ? pass(`${births.length} births`)
    : fail(
        `No full couple had a baby in ${years} year(s). Births (src/core2/modules/renewal.ts) must follow couples' circumstances; counted births show in the counted population's change.`,
      );

  // Break 16: homes have prices.
  const dwellings = rowsOf(core, "housing", "dwellings");
  // A former home (evicted, foreclosed or sold) keeps the last rent or value
  // of how the household held it (src/core2/housing-former-home.ts).
  // A group-quarters room (a cell, a barracks bed, a dormitory double) is the
  // institution's, held by no household's rent or value, so it has neither.
  const unpriced = dwellings.filter(
    (d) =>
      d.tenure !== "group" &&
      (d.tenure === "rent" || d.formerTenure === "rent"
        ? !Number(d.rentMinor)
        : !Number(d.valueMinor)),
  );
  const renters = dwellings.filter((d) => d.tenure === "rent");
  // A rented home is required only where the records expect a renter
  // household (a tiny town whose owner share leaves everyone an owner has
  // none). A renter who moved away or lost the home still counts: the former
  // home keeps its tenure.
  const everRented = dwellings.filter(
    (d) => d.tenure === "rent" || d.formerTenure === "rent",
  );
  const rentersExpected = expectedRenterHouseholds(
    core,
    dwellings.map((d) => String(d.householdId)),
  );
  verdicts["homes have values and rents"] =
    dwellings.length &&
    !unpriced.length &&
    (everRented.length || !rentersExpected)
      ? pass(
          `${dwellings.length} homes priced, ${renters.length} rented, ${everRented.length} rented at some point (${rentersExpected} renter households expected)`,
        )
      : fail(
          `${unpriced.length} of ${dwellings.length} homes have no value or rent, and ${everRented.length} were ever rented where the records expect ${rentersExpected} renter households. Housing (src/core2/modules/housing.ts) must seed values and rents from the place's records.`,
        );

  // Break 20: pay reaches an account the worker can spend from.
  const paychecks = [...core.work.detailedPayroll.values()].filter(
    (r) => r.date >= start && r.paidMinor > 0,
  );
  const unreached = paychecks.filter(
    (r) => r.payeeCashAfterMinor <= r.payeeCashBeforeMinor,
  );
  const lastMonth = addDays(makeIsoDate(end), -31);
  const paidRecently = new Set(
    paychecks.filter((r) => r.date >= lastMonth).map((r) => r.personId),
  );
  const brokeWorkers = [...paidRecently].filter(
    (id) => (core.people.get(id)?.liquidMinor ?? 0) <= 0,
  );
  verdicts["pay reaches a spendable account"] = !paychecks.length
    ? unobserved("no named person was paid in the run")
    : !unreached.length && !brokeWorkers.length
      ? pass(`${paychecks.length} paychecks reached their workers`)
      : fail(
          `${paychecks.length} paychecks: ${unreached.length} did not raise the worker's cash, and ${brokeWorkers.length} of ${paidRecently.size} people paid in the last month have no cash at the end. Wages (src/core2/work-payroll-cash.ts) must reach the worker's own account.`,
        );

  // Break 15: a new business borrows within its founder's means.
  const oversized = foundings.filter(
    (f) => f.loanMinor > LOAN_TO_FOUNDER_CASH * Math.max(f.meansMinor, 0),
  );
  verdicts["a new business's loan fits its founder"] = !foundings.length
    ? unobserved(`no business was founded in ${years} year(s)`)
    : !oversized.length
      ? pass(`${foundings.length} foundings within means`)
      : fail(
          `${oversized.length} of ${foundings.length} new businesses borrowed more than ${LOAN_TO_FOUNDER_CASH} times the founder's cash (largest loan $${(Math.max(...oversized.map((f) => f.loanMinor)) / 100).toFixed(0)}). Business (src/core2/modules/business.ts) must size a founding to the founder's means.`,
        );

  // Break 16: a pay change (a wage floor) never reaches an ended job, and the
  // counted books keep no open row for a job that is a full record now.
  const staleRows = [...(residentsRuntime(core)?.jobs.values() ?? [])].filter(
    (job) => job.endsAt === undefined && core.jobs.has(job.id),
  );
  const raisedAfterEnd = [...core.jobs.values()].filter((job) =>
    job.endsAt === undefined
      ? false
      : (core.work.payChanges.get(job.id) ?? []).some(
          (change) => change.date > job.endsAt!,
        ),
  );
  verdicts["a wage floor never reaches an ended job"] =
    !staleRows.length && !raisedAfterEnd.length
      ? pass(
          "no counted row stands for a full job, and no pay change followed an ending",
        )
      : fail(
          `${staleRows.length} jobs are open in the counted books and also full records (first ${staleRows[0]?.id}), and ${raisedAfterEnd.length} jobs were re-rated after they ended (first ${raisedAfterEnd[0]?.id}). A job that ends must end in both tables (src/core2/modules/residents.ts releaseResidentHousehold).`,
        );

  // Break 17: no open job, and no seeker, names a person who is gone (died or
  // moved away with their household), so a layoff never reads a missing person.
  const goneJobs = [...(residentsRuntime(core)?.jobs.values() ?? [])].filter(
    (job) =>
      job.endsAt === undefined &&
      !core.people.has(job.personId) &&
      !residentPerson(core, job.personId),
  );
  verdicts["no open job names a person who is gone"] = !goneJobs.length
    ? pass("every open counted job has a person in the town")
    : fail(
        `${goneJobs.length} open counted jobs name a person who is gone (first ${goneJobs[0]?.id} at ${goneJobs[0]?.organizationId}, ${goneJobs[0]?.personId}). Removing a counted person or household must end every job row they hold, including jobs they were hired into (src/core2/modules/residents.ts countedJobIdsOf).`,
      );

  return {
    summary: {
      seed,
      place: `${world.place.displayName} (${place.key})`,
      placeSeed: place.seed,
      years,
      buildSeconds: Math.round(buildSeconds),
      runSeconds: Math.round(runSeconds),
      heapMB: Math.round(heapMB),
      importHeapMiB: Math.round(importHeapMiB),
      openingHeapMiB: Math.round(openingHeapMiB),
      growthMiBPerMonth: Number(growthMiBPerMonth.toFixed(1)),
      modules: core.modules.size,
    },
    heapMB,
    verdicts,
  };
}

for (const [index, seed] of seeds.entries()) {
  describe(`played world ${index + 1} of ${seeds.length} (seed ${seed})`, () => {
    let result: ReturnType<typeof playWorld> | undefined;
    before(() => {
      result = playWorld(seed);
      console.log(JSON.stringify({ playedWorld: result.summary }));
      for (const [name, verdict] of Object.entries(result.verdicts))
        console.log(`${verdict.state.toUpperCase()} ${name}: ${verdict.why}`);
    });
    after(() => {
      result = undefined;
      (globalThis as { gc?: () => void }).gc?.();
    });
    const alive = (name: string, nightlyOnly = false) => {
      if (nightlyOnly && years < 3) return;
      const failing = FAILING_TODAY[name];
      const title = failing
        ? `${name} [failing today; ${failing.owner}]`
        : name;
      it(title, (t) => {
        const verdict = result!.verdicts[name]!;
        if (failing?.byTown)
          byTownStates.set(name, [
            ...(byTownStates.get(name) ?? []),
            verdict.state,
          ]);
        if (verdict.state === "unobserved") return t.skip(verdict.why);
        if (!failing) return assert.equal(verdict.state, "alive", verdict.why);
        if (failing.byTown)
          return t.diagnostic(`${verdict.state}: ${verdict.why}`);
        assert.equal(
          verdict.state,
          "broken",
          `Now alive: ${verdict.why}. ${failing.owner}: remove "${name}" from FAILING_TODAY in tests/golden-path/played-world.node-test.ts so it is a real pass.`,
        );
      });
    };
    alive("every module");
    alive("national races, lawmaking and outcomes are installed");
    alive("people choose varied acts");
    alive("player starts as an adult");
    alive("school-age people attend school");
    alive("taxes are withheld after January 1");
    alive("a passed budget changes spending");
    alive("a non-budget bill is introduced");
    alive("every ended term is filled");
    alive("nobody serves after moving away");
    alive("a named challenger runs");
    alive("every race has someone on the ballot");
    alive("counted voters vote in local races");
    alive("the counted population changes");
    alive("a baby is born", true);
    alive("homes have values and rents");
    alive("pay reaches a spendable account");
    alive("a new business's loan fits its founder");
    alive("a wage floor never reaches an ended job");
    alive("no open job names a person who is gone");
    alive("the engine loads under its memory ceiling");
    alive("the opened town is under its memory ceiling");
    alive("the town's memory grows under its ceiling");
    it(`memory at the end stays under ${HEAP_BOUND_MB} MB`, () => {
      assert.ok(
        result!.heapMB < HEAP_BOUND_MB,
        `The played world held ${Math.round(result!.heapMB)} MB after ${years} year(s), over the ${HEAP_BOUND_MB} MB bound: something keeps history it should let go (OPUS-CORE).`,
      );
    });
  });
}

// The nightly's three worlds: a break that shows only in some towns counts as
// fixed when it is broken in none and alive in at least two.
if (seeds.length >= 3)
  describe("across the nightly's worlds", () => {
    for (const [name, failing] of Object.entries(FAILING_TODAY))
      if (failing.byTown)
        it(`${name} [failing today in some towns; ${failing.owner}]`, (t) => {
          const states = byTownStates.get(name) ?? [];
          if (!states.length || states.every((s) => s === "unobserved"))
            return t.skip("not observed in any world");
          const alive = states.filter((s) => s === "alive").length;
          assert.ok(
            states.includes("broken") || alive < 2,
            `Now alive in ${alive} of ${states.length} worlds and broken in none. ${failing.owner}: remove "${name}" from FAILING_TODAY in tests/golden-path/played-world.node-test.ts so it is a real pass.`,
          );
        });
  });
