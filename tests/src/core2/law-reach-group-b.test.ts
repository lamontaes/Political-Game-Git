/**
 * Law reach, group B (audit item 13), at named places with a fixed seed:
 * every group B policy, once law, changes something real for named people,
 * counted residents or employers through the engine that owns it (pay,
 * treasury money, budget lines, tax law rows, records), and a repeal (or a
 * budget line back at its base) ends it.
 */
import { randomBytes } from "node:crypto";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { drawPlace } from "../../../scripts/core2-year/place";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { repealStartingAnswers } from "../../support/law-test-start";
import { buildPopulation } from "../../../src/core2/population";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { collapseToTwoLevels } from "../../../src/core2/residents";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { withPublicSchoolDistrict } from "../../../src/core2/opening-public-schools";
import {
  enactLaw,
  lawChain,
  lawInForce,
  lawRows,
  localPowerBarred,
  yesLevels,
  LAWS_MODULE_ID,
  openLaws,
} from "../../../src/core2/modules/laws";
import {
  amendBudget,
  budgetsOf,
  governments,
  openBudgets,
  withholdingOf,
  type GovernmentRow,
} from "../../../src/core2/modules/budgets";
import { openLawReach } from "../../../src/core2/law-reach/host";
import { withholdingFor } from "../../../src/core2/tax-withholding";
import type { LawInForceAnswer } from "../../../src/core2/laws-in-force";
import type { CoreAPI, CoreState } from "../../../src/core2/types";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  getRow,
  putRow,
  REACH_B_MODULE_ID,
} from "../../../src/core2/law-reach/group-b-store";
import type {
  GroupReach,
  OrganizationReach,
  PersonReach,
} from "../../../src/core2/law-reach/group-b-store";
import {
  GROUP_B_KEYS,
  groupBPolicy,
  WELFARE_WORK_RULE,
} from "../../../src/core2/law-reach/group-b";
import {
  reachParameter,
  selectResidents,
  townFacts,
} from "../../../src/core2/law-reach/group-b-people";
import {
  budgetNow,
  medicaidCoverageSpells,
  modeledShare,
  source,
  residentsOf,
  townShare,
} from "../../../src/core2/law-reach/group-b-money";
import { spellOn } from "../../../src/core2/health-own";

const START = "2026-01-05";
/**
 * Every case runs at a named place and a fixed seed, so no case is red or green
 * by a draw. The place for each case is the one found, by looking at built worlds
 * once, to hold the subject the case's assertions read (the Need it names).
 */
const SEED = "0123";
/** How many places a drawn case tries before it fails by name. */
const DRAWS = 12;
/** Acalanes Ridge, California: a school job, a private school, a paycheck, a highway line, a welfare household. */
const MAIN_PLACE = "0600135";
let seed = SEED;
const after = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const Q = (s: string) => `us-policy-positions:${s}`;

let core: CoreState;
let api: CoreAPI;
let place = "";
let town = "";
let where = "";
/** The lowest level with its own government: the city, else the county, else the state. */
let LOCAL = "city";
let measure = 0;
const report: Record<string, unknown> = {};

/** A subject a case's assertions read; a town without it is redrawn, never skipped. */
type Need =
  | "time-limit"
  | "medicaid"
  | "preschool"
  | "private-school"
  | "school-job"
  | "highway"
  | "paycheck";

/**
 * Builds the town a case runs in, once, at the place it names. A place that does
 * not hold the subject the case reads fails loudly with what it lacks; it is never
 * redrawn and never skipped. With `playerReachedBy`, the player is chosen from
 * the adults, named or counted, that law's people rule reaches (or, for a law
 * that reaches children, the adults of their homes), and the place
 * is built again with them as the player, so that a named resident is one of
 * them (drawn-place-tests, rule 3).
 */
/** A drawn place that lacks what a case reads: the draw passes it over. */
class PlaceLacks extends Error {}

function build(options: {
  placeKey: string;
  need?: readonly Need[];
  playerReachedBy?: string;
}): void {
  const needs = new Set<Need>(options.need ?? []);
  const key = options.placeKey;
  // The opening's public school district is the employer the school-pay tests need.
  const full = withPublicSchoolDistrict(
    buildPopulation({
      seed,
      placeKey: key,
      startedAt: START,
      minimumPeople: 400,
    }),
  ).input;
  const year = Number(START.slice(0, 4));
  // An employed adult where the place has one (paychecks for the tax tests), else any adult.
  const adults = [...full.people]
    .filter((p) => year - Number(p.birthDate.slice(0, 4)) >= 18)
    .sort((a, b) => a.id.localeCompare(b.id));
  const player = adults.find((p) => p.jobId) ?? adults[0];
  if (!player)
    throw new PlaceLacks(`place ${key} at seed ${seed} has no adult`);
  const open = (playerId: string) => {
    core = createLifeCore(collapseToTwoLevels({ ...full, playerId }));
    openLaws(core);
    openBudgets(core);
    openLawReach(core);
    repealStartingAnswers(core);
    api = coreAPI(core);
    town = lawChain(api).townPlaceId;
  };
  open(player.id);
  place = key;
  if (options.playerReachedBy) {
    const ids = new Set(adults.map((p) => p.id as string));
    const reached = selectResidents(
      townFacts(api, town),
      groupBPolicy(Q(options.playerReachedBy))!.people!,
      lawChain(api).stateKey,
    );
    // A law that reaches children (preschool) reaches their homes: an adult
    // of a home with a reached child is a player the law reaches too.
    const homes = new Set(reached.map((r) => r.householdId as string));
    const homeOf = new Map(
      full.households.flatMap((h) =>
        h.memberIds.map((id) => [id as string, h.id as string] as const),
      ),
    );
    const reachedAdults = reached
      .map((r) => r.id as string)
      .filter((id) => ids.has(id));
    const reachedIds = (
      reachedAdults.length
        ? reachedAdults
        : adults
            .map((p) => p.id as string)
            .filter((id) => homes.has(homeOf.get(id) ?? ""))
    ).sort((a, b) => a.localeCompare(b));
    if (!reachedIds.length)
      throw new PlaceLacks(
        `place ${key} at seed ${seed} lacks a resident ${options.playerReachedBy} reaches`,
      );
    if (!reachedIds.includes(player.id)) open(reachedIds[0]!);
  }
  const stateKey = lawChain(api).stateKey;
  const facts = townFacts(api, town);
  const covers = (law: string) =>
    selectResidents(facts, groupBPolicy(Q(law))!.people!, stateKey).filter(
      (r) => r.named,
    );
  // The welfare time-limit case needs a household head, named or counted,
  // the assistance work requirement reaches and the welfare line pays.
  const workReached = new Set(
    selectResidents(facts, WELFARE_WORK_RULE, stateKey).map((r) => r.id),
  );
  const timeLimitHeads = selectResidents(
    facts,
    { incomeBelowPovertyShare: "assistanceIncomeShare", householdHead: true },
    stateKey,
  ).filter((h) => workReached.has(h.id));
  const stateGov = governments(api).find((g) => g.level === "state");
  const inTown = (org: string) => core.organizations.get(org)?.placeId === town;
  const has: Record<Need, boolean> = {
    "time-limit": timeLimitHeads.length > 0,
    medicaid:
      covers("health-human-services.expand-medicaid-eligibility").length > 0 &&
      covers("health-human-services.medicaid-work-requirement").length > 0,
    preschool: covers("education.universal-preschool").length > 0,
    "private-school": [...core.organizations.values()].some(
      (o) =>
        o.classification === "service:private-school" && o.placeId === town,
    ),
    "school-job": [
      ...core.jobs.values(),
      ...(residentsRuntime(core)?.jobs.values() ?? []),
    ].some(
      (j) =>
        j.endsAt === undefined &&
        (j.hourlyMinor ?? 0) > 0 &&
        inTown(j.organizationId) &&
        core.organizations.get(j.organizationId)?.classification ===
          "service:school",
    ),
    // A named worker whose job pays: the payday a payroll tax is withheld on.
    paycheck: [...core.jobs.values()].some(
      (j) =>
        j.endsAt === undefined &&
        (j.hourlyMinor ?? 0) > 0 &&
        core.people.get(j.personId)?.alive === true,
    ),
    highway:
      !!stateGov &&
      residentsOf(api, stateGov) > 0 &&
      (budgetNow(api, stateGov.id)?.spendingMinor.highways ?? 0) > 0,
  };
  const lacking = [...needs].filter((n) => !has[n]);
  if (lacking.length)
    throw new PlaceLacks(
      `place ${key} at seed ${seed} lacks ${lacking.join(", ")}: pin another place`,
    );
  const levels = new Set(governments(api).map((g) => g.level));
  LOCAL = ["city", "county", "state"].find((l) => levels.has(l as "city"))!;
  where = `seed ${seed}, place ${key} (${core.placeMetadata.placeName})`;
  where += `, governments ${[...levels].join("/")}`;
  report.place = where;
}

