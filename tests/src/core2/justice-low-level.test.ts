/**
 * The minor offenses (disorderly conduct, drunkenness, liquor law violations,
 * loitering, vagrancy and drug possession) in the justice case flow: each
 * category's strength (arrests per police hour at a minor-offending weight of
 * one per resident), fitted so a department with the national staffing and
 * age makeup lands on the FBI's 2024 national rates (a calibration check,
 * never a value the game reads); the sized link the outcome web keeps; the
 * parameters the cases run on; and a played world where a cut police line
 * pays fewer police hours and makes fewer of these arrests, drug possession
 * among them, by record id.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import research from "../../../data/research/justice/low-level-arrests-2024.json" with { type: "json" };
import parameters from "../../../src/core2/data/public-safety/parameters.json" with { type: "json" };
import { drawPlace } from "../../golden-path/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { setJournalTrace } from "../../../src/core2/journal-state";
import { patrolMonth } from "../../../src/core2/modules/police-patrol";
import { advanceCore } from "../../../src/core2/life";
import {
  amendBudget,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import {
  linkCoverage,
  WEB_LINKS,
  COVERAGE_DATA,
} from "../../../src/core2/outcome-web-model";
import {
  LOW_LEVEL_CATEGORIES,
  PUBLIC_SAFETY_MODULE_ID,
  type SafetyMonth,
} from "../../../src/core2/public-safety";
import {
  countedCases,
  type CountedCaseRow,
} from "../../../src/core2/modules/justice";
import { coreAPI } from "../../../src/core2/state";
import type { CoreAPI, CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const LINK = "police-to-low-level-arrests";

/** Police hours a month per 1,000 residents at the national staffing (FBI Table 74, about 2.4 officers per 1,000, 2,080 paid hours a year each). */
const NATIONAL_HOURS_PER_1000 = (2.4 * 2080) / 12;
/** The national mean minor-offending weight per resident (each age band's ratio over the Census 2024 makeup). */
const NATIONAL_WEIGHT = 0.755;

describe("the minor offenses' strengths", () => {
  it("land a department with the national staffing and age makeup on the FBI's 2024 national rates, category by category", () => {
    const labels: Record<string, string> = {
      disorderlyConduct: "Disorderly Conduct",
      drunkenness: "Drunkenness",
      liquorLaw: "Liquor Law Violations",
      loiteringCurfew: "Curfew and Loitering Law Violations",
      vagrancy: "Vagrancy",
      drugPossession: "Drug Possession",
    };
    expect(LOW_LEVEL_CATEGORIES.map((c) => c.key).sort()).toEqual(
      Object.keys(labels).sort(),
    );
    const byOffense = research.national.byOffense as Record<
      string,
      { ratePer100k: number }
    >;
    for (const c of LOW_LEVEL_CATEGORIES) {
      // Arrests a year per 1,000 residents the strength makes at the national hours.
      const made =
        c.perPatrolHour * NATIONAL_HOURS_PER_1000 * NATIONAL_WEIGHT * 12;
      const published = byOffense[labels[c.key]!]!.ratePer100k / 100;
      expect(made / published, c.key).toBeGreaterThan(0.95);
      expect(made / published, c.key).toBeLessThan(1.05);
    }
    // The fit's age weight is the age profile's own mean over the national makeup.
    expect(parameters.ageProfile.lowLevel.ratios).toHaveLength(
      parameters.ageProfile.bands.length,
    );
  });
});

