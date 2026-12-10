/**
 * The player leaves their job by their own press (Leave this job; owner, Nov 14). In the played world
 * at a drawn place: the player holds a job from the start, or applies for the openings in town by their
 * own press (Apply) and takes the job offered through the jobs engine; works it, then
 * quits through `quitJob`, the call the bench's Leave this job button makes. Shown: the household's
 * cash and the employer's staffing before and after, that the pay stops, that the employer opens the
 * role again, and that the director reads the end as a job left (never a lost one) and stages no talk.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";
import { personCard } from "../../../src/bench/card";
import {
  applyForOpeningAs,
  leaveJobAs,
  openingsView,
} from "../../../src/bench/openings";
import {
  acceptJobOffer,
  jobLeaveBlock,
  jobOffersFor,
  JOBS_MODULE_ID,
} from "../../../src/core2/modules/jobs";

// Drawn (drawn-place-tests): places are drawn from this run's seed until the player holds a job from the
// start that a worker leaves (not a business they own or a public post) or is offered one within
// three months; every place passed over is named. QUIT_JOB_SEED=<seed> replays a run.
const SEED = process.env.QUIT_JOB_SEED || randomBytes(8).toString("hex");
/** How many places a run draws, at most, to find a player with a job to leave. */
const ATTEMPTS = 3;
/**
 * How long a place is played for an offer before it is passed over: three months. With the player
 * applying, offers came in the first or second month at each place drawn (Dec 10); three places at
 * this wait plus the rest of the test fit the limit.
 */
const OFFER_WEEKS = 12;

