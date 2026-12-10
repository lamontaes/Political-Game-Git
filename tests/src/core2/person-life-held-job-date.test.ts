/**
 * A job held when the years before the run opened, but begun earlier, is told on the day it began and
 * not on the window's first day, which is only where the run's records start (queue.md, the Dec. 3
 * triage list, #10343). The place is drawn, and a place where nobody held a job at the window's start
 * is named and passed over. Replay with GOLDEN_PATH_SEED.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { openWholePast } from "../../../src/core2/modules/people";
import { lifeOf } from "../../../src/core2/person-life";

const DRAWS = 6;
const PEOPLE = 400;

it("tells a job held at the window's start on the day it began", () => {
  setBookkeeping(false);
  const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
  const passedOver: string[] = [];
  let judged: string | undefined;
  for (let draw = 0; draw < DRAWS && !judged; draw++) {
    const place = drawPlace(seed, `held-job-date-${draw}`);
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    process.stdout.write(
      `held-job-date: GOLDEN_PATH_SEED=${seed}, draw ${draw}: ${where}\n`,
    );
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    let held = 0;
    for (const person of [...core.people.values()].slice(0, PEOPLE)) {
      if (!person.alive) continue;
      openWholePast(core, person.id);
      for (const event of lifeOf(core, person.id)) {
        if (event.life !== "work" || event.what !== "job-started") continue;
        if (event.facts?.how !== "before-the-run") continue;
        held++;
        expect(
          event.date,
          `${where}, ${person.id}, ${event.id}, ${event.record}, ${event.from}`,
        ).toBe(event.facts.startedAt);
      }
    }
    if (held > 0) judged = `${where} (${held} held jobs)`;
    else passedOver.push(where);
  }
  process.stdout.write(
    `held-job-date: judged ${judged ?? "none"}; passed over: ${passedOver.join("; ") || "none"}\n`,
  );
  expect(
    judged,
    `nobody held a job at the window's start in any of ${DRAWS} places; passed over: ${passedOver.join("; ")}`,
  ).toBeDefined();
}, 900000);