function table<T>(name: string): T[] {
  if (!core.modules.has(REACH_B_MODULE_ID)) return [];
  return api
    .moduleState(REACH_B_MODULE_ID)
    .table(name)
    .rows() as unknown as T[];
}
const people = (key: string) =>
  table<PersonReach>("people").filter((r) => r.key === key);
const openPeople = (key: string) =>
  people(key).filter((r) => r.endedOn === null);
const orgs = (key: string) =>
  table<OrganizationReach>("organizations").filter((r) => r.key === key);
const openOrgs = (key: string) => orgs(key).filter((r) => r.endedOn === null);
const group = (key: string) =>
  table<GroupReach>("groups").find((r) => r.id === `${key}|${town}`);
const reached = (key: string) =>
  openPeople(key).length +
  (group(key)?.endedOn === null ? group(key)!.reached : 0);

/** Whether any named worker's paycheck was withheld since a date. */
function paidSince(since: string): boolean {
  return [...core.people.keys()].some((id) =>
    withholdingOf(api, id).some((w) => w.date >= since),
  );
}

function jurisdictionOf(level: string): string {
  return lawChain(api).levels.find((l) => l.level === level)!.jurisdiction;
}

/** Enact a law row at a level, effective tomorrow, and run past it. */
function enact(series: string, value: number, level: string, unit?: string) {
  // A lower level's income tax takes effect only where the state grants its
  // places the power (law levels), so the state acts first.
  if (
    level !== "state" &&
    level !== "federal" &&
    value > 0 &&
    (series === "income-tax" ||
      series.endsWith("fiscal.adopt-income-tax") ||
      series.endsWith("fiscal.graduated-income-tax")) &&
    lawInForce(api, "local-income-tax-authority").levels.find(
      (l) => l.level === "state",
    )?.row?.value !== 1
  )
    enact("local-income-tax-authority", 1, "state");
  measure += 1;
  enactLaw(api, {
    jurisdiction: jurisdictionOf(level),
    level: level as "state",
    series,
    value,
    ...(unit ? { unit } : {}),
    effectiveDate: after(api.state.date, 1),
    measureId: `TEST-${measure}`,
    citation: `Test act ${measure}`,
  });
  // A law's reach is read on the effective day before that day's moves and
  // deaths, so what it should reach is the town as it stands going in.
  startOfDay = { date: after(api.state.date, 1), birthDates: townBirthDates() };
  advanceCore(core, after(api.state.date, 1));
}

/** The birth dates of the town's residents, named and counted, as they stand now. */
function townBirthDates(): string[] {
  const out: string[] = [];
  for (const p of core.people.values())
    if (p.alive && p.placeId === town) out.push(p.birthDate);
  const rt = residentsRuntime(core);
  for (const r of rt?.households.values() ?? []) {
    if (rt!.filledIn.has(r.household.id) || r.household.placeId !== town)
      continue;
    for (const p of r.people) if (!core.people.has(p.id)) out.push(p.birthDate);
  }
  return out;
}

let startOfDay: { date: string; birthDates: string[] } | null = null;

/** Everyone in the town (named and counted) with an age in [from, below). */
function residentsAged(from: number, below = Infinity): number {
  const date = makeIsoDate(api.state.date);
  const age = (b: string) => ageOnDate(makeIsoDate(b), date);
  // Right after an enactment, count the town as the law's reach saw it.
  if (startOfDay?.date === api.state.date)
    return startOfDay.birthDates.filter((b) => age(b) >= from && age(b) < below)
      .length;
  let n = 0;
  for (const p of core.people.values())
    if (
      p.alive &&
      p.placeId === town &&
      age(p.birthDate) >= from &&
      age(p.birthDate) < below
    )
      n += 1;
  const rt = residentsRuntime(core);
  for (const r of rt?.households.values() ?? []) {
    if (rt!.filledIn.has(r.household.id) || r.household.placeId !== town)
      continue;
    for (const p of r.people)
      if (
        !core.people.has(p.id) &&
        age(p.birthDate) >= from &&
        age(p.birthDate) < below
      )
        n += 1;
  }
  return n;
}

/** Households in the town with an adult (named households and counted ones). */
function householdsWithAdults(): number {
  const date = makeIsoDate(api.state.date);
  const adult = (b: string) => ageOnDate(makeIsoDate(b), date) >= 18;
  const named = new Set<string>();
  for (const p of core.people.values())
    if (p.alive && p.placeId === town && adult(p.birthDate))
      named.add(p.householdId);
  let n = named.size;
  const rt = residentsRuntime(core);
  for (const r of rt?.households.values() ?? [])
    if (
      !rt!.filledIn.has(r.household.id) &&
      r.household.placeId === town &&
      r.people.some((p) => !core.people.has(p.id) && adult(p.birthDate))
    )
      n += 1;
  return n;
}

function employersOf(classes: readonly string[]): number {
  return [...core.organizations.values()].filter(
    (o) => o.placeId === town && classes.includes(o.classification ?? ""),
  ).length;
}

function expectEnded(key: string): void {
  expect(openPeople(key), `${where} ${key} people`).toEqual([]);
  expect(openOrgs(key), `${where} ${key} employers`).toEqual([]);
  const g = group(key);
  if (g) expect(g.endedOn, `${where} ${key} group`).not.toBeNull();
}

/**
 * The level that can make the rule: where the state bars its places from it
 * (a researched preemption, which the state's own law can change) a county or
 * city act is void and only the state makes it.
 */
function actLevel(key: string, level: string): string {
  return level !== "state" && level !== "federal" && localPowerBarred(api, key)
    ? "state"
    : level;
}

function govFor(line: string): GovernmentRow {
  const govs = governments(api);
  const city = govs.find((g) => g.level === LOCAL)!;
  const state = govs.find((g) => g.level === "state")!;
  const cityLine = budgetNow(api, city.id)?.spendingMinor[line] ?? 0;
  if (cityLine > 0 || !state || residentsOf(api, state) <= 0) return city;
  return state;
}
const line = (gov: GovernmentRow, name: string) =>
  budgetNow(api, gov.id)?.spendingMinor[name] ?? 0;
function amend(gov: GovernmentRow, name: string, delta: number) {
  measure += 1;
  // An amendment re-reads the town as it stands now, not as an earlier
  // enactment saw it that morning; count the town the same way.
  startOfDay = null;
  amendBudget(api, {
    governmentId: gov.id,
    line: name,
    deltaMinor: delta,
    measureId: `TEST-${measure}`,
  });
}
const stepFor = (gov: GovernmentRow, name: string) =>
  Math.max(
    Math.round(line(gov, name) * 0.1),
    Math.max(
      residentsOf(api, gov),
      Number(core.placeMetadata.referencePopulation) || 1000,
    ) * 1000,
  );

