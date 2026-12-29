import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { closeTreasuries } from "../../../src/core2/budgets-treasury";
import { createLifeCore } from "../../../src/core2/life";
import {
  openBudgets,
  spendingPaymentsOf,
} from "../../../src/core2/modules/budgets";
import { openLaws } from "../../../src/core2/modules/laws";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { budgetView } from "../../../src/bench/budget";

it("partitions every adopted dollar once and shows the actual settled payments for each line", () => {
  const place = drawPlace("budget-detail-132", "budget-detail");
  const core = createLifeCore(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: gameStartDate(),
      minimumPeople: 30,
    }),
  );
  openLaws(core);
  openBudgets(core);
  const viewer = [...core.people.keys()][0]!;
  const api = coreAPI(core);
  closeTreasuries(api, {
    tag: "SOURCED",
    citation: "Budget display test of the generated government treasuries",
    asOf: core.date,
  });
  let paid = 0;
  const seen = new Set<string>();
  for (const gov of budgetView(core, viewer).governments) {
    if (!gov.latest) continue;
    const groups = gov.departmentGroups!;
    const rows = gov.latest.spending;
    const allKeys = [...groups.departments, ...groups.remaining];
    expect([...allKeys].sort()).toEqual(rows.map((r) => r.line).sort());
    expect(new Set(allKeys).size).toBe(rows.length);
    const departments = rows.filter((r) => groups.departments.includes(r.line));
    expect(departments.reduce((s, r) => s + r.minor, groups.minor)).toBe(
      gov.latest.spendingMinor,
    );
    const receipts = new Map(
      spendingPaymentsOf(api, gov.id).map((r) => [r.id, r]),
    );
    for (const [line, transactions] of Object.entries(gov.transactionsByLine)) {
      for (const payment of transactions) {
        expect(payment.line).toBe(line);
        expect(seen.has(payment.id)).toBe(false);
        seen.add(payment.id);
        expect(receipts.get(payment.id)).toEqual(payment);
        paid++;
      }
    }
  }
  expect(paid).toBeGreaterThan(0);
  console.log(
    place.name,
    place.key,
    place.seed,
    paid,
    "distinct payment receipts",
  );
}, 240_000);
