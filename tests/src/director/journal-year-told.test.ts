import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import type { PersonId } from "../../../src/core2/types";
import { composeJournal } from "../../../src/director/journal";

// A fresh life played to November writes its year into the Journal, and tells
// no fact twice (Screens' S3, Dec 3: a new life in Tice, Florida, seed
// 1751af4b, had no Journal line from January to November; King William,
// Virginia, seed c201bbff, told the same law five times). The player is
// seventeen on the start day, in their last school year, as a new player can
// be, and the year is played the way the clock runs it.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const DRAWS = 3;
const STEP_DAYS = 30;
/** The months of the played year the Journal must have told something in. */
const MONTHS = 3;
/** The parts the played stretch is cut into: each must have a told line. */
const PARTS = 3;
const startYear = () => Number(gameStartDate().slice(0, 4));

it(`a played year is told across its months, each fact once (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `journal-year:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core, director, playerId } = buildBenchWorld(
        place.seed,
        gameStartDate(),
        {
          twoLevel: true,
          placeKey: place.key,
          playerBirthDate: `${startYear() - 18}-06-15`,
        },
      );
      const id = playerId as PersonId;
      core.focusPersonIds.add(id);
      director.watch(core, id);
      const startedAt = core.date;
      const through = `${startYear()}-11-20`;
      while (core.date < through) {
        const next = addDays(makeIsoDate(core.date), STEP_DAYS);
        advanceCore(core, next < through ? next : makeIsoDate(through));
      }
      const year = composeJournal(core, director, id)
        .flatMap((chapter) => chapter.lines)
        .filter((line) => line.date >= startedAt);
      const months = new Set(year.map((line) => line.date.slice(0, 7)));
      process.stdout.write(
        `JOURNAL-YEAR ${where}: ${year.length} lines in ${months.size} months\n${year
          .map(
            (line) =>
              `  ${line.date} ${line.text} [${line.momentIds.join(", ")}]`,
          )
          .join("\n")}\n`,
      );
      expect(months.size, where).toBeGreaterThanOrEqual(MONTHS);
      // Told across the year, not only its first months: a line in each
      // third of the stretch played (Tice: nothing from January on).
      const from = Date.parse(startedAt);
      const span = (Date.parse(through) - from) / PARTS;
      const parts = new Set(
        year.map((line) =>
          Math.min(
            PARTS - 1,
            Math.floor((Date.parse(line.date) - from) / span),
          ),
        ),
      );
      expect(
        [...Array(PARTS).keys()].filter((part) => !parts.has(part)),
        `${where}: thirds of the year with no line`,
      ).toEqual([]);
      // No fact told twice: each line's own words (the joining words before
      // it set aside) once.
      const said = year.map((line) => line.plain ?? line.text);
      expect(
        said.filter((text, at) => said.indexOf(text) !== at),
        where,
      ).toEqual([]);
      // And no moment told on two lines, whatever words each drew (a line
      // also cites the records it follows from, so the moments are the key).
      const cited = year.flatMap((line) => line.momentIds);
      expect(
        cited.filter((id, at) => cited.indexOf(id) !== at),
        where,
      ).toEqual([]);
    }
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
