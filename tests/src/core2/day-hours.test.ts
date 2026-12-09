import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI, resolveOperation } from "../../../src/core2/state";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { actHours, openDayHours } from "../../../src/core2/day-hours";
import {
  currentWeeklyWorkMinutes,
  sleepHoursFor,
  sleepHoursOf,
} from "../../../src/core2/work-reads";
import { dependentNeed } from "../../../src/core2/day-hours";
import { parameter } from "../../../src/core2/parameters";
import type { CoreModule, PersonState } from "../../../src/core2/types";

// Each person's day comes from their own causes (owner, Dec 7: "Every number
// comes from the world's own simulation"): sleep from the work their week
// holds, every act's length from the day their job and home leave open and
// their temperament, care from the need of the one cared for. The American
// Time Use Survey's hours appear only here, as the bands a drawn world's
// people land in once the strengths are fitted; care is checked against need.
const ATUS_2025 = {
  // Tables 8B and 8C: sleeping, employed and not-employed adults.
  sleepEmployed: { low: 8.56, high: 8.83 },
  sleepNotEmployed: { low: 9.31, high: 9.37 },
  // Table 3: leisure and sports for people 15 and over, by age group.
  leisure: { low: 3.89, high: 7.39 },
  // Table 1, per participant-day: socializing and volunteering.
  socializing: 1.92,
  volunteering: 2.18,
  // Table A-1: using government services, per participant-day.
  governmentServices: 0.91,
};

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(seed, "day-hours");
const where = `${place.name} (${place.key}), seed ${seed}`;

setBookkeeping(false);
const { core } = buildBenchWorld(place.seed, gameStartDate(), {
  twoLevel: true,
  placeKey: place.key,
});
const api = coreAPI(core);
const p = (key: string) => parameter(key, core.data.parameters);
const act = (key: string) =>
  core.data.actions.find((row) => row.effortParameter === key)!;
const mean = (rows: number[]) =>
  rows.reduce((sum, value) => sum + value, 0) / rows.length;

const adults = [...core.people.values()].filter(
  (person) =>
    person.alive &&
    person.tier !== "husk" &&
    ageOnDate(makeIsoDate(person.birthDate), makeIsoDate(core.date)) >= 15,
);

describe(`each person's day from their own causes (${where})`, () => {
  it("sleep follows the work a person's week holds, and lands in the survey's bands", () => {
    const noJob = sleepHoursFor(core.data.parameters, 0);
    expect(noJob).toBeGreaterThanOrEqual(ATUS_2025.sleepNotEmployed.low);
    expect(noJob).toBeLessThanOrEqual(ATUS_2025.sleepNotEmployed.high);
    // A full-time week (40 hours) sleeps less than no job, and more work less still.
    const fullTime = sleepHoursFor(core.data.parameters, 40 * 60);
    expect(fullTime).toBeLessThan(noJob);
    expect(sleepHoursFor(core.data.parameters, 60 * 60)).toBeLessThan(fullTime);
    const employed = adults
      .filter((person) => currentWeeklyWorkMinutes(core, person.id) > 0)
      .map((person) => sleepHoursOf(core, person.id));
    if (employed.length) {
      // The world's own work weeks set the employed mean; a band around the survey's.
      expect(mean(employed), where).toBeGreaterThan(
        ATUS_2025.sleepEmployed.low - 0.3,
      );
      expect(mean(employed), where).toBeLessThan(
        ATUS_2025.sleepEmployed.high + 0.3,
      );
    }
  });

  it("the played world's act lengths land near the survey's hours", () => {
    const lengths = (key: string) =>
      mean(adults.map((person) => actHours(api, person, act(key))));
    const rest = lengths("restHours");
    expect(rest, where).toBeGreaterThan(ATUS_2025.leisure.low);
    expect(rest, where).toBeLessThan(ATUS_2025.leisure.high);
    for (const [key, survey] of [
      ["civicHours", ATUS_2025.volunteering],
      ["lookupHours", ATUS_2025.governmentServices],
    ] as const) {
      const hours = lengths(key);
      expect(hours, `${key} ${where}`).toBeGreaterThan(survey * 0.7);
      expect(hours, `${key} ${where}`).toBeLessThan(survey * 1.3);
    }
  });

  it("care follows the need of the one cared for", () => {
    // Owner, Dec 8 ("Yes, change it"): care is checked against need, not a
    // survey band, because a town of older children needs less care.
    // Someone whose day holds no open hour gives no care, whatever the need.
    const pairs: { need: number; hours: number }[] = [];
    for (const person of adults.filter((one) => openDayHours(api, one) > 0))
      for (const id of person.familyIds) {
        const need = dependentNeed(api, person, id);
        if (need > 0)
          pairs.push({
            need,
            hours: actHours(api, person, act("careHours"), id),
          });
      }
    for (const pair of pairs) expect(pair.hours, where).toBeGreaterThan(0);
    if (pairs.length < 20) return;
    pairs.sort((a, b) => a.need - b.need);
    const half = Math.floor(pairs.length / 2);
    const less = pairs.slice(0, half);
    const more = pairs.slice(pairs.length - half);
    // Those caring for the neediest half give more hours than those caring
    // for the least needy half.
    expect(mean(more.map((pair) => pair.hours)), where).toBeGreaterThan(
      mean(less.map((pair) => pair.hours)),
    );
  });

  it("a longer work week leaves a shorter rest; a warmer temperament a longer visit", () => {
    const person = adults[0]!;
    const open = openDayHours(api, person);
    const rest = act("restHours");
    expect(actHours(api, person, rest, undefined, open / 2)).toBeLessThan(
      actHours(api, person, rest, undefined, open),
    );
    const visit = act("socialHours");
    // Only sociability set, so no other trait already holds the lean at
    // its limit (a person whose other traits do would visit as long either way).
    const warm: PersonState = {
      ...person,
      traits: { "people-mind-v1:sociability": 2 },
    };
    const cool: PersonState = {
      ...person,
      traits: { "people-mind-v1:sociability": -2 },
    };
    expect(actHours(api, warm, visit, undefined, open)).toBeGreaterThan(
      actHours(api, cool, visit, undefined, open),
    );
    expect(p("actLengthTraitWeight")).toBeGreaterThan(0);
  });

  it("the visits people make land near the survey's socializing hours", () => {
    // Owner, Dec 9 ("Yes, make both"): the survey's socializing time is per
    // person who socialized that day, so it is checked against the visits the
    // world's people make as they play, not every adult's open day.
    let visits = 0;
    let hours = 0;
    const contact = resolveOperation(core, "effectHandlers", "contact")!;
    const counter: CoreModule = {
      id: "day-hours-visit-counter",
      effectHandlers: {
        contact: (moduleApi, actorId, chosen, ...rest) => {
          visits += 1;
          hours += chosen.effortHours ?? 0;
          return contact(moduleApi, actorId, chosen, ...rest);
        },
      },
    };
    core.modules = new Map([[counter.id, counter], ...core.modules]);
    advanceCore(core, addDays(makeIsoDate(core.date), 30));
    expect(visits, where).toBeGreaterThan(0);
    expect(hours / visits, where).toBeGreaterThan(ATUS_2025.socializing * 0.7);
    expect(hours / visits, where).toBeLessThan(ATUS_2025.socializing * 1.3);
  }, 600_000);
});
