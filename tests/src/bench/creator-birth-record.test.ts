import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { historyOf } from "../../../src/core2/past-history";
import { applyChosenPerson } from "../../../src/bench/creator";
import { buildBenchWorld } from "../../../src/bench/world";

// The creator's birthday and the person's birth record say one day. The
// creator picks a resident near the chosen age and gives them the chosen
// name and birthday (`applyChosenPerson`); the past's birth rows were written
// from the drawn resident before that, so a Journal that told the birth from
// its row said March 8 while the card said March 14 (Renee Okafor, Marietta
// OH, Dec 1, 2026: the owner's replay). The oracle is the person's own
// birthDate, the one the card shows, and the same for each brother or sister
// the identity call re-dates. A place is drawn on a seed nobody chose.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

it(`the birth record carries the chosen birthday, seed ${seed}`, () => {
  setBookkeeping(false);
  for (let draw = 0; draw < 2; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "creator-birth-record");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    // A birthday the drawn resident is unlikely to share: the day is the
    // draw's own, so the test does not pin one.
    const chosen = {
      givenName: "Avery",
      familyName: "Stone",
      gender: "female" as const,
      birthYear: 1990,
      birthMonth: 1 + (draw % 12),
      birthDay: 9 + draw,
    };
    const born = `${chosen.birthYear}-${String(chosen.birthMonth).padStart(2, "0")}-${String(chosen.birthDay).padStart(2, "0")}`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
      playerBirthDate: born,
      playerGender: "female",
      chooseIdentity: (core, id) => applyChosenPerson(core, id, chosen),
    });
    const core = world.core;
    const player = core.people.get(world.playerId!)!;
    const rows = historyOf(
      core,
      { person: player.id },
      { kinds: ["person.birth"], from: "past" },
    );
    expect(rows.length, `${where}: no birth row`).toBe(1);
    expect(
      rows[0]!.date,
      `${where}: the card says ${player.birthDate}, the birth record says ${rows[0]!.date}`,
    ).toBe(player.birthDate);
    for (const fact of player.pastFacts ?? []) {
      if (fact.kind !== "family:sibling") continue;
      const sibling = core.people.get(fact.facts?.otherPersonId ?? "");
      if (!sibling) continue;
      const theirs = historyOf(
        core,
        { person: sibling.id },
        { kinds: ["person.birth"], from: "past" },
      );
      if (theirs.length)
        expect(
          theirs[0]!.date,
          `${where}: sibling ${sibling.id} is ${sibling.birthDate} on the card and ${theirs[0]!.date} in the record`,
        ).toBe(sibling.birthDate);
    }
  }
}, 600_000);
