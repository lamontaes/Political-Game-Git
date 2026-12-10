/**
 * Conditions begin from causes (owner, Dec 7, 2026: no real figures in play).
 * The onset strengths in data/research/health/chronic-condition-pack-2026.json
 * were fitted once so a world of ordinary people lands near the published
 * shares below; the published shares live only here, as a band check, and
 * the play code never reads them. A person holds a condition when their own
 * pull reaches their own line, so the checks also show the relationships:
 * poorer households and less conscientious people begin the conditions their
 * causes drive sooner.
 */
import { describe, expect, it } from "vitest";
import {
  CONDITION_PACK,
  conditionShare,
  conditionsHeld,
  incomeFifthsBelowMiddle,
  type ConditionCauses,
} from "../../../src/core2/condition-pack";
import { parameter } from "../../../src/core2/parameters";
import { DEFAULT_HEALTH_DATA } from "../../../src/core2/modules/health";

/** The published share holding each condition at an age band's middle (percent). */
const PUBLISHED: Record<string, readonly [number, number][]> = {
  // NCHS Data Brief 557 (NHIS 2024) and the pack's estimated younger bands.
  "heart-disease": [
    [31.5, 1.0],
    [55, 5.9],
    [78, 18.7],
  ],
  cancer: [
    [31.5, 2.0],
    [55, 10.3],
    [78, 26.9],
  ],
  // NCHS Data Brief 529 (NHIS 2023), by age group.
  copd: [
    [21.5, 0.4],
    [35, 1.4],
    [50, 2.9],
    [60, 7.4],
    [70, 8.9],
    [83, 10.5],
  ],
  stroke: [
    [31.5, 0.6],
    [55, 3.0],
    [78, 7.7],
  ],
  // CDC National Diabetes Statistics Report 2017.
  diabetes: [
    [31.5, 4.0],
    [55, 17.0],
    [78, 25.0],
  ],
  // SAMHSA NSDUH 2023, past-year substance use disorder.
  "substance-use-disorder": [
    [15, 8.5],
    [22, 27.1],
    [58.5, 16.6],
  ],
  // NCHS births 2022 (before 28 weeks), and Fraser et al. 2021 (England).
  "born-very-early": [[0.5, 0.6]],
  "life-limiting-childhood": [[9, 0.3]],
};

/** The people engine's conscientiousness levels, spread about as it draws them (standard deviation 1.095). */
const LEVELS = Array.from({ length: 25 }, (_, i) => -3 + i * 0.25);
const LEVEL_WEIGHTS = (() => {
  const raw = LEVELS.map((l) => Math.exp(-(l * l) / (2 * 1.095 * 1.095)));
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((w) => w / total);
})();
const FIFTHS = Array.from({ length: 11 }, (_, i) => -2.5 + i * 0.5);

function slopeOf(key: string): number {
  const row = DEFAULT_HEALTH_DATA.behaviorConditions.find((c) => c.key === key);
  return row ? parameter(row.logOddsPerLevelParameter) : 0;
}

/** The share of a world of ordinary people of this age holding the condition. */
function worldShare(condition: (typeof CONDITION_PACK)[number], age: number) {
  const slope = slopeOf(condition.key);
  let total = 0;
  for (const fifth of FIFTHS)
    for (const [i, level] of LEVELS.entries())
      total +=
        (LEVEL_WEIGHTS[i]! *
          conditionShare(
            condition,
            age,
            { incomeFifthsBelowMiddle: fifth, conscientiousness: level },
            slope,
          )) /
        FIFTHS.length;
  return total;
}

