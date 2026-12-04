import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { ageOn } from "../../../src/core2/counted-groups";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import {
  inSchoolClassOn,
  pastSchoolClassOn,
} from "../../../src/core2/school-class";
import { SCHOOL_MODULE_ID } from "../../../src/core2/school-measures";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { classmatesOf } from "../../../src/director/school";
import type { Director } from "../../../src/director/ledger";

// One rule for who is in school (CTO, Dec 4, row 2): whoever the yearly
// outcome counts in this year's class gets school days and an attendance row
// until graduation. The yearly outcome sorts people into a grade by their age
// on the school year's first day (September 1), so a life started at 18 whose
// birthday falls from September 2, 2006 to January 20, 2007 was 17 when the
// year began and is a senior in January, though 18 now. They are played to
// the year's end as the bench plays it.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const PLACES = 3;
const ATTEMPTS = PLACES + 4;
const DAYS = 200;
// Birthdays inside the class (September 2, 2006 to January 20, 2007), one for each place drawn; the
// player at 18 born earlier left school before the game began.
const BIRTHDAYS = ["2006-12-01", "2006-10-15", "2007-01-10", "2006-09-02"];
const LABEL = "circumstance:school-last-day";

it("over the summer the class counted is the one about to begin", () => {
  // Born December 1, 2006: a senior in the 2024 class, graduated by August 2025.
  expect(inSchoolClassOn("2006-12-01", "2025-05-01", 5)).toBe(true);
  expect(inSchoolClassOn("2006-12-01", "2025-08-01", 5)).toBe(false);
  expect(pastSchoolClassOn("2006-12-01", "2025-08-01")).toBe(true);
  expect(pastSchoolClassOn("2006-12-01", "2025-05-01")).toBe(false);
  // Born December 1, 2007: a senior in the 2025 class, a child on August 1, 2025 and in school on September 2.
  expect(inSchoolClassOn("2007-12-01", "2025-08-01", 5)).toBe(true);
  expect(inSchoolClassOn("2007-12-01", "2025-09-02", 5)).toBe(true);
  expect(pastSchoolClassOn("2007-12-01", "2025-08-01")).toBe(false);
});

type Attended = { date?: string; year?: number; schoolId?: string };

/** Plays the player's own picks until the director stages the last-day scene or the days run out. */
function playToLastDay(
  core: CoreState,
  director: Director,
  personId: PersonId,
): { staged: string | null; row: Attended | undefined } {
  core.focusPersonIds.add(personId);
  director.watch(core, personId);
  const book = director.ledger.people.get(personId)!;
  const table = coreAPI(core).moduleState(SCHOOL_MODULE_ID).table("attended");
  let staged: string | null = null;
  const open = () => {
    for (const entry of book.schedule) {
      const moment = book.momentsById.get(entry.momentId);
      if (
        moment?.label === LABEL &&
        entry.bindings.some((row) => row.typeKey === "last-day")
      )
        staged = moment.date;
    }
  };
  let packet = advancePlayerV1(core, {
    controlledPersonId: personId,
    through: {
      date: addDays(makeIsoDate(core.date), DAYS),
      minuteOfDay: P.zero,
    },
  });
  while (packet.kind !== "complete" && !staged) {
    if (packet.kind === "stop") {
      open();
      if (staged) break;
      packet = resumePlayerV1(core, { kind: "stop", pauseId: packet.pauseId });
    } else
      packet = resumePlayerV1(core, {
        kind: "own-choice",
        pauseId: packet.pauseId,
      });
  }
  open();
  return {
    staged,
    row: table.get(personId) as unknown as Attended | undefined,
  };
}

it(`a life started at 18 in this year's class reaches the last school day with classmates at ${PLACES} drawn places (seed ${seed})`, () => {
  setBookkeeping(false);
  const reached: string[] = [];
  const passedOver: string[] = [];
  for (
    let attempt = 0;
    reached.length < PLACES && attempt < ATTEMPTS;
    attempt += 1
  ) {
    const place = drawPlace(seed, `school-class:${attempt}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const personId = core.playerId as PersonId;
    const me = core.people.get(personId)!;
    coreAPI(core).chooseIdentityV1(personId, {
      givenName: me.givenName,
      familyName: me.familyName,
      birthDate: makeIsoDate(BIRTHDAYS[attempt % BIRTHDAYS.length]!),
      looks: {},
    });
    const born = core.people.get(personId)!.birthDate;
    // The player is 18 on the first day and 17 when the school year began.
    expect(ageOn(born, core.date), `${where}: born ${born}`).toBe(18);
    expect(ageOn(born, "2024-09-01"), `${where}: born ${born}`).toBe(17);
    const { staged, row } = playToLastDay(core, director, personId);
    if (!staged || !row) {
      passedOver.push(`${where}: no last school day in ${DAYS} days`);
      continue;
    }
    expect(row.year, `${where}: the school year the row is for`).toBe(2024);
    expect(
      row.date! <= staged,
      `${where}: the last row ${row.date} is on or before the staged day ${staged}`,
    ).toBe(true);
    expect(
      classmatesOf(core, personId).length,
      `${where}: classmates`,
    ).toBeGreaterThan(0);
    reached.push(where);
  }
  // The places reached and passed over, for the pull request body: SCENE_LOG=<file>.
  if (process.env.SCENE_LOG)
    writeFileSync(
      process.env.SCENE_LOG,
      `seed ${seed}\nreached:\n${reached.join("\n")}\npassed over:\n${passedOver.join("\n")}\n`,
    );
  expect(reached.length, `places passed over: ${passedOver.join("; ")}`).toBe(
    PLACES,
  );
}, 3_600_000);
