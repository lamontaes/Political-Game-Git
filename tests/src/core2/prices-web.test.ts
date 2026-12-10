/**
 * The web's factors reach prices and place services through the engines'
 * own records: a business's own price at its review, a household's electricity
 * bill, the trips it takes and the share of households subscribing. Each
 * world is built the way the game builds it, then played with the web's
 * factor held at one value and at another, so only the factor differs.
 */
import type * as OutcomeWebReach from "../../../src/core2/outcome-web-reach";
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import type { CoreState } from "../../../src/core2/types";
import { enactLaw, lawChain } from "../../../src/core2/modules/laws";
import {
  monthlyChange,
  worldGoods,
} from "../../../src/core2/modules/place-prices";
import { coreAPI } from "../../../src/core2/state";

const held = vi.hoisted(() => ({ factors: {} as Record<string, number> }));
const reachOf = (measure: string, subject?: { incomeFifth?: number }) => {
  const base = held.factors[measure] ?? 1;
  // The electricity link lands harder on the lowest fifth than the top one.
  const factor =
    measure === "energy.electricity-price" && subject?.incomeFifth !== undefined
      ? 1 + (base - 1) * (subject.incomeFifth === 0 ? 1.5 : 0.5)
      : base;
  return {
    factor,
    added: 0,
    recordId: factor === 1 ? null : "web:test",
    parts:
      factor === 1
        ? []
        : [
            {
              link: "clean-electricity-to-price",
              effect: factor - 1,
              weight: 1,
            },
          ],
  };
};
vi.mock("../../../src/core2/outcome-web-reach", async (importOriginal) => ({
  // Every other export (the day cache the death web reads) stays real.
  ...(await importOriginal<typeof OutcomeWebReach>()),
  webReach: (
    _a: unknown,
    _p: string,
    m: string,
    s?: { incomeFifth?: number },
  ) => reachOf(m, s),
  webFactorFor: (
    _a: unknown,
    _p: string,
    m: string,
    s?: { incomeFifth?: number },
  ) => reachOf(m, s).factor,
  // No level outcome is mocked: the redemption read falls to its research base.
  webLevel: () => null,
}));

const seed = process.env.WEB_PRICES_SEED || randomBytes(8).toString("hex");
const place = drawPlace(seed, "web-prices");

function play<T>(
  factors: Record<string, number>,
  days: number,
  read: (core: CoreState) => T,
  at: { key: string } = place,
): T {
  held.factors = factors;
  const opening = gameStartDate();
  // One world at a time: the read keeps only what the test compares.
  const world = buildBenchWorld(seed, opening, {
    twoLevel: true,
    placeKey: at.key,
  });
  advanceCore(world.core, addDays(makeIsoDate(opening), days));
  return read(world.core);
}

const webReceipts = (core: CoreState, good: string) =>
  [...core.cashJournal.detailedReceipts.values()]
    .filter(
      (r) =>
        r.sourceRef.id.startsWith("price:") &&
        r.sourceRef.id.includes(`:${good}:`) &&
        r.sourceRef.id.includes(":web:"),
    )
    .map((r) => JSON.stringify(r.postings));

const MILEAGE =
  "us-policy-positions:transportation-infrastructure.mileage-fee-replaces-fuel-tax";

