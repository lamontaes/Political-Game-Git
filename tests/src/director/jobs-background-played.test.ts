/**
 * Jobs happen in the background (owner, Nov 24: "they just need to happen in the background so
 * your character can get money"). A life in a drawn place takes a job, works it, and a worker it knows loses theirs to
 * the employer's own layoff; the same life then leaves its own job by the player's press. The money moves each time (pay while the job is held, none after it ends) and the
 * director stages no talk from any of it: no layoff scene, no laid-off friend's call, no last day
 * at work. The Journal tells each end.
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
      const cashAtHire = player.liquidMinor;
      play(30);
      // The job is worked: a shift is on record at it, and its pay is the jobs engine's to pay.
      expect(
        core.work.lastAttendanceByJob.get(jobId)?.date,
        `${where}: a month at ${jobId} worked no shift`,
      ).toBeDefined();
      // Pay lands in arrears on the employer's payday, so a place may show none yet; at least one
      // drawn place shows the month's cash rise.
      if (player.liquidMinor > cashAtHire) paid += 1;
      console.log(
        `jobs in the background: a month at ${jobId} moved the player's cash ${player.liquidMinor - cashAtHire}`,
      );

      // The employer's own layoff of someone the player knows (else any worker): the job ends, the
      // pay stops, the Journal tells it, no talk.
      const circle = new Set<string>([...player.familyIds, ...player.knownIds]);
      const workers = [...core.people.values()]
        .filter(
          (p) =>
            p.alive &&
            p.jobId &&
            core.jobs.has(p.jobId) &&
            // An office's own seat is no business's staff: nobody is laid off from it.
            !p.jobId.startsWith("job:office:seat:") &&
            p.id !== playerId,
        )
        .sort(
          (a, b) =>
            Number(circle.has(b.id)) - Number(circle.has(a.id)) ||
            a.id.localeCompare(b.id),
        );
      let laidOff: { id: string; jobId: string } | undefined;
      const refusals: string[] = [];
      for (const worker of workers.slice(0, 60)) {
        // The layoff clears the worker's own job at once: read it first.
        const heldJob = worker.jobId!;
        const out = layOffWorker(api, heldJob);
        if (out !== null && out !== "over" && out !== "worked-today") {
          laidOff = { id: worker.id, jobId: heldJob };
          break;
        }
        refusals.push(String(out));
      }
      if (!laidOff) {
        passed.push(
          `${where}: no worker could be laid off (${[...new Set(refusals)].join(", ")})`,
        );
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
      ).filter((row) => row.personId === laidOff.id && row.kind === "layoff");
      expect(changes.length, `${where}: ${laidOff.id}'s layoff recorded`).toBe(
        1,
      );
      expect(
        core.jobs.get(laidOff.jobId)?.endsAt,
        `${where}: ${laidOff.jobId} has no end date`,
      ).toBeDefined();

      // The player's own job left by their own press: the last day. A post by office or a business
      // the player owns is not left this way: that draw is passed over and named.
      const block = jobLeaveBlock(api, playerId);
      if (block) {
        passed.push(`${where}: ${jobId} cannot be left by press (${block})`);
        play(40);
      } else {
        const result = leaveJobAs(core, playerId);
        expect(result.left, `${where}: ${jobId} stays`).toBe(true);
        left += 1;
        play(40);
      }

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
        `jobs in the background: ${where}; job ${laidOff.jobId} of ${laidOff.id} lost, the player's own job ${jobId} worked${block ? "" : " and left"}; ${staged.length} talks staged, none from a job`,
      );
    }
    expect(
      lost,
      `No drawn place lost a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
    expect(
      paid,
      `No drawn place's cash rose over a month at a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
    expect(
      left,
      `No drawn place left a job: ${passed.join("; ")}`,
    ).toBeGreaterThan(0);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
