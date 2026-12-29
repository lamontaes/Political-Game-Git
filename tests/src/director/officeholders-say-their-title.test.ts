import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { officeById, servingTermsOf } from "../../../src/core2/offices-reads";
import { jobPositionSaid } from "../../../src/core2/person-work";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

const SEED = process.env.GOLDEN_PATH_SEED ?? "office-titles";
const PLACES = 2;

/** The titles of the offices a person serves in, from their own state's office records. */
const officeTitles = (core: CoreState, personId: PersonId) =>
  servingTermsOf(coreAPI(core), personId).flatMap(
    (term) => officeById(coreAPI(core), term.officeId)?.title ?? [],
  );

it(`officeholders are called what their state calls the office (seed ${SEED})`, () => {
  for (let draw = 0; draw < PLACES; draw += 1) {
    const place = drawPlace(SEED, `office-titles:${draw}`);
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    // A House member is called what their own state's or territory's is.
    const house = (stateKey: string) =>
      [...core.jobs.values()]
        .filter((job) => job.id.startsWith(`job:office:seat:${stateKey}:us-h`))
        .map((job) => job.title);
    expect(new Set(house("US-DC")), where).toEqual(new Set(["Delegate"]));
    expect(new Set(house("US-PR")), where).toEqual(
      new Set(["Resident Commissioner"]),
    );
    const heard = new Map<string, string>();
    for (const job of core.jobs.values()) {
      if (!job.id.startsWith("job:office:") || job.endsAt) continue;
      const own = officeTitles(core, job.personId);
      if (own.length) expect(own, `${where}: ${job.id}`).toContain(job.title);
      expect(job.title, `${where}: ${job.id}`).not.toMatch(
        /^[a-z\d]+(-[a-z\d]+)*$/,
      );
      if (heard.has(job.title) || job.personId === playerId) continue;
      const said = jobPositionSaid(core, job);
      expect(said.trim(), where).not.toBe("");
      heard.set(job.title, said);
      expect(said, `${where}: ${job.title}`).not.toMatch(
        /legislature-|government of Us\b|\ban? (?:lieutenant )?governor\b|work auditor/,
      );
    }
    expect(
      [...heard].filter(([, lines]) => lines).length,
      `${where}: nobody in office named their job`,
    ).toBeGreaterThan(0);
  }
}, 600_000);