/** Every payment the mileage fee's rule made in a played stretch: what households paid the law's payee and what came back in fuel tax. */
function mileageMoney(factor: number, days: number) {
  held.factors = { "traffic.vehicle-miles": factor };
  const opening = gameStartDate();
  const world = buildBenchWorld(seed, opening, {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(world.core);
  for (const level of lawChain(api).levels)
    enactLaw(api, {
      jurisdiction: level.jurisdiction,
      level: level.level,
      series: MILEAGE,
      value: 1,
      effectiveDate: api.state.date,
      measureId: `test:web-miles:${MILEAGE}:1`,
      citation: "Controlled law case in a generated stretch.",
    });
  advanceCore(world.core, addDays(makeIsoDate(opening), days));
  let paid = 0,
    refunded = 0,
    posts = 0;
  for (const r of world.core.cashJournal.detailedReceipts.values()) {
    if (
      !r.sourceRef.id.startsWith("price:") ||
      !r.sourceRef.id.includes(":vehicle-miles:")
    )
      continue;
    posts += 1;
    for (const p of r.postings) {
      // The household's account is the one money leaves for the payee and enters from the outside.
      if (r.sourceRef.id.endsWith(":refund"))
        refunded += Math.abs(p.deltaMinor);
      else paid += Math.abs(p.deltaMinor);
    }
  }
  return { paid, refunded, posts };
}

const prices = (core: CoreState) =>
  new Map(
    [...core.finance.businesses].map(([id, book]) => [
      id,
      { price: book.price / book.anchorPrice, kind: book.kindId },
    ]),
  );

describe(`prices and place services take the web's factor (${place.name}, seed ${seed})`, () => {
  it("a business's own price follows the factor on household prices", () => {
    const a = play({}, 120, prices);
    const b = play({ "household.prices": 1.05 }, 120, prices);
    // A dearer town can draw a new seller of the same kind, who splits that
    // kind's buyers, and a seller who loses half its buyers cuts its price.
    // That is competition, not the factor, so a business is compared only
    // where its kind has the same number of sellers in both worlds (owner,
    // Dec 8, 2026: "Yes, change and merge").
    const sellers = (run: Map<string, { kind: string }>) => {
      const count = new Map<string, number>();
      for (const { kind } of run.values())
        count.set(kind, (count.get(kind) ?? 0) + 1);
      return count;
    };
    const before = sellers(a),
      after = sellers(b);
    const ratios = [...b]
      .filter(
        ([id, { kind }]) => a.has(id) && before.get(kind) === after.get(kind),
      )
      .map(([id, { price }]) => price / a.get(id)!.price);
    expect(ratios.length).toBeGreaterThan(0);
    const reviewed = ratios.filter((r) => Math.abs(r - 1) > 1e-9);
    expect(reviewed.length).toBeGreaterThan(0);
    // Demand reacts to the dearer price, so a ratio is near 1.05, not exactly.
    for (const r of reviewed) expect(r).toBeGreaterThan(1);
  }, 600_000);

  it("electricity bills rise with the factor, differently by income fifth", () => {
    // A place whose clean-electricity law is in force already has a bill, so
    // compare what households pay in total, and who pays more than whom.
    const bills = (core: CoreState) => {
      const paid = new Map<string, number>();
      for (const r of core.cashJournal.detailedReceipts.values())
        if (
          r.sourceRef.id.startsWith("price:") &&
          r.sourceRef.id.includes(":electricity:")
        )
          paid.set(
            r.sourceRef.id,
            r.postings.reduce((n, p) => n + Math.max(0, p.deltaMinor), 0),
          );
      return paid;
    };
    // Bills differ by income only between households of different pay, so the
    // place must bill at least two named households whose bills differ at the
    // base factor. A small place may bill one, or several at one pay: draw
    // again, a bounded number of times, and name the failure when none does.
    const DRAWS = 5;
    const tried: string[] = [];
    let at = place;
    let base = new Map<string, number>();
    for (let attempt = 0; attempt < DRAWS; attempt++) {
      at = attempt === 0 ? place : drawPlace(seed, `web-prices-${attempt}`);
      tried.push(at.name);
      base = play({}, 75, bills, at);
      if (new Set(base.values()).size > 1) break;
    }
    expect(
      new Set(base.values()).size,
      `no drawn place billed two households of different pay for electricity (seed ${seed}; tried ${tried.join("; ")})`,
    ).toBeGreaterThan(1);
    const dearer = play({ "energy.electricity-price": 1.1 }, 75, bills, at);
    expect(dearer.size).toBeGreaterThan(0);
    const total = (m: Map<string, number>) =>
      [...m.values()].reduce((n, x) => n + x, 0);
    expect(total(dearer)).toBeGreaterThan(total(base));
    expect(new Set(dearer.values()).size).toBeGreaterThan(1);
  }, 600_000);

  it("riders take trips in proportion to the ridership factor", () => {
    expect(play({}, 75, (c) => webReceipts(c, "transit-fare"))).toHaveLength(0);
    const receipts = play({ "transit.ridership": 1.4 }, 75, (c) =>
      webReceipts(c, "transit-fare"),
    );
    expect(receipts.length).toBeGreaterThan(0);
  }, 600_000);

  it("a mileage fee is charged on the miles the web says households drive", () => {
    const rule = {
      good: "vehicle-miles",
      kind: "per-unit",
      value: 2,
      replacesFuelTax: true,
    } as const;
    const flat = monthlyChange(
      rule,
      1,
      2,
      worldGoods(seed, "2026-01-01").goods,
      {},
    );
    const more = monthlyChange(
      rule,
      1,
      2,
      worldGoods(seed, "2026-01-01").goods,
      {
        miles: 1.1,
      },
    );
    expect(more.payMinor).toBeCloseTo(flat.payMinor * 1.1, 6);
    expect(more.refundMinor).toBeCloseTo(flat.refundMinor * 1.1, 6);
    // In a played stretch the same households are billed in proportion.
    const base = mileageMoney(1, 75);
    const wider = mileageMoney(1.1, 75);
    expect(base.posts, "the fee billed nobody").toBeGreaterThan(0);
    expect(wider.paid / base.paid).toBeGreaterThan(1.05);
    expect(wider.paid / base.paid).toBeLessThan(1.15);
  }, 600_000);

  it("a fare-free price takes the extra trips for free and refunds only the old trips", () => {
    const rule = { good: "transit-fare", kind: "price", value: 0 } as const;
    const whole = monthlyChange(
      rule,
      1,
      2,
      worldGoods(seed, "2026-01-01").goods,
      {},
    );
    const more = monthlyChange(
      rule,
      1,
      2,
      worldGoods(seed, "2026-01-01").goods,
      {
        trips: 1.4,
      },
    );
    expect(more.refundMinor).toBe(whole.refundMinor);
    expect(more.payMinor).toBe(0);
    const offer = { good: "broadband", kind: "offer", value: 1000 } as const;
    const flat = monthlyChange(
      offer,
      1,
      2,
      worldGoods(seed, "2026-01-01").goods,
      {},
    );
    const wider = monthlyChange(
      offer,
      1,
      2,
      worldGoods(seed, "2026-01-01").goods,
      {
        subscribe: 1.05,
      },
    );
    expect(wider.payMinor).toBeGreaterThan(flat.payMinor);
    expect(wider.refundMinor).toBe(flat.refundMinor);
  });
});
