/**
 * Jobs happen in the background (owner, Nov 24: "they just need to happen in the background so
 * your character can get money"). A life in a drawn place takes a job and works it (the employer's
 * payroll pays the player), loses it to the employer's own layoff, takes another and leaves it by
 * the player's own press. The director stages no talk from any of it: no layoff scene, no
 * laid-off friend's call, no last day at work, and no job's end binds a scene. The jobs engine
 * records each end; the Journal tells it.
 *
 * The bench world, in places drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins the
 * draw). A draw with no job offered in its first year is passed over and named.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { leaveJobAs, openingsView } from "../../../src/bench/openings";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  acceptJobOffer,
  applyForOpening,
  JOBS_MODULE_ID,
  jobLeaveBlock,
  jobOffersFor,
  layOffWorker,
} from "../../../src/core2/modules/jobs";
import { coreAPI } from "../../../src/core2/state";
import { P } from "../../../src/core2/parameters";
import { advancePlayerV1, resumePlayerV1 } from "../../../src/core2/player-v1";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 60;
const BUILDS = 4;
/** The scenes the jobs ruling deleted: the layoff talk and the laid-off friend's call. */
const DELETED = ["layoff", "reach-out"];
/** A job's end tells the Journal; none of these moments binds a talk of any kind. */
const JOB_ENDS = ["money:job-lost", "money:job-left", "money:job-ended"];

it(`a job started, lost and left stages no talk, and the money moves (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  try {
    let builds = 0;
    let lost = 0;
    let left = 0;
    let paid = 0;
    for (let draw = 0; draw < DRAWS && builds < BUILDS; draw += 1) {
      const place = drawPlace(`${seed}:${draw}`, "jobs-background");
      const where = `${place.name} (${place.key}), seed ${seed} draw ${draw}, world seed ${place.seed}`;
      const { core, director } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      builds += 1;
      const api = coreAPI(core);
      const playerId = core.playerId!;
      const player = core.people.get(playerId)!;
      core.focusPersonIds.add(playerId);
      director.watch(core, playerId);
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
      const talks = () => {
        const book = director.ledger.people.get(playerId)!;
        const moments = new Map(
          [...book.momentsById.values()].map((m) => [m.id, m.label] as const),
        );
        return book.schedule.flatMap((row) =>
          row.bindings.map((b) => ({
            type: b.typeKey,
            moment: moments.get(row.momentId) ?? "",
          })),
        );
      };
      // The player applies for every opening in town each week, the way dev mode's apply route
      // does, and takes the first offer an employer makes.
      const takeJob = (): string | undefined => {
        for (let weeks = 0; weeks < 17; weeks += 1) {
          for (const row of openingsView(core, playerId).openings)
            if (!row.applied) applyForOpening(api, row.recordId);
          const offer = jobOffersFor(api, playerId)[0];
          if (offer && acceptJobOffer(api, offer.id)) return player.jobId;
          play(7);
        }
        return undefined;
      };

      // A job started and worked a month: the pay arrives.
      const jobId = takeJob();
      if (!jobId) {
        passed.push(
          `${where}: no job offered in 17 weeks of applying everywhere`,
        );
        continue;
      }
      play(30);
      // The job is worked: a shift is on record at it, and its pay is the jobs engine's to pay.
      expect(
        core.work.lastAttendanceByJob.get(jobId)?.date,
        `${where}: a month at ${jobId} worked no shift`,
      ).toBeDefined();
      // The pay is posted: a payroll receipt paid to the player by the employer's payroll,
      // within a month of the hire.
      const wages = [...core.work.payrollCashSources.values()]
        .filter((row) => row.result.personId === playerId)
        .reduce((sum, row) => sum + row.result.paidMinor, 0);
      if (wages > 0) paid += 1;
      console.log(
        `jobs in the background: a month at ${jobId} paid the player ${wages} in wages`,
      );

      // The employer's own layoff of the player: the job ends, the pay stops, the Journal tells it,
      // no talk. A day the player worked is tried again the next day, as the jobs engine says.
      let laidOff = false;
      for (let tries = 0; tries < 8 && !laidOff; tries += 1) {
        const out = layOffWorker(api, jobId);
        if (out !== null && out !== "over" && out !== "worked-today")
          laidOff = true;
        else play(1);
      }
      if (!laidOff) {
        passed.push(`${where}: ${jobId} could not be laid off in 8 days`);
        continue;
      }
      lost += 1;
      play(5);
      // The jobs engine's own record of the separation, decided by the business.
      const changes = (
        api.moduleState(JOBS_MODULE_ID).table("changes").rows() as unknown as {
          personId: string;
          kind: string;
        }[]
      ).filter((row) => row.personId === playerId && row.kind === "layoff");
      expect(changes.length, `${where}: the player's layoff recorded`).toBe(1);
      expect(
        core.jobs.get(jobId)?.endsAt,
        `${where}: ${jobId} has no end date`,
      ).toBeDefined();
      const jobLeft = `the player's job ${jobId} lost`;

      // Another job, then left by the player's own press: the last day. A post by office or a
      // business the player owns is not left this way: that draw's leave is named, not failed.
      const second = takeJob();
      let ended = jobLeft;
      if (second) {
        play(30);
        const block = jobLeaveBlock(api, playerId);
        if (block) {
          passed.push(`${where}: ${second} cannot be left by press (${block})`);
        } else {
          const result = leaveJobAs(core, playerId);
          expect(result.left, `${where}: ${second} stays`).toBe(true);
          left += 1;
          ended = `${jobLeft}, then ${second} left`;
        }
      } else {
        passed.push(`${where}: no second job to leave`);
      }
      play(40);

      // No job talk was ever staged: the deleted scenes, and nothing from a job's end.
      const staged = talks();
      expect(
        staged.filter((t) => DELETED.includes(t.type)),
        `${where}: a deleted job scene was staged`,
      ).toEqual([]);
      expect(
        staged.filter((t) => JOB_ENDS.includes(t.moment)),
        `${where}: a job's end staged a talk`,
      ).toEqual([]);
      console.log(
        `jobs in the background: ${where}; ${ended}; ${staged.length} talks staged, none from a job`,
      );
    }
    expect(
      lost,
      `No drawn place lost a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
    expect(
      paid,
      `No drawn place paid the player wages in a month at a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
    expect(
      left,
      `No drawn place left a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
