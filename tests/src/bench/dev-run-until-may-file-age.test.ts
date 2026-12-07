/**
 * Dev mode's run-until "may file" stops on a seat the player's own character may file for: the
 * same eligibility the clerk's counter reads (`checkEligibility`: window, age, residency, one
 * filing), never on a seat whose window opened that the character is too young for. E30 found
 * it at La Plata, Maryland: an 18-year-old's run stopped after 340 days at Governor, State
 * Senate and U.S. House, while their own Council race opened months later. Played at places
 * drawn from all 56, with a resident of the age under test; a place that cannot show the case is
 * passed over by name, and the places and seed are named so a failure can be replayed.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { ageOnDate, makeIsoDate } from "../../../src/core2/kernel/dates";
import { checkEligibility } from "../../../src/core2/modules/elections";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { coreAPI } from "../../../src/core2/state";
import { BenchPlayer } from "../../../src/bench/player";
import { DevMode } from "../../../src/bench/dev-mode";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

const seed = process.env.DEV_MODE_SEED ?? randomBytes(8).toString("hex");
const WANTED = 3;
const DRAWS = 40;

/** Plays one place with a resident of the given ages as the player; the reason it could not be checked, or null. */
function playPlace(
  placeSeed: string,
  placeKey: string,
  where: string,
  ages: readonly [number, number],
): string | null {
  let built: ReturnType<typeof buildBenchWorld>;
  try {
    built = buildBenchWorld(placeSeed, gameStartDate(), {
      twoLevel: true,
      placeKey,
    });
  } catch (error) {
    // A place where no player can live is passed over by name.
    if (!(error instanceof NoPlayerHereError)) throw error;
    return `${where}: ${error.message}`;
  }
  const { core, director } = built;
  const api = coreAPI(core);
  const town = corePlaceByKey(placeKey)?.context.jurisdiction.id;
  const start = makeIsoDate(core.date);
  const resident = townResidentsByCash(core, api).find((row) => {
    const age = ageOnDate(makeIsoDate(row.birthDate), start);
    return (
      row.alive &&
      row.placeId === town &&
      row.tier !== "husk" &&
      age >= ages[0] &&
      age <= ages[1]
    );
  });
  if (!resident)
    return `${where}: no resident of ${ages[0]} to ${ages[1]} lives here`;
  core.playerId = resident.id;
  const dev = new DevMode(
    core,
    director,
    new BenchPlayer(core, director),
    built.placeId,
  );
  const ran = dev.runUntil({ event: "may-file", where: "mine", cap: 1100 });
  if (ran.reason !== "event")
    return `${where}: no seat opened to ${ages[0]} to ${ages[1]} within ${ran.days} days`;
  const line = `${where}: player ${resident.id} aged ${ageOnDate(makeIsoDate(resident.birthDate), start)}, stopped ${ran.to} after ${ran.days} days at ${ran.records.join(", ")}`;
  process.stdout.write(`DEV MAY-FILE ${line}\n`);
  expect(ran.records.length, line).toBeGreaterThan(0);
  // Every seat that stopped the run is one the clerk would take this player's
  // filing for: no unmet rule (age first, then residency) on any of them.
  for (const id of ran.records) {
    const unmet = checkEligibility(api, resident.id, id).filter((c) => !c.met);
    expect(
      unmet.map((c) => `${c.rule} (needs ${c.required}, is ${c.actual})`),
      `${line}; ${id}`,
    ).toEqual([]);
  }
  return null;
}

function run(ages: readonly [number, number]) {
  setBookkeeping(false);
  const passed: string[] = [];
  let checked = 0;
  for (let draw = 0; draw < DRAWS && checked < WANTED; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "dev-run-until-may-file-age");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    const why = playPlace(place.seed, place.key, where, ages);
    process.stdout.write(`DEV MAY-FILE place ${where}: ${why ?? "checked"}\n`);
    if (why) passed.push(why);
    else checked += 1;
  }
  expect(
    checked,
    `${WANTED} places needed; passed over: ${passed.join("; ")}`,
  ).toBe(WANTED);
}

it(`a young player's run-until stops only on a seat they may file for (${WANTED} drawn places, seed ${seed})`, () => {
  run([18, 20]);
}, 1_800_000);

it(`an older player's run-until still stops on the first seat they may file for (${WANTED} drawn places, seed ${seed})`, () => {
  run([40, 60]);
}, 1_800_000);
