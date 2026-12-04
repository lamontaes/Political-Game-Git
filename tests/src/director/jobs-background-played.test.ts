/**
 * Jobs happen in the background (owner, Nov 24: "they just need to happen in the background so
 * your character can get money"). A life in a drawn place takes a job, works it, and loses it to
 * the employer's own layoff; the same life then takes another and leaves it by the player's own
 * press. The money moves each time (pay while the job is held, none after it ends) and the
 * director stages no talk from any of it: no layoff scene, no laid-off friend's call, no last day
 * at work. The Journal tells each end.
 *
 * The bench world, in places drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins the
 * draw). A draw with no job offered in its first year is passed over and named.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { leaveJobAs } from "../../../src/bench/openings";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  acceptJobOffer,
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
      const takeJob = (): string | undefined => {
        for (let weeks = 0; weeks < 52; weeks += 4) {
          const offer = jobOffersFor(api, playerId)[0];
          if (offer && acceptJobOffer(api, offer.id)) return player.jobId;
          advanceCore(core, addDays(makeIsoDate(core.date), 28));
        }
        return undefined;
      };

      // A job started and worked a month: the pay arrives.
      const jobId = takeJob();
      if (!jobId) {
        passed.push(`${where}: no job offered in a year`);
        continue;
      }
      const cashAtHire = player.liquidMinor;
      play(30);
      expect(
        player.liquidMinor,
        `${where}: a month at ${jobId} moved no money`,
      ).toBeGreaterThan(cashAtHire);

      // The employer's own layoff: the job ends, the pay stops, the Journal tells it, no talk.
      let out = layOffWorker(api, jobId);
      if (out === "worked-today") {
        play(1);
        out = layOffWorker(api, jobId);
      }
      if (out === null || out === "over" || out === "worked-today") {
        passed.push(
          `${where}: ${jobId} could not be laid off (${String(out)})`,
        );
        continue;
      }
      lost += 1;
      play(5);
      const endsAt = core.jobs.get(jobId)?.endsAt;
      expect(endsAt, `${where}: ${jobId} ended`).toBeDefined();
      // Pay stops with the job: no shift is worked at it after the day it ended.
      const lastShift = core.work.lastAttendanceByJob.get(jobId)?.date;
      expect(
        lastShift === undefined || lastShift <= endsAt!,
        `${where}: ${jobId} worked after it ended`,
      ).toBe(true);
      expect(player.jobId, `${where}: the job is gone`).toBeUndefined();

      // Another job, then left by the player's own press: the last day.
      const second = takeJob();
      if (second) {
        play(30);
        const result = leaveJobAs(core, playerId);
        expect(result.left, `${where}: ${second} stays`).toBe(true);
        left += 1;
        play(5);
      } else {
        passed.push(`${where}: no second job to leave`);
      }
      play(35);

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
        `jobs in the background: ${where}; job ${jobId} lost, ${second ? `job ${second} left` : "no second job"}; ${staged.length} talks staged, none from a job`,
      );
    }
    expect(
      lost,
      `No drawn place lost a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
    expect(
      left,
      `No drawn place left a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
