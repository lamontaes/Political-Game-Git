// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import {
  applyChosenPerson,
  CREATOR_MAX_AGE,
  CREATOR_MIN_AGE,
} from "../../../src/bench/creator";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  daysBetween,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { P } from "../../../src/core2/parameters";
import { siblingBirthsAround } from "../../../src/core2/sibling-births";
import type { CoreState, PersonState } from "../../../src/core2/types";
import {
  ADULT,
  birthDateIn,
  familiesOf,
  judged,
} from "../../support/parents-near";

// Whoever the player is and whichever birthday of their age they choose, their family fits it:
// their parents could have had them, they could have had their children, and brothers and sisters
// are born months apart (the CTO, Dec 22). A birthday used to stop the game with "These births
// can't be spaced" in Winthrop, Maine (seed 611c7cb3387081a6).
const seed = process.env.PARENTS_NEAR_SEED ?? randomBytes(8).toString("hex");
const TOWNS = 6;
const PARENTS = ["family:parent", "family:other-parent"];
const start = makeIsoDate(gameStartDate());

/** The day of the year the game starts, this many years earlier. */
const startYearsAgo = (years: number) => {
  const [year, ...rest] = start.split("-");
  return makeIsoDate([Number(year) - years, ...rest].join("-"));
};
const firstBirthday = (age: number) => addDays(startYearsAgo(age + 1), 1);
const lastBirthday = startYearsAgo;

/** What is wrong with the families of anyone whose birthday these move, by the day each now has. */
function wrongAround(
  core: CoreState,
  childrenOf: ReadonlyMap<string, readonly PersonState[]>,
  moved: ReadonlyMap<string, string>,
) {
  const recorded = birthDateIn(core);
  const birthDateOf = (id: string) => moved.get(id) ?? recorded(id);
  const near = new Set(
    [...moved.keys()].flatMap((id) => [
      core.people.get(id)!,
      ...(childrenOf.get(id) ?? []),
    ]),
  );
  const rows = [...near].map((row) => ({
    ...row,
    birthDate: birthDateOf(row.id)!,
  }));
  const found = judged(familiesOf(rows, birthDateOf));
  const siblings = [...moved.values()].map(makeIsoDate).sort();
  return {
    teens: found.teens,
    wrong: [
      ...found.wrong,
      ...rows.flatMap((row) =>
        (row.pastFacts ?? []).flatMap((fact) => {
          const born = PARENTS.includes(fact.kind)
            ? birthDateOf(String(fact.facts?.otherPersonId))
            : undefined;
          return born && ageOnDate(born, row.birthDate) < 15
            ? [`${row.id}, born ${row.birthDate} to a parent born ${born}`]
            : [];
        }),
      ),
      ...siblings.flatMap((born, i) =>
        i && daysBetween(siblings[i - 1]!, born) < P.siblingBirthGapDays
          ? [`siblings born ${siblings[i - 1]} and ${born}`]
          : [],
      ),
    ],
  };
}

/** Every grown person here as the player, with the first, last and two other birthdays of their age, each from the family as it was drawn. */
function everyBirthday(core: CoreState) {
  const childrenOf = new Map<string, PersonState[]>();
  for (const child of core.people.values())
    for (const fact of child.pastFacts ?? []) {
      if (!PARENTS.includes(fact.kind)) continue;
      const parent = String(fact.facts?.otherPersonId);
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), child]);
    }
  const out = { tried: 0, teens: 0, wrong: [] as string[] };
  for (const person of core.people.values()) {
    const age = ageOnDate(person.birthDate, start);
    if (!person.alive || age < ADULT || !person.pastFacts?.length) continue;
    for (const birthDate of [
      firstBirthday(age),
      addDays(firstBirthday(age), 120),
      addDays(firstBirthday(age), 240),
      lastBirthday(age),
    ]) {
      out.tried += 1;
      const chose = `${person.id}, ${age}, born ${person.birthDate}, chose ${birthDate}`;
      try {
        const around = wrongAround(
          core,
          childrenOf,
          new Map([
            [person.id, birthDate],
            ...siblingBirthsAround(core, person, birthDate).map(
              ([row, born]) => [row.id, born] as const,
            ),
          ]),
        );
        out.teens += around.teens;
        out.wrong.push(...around.wrong.map((line) => `${chose}: ${line}`));
      } catch (error) {
        out.wrong.push(`${chose}: ${(error as Error).message}`);
      }
    }
  }
  return out;
}