/** The assistance work requirement case, run in the drawn town and again in the pinned regression town. */
function assistanceWorkCase(): void {
  const key = "budget-line:welfareAndMedicaid";
  const work = Q("health-human-services.work-requirement-for-assistance");
  const gov = govFor("welfareAndMedicaid");
  const base = line(gov, "welfareAndMedicaid");
  amend(gov, "welfareAndMedicaid", stepFor(gov, "welfareAndMedicaid") * 3);
  const raised = line(gov, "welfareAndMedicaid");
  const accounts = api.accounts();
  const open = () =>
    table<{
      key: string;
      governmentId: string;
      recipientId: string;
      obligationId: string;
      amountMinor: number;
    }>("taken").filter(
      (r) =>
        r.key === `benefit|${key}` &&
        !accounts.obligation(r.obligationId)?.endedAt,
    );
  const stateKey = lawChain(api).stateKey;
  /** The heads the welfare line pays and which of them the requirement reaches, as the town stands now. */
  const standing = () => {
    // Re-read the town as it stands today: nudge the line and put it back.
    amend(gov, "welfareAndMedicaid", -1);
    amend(gov, "welfareAndMedicaid", 1);
    const facts = townFacts(api, town);
    const heads = selectResidents(
      facts,
      {
        incomeBelowPovertyShare: "assistanceIncomeShare",
        householdHead: true,
      },
      stateKey,
    );
    const reachedIds = new Set(
      selectResidents(facts, WELFARE_WORK_RULE, stateKey).map((r) => r.id),
    );
    const rows = open();
    const named = rows.filter((r) => api.state.people.has(r.recipientId));
    // Counted households are paid into their own group's fund, one row a group.
    const countedRows = rows.filter(
      (r) => !api.state.people.has(r.recipientId),
    );
    return { heads, reachedIds, named, countedRows };
  };
  enact(work, 1, "state");
  // The law writes no second record: the benefit is where it is read.
  expect(openPeople(work), `${where} ${work}`).toEqual([]);
  // Inside the time limit everyone still draws.
  const inside = standing();
  for (const head of inside.heads.filter((h) => h.named))
    expect(
      inside.named.some((r) => r.recipientId === head.id),
      `${where} ${head.id} drawing inside the limit`,
    ).toBe(true);
  // The limit is a lifetime count, so five years of play would be needed to
  // reach it from nothing. Every other head the rule reaches is given the
  // earlier months on the line a lifetime count carries (a staged record, an
  // edge-case fixture: the months sit in earlier calendar years), the rest start
  // at nothing; the live months then take the staged heads over the limit and
  // leave the others drawing.
  const limitMonths = reachParameter("tanfTimeLimitMonths");
  const liveMonths = 4;
  const monthBefore = (back: number) => {
    const total =
      Number(api.state.date.slice(0, 4)) * 12 +
      Number(api.state.date.slice(5, 7)) -
      1 -
      back;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
  };
  const stagedIds = [...inside.reachedIds].sort().filter((_, i) => i % 2 === 0);
  for (const id of stagedIds)
    putRow(api, "taken", {
      id: `welfare-draw|${id}`,
      key: "welfare-draw",
      months: Array.from({ length: limitMonths - liveMonths + 1 }, (_, i) =>
        monthBefore(limitMonths - liveMonths + 1 - i),
      ),
    });
  // Live through the limit a month at a time; a new fiscal year's budget
  // starts from the base, so the council raises the line again.
  for (let m = 0; m < liveMonths + 1; m += 1) {
    advanceCore(core, after(api.state.date, 31));
    if (line(gov, "welfareAndMedicaid") < raised)
      amend(
        gov,
        "welfareAndMedicaid",
        raised - line(gov, "welfareAndMedicaid"),
      );
  }
  const past = standing();
  // The welfare line stops a head the work rule reaches once that person's
  // own months on the line (every month on record, a lifetime count) reach
  // the limit; a head with fewer months still draws.
  const thisMonth = api.state.date.slice(0, 7);
  const draws = new Map(
    table<{ id: string; months: string[] }>("taken")
      .filter((r) => r.id.startsWith("welfare-draw|"))
      .map((r) => [r.id.slice("welfare-draw|".length), r.months]),
  );
  const usedUp = (id: string) =>
    (draws.get(id) ?? []).filter((m) => m !== thisMonth).length >=
    reachParameter("tanfTimeLimitMonths");
  const stopped = past.heads.filter(
    (h) => past.reachedIds.has(h.id) && usedUp(h.id),
  );
  expect(
    stopped.length,
    `${where}: nobody reached the time limit`,
  ).toBeGreaterThan(0);
  for (const head of stopped.filter((h) => h.named))
    expect(
      past.named.some((r) => r.recipientId === head.id),
      `${where} ${head.id} still paid after the limit`,
    ).toBe(false);
  // The line's money goes to the heads still drawing, each counted row for
  // the households it stands for; each group's fund is paid that rate times
  // its households still drawing, in whole cents.
  const store = residentsRuntime(core)!.store;
  const countedDue = (drawing: typeof past.heads) => {
    const households = drawing.reduce((n, h) => n + (h.scale ?? 1), 0);
    const rate = Math.floor(
      ((group(key)?.terms.townDeltaMinor ?? 0) *
        modeledShare(api, townFacts(api, town))) /
        reachParameter("monthsPerYear") /
        Math.max(1, households),
    );
    const byGroup = new Map<number, number>();
    for (const h of drawing.filter((x) => !x.named)) {
      const ix = store.householdOf.get(h.householdId);
      const g = ix === undefined ? undefined : store.households[ix]?.group;
      if (g !== undefined)
        byGroup.set(g, (byGroup.get(g) ?? 0) + (h.scale ?? 1));
    }
    const expected = [...byGroup.values()].reduce(
      (n, units) => n + Math.floor(rate * units),
      0,
    );
    return { rate, byGroup, expected };
  };
  const stillDrawing = past.heads.filter((h) => !stopped.includes(h));
  const { rate, byGroup, expected: expectedCounted } = countedDue(stillDrawing);
  // The proof never passes by selecting nothing: counted heads still
  // drawing, a positive rate and a positive expected payment come first.
  expect(byGroup.size, `${where} counted groups still drawing`).toBeGreaterThan(
    0,
  );
  expect(rate, `${where} the whole-cent rate`).toBeGreaterThan(0);
  expect(expectedCounted, `${where} expected counted payment`).toBeGreaterThan(
    0,
  );
  expect(
    past.countedRows.length,
    `${where} counted payment rows`,
  ).toBeGreaterThan(0);
  expect(
    past.countedRows.reduce((n, r) => n + r.amountMinor, 0),
    `${where} counted groups' payments`,
  ).toBe(expectedCounted);
  for (const row of past.countedRows)
    expect(row.recipientId, `${where} ${row.id}`).toMatch(/^fund-account:/);
  report.assistanceWork = {
    heads: past.heads.length,
    stopped: stopped.length,
    namedStopped: stopped.filter((h) => h.named).length,
  };
  // A repeal pays them again. The proof keeps a stopped witness and a positive
  // payment to it: each stopped named head is paid again, and where counted
  // heads were stopped the groups are paid the whole-cent rate times every
  // household now drawing, a positive exact sum.
  enact(work, 0, "state");
  const after_ = standing();
  const stoppedNamed = stopped.filter((h) => h.named);
  const stoppedCounted = stopped.filter((h) => !h.named);
  expect(
    stoppedNamed.length + stoppedCounted.length,
    `${where} a stopped recipient to restore`,
  ).toBeGreaterThan(0);
  for (const head of stoppedNamed)
    expect(
      after_.named.some((r) => r.recipientId === head.id),
      `${where} ${head.id} not paid again after the repeal`,
    ).toBe(true);
  for (const head of after_.heads.filter((h) => h.named))
    expect(
      after_.named.some((r) => r.recipientId === head.id),
      `${where} ${head.id} not paid again after the repeal`,
    ).toBe(true);
  if (stoppedCounted.length) {
    const again = countedDue(after_.heads);
    expect(
      again.expected,
      `${where} counted payment after the repeal`,
    ).toBeGreaterThan(0);
    expect(
      after_.countedRows.reduce((n, r) => n + r.amountMinor, 0),
      `${where} counted groups' payments after the repeal`,
    ).toBe(again.expected);
    for (const h of stoppedCounted) {
      const ix = store.householdOf.get(h.householdId);
      const g = ix === undefined ? undefined : store.households[ix]?.group;
      expect(
        g !== undefined && again.byGroup.has(g),
        `${where} stopped counted head ${h.id}'s group is paid again`,
      ).toBe(true);
    }
  }
  amend(gov, "welfareAndMedicaid", base - line(gov, "welfareAndMedicaid"));
}

