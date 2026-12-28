/**
 * Give a speech from play: the player sets a stand (Where I stand), then gives
 * a speech on that one stand through the campaign engine, and the listeners'
 * views cite the speech. A speech is about one stand from start to end (owner:
 * "One stand for the whole speech"). A random place from all 56; the place and
 * seed are in every failure message. A first speech can draw nobody (no one in
 * town leans to come to a new candidate's talk), so the town's best-connected
 * adults try in turn, and places are drawn in turn, until a speech draws a crowd.
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import { lawChain } from "../../../src/core2/modules/laws";
import { stancesOf } from "../../../src/core2/modules/views";
import {
  campaignView,
  setPlatform,
  speechGive,
} from "../../../src/bench/campaign";
import { backdropFor } from "../../../src/bench/scene";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import scenePlaces from "../../../src/bench/data/scene-places.json" with { type: "json" };

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`speech-screen:${Date.now()}`).digest("hex");

const ATTEMPTS = 4;
/** How many of the town's best-connected adults try a speech in each place. */
const CANDIDATES = 8;
/**
 * How many weeks a place's world runs, a week at a time, until a race takes
 * one of them. Every race opens its filing on a real day (since Nov 4), so on
 * the start day most places have none open: Scottsburg, Virginia's state races
 * open 18 days in, its council 88 days in.
 */
const WEEKS = 60;

