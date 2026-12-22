// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { BenchPlayer } from "../../../src/bench/player";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { healthReport } from "../../../src/core2/modules/health";
import type { PersonId } from "../../../src/core2/types";

// Whoever is played may die of an illness while a day, a week or a jump on the calendar goes by. The
// clock closed the day of the death and then threw "Controlled person is no longer alive", and the page
// put that sentence where nobody sees it: Day did nothing, and nobody was offered to carry on as
// (the CTO, Dec 22). death-handoff.test.ts ends a life by hand between two advances; here the health
// engine ends it, on a day it set itself, inside one. Places are drawn until three played people have
// died in play.
const seed = process.env.DEATH_IN_PLAY_SEED ?? randomBytes(10).toString("hex");
const DRAWS = 12;
/** Days lived first, for the illnesses under way to be on the health engine's books. */
const FIRST_DAYS = 4;
/** How far past the death the calendar is asked to jump. */
const PAST_DEATH_DAYS = 30;

it(`a week, a jump on the calendar or a day in which the played person dies ends that night, and the next person's days go on (seed ${seed})`, () => {
  setBookkeeping(false);
  const died: string[] = [];
  const passedOver: string[] = [];
  const modes = ["week", "calendar", "day"];
  for (let draw = 0; draw < DRAWS && died.length < modes.length; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "death-in-play");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}, world seed ${place.seed}`;
    const { core, director, playerId } = buildBenchWorld(
      place.seed,
      gameStartDate(),
      { twoLevel: true, placeKey: place.key },
    );
    const player = new BenchPlayer(core, director);
    const goOn = (mode: string, to?: string) => {
      if (player.pollingPlace) player.leavePolls();
      const held = player.packet;
      if (held?.kind === "stop")
        player.resume({ kind: "stop", pauseId: held.pauseId });
      else player.advance(mode, to);
    };
    player.select(playerId!);
    const from = core.date;
    for (let step = 0; step < FIRST_DAYS; step += 1) goOn("day");
    expect(core.date > from, where).toBe(true);
    // The first person whose death the health engine has already booked.
    const next = healthReport(core)
      .cases.flatMap((row) =>
        row.deathDate &&
        row.deathDate > core.date &&
        row.personId !== playerId &&
        core.people.get(row.personId)?.alive
          ? [{ id: row.personId, on: row.deathDate }]
          : [],
      )
      .sort((a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id))[0];
    if (!next) {
      passedOver.push(`${where}: nobody's death is booked`);
      continue;
    }
    const mode = modes[died.length]!;
    player.select(next.id);
    // Every call is the player's own press; none may throw.
    while (core.people.get(next.id)!.alive && core.date <= next.on)
      goOn(mode, addDays(makeIsoDate(next.on), PAST_DEATH_DAYS));
    const note = `${where}: ${next.id}, booked for ${next.on}, by ${mode}`;
    expect(core.people.get(next.id)!.alive, note).toBe(false);
    // The advance ended the night they died, not at the end of the week or the jump.
    expect(core.date, note).toBe(next.on);
    expect(player.packet?.kind, note).toBe("complete");
    // Someone else's life goes on from that day.
    player.select(playerId as PersonId);
    goOn("day");
    expect(player.packet?.controlledPersonId, note).toBe(playerId);
    expect(core.date > next.on, note).toBe(true);
    died.push(note);
  }
  expect(
    died.length,
    `seed ${seed}: too few played deaths in ${DRAWS} places; passed over: ${passedOver.join("; ")}`,
  ).toBe(modes.length);
  process.stdout.write(
    `DEATH IN PLAY\n  ${died.join("\n  ")}\n  passed over: ${passedOver.join("; ") || "none"}\n`,
  );
}, 900_000);