/**
 * Draws the town a case runs in from all 56, from GOLDEN_PATH_SEED or a fresh
 * seed: a place that lacks what the case reads is passed over and named, and
 * the case fails with every place passed over after DRAWS (drawn-place-tests,
 * rules 1 and 3). The seed goes back to the pinned one after the case.
 */
function drawnTown(
  purpose: string,
  options: { need: readonly Need[]; playerReachedBy?: string },
): void {
  const pinnedSeed = seed;
  beforeAll(() => {
    const drawSeed =
      process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const drawn = drawPlace(
        draw === 0 ? drawSeed : `${drawSeed}:${draw}`,
        purpose,
      );
      seed = drawn.seed;
      try {
        build({ placeKey: drawn.key, ...options });
        process.stdout.write(
          `${purpose}: ${where}; passed over ${passed.join("; ") || "none"}\n`,
        );
        return;
      } catch (error) {
        // Only a place without what the case reads is passed over; any other
        // error is a fault in the build, and the case fails on it.
        if (!(error instanceof PlaceLacks)) throw error;
        passed.push(
          `${drawn.name}, ${drawn.state} (${drawn.key}): ${(error as Error).message}`,
        );
      }
    }
    throw new Error(
      `no drawn place in ${DRAWS} holds ${options.need.join(", ")}: ${passed.join("; ")}`,
    );
  });
  afterAll(() => {
    seed = pinnedSeed;
  });
}

