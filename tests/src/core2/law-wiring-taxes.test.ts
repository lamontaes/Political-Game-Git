/**
 * The tax and public-finance laws, wired end to end in a played world: a
 * place and seed nobody chose, the bench world with every module installed.
 * The income tax is raised, the fiscal policy questions are put in force and
 * the town runs about half a year (paydays, monthly property-tax bills and
 * a quarter's corporate tax). Each law is then checked by the rows the engine
 * recorded where it applied it, with the money; an estate settles under a
 * death tax the test sets low enough to reach it; a local body drafts an
 * income-tax bill under the state's authority; and the rows end on repeal.
 */
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { setJournalTrace } from "../../../src/core2/journal-state";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  heirsOf,
  settleCountedEstate,
  settleEstate,
} from "../../../src/core2/estates";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  appliedOn,
  type LawAppliedRow,
} from "../../../src/core2/law-reach/applied";
import { advanceCore } from "../../../src/core2/life";
import {
  openingAmountRows,
  type LawRowInput,
} from "../../../src/core2/laws-starting";
import {
  EMPLOYER_TAXES_MODULE_ID,
  profitTaxesOf,
} from "../../../src/core2/modules/employer-taxes";
import {
  amendBudget,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import {
  countedEstateOf,
  householdCash,
  removeCountedPerson,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import {
  OUTCOME_WEB_MODULE_ID,
  type WebMonth,
} from "../../../src/core2/modules/outcome-web";
import { ownerOf } from "../../../src/core2/modules/business";
import { ownedHomes } from "../../../src/core2/modules/housing";
import { PUBLIC_EMPLOYERS } from "../../../src/core2/law-reach/group-b";
import { jobsAt } from "../../../src/core2/law-reach/group-b-money";
import { townFacts } from "../../../src/core2/law-reach/group-b-people";
import {
  outsideAccountOf,
  treasuryMonthsOf,
} from "../../../src/core2/budgets-treasury";
import {
  bodyOf,
  castMemberVote,
  chambersOf,
  draftBill,
  executiveDecision,
  holdEveryChamber,
  LEGISLATURE_MODULE_ID,
  memberKey,
  members,
} from "../../../src/core2/modules/legislature";
import { provisionFor } from "../../../src/core2/bill-catalog";
import {
  enactLaw,
  lawChain,
  lawInForce,
  LAWS_MODULE_ID,
  localPowerBarred,
} from "../../../src/core2/modules/laws";
import {
  OFFICES_MODULE_ID,
  townSeats,
} from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import "../../../src/core2/electorate-century";
import type {
  CoreAPI,
  CoreState,
  PersonState,
  Source,
} from "../../../src/core2/types";

// Pinned to named places: each case builds one place at one world seed, found
// by a one-off search outside the test (nothing is drawn here).
const seed = "f090a9034b487078ca7c3d2a2c1a40207804ca4e";
const TAXES_PLACE = {
  name: "Dennis, Massachusetts",
  key: "2516740",
  seed: "9b87fa9d713b54ecc27f071016da6e4ecd4f220b5f459bbd5c86bc14e9fc9f97",
};
const ARREARS_PLACE = {
  name: "Newport, Delaware",
  key: "1051190",
  seed: "bcec8e618da02898a8683f650833e2f690143a5dad2836ad4616af412ede243d",
};
const ADOPT = "us-policy-positions:fiscal.adopt-income-tax";
const GRADUATED = "us-policy-positions:fiscal.graduated-income-tax";
const CAP = "us-policy-positions:fiscal.cap-property-tax-growth";
const BALANCED = "us-policy-positions:fiscal.balanced-operating-budget";
const PENSIONS = "us-policy-positions:fiscal.fund-pensions-to-schedule";
const RESERVE = "us-policy-positions:fiscal.minimum-reserve-balance";
const QUESTIONS = [ADOPT, GRADUATED, CAP, BALANCED, PENSIONS, RESERVE];

/**
 * The level an act is passed at: the town's own for the growth cap, unless the
 * state bars its places from making it (Dennis, Massachusetts, seed f090a903:
 * a town's cap is void there, so the state legislature passes it); the state's
 * for the rest.
 */
const levelFor = (api: CoreAPI, key: string): string | undefined =>
  key !== CAP || localPowerBarred(api, key) ? "state" : undefined;

const run = (core: CoreState, days: number) =>
  advanceCore(core, addDays(makeIsoDate(core.date), days));

function setQuestion(
  api: CoreAPI,
  key: string,
  value: 0 | 1,
  atLevel?: string,
): void {
  const date = addDays(makeIsoDate(api.state.date), 1);
  const laws = api.moduleState(LAWS_MODULE_ID).table("laws");
  const levels = lawChain(api).levels;
  if (value === 0) {
    for (const { level, jurisdiction } of levels) {
      const latest = (
        laws.query("bySeries", [jurisdiction, key]) as unknown as LawRowInput[]
      )
        .filter((r) => r.effectiveDate <= api.state.date)
        .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
      if (latest?.value !== 1) continue;
      enactLaw(api, {
        jurisdiction,
        level,
        series: key,
        value: 0,
        effectiveDate: date,
        measureId: `test:${key}:repeal`,
        citation: "Test repeal",
      });
    }
    return;
  }
  const at =
    levels.find((l) => l.level === atLevel) ??
    levels.find((l) => l.level === "city") ??
    levels.find((l) => l.level === "county") ??
    levels.find((l) => l.level === "state")!;
  enactLaw(api, {
    jurisdiction: at.jurisdiction,
    level: at.level,
    series: key,
    value: 1,
    effectiveDate: date,
    measureId: `test:${key}:enact`,
    citation: "Test enactment",
  });
}

/** Change the governing row of an amount series by a factor (the terms stay), from tomorrow. */
function scaleAmount(api: CoreAPI, series: string, factor: number): string {
  // An empty id: the place has no row to change (a state with no income tax).
  const g = lawInForce(api, series).governing as LawRowInput | null;
  if (!g || typeof g.value !== "number") return "";
  const row = enactLaw(api, {
    jurisdiction: g.jurisdiction,
    level: g.level,
    series,
    value: Math.round(Number(g.value) * factor * 1000) / 1000,
    effectiveDate: addDays(makeIsoDate(api.state.date), 1),
    measureId: `test:${series}:${factor}`,
    citation: "Test amendment",
    ...(g.unit ? { unit: g.unit } : {}),
    ...(g.terms ? { terms: { ...g.terms } } : {}),
  });
  return row.id;
}

const keysOf = (api: CoreAPI, key: string) => [...appliedOn(api, key)];

/** The journal posts for an estate's transfers (the source names the transfer), with the money each moved, while `act` runs. */
function estatePosts(
  act: () => void,
): { id: string; source: string; minor: number }[] {
  const posts: { id: string; source: string; minor: number }[] = [];
  setJournalTrace((input) => {
    if (!input.sourceRef.id.includes("estate:")) return;
    posts.push({
      id: input.id,
      source: input.sourceRef.id,
      minor: input.postings.reduce(
        (n, p) => n + (p.deltaMinor > 0 ? p.deltaMinor : 0),
        0,
      ),
    });
  });
  try {
    act();
  } finally {
    setJournalTrace(null);
  }
  return posts;
}

/**
 * A member of the town's governing body (a council, a township board), to
 * sponsor a bill; a place with no town government of its own is governed
 * locally by its county's board.
 */
function townBodySeat(api: CoreAPI) {
  const seated = (levels: readonly string[]) =>
    townSeats(api).find(
      (s) =>
        levels.includes(s.office.level) &&
        s.holder?.personId &&
        !!bodyOf(api, s.office.id),
    );
  return seated(["city", "township"]) ?? seated(["county"]);
}

/**
 * The subjects a drawn place lacks, read from its opening records before
 * anything is played: the law rows in force, the residents law reach reads
 * (named and counted), the owners' homes, the businesses and who owns them,
 * the public jobs and the town's body. A place lacking none must show every
 * law applied after play, or the test fails.
 */
function lacking(api: CoreAPI): string[] {
  const core = api.state as CoreState;
  const stateRow = (series: string) =>
    lawInForce(api, series).levels.find(
      (l) => l.level === "state" && !l.setAside,
    )?.row;
  const facts = townFacts(api, lawChain(api).townPlaceId);
  const working = facts.residents.filter(
    (r) => r.employed || (r.employedShare ?? 0) > 0,
  );
  const homes = ownedHomes(api);
  const publicJobs = new Set(
    jobsAt(api, PUBLIC_EMPLOYERS).map((j) => j.personId),
  );
  const needs: [string, boolean][] = [
    // The web's pay link reads the state's corporate rate.
    [
      "a state corporate rate",
      Number(stateRow("corporate-income-tax")?.value ?? 0) > 0,
    ],
    // The local income tax authority is a state's grant to its localities,
    // which every state, district and territory opens with from its century.
    [
      "a state local income tax authority row",
      !!stateRow("local-income-tax-authority"),
    ],
    ["a property tax row", !!lawInForce(api, "property-tax").governing],
    ["a full worker", working.some((r) => r.named)],
    ["a counted worker", working.some((r) => !r.named)],
    [
      "a full owner household",
      homes.some((h) => core.households.has(h.householdId)),
    ],
    [
      "a counted owner household",
      homes.some((h) => !core.households.has(h.householdId)),
    ],
    [
      "a business an organization owns",
      [...core.finance.businesses].some(
        ([id, books]) =>
          !books.closedAt && core.organizations.has(ownerOf(api, id) ?? ""),
      ),
    ],
    ["a public worker", facts.residents.some((r) => publicJobs.has(r.id))],
    ["a member of the town's body", !!townBodySeat(api)],
  ];
  return needs.filter(([, has]) => !has).map(([what]) => what);
}

interface Attempt {
  readonly where: string;
  readonly api: CoreAPI;
  readonly core: CoreState;
  readonly ids: Record<string, string>;
  /** Laws with no applied record after play, in a place that had a subject for each. */
  readonly absent: string[];
  /** Whether any business an organization owns made a profit in a quarter of the run. */
  readonly profited: boolean;
  /** Every journal post of the run: its id and what names it (source, accounts). */
  readonly posts: { id: string; text: string }[];
}

/** Builds a drawn place and reads, from its opening records, what subjects it lacks. */
function draw(drawn: typeof TAXES_PLACE): {
  where: string;
  core: CoreState;
  lacks: string[];
} {
  const where = `${drawn.name} (${drawn.key}), seed ${seed}`;
  const world = buildBenchWorld(drawn.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: drawn.key,
  });
  // The modules open their books on the world's first day (the housing
  // engine's homes, the businesses' books), before any law here is changed.
  run(world.core, 1);
  return { where, core: world.core, lacks: lacking(coreAPI(world.core)) };
}

/** Plays an eligible place: the laws put in force, about half a year run. */
function play(where: string, core: CoreState): Attempt {
  const api = coreAPI(core);
  let profited = false;
  const lastProfit = new Map<string, number>();
  const ids: Record<string, string> = {};
  for (const key of QUESTIONS) setQuestion(api, key, 1, levelFor(api, key));
  // The acts take effect first (adopting or graduating writes its own income-tax
  // row); the rates are then raised on the rows in force.
  run(core, 3);
  ids.income = scaleAmount(api, "income-tax", 1.1);
  ids.property = scaleAmount(api, "property-tax", 1.1);
  ids.corporate = scaleAmount(api, "corporate-income-tax", 1.1);
  // Two quarter days pass (the first only opens the books), so a quarter of
  // profit is taxed: April 1 and July 1 after the January 20 start.
  // A body in play may repeal one of these acts during the run (a state
  // legislature voting the income tax questions down); the test puts it back
  // each month so every read happens under it.
  // Putting an income tax question back writes its own income-tax row, so the
  // raise is made again on the row then in force.
  // The journal's posts for the run, so each law's money is named by its entry.
  const posts: { id: string; text: string }[] = [];
  setJournalTrace((input) => {
    posts.push({
      id: input.id,
      text: `${input.sourceRef.kind} ${input.sourceRef.id} ${input.postings
        .map((p) => `${p.accountId} ${p.id}`)
        .join(" ")}`,
    });
  });
  try {
    const putBack = () => {
      const back = QUESTIONS.filter((key) => lawInForce(api, key).value !== 1);
      for (const key of back) setQuestion(api, key, 1, levelFor(api, key));
      if (back.includes(ADOPT) || back.includes(GRADUATED)) {
        run(core, 2);
        ids.income = scaleAmount(api, "income-tax", 1.1);
      }
      return back.length;
    };
    for (let day = 0; day < 170; day += 30) {
      putBack();
      run(core, Math.min(30, 170 - day));
      // A quarter in which an owned business made a profit is one the law could tax.
      for (const [id, minor] of corporateProfits(api, core)) {
        if (minor > (lastProfit.get(id) ?? Infinity)) profited = true;
        lastProfit.set(id, minor);
      }
    }
    // A body in play can repeal an act in the last stretch (Greenville, Rhode
    // Island, seed m3-wh1: H 14 repealed the pension schedule on 2025-07-01,
    // nine days before the run ended); put it back so every read after play
    // sees the law in force.
    if (putBack()) run(core, 3);
  } finally {
    setJournalTrace(null);
  }
  const absent = [
    "income-tax",
    "property-tax",
    "corporate-income-tax",
    ...QUESTIONS,
  ]
    .filter((key) => !keysOf(api, key).length)
    .concat(
      Object.entries(ids)
        .filter(([, id]) => !id)
        .map(([name]) => `${name} law row`),
    );
  return { where, api, core, ids, absent, posts, profited };
}

/** Each organization-owned business's operating profit to date, by business, as the profit tax last read it. */
function corporateProfits(api: CoreAPI, core: CoreState): Map<string, number> {
  const out = new Map<string, number>();
  if (!core.modules.has(EMPLOYER_TAXES_MODULE_ID)) return out;
  const quarters = api.moduleState(EMPLOYER_TAXES_MODULE_ID).table("quarters");
  for (const [id, books] of core.finance.businesses) {
    if (books.closedAt || !core.organizations.has(ownerOf(api, id) ?? ""))
      continue;
    // A business the profit tax has not read yet has no profit to compare.
    const row = quarters.get(id) as unknown as { minor: number } | undefined;
    if (row) out.set(id, row.minor);
  }
  return out;
}

describe(`tax and public finance laws in a played world (seed ${seed})`, () => {
  it(
    "applies each law to people, groups and treasuries, moves money, and ends on repeal",
    // Each draw builds a town; only the first with a subject for every law
    // runs its 170 days. Dennis, Massachusetts takes about 250 s, and the time
    // is the game's own: the estate case plays the 270 days probate waits.
    { timeout: 320_000 },
    () => {
      setBookkeeping(false);
      try {
        const d = draw(TAXES_PLACE);
        expect(d.lacks, `${d.where}: a subject for every law`).toEqual([]);
        const found = play(d.where, d.core);
        // A profit tax needs a profit: where every owned business lost money
        // the corporate law has nothing to tax.
        expect(
          found.absent.length === 1 &&
            found.absent[0] === "corporate-income-tax" &&
            !found.profited,
          `${d.where}: every owned business lost money in play`,
        ).toBe(false);
        const { api, core, ids, where, posts: runPosts } = found;
        // The place had a subject for every law, so each must have applied it.
        expect(
          found.absent,
          `${where}: laws with no applied record after play`,
        ).toEqual([]);
        const rows = (key: string) => keysOf(api, key);
        const open = (key: string) => rows(key).filter((r) => !r.endedOn);
        const money = (list: readonly LawAppliedRow[]) =>
          list.reduce((n, r) => n + Math.abs(r.amountMinor), 0);

        // Income tax: withheld at the new rate from full workers and from
        // counted groups (by their workers), citing the raised row.
        const income = rows("income-tax");
        const raised = income.filter((r) => r.lawId === ids.income);
        expect(
          raised.length,
          `${where}: rows citing ${ids.income}`,
        ).toBeGreaterThan(0);
        expect(
          raised.some((r) => r.target === "person" && r.amountMinor > 0),
          `${where}: a full worker's withholding at ${ids.income}`,
        ).toBe(true);
        expect(
          raised.some(
            (r) => r.target === "group" && r.count >= 1 && r.amountMinor > 0,
          ),
          `${where}: a counted group's withholding at ${ids.income}: ${JSON.stringify(
            income
              .filter((r) => r.target === "group")
              .slice(0, 4)
              .map((r) => [r.targetId, r.lawId, r.count, r.amountMinor]),
          )} of ${income.length} rows`,
        ).toBe(true);

        // The two income-tax policy questions reach the same workers.
        for (const key of [ADOPT, GRADUATED]) {
          const list = open(key);
          expect(list.length, `${where}: ${key} rows`).toBeGreaterThan(0);
          expect(money(list), `${where}: ${key} money`).toBeGreaterThan(0);
        }

        // Property tax: owner households, full and counted, billed at the new rate.
        const property = rows("property-tax").filter(
          (r) => r.lawId === ids.property,
        );
        expect(
          property.some((r) => r.target === "household"),
          `${where}: full owners`,
        ).toBe(true);
        expect(
          property.some((r) => r.target === "group" && r.count >= 1),
          `${where}: counted owners`,
        ).toBe(true);
        expect(
          money(property),
          `${where}: property tax billed`,
        ).toBeGreaterThan(0);
        // The growth cap names the capped owners (the money it saved shows once values outgrow it).
        expect(open(CAP).length, `${where}: capped owners`).toBeGreaterThan(0);

        // Corporate tax: a quarter's profit of an organization's business, to the treasuries.
        const profits = core.modules.has(EMPLOYER_TAXES_MODULE_ID)
          ? (api
              .moduleState(EMPLOYER_TAXES_MODULE_ID)
              .table("profits")
              .rows() as unknown as {
              lawIds: string[];
              postings: unknown[];
            }[])
          : [];
        expect(profits.length, `${where}: profit-tax records`).toBeGreaterThan(
          0,
        );
        const corporate = rows("corporate-income-tax");
        expect(corporate.length, `${where}: corporate rows`).toBeGreaterThan(0);
        expect(
          corporate.every((r) => r.target === "organization"),
          `${where}: corporate targets`,
        ).toBe(true);
        // A profit tax that was paid names, on the treasury's posting, the
        // corporate row it was paid under (the raised one, once in force).
        if (profits.some((p) => p.postings.length > 0))
          expect(
            runPosts.some(
              (p) => p.text.includes(":in:") && p.text.includes(ids.corporate),
            ),
            `${where}: no profit-tax posting names ${ids.corporate}`,
          ).toBe(true);
        // The state's raised rate is the web's cause for the pay link: the
        // town's month records carry its effect, and pay falls with the tax.
        const months = (core.modules.has(OUTCOME_WEB_MODULE_ID)
          ? api.moduleState(OUTCOME_WEB_MODULE_ID).table("months").rows()
          : []) as unknown as WebMonth[];
        const incidence = months
          .map((row) => row.effects?.["corporate-tax-incidence"] ?? 0)
          .filter((effect) => effect !== 0);
        expect(
          incidence.length,
          `${where}: web month records with the corporate pay link moving`,
        ).toBeGreaterThan(0);
        expect(
          incidence.every((effect) => effect < 0),
          `${where}: a higher corporate rate lowers pay (${incidence.join(", ")})`,
        ).toBe(true);

        // The balanced budget, pensions and reserve acts reach the treasury.
        for (const key of [BALANCED, PENSIONS, RESERVE])
          expect(
            open(key).some((r) => r.target === "government"),
            `${where}: ${key} treasury`,
          ).toBe(true);
        expect(
          money(open(PENSIONS)),
          `${where}: pension contribution`,
        ).toBeGreaterThan(0);
        // The pension rule also names the public workers it funds, full and counted.
        expect(
          open(PENSIONS).filter(
            (r) =>
              (r.target === "person" || r.target === "group") && r.count >= 1,
          ).length,
          `${where}: public workers whose pensions are funded`,
        ).toBeGreaterThan(0);
        // Each law's money is named by a journal entry of the run: the posting
        // that moved it, found by the record it was paid for (the worker, the
        // owner household, the business, the treasury's owner).
        const evidence: string[] = [];
        const named = (
          label: string,
          list: readonly LawAppliedRow[],
          owner: (row: LawAppliedRow) => string = (row) => row.targetId,
        ) => {
          for (const row of [...list].sort(
            (a, b) => Math.abs(b.amountMinor) - Math.abs(a.amountMinor),
          )) {
            const base = owner(row).split("|")[0]!;
            const post = runPosts.find((p) => p.text.includes(base));
            if (!post) continue;
            evidence.push(
              `${label}: ${row.id} (${row.target}${row.count > 1 ? ` x${row.count}` : ""}, ${row.amountMinor} minor) <- journal ${post.id}`,
            );
            return;
          }
          expect.fail(
            `${where}: no journal entry names a ${label} row: ${list
              .slice(0, 4)
              .map((r) => `${r.id} ${r.target} ${r.amountMinor}`)
              .join("; ")} of ${list.length}`,
          );
        };
        // The paycheck's tax line itself names the raised row it took, so the
        // journal says which law each withheld dollar was taken under.
        expect(
          runPosts.some((p) => p.text.includes(`:income:${ids.income}`)),
          `${where}: no withholding posting names ${ids.income}`,
        ).toBe(true);
        named("income-tax", raised);
        named("adopt-income-tax", open(ADOPT));
        named("graduated-income-tax", open(GRADUATED));
        named("property-tax", property);
        named("cap-property-tax-growth", open(CAP));
        named("corporate-income-tax", corporate);
        // A fiscal rule's money is found where the treasury moved it: the
        // reserve account, the pension line's payments, a line's payments.
        const treasuryOwner = (row: LawAppliedRow) =>
          governments(api).find((g) => g.id === row.targetId)?.organizationId ??
          row.targetId;
        const govRows = (key: string) =>
          open(key).filter((r) => r.target === "government");
        named(
          "minimum-reserve-balance",
          govRows(RESERVE),
          (row) => `reserve:${treasuryOwner(row)}`,
        );
        named(
          "fund-pensions-to-schedule",
          govRows(PENSIONS),
          (row) => `${row.targetId}:budget-line:retirementContributions`,
        );
        named(
          "balanced-operating-budget",
          govRows(BALANCED),
          (row) => `:${row.targetId}:`,
        );

        // The treasury reads the reserve rule as it closes each month: with the
        // budget's spending raised, the next close tops the reserve up and
        // records the government again, on a date the treasury closed its books.
        const held = open(RESERVE).find((r) => r.target === "government")!;
        const reserveGov = governments(api).find(
          (g) => g.id === held.targetId,
        )!;
        const lineToRaise = Object.entries(
          [...budgetsOf(api, reserveGov.id)].sort((a, b) =>
            b.startsOn.localeCompare(a.startsOn),
          )[0]!.spendingMinor,
        ).sort((a, b) => b[1] - a[1])[0]![0];
        amendBudget(api, {
          governmentId: reserveGov.id,
          line: lineToRaise,
          deltaMinor: 50_000_000_00,
          measureId: "test:more-spending",
        });
        run(core, 35);
        const reread = open(RESERVE).find((r) => r.targetId === held.targetId)!;
        expect(
          reread.times,
          `${where}: reserve read again by the treasury`,
        ).toBeGreaterThan(held.times);
        expect(
          treasuryMonthsOf(api, reserveGov.id).some(
            (m) => m.date === reread.lastOn,
          ),
          `${where}: reserve last applied ${reread.lastOn}, a treasury close`,
        ).toBe(true);

        // Local income-tax authority: a local body drafts a tax bill and the
        // state's grant or refusal is read for it.
        const seat = townBodySeat(api);
        expect(seat, `${where}: a member of the town's body`).toBeDefined();
        const office = seat!.office;
        const sponsor = { id: seat!.holder!.personId! };
        const bill = draftBill(api, {
          bodyOfficeId: office.id,
          sponsorId: sponsor.id,
          provisions: [
            {
              kind: "law-amount",
              series: "income-tax",
              value: 1,
              unit: "percent",
            },
          ],
        });
        const authority = rows("local-income-tax-authority");
        expect(
          authority.length,
          `${where}: authority rows (${bill.authority[0]?.reason})`,
        ).toBe(1);
        expect(authority[0]!.lawId, where).toBe(bill.authority[0]!.source);
        expect(authority[0]!.target, where).toBe("organization");
        expect(LEGISLATURE_MODULE_ID).toBe(authority[0]!.engine);
        // The state legislature changes the grant by bill, from the catalog's
        // law:local-income-tax-authority (raised to 1 it grants, lowered to 0
        // it withdraws), effective tomorrow. Every member votes for it and the
        // governor signs (the members' and the executive's own recorded
        // choices, which the vote reads), since this checks what the passed
        // law does, not whether this legislature would pass it; a chair who
        // buries one sponsor's bill unheard leaves the next sponsor's.
        const granted = authority[0]!.what === "local-tax-allowed";
        const chamber = (
          api
            .moduleState(OFFICES_MODULE_ID)
            .table("offices")
            .rows() as unknown as {
            id: string;
            kind: string;
            jurisdiction: string;
          }[]
        ).find(
          (o) =>
            o.jurisdiction === lawChain(api).stateKey &&
            /^legislature-(lower|unicameral)$/.test(o.kind),
        );
        expect(chamber, `${where}: the state's chamber`).toBeDefined();
        const sponsors = members(api, chamber!.id).map(memberKey);
        let passed: ReturnType<typeof holdEveryChamber> | undefined;
        for (const sponsorId of sponsors.slice(0, 10)) {
          const grantBill = draftBill(api, {
            bodyOfficeId: chamber!.id,
            sponsorId,
            provisions: [
              provisionFor({
                policyId: "law:local-income-tax-authority",
                operation: granted ? "lower" : "raise",
                amount: granted ? 0 : 1,
                effectiveDate: addDays(makeIsoDate(core.date), 1),
              }),
            ],
          });
          for (const office of chambersOf(api, grantBill))
            for (const member of members(api, office))
              castMemberVote(api, grantBill.id, memberKey(member), "yes");
          executiveDecision(api, grantBill.id, true);
          // Each chamber votes in its turn, held now rather than on each sitting.
          const after = holdEveryChamber(api, grantBill.id);
          if (["enacted", "signed"].includes(after.status)) {
            passed = after;
            break;
          }
        }
        expect(
          passed,
          `${where}: a state bill changing the grant passed`,
        ).toBeDefined();
        const flipped = (
          api
            .moduleState(LAWS_MODULE_ID)
            .table("laws")
            .rows() as unknown as LawRowInput[]
        ).find(
          (row) =>
            row.series === "local-income-tax-authority" &&
            row.terms?.enactedByBill === passed!.id,
        )!;
        expect(
          flipped,
          `${where}: the law ${passed!.number} enacted`,
        ).toBeDefined();
        expect(flipped.value, where).toBe(granted ? 0 : 1);
        run(core, 2);
        const redraft = draftBill(api, {
          bodyOfficeId: office.id,
          sponsorId: sponsor.id,
          provisions: [
            {
              kind: "law-amount",
              series: "income-tax",
              value: 1,
              unit: "percent",
            },
          ],
        });
        expect(redraft.authority[0]!.allowed, where).toBe(!granted);
        expect(redraft.authority[0]!.source, where).toBe(flipped.id);
        const changed = rows("local-income-tax-authority").find(
          (r) => r.targetId === office.id && !r.endedOn,
        );
        expect(
          changed?.lawId,
          `${where}: applied row cites the new grant`,
        ).toBe(flipped.id);
        expect(changed?.what, where).toBe(
          granted ? "local-tax-barred" : "local-tax-allowed",
        );

        // An estate under a death tax the test sets low enough to reach it:
        // the decedent pays the estate tax, the heir the inheritance tax.
        const state = lawChain(api).levels.find((l) => l.level === "state")!;
        const federal = lawInForce(api, "estate-tax").levels.find(
          (l) => l.level === "federal",
        );
        // Probate closes months from now, after the starting law's next year row
        // begins (2026-01-01); the test rows must come after it to govern.
        const tomorrow = addDays(makeIsoDate(core.date), 1);
        const date = tomorrow > "2026-01-02" ? tomorrow : "2026-01-02";
        if (federal?.row)
          enactLaw(api, {
            jurisdiction: federal.jurisdiction,
            level: "federal",
            series: "estate-tax",
            value: 40,
            unit: "percent-top-rate",
            effectiveDate: date,
            measureId: "test:estate-low",
            citation: "Test estate tax",
            terms: { exemption: 1, minRate: 10, maxRate: 40, slideOver: 1000 },
          });
        enactLaw(api, {
          jurisdiction: state.jurisdiction,
          level: "state",
          series: "inheritance-tax",
          value: 10,
          unit: "percent-top-rate",
          effectiveDate: date,
          measureId: "test:inheritance-low",
          citation: "Test inheritance tax",
          terms: {
            classes: {},
            others: { exemption: 1, minRate: 10, slideOver: 0 },
          },
        });
        run(core, 2);
        // Probate waits nine months, and an heir who dies in that time leaves
        // the estate with none (it escheats, assessed on nothing; Dennis,
        // Massachusetts, seed f090a903: a House member's only heir, her
        // partner at 37, died of heart disease on 2025-10-25). The decedent
        // with the most heirs, up to two, is the one likeliest to keep one.
        const heirCount = (p: Readonly<PersonState>) =>
          Math.min(2, heirsOf(api, p).heirs.length);
        const decedent = [...core.people.values()]
          .filter((p) => p.alive && p.liquidMinor > 100_00 && heirCount(p) > 0)
          .sort(
            (a, b) =>
              heirCount(b) - heirCount(a) ||
              b.liquidMinor - a.liquidMinor ||
              a.id.localeCompare(b.id),
          )[0];
        expect(
          decedent,
          `${where}: a person with cash and heirs`,
        ).toBeDefined();
        api.updatePerson(decedent!.id, { alive: false });
        const posts = estatePosts(() => {
          settleEstate(api, decedent!.id, "event:death:test");
          // Probate closes after its days; the estate's taxes come out then.
          run(core, api.parameter("probateDays") + 1);
        });
        const heirIds = new Set(
          heirsOf(api, core.people.get(decedent!.id)!).heirs,
        );
        const estate = rows("estate-tax").filter((r) =>
          r.targetId.startsWith(decedent!.id),
        );
        const inheritance = rows("inheritance-tax").filter((r) =>
          heirIds.has(r.targetId),
        );
        expect(
          estate.length,
          `${where}: estate tax on ${decedent!.id}`,
        ).toBeGreaterThan(0);
        expect(money(estate), `${where}: estate tax paid`).toBeGreaterThan(0);
        expect(
          inheritance.length,
          `${where}: inheritance tax on heirs of ${decedent!.id}`,
        ).toBeGreaterThan(0);
        // The money of each: the journal entry that paid it to the treasury.
        for (const row of [...estate, ...inheritance].filter(
          (r) => r.amountMinor > 0,
        ))
          expect(
            posts.some(
              (p) =>
                p.source.includes(`estate:${decedent!.id}:${row.key}:`) &&
                p.minor > 0,
            ),
            `${where}: journal entry for ${row.id}`,
          ).toBe(true);

        // A counted resident's death in the same world: the household's cash
        // is shared among the counted members who outlive them, the same laws
        // read the estate and each heir's share, and the group that inherits
        // pays, times the households the record stands for.
        const rt = residentsRuntime(core)!;
        const store = rt.store;
        const house = [...store.liveHouseholds()]
          // A record that stands for a whole household or more: one the game's own
          // deaths have worn down to a fraction (0.076 here, after a part death on
          // 2026-05-01) has paid its estate once already this month, and its applied
          // rows hold that earlier settlement's money, not this one's.
          .filter(
            (h) =>
              store.countedMembers(h).length >= 2 && store.weightOf(h) >= 1,
          )
          .sort(
            (a, b) =>
              householdCash(rt, b) - householdCash(rt, a) ||
              a.id.localeCompare(b.id),
          )[0];
        expect(
          house,
          `${where}: a counted household of two or more`,
        ).toBeDefined();
        const dead = store.ids[store.countedMembers(house!)[0]!]!;
        const passing = countedEstateOf(core, dead as never)!;
        expect(
          passing.estateMinor,
          `${where}: cash to pass on`,
        ).toBeGreaterThan(100_00);
        expect(passing.heirs.length, where).toBeGreaterThan(0);
        removeCountedPerson(core, dead as never);
        const countedPosts = estatePosts(() =>
          settleCountedEstate(api, {
            deceasedId: dead as never,
            placeId: lawChain(api).townPlaceId,
            estate: passing,
          }),
        );
        const countedEstate = rows("estate-tax").filter((r) =>
          r.targetId.startsWith(dead),
        );
        const countedInheritance = rows("inheritance-tax").filter((r) =>
          passing.heirs.includes(r.targetId as never),
        );
        expect(
          countedEstate.some(
            (r) => r.target === "group" && r.count >= 1 && r.amountMinor > 0,
          ),
          `${where}: counted estate of ${dead} taxed`,
        ).toBe(true);
        expect(
          countedInheritance.some(
            (r) => r.target === "group" && r.count >= 1 && r.amountMinor > 0,
          ),
          `${where}: counted heirs of ${dead} taxed`,
        ).toBe(true);
        for (const row of [...countedEstate, ...countedInheritance].filter(
          (r) => r.amountMinor > 0,
        ))
          expect(
            countedPosts.some(
              (p) =>
                p.source.includes(`estate:${dead}:${row.key}:`) && p.minor > 0,
            ),
            `${where}: journal entry for ${row.id}`,
          ).toBe(true);

        // Someone who lived alone leaves no heir: the estate goes to the
        // state, deductible, so both laws are applied to it and nothing is due
        // (the state is exempt from its own inheritance tax).
        const alone = [...store.liveHouseholds()]
          .filter(
            (h) =>
              store.countedMembers(h).length === 1 && householdCash(rt, h) > 0,
          )
          .sort((a, b) => a.id.localeCompare(b.id))[0];
        expect(alone, `${where}: a counted household of one`).toBeDefined();
        const lone = store.ids[store.countedMembers(alone!)[0]!]!;
        const leftBehind = countedEstateOf(core, lone as never)!;
        expect(leftBehind.heirs, where).toEqual([]);
        removeCountedPerson(core, lone as never);
        settleCountedEstate(api, {
          deceasedId: lone as never,
          placeId: lawChain(api).townPlaceId,
          estate: leftBehind,
        });
        const assessedAlone = rows("estate-tax").filter((r) =>
          r.targetId.startsWith(lone),
        );
        expect(
          assessedAlone.some(
            (r) =>
              r.target === "group" &&
              r.count >= 1 &&
              r.what === "estate-assessed" &&
              r.amountMinor === 0,
          ),
          `${where}: estate of ${lone} assessed on nothing`,
        ).toBe(true);
        if (
          lawInForce(api, "inheritance-tax").levels.some(
            (l) => l.level === "state" && l.row,
          )
        )
          expect(
            rows("inheritance-tax").some(
              (r) =>
                r.target === "government" &&
                r.what === "inheritance-assessed" &&
                // Every state with the tax exempts a government heir in its
                // statute (governmentHeir on the row, cited and quoted).
                r.amountMinor === 0,
            ),
            `${where}: the state as heir of ${lone}, exempt`,
          ).toBe(true);

        evidence.push(
          `local-income-tax-authority: ${authority[0]!.id} (${authority[0]!.target}, grants a power and moves no money by its terms)`,
        );
        for (const row of [...estate, ...inheritance].slice(0, 2))
          evidence.push(
            `${row.key}: ${row.id} (${row.target}, ${row.amountMinor} minor) <- journal ${posts.find((p) => p.source.includes(`estate:${decedent!.id}:${row.key}:`))?.id ?? "-"}`,
          );
        console.info(
          `law-wiring-taxes evidence, ${where}:\n${evidence.join("\n")}`,
        );

        // Repeal: the questions end their rows, and a repealed amount stops
        // citing its old law.
        const repealedOn = core.date;
        for (const key of QUESTIONS) setQuestion(api, key, 0);
        const incomeOff = scaleAmount(api, "income-tax", 0);
        const propertyOff = scaleAmount(api, "property-tax", 0);
        run(core, 40);
        // A body in play may enact a question again after the test repealed
        // it (Wassaic, New York: bill A94 re-enacted the balanced budget rule
        // on 2026-06-02, after the 2026-05-19 repeal). Then the law is in
        // force and its record rightly stays open, citing that newer row; a
        // record citing the repealed row, or any record while no row newer
        // than the repeal stands, means the repeal did not end it.
        for (const key of QUESTIONS) {
          const newer = lawInForce(api, key).levels.filter(
            (l) => l.row && !l.setAside && l.row.effectiveDate > repealedOn,
          );
          const allowed = new Set(newer.map((l) => l.row!.id));
          expect(
            open(key).filter((r) => !allowed.has(r.lawId)).length,
            `${where}: ${key} open after repeal`,
          ).toBe(0);
        }
        expect(
          open("income-tax").filter((r) => r.lawId === ids.income).length,
          `${where}: income tax rows at ${ids.income} after ${incomeOff}`,
        ).toBe(0);
        expect(
          open("property-tax").filter((r) => r.lawId === ids.property).length,
          `${where}: property tax rows at ${ids.property} after ${propertyOff}`,
        ).toBe(0);
      } finally {
        setBookkeeping(true);
      }
    },
  );

  it(
    "keeps a corporation's unpaid profit tax owed to each treasury, through a zero-profit quarter and a repealed state rate",
    // Each attempt builds a town and runs to October 1 (three quarter days).
    { timeout: 110_000 },
    () => {
      setBookkeeping(false);
      const testSource: Source = {
        tag: "SOURCED",
        asOf: gameStartDate(),
        citation: "Law-wiring test: a corporation's arrears and cash are set",
      };
      try {
        // Pinned to Newport, Delaware: a small place with eight corporation
        // locations, all open through July 1 (33 s to that day). Not used:
        // Grace, Mississippi, whose one location closes on July 1; and
        // University at Buffalo, New York, a large town (about 130 s for the
        // same three quarter days). Whether its state taxes corporate income
        // is the world's own history, read below.
        {
          const drawn = ARREARS_PLACE;
          const where = `${drawn.name} (${drawn.key}), seed ${seed}`;
          const core = buildBenchWorld(drawn.seed, gameStartDate(), {
            twoLevel: true,
            placeKey: drawn.key,
          }).core;
          const api = coreAPI(core);
          // The state's corporate rate is the one this world's century left
          // it. Where its law taxes no corporate income (Delaware at this
          // seed), its legislature enacts one here, at the rate the first
          // state of the same world that taxes corporate income opened with,
          // so a state rate is owed, paid and then repealed.
          const stateRate = lawInForce(api, "corporate-income-tax").levels.find(
            (l) =>
              l.level === "state" && !l.setAside && (l.row?.value ?? 0) > 0,
          );
          if (!stateRate) {
            const other = corePlaceStateIdentities()
              .map((s) => s.jurisdictionKey)
              .flatMap((key) => openingAmountRows(drawn.seed, key, core.date))
              .find(
                (r) =>
                  r.level === "state" &&
                  r.series === "corporate-income-tax" &&
                  (r.value ?? 0) > 0,
              );
            if (!other)
              throw new Error(
                `${where}: no state in this world taxes corporate income`,
              );
            enactLaw(api, {
              jurisdiction: lawChain(api).stateKey,
              level: "state",
              series: "corporate-income-tax",
              value: Number(other.value),
              ...(other.unit ? { unit: other.unit } : {}),
              terms: Object.fromEntries(
                Object.entries(other.terms ?? {}).filter(
                  ([k]) => k !== "centuryRecordIds",
                ),
              ),
              effectiveDate: addDays(makeIsoDate(core.date), 1),
              measureId: "test:corporate-income-tax:state-enact",
              citation: `Test enactment at ${other.jurisdiction}'s opening rate`,
            });
            run(core, 1);
          }
          // A federal and a state corporate rate, each paid to its own treasury.
          const levels = lawInForce(api, "corporate-income-tax").levels.filter(
            (l) => !l.setAside && l.row && (l.row.value ?? 0) > 0,
          );
          const gov = (level: string) =>
            governments(api).find(
              (g) =>
                g.id === levels.find((l) => l.level === level)?.jurisdiction,
            );
          const federal = gov("federal");
          const state = gov("state");
          const outside = outsideAccountOf(api);
          // April 1 opens the quarter's books; a corporation's location (a
          // business an organization owns, open by the end of June) is chosen then.
          const year = core.date.slice(0, 4);
          if (federal && state && outside)
            advanceCore(core, makeIsoDate(`${year}-06-30`));
          // Locations of a corporation (a business an organization owns), not
          // among those `not` names. A location can spend its cash on the
          // quarter day before its tax is taken, so several are set up at once
          // and the ones that could pay are the ones read.
          const corporations = (not: readonly string[] = [], most = 6) =>
            [...core.finance.businesses.entries()]
              .filter(([id, books]) => !books.closedAt && !not.includes(id))
              .map(([id]) => id)
              .sort()
              .filter((id) => {
                const owner = ownerOf(api, id);
                return !!owner && core.organizations.has(owner);
              })
              .slice(0, most);
          const julyBusinesses = corporations();
          const business = julyBusinesses[0];
          if (!federal || !state || !outside || !business) {
            throw new Error(
              `${where}: ${!state ? "no state corporate rate" : !business ? "no business an organization owns" : "no federal treasury or outside account"}`,
            );
          }
          const accounts = api.accounts();
          const setCash = (id: string, tag: string, minor: number) => {
            const cash = accounts.main(id);
            const held = accounts.balance(cash);
            const [from, to] =
              held > minor
                ? [cash, accounts.main(outside)]
                : [accounts.main(outside), cash];
            if (held !== minor)
              accounts.transfer({
                id: `law-wiring-taxes-cash:${tag}`,
                from,
                to,
                amountMinor: Math.abs(held - minor),
                reasonKey: "law-wiring-test",
                source: testSource,
                partial: true,
              });
          };
          const taxes = api.moduleState(EMPLOYER_TAXES_MODULE_ID);
          // The day before a quarter day: what each treasury is owed is set,
          // and the quarter shows no profit, so only the arrears are due.
          const owe = (
            id: string,
            owed: Record<string, number>,
            cashMinor: (held: number) => number,
          ) => {
            taxes.table("arrears").put({
              id: `${id}:profit`,
              minor: Object.values(owed).reduce((n, o) => n + o, 0),
              byGovernment: owed,
            });
            taxes
              .table("quarters")
              .put({ id, minor: Number.MAX_SAFE_INTEGER / 4 });
            setCash(
              id,
              `${id}:${core.date}`,
              cashMinor(accounts.balance(accounts.main(id))),
            );
          };
          const paidOn = (id: string, date: string) => {
            const record = profitTaxesOf(api).find(
              (r) => r.businessId === id && r.date === date,
            );
            const to = (g: { organizationId: string }) =>
              (record?.postings ?? [])
                .filter(
                  (p) => p.accountId === `cash:${g.organizationId}:residual`,
                )
                .reduce((n, p) => n + p.deltaMinor, 0);
            return { record, federal: to(federal), state: to(state) };
          };

          // July 1, no profit: federal 2,000,000 and state 1,000,000 owed, and
          // cash for about half. Each treasury is paid its share of what it is owed.
          for (const id of julyBusinesses)
            owe(
              id,
              { [federal.id]: 2_000_000, [state.id]: 1_000_000 },
              () => 1_500_000,
            );
          advanceCore(core, makeIsoDate(`${year}-07-01`));
          const paying =
            julyBusinesses.find(
              (id) => (paidOn(id, `${year}-07-01`).record?.paidMinor ?? 0) > 0,
            ) ?? business;
          // A location that closed on the quarter day is not taxed (its books
          // are closed), so a place whose every location closed then is
          // redrawn, like one with none open (Grace, Mississippi, seed
          // f090a903: its one location closed on July 1, losing money).
          if (
            julyBusinesses.every(
              (id) => core.finance.businesses.get(id)?.closedAt,
            )
          ) {
            throw new Error(
              `${where}: every corporation location closed on July 1`,
            );
          }
          const july = paidOn(paying, `${year}-07-01`);
          expect(
            july.record,
            `${where}: ${paying} July record (${julyBusinesses.length} locations set up)`,
          ).toBeDefined();
          expect(july.record!.taxMinor, `${where}: no profit, no new tax`).toBe(
            0,
          );
          expect(
            july.record!.paidMinor,
            `${where}: arrears paid`,
          ).toBeGreaterThan(0);
          expect(
            july.federal + july.state,
            `${where}: paid in full to the two`,
          ).toBe(july.record!.paidMinor);
          expect(
            Math.abs(july.federal - 2 * july.state),
            `${where}: federal ${july.federal} and state ${july.state} paid two to one`,
          ).toBeLessThanOrEqual(2);
          expect(
            july.record!.arrearsAfterByGovernment,
            `${where}: each treasury still owed its own rest`,
          ).toEqual(
            Object.fromEntries(
              [
                [federal.id, 2_000_000 - july.federal],
                [state.id, 1_000_000 - july.state],
              ].filter(([, o]) => Number(o) > 0),
            ),
          );

          // The state's rate is repealed; on October 1 it is still paid what
          // it was owed, and the federal treasury takes nothing of it.
          enactLaw(api, {
            jurisdiction: state.id,
            level: "state",
            series: "corporate-income-tax",
            value: 0,
            effectiveDate: addDays(makeIsoDate(core.date), 1),
            measureId: "test:corporate-income-tax:state-repeal",
            citation: "Test repeal",
          });
          advanceCore(core, makeIsoDate(`${year}-09-30`));
          // Locations still open (the ones above may have closed short of
          // cash), each given the cash to pay.
          const octoberBusinesses = corporations(julyBusinesses);
          if (!octoberBusinesses.length) {
            throw new Error(
              `${where}: no corporation location open in September`,
            );
          }
          for (const id of octoberBusinesses)
            owe(id, { [state.id]: 1_000_000 }, (held) => held + 1_000_000);
          advanceCore(core, makeIsoDate(`${year}-10-01`));
          const second =
            octoberBusinesses.find(
              (id) => paidOn(id, `${year}-10-01`).state === 1_000_000,
            ) ?? octoberBusinesses[0]!;
          const october = paidOn(second, `${year}-10-01`);
          expect(october.record, `${where}: October record`).toBeDefined();
          expect(
            october.state,
            `${where}: state arrears after its repeal`,
          ).toBe(1_000_000);
          expect(october.federal, `${where}: federal takes none of it`).toBe(0);
          expect(
            october.record!.arrearsAfterByGovernment,
            `${where}: nothing left owed`,
          ).toEqual({});
          console.info(
            `law-wiring-taxes arrears ${where}: ${paying} in July paid federal ${july.federal} and state ${july.state} of 2,000,000 and 1,000,000; ${second} on October 1 paid the repealed state ${october.state}`,
          );
          return;
        }
      } finally {
        setBookkeeping(true);
      }
    },
  );
});
