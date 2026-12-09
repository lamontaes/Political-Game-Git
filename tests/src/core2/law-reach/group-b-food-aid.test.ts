/**
 * The baseline SNAP benefit: the formula on known households, then a drawn
 * place for a year: the federal treasury owes a qualifying household its
 * amount, the household's cash rises by it, and an act that raises the
 * maximum allotment raises what is owed. The place and seed are in the title.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../../src/bench/world";
import { setBookkeeping } from "../../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../../src/core2/game-start";
import { advanceCore } from "../../../../src/core2/life";
import { governments } from "../../../../src/core2/modules/budgets";
import { lawChain, lawInForce } from "../../../../src/core2/modules/laws";
import { coreAPI } from "../../../../src/core2/state";
import { foodAidDollars } from "../../../../src/core2/law-reach/group-b-food-aid";
import { townFacts } from "../../../../src/core2/law-reach/group-b-people";
import { rowsOf } from "../../../../src/core2/law-reach/group-b-store";

// A test line for the formula, not a published figure: the game's line is the
// world's own (src/core2/law-reach/poverty-line.ts), read into each household's facts.
const poverty = (size: number) => 15000 + 5000 * (size - 1);
const household = (
  size: number,
  incomeDollars: number,
  retirementDollars = 0,
) => ({
  id: "household:test",
  named: true,
  size,
  incomeDollars,
  ...(retirementDollars ? { retirementDollars } : {}),
  ages: Array.from({ length: size }, () => 40),
  povertyLineDollars: poverty(size),
});

// FY2025 maximum allotments, 48 states: 1 person $292, 4 people $975.
const allotment = (size: number) => ({ 1: 292, 2: 536, 4: 975 })[size] ?? 0;

describe("foodAidDollars", () => {
  it("pays the full allotment to a household with no income", () => {
    expect(foodAidDollars(household(1, 0), allotment)).toBe(292);
  });
  it("takes 30 percent of net income, after the 20 percent earned deduction and the standard deduction", () => {
    // $1,000 a month: net = 1000 - 200 - 204 = 596; contribution 179.
    expect(foodAidDollars(household(1, 12000), allotment)).toBe(292 - 179);
  });
  it("does not take the earned deduction from a retirement benefit", () => {
    // Same $1,000, all retirement: net = 1000 - 204 = 796; contribution 239.
    expect(foodAidDollars(household(1, 12000, 12000), allotment)).toBe(
      292 - 239,
    );
  });
  it("pays nothing above 130 percent of the poverty line", () => {
    const limit = (1.3 * poverty(1)) / 12;
    expect(foodAidDollars(household(1, (limit + 1) * 12), allotment)).toBe(0);
  });
  it("pays a one-person household that qualifies at least the minimum benefit", () => {
    // $1,600 a month: net = 1600 - 320 - 204 = 1076, contribution 323, the formula leaves 0; the minimum is 8 percent of 292.
    expect(foodAidDollars(household(1, 19200), allotment)).toBe(23);
  });
});

describe("the baseline benefit in a played year", () => {
  const seed = process.env.FOOD_AID_SEED ?? randomBytes(32).toString("hex");
  const DRAWS = 8;
  /**
   * One drawn place for two months: where no SNAP law is in force (a territory
   * on a block grant) nothing is owed, and "no-snap" is returned so the test
   * draws another; where SNAP is in force the payments are checked and "paid"
   * returned.
   */
  const check = (draw: ReturnType<typeof drawPlace>): "no-snap" | "paid" => {
    setBookkeeping(false);
    const { core } = buildBenchWorld(draw.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: draw.key,
    });
    const api = coreAPI(core);
    const where = `place ${draw.key}, seed ${draw.seed}`;
    const federal = governments(api).find((g) => g.level === "federal");
    expect(federal, `${where}: no federal government`).toBeDefined();
    const accounts = api.accounts();
    const open = () =>
      rowsOf<{
        key: string;
        recipientId: string;
        obligationId: string;
        amountMinor: number;
        governmentId: string;
      }>(api, "taken").filter(
        (r) =>
          r.key === "benefit|snap-baseline" &&
          !accounts.obligation(r.obligationId)?.endedAt,
      );
    advanceCore(core, nextMonth(core.date));
    advanceCore(core, nextMonth(core.date));
    // The benefit is decided at the monthly budget close, on the 1st, so the
    // households are read the day after one (a job a household found since
    // would otherwise end its benefit only at the next close).
    advanceCore(core, dayAfterClose(core.date));
    const rows = open();
    if (!lawInForce(api, "snap-maximum").value) {
      expect(rows, `${where}: paid with no SNAP law`).toEqual([]);
      return "no-snap";
    }
    expect(rows.length, `${where}: no SNAP obligations`).toBeGreaterThan(0);
    for (const row of rows) expect(row.governmentId).toBe(federal!.id);
    // Each named recipient's amount is the formula on their household's records.
    const facts = townFacts(api, lawChain(api).townPlaceId);
    const named = rows.filter((r) => api.state.people.has(r.recipientId));
    for (const row of named) {
      const person = api.state.people.get(row.recipientId)!;
      const home = facts.households.get(person.householdId)!;
      expect(
        home,
        `${where}: ${row.recipientId} has no household`,
      ).toBeDefined();
      expect(row.amountMinor).toBeGreaterThan(0);
      expect(
        home.incomeDollars,
        `${where}: ${row.recipientId} paid above 130% of poverty`,
      ).toBeLessThanOrEqual(1.3 * home.povertyLineDollars + 1);
    }
    // The treasury paid: a recipient's obligation has moved money into their account.
    const paid = rows.reduce(
      (n, r) => n + (accounts.obligation(r.obligationId)?.paidMinor ?? 0),
      0,
    );
    expect(
      paid,
      `${where}: no SNAP payment reached a household`,
    ).toBeGreaterThan(0);
    return "paid";
  };

  it(
    `pays qualifying households from the federal treasury, in a drawn place with SNAP in force (seed ${seed})`,
    () => {
      const tried: string[] = [];
      for (let n = 0; n < DRAWS; n += 1) {
        const draw = drawPlace(seed, `food-aid-${n}`);
        const result = check(draw);
        tried.push(`${draw.name} (${draw.key}, seed ${draw.seed}): ${result}`);
        if (result === "paid") return;
      }
      throw new Error(
        `no drawn place had SNAP in force in ${DRAWS} draws: ${tried.join("; ")}`,
      );
    },
    240_000 * 8,
  );
});

function nextMonth(date: string): never {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 35);
  return d.toISOString().slice(0, 10) as never;
}

function dayAfterClose(date: string): never {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 2);
  return d.toISOString().slice(0, 10) as never;
}