describe(
  `the player leaves a job by their own press (seed ${SEED})`,
  { timeout: 300_000 },
  () => {
    it("ends the pay, opens the role again and is read as a job left", () => {
      setBookkeeping(false);
      const passedOver: string[] = [];
      let found: {
        place: ReturnType<typeof drawPlace>;
        world: ReturnType<typeof buildBenchWorld>;
      } | null = null;
      for (let attempt = 0; attempt < ATTEMPTS && !found; attempt += 1) {
        const place = drawPlace(`${SEED}:${attempt}`, "player-quits-job");
        const world = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        });
        const api = coreAPI(world.core);
        const playerId = world.core.playerId!;
        const working = () => Boolean(world.core.people.get(playerId)?.jobId);
        // A business the player owns or a public post is not left by this press. The business
        // module names its owners in the first days, so a job held from the start is read a week in.
        if (working())
          advanceCore(world.core, addDays(makeIsoDate(world.core.date), 7));
        const held = working() ? jobLeaveBlock(api, playerId) : null;
        const offered = () => jobOffersFor(api, playerId).length > 0;
        // An employer offers the player a job they applied for, or one where someone they know
        // speaks for them (owner, Nov 16: "I didn't even apply for one"): each month the player
        // applies for every opening in town, as the Apply button does.
        if (!working())
          for (let weeks = 0; weeks < OFFER_WEEKS && !offered(); weeks += 4) {
            for (const opening of openingsView(world.core, playerId).openings)
              if (!opening.applied)
                applyForOpeningAs(world.core, opening.recordId);
            advanceCore(world.core, addDays(makeIsoDate(world.core.date), 28));
          }
        if (held)
          passedOver.push(
            `${place.name} (${place.key}), seed ${place.seed}: the player's job is ${held === "owner" ? "a business they own" : "a public post"}`,
          );
        else if (working() || offered()) found = { place, world };
        else
          passedOver.push(
            `${place.name} (${place.key}), seed ${place.seed}: no offer by ${world.core.date}`,
          );
      }
      if (passedOver.length)
        console.log(`quit-job: passed over ${passedOver.join("; ")}`);
      expect(
        found,
        `no player with a job to leave in ${ATTEMPTS} draws (seed ${SEED}); passed over ${passedOver.join("; ")}`,
      ).not.toBeNull();
      const { place, world } = found!;
      const { core, director } = world;
      const api = coreAPI(core);
      const playerId = core.playerId!;
      // A job held from the start was made by the same engine's hire; one offered is taken here,
      // and the taking is checked.
      if (!core.people.get(playerId)!.jobId) {
        const offer = jobOffersFor(api, playerId)[0]!;
        console.log(
          `quit-job: ${place.name} (${place.key}), offer ${offer.id}`,
        );
        expect(acceptJobOffer(api, offer.id)).toBe(true);
      } else
        console.log(
          `quit-job: ${place.name} (${place.key}), working from the start`,
        );
      const player = core.people.get(playerId)!;
      const jobId = player.jobId!;
      // Work it a month.
      const cashAtHire = player.liquidMinor;
      advanceCore(core, addDays(makeIsoDate(core.date), 30));
      console.log(
        `quit-job: a month at work moved the player's cash ${player.liquidMinor - cashAtHire}`,
      );
      expect(player.jobId).toBe(jobId);
      // Press it on whatever day it is, a day already worked included: the shift stands and is paid,
      // and the job's end date is then tomorrow.
      const workedToday =
        core.work.lastAttendanceByJob.get(jobId)?.date === core.date;
      expect(jobLeaveBlock(api, playerId)).toBeNull();
      expect(personCard(core, playerId).job?.leave).toBeNull();

      const org = core.jobs.get(jobId)!.organizationId;
      const state = () => {
        const t = api.moduleState(JOBS_MODULE_ID);
        return {
          // The player's household: everyone living there, the player's own cash first.
          household: [...core.people.values()]
            .filter((p) => p.householdId === player.householdId)
            .reduce((sum, p) => sum + p.liquidMinor, 0),
          own: player.liquidMinor,
          staff: [...(core.finance.jobsByOrganization.get(org) ?? [])].filter(
            (id) => core.jobs.get(id)?.endsAt === undefined,
          ).length,
          need: (t.table("employers").get(org) as { need?: number } | undefined)
            ?.need,
          open: (
            t.table("positions").rows() as {
              organizationId: string;
              status: string;
            }[]
          ).filter((r) => r.organizationId === org && r.status === "open")
            .length,
        };
      };
      core.focusPersonIds.add(playerId);
      director.watch(core, playerId);
      // Days as the bench plays them: the player's own clock, the character making its own pick.
      const play = (days: number) => {
        let packet = advancePlayerV1(core, {
          controlledPersonId: playerId,
          through: {
            date: addDays(makeIsoDate(core.date), days),
            minuteOfDay: P.zero,
          },
        });
        while (packet.kind !== "complete")
          packet = resumePlayerV1(core, {
            kind: packet.kind === "stop" ? "stop" : "own-choice",
            pauseId: packet.pauseId,
          });
      };
      const before = state();
      const pressed = core.date;
      const result = leaveJobAs(core, playerId);
      console.log(
        `quit-job: before ${JSON.stringify(before)}; ${JSON.stringify(result)}; after ${JSON.stringify(state())}`,
      );
      expect(result.left).toBe(true);
      expect(player.jobId).toBeUndefined();
      expect(core.jobs.get(jobId)!.endsAt).toBe(
        workedToday ? addDays(makeIsoDate(core.date), 1) : core.date,
      );
      console.log(`quit-job: worked that day ${workedToday}`);
      expect(personCard(core, playerId).job).toBeUndefined();
      // The director reads the end as a job left, never a job lost.
      expect(api.knows(playerId, `job:${jobId}:status`)?.sourceId).toBe(
        `jobs:left-work:${core.date}`,
      );
      const change = api
        .moduleState(JOBS_MODULE_ID)
        .table("changes")
        .get(result.left ? result.id : "") as
        { kind: string; decidedBy: string } | undefined;
      expect(change).toMatchObject({ kind: "left-work", decidedBy: playerId });
      const after = state();
      expect(after.staff).toBe(before.staff - 1);
      expect(after.need).toBeGreaterThan(before.need!);
      // The day after, as the bench plays it: the director reads a job left, never a job lost, and
      // stages no talk from it: jobs happen in the background (owner, Nov 24: "they just need to
      // happen in the background so your character can get money").
      play(3);
      const book = director.ledger.people.get(playerId)!;
      const moments = [...book.momentsById.values()].map((m) => m.label);
      console.log(
        `quit-job: moments ${JSON.stringify(moments.filter((l) => l.startsWith("money:")))}`,
      );
      expect(moments).toContain("money:job-left");
      expect(moments).not.toContain("money:job-ended");
      const left = [...book.momentsById.values()].find(
        (m) => m.label === "money:job-left",
      )!;
      // The Journal tells it (a line with no one cast), and no talk is staged.
      expect(
        book.schedule
          .filter((row) => row.momentId === left.id)
          .flatMap((row) => row.bindings.map((b) => b.typeKey)),
        "no talk is staged from the job left",
      ).toEqual([]);
      // Pay stops: no shift is worked at the job after the day it ended, and its work commitment ends
      // that day. (Pay for days already worked is still owed and paid in arrears, as for any leaver.)
      const pressedOn = pressed;
      play(35);
      const later = state();
      console.log(`quit-job: after 35 days ${JSON.stringify(later)}`);
      const lastShift = core.work.lastAttendanceByJob.get(jobId)?.date;
      expect(lastShift === undefined || lastShift <= pressedOn).toBe(true);
      for (const id of core.work.commitmentsByPerson.get(playerId) ?? [])
        if (core.work.commitments.get(id)!.jobId === jobId)
          expect(core.work.commitments.get(id)!.endsAt).toBe(pressedOn);
      expect(player.jobId).toBeUndefined();
    });
  },
);
