import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  HOUSING_MODULE_ID,
  NOTICE_SERVED_EVENT,
} from "../../../src/core2/modules/housing";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import { coreAPI } from "../../../src/core2/state";
import type { ScheduleEntry } from "../../../src/director/scheduling";

// The day the landlord serves the player's household notice to pay or leave
// (the housing engine's notice record, circumstance row notice-home), someone
// they live with brings it to them at home: what is owed and the day it is
// due, from the record. The player's answer is written back, and a promise to
// pay is kept on its record and told in their journal.
//
// Who the landlord serves is the housing engine's own weighing of months
// owed and months late, so the test first plays a drawn place's year to learn
// which household of two or more it serves, then plays the same world again
// as an adult of that household (as Advanced lets the player pick a
// resident), through the player's clock, to the day of the notice.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const ATTEMPTS = 6;
const DAYS = 330;
const MONTH = 30;
const LABEL = "circumstance:notice-home";

interface CaseRow {
  householdId: string;
  counted?: boolean;
  noticeAt: string;
}

it(`a notice to pay or leave is talked over at home, from the record (seed ${seed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  try {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const place = drawPlace(seed, `notice-home:${attempt}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const build = () =>
        buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
      // The year as it plays: the first full household of two or more the
      // landlord serves, and the day.
      const first = build();
      // A month at a time, stopping at the first household the landlord
      // serves, so a year is not played where a few weeks show one.
      // Only the played town's own households: a household of an official
      // filled in from elsewhere is not one the player's town lives beside.
      const townHouseholds = new Set(
        first.residents.map((row) => row.householdId),
      );
      const firstServed = () =>
        (
          coreAPI(first.core)
            .moduleState(HOUSING_MODULE_ID)
            .table("cases")
            .rows() as unknown as CaseRow[]
        )
          .filter(
            (row) =>
              !row.counted &&
              townHouseholds.has(row.householdId) &&
              (first.core.households.get(row.householdId)?.memberIds.length ??
                0) > 1,
          )
          .sort((a, b) => a.noticeAt.localeCompare(b.noticeAt))[0];
      let served: CaseRow | undefined;
      for (let played = 0; played < DAYS && !served; played += MONTH) {
        advanceCore(first.core, addDays(makeIsoDate(first.core.date), MONTH));
        served = firstServed();
      }
      if (!served) {
        tried.push(`${where}: no household of two served notice`);
        continue;
      }
      // The same world, played again without a player up to the day before
      // the notice (the clock for one person is only needed around it), then
      // as an adult of that household through the player's clock.
      const { core, director } = build();
      advanceCore(core, addDays(makeIsoDate(served.noticeAt), -1));
      const start = makeIsoDate(core.date);
      const personId = (
        core.households.get(served.householdId)?.memberIds ?? []
      ).find((id) => {
        const row = core.people.get(id);
        return (
          row?.alive &&
          row.tier !== "husk" &&
          ageOnDate(makeIsoDate(row.birthDate), start) >= 18
        );
      });
      if (!personId) {
        tried.push(`${where}: no adult in ${served.householdId}`);
        continue;
      }
      core.focusPersonIds.add(personId);
      director.watch(core, personId);
      const book = director.ledger.people.get(personId)!;
      let entry: ScheduleEntry | undefined;
      const open = () => {
        entry ??= book.schedule.find(
          (row) => book.momentsById.get(row.momentId)?.label === LABEL,
        );
      };
      let packet = advancePlayerV1(core, {
        controlledPersonId: personId,
        through: {
          date: addDays(makeIsoDate(served.noticeAt), 2),
          minuteOfDay: P.zero,
        },
      });
      while (packet.kind !== "complete" && !entry) {
        if (packet.kind === "stop") {
          open();
          if (entry) break;
          packet = resumePlayerV1(core, {
            kind: "stop",
            pauseId: packet.pauseId,
          });
        } else
          packet = resumePlayerV1(core, {
            kind: "own-choice",
            pauseId: packet.pauseId,
          });
      }
      open();
      if (!entry) {
        tried.push(
          `${where}: ${served.householdId}, served ${served.noticeAt} in the year, not talked over as ${personId}`,
        );
        continue;
      }
      const moment = book.momentsById.get(entry.momentId)!;
      const record = core.durableLog.get(moment.causeId);
      expect(record?.kind, where).toBe(NOTICE_SERVED_EVENT);
      return;
    }
    throw new Error(
      `no drawn place talked over a notice: ${tried.join("; ")} (seed ${seed})`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 3_600_000);
