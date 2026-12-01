/**
 * The job the player holds when they are picked takes the full-time week
 * (owner, Nov 24: "it should be 40 hours a week, 9 to 5"), the way a job they
 * are hired into does; other people's jobs keep their own hours. In the played
 * world in a random place from all 56; the seed is printed (GOLDEN_PATH_SEED
 * fixes it). The picked person is a worker of the town, an edge case that
 * proves the call; the hire path is proved in jobs-player-offers.test.ts.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { coreAPI } from "../../../src/core2/state";
import { giveControlledJobFullWeek } from "../../../src/core2/modules/jobs";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

describe("the job the player starts with", { timeout: 900_000 }, () => {
  it("takes a Monday-to-Friday, nine-to-five week of forty hours and leaves everyone else's hours", () => {
    setBookkeeping(false);
    const place = drawPlace(seed, "player-job-week");
    console.log(`player-job-week: place ${place.key}, seed ${seed}`);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const workers = [...core.people.values()].filter(
      (person) =>
        person.jobId &&
        core.jobs.get(person.jobId)?.endsAt === undefined &&
        [...(core.work.commitmentsByPerson.get(person.id) ?? [])].length > 0,
    );
    expect(workers.length, "workers in the opening").toBeGreaterThan(1);
    const [picked, other] = workers as [
      (typeof workers)[number],
      (typeof workers)[number],
    ];
    const otherHours = core.jobs.get(other.jobId!)!.hoursDaily;
    (core as { playerId?: string }).playerId = picked.id;
    giveControlledJobFullWeek(api, picked.id);
    const job = core.jobs.get(picked.jobId!)!;
    const commitment = [...core.work.commitmentsByPerson.get(picked.id)!]
      .map((id) => core.work.commitments.get(id)!)
      .find((row) => row.jobId === job.id && row.endsAt === undefined)!;
    expect(job.hoursDaily * api.parameter("daysPerWeek")).toBeCloseTo(40, 6);
    expect(commitment.expectedWeeklyMinutes).toBe(40 * 60);
    expect(commitment.slots.length).toBe(5);
    for (const slot of commitment.slots) {
      expect(slot.startMinute).toBe(9 * 60);
      expect(slot.minutes).toBe(8 * 60);
    }
    expect(job.wageDailyMinor).toBe(
      Math.round(job.hourlyMinor! * job.hoursDaily),
    );
    expect(core.jobs.get(other.jobId!)!.hoursDaily).toBe(otherHours);
    console.log(
      `player-job-week: ${job.id} ${job.hoursDaily * api.parameter("daysPerWeek")} hours a week, ${job.wageDailyMinor} a day at ${job.hourlyMinor} an hour`,
    );
  });
});
