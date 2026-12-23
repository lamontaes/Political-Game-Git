// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { partnerByAge } from "../../../src/core2/births-counted";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { historyOf } from "../../../src/core2/past-history";
import { coreAPI } from "../../../src/core2/state";
import {
  ADULT,
  birthDateIn,
  familiesOf,
  judged,
  type Family,
} from "../../support/parents-near";

// Births as the game is played have parents who were both adults that day or near in age
// (tests/support/parents-near.ts), and nobody sets up home with a partner before 18.
const seed = process.env.PARENTS_NEAR_SEED ?? randomBytes(8).toString("hex");

describe("who can be a child's other parent in play", () => {
  const today = "2025-06-01";
  const turned = (age: number) => ({
    birthDate: `${2025 - age}-03-10`,
  });

  it.each([
    [16, 25, false],
    [16, 19, false],
    [17, 20, false],
    [25, 16, false],
    [16, 14, false],
    [16, 17, true],
    [17, 19, true],
    [18, 25, true],
    [30, 24, true],
    [40, 24, false],
  ])("a mother of %i and someone of %i: %s", (mother, other, fits) => {
    expect(partnerByAge(turned(mother), turned(other), today)).toBe(fits);
  });
});

it(`keeps to it through a year of play, seed ${seed}`, () => {
  setBookkeeping(false);
  // A small town can go a year without a birth to a couple: another is drawn.
  for (let draw = 1; draw <= 4; draw += 1)
    if (yearIn(drawPlace(`${seed}:year:${draw}`, "parents-near"))) return;
  throw new Error(`Seed ${seed}: no births to a couple in four towns.`);
}, 1_800_000);

/** A year in this town, judged; whether a couple had a child in it. */
function yearIn(place: ReturnType<typeof drawPlace>): boolean {
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const where = `${place.name} (${place.key}), seed ${seed}, world seed ${place.seed}`;
  const recorded = birthDateIn(core);
  // A counted parent can move away or die after the birth: everyone's birthday
  // is read before the year and again each week.
  const known = new Map<string, string>();
  const readEveryone = () => {
    const { store } = residentsRuntime(core)!;
    store.ids.forEach((id, member) => known.set(id, store.born[member]!));
  };
  readEveryone();
  const birthDateOf = (id: string) => recorded(id) ?? known.get(id);
  const births = new Map<string, Family>();
  const end = addDays(makeIsoDate(core.date), 365);
  while (core.date < end) {
    const week = addDays(makeIsoDate(core.date), 7);
    advanceCore(core, week < end ? week : end);
    readEveryone();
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
  const unions = new Map(
    [...core.people.keys()]
      .flatMap((person) =>
        historyOf(
          core,
          { person },
          { kinds: ["family.partnered", "family.married"], from: "played" },
        ),
      )
      .map((row) => [row.id, row]),
  );
  process.stdout.write(
    `PARENTS NEAR IN AGE, after a year in ${where}: ${inPlay.wrongCouples.size} of ${inPlay.couples} couples with a birth in the year (${inPlay.teens} with one under ${ADULT}), ${all.wrongCouples.size} of ${all.couples} on record; ${unions.size} couples set up home in the year\n`,
  );
  expect(inPlay.wrong, where).toEqual([]);
  expect(all.wrong, where).toEqual([]);
  expect(
    [...unions.values()].filter((row) =>
      row.personIds.some((id) => ageOnDate(birthDateOf(id)!, row.date) < ADULT),
    ),
    where,
  ).toEqual([]);
  return births.size > 0;
}
