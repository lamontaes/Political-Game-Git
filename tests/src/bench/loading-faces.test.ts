import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import manifest from "../../../art/busts/v1/manifest.json" with { type: "json" };
import { drawPlace } from "../../../scripts/core2-year/place";
import { loadingStory } from "../../../src/bench/loading";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import type { CoreState, PersonState } from "../../../src/core2/types";

// The pictures under each year of the loading story (owner, Dec 23, 2026):
// everyone looks the age they were that year, from their recorded birth date.
// The bank paints two ages of head, adult and older, so under 18 there is no
// picture, from 65 the older head, and no suit or tie in an earlier year.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ADULT = 18;
const OLDER = 65;
const DRAWS = 12;

type Layered = Readonly<Record<string, { files: Record<string, string> }>>;
const sets = Object.values(manifest.sets);
const file = (path: string) => path.split("/").at(-1)!;
const olderHeads = new Set(
  sets.flatMap((set) =>
    Object.values(set.heads).flatMap((tones) =>
      Object.values(tones).map((head) => file(head.older)),
    ),
  ),
);
const formal = new Set(
  sets.flatMap((set) =>
    [set.clothes.jacket, set.clothes.tie].flatMap((rows) =>
      Object.values(rows as unknown as Layered).flatMap((row) =>
        Object.values(row.files).map(file),
      ),
    ),
  ),
);

const age = (birth: string, on: string) =>
  Number(on.slice(0, 4)) -
  Number(birth.slice(0, 4)) -
  (on.slice(5) < birth.slice(5) ? 1 : 0);

const parentsOf = (core: CoreState, person: PersonState) =>
  (person.pastFacts ?? [])
    .filter((fact) =>
      ["family:parent", "family:other-parent"].includes(fact.kind),
    )
    .flatMap((fact) => {
      const row = core.people.get(fact.facts?.otherPersonId as never);
      return row ? [row] : [];
    });

/** A grown person with a living parent who is 65 or older now. */
const caseIn = (core: CoreState) =>
  [...core.people.values()].find(
    (person) =>
      person.tier !== "husk" &&
      age(person.birthDate, core.date) >= ADULT &&
      parentsOf(core, person).some(
        (parent) =>
          parent.alive !== false && age(parent.birthDate, core.date) >= OLDER,
      ),
  );

it("draws everyone at the age they were that year", () => {
  const passed: string[] = [];
  setBookkeeping(false);
  try {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "loading-faces");
      const where = `${place.name}, seed ${seed}, draw ${draw}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const person = caseIn(core);
      if (!person) {
        passed.push(`${place.name}: nobody has a parent of ${OLDER}`);
        continue;
      }
      const thisYear = Number(core.date.slice(0, 4));
      const parents = parentsOf(core, person);
      let youngerThenOlderNow = 0;
      let childYears = 0;
      for (const row of loadingStory(core, person.id).years) {
        if (row.year === thisYear) continue;
        const on = `${row.year}${core.date.slice(4)}`;
        const growingUp = age(person.birthDate, on) < ADULT;
        if (age(person.birthDate, on) < 13) childYears += 1;
        const expected = [person, ...(growingUp ? parents : [])].filter(
          (who) => who.alive !== false && age(who.birthDate, on) >= ADULT,
        );
        expect(
          row.faces.map((face) => face.name),
          `${where}: ${row.year}`,
        ).toEqual(expected.map((who) => who.givenName));
        row.faces.forEach((face, i) => {
          const who = expected[i]!;
          const then = age(who.birthDate, on);
          const layers = face.face.bust.layers.map(file);
          const said = `${where}: ${who.givenName}, ${then} in ${row.year}`;
          expect(
            layers.some((layer) => olderHeads.has(layer)),
            said,
          ).toBe(then >= OLDER);
          expect(
            layers.filter((layer) => formal.has(layer)),
            said,
          ).toEqual([]);
          if (then < OLDER && age(who.birthDate, core.date) >= OLDER)
            youngerThenOlderNow += 1;
        });
      }
      if (!youngerThenOlderNow || !childYears) {
        passed.push(`${place.name}: ${person.id} has no such year`);
        continue;
      }
      process.stdout.write(
        `loading faces: ${where}, ${youngerThenOlderNow} faces younger than today's older head\n`,
      );
      return;
    }
  } finally {
    setBookkeeping(true);
  }
  throw new Error(`Seed ${seed}: no case in ${passed.join("; ")}`);
}, 900_000);
