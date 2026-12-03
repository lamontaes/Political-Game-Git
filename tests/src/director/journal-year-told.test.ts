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
import { JOURNAL_WORDS } from "../../../src/english/journal-words";

// A fresh life played to November writes its year into the Journal, and tells
// no fact twice (Screens' S3, Dec 3: a new life in Tice, Florida, seed
// 1751af4b, had no Journal line from January to November; King William,
// Virginia, seed c201bbff, told the same law five times). The player is
// seventeen on the start day, in their last school year, as a new player can
// be, and the year is played the way the clock runs it.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
/** The lives the year bar is held to. */
const LIVES = 3;
/** The most places drawn to find them. */
const MAX_DRAWS = 8;
const STEP_DAYS = 30;
/** The season words a line may differ by and still say the same thing. */
const SEASONS = new RegExp(
  `\\b(?:${[...new Set(JOURNAL_WORDS.seasonWords ?? [])].join("|")})\\b`,
  "gi",
);
/** The parts the played stretch is cut into: each must have a told line. */
const PARTS = 3;
const startYear = () => Number(gameStartDate().slice(0, 4));

it(`a played year is told across its months, each fact once (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    // A life the world gave nothing in some part of the year (no moment on
    // the director's ledger at all) has nothing for the Journal to tell
    // there: it is passed over and named, and the next place drawn. Whether
    // a part is quiet is read from the ledger, never from what was told.
    const passedOver: string[] = [];
    let kept = 0;
    for (let draw = 0; kept < LIVES && draw < MAX_DRAWS; draw += 1) {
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
      // The first line of the life as it is played follows nothing: the line
      // before it is history the player did not live, so no "after that" and
      // no span counted out across it (S6; Portis, Kansas, seed f924381a:
      // "Seventeen years after that, I got a letter from my brother.").
      expect(
        year[0]?.link,
        `${where}: the first played line takes a link (${year[0]?.text})`,
      ).toBeUndefined();
      // One time marker to a sentence: a letter joined by the time since the
      // one before it does not already say its season (Fort Novosel, Alabama:
      // "Three months afterward, I heard from my brother again that fall.").
      expect(
        year
          .filter(
            (line) =>
              line.plain !== undefined &&
              line.link?.by === "time" &&
              line.sourceRecordIds.some((id) =>
                id.startsWith("family.contact:"),
              ) &&
              line.plain.search(SEASONS) >= 0,
          )
          .map((line) => line.text),
        `${where}: lines with a span and a season`,
      ).toEqual([]);
      // Told across the year, not only its first months: a line in each
      // third of the stretch played (Tice: nothing from January on;
      // Deerfield, seed jy-1751: nothing from April to September).
      const from = Date.parse(startedAt);
      const span = (Date.parse(through) - from) / PARTS;
      const partOf = (date: string) =>
        Math.min(PARTS - 1, Math.floor((Date.parse(date) - from) / span));
      const lived = new Set(
        (director.ledger.people.get(id)?.moments ?? [])
          .filter((moment) => moment.date >= startedAt)
          .map((moment) => partOf(moment.date)),
      );
      const all = [...Array(PARTS).keys()];
      if (all.some((part) => !lived.has(part)))
        passedOver.push(
          `${where}: no moment in part ${all.filter((part) => !lived.has(part)).join(", ")}`,
        );
      else {
        kept += 1;
        const told = new Set(year.map((line) => partOf(line.date)));
        expect(
          all.filter((part) => !told.has(part)),
          `${where}: thirds of the year with no line`,
        ).toEqual([]);
      }
      // No fact told twice: each line's own words (the joining words before
      // it set aside) once, and with the season set aside too, so a run told
      // a season at a time never says the same thing in the same words
      // (Goochland, Virginia, seed c69da5e842: "My sister kept writing to me
      // all summer." then "... all fall.").
      const said = year.map((line) =>
        (line.plain ?? line.text).replace(SEASONS, "{season}"),
      );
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
    process.stdout.write(
      `JOURNAL-YEAR passed over: ${passedOver.join("; ") || "none"}\n`,
    );
    expect(
      kept,
      `lives with a moment in every part; passed over: ${passedOver.join("; ")}`,
    ).toBe(LIVES);
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