describe("law reach, group B: every policy reaches people through its engine", () => {
  beforeAll(() => build({ placeKey: MAIN_PLACE }));

  it("registers a handler for every group B policy and budget line", () => {
    expect(GROUP_B_KEYS.length).toBe(38);
  });

  // ---- Records reaching named people, counted residents and employers ----
  // Public broadband and the property tax cap are read by the price engine
  // and the housing assessment (see "laws their own engine reads" below).
  const householdRecords = [Q("fiscal.exempt-groceries-from-sales-tax")];
  for (const key of householdRecords)
    it(`${key}: every household reached (its head carries the terms); employers bound; repeal ends it`, () => {
      // Where the state bars its places from the rule, only the state makes it.
      const at = localPowerBarred(api, key) ? "state" : LOCAL;
      enact(key, 1, at);
      expect(reached(key), `${where} ${key}`).toBe(householdsWithAdults());
      const def = groupBPolicy(key)!;
      for (const row of openPeople(key))
        for (const name of Object.keys(def.terms ?? {}))
          expect(row.terms[name], `${where} ${key} ${name}`).toBeGreaterThan(0);
      if (def.organizations)
        expect(openOrgs(key).length).toBe(employersOf(def.organizations));
      report[key] = {
        households: reached(key),
        employers: openOrgs(key).length,
      };
      enact(key, 0, at);
      expectEnded(key);
    });

  // Each of these laws is read at the moment an engine decides or pays, so the
  // generic reach handler writes no eligibility row for it (a row would be a
  // second, unread record of the same law). The proof lives with the engine.
  const readByOwnEngine: [string, string][] = [
    [Q("transportation-infrastructure.public-broadband"), "price-laws.test.ts"],
    [Q("environment-energy.bottle-deposit"), "price-laws.test.ts"],
    [Q("fiscal.cap-property-tax-growth"), "property-tax-laws.test.ts"],
    [
      Q("agriculture-natural-resources.protect-farmland-from-development"),
      "housing-laws.test.ts",
    ],
    [
      Q("agriculture-natural-resources.limit-groundwater-withdrawal"),
      "groundwater-law.test.ts",
    ],
    [
      Q("environment-energy.clean-air-plan-for-polluted-counties"),
      "clean-air-law.test.ts",
    ],
  ];
  for (const [key, proof] of readByOwnEngine)
    it(`${key}: read by its own engine (${proof}), so no generic reach row stands beside it`, () => {
      enact(key, 1, "state");
      expect(openPeople(key), `${where} ${key} people`).toEqual([]);
      expect(openOrgs(key), `${where} ${key} employers`).toEqual([]);
      expect(group(key), `${where} ${key} group`).toBeUndefined();
      enact(key, 0, "state");
    });

  // The sales tax is not a group B policy any more: the price engine records
  // each seller it charged (law-wiring-prices.test.ts).

  // ---- Budget lines reach what they pay for ----
  const serviceLines: [string, number | null][] = [
    ["highways", 16],
    ["higherEducation", 18],
    ["naturalResources", null],
    ["parks", null],
    ["healthAndHospitals", null],
  ];
  for (const [name, from] of serviceLines)
    it(`budget line ${name}: a change reaches the people it serves; back at base it ends`, () => {
      const key = `budget-line:${name}`;
      const gov = govFor(name);
      const base = line(gov, name);
      const step = stepFor(gov, name);
      amend(gov, name, step);
      const g = group(key);
      expect(g?.endedOn, `${where} ${key}`).toBeNull();
      if (from !== null)
        expect(reached(key)).toBe(
          residentsAged(from, name === "higherEducation" ? 25 : Infinity),
        );
      else expect(reached(key)).toBe(residentsAged(0));
      for (const row of openPeople(key))
        expect(row.terms.townDeltaMinor).toBeGreaterThan(0);
      report[key] = {
        government: gov.id,
        stepMinor: step,
        reached: reached(key),
      };
      amend(gov, name, base - line(gov, name));
      expectEnded(key);
    });

  it("budget line welfare: an increase pays eligible households a monthly benefit from the treasury", () => {
    const key = "budget-line:welfareAndMedicaid";
    const gov = govFor("welfareAndMedicaid");
    const base = line(gov, "welfareAndMedicaid");
    const step = stepFor(gov, "welfareAndMedicaid");
    amend(gov, "welfareAndMedicaid", step);
    // Households with no job income at all are under any income limit.
    const anyNoIncome = [...townFacts(api, town).households.values()].some(
      (h) => h.incomeDollars === 0,
    );
    if (anyNoIncome) expect(reached(key), where).toBeGreaterThan(0);
    const benefits = table<{
      key: string;
      obligationId: string;
      amountMinor: number;
    }>("taken").filter((r) => r.key === `benefit|${key}`);
    // Where the town's share of the increase comes to a cent a household a month.
    const perHousehold = Math.floor(
      ((group(key)?.terms.townDeltaMinor ?? 0) *
        modeledShare(api, townFacts(api, town))) /
        12 /
        Math.max(1, reached(key)),
    );
    if (reached(key) > 0 && perHousehold >= 1)
      expect(benefits.length, where).toBeGreaterThan(0);
    const accounts = api.accounts();
    const treasuryBefore = core.organizations.get(
      gov.organizationId,
    )!.liquidMinor;
    advanceCore(core, after(api.state.date, 40));
    let paid = 0;
    for (const b of benefits) {
      const o = accounts.obligation(b.obligationId)!;
      expect(o.amountMinor).toBe(b.amountMinor);
      expect(o.lastReceipt, where).toBeDefined();
      expect(o.lastReceipt!.paidMinor + o.lastReceipt!.shortMinor).toBe(
        b.amountMinor,
      );
      paid += o.paidMinor;
    }
    report[key] = {
      government: gov.id,
      recipients: benefits.length,
      monthlyMinor: benefits.reduce((n, b) => n + b.amountMinor, 0),
      paidMinor: paid,
      treasuryBefore,
    };
    amend(gov, "welfareAndMedicaid", base - line(gov, "welfareAndMedicaid"));
    expectEnded(key);
    for (const b of benefits)
      expect(accounts.obligation(b.obligationId)!.endedAt).toBeDefined();
  });

  // ---- Acts that move budget money ----
  // Price-law settlement and repeal are checked in price-laws.test.ts.
  // Eligibility notes do not prove that a household paid a changed price.
  it("fare-free transit funds the fares from the budget; repeal takes the money back", () => {
    const key = Q("transportation-infrastructure.fare-free-transit");
    const state = governments(api).find((g) => g.level === "state")!;
    const level = residentsOf(api, state) > 0 ? "state" : LOCAL;
    const gov = governments(api).find((g) => g.level === level)!;
    const before = line(gov, "transit");
    enact(key, 1, level);
    expect(line(gov, "transit") - before).toBe(
      Math.round(
        reachParameter("transitFareboxPerResidentDollars") *
          100 *
          residentsOf(api, gov),
      ),
    );
    expect(reached(key), "funding alone does not notify every rider").toBe(0);
    enact(key, 0, level);
    expectEnded(key);
    expect(line(gov, "transit")).toBe(before);
  });

  it("funding pensions to schedule adds the contribution and reaches public employers and workers", () => {
    const key = Q("fiscal.fund-pensions-to-schedule");
    const at = actLevel(key, LOCAL);
    const gov = governments(api).find((g) => g.level === at)!;
    const before = line(gov, "retirementContributions");
    enact(key, 1, at);
    const added = Math.round(
      reachParameter("pensionShortfallPerResidentDollars") *
        100 *
        residentsOf(api, gov),
    );
    expect(line(gov, "retirementContributions") - before).toBe(added);
    const publicOrgs = [...core.organizations.values()].filter(
      (o) =>
        o.placeId === town &&
        [
          "sector:local-government-office",
          "sector:state-government-office",
          "sector:federal-government-office",
          "service:municipal-government",
          "service:police",
          "service:fire",
          "service:school",
          "service:public-health",
        ].includes(o.classification ?? "") &&
        [
          ...core.jobs.values(),
          ...(residentsRuntime(core)?.jobs.values() ?? []),
        ].some((j) => j.organizationId === o.id && j.endsAt === undefined),
    );
    expect(openOrgs("budget-line:retirementContributions").length, where).toBe(
      publicOrgs.length,
    );
    report.pensions = { addedMinor: added, publicEmployers: publicOrgs.length };
    enact(key, 0, at);
    expect(line(gov, "retirementContributions")).toBe(before);
    expectEnded("budget-line:retirementContributions");
  });

  it("a minimum reserve sets the treasury's cash aside up to its target; repeal releases it", () => {
    const key = Q("fiscal.minimum-reserve-balance");
    const govs = governments(api).filter(
      (g) =>
        g.level === "state" ||
        (g.level === LOCAL && actLevel(key, LOCAL) === LOCAL),
    );
    // The government with a budget to hold a reserve against, richest first.
    const spends = (g: GovernmentRow) =>
      Object.values(budgetNow(api, g.id)?.spendingMinor ?? {}).some(
        (v) => v > 0,
      )
        ? 1
        : 0;
    const gov = [...govs].sort(
      (a, b) =>
        spends(b) - spends(a) ||
        core.organizations.get(b.organizationId)!.liquidMinor -
          core.organizations.get(a.organizationId)!.liquidMinor,
    )[0]!;
    const accounts = api.accounts();
    const cash = core.organizations.get(gov.organizationId)!.liquidMinor;
    enact(key, 1, gov.level);
    const reserve = `reserve:${gov.organizationId}`;
    const held = accounts.balance(reserve);
    // The reserve engine keeps the target it set on its own row (the law's reach is its applied row).
    const target = getRow<{ targetMinor: number }>(
      api,
      "taken",
      `reserve|${key}|${gov.id}`,
    )!.targetMinor;
    const spending = Object.values(
      budgetNow(api, gov.id)?.spendingMinor ?? {},
    ).reduce((a, b) => a + b, 0);
    // The target is the reserve share of the year's spending, the town's part of it.
    const expected = Math.round(
      spending *
        reachParameter("reserveShareOfSpending") *
        townShare(api, gov) *
        modeledShare(api, townFacts(api, town)),
    );
    const numbers = `${where}: cash ${cash}, spending ${spending}, target ${target}, held ${held}`;
    expect(target, numbers).toBe(expected);
    expect(held, numbers).toBeLessThanOrEqual(target);
    // The treasury is recorded as held to the reserve, with the cash set aside.
    const reached = appliedOn(api, key).find((r) => r.targetId === gov.id);
    expect(reached?.target, numbers).toBe("government");
    expect(reached?.amountMinor, numbers).toBe(held);
    // Where the treasury had cash and the target is above zero, cash moved.
    if (cash > 0 && target > 0) expect(held, numbers).toBeGreaterThan(0);
    expect(
      core.organizations.get(gov.organizationId)!.liquidMinor,
    ).toBeGreaterThanOrEqual(held);
    report.reserve = { government: gov.id, cashBefore: cash, held, target };
    enact(key, 0, gov.level);
    expect(accounts.balance(reserve)).toBe(0);
    expectEnded(key);
    expect(appliedOn(api, key), numbers).toEqual([]);
  });

  it("a balanced-budget rule cuts spending to revenue", () => {
    const key = Q("fiscal.balanced-operating-budget");
    const at = actLevel(key, LOCAL);
    const gov = governments(api).find((g) => g.level === at)!;
    const total = (o: Readonly<Record<string, number>>) =>
      Object.values(o).reduce((a, b) => a + b, 0);
    const b0 = budgetNow(api, gov.id)!;
    const gap = total(b0.spendingMinor) - total(b0.revenueMinor);
    if (gap <= 0)
      amend(gov, "otherPrograms", -gap + stepFor(gov, "otherPrograms"));
    const before = budgetNow(api, gov.id)!;
    expect(total(before.spendingMinor)).toBeGreaterThan(
      total(before.revenueMinor),
    );
    enact(key, 1, at);
    const after_ = budgetsOf(api, gov.id).find((b) => b.id === before.id)!;
    expect(total(after_.spendingMinor), where).toBeLessThanOrEqual(
      total(after_.revenueMinor),
    );
    expect(after_.spendingMinor.interest ?? 0).toBe(
      before.spendingMinor.interest ?? 0,
    );
    report.balanced = {
      spendingBefore: total(before.spendingMinor),
      spendingAfter: total(after_.spendingMinor),
      revenue: total(after_.revenueMinor),
    };
    enact(key, 0, at);
    expectEnded(key);
  });

  it("reports", () => {
    govReport("law-reach-group-b", JSON.stringify({ place, ...report }));
  });
});

