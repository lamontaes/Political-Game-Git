/**
 * Politics → Issues labels each tax by who sets it
 * (pool item play-stop-06-texas-shows-local-income-tax). A card's figure is
 * the law in force at each level (an income tax lists the federal and the state
 * rate apart, never their sum), so its name says no level; each level's row names the
 * government whose seats set it, and a stand-in from another series (a
 * state's average local sales tax) says what it is. In a town whose state
 * opened its world with no income tax (the century's, not a real state's), no
 * state income tax is shown above zero. Played in the world the player gets
 * (`buildBenchWorld`, two-level) in places drawn from all 56.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { buildBenchWorld } from "../../../src/bench/world";
import { governmentView } from "../../../src/bench/government";
import { policyNames } from "../../../src/bench/words";
import "../../../src/core2/electorate-century";
import { openingAmountRows } from "../../../src/core2/laws-starting";

const START = "2025-01-20";

/** A world's state opened with no income tax of its own. */
const noStateIncomeTax = (worldSeed: string, stateKey: string) =>
  !openingAmountRows(worldSeed, stateKey, START).some(
    (r) =>
      r.series === "income-tax" && r.level === "state" && (r.value ?? 0) > 0,
  );

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

function issuesIn(untaxedState = false) {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < 400; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "issues-tax-levels");
    if (untaxedState && !noStateIncomeTax(place.seed, place.state)) {
      passed.push(place.state);
      continue;
    }
    const { core, playerId } = buildBenchWorld(place.seed, START, {
      twoLevel: true,
      placeKey: place.key,
    });
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    return { view: governmentView(core, playerId!), where, passed };
  }
  throw new Error(`no place in an untaxed state drawn from seed ${seed}`);
}

it(`each tax on Issues names who sets it, seed ${seed}`, () => {
  const { view, where } = issuesIn();
  const names = policyNames();
  for (const law of view.law) {
    // An amount is every level's law together: its name claims no level. A
    // policy question's name may be about local power ("Local minimum wage
    // authority"), a state's law.
    if (!law.yesNo)
      expect(
        names[law.series] ?? law.series,
        `${where}: ${law.series}`,
      ).not.toMatch(/^Local\b/);
    for (const level of law.levels.filter((l) => l.row)) {
      const standIn = level.row!.series !== law.series;
      // A level's own law names its government; a stand-in names its series.
      if (!standIn)
        expect(
          level.government,
          `${where}: ${law.series} ${level.level}`,
        ).toBeTruthy();
    }
  }
  const income = view.law.find((l) => l.series === "income-tax")!;
  // The screen lists each level's own rate; the sum is never shown as one.
  expect(income.additive, where).toBe(true);
  process.stdout.write(
    `issues tax levels: ${where}: ${names["income-tax"]} ${income.value}; ${income.levels
      .filter((l) => l.row)
      .map((l) => `${l.level} ${l.government ?? l.row!.series} ${l.row!.value}`)
      .join(", ")}\n`,
  );
}, 600_000);

it(`a town in a state with no income tax shows none for the state, seed ${seed}`, () => {
  const { view, where } = issuesIn(true);
  const income = view.law.find((l) => l.series === "income-tax")!;
  const state = income.levels.find((l) => l.level === "state");
  expect((state?.row?.value ?? 0) > 0, where).toBe(false);
  const federal = income.levels.find((l) => l.level === "federal")!;
  // The figure is each level's own rate added, and the nation's is named.
  const sum = income.levels.reduce((a, l) => a + (l.row?.value ?? 0), 0);
  expect(income.value, where).toBeCloseTo(sum, 6);
  expect(federal.row!.value, where).toBeGreaterThan(0);
  expect(federal.government, where).toBeTruthy();
  if (state?.row) expect(state.government, where).toBeTruthy();
  process.stdout.write(
    `issues tax levels: ${where}: income tax ${income.value} = ${income.levels
      .filter((l) => l.row)
      .map((l) => `${l.government} ${l.row!.value}`)
      .join(" + ")}\n`,
  );
}, 600_000);
