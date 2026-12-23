// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  daysBetween,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { openWholePast } from "../../../src/core2/modules/people";
import { P } from "../../../src/core2/parameters";
import { PAST_PARTNERSHIP_ENDED } from "../../../src/core2/past-partners";
import { buildPopulation } from "../../../src/core2/population";
import { preStartHistory } from "../../../src/core2/pre-start";
import { spacedSiblingBirths } from "../../../src/core2/sibling-births";
import { coreAPI } from "../../../src/core2/state";
import {
  ADULT,
  birthDateIn,
  familiesOf,
  judged,
} from "../../support/parents-near";

// A child's two parents were both adults the day the child was born, or near in age
// (tests/support/parents-near.ts), and nobody is on record as married before 18 (the CTO, Dec 22).
// The year of play is in parents-near-in-play.test.ts.
const seed = process.env.PARENTS_NEAR_SEED ?? randomBytes(8).toString("hex");
const TOWNS = 6;
const PEOPLE = 1000;

/** A town drawn for a played world. */
function yearTown(draw: number) {
  setBookkeeping(false);
  const place = drawPlace(`${seed}:year:${draw}`, "parents-near");
  const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  return {
    core,
    town: core.people.get(playerId!)!.placeId,
    where: `${place.name} (${place.key}), seed ${seed}, world seed ${place.seed}`,
  };
}

