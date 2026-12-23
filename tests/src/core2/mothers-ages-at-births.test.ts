// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { RENEWAL_PARAMETERS } from "../../../src/core2/births-parameters";
import {
  ageOnDate,
  daysBetween,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { parameter as p } from "../../../src/core2/parameters";
import { buildPopulation } from "../../../src/core2/population";

// Every child at the opening had a mother of an age to have them, by the same last age births in
// play use, and brothers and sisters are nine months or more apart (the owner, Oct 24). Where a child
// has two mothers, one of them was of an age to.
const seed = process.env.MOTHERS_AGES_SEED ?? randomBytes(8).toString("hex");
const TOWNS = 6;
const PEOPLE = 1000;
const LAST_AGE = RENEWAL_PARAMETERS.renewalLastBirthAge!.value;

it(`gives every child a mother of an age to have them, in ${TOWNS} drawn towns, seed ${seed}`, () => {
  const wrong: string[] = [];
  const lines: string[] = [];
  let mothers = 0;
  for (let draw = 0; draw < TOWNS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "mothers-ages");
    const world = buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: gameStartDate(),
      minimumPeople: PEOPLE,
    });
    const women = new Map(
      world.people
        .filter((row) => row.looks?.gender === "female")
        .map((row) => [row.id, row.birthDate]),
    );
    const born = new Map(world.people.map((row) => [row.id, row.birthDate]));
    const mothersOf = new Map<string, string[]>();
    const childrenOf = new Map<string, string[]>();
    const add = (to: Map<string, string[]>, key: string, value: string) =>
      to.set(key, [...(to.get(key) ?? []), value]);
    for (const link of world.familyLinks ?? []) {
      if (link.kind !== "parent-child") continue;
      const [parent, child] = link.personIds;
      if (!women.has(parent)) continue;
      add(mothersOf, child, women.get(parent)!);
      add(childrenOf, parent, born.get(child)!);
    }
    const before = wrong.length;
    let oldest = 0;
    for (const [child, dates] of mothersOf) {
      const on = makeIsoDate(born.get(child)!);
      const age = Math.min(
        ...dates.map((date) => ageOnDate(makeIsoDate(date), on)),
      );
      oldest = Math.max(oldest, age);
      if (age >= LAST_AGE)
        wrong.push(
          `${place.name}: ${child}, born ${on}, to a mother of ${age}`,
        );
    }
    for (const [mother, dates] of childrenOf) {
      const days = [...dates].sort().map(makeIsoDate);
      days.slice(1).forEach((day, i) => {
        const apart = daysBetween(days[i]!, day);
        if (apart < p("siblingBirthGapDays"))
          wrong.push(
            `${place.name}: ${mother}'s children born ${days[i]} and ${day}, ${apart} days apart`,
          );
      });
    }
    mothers += childrenOf.size;
    lines.push(
      `  ${place.name} (${place.key}), world seed ${place.seed}: ${childrenOf.size} mothers, the oldest ${oldest} at a birth, ${wrong.length - before} wrong`,
    );
  }
  process.stdout.write(
    `MOTHERS' AGES AT BIRTHS, seed ${seed}: ${wrong.length} wrong of ${mothers} mothers' families\n${lines.join("\n")}\n`,
  );
  expect(mothers).toBeGreaterThan(0);
  expect(wrong).toEqual([]);
}, 300_000);
