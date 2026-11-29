/**
 * The speech screen from play: the player picks one of four parts at each of
 * four stages, then gives the finished speech through the campaign engine,
 * and the listeners' views cite the speech (owner, Oct 15, evening). A random
 * place from all 56; the place and seed are in every failure message. A first
 * speech can draw nobody (no one in town leans to come to a new candidate's
 * talk), so the town's best-connected adults try in turn, and places are
 * drawn in turn, until a speech draws a crowd.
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
import { SPEECH_STAGES } from "../../../src/director/speech-builder";
import { composeCampaignSpeech } from "../../../src/director/local-speeches";
import {
  campaignView,
  speechBegin,
  speechGive,
  speechPick,
  speechView,
} from "../../../src/bench/campaign";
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
  let build: ReturnType<typeof speechBegin> | null = null;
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

      // Four stages, up to four parts on offer at each, the player picking by key.
      let speech = speechBegin(core, speakerId);
      for (const stage of SPEECH_STAGES) {
        const view = speechView(speech);
        expect(view.choices.length, `${stage}: ${where}`).toBeGreaterThan(0);
        expect(view.choices.length, where).toBeLessThanOrEqual(4);
        expect(() => speechPick(core, speech, "no-such-part"), where).toThrow();
        // A stand at the core where one is offered, so the speech moves views.
        const pick =
          speech.choices.find((row) => row.stand && stage === "core") ??
          speech.choices[0]!;
        speech = speechPick(core, speech, pick.key);
      }
      expect(speech.done, where).toBe(true);
      expect(() => speechPick(core, speech, "anything"), where).toThrow();
      expect(
        speech.picked.filter((row) => row.stand).length,
        `a stand was offered: ${where}`,
      ).toBeGreaterThan(0);

      // Someone else cannot give it.
      expect(
        () =>
          speechGive(core, "someone-else", speech, {
            filingId: filed!.id,
            venue: scenePlaces.speechPlaces[0]!,
          }),
        where,
      ).toThrow();

      // What the one planner says of the stands they picked, composed before the speech is given.
      const contestRow = api
        .moduleState("core2-elections-v1")
        .table("contests")
        .get(filed.contestId) as unknown as { officeId: string };
      const planned = composeCampaignSpeech(
        core,
        speakerId as never,
        contestRow.officeId,
        (filed as { party?: string | null }).party ?? null,
        speech.picked.flatMap((row) => (row.stand ? [row.stand.question] : [])),
      );
      const said = speechGive(core, speakerId, speech, {
        filingId: filed.id,
        venue: scenePlaces.speechPlaces[0]!,
      });
      // The player's opener and closer stand at the ends of the speech; between them the one planner
      // says one theme and the ask from the stands they picked (so a stand it leaves out is not said).
      // The planner speaks for a town's race; above the town it has nothing to say yet
      // (SG-WORDS-floor-speech-state-chambers), and the speech is the parts as picked.
      // Where the planner speaks the whole text is pinned, in order: the opener, any credential they picked
      // (a part with no stand), the planner's sentences without its own greeting and close (the player chose
      // theirs), then the closer, joined by a space as `speechGive` joins them.
      const stage = (name: string) =>
        speech.picked.filter((row) => row.stage === name);
      const theme = planned?.sentences.find((row) => row.section === "theme");
      if (planned && theme)
        expect(said.text, `the whole speech is pinned: ${where}`).toBe(
          [
            ...stage("opener").map((row) => row.text),
            ...speech.picked
              .filter((row) => row.stage === "core" && !row.stand)
              .map((row) => row.text),
            ...planned.sentences
              .filter(
                (row) => row.section !== "greeting" && row.section !== "close",
              )
              .map((row) => row.text),
            ...stage("closer").map((row) => row.text),
          ].join(" "),
        );
      else
        expect(said.text, where).toBe(
          speech.picked.map((row) => row.text).join(" "),
        );
      expect(said.text.startsWith(speech.picked[0]!.text), where).toBe(true);
      expect(said.text.endsWith(speech.picked.at(-1)!.text), where).toBe(true);
      expect(said.scene.place, where).toBe(scenePlaces.speechPlaces[0]);
      if (said.reached) {
        filing = filed;
        build = speech;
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
  const stands = build!.picked.filter((row) => row.stand);

  // The speech engine moved the listeners' views, citing the speech record.
  const speechIds = new Set(
    stands.map(
      (_, index) =>
        `speech:${personId}:${core.date}:speech:${scenePlaces.speechPlaces[0]}` +
        (index ? `:${index}` : ""),
    ),
  );
  const heard = given!.causes
    .map((cause) => cause.voterId)
    .filter((id) =>
      stancesOf(api, id).some((stance) =>
        stance.causes.some((cause) => speechIds.has(cause.eventId)),
      ),
    );
  expect(heard.length, `views citing the speech: ${where}`).toBeGreaterThan(0);

  // The campaign screen reads the promise the speech recorded.
  const view = campaignView(core, personId).campaigns.find(
    (c) => c.filing.id === filingId,
  )!;
  expect(view.campaign.platform.length, where).toBeGreaterThan(0);
  console.log(
    `SPEECH ${where}: waited ${weeksWaited} weeks (to ${core.date}); ${personId} drew ${given!.causes.length}; ${heard.length} views cite ${[...speechIds].join(", ")}`,
  );
  return null;
};

it("builds a speech from four picks, gives it through the campaign, and the listeners' views cite it", () => {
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