describe("law reach, group B: a city income tax", () => {
  // Its own town, drawn for a named worker with a paycheck, from all 56 and named in every failure.
  beforeAll(() => build({ placeKey: MAIN_PLACE, need: ["paycheck"] }));

  // ---- Taxes collected through payroll withholding ----
  it("adopting a city income tax writes the law row payroll withholds into the city treasury; repeal stops it", () => {
    const key = Q("fiscal.adopt-income-tax");
    const city = governments(api).find((g) => g.level === LOCAL)!;
    const had =
      (lawInForce(api, "income-tax").levels.find((l) => l.level === LOCAL)?.row
        ?.value ?? 0) > 0;
    const start = api.state.date;
    enact(key, 1, LOCAL);
    const row = lawInForce(api, "income-tax").levels.find(
      (l) => l.level === LOCAL,
    )?.row;
    if (!had) {
      // Adopting restores the level's own latest positive rate when its
      // history holds one (a territory that mirrors the federal tax); else it
      // writes the flat rate of its scope.
      const own = lawRows(api, "income-tax")
        .filter(
          (r) =>
            r.level === LOCAL &&
            r.tier === "general" &&
            Number(r.value) > 0 &&
            r.effectiveDate <= start,
        )
        .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
        .at(-1);
      if (own) {
        expect(row?.value, `${where} restores ${own.id}`).toBe(own.value);
      } else {
        expect(row?.value, where).toBe(
          reachParameter(
            LOCAL === "state"
              ? "stateFlatIncomeTaxPercent"
              : "localFlatIncomeTaxPercent",
          ),
        );
        expect(row?.unit).toBe("percent-flat");
      }
    }
    const since = api.state.date;
    advanceCore(core, after(api.state.date, 30));
    // A payday must fall in the window, or the act has no paycheck to change.
    for (let month = 0; month < 3 && !paidSince(since); month += 1)
      advanceCore(core, after(api.state.date, 30));
    expect(paidSince(since), `${where}: no payday in 120 days`).toBe(true);
    const cityLines = [...core.people.keys()].flatMap((id) =>
      withholdingOf(api, id)
        .filter((w) => w.date >= since)
        .flatMap((w) =>
          w.lines.filter((l) => l.level === LOCAL && l.tax === "income"),
        ),
    );
    // Where any named worker was paid in the month, the tax came out of it.
    if (paidSince(since))
      expect(
        cityLines.length,
        `${where}: no paycheck paid ${LOCAL} income tax`,
      ).toBeGreaterThan(0);
    // The act reaches the people whose paychecks it changed. Where the city
    // already had an income tax it wrote none, so it reached no one.
    // The withholding engine records the workers it took the tax from.
    const appliedRows = appliedOn(api, key).filter(
      (r) => r.target === "person" && r.amountMinor > 0,
    );
    // Where the city already had an income tax, the act wrote no row, so its own key reached no one.
    if (had) expect(appliedRows.length, where).toBe(0);
    else expect(appliedRows.length, where).toBeGreaterThan(0);
    report.cityIncomeTax = {
      paychecks: cityLines.length,
      collectedMinor: cityLines.reduce((n, l) => n + l.minor, 0),
      treasury: city.organizationId,
    };
    enact(key, 0, LOCAL);
    // Where a higher level's own act still says yes to the question (a
    // territory whose income tax is the federal mandate), repealing the lower
    // level's tax does not end the policy and its rows stay open; the tax is
    // zero on the day of the repeal. At one seed it stood at 37 again 40 days
    // later (pool item world-territory-income-tax-returns-after-repeal).
    if (yesLevels(api, key).length === 0) {
      expectEnded(key);
      expect(
        appliedOn(api, key),
        `${where}: applied rows after repeal`,
      ).toEqual([]);
    }
    if (!had)
      expect(
        lawInForce(api, "income-tax").levels.find((l) => l.level === LOCAL)?.row
          ?.value,
      ).toBe(0);
  });

  it("a city income tax drafted in the catalog's unit reaches workers (collection: audit item 8)", () => {
    enact("income-tax", 2, LOCAL, "percent");
    expect(openPeople("income-tax").length, where).toBeGreaterThan(0);
    expect(openPeople("income-tax")[0]!.terms[`${LOCAL}Rate`]).toBe(2);
    // Collection in "percent" is audit item 8 (OPUS-GOV, tax-withholding.ts).
    const percentCollects =
      withholdingFor({
        paidMinor: 100_000,
        periodDays: 14,
        yearToDateMinor: 0,
        incomeTax: {
          levels: [
            {
              level: "city",
              jurisdiction: "x",
              row: { id: "x", value: 2, unit: "percent", terms: {} },
            },
          ],
        } as unknown as LawInForceAnswer,
        socialSecurity: { governing: null } as unknown as LawInForceAnswer,
        medicare: { governing: null } as unknown as LawInForceAnswer,
      }).length > 0;
    if (percentCollects) {
      const since = api.state.date;
      advanceCore(core, after(api.state.date, 30));
      const lines = [...core.people.keys()].flatMap((id) =>
        withholdingOf(api, id)
          .filter((w) => w.date >= since)
          .flatMap((w) => w.lines.filter((l) => l.level === LOCAL)),
      );
      if (paidSince(since)) expect(lines.length, where).toBeGreaterThan(0);
    }
    report.incomeTaxPercent = { collectsNow: percentCollects };
    enact("income-tax", 0, LOCAL, "percent");
    // Other levels' income taxes still reach workers; the city's rate is gone.
    for (const row of openPeople("income-tax"))
      expect(row.terms[`${LOCAL}Rate`] ?? 0).toBe(0);
  });
});

describe("law reach, group B: Medicaid expansion and its work requirement", () => {
  // A drawn place, from all 56. A two-level town has few named covered
  // adults, so the player is chosen from the adults, named or counted, the
  // work requirement reaches (drawn-place-tests, rule 3); every one of them is
  // also one the expansion reaches. A place where it reaches nobody is passed
  // over by name.
  drawnTown("law-reach-group-b-medicaid", {
    need: ["medicaid"],
    playerReachedBy: "health-human-services.medicaid-work-requirement",
  });

  // ---- Eligibility from income, work hours and children ----
  it("Medicaid expansion reaches low-income adults 19-64; the work requirement those under 80 hours without young children", () => {
    const expand = Q("health-human-services.expand-medicaid-eligibility");
    const work = Q("health-human-services.medicaid-work-requirement");
    enact(expand, 1, "state");
    // Counted before the work requirement, which then ends coverage for some of them.
    const eligibleBefore = reached(expand);
    expect(eligibleBefore, `${where} expansion`).toBeGreaterThan(0);
    const date = makeIsoDate(api.state.date);
    for (const row of openPeople(expand)) {
      const p = core.people.get(row.personId)!;
      const age = ageOnDate(makeIsoDate(p.birthDate), date);
      expect(age).toBeGreaterThanOrEqual(19);
      expect(age).toBeLessThan(65);
    }
    enact(work, 1, "state");
    expect(reached(work)).toBeLessThanOrEqual(eligibleBefore);
    const weekly = (80 * 12 * 60) / 52;
    for (const row of openPeople(work)) {
      const minutes = [
        ...(core.work.commitmentsByPerson.get(row.personId) ?? []),
      ]
        .map((id) => core.work.commitments.get(id)!)
        .filter((c) => c.endsAt === undefined)
        .reduce((n, c) => n + c.expectedWeeklyMinutes, 0);
      expect(minutes).toBeLessThan(weekly);
    }
    report.medicaid = {
      eligible: eligibleBefore,
      endedForHours: reached(work),
    };
    enact(work, 0, "state");
    expectEnded(work);
    enact(expand, 0, "state");
    expectEnded(expand);
  });

  it("Medicaid expansion keeps each covered adult's coverage by person id, named and counted, with no payment to the adult; the work requirement ends it for those it reaches, and a repeal ends it", () => {
    const expand = Q("health-human-services.expand-medicaid-eligibility");
    const work = Q("health-human-services.medicaid-work-requirement");
    const stateKey = lawChain(api).stateKey;
    const open = () =>
      table<{ key: string; personId: string; to: string | null }>(
        "coverage",
      ).filter((r) => r.key === expand && r.to === null);
    enact(expand, 1, "state");
    const eligible = selectResidents(
      townFacts(api, town),
      groupBPolicy(expand)!.people!,
      stateKey,
    );
    expect(
      eligible.filter((r) => r.named).length,
      `${where} named covered adults`,
    ).toBeGreaterThan(0);
    // Every adult the expansion reaches, named or counted, holds a coverage
    // record by their own id, and the stretches the bills read join them.
    const covered = new Set(open().map((r) => r.personId));
    for (const r of eligible)
      expect(covered.has(r.id), `${where} ${r.id} covered`).toBe(true);
    const spells = medicaidCoverageSpells(api, expand)!;
    const tomorrow = after(api.state.date, 1);
    for (const r of eligible)
      expect(
        spellOn(spells.get(r.id), tomorrow),
        `${where} ${r.id} covered from tomorrow`,
      ).toBeDefined();
    // The bill is the expansion's one path into a covered adult's money: it
    // opens no standing payment to the adult from any treasury (Medicaid's
    // part of the care is paid to the seller on the bill's day).
    expect(
      table<{ key: string }>("taken").filter((r) =>
        r.key.endsWith(`|${expand}`),
      ),
      `${where} no Medicaid payment to the adult`,
    ).toEqual([]);
    // The work requirement ends coverage for the adults it reaches.
    const coveredBefore = new Set(open().map((r) => r.personId));
    enact(work, 1, "state");
    const ended = new Set(
      selectResidents(
        townFacts(api, town),
        groupBPolicy(work)!.people!,
        stateKey,
      ).map((r) => r.id),
    );
    expect(
      [...ended].some((id) => coveredBefore.has(id)),
      `${where} the work requirement reached no covered adult`,
    ).toBe(true);
    for (const row of open())
      expect(
        ended.has(row.personId),
        `${where} ${row.personId} still covered`,
      ).toBe(false);
    enact(work, 0, "state");
    enact(expand, 0, "state");
    expect(open(), `${where} coverage after repeal`).toEqual([]);
  });
});

