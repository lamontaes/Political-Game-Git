/**
 * Military service before the start (gap sheet, Nov 12, 2026, row 4): every
 * adult opened in a played world drawn from all 56 served or not by the
 * world's own pull to enlist in the year they came of age (its century's
 * unemployment that year) against their own seeded line. A veteran's past
 * holds the day they enlisted and the day they were discharged, both before
 * the start and on their life, and their first civilian job starts after it.
 * The town's count of veterans is printed beside the count the world's pulls
 * give for the same people, and a cohort that came of age in one of the
 * century's hardest years enlists more than one that came of age in its
 * easiest.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { openWholePast } from "../../../src/core2/modules/people";
import { lifeOf } from "../../../src/core2/person-life";
import {
  PAST_DISCHARGED,
  PAST_ENLISTED,
} from "../../../src/core2/past-military";
import {
  PAST_WORK_SPELL,
  enlistmentPull,
  serviceOf,
  worldEnlistmentPull,
  worldVeteranShare,
} from "../../../src/core2/past-work";
import {
  centuryMonths,
  MACRO_PARAMETERS,
} from "../../../src/core2/macro-model";
import { parameter } from "../../../src/core2/parameters";
import { preStartHistory } from "../../../src/core2/pre-start";
import type { PersonId } from "../../../src/core2/types";

const seed = process.env.LIFE_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(seed, "past-military");
const where = `${place.name} (${place.key}), seed ${seed}`;

it(`a past holds military service at the world's own pull to enlist, in ${where}`, () => {
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const town = core.people.get(core.playerId as PersonId)!.placeId;
  const adults = [...core.people.values()]
    .filter(
      (p) =>
        p.alive &&
        p.placeId === town &&
        ageOnDate(makeIsoDate(p.birthDate), makeIsoDate(core.startedAt)) >= 18,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  expect(adults.length, where).toBeGreaterThan(9);
  for (const person of adults) openWholePast(core, person.id);
  let served = 0;
  let expected = 0;
  let variance = 0;
  for (const person of adults) {
    const share = worldVeteranShare(
      core,
      String(person.looks?.gender),
      person.birthDate,
    );
    expected += share;
    variance += share * (1 - share);
    const [enlisted] = preStartHistory(core, {
      kind: PAST_ENLISTED,
      personId: person.id,
    });
    const [discharged] = preStartHistory(core, {
      kind: PAST_DISCHARGED,
      personId: person.id,
    });
    // The people engine wrote the service the rule gives, and no other.
    expect(Boolean(enlisted), `${person.id} served, ${where}`).toBe(
      Boolean(serviceOf(core, person)),
    );
    if (!enlisted) {
      expect(discharged, person.id).toBeUndefined();
      continue;
    }
    served += 1;
    expect(discharged, `${enlisted.id} has its discharge`).toBeTruthy();
    expect(discharged!.date < core.startedAt, discharged!.id).toBe(true);
    expect(enlisted.date <= discharged!.date, enlisted.id).toBe(true);
    const life = lifeOf(core, person.id);
    for (const row of [enlisted, discharged!])
      expect(
        life.some((event) => event.id === row.id && event.life === "service"),
        `${row.id} is told in their life`,
      ).toBe(true);
    // The first civilian job comes after the discharge (the same year or
    // later: a day before the world's window is told on the birthday).
    const first = preStartHistory(core, {
      kind: PAST_WORK_SPELL,
      personId: person.id,
    }).find((row) => row.facts.how === "first-job");
    if (first)
      expect(
        String(first.facts.startedAt).slice(0, 4) >=
          discharged!.date.slice(0, 4),
        `${first.id} begins after ${discharged!.id}`,
      ).toBe(true);
  }
  process.stdout.write(
    `military service in ${where}: ${served} of ${adults.length} adults served, against ${expected.toFixed(1)} by the world's pull to enlist in the year each came of age.\n`,
  );
  expect(
    Math.abs(served - expected),
    `veterans against the world's pulls, ${where}`,
  ).toBeLessThanOrEqual(3 * Math.sqrt(variance) + 1);
}, 1_800_000);

it(`a cohort that came of age in a hard year of the world's century enlists more, seed ${seed}`, () => {
  const world = { seed, startedAt: gameStartDate() };
  const p = (name: string) => MACRO_PARAMETERS[name]?.value ?? parameter(name);
  // The century's whole years, by their mean unemployment.
  const byYear = new Map<number, number[]>();
  for (const month of centuryMonths(world.startedAt, world.seed, p)) {
    const year = Number(month.month.slice(0, 4));
    byYear.set(year, [...(byYear.get(year) ?? []), month.unemploymentPct]);
  }
  const lastYear = Number(world.startedAt.slice(0, 4)) - 3;
  const years = [...byYear]
    .filter(([year, months]) => months.length === 12 && year <= lastYear)
    .map(([year, months]) => ({
      year,
      unemployment: months.reduce((a, b) => a + b, 0) / months.length,
    }))
    .sort((a, b) => a.unemployment - b.unemployment);
  const easy = years[0]!;
  const hard = years.at(-1)!;
  expect(hard.unemployment, `seed ${seed}`).toBeGreaterThan(easy.unemployment);
  for (const sex of ["male", "female"] as const) {
    const easyPull = worldEnlistmentPull(world, sex, born(easy.year));
    const hardPull = worldEnlistmentPull(world, sex, born(hard.year));
    expect(
      hardPull,
      `${sex}: ${hard.year} at ${hard.unemployment.toFixed(2)}% against ${easy.year} at ${easy.unemployment.toFixed(2)}%, seed ${seed}`,
    ).toBeGreaterThan(easyPull);
    expect(worldVeteranShare(world, sex, born(hard.year))).toBeGreaterThan(
      worldVeteranShare(world, sex, born(easy.year)),
    );
    // The same rule for any world: the pull rises with unemployment.
    expect(enlistmentPull(sex, 8, 5)).toBeGreaterThan(
      enlistmentPull(sex, 5, 5),
    );
  }
  // Nobody of age only in the last year before the start served.
  const young = `${Number(world.startedAt.slice(0, 4)) - 18}-${world.startedAt.slice(5)}`;
  expect(worldEnlistmentPull(world, "male", young)).toBe(0);
  // Men's pull is the stronger, as the past's strengths set it.
  expect(worldEnlistmentPull(world, "male", born(hard.year))).toBeGreaterThan(
    worldEnlistmentPull(world, "female", born(hard.year)),
  );
});

/** Born mid-year eighteen years before, so the coming-of-age birthday falls inside the year. */
function born(year: number): string {
  return `${year - 18}-06-15`;
}
