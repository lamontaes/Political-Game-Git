/**
 * The person the player controls is never hired by the engine's own choice
 * (owner, Oct 14: the controlled person is never auto-answered). In the
 * played world, in a random place from all 56: an employer that picks the
 * player makes an offer and holds the position; the player's acceptance is
 * what hires them, and nothing else does. Seed and place from
 * GOLDEN_PATH_SEED (random when unset), printed.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { openingsView } from "../../../src/bench/openings";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  acceptJobOffer,
  applyForOpening,
  quitJob,
  jobOffersFor,
  JOBS_MODULE_ID,
  type JobOfferRow,
} from "../../../src/core2/modules/jobs";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

describe("the player's job offers", { timeout: 900_000 }, () => {
  it("an employer offers the player a job on their application and only the player's acceptance hires them", () => {
    setBookkeeping(false);
    // Whether an employer picks the player in eight weeks is the town's to
    // decide: draw towns until one does.
    const tried: string[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const place = drawPlace(
        attempt ? `${seed}:${attempt}` : seed,
        "player-job-offers",
      );
      console.log(`player-job-offers: place ${place.key}, seed ${seed}`);
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const playerId = core.playerId!;
      // Only a player out of work is open to offers: a player with a job leaves it
      // by their own press (the jobs sheet's Leave this job, `quitJob`).
      if (core.people.get(playerId)!.jobId) quitJob(api, playerId);
      const before = core.people.get(playerId)!.jobId;
      const listed = new Map<string, number>();
      const listedOn = new Map<string, string>();
      // Eight weeks at a time for up to a year, until an employer picks them
      // (a town's openings and the player's fit decide when, if at all).
      for (let weeks = 0; weeks < 52; weeks += 8) {
        // The player applies to the openings in their town: an offer needs a cause (owner, Nov 16).
        // The player applies from the Jobs list: the openings in their own
        // town, each at the pay the list shows them, which the call must match.
        for (const row of openingsView(core, playerId).openings) {
          listed.set(row.recordId, row.hourlyMinor);
          listedOn.set(row.recordId, core.date);
          applyForOpening(api, row.recordId);
        }
        advanceCore(core, addDays(makeIsoDate(core.date), 8 * 7));
        if (jobOffersFor(api, playerId).length) break;
      }

      const jobs = api.moduleState(JOBS_MODULE_ID);
      const offers = jobs.table("offers").rows() as unknown as JobOfferRow[];
      const changes = (
        jobs.table("changes").rows() as unknown as {
          personId: string;
          kind: string;
          jobId: string;
        }[]
      ).filter((row) => row.personId === playerId);
      const hires = changes.filter((row) => row.kind === "hire");
      // Nothing answered for the player: no hire. The player never gains a job
      // they did not apply for; if the job they began with is gone, the record
      // of why (a layoff, a closure, a quit) is on the jobs changes table.
      expect(hires).toEqual([]);
      const now = core.people.get(playerId)!.jobId;
      if (now !== before) {
        expect(now, `the player holds ${now} after ${before}`).toBeUndefined();
        expect(
          changes.filter((row) => row.jobId === before),
          `${before} ended with no layoff, closure or quit on record`,
        ).not.toEqual([]);
      }
      console.log(
        `player-job-offers: ${offers.length} offer(s): ${offers.map((row) => `${row.id} ${row.status}`).join(", ")}`,
      );
      const open = jobOffersFor(api, playerId);
      if (!open.length) {
        tried.push(`${place.name} (${place.key})`);
        continue;
      }
      // Each pending offer holds its position for the player alone.
      for (const row of open)
        expect(
          (
            jobs.table("positions").get(row.positionId) as {
              offeredTo?: string;
            }
          ).offeredTo,
        ).toBe(playerId);
      const offer = open[0]!;
      // The call offers the pay the Jobs list shows the player for that
      // opening when the call comes.
      const shown = openingsView(core, playerId).openings.find(
        (row) => row.recordId === offer.positionId,
      );
      expect(
        shown,
        `${offer.positionId} is not on the Jobs list`,
      ).toBeDefined();
      expect(
        offer.hourlyMinor,
        `${offer.id} offered a different pay than the Jobs list shows`,
      ).toBe(shown!.hourlyMinor);
      // A call above the pay listed when the player applied comes only from an
      // employer that raised the unfilled opening's pay since (the position's
      // raisedOn; place 4963240, seed d9e16b44…: listed to the player at 19.73
      // an hour, the posting raised from 17.97 to 25.54 on May 1, the call on
      // May 5 at 28.04).
      if (offer.hourlyMinor !== listed.get(offer.positionId)) {
        const position = jobs
          .table("positions")
          .get(offer.positionId) as unknown as { raisedOn?: string };
        expect(
          (position.raisedOn ?? "") >= listedOn.get(offer.positionId)!,
          `${offer.id} offered ${offer.hourlyMinor} after a listing of ${listed.get(offer.positionId)} with no raise since ${listedOn.get(offer.positionId)}`,
        ).toBe(true);
      }
      expect(acceptJobOffer(api, offer.id)).toBe(true);
      const job = core.jobs.get(core.people.get(playerId)!.jobId!)!;
      expect(job.organizationId).toBe(offer.organizationId);
      expect(job.hourlyMinor).toBe(offer.hourlyMinor);
      expect(
        (jobs.table("offers").get(offer.id) as unknown as JobOfferRow).status,
      ).toBe("accepted");
      // The job the player takes is full time (owner, Nov 24: "it should be 40
      // hours a week, 9 to 5"): the record says forty hours, Monday to Friday,
      // nine to five, and the day's pay is the hour's pay times those hours.
      const commitment = core.work.commitments.get(
        `work-commitment:${job.id}`,
      )!;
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
      console.log(
        `player-job-offers: accepted ${offer.id} as ${job.id}: ${job.hoursDaily * api.parameter("daysPerWeek")} hours a week, ${job.wageDailyMinor} a day at ${job.hourlyMinor} an hour`,
      );
      return;
    }
    throw new Error(
      `no drawn town made the player a job offer (seed ${seed}): ${tried.join("; ")}`,
    );
  });
});
