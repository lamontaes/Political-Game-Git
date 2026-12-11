/**
 * A town's plan reads its own law (queue item C13; pool items gov-town-plan-vs-payers and
 * money-town-tax-raise-leaves-its-own-treasury-no-richer). The nation, every state and every county write
 * each year's revenue from what their treasuries collected over the fiscal year before, so a law that
 * raises what they collect reaches the next plan. A town is the same engine at the same rule: its plan is
 * the Census base times what its own treasury collected over that base, never the base alone.
 *
 * Played world: places drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins the draw). In a drawn
 * place that has a town, one world is left alone and a twin has its law raised, in the law engine's own door
 * (`enactLaw`, the row a passed ordinance writes), before the first whole fiscal year starts. Each runs the
 * years the plan needs. The first plan written after a whole year at the raised rate carries a higher
 * property tax line than the twin's, and says which treasury months it was set from. A draw with no town
 * is passed over and named.
 */
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import {
  aidRevenueLines,
  paidAtPlanMinor,
  payerShareOfLine,
  townShareOf,
  treasuryMonthsOf,
  treasuryMonthsPerYear,
} from "../../../src/core2/budgets-treasury";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  baseBudget,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import { enactLaw, lawInForce } from "../../../src/core2/modules/laws";
import { lawChain } from "../../../src/core2/modules/laws-reads";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 40;
/** The rate doubles: a raise a town's plan has to show, not a rounding. */
const FACTOR = 2;

const own = (side: Readonly<Record<string, number>>) =>
  Object.entries(side).reduce(
    (a, [line, v]) => (aidRevenueLines().has(line) ? a : a + v),
    0,
  );