describe(`a chosen birthday, seed ${seed}`, () => {
  it(`fits the family of every grown person in ${TOWNS} drawn towns`, () => {
    setBookkeeping(false);
    const lines: string[] = [];
    const wrong: string[] = [];
    let teens = 0;
    for (let draw = 0; draw < TOWNS; draw += 1) {
      const place = drawPlace(
        // The town the failure was first seen in is drawn by this name.
        draw ? `${seed}:birthday:${draw}` : `${seed}:birthday`,
        "parents-near",
      );
      let found: ReturnType<typeof everyBirthday> | undefined;
      // The birthday is chosen as the world opens, before its first weeks run; they aren't needed here.
      const enough = new Error("tried every birthday");
      try {
        buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
          warmUpDays: OPENING_WARMUP_DAYS,
          chooseIdentity: (core) => {
            found = everyBirthday(core);
            throw enough;
          },
        });
      } catch (error) {
        if (error !== enough) throw error;
      }
      expect(found!.tried, place.name).toBeGreaterThan(0);
      teens += found!.teens;
      wrong.push(...found!.wrong.map((line) => `${place.name}: ${line}`));
      lines.push(
        `${place.name} (${place.key}), world seed ${place.seed}: ${found!.wrong.length} wrong in ${found!.tried} birthdays`,
      );
    }
    process.stdout.write(
      `CHOSEN BIRTHDAYS, seed ${seed}; ${teens} with a parent under ${ADULT} at a birth\n  ${lines.join("\n  ")}\n`,
    );
    // The families the rule is about have to be there.
    expect(teens, `seed ${seed}: parents under ${ADULT}`).toBeGreaterThan(0);
    expect(wrong.slice(0, 10), `seed ${seed}: ${wrong.length}`).toEqual([]);
  }, 900_000);

  it.each([
    ["youngest", lastBirthday(CREATOR_MIN_AGE)],
    ["oldest", firstBirthday(CREATOR_MAX_AGE)],
  ])(
    "opens a game for the %s player the creator allows",
    (_, birthDate) => {
      setBookkeeping(false);
      const place = drawPlace(`${seed}:creator:${birthDate}`, "parents-near");
      const where = `${place.name} (${place.key}), seed ${seed}, world seed ${place.seed}`;
      const [birthYear, birthMonth, birthDay] = birthDate
        .split("-")
        .map(Number) as [number, number, number];
      let resident = "";
      const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        warmUpDays: OPENING_WARMUP_DAYS,
        playerBirthDate: birthDate,
        playerGender: "female",
        chooseIdentity: (opening, id) => {
          resident = opening.people.get(id)!.birthDate;
          applyChosenPerson(opening, id, {
            givenName: "Avery",
            familyName: "Stone",
            gender: "female",
            birthYear,
            birthMonth,
            birthDay,
          });
        },
      });
      const player = core.people.get(playerId!)!;
      // A town with nobody of the age gives the nearest one, who keeps their own birthday.
      const sameAge =
        ageOnDate(resident, start) === ageOnDate(birthDate, start);
      expect(player.birthDate, where).toBe(sameAge ? birthDate : resident);
      expect(
        judged(familiesOf(core.people.values(), birthDateIn(core))).wrong,
        where,
      ).toEqual([]);
    },
    300_000,
  );
});
