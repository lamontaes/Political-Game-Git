import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import type { CoreState, PersonId } from "../../../src/core2/types";
import type { Director } from "../../../src/director/ledger";
import type { ScheduleEntry } from "../../../src/director/scheduling";
import type { Moment } from "../../../src/director/types";
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const ATTEMPTS = 4;
const DAYS = 200;
const LABEL = "circumstance:school-last-day";
const TYPE_KEY = "last-day";
function lastDay(
  core: CoreState,
  director: Director,
  personId: PersonId,
): { entry: ScheduleEntry; moment: Moment } | null {
  core.focusPersonIds.add(personId);
  director.watch(core, personId);
  const book = director.ledger.people.get(personId)!;
  let found: { entry: ScheduleEntry; moment: Moment } | null = null;
  // The scene is read from the director's schedule as the day it plays
  // closes: a scene from circumstance is staged whether or not it stops the
  // clock.
  const open = () => {
    if (found) return;
    for (const entry of book.schedule) {
      const moment = book.momentsById.get(entry.momentId);
      if (
        moment?.label === LABEL &&
        entry.bindings.some((row) => row.typeKey === TYPE_KEY)
      ) {
        found = { entry, moment };
        return;
      }
    }
  };
  let packet = advancePlayerV1(core, {
    controlledPersonId: personId,
    through: {
      date: addDays(makeIsoDate(core.date), DAYS),
      minuteOfDay: P.zero,
    },
  });
  while (packet.kind !== "complete" && !found) {
    if (packet.kind === "stop") {
      open();
      if (found) break;
      packet = resumePlayerV1(core, { kind: "stop", pauseId: packet.pauseId });
    } else
      // As the bench plays a day: the character makes its own pick (on a
      // school day, school), so the classmates are theirs.
      packet = resumePlayerV1(core, {
        kind: "own-choice",
        pauseId: packet.pauseId,
      });
  }
  open();
  return found;
}

it(`a last-day binding includes the player on the last day of school (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(seed, `school-goodbye:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core, director } = world;
    const personId = core.playerId as PersonId;
    const hit = lastDay(core, director, personId);
    if (!hit) {
      tried.push(`${where}: no last school day in ${DAYS} days`);
      continue;
    }
    const { entry, moment } = hit;
    expect(moment.label, where).toBe(LABEL);
    expect(
      entry.bindings
        .find((b) => b.typeKey === TYPE_KEY)
        ?.roles.some((r) => r.personIds.includes(personId)),
      where,
    ).toBe(true);
    return;
  }
  throw new Error(
    `no drawn place reached the player's last school day: ${tried.join("; ")} (seed ${seed})`,
  );
}, 3_600_000);