describe("a town's plan reads what its law raised", () => {
  it(`carries a raised property rate into the next plan (seed ${seed})`, () => {
    setBookkeeping(false);
    const passed: string[] = [];
    try {
      for (let draw = 0; draw < DRAWS; draw += 1) {
        // A small town: the run is two worlds of two years each, and a city's takes most of an hour.
        // The drawn place's world seed is the draw's own hash (drawPlace), and
        // a town's size is the one that world makes.
        const world = createHash("sha256")
          .update(`${seed}:${draw}:town-plan-reads-its-law`)
          .digest("hex");
        const place = drawPlace(
          `${seed}:${draw}`,
          "town-plan-reads-its-law",
          (key) => {
            const geoid = corePlaceByKey(key)?.sourceGeoid;
            const people = geoid ? placePopulation(geoid, world) : null;
            return people !== null && people >= 300 && people <= 2500;
          },
        );
        const where = `${place.name} (${place.key}), seed ${seed} draw ${draw}, world seed ${place.seed}`;
        const build = () =>
          buildBenchWorld(place.seed, gameStartDate(), {
            twoLevel: true,
            placeKey: place.key,
          }).core;
        const left = build();
        const leftApi = coreAPI(left);
        const town = governments(leftApi).find((g) => g.level === "city");
        if (!town) {
          passed.push(`${where}: no town government`);
          continue;
        }
        const raised = build();
        const api = coreAPI(raised);
        const rate = lawInForce(api, "property-tax").governing as {
          value?: unknown;
          unit?: string;
          terms?: Record<string, unknown>;
        } | null;
        const city = lawChain(api).levels.find((l) => l.level === "city");
        if (!city || typeof rate?.value !== "number") {
          passed.push(`${where}: no property tax rate a town can raise`);
          continue;
        }
        // In force from the first day of next month, so every month of the next fiscal year is at the new rate.
        const effective = `${addDays(makeIsoDate(gameStartDate()), 40).slice(0, 7)}-01`;
        enactLaw(api, {
          jurisdiction: city.jurisdiction,
          level: "city",
          series: "property-tax",
          value: Math.round(rate.value * FACTOR * 1000) / 1000,
          effectiveDate: effective,
          measureId: "test:town-plan-reads-its-law",
          citation: "Test ordinance",
          ...(rate.unit ? { unit: rate.unit } : {}),
          ...(rate.terms ? { terms: { ...rate.terms } } : {}),
        });
        // The plan judged is the first one set after a whole fiscal year at the new rate: the year before it
        // starts on or after the day the raise takes effect.
        const yearOfRaise = Number(effective.slice(0, 4));
        const firstWhole =
          (`${yearOfRaise}-${town.fiscalYearStart}` >= effective
            ? yearOfRaise
            : yearOfRaise + 1) + 1;
        const through = addDays(
          makeIsoDate(`${firstWhole}-${town.fiscalYearStart}`),
          90,
        );
        advanceCore(left, through);
        advanceCore(raised, through);

        const planOf = (core: typeof left) => {
          const a = coreAPI(core);
          const gov = governments(a).find((g) => g.id === town.id)!;
          return budgetsOf(a, gov.id).find((b) => b.fiscalYear === firstWhole);
        };
        // The town's own income taxes (a city's, a township's) were taken only from the town's own workers: a
        // counted group elsewhere in the county pays its county, state and nation, never the town's treasury.
        const chain = lawChain(leftApi);
        const local = new Set(
          chain.levels
            .filter((l) => l.level === "city" || l.level === "township")
            .map((l) => l.jurisdiction),
        );
        const rt = residentsRuntime(left);
        const placeOfGroup = new Map(
          (rt?.store.groups ?? []).map((g) => [g.id, g.placeId] as const),
        );
        const fromOutside = [...(rt?.withheld ?? [])].filter(([key, minor]) => {
          const [group, , jurisdiction] = key.split("|");
          return (
            minor > 0 &&
            local.has(jurisdiction!) &&
            placeOfGroup.get(group!) !== chain.townPlaceId
          );
        });
        expect(
          fromOutside
            .slice(0, 3)
            .map(([key, minor]) => `${key}: $${(minor / 100).toFixed(2)}`),
          `${where}: the town's own income tax withheld from counted workers outside it`,
        ).toEqual([]);
        const plan = planOf(raised);
        const twin = planOf(left);
        if (!plan || !twin) {
          passed.push(`${where}: no ${firstWhole} budget at the town`);
          continue;
        }
        const months = treasuryMonthsOf(api, town.id).filter(
          (m) =>
            m.date >= `${firstWhole - 1}-${town.fiscalYearStart}` &&
            m.date < `${firstWhole}-${town.fiscalYearStart}`,
        );
        if (months.length !== treasuryMonthsPerYear()) {
          passed.push(`${where}: no whole year of treasury months`);
          continue;
        }
        // The plan says which months it was set from, and is the base scaled by their collections.
        expect(plan.collectedMonths, `${where}: the plan's months`).toEqual(
          months.map((m) => m.id),
        );
        const taken = months.reduce(
          (a, m) => a + m.collectedMinor - m.borrowedMinor - m.aidReceivedMinor,
          0,
        );
        const base = baseBudget(api, town, firstWhole).revenueMinor;
        // The plan is what the treasury took in, line class by line class: the lines it is paid at plan (the
        // outside stand-in and the named installments) follow what it was paid, and the property, sales,
        // income and payroll lines follow what the town's own payers sent. A plan that scaled every line by one
        // ratio would carry the payers' shortfall into the lines nobody underpaid.
        if (!(townShareOf(api, town) === 1)) {
          passed.push(`${where}: the government covers more than the town`);
          continue;
        }
        const paidAtPlan = paidAtPlanMinor(
          api,
          town,
          `${firstWhole - 1}-${town.fiscalYearStart}`,
          `${firstWhole}-${town.fiscalYearStart}`,
        );
        const lines = Object.keys(plan.revenueMinor).filter(
          (line) => !aidRevenueLines().has(line),
        );
        const payerLines = lines.filter(
          (line) => payerShareOfLine(api, town, line) > 0,
        );
        const planned = (set: readonly string[]) =>
          set.reduce((a, line) => a + (plan.revenueMinor[line] ?? 0), 0);
        expect(
          Math.abs(planned(lines) - taken),
          `${where}: the ${firstWhole} plan totals what the treasury took in`,
        ).toBeLessThanOrEqual(lines.length);
        expect(
          Math.abs(planned(payerLines) - (taken - paidAtPlan)),
          `${where}: the ${firstWhole} property and sales lines (${planned(payerLines)}) are what the town's payers sent (${taken - paidAtPlan} of ${taken}, ${paidAtPlan} paid at plan)`,
        ).toBeLessThanOrEqual(lines.length);
        // The town's spending carries by the same ratio, as a state's and a county's do: what it collected over
        // the plan it spent against, in every line alike.
        const before = budgetsOf(api, town.id).find(
          (b) => b.fiscalYear === firstWhole - 1,
        );
        if (before?.baseSpendingMinor && plan.baseSpendingMinor) {
          const sum = (side: Readonly<Record<string, number>>) =>
            Object.values(side).reduce((a, v) => a + v, 0);
          expect(
            sum(plan.baseSpendingMinor) / sum(before.baseSpendingMinor),
            `${where}: ${firstWhole} spending carry`,
          ).toBeCloseTo(taken / own(before.revenueMinor), 4);
        }
        // The raise reaches the plan: the raised town plans more property tax than the same town left alone.
        expect(
          plan.revenueMinor["propertyTax"],
          `${where}: ${firstWhole} property tax line, raised ${rate.value} to ${Math.round(rate.value * FACTOR * 1000) / 1000} against the twin's ${twin.revenueMinor["propertyTax"]}`,
        ).toBeGreaterThan(twin.revenueMinor["propertyTax"] ?? 0);
        console.log(
          `town plan: ${where}; ${firstWhole} property tax line ${plan.revenueMinor["propertyTax"]} raised, ${twin.revenueMinor["propertyTax"]} left alone (base ${base["propertyTax"]})`,
        );
        return;
      }
      throw new Error(
        `No drawn place gave a town to raise in ${DRAWS} draws: ${passed.join("; ")}`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 1_800_000);
});
