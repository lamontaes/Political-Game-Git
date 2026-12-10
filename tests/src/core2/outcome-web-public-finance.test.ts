/**
 * The household-money, debt and public-finance links of the outcome web
 * (web-reach-public-finance). A link is read by the engine that owns its
 * outcome, or it is carried (the engine already decides the cause from the
 * same law, so a web number on top would count it twice), or it stays
 * unwired because no engine owns the outcome. This file holds all three:
 *
 * - the SNAP work-requirement link, carried by the SNAP benefit: played in a
 *   drawn place against a twin where the law is not in force;
 * - the parent-incarceration link, carried by the justice engine: its prison
 *   term ends the prisoner's jobs, so the household loses that pay (played in
 *   outcome-web-crime-justice-2-played.test.ts);
 * - the links with no owning engine, each held to the one thing that keeps it
 *   unwired: no engine names its outcome, so none can multiply its own rate
 *   by the web's factor. When one does, the test fails and the link is wired.
 */
import {
  townFacts,
  selectResidents,
} from "../../../src/core2/law-reach/group-b-people";
import { groupBPolicy } from "../../../src/core2/law-reach/group-b";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { STOPGAPS as stopgaps } from "../../../src/core2/stopgaps";
import unwired from "../../../src/core2/data/outcome-web/unwired.json" with { type: "json" };
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { rowsOf } from "../../../src/core2/law-reach/group-b-store";
import { advanceCore } from "../../../src/core2/life";
import { governments } from "../../../src/core2/modules/budgets";
import {
  enactLaw,
  lawChain,
  lawInForce,
  LAWS_MODULE_ID,
} from "../../../src/core2/modules/laws";
import {
  OUTCOME_WEB_MODULE_ID,
  type WebMonth,
} from "../../../src/core2/modules/outcome-web";
import type { LawRowInput } from "../../../src/core2/laws-starting";
import {
  linkCoverage,
  WEB_LINKS,
  WIRED_INTO,
} from "../../../src/core2/outcome-web-model";
import { coreAPI } from "../../../src/core2/state";
import type { CoreAPI } from "../../../src/core2/types";

const link = (key: string) => WEB_LINKS.find((row) => row.key === key)!;
const read = (path: string) => readFileSync(path, "utf8");

