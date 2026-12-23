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
import { countedPersonOf } from "../../../src/core2/counted-actor";
import { advanceCore } from "../../../src/core2/life";
import { openWholePast } from "../../../src/core2/modules/people";
import { P } from "../../../src/core2/parameters";
import { PAST_PARTNERSHIP_ENDED } from "../../../src/core2/past-partners";
import { buildPopulation } from "../../../src/core2/population";
import { preStartHistory } from "../../../src/core2/pre-start";
import { spacedSiblingBirths } from "../../../src/core2/sibling-births";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

// Two people can be a child's parents only if each was an adult the day the child was born, or the
// two were near in age: where either was under 18, no more than two years apart. And nobody is on
// record as married before 18 (the CTO, Dec 22). The ages here are worked out from the birthdays
// alone, never by the game's own rule (src/core2/parent-ages.ts).
const seed = process.env.PARENTS_NEAR_SEED ?? randomBytes(8).toString("hex");
const ADULT = 18;
const YOUNGEST = 15;
const YEARS_APART = 2;
const TOWNS = 6;
const PEOPLE = 1000;

interface Family {
  child: string;
  born: string;
  parents: { id: string; birthDate: string }[];
}

const FAMILY_PARENTS = ["family:parent", "family:other-parent"];
type Recorded = {
  id: string;
  birthDate: string;
  pastFacts?: readonly {
    kind: string;
    facts?: Readonly<Record<string, unknown>>;
  }[];
};

/** Each child with both parents on record. */
function familiesOf(
  people: Iterable<Recorded>,
  birthDateOf: (id: string) => string | undefined,
): Family[] {
  const out: Family[] = [];
  for (const child of people) {
    const ids = new Set(
      (child.pastFacts ?? []).flatMap((fact) =>
        FAMILY_PARENTS.includes(fact.kind)
          ? [String(fact.facts?.otherPersonId)]
          : [],
      ),
    );
    if (ids.size < 2) continue;
    out.push({
      child: child.id,
      born: child.birthDate,
      parents: [...ids].map((id) => {
        const birthDate = birthDateOf(id);
        if (!birthDate) throw new Error(`${id}: a parent with no birthday`);
        return { id, birthDate };
      }),
    });
  }
  return out;
}

/** The couples among these families, and the families whose parents can't have been. */
function judged(families: readonly Family[]) {
  const couples = new Set<string>();
  const teens = new Set<string>();
  const wrong: string[] = [];
  const wrongCouples = new Set<string>();
  for (const { child, born, parents } of families) {
    const [older, younger] = [...parents].sort((a, b) =>
      a.birthDate.localeCompare(b.birthDate),
    ) as [Family["parents"][0], Family["parents"][0]];
    const couple = `${older.id}|${younger.id}`;
    couples.add(couple);
    const ages = [older, younger].map((row) => ageOnDate(row.birthDate, born));
    if (ages[1]! < ADULT) teens.add(couple);
    const [year, ...rest] = older.birthDate.split("-");
    const twoLater = [Number(year) + YEARS_APART, ...rest].join("-");
    const near =
      younger.birthDate <= twoLater ||
      // A February 29 birthday comes on March 1.
      daysBetween(
        makeIsoDate(older.birthDate),
        makeIsoDate(younger.birthDate),
      ) <=
        YEARS_APART * 365;
    if (ages[1]! < YOUNGEST || (ages[1]! < ADULT && !near)) {
      wrongCouples.add(couple);
      wrong.push(
        `${child}, born ${born}: ${older.id} was ${ages[0]} and ${younger.id} was ${ages[1]}`,
      );
    }
  }
  return { couples: couples.size, teens: teens.size, wrong, wrongCouples };
}

/** A birthday on record: a full person's, a relative's or a counted resident's. */
const birthDateIn = (core: CoreState) => (id: string) =>
  core.people.get(id)?.birthDate ??
  core.husks.get(id)?.birthDate ??
  countedPersonOf(core, id as PersonId)?.birthDate;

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

  it.each([1, 2, 3])(
    "stay so after a year of play (town %i)",
    (draw) => {
      const { core, where } = yearTown(draw);
      const birthDateOf = birthDateIn(core);
      const births = new Map<string, Family>();
      const end = addDays(makeIsoDate(core.date), 365);
      // Read each week, before a parent moves away or dies.
      while (core.date < end) {
        const week = addDays(makeIsoDate(core.date), 7);
        advanceCore(core, week < end ? week : end);
        for (const row of coreAPI(core)
          .moduleState("core2-renewal-v1")
          .table("births")
          .rows()) {
          const child = String(row.childId);
          if (!row.otherParentId || births.has(child)) continue;
          births.set(child, {
            child,
            born: String(row.date),
            parents: [row.motherId, row.otherParentId].map((parent) => {
              const id = String(parent);
              const birthDate = birthDateOf(id);
              if (!birthDate) throw new Error(`${where}: ${id} has no record`);
              return { id, birthDate };
            }),
          });
        }
      }
      const inPlay = judged([...births.values()]);
      const all = judged(familiesOf(core.people.values(), birthDateOf));
      process.stdout.write(
        `PARENTS NEAR IN AGE, after a year in ${where}: ${inPlay.wrongCouples.size} of ${inPlay.couples} couples with a birth in the year (${inPlay.teens} with one under ${ADULT}), ${all.wrongCouples.size} of ${all.couples} on record\n`,
      );
      expect(births.size, `${where}: births in the year`).toBeGreaterThan(0);
      expect(inPlay.wrong, where).toEqual([]);
      expect(all.wrong, where).toEqual([]);
    },
    900_000,
  );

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
