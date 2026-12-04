/**
 * A Puerto Rico municipio has a budget (Nation, Nov 9; queue item C16): the island's 78 municipios each carry
 * their own approved General Fund (OGP, fiscal 2024-25) as the opening plan, so a municipio's budget is never
 * $0 in and out (Toa Alta, found by the Screens ten-place sweep). Once a whole fiscal year of its treasury is
 * recorded, the municipio re-plans like any government: its plan follows what its own payers sent the year
 * before, never the published level alone.
 *
 * Played world: a municipio drawn from the 78 on a seed nobody chose (GOLDEN_PATH_SEED pins the draw), in the
 * played bench world, so its homes pay the property tax and its businesses the premises tax. The first plan
 * written from a whole year of treasury months totals what the treasury took in, and its property and sales
 * lines are what the place's payers sent (the rest of what was taken in was paid at plan). The old check, that
 * the plan sat between 0.95 and 1.15 of the published level per resident, pinned the world to a published
 * figure and ran in a world with no payers, so it is gone.
 */
import { createHash, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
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
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { budgetsOf, governments } from "../../../src/core2/modules/budgets";
import { searchCorePlaces } from "../../../src/core2/place-lookup";
import { coreAPI } from "../../../src/core2/state";
import municipal from "../../../data/research/money/puerto-rico-municipal-budget-fy2025.json" with { type: "json" };

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 3;
/** A fiscal year is 12 months; the first re-plan comes after one, so the world is run in steps up to this many days. */
const STEP_DAYS = 90;
const MAX_STEPS = 16;

const sum = (lines: Readonly<Record<string, number>>) =>
  Object.values(lines).reduce((n, v) => n + v, 0);

describe("a Puerto Rico municipio's budget", () => {
  it(`has lines in its own government and re-plans from what its payers sent (seed ${seed})`, () => {
    setBookkeeping(false);
    const passed: string[] = [];
    try {
      const names = Object.values(municipal.municipios.byGeoid)
        .map((row) => row.name)
        .sort((a, b) => a.localeCompare(b));
      for (let draw = 0; draw < DRAWS; draw += 1) {
        const hash = createHash("sha256")
          .update(`${seed}:${draw}:pr-municipio-budget`)
          .digest("hex");
        const name = names[parseInt(hash.slice(0, 8), 16) % names.length]!;
        const place = [
          ...searchCorePlaces(name, 20, { stateJurisdictionKey: "US-PR" }),
        ].find((row) => row.displayName.startsWith(name));
        if (!place) {
          passed.push(`${name}: not in the place list`);
          continue;
        }
        const where = `${place.displayName} (${place.key}), seed ${seed} draw ${draw}`;
        const core = buildBenchWorld(hash, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        }).core;
        const api = coreAPI(core);
        const town = governments(api).find((g) => g.base === "county-whole");
        if (!town) {
          passed.push(`${where}: no municipio government`);
          continue;
        }
        const replanned = () =>
          budgetsOf(api, town.id).find((b) => b.collectedMonths);
        let date = makeIsoDate(core.date);
        for (let step = 0; step < MAX_STEPS && !replanned(); step += 1) {
          date = addDays(date, STEP_DAYS);
          advanceCore(core, date);
        }
        const plan = replanned();
        if (!plan) {
          passed.push(`${where}: no plan written from a whole year`);
          continue;
        }
        // The municipio has revenue and spending in its own government, from its first plan on.
        const latest = [...budgetsOf(api, town.id)].sort(
          (a, b) => b.fiscalYear - a.fiscalYear,
        )[0]!;
        expect(sum(latest.revenueMinor), `${where}: revenue`).toBeGreaterThan(
          0,
        );
        expect(sum(latest.spendingMinor), `${where}: spending`).toBeGreaterThan(
          0,
        );
        expect(
          Object.keys(latest.spendingMinor).length,
          `${where}: spending lines`,
        ).toBeGreaterThan(5);
        if (townShareOf(api, town) !== 1) {
          passed.push(`${where}: the government covers more than the town`);
          continue;
        }
        const fy = plan.fiscalYear;
        const months = treasuryMonthsOf(api, town.id).filter(
          (m) =>
            m.date >= `${fy - 1}-${town.fiscalYearStart}` &&
            m.date < `${fy}-${town.fiscalYearStart}`,
        );
        if (months.length !== treasuryMonthsPerYear()) {
          passed.push(`${where}: no whole year of treasury months`);
          continue;
        }
        expect(plan.collectedMonths, `${where}: the plan's months`).toEqual(
          months.map((m) => m.id),
        );
        const taken = months.reduce(
          (a, m) => a + m.collectedMinor - m.borrowedMinor - m.aidReceivedMinor,
          0,
        );
        const paidAtPlan = paidAtPlanMinor(
          api,
          town,
          `${fy - 1}-${town.fiscalYearStart}`,
          `${fy}-${town.fiscalYearStart}`,
        );
        const lines = Object.keys(plan.revenueMinor).filter(
          (line) => !aidRevenueLines().has(line),
        );
        const payerLines = lines.filter(
          (line) => payerShareOfLine(api, town, line) > 0,
        );
        const planned = (set: readonly string[]) =>
          set.reduce((a, line) => a + (plan.revenueMinor[line] ?? 0), 0);
        // A world with no payers would pass the sums below by planning nothing from them: the place's homes
        // and businesses sent something, and the plan's payer lines carry it.
        expect(
          taken - paidAtPlan,
          `${where}: what the payers sent in ${fy - 1}`,
        ).toBeGreaterThan(0);
        expect(
          Math.abs(planned(lines) - taken),
          `${where}: the ${fy} plan totals what the treasury took in`,
        ).toBeLessThanOrEqual(lines.length);
        expect(
          Math.abs(planned(payerLines) - (taken - paidAtPlan)),
          `${where}: the ${fy} property and sales lines (${planned(payerLines)}) are what the municipio's payers sent (${taken - paidAtPlan} of ${taken}, ${paidAtPlan} paid at plan)`,
        ).toBeLessThanOrEqual(lines.length);
        console.log(
          `PR municipio budget: ${where}; ${fy} plan own lines USD ${Math.round(planned(lines) / 100)}, payers' lines USD ${Math.round(planned(payerLines) / 100)} of ${Math.round(taken / 100)} taken in, ${Math.round(paidAtPlan / 100)} paid at plan; passed over: ${passed.join("; ") || "none"}`,
        );
        return;
      }
      throw new Error(
        `No drawn municipio gave a plan from its payers in ${DRAWS} draws: ${passed.join("; ")}`,
      );
    } finally {
      setBookkeeping(true);
    }
  }, 1_800_000);
});
