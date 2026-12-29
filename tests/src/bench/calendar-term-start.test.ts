import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { calendarItems } from "../../../src/bench/calendar";
import { buildBenchWorld } from "../../../src/bench/world";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { allContests } from "../../../src/core2/modules/elections";
import { resultOf } from "../../../src/core2/modules/voting";

// Winning an office puts the day its term starts on the winner's calendar, as
// the office's name (owner: nothing told the player a January 1 term was
// coming). A place is drawn from all 56 on a seed nobody chose.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

describe("a won office's first day is on the calendar", () => {
  it("dates the term for the winner and for nobody who lost", () => {
    const passedOver: string[] = [];
    let seen = false;
    for (let draw = 0; draw < 8 && !seen; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "calendar-term");
      const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      for (let week = 0; week < 60 && !seen; week += 1) {
        advanceCore(core, addDays(makeIsoDate(core.date), 7));
        for (const contest of allContests(api)) {
          const result = resultOf(api, contest.id);
          const winner = result?.winnerId;
          if (!winner || !core.people.has(winner)) continue;
          if (contest.officeId === "office:US:president") continue;
          if (!result.takesOffice || result.takesOffice <= core.date) continue;
          const loser = Object.keys(result.totals).find(
            (id) => id !== winner && core.people.has(id),
          );
          if (!loser) continue;
          const dated = (personId: string) =>
            calendarItems(core, personId).filter(
              (item) =>
                item.kind === "takes-office" &&
                item.recordIds.includes(result.id),
            );
          expect(dated(winner), where).toEqual([
            {
              date: result.takesOffice,
              kind: "takes-office",
              line: contest.title,
              label: "",
              name: contest.title,
              own: true,
              recordIds: [result.id],
            },
          ]);
          expect(dated(loser), `${where}: the loser`).toEqual([]);
          process.stdout.write(
            `${where}: ${contest.title} starts ${result.takesOffice}\n`,
          );
          seen = true;
          break;
        }
      }
      if (!seen) passedOver.push(`${where}: no contested win waiting to start`);
    }
    expect(seen, passedOver.join("; ")).toBe(true);
  }, 900_000);
});