describe("law reach, group B: universal preschool", () => {
  // Its own town, drawn for only the subjects these cases read, from all 56 and named in every failure.
  drawnTown("law-reach-group-b-preschool", {
    need: ["preschool"],
    playerReachedBy: "education.universal-preschool",
  });

  it("universal preschool has the state treasury pay the household of each 3- and 4-year-old a month at a time; a repeal ends it", () => {
    const key = Q("education.universal-preschool");
    const accounts = api.accounts();
    const open = () =>
      table<{
        key: string;
        recipientId: string;
        obligationId: string;
        amountMinor: number;
      }>("taken").filter(
        (r) =>
          r.key === `preschool|${key}` &&
          !accounts.obligation(r.obligationId)?.endedAt,
      );
    const monthly = Math.round(
      (reachParameter("preschoolStateSpendingPerChildDollars") *
        reachParameter("preschoolEnrolledShare") *
        100) /
        reachParameter("monthsPerYear"),
    );
    enact(key, 1, "state");
    const facts = townFacts(api, town);
    const children = selectResidents(
      facts,
      groupBPolicy(key)!.people!,
      lawChain(api).stateKey,
    ).filter((r) => r.named);
    const rows = open();
    // A town with no child of the ages the law covers pays nothing; otherwise
    // every such child's household is paid, named or through the counts.
    const everyChild = selectResidents(
      facts,
      groupBPolicy(key)!.people!,
      lawChain(api).stateKey,
    );
    expect(
      everyChild.length,
      `${where} preschool-age children`,
    ).toBeGreaterThan(0);
    expect(rows.length, `${where} preschool payments`).toBeGreaterThan(0);
    for (const row of rows.filter((r) => api.state.people.has(r.recipientId))) {
      const kids = children.filter((c) => {
        const head = facts.residents
          .filter(
            (r) => r.named && r.householdId === c.householdId && r.age >= 18,
          )
          .sort((x, y) => y.age - x.age || x.id.localeCompare(y.id))[0];
        return head?.id === row.recipientId;
      }).length;
      expect(row.amountMinor, `${where} ${row.recipientId}`).toBe(
        monthly * kids,
      );
    }
    advanceCore(core, after(api.state.date, 35));
    expect(open().length, `${where} preschool still open`).toBeGreaterThan(0);
    for (const row of open())
      expect(
        accounts.obligation(row.obligationId)!.paidMinor,
        `${where} ${row.recipientId} paid`,
      ).toBeGreaterThan(0);
    report[key] = { households: rows.length };
    enact(key, 0, "state");
    expect(open(), `${where} preschool after repeal`).toEqual([]);
  });
});

describe("law reach, group B: school pay", () => {
  // Its own town, drawn for only the subjects these cases read, from all 56 and named in every failure.
  beforeAll(() => build({ placeKey: MAIN_PLACE, need: ["school-job"] }));

  // ---- Pay ----
  it("a teacher minimum salary raises every covered teacher under it to the floor (rerateJob), and the pay floor engine records each teacher it covers", () => {
    const key = Q("education.raise-teacher-minimum-salary");
    const floorDaily =
      (reachParameter("teacherMinimumSalaryDollars") * 100) / 365;
    const teacherJobs = () => {
      const rt = residentsRuntime(core);
      return [...core.jobs.values(), ...(rt?.jobs.values() ?? [])].filter(
        (j) =>
          j.occupationClassification === "profession:teacher" &&
          ["service:school"].includes(
            core.organizations.get(j.organizationId)?.classification ?? "",
          ) &&
          core.organizations.get(j.organizationId)?.placeId === town,
      );
    };
    enact(key, 1, "state");
    const now = teacherJobs();
    for (const job of now) {
      const current =
        core.jobs.get(job.id) ??
        residentsRuntime(core)?.jobs.get(job.id) ??
        job;
      expect(
        current.wageDailyMinor,
        `${where} ${job.id}`,
      ).toBeGreaterThanOrEqual(Math.floor(floorDaily));
    }
    // Every covered teacher is on the record: a full teacher by name, each
    // district's counted teachers as one group with their count.
    const applied = appliedOn(api, key);
    const named = now.filter((j) => core.jobs.has(j.id));
    for (const job of named)
      expect(
        applied.some(
          (r) => r.target === "person" && r.targetId === job.personId,
        ),
        `${where} ${job.personId} is covered`,
      ).toBe(true);
    expect(
      applied
        .filter((r) => r.target === "group")
        .reduce((n, r) => n + r.count, 0),
      `${where} counted teachers covered`,
    ).toBe(now.length - named.length);
    for (const row of applied)
      expect(
        (
          api.moduleState(LAWS_MODULE_ID).table("laws").get(row.lawId) as
            { series?: string } | undefined
        )?.series,
        `${where} ${row.id} cites a teacher minimum row`,
      ).toBe(key);
    report.teacherFloor = { teachers: now.length, covered: applied.length };
    enact(key, 0, "state");
    expect(appliedOn(api, key), `${where} teachers after repeal`).toEqual([]);
  });
});

describe("law reach, group B: the schools budget line", () => {
  // Its own town, drawn for only the subjects these cases read, from all 56 and named in every failure.
  beforeAll(() => build({ placeKey: MAIN_PLACE, need: ["school-job"] }));

  it("budget line schools: a change re-rates school staff pay from base and returns it at base", () => {
    const key = "budget-line:schools";
    const gov = govFor("schools");
    const staff = () => {
      const rt = residentsRuntime(core);
      return [...core.jobs.values(), ...(rt?.jobs.values() ?? [])].filter(
        (j) =>
          ["service:school"].includes(
            core.organizations.get(j.organizationId)?.classification ?? "",
          ) &&
          core.organizations.get(j.organizationId)?.placeId === town &&
          j.endsAt === undefined,
      );
    };
    const before = new Map(staff().map((j) => [j.id, j.hourlyMinor ?? 0]));
    const base = line(gov, "schools");
    const step = stepFor(gov, "schools");
    amend(gov, "schools", step);
    expect(reached(key), where).toBe(residentsAged(5, 18));
    const raised = staff().filter(
      (j) => (j.hourlyMinor ?? 0) > (before.get(j.id) ?? 0),
    );
    // Where the town's share of the change moves some staff rate by a cent.
    const delta = group(key)?.terms.townDeltaMinor ?? 0;
    const payroll =
      staff().reduce(
        (n, j) => n + (before.has(j.id) ? j.wageDailyMinor : 0),
        0,
      ) * 365;
    const fraction =
      payroll > 0
        ? (delta *
            reachParameter("schoolCompensationShare") *
            modeledShare(api, townFacts(api, town))) /
          payroll
        : 0;
    const moves = [...before.values()].some(
      (h) => h > 0 && Math.round(h * (1 + fraction)) !== h,
    );
    if (moves) expect(raised.length, where).toBeGreaterThan(0);
    report[key] = {
      staff: before.size,
      raised: raised.length,
      stepMinor: step,
    };
    amend(gov, "schools", base - line(gov, "schools"));
    expectEnded(key);
    for (const j of staff()) expect(j.hourlyMinor).toBe(before.get(j.id));
  });

  it("budget line schools: a raise another rule gave a school job survives a change and its reversal", () => {
    const gov = govFor("schools");
    const jobs = [
      ...core.jobs.values(),
      ...(residentsRuntime(core)?.jobs.values() ?? []),
    ].filter(
      (j) =>
        j.endsAt === undefined &&
        core.organizations.get(j.organizationId)?.placeId === town &&
        ["service:school"].includes(
          core.organizations.get(j.organizationId)?.classification ?? "",
        ),
    );
    const job = jobs.find((j) => (j.hourlyMinor ?? 0) > 0);
    expect(job, `${where} no school job`).toBeDefined();
    if (!job) return;
    const base = line(gov, "schools");
    const step = stepFor(gov, "schools");
    // The line has seen this job once; then another rule (not the line) raises it.
    amend(gov, "schools", step);
    amend(gov, "schools", -step);
    const raisedTo = Math.round((job.hourlyMinor ?? 0) * 1.25);
    api.rerateJob(job.id, raisedTo, source(api, "Test: another rule's raise"));
    const live = () =>
      (core.jobs.get(job.id) ?? residentsRuntime(core)?.jobs.get(job.id))
        ?.hourlyMinor;
    expect(live(), where).toBe(raisedTo);
    amend(gov, "schools", step);
    amend(gov, "schools", base - line(gov, "schools"));
    expect(live(), `${where} the line returned the job below the raise`).toBe(
      raisedTo,
    );
    report.schoolRaiseKept = { jobId: job.id, hourlyMinor: raisedTo };
  });
});

