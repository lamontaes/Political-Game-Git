import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { officeById, servingTermsOf } from "../../../src/core2/offices-reads";
import { jobPositionSaid } from "../../../src/core2/person-work";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";
import { openConversation, say } from "../../../src/director/conversation";
import type { Director } from "../../../src/director/ledger";

const SEED = process.env.GOLDEN_PATH_SEED ?? "office-titles";
const PLACES = 2;
const TURNS = 6;
const WORK = /\bwork\b|do you do|for a living|\bjob\b/i;

/** The titles of the offices a person serves in, from their own state's office records. */
const officeTitles = (core: CoreState, personId: PersonId) =>
  servingTermsOf(coreAPI(core), personId).flatMap(
    (term) => officeById(coreAPI(core), term.officeId)?.title ?? [],
  );

/** What someone says when the player keeps asking about their work. */
function askedAboutWork(
  core: CoreState,
  director: Director,
  playerId: PersonId,
  otherId: PersonId,
): string {
  let talk = openConversation(core, playerId, otherId, { director });
  for (let turn = 0; turn < TURNS && talk.choices.length; turn += 1) {
    const at = talk.choices.findIndex((choice) => WORK.test(choice.text));
    talk = say(core, talk, talk.choices[Math.max(at, 0)]!.key);
  }
  return talk.lines
    .filter((line) => line.speakerId === otherId)
    .map((line) => line.text)
    .join(" / ");
}

it(`officeholders are called what their state calls the office (seed ${SEED})`, () => {
  for (let draw = 0; draw < PLACES; draw += 1) {
    const place = drawPlace(SEED, `office-titles:${draw}`);
    const { core, director, playerId } = buildBenchWorld(
      place.seed,
      gameStartDate(),
      { twoLevel: true, placeKey: place.key },
    );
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
      const lines = askedAboutWork(core, director, playerId!, job.personId);
      heard.set(job.title, lines);
      // Someone may talk of other things; when they name the job, it is right.
      if (new RegExp(said.replace(/^the /, ""), "i").test(lines))
        process.stdout.write(
          `OFFICE (GOLDEN_PATH_SEED=${SEED}) ${where}\n${job.title}: ${lines}\n`,
        );
      else heard.set(job.title, "");
      expect(lines, `${where}: ${job.title}`).not.toMatch(
        /legislature-|government of Us\b|\ban? (?:lieutenant )?governor\b|work auditor/,
      );
    }
    expect(
      [...heard].filter(([, lines]) => lines).length,
      `${where}: nobody in office named their job`,
    ).toBeGreaterThan(0);
  }
}, 600_000);