/** One drawn place: why nobody came to the speech, or null once its listeners' views cite it. */
const run = (drawSeed: string): string | null => {
  const place = drawPlace(drawSeed, "speech-screen");
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${drawSeed}, place seed ${place.seed}`;
  const world = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const core = world.core;
  const api = coreAPI(core);
  // The town's adults with the most people they know, as a player has a
  // household and a circle, try its open contests until one accepts a filing.
  // A speech's crowd is the people of the town who know the candidate: the
  // richest adult can be a state official or a paper's owner with no one there
  // to come.
  const town = lawChain(api).townPlaceId;
  const adults = [...core.people.values()]
    .filter(
      (p) =>
        p.alive &&
        p.placeId === town &&
        Number(core.date.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
    )
    .sort(
      (a, b) =>
        b.familyIds.size +
          b.knownIds.size -
          a.familyIds.size -
          a.knownIds.size ||
        b.liquidMinor - a.liquidMinor ||
        a.id.localeCompare(b.id),
    );
  // Each of them in turn files where a contest accepts it and gives the
  // speech, until one draws a crowd.
  const empty: string[] = [];
  let filing: { id: string; personId: string } | null = null;
  let about = "";
  let given: ReturnType<typeof speechGive> | null = null;
  // The world runs a week at a time until a race on the clerk's list takes
  // one of them; a race that refuses them all does not end the wait.
  const refused = new Map<string, string>();
  let weeksWaited = 0;
  let anyFiled = false;
  for (;;) {
    for (const candidate of adults.slice(0, CANDIDATES)) {
      let filed: { id: string; personId: string } | null = null;
      // The speech screen is the player's: the one who files and speaks is
      // the player, whose listeners each hear it as a person. A speaker who
      // is not the player is a rival, whose unwatched listeners hear it as
      // groups of like hearers (deliverSpeech, since Nov 9), so no person's
      // own view would cite it.
      core.playerId = candidate.id;
      for (const contest of openContests(api)) {
        const result = fileCandidacy(api, {
          personId: candidate.id,
          contestId: contest.id,
          platform: [],
        });
        if (
          result.status !== "refused" &&
          ["petitioning", "on-ballot"].includes(result.filing.status ?? "")
        ) {
          filed = result.filing;
          break;
        }
        refused.set(
          contest.id,
          result.status === "refused"
            ? result.unmet.map((check) => check.rule).join("+") || "refused"
            : String(result.filing.status),
        );
      }
      if (!filed) continue;
      anyFiled = true;
      const speakerId = filed.personId;

      // Where I stand: every question the seat takes up has its words and its family.
      const race = campaignView(core, speakerId).campaigns.find(
        (c) => c.filing.id === filed!.id,
      )!;
      expect(race.stands.length, where).toBeGreaterThan(1);
      const families = controls.whereIStand.areas.flatMap((a) => a.families);
      for (const stand of race.stands) {
        expect(stand.said, `${stand.question}: ${where}`).toBeTruthy();
        expect(families, `${stand.question}: ${where}`).toContain(stand.family);
      }
      const question = race.stands[0]!.question;
      const give = (by: string, on: string, venue: string, at = 12 * 60) =>
        speechGive(core, by, { filingId: filed!.id, question: on, venue }, at);
      const venue = scenePlaces.speechPlaces[0]!;
      // No stand taken on it, no such place, or someone else's campaign: refused.
      setPlatform(core, speakerId, {
        filingId: filed.id,
        question,
        position: 0,
      });
      expect(() => give(speakerId, question, venue), where).toThrow();
      setPlatform(core, speakerId, {
        filingId: filed.id,
        question,
        position: -1,
      });
      expect(() => give("someone-else", question, venue), where).toThrow();
      expect(() => give(speakerId, question, "nowhere"), where).toThrow();

      // Nobody is out for a speech in the small hours, or once the town's evening meetings let out.
      expect(() => give(speakerId, question, venue, 5 * 60), where).toThrow(
        /too early/,
      );
      expect(() => give(speakerId, question, venue, 21 * 60), where).toThrow(
        /too late/,
      );

      const said = give(speakerId, question, venue, 18 * 60);
      expect(said.scene.place, where).toBe(scenePlaces.speechPlaces[0]);
      // Whoever it reached is standing there, and the light is the hour it was given.
      expect(said.scene.people.length + said.scene.more, where).toBe(
        said.reached,
      );
      expect(said.scene.backdrop, where).toEqual(
        backdropFor(core, venue, 18 * 60),
      );
      if (said.reached) {
        filing = filed;
        about = question;
        given = said;
        break;
      }
      const speaker = core.people.get(speakerId)!;
      const knows = [...speaker.familyIds, ...speaker.knownIds].filter(
        (id) => core.people.get(id)?.placeId === town,
      ).length;
      empty.push(`${speakerId} knows ${knows} people in town`);
    }
    if (anyFiled || weeksWaited >= WEEKS) break;
    advanceCore(core, addDays(makeIsoDate(core.date), 7));
    weeksWaited += 1;
  }
  if (!filing)
    return empty.length
      ? `${where}: nobody came to ${empty.length} candidates' speeches after ${weeksWaited} weeks (${core.date}), and none leaned to come (${empty.join("; ")})`
      : `${where}: no race took a filing from ${Math.min(CANDIDATES, adults.length)} adults after ${weeksWaited} weeks (reached ${core.date}); refused: ${
          [...refused].map(([id, rule]) => `${id} (${rule})`).join(", ") ||
          "none open"
        }`;
  const { personId, id: filingId } = filing;

  // The speech engine moved the listeners' views, citing the speech record.
  const speechIds = new Set([
    `speech:${personId}:${core.date}:speech:${scenePlaces.speechPlaces[0]}`,
  ]);
  const heard = given!.causes
    .map((cause) => cause.voterId)
    .filter((id) =>
      stancesOf(api, id).some((stance) =>
        stance.causes.some((cause) => speechIds.has(cause.eventId)),
      ),
    );
  expect(heard.length, `views citing the speech: ${where}`).toBeGreaterThan(0);

  // The campaign screen shows the stand the speech was about, as set.
  const view = campaignView(core, personId).campaigns.find(
    (c) => c.filing.id === filingId,
  )!;
  expect(
    view.campaign.platform.find((stand) => stand.question === about)?.position,
    where,
  ).toBe(-1);
  console.log(
    `SPEECH ${where}: waited ${weeksWaited} weeks (to ${core.date}); ${personId} drew ${given!.causes.length}; ${heard.length} views cite ${[...speechIds].join(", ")}`,
  );
  return null;
};

it("gives a speech on one stand the player set, and the listeners' views cite it", () => {
  const empty: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const why = run(attempt ? `${runSeed}:${attempt}` : runSeed);
    if (!why) return;
    empty.push(why);
  }
  throw new Error(
    `no speech drew anyone in ${ATTEMPTS} places: ${empty.join("; ")}`,
  );
}, 2_400_000);
