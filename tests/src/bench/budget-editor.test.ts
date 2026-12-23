/**
 * The Budgets screen lets a mayor or county executive edit the budget the "Send
 * the budget" act sends (office-budget-season-bench-editor): a step on a line
 * sets its change, and the act sends exactly those changes, which the council votes.
 * A place is drawn from all 56 on a seed nobody chose (BUDGET_EDITOR_SEED pins
 * one); one without a mayor or county executive with a government is redrawn.
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  budgetPriorities,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import { memberKey } from "../../../src/core2/modules/legislature";
import { officeHost } from "../../../src/core2/modules/office-day";
import { townSeats } from "../../../src/core2/modules/offices";
import {
  budgetProposalDue,
  officeActHandlers,
} from "../../../src/core2/office-day-acts";
import { coreAPI } from "../../../src/core2/state";
import { budgetView, setPriority } from "../../../src/bench/budget";
import { buildBenchWorld } from "../../../src/bench/world";

// Pinned (Nov 16, trial batch). Before, the seed came at run time from
// process.env BUDGET_EDITOR_SEED or randomBytes, so the places it drew changed
// every run. The fixed seed below draws Stella, Puerto Rico (7280596) first for
// "budget-editor".
// Limit: the slowest case took 119 s, run two files at a time (Nov 16,
// Train 6d12556a); each case's limit is about twice that, 240 s.
const seed = "pin-budget-editor";

it("draws its pinned place from the fixed seed", () => {
  expect(drawPlace(`${seed}:0`, "budget-editor")).toMatchObject({
    key: "7280596",
    name: "Stella, Puerto Rico",
  });
});

it("a mayor sets lines of the budget to send and the act sends exactly those", () => {
  const tried: string[] = [];
  for (let draw = 0; draw < 8; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "budget-editor");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const mayor = townSeats(api).find(
      (s) => s.office.kind === "mayor" && s.holder?.personId,
    );
    const city = governments(api).find((g) => g.level === "city");
    if (!mayor || !city) {
      tried.push(`${where}: no mayor or city government`);
      continue;
    }
    const mayorId = memberKey(mayor.holder!);
    // Into the season: the lead time before the next fiscal year.
    const lead = api.parameter("budgetProposalLeadDays");
    const year = Number(core.date.slice(0, 4));
    const next =
      `${year}-${city.fiscalYearStart}` > core.date
        ? `${year}-${city.fiscalYearStart}`
        : `${year + 1}-${city.fiscalYearStart}`;
    const open = addDays(makeIsoDate(next), -(lead - 1));
    if (core.date < open) advanceCore(core, open);
    if (core.date > open || !budgetProposalDue(api, officeHost, mayorId)) {
      tried.push(`${where}: the season was not open on ${open}`);
      continue;
    }
    // The screen knows whose books these are, and names who runs the government.
    const books = budgetView(core, mayorId).governments.find(
      (g) => g.id === city.id,
    )!;
    expect(books.youAreExecutive, where).toBe(true);
    expect(books.executive, `${where}: who runs it`).not.toBeNull();
    const lines = budgetsOf(api, city.id)[0]!.spendingMinor;
    const [first, second] = Object.keys(lines).sort();
    expect(second, `${where}: budget lines`).toBeDefined();
    // Set two lines, one up and one down; a line left alone stays unchanged.
    const up = Math.round(lines[first!]! * 0.1);
    const down = -Math.round(lines[second!]! * 0.2);
    setPriority(core, mayorId, city.id, first!, up);
    expect(
      setPriority(core, mayorId, city.id, second!, down)?.changes,
      where,
    ).toEqual({ [first!]: up, [second!]: down });
    expect(
      () => setPriority(core, mayorId, city.id, "no-such-line", 1),
      where,
    ).toThrow();
    const other = [...core.people.keys()].find((id) => id !== mayorId)!;
    expect(
      () => setPriority(core, other, city.id, first!, 1),
      `${where}: only the executive sets it`,
    ).toThrow();
    // Setting a line back to nothing takes it out.
    setPriority(core, mayorId, city.id, second!, 0);
    // The act sends exactly what was set.
    officeActHandlers(officeHost)["propose-budget"]!(api, mayorId, {} as never);
    expect(budgetPriorities(api, city.id)?.changes, where).toEqual({
      [first!]: up,
    });
    process.stdout.write(
      `${where}: mayor ${mayorId} sent ${first!} ${up > 0 ? "+" : ""}${up} for ${city.id}\n`,
    );
    return;
  }
  throw new Error(
    `no mayor with an open budget season in 8 draws: ${tried.join("; ")} (seed ${seed})`,
  );
}, 240_000);
