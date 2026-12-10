/**
 * The counted women's expected births are their own yearly pull times the
 * web's factor for the place: the same town, built twice from one seed, is played
 * forty days with the factor held at 1 and then at one half. The factor on
 * the births is the only thing that differs, so the expectation roughly halves.
 * (The played year, with the web's own factors and month records, is in
 * births-counted-web.test.ts.)
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
// Loaded first, so its own import of the web's reads gets the mock below.
// births-counted reads `outcomeWebFactor` from modules/outcome-web-reads;
// modules/outcome-web only re-exports it, so a mock there never reached the
// births (every seed read the web's own factor where the test held 1).
import "../../../src/core2/births-counted";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import type * as OutcomeWebReads from "../../../src/core2/modules/outcome-web-reads";
import type * as OutcomeWebReach from "../../../src/core2/outcome-web-reach";
import { RENEWAL_MODULE_ID } from "../../../src/core2/modules/renewal";
import { coreAPI } from "../../../src/core2/state";
import { drawPlace } from "../../../scripts/core2-year/place";

const held = vi.hoisted(() => ({ factor: 1 }));
vi.mock("../../../src/core2/modules/outcome-web-reads", async (original) => ({
  ...(await original<OutcomeWebReads>()),
  outcomeWebFactor: () => held.factor,
}));
// Each woman's own factor (her age's share of the web's links) is held too.
vi.mock("../../../src/core2/outcome-web-reach", async (original) => ({
  ...(await original<OutcomeWebReach>()),
  webFactorFor: () => held.factor,
}));

const seed = process.env.WEB_BIRTHS_SEED || randomBytes(8).toString("hex");
const place = drawPlace(seed, "web-births-factor");

interface Counts {
  placeId: string;
  month: string;
  webBirths: number;
  webRecordId: string | null;
  expected: { births: number };
}

function firstMonth(factor: number): Counts {
  held.factor = factor;
  const opening = gameStartDate();
  const world = buildBenchWorld(seed, opening, {
    twoLevel: true,
    placeKey: place.key,
  });
  advanceCore(world.core, addDays(makeIsoDate(opening), 40));
  const rows = coreAPI(world.core)
    .moduleState(RENEWAL_MODULE_ID)
    .table("counts")
    .rows() as unknown as Counts[];
  const row = rows.find((entry) => entry.webRecordId);
  expect(row, "a counts row that read the web").toBeTruthy();
  return row!;
}

describe(`counted births take the web's factor (${place.name}, seed ${seed})`, () => {
  it("expects births in proportion to the factor", () => {
    const whole = firstMonth(1);
    const half = firstMonth(0.5);
    expect(half.placeId).toBe(whole.placeId);
    expect(whole.webBirths).toBe(1);
    expect(half.webBirths).toBe(0.5);
    // The monthly share of a yearly rate is slightly concave, so half the rate
    // is a little under half the expectation.
    const ratio = half.expected.births / whole.expected.births;
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThanOrEqual(0.5);
  }, 900_000);
});
