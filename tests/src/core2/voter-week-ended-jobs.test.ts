/**
 * A named voter's week holds the work they still have. A commitment that has
 * ended takes no hours from it, as for a counted resident; counting it read
 * someone who had lost their job as too busy to vote. The place is drawn from
 * all 56 and named; VOTER_WEEK_SEED replays one.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { weeklyWorkOf } from "../../../src/core2/modules/voting";

it("leaves an ended job out of a voter's week", () => {
  const seed = process.env.VOTER_WEEK_SEED || randomBytes(8).toString("hex");
  const passedOver: string[] = [];
  for (let draw = 0; draw < 6; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "voter-week");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    setBookkeeping(false);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const ended = () =>
      [...core.work.commitments.values()].filter(
        (row) =>
          row.endsAt !== undefined &&
          row.endsAt <= core.date &&
          row.expectedWeeklyMinutes > 0 &&
          core.people.get(row.personId)?.alive,
      );
    for (let day = 0; day < 180 && !ended().length; day += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const row = ended()[0];
    if (!row) {
      passedOver.push(`${where}: nobody named left a job in 180 days`);
      continue;
    }
    const running = [...core.work.commitments.values()]
      .filter(
        (other) =>
          other.personId === row.personId &&
          (other.endsAt === undefined || other.endsAt > core.date),
      )
      .reduce((sum, other) => sum + other.expectedWeeklyMinutes, 0);
    expect(weeklyWorkOf(core, row.personId), `${where}: ${row.id}`).toBe(
      running,
    );
    console.log(
      `voter's week: ${where}; ${row.personId} left ${row.jobId} on ${row.endsAt} and has ${running} minutes a week left; ${ended().length} ended jobs on record`,
    );
    return;
  }
  throw new Error(
    `seed ${seed}: no drawn place had a named person leave a job: ${passedOver.join("; ")}`,
  );
}, 600_000);