/** Every non-test source file of the new core, by path. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "data" ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("carried links: the engine decides the cause from the same law", () => {
  it("carries the SNAP work requirement by the SNAP benefit, which reads the same law", () => {
    const row = link("snap-work-requirement-to-participation");
    const series = row.from.slice("law:".length);
    expect(row.carriedBy).toContain("runFoodAid");
    expect(row.carriedBy).toContain("timeLimitedNow");
    // The benefit reads the link's own law, and passes what it reaches to the payment.
    const group = read("src/core2/law-reach/group-b.ts");
    expect(group).toContain(`"${series}"`);
    expect(group).toMatch(/function assistanceTimeLimit\(/);
    expect(group).toMatch(/runFoodAid\(\s*api,\s*assistanceTimeLimit\(/);
    const aid = read("src/core2/law-reach/group-b-food-aid.ts");
    expect(aid).toMatch(/export function runFoodAid\(/);
    expect(aid).toContain("timeLimitedNow(api, gov.id, FOOD_AID_KEY");
    expect(read("src/core2/law-reach/group-b-money.ts")).toMatch(
      /export function timeLimitedNow\(/,
    );
    // So the web does not also run it.
    const coverage = linkCoverage(row);
    expect(coverage.wired).toBe(false);
    expect("carriedBy" in coverage && coverage.carriedBy).toBe(row.carriedBy);
    expect((WIRED_INTO.get(row.to) ?? []).map((r) => r.key)).not.toContain(
      row.key,
    );
  });

  it("carries the parent-incarceration link by the justice engine's prison term, with the counted tier on its stopgap", () => {
    const row = link("parent-incarceration-to-household-income");
    // The justice engine ends a prisoner's jobs, so the household loses the
    // pay in the jobs records; a web number on top would take it twice. A
    // twin-world played year shows it for a named parent
    // (outcome-web-crime-justice-2-played.test.ts).
    expect(row.carriedBy).toContain("endCustodyJobs");
    expect(row.carriedBy).toContain("src/core2/modules/justice.ts");
    const coverage = linkCoverage(row);
    expect(coverage.wired).toBe(false);
    expect("carriedBy" in coverage && coverage.carriedBy).toBe(row.carriedBy);
    expect((WIRED_INTO.get(row.to) ?? []).map((r) => r.key)).not.toContain(
      row.key,
    );
    expect(
      (unwired.links as { link: string }[]).some((r) => r.link === row.key),
      row.key,
    ).toBe(false);
    // A counted term is a head count with no member, so its pay stays: open.
    const stopgap = (
      stopgaps as unknown as { id: string; status: string }[]
    ).find((r) => r.id === "SG-JUSTICE-counted-custody-pay");
    expect(stopgap?.status).toBe("open");
    expect(read("src/core2/modules/justice.ts")).toContain(
      "stopgapId: SG-JUSTICE-counted-custody-pay",
    );
  });
});

// ---------------------------------------------------------------------------
// The SNAP work requirement, played: the benefit stops the heads the law
// reaches, the web does not move SNAP receipt for it.

const seed = process.env.PUBLIC_FINANCE_SEED || randomBytes(8).toString("hex");
const ASSIST_WORK =
  "us-policy-positions:health-human-services.work-requirement-for-assistance";
const FOOD_AID = "snap-baseline";
const LINK = "snap-work-requirement-to-participation";
/** The time limit is three months of benefit; five months of reviews show who it stopped. */
const PLAYED_DAYS = Number(process.env.PUBLIC_FINANCE_DAYS || 150);
const DRAWS = Number(process.env.PUBLIC_FINANCE_DRAWS || 6);

interface Taken {
  readonly id: string;
  readonly key: string;
  readonly governmentId: string;
  readonly recipientId: string;
  readonly obligationId: string;
  readonly amountMinor: number;
  readonly lawId?: string;
  readonly stoppedOn?: string;
  readonly months?: readonly string[];
}

const tomorrow = (api: CoreAPI) => addDays(makeIsoDate(api.state.date), 1);

/** The levels of the town's chain whose latest row on a question says yes. */
function levelsSayingYes(api: CoreAPI, key: string) {
  const laws = api.moduleState(LAWS_MODULE_ID).table("laws");
  return lawChain(api).levels.filter(({ jurisdiction }) => {
    const latest = (
      laws.query("bySeries", [jurisdiction, key]) as unknown as LawRowInput[]
    )
      .filter((r) => r.effectiveDate <= api.state.date)
      .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
    return latest?.value === 1;
  });
}

function setWorkRequirement(api: CoreAPI, value: 0 | 1, tag: string): void {
  if (value === 0) {
    for (const { level, jurisdiction } of levelsSayingYes(api, ASSIST_WORK))
      enactLaw(api, {
        jurisdiction,
        level,
        series: ASSIST_WORK,
        value: 0,
        effectiveDate: tomorrow(api),
        measureId: `public-finance-${tag}`,
        citation: "Public finance test: the work requirement off",
      });
    return;
  }
  const at = lawChain(api).levels.find((l) => l.level === "state")!;
  enactLaw(api, {
    jurisdiction: at.jurisdiction,
    level: "state",
    series: ASSIST_WORK,
    value: 1,
    effectiveDate: tomorrow(api),
    measureId: `public-finance-${tag}`,
    citation: "Public finance test: the work requirement on",
  });
}