describe("the sized police-to-low-level-arrests link", () => {
  const link = WEB_LINKS.find((l) => l.key === LINK) as unknown as
    | {
        size: number;
        range: [number, number];
        shape: { kind: string };
        anchor: string;
        source: string;
        from: string;
        to: string;
        rangeSource: string;
        researchSizing: {
          estimate: number;
          standardError: number;
          location: string;
        };
      }
    | undefined;

  it("is built, runs in the web, and moves the kept measure from the officers per 1,000 the police lines fund", () => {
    expect(link).toBeDefined();
    expect(link!.from).toBe("police.officers-per-1000");
    expect(link!.to).toBe("justice.low-level-arrests");
    expect(linkCoverage(link as never).wired).toBe(true);
    expect(COVERAGE_DATA.wired).toContain(LINK);
    expect(COVERAGE_DATA.waiting[LINK]).toBeUndefined();
  });

  it("is the paper's elasticity inside its spread, with the source and the anchor quote", () => {
    expect(link!.shape.kind).toBe("elasticity");
    expect(link!.range[0] <= link!.size && link!.size <= link!.range[1]).toBe(
      true,
    );
    // Table 2: 7.12 more arrests per officer on 60,244 arrests and 6,047.0 officers.
    expect(link!.size).toBeCloseTo((7.12 * 6047.0) / 60244, 4);
    // Table 3: 22.01 on 49,908 arrests and 6,390.7 officers is the top of the range.
    expect(link!.range[1]).toBeCloseTo((22.01 * 6390.7) / 49908, 4);
    expect(link!.researchSizing.standardError).toBeCloseTo(
      (0.88 * 6047.0) / 60244,
      4,
    );
    expect(link!.source).toContain("Chalfin, Hansen, Weisburst and Williams");
    expect(link!.anchor).toContain(
      "each additional officer making 7–22 new arrests",
    );
    expect(link!.researchSizing.location).toContain("Table 2");
    expect(link!.rangeSource.length).toBeGreaterThan(40);
  });
});

describe("the parameters the minor-offense cases run on", () => {
  it("hold no published case outcome: the case's own records decide it (src/core2/justice-counted.ts)", () => {
    const keys = Object.keys(parameters.parameters);
    for (const dead of [
      "convictedShare",
      "dispositionMonths",
      "incarceratedShare",
      "prisonShare",
      "jailSentenceDays",
      "prisonSentenceDays",
      "juvenileAdjudicatedShare",
      "juvenilePlacedShare",
      "juvenilePlacementDays",
      "dangerDetentionShare",
    ])
      expect(
        keys.filter((key) => key === dead || key.startsWith(`${dead}.`)),
        dead,
      ).toEqual([]);
  });

  it("give an age profile for every band, from the same table as the generic one", () => {
    const profile = parameters.ageProfile;
    expect(profile.lowLevel.ratios).toHaveLength(profile.bands.length);
    for (const ratio of profile.lowLevel.ratios)
      expect(ratio).toBeGreaterThan(0);
    expect(profile.lowLevel.tag).toBe("ESTIMATED");
  });
});

/** The days the cut runs, and the day after, which must fall inside one fiscal year. */
const CUT_DAYS = 60 + 1;

const run = (core: CoreState, days: number) =>
  advanceCore(core, addDays(makeIsoDate(core.date), days));

const safety = (api: CoreAPI) => api.moduleState(PUBLIC_SAFETY_MODULE_ID);

function monthRows(api: CoreAPI): SafetyMonth[] {
  return (safety(api).table("months").rows() as unknown as SafetyMonth[])
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));
}

function policeLine(api: CoreAPI): { id: string; amount: number } {
  const gov =
    governments(api).find((g) => g.level === "city") ??
    governments(api).find((g) => g.level === "county") ??
    governments(api).find((g) => g.level === "state")!;
  const budget = budgetsOf(api, gov.id)
    .filter((b) => b.startsOn <= api.state.date)
    .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
  return { id: gov.id, amount: budget?.spendingMinor["police"] ?? 0 };
}

/** Months waited, after the first patrol rows, for a department to reach the staff its line pays for. */
const MONTHS_TO_REACH_THE_LINE = 8;

interface Phase {
  readonly month: SafetyMonth;
  readonly cases: CountedCaseRow[];
  /** The journal entry that paid the month's court costs, which the minor-offense cases are part of. */
  readonly court: { readonly id: string; readonly gross: number } | undefined;
}

