import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  amendBudget,
  budgetsOf,
  fiscalYearOf,
  governments,
} from "../../../src/core2/modules/budgets";
import { lineForPost } from "../../../src/core2/budgets-treasury";
import { appointmentsIn } from "../../../src/core2/modules/executive";
import { lawChain } from "../../../src/core2/modules/laws";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import type { PersonId } from "../../../src/core2/types";
import { drawPlace } from "../../../scripts/core2-year/place";

/**
 * A cut at or above the deep-cut share is argued (CTO, Nov 29, on #10377: a case no draw can stage is built).
 * In a drawn place with a mayor, the mayor is watched and the town government's biggest funded line is cut by
 * a tenth through the budget's own door (`amendBudget`, as a passed budget bill does); the cut's share is
 * printed from the record, and the director binds the `budget-cut` scene (purpose cut-argument) for the mayor.
 * A sliver of the same line is cut first and is not argued at the same weight. Place and seed named in every message.
 */
const seed = process.env.CUT_ARGUMENT_SEED ?? randomBytes(8).toString("hex");
const ATTEMPTS = 6;

it(`a deep cut through the budget's door stages the department head's cut argument (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(
      attempt ? `${seed}:${attempt}` : seed,
      "cut-argument",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let built;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (error instanceof NoPlayerHereError) {
        passed.push(`${where}: no player can live here`);
        continue;
      }
      throw error;
    }
    const { core, director } = built;
    const api = coreAPI(core);
    const mayor = townSeats(api).find(
      (row) => row.office.kind === "mayor" && row.holder?.personId,
    )?.holder?.personId as PersonId | undefined;
    const gov = governments(api).find((g) => g.level === "city");
    if (!mayor || !gov) {
      passed.push(`${where}: no mayor or no town government`);
      continue;
    }
    core.playerId = mayor;
    core.focusPersonIds.add(mayor);
    director.watch(core, mayor);
    const fy = fiscalYearOf(core.date, gov.fiscalYearStart);
    const budget = budgetsOf(api, gov.id).find((b) => b.id.endsWith(`:${fy}`));
    // A line some town post draws on, so a department head stands behind it; the biggest such line.
    const posted = new Set(
      appointmentsIn(api, lawChain(api).townPlaceId).map((row) =>
        lineForPost("city", `town:${row.post}`),
      ),
    );
    const [line, amount] = Object.entries(budget?.spendingMinor ?? {})
      .filter(([name]) => name !== "administration" && posted.has(name))
      .sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
    if (!line || amount <= 0) {
      passed.push(`${where}: the town funds no line`);
      continue;
    }
    const book = director.ledger.people.get(mayor)!;
    const cut = (delta: number, measureId: string) => {
      amendBudget(api, {
        governmentId: gov.id,
        line,
        deltaMinor: -delta,
        measureId,
      });
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    };
    const shareOf = (measureId: string) => {
      const ids = [...(core.logByKind.get("budget-line-changed") ?? [])];
      for (const id of ids.reverse()) {
        const record = core.durableLog.get(id as never);
        if (record?.facts?.measureId === measureId)
          return Number(record.facts?.share);
      }
      return undefined;
    };
    const bound = () =>
      book.schedule.filter((e) =>
        e.bindings.some((b) => b.typeKey === "budget-cut"),
      ).length;
    cut(Math.round(amount * 0.0007), "test:sliver");
    const sliver = shareOf("test:sliver");
    const afterSliver = bound();
    cut(Math.round(amount * 0.1), "test:deep");
    const deep = shareOf("test:deep");
    const afterDeep = bound();
    expect(
      sliver,
      `${where}: the sliver's share is on its record`,
    ).toBeLessThan(0.01);
    expect(
      deep,
      `${where}: the deep cut's share is on its record`,
    ).toBeGreaterThan(0.05);
    expect(
      afterDeep,
      `${where}: ${line} cut by ${(deep! * 100).toFixed(1)}% stages the cut argument (sliver ${(sliver! * 100).toFixed(2)}% staged ${afterSliver}, then ${afterDeep})`,
    ).toBeGreaterThan(afterSliver);
    process.stdout.write(
      `cut-argument: ${where}; passed over ${passed.join("; ") || "none"}; ${line}: sliver share ${sliver!.toFixed(4)} bound ${afterSliver}, deep share ${deep!.toFixed(3)} bound ${afterDeep}\n`,
    );
    return;
  }
  throw new Error(`No drawn place staged the cut: ${passed.join("; ")}`);
}, 1_800_000);
