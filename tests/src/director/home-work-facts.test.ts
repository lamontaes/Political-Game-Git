import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { JOBS_MODULE_ID } from "../../../src/core2/modules/jobs";
import { coreAPI } from "../../../src/core2/state";
import { employerWords } from "../../../src/director/words";

import { graduationResults, schoolResult } from "../../../src/director/school";
it("school and employer records identify the right person and institution", () => {
  setBookkeeping(false);
  const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
  let hired = false,
    graduated = false;
  for (let i = 0; i < 4 && !(hired && graduated); i++) {
    const place = drawPlace(seed, "home-work-facts:" + i);
    const where = place.name + " " + place.key + " " + place.seed;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    advanceCore(core, addDays(makeIsoDate(core.date), 180));
    // A job begun: any hire of a full person the jobs engine recorded.
    const hires = (
      api
        .moduleState(JOBS_MODULE_ID)
        .table("changes")
        .query("byKind", ["hire"]) as unknown as {
        id: string;
        jobId: string;
        personId: string;
      }[]
    ).filter((row) => core.jobs.has(row.jobId as never));

    for (const hire of hires) {
      const job = core.jobs.get(hire.jobId as never)!;
      expect(job.personId, where).toBe(hire.personId);
      const org = core.organizations.get(job.organizationId)!;
      expect(org, where).toBeDefined();
      if (employerWords(org)) {
        expect(employerWords(org)!.trim().length, where).toBeGreaterThan(0);
        hired = true;
      }
    }
    for (const person of core.people.values()) {
      for (const record of graduationResults(core, person.id)) {
        const result = schoolResult(core, record.id);
        expect(result?.personId, where).toBe(person.id);
        expect(result?.passed, where).toBe(record.passed);
        if (result?.schoolId) {
          expect(core.organizations.has(result.schoolId), where).toBe(true);
          graduated = true;
        }
      }
    }
  }
  expect({ hired, graduated }, seed).toEqual({ hired: true, graduated: true });
}, 3600000);
