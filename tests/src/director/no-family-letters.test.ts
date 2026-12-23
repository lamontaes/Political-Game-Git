import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { FAMILY_CONTACT } from "../../../src/core2/modules/kin-contact";
import type { PersonId } from "../../../src/core2/types";
import { composeJournal } from "../../../src/director/journal";
import situations from "../../../src/director/data/situation-types.json" with { type: "json" };

// Nobody sends the player a letter (owner, Dec 1, and again Dec 23). The
// record that a relative elsewhere was in touch stays, because it keeps the
// two close, and it reaches the player as no scene and no Journal line. The
// contacts are the kin-contact engine's own, in a played year; nothing is
// staged.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const DRAWS = 6;

it("no scene is played by letter", () => {
  const byLetter = situations.types.filter(
    (type) =>
      type.key === "letter" ||
      (type.setting as readonly string[]).includes("letter"),
  );
  expect(byLetter.map((type) => type.key)).toEqual([]);
  expect(Object.keys(situations.settings)).not.toContain("letter");
});

it(`a relative who was in touch never reaches the player as a letter (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  try {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `no-family-letters:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core, director, playerId } = buildBenchWorld(
        place.seed,
        gameStartDate(),
        { twoLevel: true, placeKey: place.key },
      );
      const id = playerId as PersonId;
      director.watch(core, id);
      const contacts = () =>
        [...core.durableLog.values()].filter(
          (row) => row.kind === FAMILY_CONTACT && row.personIds[0] === id,
        );
      for (let month = 0; month < 6 && contacts().length < 3; month += 1)
        advanceCore(core, addDays(makeIsoDate(core.date), 30));
      if (!contacts().length) {
        passed.push(`${where}: no relative elsewhere was in touch`);
        continue;
      }
      const ids = new Set(contacts().map((row) => row.id));
      const book = director.ledger.people.get(id)!;
      expect(
        book.moments.filter((row) => ids.has(row.causeId)),
        `${where}: a contact became a moment`,
      ).toEqual([]);
      const lines = composeJournal(core, director, id).flatMap(
        (chapter) => chapter.lines,
      );
      expect(
        lines.filter((line) => line.sourceRecordIds.some((x) => ids.has(x))),
        `${where}: a contact is told in the Journal`,
      ).toEqual([]);
      process.stdout.write(
        `NO LETTERS ${where}: ${ids.size} contacts by ${core.date}, none told to the player\n`,
      );
      return;
    }
  } finally {
    setBookkeeping(true);
  }
  expect.fail(`no draw had a contact: ${passed.join("; ")}`);
}, 600_000);