/** One played world: the work requirement off (the twin) or on, SNAP paid, five months of reviews. */
function play(place: ReturnType<typeof drawPlace>, requirement: boolean) {
  setBookkeeping(false);
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  if (!lawInForce(api, "snap-maximum").value) return null;
  // The starting answer is repealed first, so the requirement is a change from no law.
  setWorkRequirement(api, 0, "open");
  advanceCore(core, addDays(makeIsoDate(core.date), 2));
  if (requirement) setWorkRequirement(api, 1, "on");
  advanceCore(core, addDays(makeIsoDate(core.date), PLAYED_DAYS));
  const accounts = api.accounts();
  const taken = rowsOf<Taken>(api, "taken");
  // Who the benefit pays now, and the month's amount.
  const drawing = new Map(
    taken
      .filter(
        (r) =>
          r.key === `benefit|${FOOD_AID}` &&
          !accounts.obligation(r.obligationId)?.endedAt,
      )
      .map((r) => [r.recipientId, r.amountMinor]),
  );
  const stopped = taken.filter((r) => r.key === `limit|${FOOD_AID}`);
  const draws = new Map(
    taken
      .filter((r) => r.id.startsWith("draw|"))
      .map((r) => [r.id.slice("draw|".length), r.months ?? []]),
  );
  const facts = townFacts(api, lawChain(api).townPlaceId);
  // Who the requirement reaches on the last day: a head who aged out of it,
  // took work, or gained a child is no longer under it and may draw again.
  const reachedNow = new Set(
    selectResidents(
      facts,
      groupBPolicy(ASSIST_WORK)!.people!,
      lawChain(api).stateKey,
    ).map((r) => r.id),
  );
  // The households the benefit pays: it pays a household on its oldest member.
  const householdOf = new Map(
    facts.residents.map((r) => [r.id, r.householdId]),
  );
  const sizeOf = new Map(
    [...facts.households.values()].map((h) => [h.id, h.size]),
  );
  const paidHouseholds = new Map(
    [...drawing].map(([id, amount]) => [householdOf.get(id), amount]),
  );
  const web = (
    api
      .moduleState(OUTCOME_WEB_MODULE_ID)
      .table("months")
      .query("byPlace", [lawChain(api).townPlaceId]) as unknown as WebMonth[]
  )
    .slice()
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  const counted = appliedOn(api, ASSIST_WORK).filter(
    (r) => r.what === "assistance-stopped" && r.target === "group",
  );
  const named = appliedOn(api, ASSIST_WORK).filter(
    (r) => r.what === "assistance-stopped" && r.target === "person",
  );
  // What the caller reads of this world's law rows: the series each stop's
  // law is in. The world itself is not returned, so the shifted world is
  // collected before the twin plays (two worlds at once ran past node's
  // default heap).
  const lawsTable = api.moduleState(LAWS_MODULE_ID).table("laws");
  const stopLawSeries = new Map(
    stopped.map((stop) => [
      stop.lawId,
      stop.lawId
        ? (lawsTable.get(stop.lawId) as unknown as LawRowInput | undefined)
            ?.series
        : undefined,
    ]),
  );
  return {
    stopLawSeries,
    drawing,
    reachedNow,
    householdOf,
    sizeOf,
    paidHouseholds,
    stopped,
    draws,
    web,
    counted,
    named,
    federal: governments(api).find((g) => g.level === "federal")!.id,
  };
}