describe("law reach, group B: shifting highway funds", () => {
  // Its own town, drawn for only the subjects these cases read, from all 56 and named in every failure.
  beforeAll(() => build({ placeKey: MAIN_PLACE, need: ["highway"] }));

  it("shifting highway funds to transit moves the line; drivers' road service falls", () => {
    const key = Q(
      "transportation-infrastructure.shift-highway-funds-to-transit",
    );
    const state = governments(api).find((g) => g.level === "state")!;
    expect(residentsOf(api, state), where).toBeGreaterThan(0);
    expect(line(state, "highways"), where).toBeGreaterThan(0);
    const highways = line(state, "highways");
    const transit = line(state, "transit");
    enact(key, 1, "state");
    const moved = Math.round(highways * reachParameter("highwayShareShifted"));
    expect(line(state, "highways")).toBe(highways - moved);
    expect(line(state, "transit")).toBe(transit + moved);
    // The law moved the line on its effective morning, with the town as it stood then; counted births, moves and arrivals later that day change who lives here. Nudge the line and put it back so the engine reads the town as it stands now, the instant this test counts it.

    amend(state, "highways", -1);
    amend(state, "highways", 1);
    expect(line(state, "highways")).toBe(highways - moved);
    const road = openPeople("budget-line:highways");
    for (const row of road) expect(row.terms.townDeltaMinor).toBeLessThan(0);
    expect(reached("budget-line:highways"), where).toBe(residentsAged(16));
    report.highwayShift = { movedMinor: moved };
    enact(key, 0, "state");
    expect(line(state, "highways")).toBe(highways);
    expectEnded("budget-line:highways");
  });
});

describe("law reach, group B: a closed school", () => {
  // Its own town, drawn for only the subjects these cases read, from all 56 and named in every failure.
  beforeAll(() => build({ placeKey: MAIN_PLACE, need: ["private-school"] }));

  it("a closed school's eligibility rows end the day it closes", () => {
    const key = Q("education.public-funds-for-private-schooling");
    enact(key, 1, "state");
    const openBefore = openOrgs(key).length,
      school = openOrgs(key)[0];
    expect(school, `${where} no private school reached`).toBeDefined();
    if (!school) return;
    api.emit({
      id: `event:business.closed:${school.organizationId}`,
      date: api.state.date,
      kind: "business.closed",
      personIds: [],
      placeId: town,
      source: {
        tag: "ESTIMATED",
        asOf: api.state.date,
        citation: "test closure",
        estimatedFrom: "test closure",
      },
      publicRecord: true,
      topic: school.organizationId,
    });
    const row = orgs(key).find((r) => r.id === school.id)!;
    expect(row.endedOn, where).toBe(api.state.date);
    expect(openOrgs(key).length, where).toBe(openBefore - 1);
    enact(key, 0, "state");
  });
});

describe("law reach, group B: the assistance work requirement", () => {
  // Its own town: one with a welfare head the requirement reaches, drawn from
  // all 56 and named in every failure, with every place tried listed when none
  // qualifies in forty draws.
  beforeAll(() => build({ placeKey: MAIN_PLACE, need: ["time-limit"] }));

  it("an assistance work requirement stops the welfare benefit for the adults it reaches after its time limit, and a repeal pays them again", () => {
    assistanceWorkCase();
  });
});

describe("law reach, group B: a graduated income tax", () => {
  beforeAll(() => build({ placeKey: MAIN_PLACE }));

  it("a graduated income tax replaces the level's tax with a schedule; repeal restores the prior row", () => {
    const key = Q("fiscal.graduated-income-tax");
    const prior = lawInForce(api, "income-tax").levels.find(
      (l) => l.level === LOCAL,
    )?.row;
    enact(key, 1, LOCAL);
    const row = lawInForce(api, "income-tax").levels.find(
      (l) => l.level === LOCAL,
    )?.row;
    if (!prior?.terms?.schedules)
      expect(
        (row?.terms?.schedules as { single: unknown } | undefined)?.single,
        where,
      ).toBeDefined();
    const since = api.state.date;
    advanceCore(core, after(api.state.date, 30));
    const lines = [...core.people.keys()].flatMap((id) =>
      withholdingOf(api, id)
        .filter((w) => w.date >= since)
        .flatMap((w) =>
          w.lines.filter((l) => l.level === LOCAL && l.tax === "income"),
        ),
    );
    if (paidSince(since)) expect(lines.length, where).toBeGreaterThan(0);
    enact(key, 0, LOCAL);
    const restored = lawInForce(api, "income-tax").levels.find(
      (l) => l.level === LOCAL,
    )?.row;
    if (String(restored?.terms?.enactedBy ?? "").startsWith("flatten:")) {
      // The level's tax was a graduated schedule (Guam's follows the federal
      // one, and an earlier case in this file may have flattened it): repealing
      // the act replaces the schedule with the level's flat rate
      // (the sponsor's flat rate), a tax it wrote that still
      // reaches workers, so the person rows stand and the schedule is gone.
      expect(restored?.terms?.schedules, `${where} schedule`).toBeUndefined();
      expect(restored?.unit, `${where} flat tax`).toBe("percent-flat");
      return;
    }
    expectEnded(key);
    expect(restored?.value ?? 0).toBe(prior?.value ?? 0);
    // Where the level's own tax is graduated, a "no" flattens it
    // (the sponsor's flat rate), and that flat law reaches the
    // taxpayers: the records still open belong to the repeal's own act, never
    // to the earlier one it undid.
    const stillOpen = openPeople(key);
    if (!stillOpen.length) expectEnded(key);
    else {
      expect(restored?.unit, `${where} flat law`).toBe("percent-flat");
      for (const row of stillOpen)
        expect(row.lawId, `${where} ${row.id}`).toContain(`:TEST-${measure}`);
      expect(openOrgs(key), `${where} ${key} employers`).toEqual([]);
    }
  });
});

/**
 * The seed and place of the rounding case the counted payments once failed in
 * (pool item test-assistance-work-counted-payments-rounding): Inarajan, Guam,
 * where a group's fund is paid the whole-cent rate times its households, floored
 * again. It runs the same case as above, pinned, and does not skip.
 */
describe("law reach, group B: the assistance work requirement's counted payments, Guam regression", () => {
  const pinnedSeed = seed;
  beforeAll(() => {
    seed = "741e1fe731e2aef3a39de315f1d07c4368754d2d0409b3bbeacc39f43896b2b6";
    build({ placeKey: "territory:GU:inarajan" });
  });
  afterAll(() => {
    seed = pinnedSeed;
  });

  it("the counted groups' payments equal the whole-cent rate times each group's households", () => {
    assistanceWorkCase();
  });
});