describe(`a cut police line pays fewer police hours and makes fewer minor arrests (seed ${seed})`, () => {
  it("follows the arrests from the line to the patrol hours to the cases, by record id", () => {
    setBookkeeping(false);
    const tried: string[] = [];
    const courtPosts = new Map<string, { id: string; gross: number }>();
    try {
      for (let i = 0; i < 3; i++) {
        const drawn = drawPlace(seed, `justice-low-level:${i}`);
        const where = `${drawn.name} (${drawn.key}), seed ${seed}`;
        const world = buildBenchWorld(drawn.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: drawn.key,
        });
        const core = world.core;
        const api = coreAPI(core);
        setJournalTrace((input) => {
          const id = input.sourceRef.id;
          if (!id.startsWith("public-safety:court:")) return;
          const gross = input.postings.reduce(
            (n, p) => n + Math.max(0, p.deltaMinor),
            0,
          );
          courtPosts.set(id.slice("public-safety:court:".length), {
            id: input.id,
            gross,
          });
        });
        const line = policeLine(api);
        if (line.amount <= 0) {
          tried.push(`${where}: no police line`);
          continue;
        }
        const read = (): Phase => {
          const months = monthRows(api).filter(
            (m) => m.id !== "safety:opening",
          );
          const month = months.at(-1)!;
          const cases = [
            ...countedCases(api, "charged"),
            ...countedCases(api, "decided"),
          ].filter((c) => c.id.startsWith(`case:${month.month}:lowlevel:`));
          return { month, cases, court: courtPosts.get(month.date) };
        };
        // Phase one: the police lines as they began. A department the patrol
        // engine meets for the first time posts its whole room at once, so it
        // holds staff once the openings are taken.
        run(core, 75);
        for (
          let wait = 0;
          wait < MONTHS_TO_REACH_THE_LINE && !(read().month.patrolHours > 0);
          wait++
        )
          run(core, 30);
        const began = read();
        if (!(began.month.patrolHours > 0)) {
          tried.push(`${where}: no police hours paid (${began.month.id})`);
          continue;
        }
        // The cut runs inside one fiscal year: it amends that year's budget,
        // and a new year's budget starts again from the lines the body enacted.
        // Where the government's year turns before the cut is read, the cut
        // starts the day after it turns.
        const fiscalStart = governments(api).find(
          (g) => g.id === line.id,
        )?.fiscalYearStart;
        if (fiscalStart) {
          const year = Number(core.date.slice(0, 4));
          let turn = `${year}-${fiscalStart}`;
          if (turn <= core.date) turn = `${year + 1}-${fiscalStart}`;
          const daysToTurn =
            (Date.parse(`${turn}T00:00:00Z`) -
              Date.parse(`${core.date.slice(0, 10)}T00:00:00Z`)) /
            86_400_000;
          if (daysToTurn <= CUT_DAYS) run(core, daysToTurn + 1);
        }
        // Phase two: every police line that pays the place is cut so its
        // wages pay half of what the staff now cost (a line that pays for
        // more staff than the department holds is cut further); the hours
        // it no longer pays fall the next month, before anyone is let go.
        const latest = read().month;
        const row = patrolMonth(api, latest.placeId, latest.month)!;
        const wages = row.lineWagesMinor ?? 0;
        const keep =
          wages > 0 ? 0.5 * Math.min(1, row.staffPayMinor / wages) : 0.5;
        for (const governmentId of row.governmentIds) {
          const gov = governments(api).find((g) => g.id === governmentId);
          if (!gov) continue;
          const budget = budgetsOf(api, gov.id)
            .filter((b) => b.startsOn <= api.state.date)
            .sort((a, b) => b.startsOn.localeCompare(a.startsOn))[0];
          const now = budget?.spendingMinor["police"] ?? 0;
          if (now <= 0) continue;
          amendBudget(api, {
            governmentId,
            line: "police",
            deltaMinor: -Math.round(now * (1 - keep)),
            measureId: `test:police:cut-low-level:${governmentId}`,
          });
        }
        run(core, 60);
        const cut = read();

        const phases = { began, cut };
        const total = LOW_LEVEL_CATEGORIES.reduce(
          (n, c) => n + c.perPatrolHour,
          0,
        );
        for (const [name, phase] of Object.entries(phases)) {
          const m = phase.month;
          expect(m.patrolRecordId, `${where}: ${name}`).toBe(
            `patrol:${m.placeId}:${m.month}`,
          );
          // The rate recorded is the arrests made, a year per 1,000 residents.
          expect(m.lowLevelRatePer1000, `${where}: ${name}`).toBeGreaterThan(0);
          expect(phase.cases.length, `${where}: ${name} cases`).toBeGreaterThan(
            0,
          );
          expect(
            phase.cases.reduce((n, c) => n + c.count, 0),
            `${where}: ${name} arrests`,
          ).toBeCloseTo(m.lowLevelArrests, 6);
          // The cases name the patrol row and the officers they were made at.
          for (const c of phase.cases) {
            expect(c.patrolRecordId, c.id).toBe(m.patrolRecordId);
            expect(c.officersPer1000, c.id).toBe(m.officersPer1000);
          }
          expect(m.arrests, `${where}: ${name}`).toBeGreaterThanOrEqual(
            m.lowLevelArrests,
          );
          // Each category's cases are its strength's share of the month's
          // arrests. Drug possession is one of them, made the same way.
          for (const c of LOW_LEVEL_CATEGORIES) {
            const mine = phase.cases.filter((x) => x.category === c.key);
            expect(
              mine.reduce((n, x) => n + x.count, 0),
              `${where}: ${name} ${c.key} arrests`,
            ).toBeCloseTo(m.lowLevelArrests * (c.perPatrolHour / total), 6);
            for (const x of mine) {
              expect(x.offense, x.id).toBe("lowlevel");
              expect(x.id, x.id).toContain(`:${c.key}:`);
            }
          }
          expect(
            phase.cases.some((c) => c.category === "drugPossession"),
            `${where}: ${name} drug possession cases (${phase.cases.map((c) => c.id).join(", ")})`,
          ).toBe(true);
        }
        // The cut line paid fewer hours, and the arrests followed in
        // proportion: the arrests a police hour stay where the town's people
        // put them (two months move its ages very little).
        expect(cut.month.patrolHours, where).toBeLessThan(
          began.month.patrolHours,
        );
        expect(cut.month.lowLevelArrests, where).toBeLessThan(
          began.month.lowLevelArrests,
        );
        const perHour = (p: Phase) =>
          p.month.lowLevelArrests / p.month.patrolHours;
        expect(perHour(cut) / perHour(began), where).toBeCloseTo(1, 1);
        const drugArrests = (phase: Phase) =>
          phase.cases
            .filter((c) => c.category === "drugPossession")
            .reduce((n, c) => n + c.count, 0);
        expect(drugArrests(cut), where).toBeLessThan(drugArrests(began));
        console.log(
          `justice-low-level in ${where}: court costs ${began.court?.id}; began ${began.month.id} (${began.month.patrolRecordId}, ${began.month.patrolHours.toFixed(0)} hours) rate ${began.month.lowLevelRatePer1000.toFixed(4)} arrests ${began.month.lowLevelArrests.toFixed(3)}; cut ${cut.month.id} (${cut.month.patrolRecordId}, ${cut.month.patrolHours.toFixed(0)} hours) rate ${cut.month.lowLevelRatePer1000.toFixed(4)} arrests ${cut.month.lowLevelArrests.toFixed(3)}; drug possession ${drugArrests(began).toFixed(3)} began, ${drugArrests(cut).toFixed(3)} cut`,
        );
        return;
      }
      throw new Error(
        `no drawn place had a police line and hours to cut: ${tried}`,
      );
    } finally {
      setJournalTrace(null);
      setBookkeeping(true);
    }
  }, 600_000);
});