describe(`the SNAP work requirement is the benefit's, not the web's (seed ${seed})`, () => {
  it("stops the heads the law reaches after their own months, in a drawn place, against a twin without the law", () => {
    const tried: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `snap-work-requirement-${draw}`);
      const where = `${place.name} (${place.key}, ${place.state}), seed ${place.seed}`;
      const shifted = play(place, true);
      if (!shifted) {
        tried.push(`${where}: no SNAP law in force`);
        continue;
      }
      if (!shifted.stopped.length) {
        tried.push(`${where}: nobody reached the time limit`);
        continue;
      }
      const twin = play(place, false)!;
      // The twin's law is not in force: nobody is stopped and no record of a stop exists.
      expect(twin.stopped, `${where}: the twin stopped heads`).toEqual([]);
      expect(twin.named, where).toEqual([]);
      expect(twin.counted, where).toEqual([]);
      // The shifted world's stops cite a work-requirement law row and the head's own months.
      const limit = 3;
      let held = 0;
      for (const stop of shifted.stopped) {
        expect(
          shifted.stopLawSeries.get(stop.lawId),
          `${where}: ${stop.id} cites ${stop.lawId}`,
        ).toBe(ASSIST_WORK);
        expect(
          shifted.draws.get(stop.recipientId)?.length,
        ).toBeGreaterThanOrEqual(limit);
        // The stop holds while the requirement still reaches them. One it no
        // longer reaches (Washington, DC: a newspaper owner stopped at 64 who
        // turned 65, past the requirement's age) draws again, by the law's
        // own terms.
        if (!shifted.reachedNow.has(stop.recipientId)) continue;
        // Each covered adult's own months count (7 CFR 273.24): the stopped
        // member leaves the assistance unit and only their share drops out.
        // The benefit pays a household on its oldest member, so a larger
        // household is still paid on that member, stopped or not.
        const household = shifted.householdOf.get(stop.recipientId);
        if ((shifted.sizeOf.get(household!) ?? 0) <= 1) {
          // A unit of one: nobody is left to pay, so the household draws nothing.
          expect(
            shifted.drawing.has(stop.recipientId),
            `${where}: ${stop.recipientId} lives alone, is stopped, still reached and still paid`,
          ).toBe(false);
          held += 1;
          continue;
        }
        // A larger unit: the others keep theirs, and the household's month is
        // the allotment for one fewer, never more than the twin pays it (the
        // smallest households' minimum benefit can leave it the same). A
        // smaller unit whose income now leaves it no benefit is not paid. A
        // household one world does not pay is paid 0 there, so a law that
        // pays a household the twin pays nothing fails here.
        const now = shifted.paidHouseholds.get(household) ?? 0;
        const without = twin.paidHouseholds.get(household) ?? 0;
        expect(
          now,
          `${where}: ${household} is paid more with ${stop.recipientId} stopped than without the law`,
        ).toBeLessThanOrEqual(without);
        if (now < without) held += 1;
      }
      // Every stopped head may have left the requirement by the last day
      // (Washington, DC, seed 38f268298f94fbde: the one head stopped took 22
      // hours a week at an inn, past the requirement's 20), or share a
      // household the twin does not pay either. Then this place shows no
      // household the law still holds back, and the next draw is taken.
      if (held === 0) {
        tried.push(
          `${where}: none of ${shifted.stopped.length} stopped heads is still reached in a household the law pays less (work at its hours, age, a young child, or no benefit in the twin)`,
        );
        continue;
      }
      // The same heads still draw in the twin: the law is what stopped them.
      const stillDrawingInTwin = shifted.stopped.filter((stop) =>
        twin.drawing.has(stop.recipientId),
      );
      expect(
        stillDrawingInTwin.length,
        `${where}: no stopped head draws in the twin`,
      ).toBeGreaterThan(0);
      // The web did not also cut SNAP receipt for the law: no effect for the link, receipt at its base.
      for (const world of [shifted, twin]) {
        expect(world.web, where).toBeDefined();
        expect(world.web!.effects[LINK], `${where}: ${world.web!.id}`).toBe(
          undefined,
        );
        expect(
          world.web!.values["program.snap-receipt"],
          `${where}: ${world.web!.id}`,
        ).toBeCloseTo(world.web!.bases["program.snap-receipt"]!, 9);
      }
      console.log(
        `snap work requirement: ${where}; stopped ${shifted.stopped.length} named heads (${shifted.stopped
          .slice(0, 3)
          .map((s) => s.id)
          .join(", ")}) citing ${shifted.stopped[0]!.lawId}, ${
          stillDrawingInTwin.length
        } of them still drawing in the twin; counted groups stopped ${
          shifted.counted.map((r) => `${r.targetId}x${r.count}`).join(", ") ||
          "none"
        }; web month ${shifted.web!.id} (twin ${
          twin.web!.id
        }): ${LINK} effect ${shifted.web!.effects[LINK]}, SNAP receipt ${shifted.web!.values["program.snap-receipt"]} at base ${shifted.web!.bases["program.snap-receipt"]}`,
      );
      return;
    }
    throw new Error(
      `no drawn place had SNAP in force and heads at the time limit in ${DRAWS} draws (seed ${seed}): ${tried.join("; ")}`,
    );
  }, 3_600_000);
});

