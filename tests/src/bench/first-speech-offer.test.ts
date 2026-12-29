/**
 * A first speech is offered only on the stands and places its words are written
 * for, and given there it has words; anywhere else there is no picture to open.
 * A place drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one).
 */
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { coreAPI } from "../../../src/core2/state";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  fileCandidacy,
  openContests,
} from "../../../src/core2/modules/elections";
import {
  campaignView,
  setPlatform,
  speechGive,
} from "../../../src/bench/campaign";
import {
  afterSpeech,
  writtenFirstSpeech,
} from "../../../src/bench/square-reaction";
import { state } from "../../../src/bench/session-state";
import scenePlaces from "../../../src/bench/data/scene-places.json" with { type: "json" };

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`first-speech:${Date.now()}`).digest("hex");

/** One drawn place: why the case could not be reached, or null once proved. */
const run = (drawSeed: string): string | null => {
  const place = drawPlace(drawSeed, "first-speech-offer");
  const where = `${place.name} (${place.key}), seed ${drawSeed}`;
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const api = coreAPI(core);
  const me = core.playerId!;
  for (let week = 0; week < 40; week += 1) {
    for (const contest of openContests(api)) {
      const result = fileCandidacy(api, {
        personId: me,
        contestId: contest.id,
        platform: [],
      });
      if (result.status === "refused") continue;
      const filingId = result.filing.id;
      const read = () =>
        campaignView(core, me).campaigns.find((c) => c.filing.id === filingId);
      const race = read();
      if (!race) continue;
      // What the campaign route sends the speech page.
      const offer = () =>
        writtenFirstSpeech(
          core,
          me,
          contest.id,
          read()!.campaign.platform,
          scenePlaces.speechPlaces,
        );
      // Take a side on every question the seat takes up, then see what is offered.
      for (const side of [1, -1]) {
        for (const stand of race.stands)
          setPlatform(core, me, {
            filingId,
            question: stand.question,
            position: side,
          });
        const offered = offer();
        if (!offered) continue;
        expect(offered.venues.length, where).toBeGreaterThan(0);
        expect(offered.venues.length, where).toBeLessThan(
          scenePlaces.speechPlaces.length,
        );
        const question = offered.questions[0]!;
        const venue = offered.venues[0]!;
        state.player = { packet: { at: { minuteOfDay: 12 * 60 } } } as never;
        const give = (at: string) => {
          const input = { filingId, question, venue: at };
          const { scene } = speechGive(core, me, input);
          return afterSpeech(core, me, input, scene, "B008c-square-v2");
        };
        const first = give(venue);
        expect(first && "speech" in first && first.speech, where).toBeTruthy();
        // The next speech is not a first one: every place is offered, and
        // nothing opens where nothing is written.
        advanceCore(core, addDays(makeIsoDate(core.date), 1));
        expect(offer(), where).toBeNull();
        const other = scenePlaces.speechPlaces.find(
          (at) => !offered.venues.includes(at),
        )!;
        expect(give(other), where).toBeNull();
        process.stdout.write(
          `first speech: ${where}: ${question} at ${venue}, then ${other}\n`,
        );
        return null;
      }
    }
    advanceCore(core, addDays(makeIsoDate(core.date), 7));
  }
  return `${where}: no race took a filing with a written stand`;
};

it("offers a first speech only where its words are written", () => {
  const passed: string[] = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const why = run(attempt ? `${runSeed}:${attempt}` : runSeed);
    if (!why) return;
    passed.push(why);
  }
  throw new Error(passed.join("; "));
}, 2_400_000);
