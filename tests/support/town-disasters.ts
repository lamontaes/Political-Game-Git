/**
 * Finding a town the world will strike, by drawing and waiting (skill
 * drawn-place-tests). The town's disasters are the world's own: its county's
 * exposure to each hazard starts a seeded fraction of a disaster along and
 * grows month by month by the county's hazard record (src/core2/modules/
 * disasters.ts makeWeather). Read from the same record and seed, the month a
 * whole disaster has built up is known before a world is built, at the hazard
 * record's own level; the warming only brings it sooner. So a test draws
 * places from all 56, keeps one whose county builds a disaster within its
 * horizon, builds that world and plays to it.
 */
import { drawPlace } from "../../scripts/core2-year/place";
import { gameStartDate } from "../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../src/core2/kernel/dates";
import { advanceCore } from "../../src/core2/life";
import {
  recordedHazardRate,
  type Hazard,
} from "../../src/core2/modules/climate";
import {
  countyCodeOf,
  townDisasters,
  type Disaster,
} from "../../src/core2/modules/disasters";
import {
  crossingDay,
  DISASTER_HAZARDS,
} from "../../src/core2/national-disaster-record";
import { placeCountyNames } from "../../src/core2/population";
import { seededUnit } from "../../src/core2/seeded";
import { coreAPI } from "../../src/core2/state";
import type { CoreState } from "../../src/core2/types";

/** The month after `month` ("YYYY-MM"). */
const nextMonth = (month: string) =>
  addDays(makeIsoDate(`${month}-01`), 32).slice(0, "YYYY-MM".length);

/** Which of the disasters a county's exposure builds a test can use: its county, hazard, the month it builds up in and the day it begins. */
export type AcceptDisaster = (
  county: string,
  hazard: Hazard,
  month: string,
  begins: string,
) => boolean;

/** The last day of a month ("YYYY-MM"). */
const lastDayOf = (month: string) =>
  Number(addDays(makeIsoDate(`${nextMonth(month)}-01`), -1).slice(8, 10));

/**
 * The first month, from `from` and up to `months` months on, in which the
 * county's exposure to one of `hazards` builds a whole disaster that `accept`
 * takes, as the disasters engine builds it from the world's seed (at the
 * hazard record's own level). Null when none does in the horizon.
 */
export function predictTownDisaster(
  seed: string,
  county: string,
  from: string,
  months: number,
  hazards: readonly Hazard[] = DISASTER_HAZARDS,
  accept: AcceptDisaster = () => true,
): { hazard: Hazard; month: string } | null {
  const opened = gameStartDate();
  let best: { hazard: Hazard; month: string } | null = null;
  for (const hazard of hazards) {
    let expected: number | undefined;
    let fired = 0;
    let month = from;
    for (let i = 0; i < months; i++, month = nextMonth(month)) {
      const rate = recordedHazardRate(county, hazard, Number(month.slice(5)));
      if (expected === undefined) {
        if (rate <= 0) continue;
        expected = seededUnit(seed, `town-exposure-start:${county}:${hazard}`);
      }
      const before = expected;
      expected += rate;
      let found = false;
      // Each whole disaster it crosses this month, on the day the engine
      // gives it (one that would begin before the world opened begins the
      // day after).
      for (; fired + 1 <= expected && !found; fired += 1) {
        const day = crossingDay(before, rate, fired + 1, lastDayOf(month));
        const onDay = `${month}-${String(day).padStart(2, "0")}`;
        const begins = onDay > opened ? onDay : addDays(makeIsoDate(opened), 1);
        if (accept(county, hazard, month, begins)) {
          if (!best || month < best.month) best = { hazard, month };
          found = true;
        }
      }
      if (found) break;
    }
  }
  return best;
}

export interface DrawnTown {
  readonly place: ReturnType<typeof drawPlace>;
  readonly county: string;
  readonly hazard: Hazard;
  readonly month: string;
  readonly draw: number;
  readonly where: string;
}

/**
 * Draws places from all 56 under `drawSeed` until one whose county the world
 * strikes within `months` months of the game's start (with one of `hazards`,
 * and a disaster `accept` takes), read from the place's recorded counties; the
 * `skip` draws before are passed over, so a test can look past a town it
 * could not use.
 */
export function drawStruckTown(
  drawSeed: string,
  salt: string,
  options: {
    months: number;
    maxDraws: number;
    hazards?: readonly Hazard[];
    skip?: number;
    accept?: AcceptDisaster;
  },
): DrawnTown {
  const from = gameStartDate().slice(0, "YYYY-MM".length);
  for (let draw = options.skip ?? 0; draw < options.maxDraws; draw++) {
    const place = drawPlace(`${drawSeed}:${draw}`, salt);
    // The county the world records for the place, and the seed it opens on
    // (the place's own), read without building its people.
    const county = countyCodeOf(place.key, placeCountyNames(place.key));
    if (!county) continue;
    const next = predictTownDisaster(
      place.seed,
      county,
      from,
      options.months,
      options.hazards,
      options.accept,
    );
    if (!next) continue;
    return {
      place,
      county,
      ...next,
      draw,
      where: `${place.name}, ${place.state} (seed ${drawSeed}:${draw}, ${next.hazard} in ${next.month})`,
    };
  }
  throw new Error(
    `no town struck within ${options.months} months in ${options.maxDraws} draws (seed ${drawSeed})`,
  );
}

/**
 * Plays the world a month at a time, from its own date, until the disasters
 * engine has made a disaster in the town that begins after the world opened
 * (the engine makes a month's disasters on the month's first played day,
 * each beginning after the day it is made), and returns the first such one,
 * its begin and declaration still ahead. Throws when none is made in `months`
 * months: the place was drawn because its county's exposure builds a whole
 * disaster in that time, so none is a failure, never a pass.
 */
export function playToTownDisaster(
  core: CoreState,
  months: number,
  where: string,
  hazards: readonly Hazard[] = DISASTER_HAZARDS,
): Disaster {
  const opened = core.date;
  const api = coreAPI(core);
  const first = () =>
    townDisasters(api)
      .filter((row) => row.begins > opened && hazards.includes(row.hazard))
      .sort((a, b) => a.begins.localeCompare(b.begins))[0];
  // The opening month's weather is made on the world's first played day.
  if (!first()) advanceCore(core, addDays(makeIsoDate(core.date), 1));
  let month = nextMonth(core.date.slice(0, "YYYY-MM".length));
  for (let i = 0; i < months && !first(); i++, month = nextMonth(month))
    advanceCore(core, makeIsoDate(`${month}-01`));
  const found = first();
  if (!found)
    throw new Error(`${where}: no town disaster made by ${core.date}`);
  return found;
}
