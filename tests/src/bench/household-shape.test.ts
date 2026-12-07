import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { personCard } from "../../../src/bench/card";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageInYears } from "../../../src/core2/kernel/dates";
import type { CoreState, PersonId } from "../../../src/core2/types";

// A home of three or more adults with no kin among them is the town's
// "housemates" shape (a household the opening draws to the place's nonfamily
// sizes, ACS B11016). The draw knew it and the household record kept none of
// it, so the card could not say why they live together (Dec 1, 2026: "Mira
// Sanchez, Audrey Li and Megan Olson, all 'Lives with you' and none related").
// The oracle is the people's own kin facts, read independently of the draw. A
// place is drawn on a seed nobody chose; a place with no such home is passed
// over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

const unrelatedHomes = (core: CoreState) =>
  [...core.households.values()].filter((home) => {
    if (home.quarters) return false;
    const adults = home.memberIds.filter((id) => {
      const person = core.people.get(id as PersonId);
      return person && ageInYears(person.birthDate, core.date) >= 18;
    });
    return (
      adults.length >= 3 &&
      adults.every((a) =>
        adults.every(
          (b) => a === b || !core.people.get(a as PersonId)!.familyIds.has(b),
        ),
      )
    );
  });

it(`names a home of unrelated adults as housemates on its card, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let draw = 0; draw < 8; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "household-shape");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let built: ReturnType<typeof buildBenchWorld>;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passedOver.push(`${where}: ${error.message}`);
      continue;
    }
    const homes = unrelatedHomes(built.core);
    if (!homes.length) {
      passedOver.push(`${where}: no home of three unrelated adults`);
      continue;
    }
    for (const home of homes) {
      expect(
        home.shape,
        `${where}: household ${home.id} holds ${home.memberIds.length} unrelated adults and its record has no shape`,
      ).toBe("housemates");
      const card = personCard(built.core, home.memberIds[0]!);
      expect(card.home?.shape).toBe("housemates");
    }
    return;
  }
  throw new Error(`no drawn place had such a home: ${passedOver.join("; ")}`);
}, 1_800_000);
