import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { BenchPlayer } from "../../../src/bench/player";
import { leaveHoldsToCharacter } from "../../../src/bench/office";
import { storyReply, storyScene } from "../../../src/bench/story";
import { buildBenchWorld } from "../../../src/bench/world";
import { agreedMeetings } from "../../support/kept-meetings";
import { judge } from "../../support/play-rules.mjs";

/**
 * Every time the day stops for the player, the screen has something to show
 * and answer (owner playtest, Oct 24, 2026: an empty box under "Something
 * needs you"). The played world, a place drawn from all 56, played a week at
 * a time for a year: each story stop stages a scene with someone to talk to
 * or an exchange to play, and every moment that stopped the day staged one.
 * Job offers are answered as they come (the first taken).
 *
 * Played twice: once with the player saying nothing, so a year is always seen
 * whole, and once with them answering each scene, agreeing wherever they can.
 * What each rule means is in tests/support/play-rules.mjs.
 */
interface Line {
  readonly line: { readonly move?: string };
  readonly next?: Turn;
}
interface Turn {
  readonly replies?: readonly Line[];
}
interface Finding {
  readonly rule: string;
  readonly about: string;
  readonly said: string;
}
/** The moves a yes is made with. */
const YES = ["agree", "accept", "promise", "relent", "commit"];

const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`stops-answerable:${Date.now()}`).digest("hex");

function playYear(answers: boolean) {
  const place = drawPlace(runSeed, "stops-answerable");
  const where = `${place.name}, ${place.state} (${place.key}), run seed ${runSeed}, place seed ${place.seed}`;
  console.log(where);
  const world = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  const { core, director } = world;
  const player = new BenchPlayer(core, director);
  const personId = world.playerId!;
  player.select(personId);
  const until = addDays(makeIsoDate(gameStartDate()), 365);
  let stories = 0;
  const findings: Finding[] = [];
  for (let step = 0; step < 4000; step++) {
    const packet = player.packet;
    if (packet?.kind === "stop") {
      for (const row of packet.stop.modules) {
        if (row.moduleId === "p13-story-director") {
          stories++;
          const scene = storyScene(
            core,
            director,
            personId,
            row.recordId,
            packet.at.minuteOfDay,
          );
          if (!scene.talk && !scene.talkToId)
            findings.push({
              rule: "stop-without-answer",
              about: row.recordId.split(":")[2]!,
              said: `${packet.at.date}: "${scene.narration.map((line) => line.text).join(" ")}" (${row.recordId})`,
            });
          const talk = scene.talk as
            { typeKey: string; tree?: Turn } | null | undefined;
          const path: number[] = [];
          for (
            let turn = answers ? talk?.tree : undefined;
            turn?.replies?.length;
            turn = turn.replies[path.at(-1)!]!.next
          ) {
            const yes = turn.replies.findIndex((reply) =>
              YES.includes(reply.line.move ?? ""),
            );
            path.push(Math.max(0, yes));
            storyReply(core, director, personId, row.recordId, path, {
              typeKey: talk!.typeKey,
            });
          }
        }
      }
      // A meeting or a desk of the player's own holds the clock until someone does it.
      leaveHoldsToCharacter(core, personId);
      player.resume({ kind: "stop", pauseId: packet.pauseId });
      continue;
    }
    if ((packet?.at.date ?? "") >= until) break;
    if (player.pollingPlace) {
      player.leavePolls();
      continue;
    }
    player.advance("week");
  }
  expect(
    (player.packet?.at.date ?? "") >= until,
    `the year stood still on ${player.packet?.at.date} in ${where}: ${JSON.stringify(player.packet).slice(0, 700)}`,
  ).toBe(true);
  // Every moment that stopped the day staged a scene.
  const book = director.ledger.people.get(personId)!;
  const stopped = book.schedule.filter((entry) => entry.stop);
  for (const entry of stopped)
    expect(
      entry.bindings.length,
      `moment ${entry.momentId} stopped the day with no scene in ${where}`,
    ).toBeGreaterThan(0);
  const meetings = agreedMeetings(core, personId);
  // A life may be asked to meet nobody: that is not a fault, so the days lived are what was looked at.
  const failures = judge(
    answers ? [...findings, ...meetings.neverCame] : findings,
    answers
      ? {
          "stop-without-answer": stories,
          "meeting-never-happened": stories,
        }
      : { "stop-without-answer": stories },
    where,
  );
  console.log(
    `${meetings.agreed} meetings agreed to, ${meetings.due} due by now`,
  );
  console.log(
    `${stories} story stops, ${stopped.length} moments stopped the day, through ${player.packet?.at.date}`,
  );
  expect(failures).toEqual([]);
}

it(
  "every stop in a played year has something to show and answer",
  () => playYear(false),
  1_800_000,
);

it("a player who answers everyone gets through the year, and is met when they said yes", () => {
  // Read tracing off, as the running game has it: with it on, an answer given during a shift stops
  // the day (docs/pool/items/bench-visits-break-pending-work-choice-under-read-tracing.md).
  const tracing = setBookkeeping(false);
  try {
    playYear(true);
  } finally {
    setBookkeeping(tracing);
  }
}, 1_800_000);