describe(`a child's two parents, seed ${seed}`, () => {
  it(`were both adults or near in age, in ${TOWNS} drawn towns at the opening`, () => {
    let couples = 0;
    let teens = 0;
    let wrongCouples = 0;
    const wrong: string[] = [];
    const lines: string[] = [];
    for (let draw = 0; draw < TOWNS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "parents-near");
      const world = buildPopulation({
        seed: place.seed,
        placeKey: place.key,
        startedAt: gameStartDate(),
        minimumPeople: PEOPLE,
      });
      const birthDates = new Map(
        [...world.people, ...(world.husks ?? [])].map((row) => [
          row.id,
          row.birthDate,
        ]),
      );
      const found = judged(
        familiesOf(world.people, (id) => birthDates.get(id)),
      );
      couples += found.couples;
      teens += found.teens;
      wrongCouples += found.wrongCouples.size;
      wrong.push(...found.wrong.map((line) => `${place.name}: ${line}`));
      lines.push(
        `${place.name} (${place.key}), world seed ${place.seed}: ${found.wrongCouples.size} of ${found.couples} couples`,
      );
    }
    process.stdout.write(
      `PARENTS NEAR IN AGE, at the opening, seed ${seed}: ${wrongCouples} of ${couples} couples break the rule; ${teens} had a child with one under ${ADULT}\n  ${lines.join("\n  ")}\n`,
    );
    // The case the rule is about has to be there.
    expect(teens, `seed ${seed}: parents under ${ADULT}`).toBeGreaterThan(0);
    expect(wrong.slice(0, 10), `seed ${seed}: ${wrongCouples} couples`).toEqual(
      [],
    );
  }, 600_000);

  it("had nobody on record as married before 18, those who were parents that young included", () => {
    const early: string[] = [];
    const lines: string[] = [];
    let youngParents = 0;
    // Towns are drawn until one has a past partner someone had a child with that young.
    for (let draw = 1; draw <= 8 && !youngParents; draw += 1) {
      const { core, town, where } = yearTown(draw);
      const birthDateOf = birthDateIn(core);
      const tooYoung = (ids: readonly string[], date: string) =>
        ids.some((id) => ageOnDate(birthDateOf(id)!, date) < ADULT);
      const families = familiesOf(core.people.values(), birthDateOf);
      let marriages = 0;
      for (const person of [...core.people.values()]) {
        if (!person.alive || person.placeId !== town) continue;
        if (ageOnDate(person.birthDate, core.date) < ADULT) continue;
        openWholePast(core, person.id);
        for (const row of preStartHistory(core, {
          kind: PAST_PARTNERSHIP_ENDED,
          personId: person.id,
        })) {
          const pair = [person.id, row.facts.partnerId].flatMap((id) =>
            typeof id === "string" && birthDateOf(id) ? [id] : [],
          );
          if (
            pair.length === 2 &&
            families.some(
              ({ born, parents }) =>
                parents.every(({ id }) => pair.includes(id)) &&
                tooYoung(pair, born),
            )
          )
            youngParents += 1;
          if (row.facts.union !== "married") continue;
          marriages += 1;
          if (tooYoung(pair, String(row.facts.startedAt)))
            early.push(`${where}: ${row.id}, ${String(row.facts.startedAt)}`);
        }
        for (const row of preStartHistory(core, {
          kind: "family.partnered",
          personId: person.id,
        })) {
          marriages += 1;
          if (tooYoung(row.personIds, row.date))
            early.push(`${where}: ${row.id}, home together ${row.date}`);
        }
      }
      lines.push(`${where}: ${marriages} marriages and homes set up`);
    }
    process.stdout.write(
      `MARRIED BEFORE ${ADULT}: ${early.length}; ${youngParents} past partners had a child that young\n  ${lines.join("\n  ")}\n`,
    );
    expect(youngParents, `seed ${seed}: such parents`).toBeGreaterThan(0);
    expect(early, `seed ${seed}`).toEqual([]);
  }, 600_000);

  it("fits the parents and children of a player who chooses another birthday", () => {
    const place = drawPlace(`${seed}:birthday`, "parents-near");
    const where = `${place.name} (${place.key}), seed ${seed}, world seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const birthDateOf = birthDateIn(core);
    const today = makeIsoDate(core.date);
    const played = core.playerId;
    let tried = 0;
    // The first and the last birthday of the same age, for each grown person here.
    for (const person of [...core.people.values()]) {
      const age = ageOnDate(person.birthDate, today);
      if (!person.alive || age < ADULT || !person.pastFacts?.length) continue;
      core.playerId = person.id;
      const [year, ...rest] = today.split("-");
      for (const birthDate of [
        addDays(makeIsoDate([Number(year) - age - 1, ...rest].join("-")), 1),
        makeIsoDate([Number(year) - age, ...rest].join("-")),
      ]) {
        coreAPI(core).chooseIdentityV1(person.id, {
          givenName: person.givenName,
          familyName: person.familyName,
          birthDate,
          looks: person.looks ?? {},
        });
        tried += 1;
      }
    }
    core.playerId = played;
    expect(tried, where).toBeGreaterThan(0);
    expect(
      judged(familiesOf(core.people.values(), birthDateOf)).wrong,
      where,
    ).toEqual([]);
  }, 600_000);
});

describe("births laid out for given parents", () => {
  const on = "2025-01-20";
  const gap = P.siblingBirthGapDays;

  it("moves no child before the day their parents could have had one", () => {
    // Two born days apart: the older would move back past the first day.
    const earliest = "2010-06-01";
    const births = spacedSiblingBirths(
      on,
      ["2010-06-05", "2010-06-20", "2010-07-04"],
      [earliest, earliest, earliest],
    ).sort();
    expect(births[0]! >= earliest).toBe(true);
    for (let i = 1; i < births.length; i += 1)
      expect(daysBetween(births[i - 1]!, births[i]!)).toBeGreaterThanOrEqual(
        gap,
      );
  });

  it("lays a family out again when the days left between are too short", () => {
    // Three births in the 600 days there are: the middle of the three can't stay in the middle.
    const earliest = addDays(makeIsoDate(on), -600);
    const births = spacedSiblingBirths(
      on,
      [
        addDays(makeIsoDate(on), -430),
        addDays(makeIsoDate(on), -300),
        addDays(makeIsoDate(on), -150),
      ],
      [earliest, earliest, earliest],
    ).sort();
    expect(births[0]! >= earliest && births[2]! <= on).toBe(true);
    for (let i = 1; i < births.length; i += 1)
      expect(daysBetween(births[i - 1]!, births[i]!)).toBeGreaterThanOrEqual(
        gap,
      );
  });
});