describe("conditions begin from causes", () => {
  it("land a world of ordinary people near each published share (band check: within 35 percent)", () => {
    for (const condition of CONDITION_PACK) {
      const rows = PUBLISHED[condition.key];
      expect(rows, condition.key).toBeDefined();
      for (const [age, percent] of rows!) {
        const share = worldShare(condition, age);
        expect(
          Math.abs(Math.log(share / (percent / 100))),
          `${condition.key} at ${age}: ${(share * 100).toFixed(2)}% against ${percent}%`,
        ).toBeLessThan(Math.log(1.35));
      }
    }
  });

  it("begin sooner for poorer households and, where behavior drives them, for the less conscientious", () => {
    const at = (fifth: number, level: number): ConditionCauses => ({
      incomeFifthsBelowMiddle: fifth,
      conscientiousness: level,
    });
    for (const condition of CONDITION_PACK) {
      const slope = slopeOf(condition.key);
      const age = condition.infant ? 0.5 : condition.childhood ? 9 : 55;
      const poor = conditionShare(condition, age, at(2, 0), slope);
      const rich = conditionShare(condition, age, at(-2, 0), slope);
      if (condition.onset.logPerIncomeFifth.value > 0)
        expect(poor, condition.key).toBeGreaterThan(rich);
      else expect(poor, condition.key).toBe(rich);
      if (slope < 0)
        expect(
          conditionShare(condition, age, at(0, -1), slope),
          condition.key,
        ).toBeGreaterThan(conditionShare(condition, age, at(0, 1), slope));
    }
  });

  it("hold a person's conditions by their own line: the same person, age and causes give the same answer, and more pull never takes one away", () => {
    const slopes = new Map(
      DEFAULT_HEALTH_DATA.behaviorConditions.map((c) => [
        c.key,
        parameter(c.logOddsPerLevelParameter),
      ]),
    );
    let held = 0;
    for (let i = 0; i < 2000; i += 1) {
      const id = `person:${i}`;
      const middle = conditionsHeld("seed", id, 70, at(0, 0), slopes);
      expect(conditionsHeld("seed", id, 70, at(0, 0), slopes)).toEqual(middle);
      const poorer = conditionsHeld("seed", id, 70, at(2.5, -2), slopes).map(
        (c) => c.key,
      );
      for (const c of middle)
        if (c.key !== "substance-use-disorder")
          expect(poorer, `${id} ${c.key}`).toContain(c.key);
      held += middle.length;
      for (const c of middle) {
        expect(c.past).toBeGreaterThanOrEqual(0);
        expect(c.past).toBeLessThanOrEqual(1);
      }
    }
    expect(held).toBeGreaterThan(0);
    function at(fifth: number, level: number): ConditionCauses {
      return { incomeFifthsBelowMiddle: fifth, conscientiousness: level };
    }
  });

  it("place a household's income among the world's as fifths below the middle", () => {
    const incomes = [10, 20, 30, 40, 50];
    expect(incomeFifthsBelowMiddle(null, incomes)).toBe(0);
    expect(incomeFifthsBelowMiddle(30, incomes)).toBeCloseTo(0, 12);
    expect(incomeFifthsBelowMiddle(10, incomes)).toBeCloseTo(2, 12);
    expect(incomeFifthsBelowMiddle(50, incomes)).toBeCloseTo(-2, 12);
    expect(incomeFifthsBelowMiddle(5, incomes)).toBeCloseTo(2.5, 12);
  });
});

describe("teens' cannabis use begins from causes", () => {
  it("lands a world's 12- to 17-year-olds near the survey's past-month share and climbs with age (band check: NSDUH 2023, 6.0 percent, within 25 percent)", () => {
    const strength = parameter("healthYouthCannabisMonthlyStrength");
    const perYear = parameter("healthYouthCannabisLogPerYearOfAge");
    const slope = parameter(
      DEFAULT_HEALTH_DATA.youthCannabis.logOddsPerLevelParameter,
    );
    const byAge = [12, 13, 14, 15, 16, 17].map((age) => {
      const pull = strength * Math.exp(perYear * (age - 12));
      return LEVELS.reduce(
        (sum, level, i) =>
          sum +
          LEVEL_WEIGHTS[i]! * (1 - Math.exp(-pull * Math.exp(slope * level))),
        0,
      );
    });
    const mean = byAge.reduce((a, b) => a + b, 0) / byAge.length;
    expect(Math.abs(Math.log(mean / 0.0601)), `${mean}`).toBeLessThan(
      Math.log(1.25),
    );
    for (let i = 1; i < byAge.length; i += 1)
      expect(byAge[i]!).toBeGreaterThan(byAge[i - 1]!);
  });
});
