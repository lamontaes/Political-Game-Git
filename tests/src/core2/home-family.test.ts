import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { personCard } from "../../../src/bench/card";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { familyRelation } from "../../../src/core2/closeness";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageInYears } from "../../../src/core2/kernel/dates";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { parameter } from "../../../src/core2/parameters";
import { fillInPerson } from "../../../src/core2/state";
import type { HouseholdShape, PersonId } from "../../../src/core2/types";
import { playAs } from "../../support/office-play";

// The person you live with is named as what they are: someone met later has the
// family the town's opening gave them, though the counts held their home until then.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const PLACES = 3;
/** Homes of each shape filled in at a place. */
const HOMES = 4;
const COUPLES: readonly HouseholdShape[] = ["couple", "couple-with-children"];

it(`a home filled in later keeps who is whose partner, parent, child and sibling (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const seen = { couples: 0, parents: 0, siblings: 0, unrelated: 0 };
    for (let draw = 0; draw < PLACES; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "home-family");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const taken = new Map<string, number>();
      const homes = [...residentsRuntime(core)!.households.values()].flatMap(
        ({ household: { id, shape, quarters, memberIds } }) => {
          const kind = quarters ? "quarters" : (shape ?? "none");
          const n = taken.get(kind) ?? 0;
          if (memberIds.length < 2 || n >= HOMES) return [];
          taken.set(kind, n + 1);
          return [{ id, shape, quarters, ids: [...memberIds] as PersonId[] }];
        },
      );
      for (const home of homes) {
        fillInPerson(core, home.ids[0]!);
        const at = `${where}, ${home.shape ?? home.quarters} ${home.id}`;
        const links = [...core.familyLinks.values()].filter((row) =>
          row.personIds.every((id) => home.ids.includes(id)),
        );
        const couples = links.filter((row) => row.kind === "partner");
        expect(couples.length, `${at}: couples`).toBe(
          home.shape && COUPLES.includes(home.shape) ? 1 : 0,
        );
        for (const { personIds } of couples) {
          const [a, b] = personIds;
          expect(familyRelation(core, a, b), at).toBe("partner");
          expect(familyRelation(core, b, a), at).toBe("partner");
          seen.couples += 1;
        }
        for (const { personIds, kind } of links) {
          if (kind === "partner") continue;
          const [parent, child] = personIds.map((id) => core.people.get(id)!);
          expect(
            ageInYears(parent!.birthDate, child!.birthDate),
            `${at}: a parent's age at the birth`,
          ).toBeGreaterThanOrEqual(parameter("minimumParentAgeAtBirth") - 1);
          expect(
            child!.pastFacts!.find(
              (fact) => fact.facts?.otherPersonId === parent!.id,
            )?.kind,
            at,
          ).toBe("family:parent");
          expect(
            parent!.pastFacts!.find(
              (fact) => fact.facts?.otherPersonId === child!.id,
            )?.kind,
            at,
          ).toBe("family:child");
          seen.parents += 1;
        }
        // Everyone in the home is told what every relative there is to them, and nobody else is called one.
        for (const id of home.ids) {
          const person = core.people.get(id)!;
          const told = new Map(
            (person.pastFacts ?? []).flatMap((fact) =>
              fact.kind.startsWith("family:") && fact.facts?.otherPersonId
                ? [[fact.facts.otherPersonId, fact.kind] as const]
                : [],
            ),
          );
          for (const other of home.ids) {
            if (other === id) continue;
            expect(told.has(other), `${at}: ${id} and ${other}`).toBe(
              person.familyIds.has(other),
            );
            if (told.get(other) === "family:sibling") seen.siblings += 1;
            if (!told.has(other)) seen.unrelated += 1;
          }
        }
      }
      console.log(`HOME-FAMILY ${where}: ${JSON.stringify(seen)}`);
    }
    expect(seen.couples).toBeGreaterThan(0);
    expect(seen.parents).toBeGreaterThan(0);
    expect(seen.siblings).toBeGreaterThan(0);
    expect(seen.unrelated).toBeGreaterThan(0);
  } finally {
    setBookkeeping(true);
  }
}, 900_000);

// A mayor's own home is filled in from the counts too: their card said only
// "Lives with you" of the person they are married to.
it(`a mayor's family at home is named as what they are (seed ${seed})`, () => {
  const homes: string[] = [];
  for (let draw = 0; draw < 8 && homes.length < PLACES; draw += 1) {
    const { core, personId, where } = playAs("mayor", `${seed}:home:${draw}`);
    const { home } = personCard(core, personId);
    if (!home?.shape || !COUPLES.includes(home.shape)) continue;
    const said = home.members.map((row) => `${row.name}: ${row.relation}`);
    expect(
      home.members.filter((row) => !row.relation),
      `${where}, ${home.shape}: ${said.join("; ")}`,
    ).toEqual([]);
    homes.push(`${where}, ${home.shape}: ${said.join("; ")}`);
  }
  console.log(`MAYOR-HOME\n  ${homes.join("\n  ")}`);
  expect(homes.length, "a mayor who lives as a couple").toBeGreaterThan(0);
}, 900_000);