// ---------------------------------------------------------------------------
// The links no engine owns. Each stays unwired for one reason: no engine
// names its outcome, so none can multiply its own rate (or a cost or price it
// computes) by the web's factor. The stopgap row for each is open, or the
// owner dropped it and its row says so.

const UNWIRED: ReadonlyArray<{
  readonly outcome: string;
  readonly links: readonly string[];
  /** The registered stopgap that carries the reason, or null where the capstone's generated row will. */
  readonly stopgap: string | null;
  /** The owner dropped the work the stopgap named; its row is resolved with a "Dropped" replacement. */
  readonly dropped?: true;
  readonly reason: string;
}> = [
  {
    outcome: "gov.nondisaster-transfers",
    links: ["disaster-to-public-transfers"],
    stopgap: "SG-EFFECT-WEB-prices-nondisaster-transfers",
    // All three rows read "Dropped Nov 10, 2026 (too in depth, owner): the
    // estimate stays as the game's answer." (effect.json, family.json).
    dropped: true,
    reason: "transfers are not kept by kind, so no series exists to scale",
  },
  {
    outcome: "household.child-poverty",
    links: ["child-benefit-to-child-poverty"],
    stopgap: "SG-FAMILY-child-benefit-not-paid",
    dropped: true,
    reason:
      "no child benefit is paid and no engine counts child poverty apart from the poverty measure",
  },
  {
    outcome: "finance.past-due-debt",
    links: [
      "abortion-denied-to-financial-distress",
      "student-debt-relief-to-finances",
    ],
    stopgap: "SG-EFFECT-WEB-prices-past-due-debt",
    dropped: true,
    reason:
      "no denial event or student-loan balance is recorded on a household for credit's past-due loans to read",
  },
];

describe("links no engine owns stay unwired, each for one reason", () => {
  const rows = new Map(
    (
      stopgaps as unknown as {
        id: string;
        status: string;
        replacement: string;
      }[]
    ).map((row) => [row.id, row]),
  );
  it("names every unwired link, its open stopgap and the missing engine", () => {
    for (const row of UNWIRED) {
      for (const key of row.links) {
        const found = link(key);
        expect(found, key).toBeDefined();
        expect(found.to, key).toBe(row.outcome);
        // Not carried: no engine decides the outcome from the cause.
        expect(found.carriedBy, key).toBeUndefined();
      }
      expect(row.reason.length).toBeGreaterThan(20);
    }
  });

  it("finds no engine that names these outcomes, so none multiplies a rate by the web's factor", () => {
    const files = sources("src/core2");
    for (const row of UNWIRED) {
      const naming = files.filter((path) => read(path).includes(row.outcome));
      expect(
        naming,
        `${row.outcome} is now named by an engine: wire ${row.links.join(", ")} through webReach and take it off this list`,
      ).toEqual([]);
    }
    // The stopgap rows that carry each reason are open, or resolved where the
    // owner dropped the work they named.
    for (const row of UNWIRED) {
      if (!row.stopgap) continue;
      const stopgap = rows.get(row.stopgap);
      expect(stopgap?.status, row.stopgap).toBe(
        row.dropped ? "resolved" : "open",
      );
      if (row.dropped)
        expect(stopgap?.replacement, row.stopgap).toMatch(/^Dropped /);
    }
  });

  it("finds only the federal treasury borrowing", () => {
    const borrowing = sources("src/core2")
      .filter((path) => /reasonKey: "federal-borrowing"/.test(read(path)))
      .sort();
    expect(borrowing).toEqual(["src/core2/budgets-treasury.ts"]);
    expect(read("src/core2/budgets-treasury.ts")).toContain(
      'gov.level === "federal" && have < need',
    );
  });
});
