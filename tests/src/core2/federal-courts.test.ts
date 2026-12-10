/**
 * The federal courts as a flow and a stock (Nation, Nov 8): the nation's own
 * offending brings federal cases, the case engine sentences them in each
 * statute's range, and the stock rests where that flow does. The Bureau of
 * Prisons' stock by offense is a check here, never a value the game reads:
 * the world's whole federal stock sits within a sixth of the Bureau's total
 * and each group within half to double its own, and the Commission's yearly
 * admissions by group are what the world's opening admits. Once Congress's
 * reduce-mandatory-minimums law is in force, the people
 * sentenced under it serve shorter sentences and the drug stock falls. The
 * law is entered by hand (edge case): a bill's route to it is the
 * legislature's. Played in a place drawn from all 56 on a seed nobody chose.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { enactLaw } from "../../../src/core2/modules/laws";
import {
  federalCourtsFor,
  REDUCE_MANDATORY_MINIMUMS,
} from "../../../src/core2/modules/federal-courts";
import { coreAPI } from "../../../src/core2/state";
import bop from "../../../data/research/justice/bop-federal-offenses-2026.json";
import ussc from "../../../data/research/justice/ussc-federal-sentencing-fy2025.json";
import groups from "../../../src/core2/data/justice/federal-groups.json";

/** The Bureau's stock for a group's offense categories (a check, not read by the game). */
const bopStock = (group: string) =>
  (groups as Record<string, { bop: string[] }>)[group]!.bop.reduce(
    (n, id) => n + (bop.offenses.find((o) => o.id === id)?.inmates ?? 0),
    0,
  );
/** The Commission's fiscal 2025 prison admissions for a group (immigration less time served). */
const usscAdmitted = (group: string) =>
  (groups as Record<string, { ussc: string[] }>)[group]!.ussc.reduce(
    (n, id) => n + (ussc.offenses.find((o) => o.id === id)?.imprisoned ?? 0),
    0,
  ) - (group === "Immigration" ? 14528 : 0);
const GROUPS = [
  "Drug",
  "Weapons",
  "Immigration",
  "SexOffenses",
  "Fraud",
  "Robbery",
] as const;

const seed = process.env.NATION_SEED ?? randomBytes(8).toString("hex");

it("the federal stock rests where the world's own cases put it, and the reduce law shortens it", () => {
  const place = drawPlace(seed, "federal-courts");
  const world = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(world.core);
  let day = makeIsoDate(world.core.date);
  const advance = (days: number) => {
    const end = addDays(day, days);
    while (day < end) {
      day = addDays(day, 1);
      advanceCore(world.core, day);
    }
  };
  advance(60);
  const where = `${place.name}, seed ${seed}`;
  const drug0 = federalCourtsFor(api, "Drug");
  expect(drug0, `${where}: federal courts row`).toBeDefined();
  let stock = 0,
    published = 0;
  for (const group of GROUPS) {
    const row = federalCourtsFor(api, group);
    expect(row?.stock, `${where}: ${group}`).toBeGreaterThan(0);
    const ratio = row!.stock / bopStock(group);
    expect(
      ratio,
      `${where}: ${group} stock against the Bureau's`,
    ).toBeGreaterThan(0.5);
    expect(ratio, `${where}: ${group} stock against the Bureau's`).toBeLessThan(
      2,
    );
    const yearly = row!.admitted * 12;
    expect(
      Math.abs(yearly / usscAdmitted(group) - 1),
      `${where}: ${group} admissions against the Commission's`,
    ).toBeLessThan(0.1);
    stock += row!.stock;
    published += bopStock(group);
  }
  expect(
    Math.abs(stock / published - 1),
    `${where}: the whole stock`,
  ).toBeLessThan(1 / 6);
  expect(drug0!.sentenceFactor).toBe(1);
  // Congress enacts the reduction; it takes effect at once.
  enactLaw(api, {
    jurisdiction: "US",
    level: "federal",
    series: REDUCE_MANDATORY_MINIMUMS,
    value: 1,
    effectiveDate: day,
    measureId: "nation-test",
    citation: "Entered by hand to prove the reader (edge case).",
  });
  advance(750);
  const drug1 = federalCourtsFor(api, "Drug")!;
  expect(drug1.sentenceFactor, `${where}: ${drug1.id}`).toBeLessThan(1);
  expect(drug1.lawIds.length).toBe(1);
  expect(drug1.newStock).toBeGreaterThan(0);
  expect(drug1.stock, `${where}: the drug stock falls`).toBeLessThan(
    drug0!.stock,
  );
  process.stdout.write(
    `nation proof: federal courts: ${where}; drug stock ${Math.round(drug0!.stock)} to ${Math.round(drug1.stock)}, factor ${drug1.sentenceFactor.toFixed(3)}, law ${drug1.lawIds[0]}, row ${drug1.id}\n`,
  );
}, 1800000);
