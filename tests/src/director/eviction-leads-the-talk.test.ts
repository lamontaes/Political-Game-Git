/**
 * Hard news of a person's own life leads their talk (Words lead, Nov 14,
 * 2026: "a relative put out that day who opens on consumer loan interest or
 * defense spending"). A relative put out of their home opens the talk with
 * it, whatever else the day's news weighs for them. Played in places drawn
 * from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one; the places
 * the fault was found in, Kings, Illinois and Baltic, Connecticut, no longer
 * hold the case): a place where no relative of the player is put out within
 * 120 days is named and passed over.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { familyFactsOf } from "../../../src/core2/modules/people";
import { drawPlace } from "../../../scripts/core2-year/place";
import { openConversation } from "../../../src/director/conversation";

const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 5;
const WANTED = 1;

it(
  `a relative put out of their home tells it first (seed ${SEED})`,
  { timeout: 300_000 },
  () => {
    setBookkeeping(false);
    const tried: string[] = [];
    let proved = 0;
    for (let draw = 0; draw < DRAWS && proved < WANTED; draw += 1) {
      const place = drawPlace(`${SEED}:${draw}`, "eviction-talk");
      const name = `${place.name} (${place.key}), seed ${place.seed}`;
      const world = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const { core, director } = world;
      const playerId = world.playerId!;
      const checked: string[] = [];
      for (let day = 0; day < 120 && !checked.length; day += 1) {
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
        const cases = coreAPI(core).moduleState("housing").table("cases");
        for (const row of cases.rows() as unknown as {
          id: string;
          stage?: string;
          householdId: string;
        }[]) {
          if (row.stage !== "removed") continue;
          const household = core.households.get(row.householdId);
          const adult = household?.memberIds.find((id) => {
            const person = core.people.get(id);
            return (
              !!person?.alive &&
              id !== playerId &&
              ageOnDate(
                makeIsoDate(person.birthDate),
                makeIsoDate(core.date),
              ) >= 18 &&
              // A relative of the player (the household of someone they know).
              !!familyFactsOf(core.people.get(playerId)!).get(id)
            );
          });
          if (!adult || checked.includes(adult)) continue;
          checked.push(adult);
          const talk = openConversation(core, playerId, adult, { director });
          expect(
            talk.lines.some((line) => line.kind === "eviction"),
            `${name}: ${adult} on ${core.date} opened ${talk.lines.map((line) => line.text).join(" / ")}`,
          ).toBe(true);
        }
      }
      if (!checked.length) {
        tried.push(`${name}: no relative put out in 120 days`);
        continue;
      }
      proved += 1;
      process.stdout.write(
        `EVICTION TALK ${name}: ${checked.length} relative put out; passed over: ${tried.join("; ") || "none"}\n`,
      );
    }
    expect(
      proved,
      `no drawn place put a relative of the player out (seed ${SEED}): ${tried.join("; ")}`,
    ).toBeGreaterThan(0);
  },
);
