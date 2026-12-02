import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { wordOwnResult } from "../../../src/bench/archive-words";
import { ownRace } from "../../../src/bench/results";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { playTownRace } from "../../support/campaign-race-test-kit";

// The paper tells the player's own win as it tells the same count: the votes
// to the runner-up, and for a race that fills several seats who took them.
// Before, the player's own result carried only their name, the office and an
// opponent, so none of the news bank's count pieces could play and a win by
// one vote read like a landslide (Story Night's road read, Dec 2).
// A town race is played in a drawn place by the race kit, then each person it
// counted as a winner is told as the player's own result.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

const wordsOf = (row: {
  headline?: string;
  lede?: string;
  paragraphs?: string[];
}) => [row.headline, ...(row.paragraphs ?? [row.lede])].join(" | ");

it("the player's own win names the count and the other side, and the winners of a many-seat race", () => {
  const passed: string[] = [];
  for (let draw = 0; draw < 8; draw += 1) {
    const place = drawPlace(`${seed}:agree:${draw}`, "concession-reported");
    const where = `${place.name} (${place.key}), seed ${seed}:agree:${draw}`;
    setBookkeeping(false);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const played = playTownRace(core, where, 10);
    // Each race the paper printed with a runner-up named (a contested count).
    const told: string[] = [];
    const toldIds = new Set<string>();
    for (const printed of played.printed) {
      const id = String(printed.facts.sourceRecordId);
      if (!id.startsWith("election-result:") || toldIds.has(id)) continue;
      toldIds.add(id);
      const record = core.durableLog.get(id as EntityId);
      const f = (record?.facts ?? {}) as Record<string, string>;
      const winner = f.winnerId;
      if (!winner || !core.people.has(winner as EntityId)) continue;
      const race = ownRace(core, winner);
      if (!race || race.recordId !== id || !race.won) continue;
      const totals = JSON.parse(f.totals ?? "{}") as Record<string, number>;
      const field = Object.keys(totals).length;
      const seats = Number(f.seats ?? 1);
      // Nobody ran against them: no count to name.
      if (field <= seats) continue;
      const own = wordOwnResult(core, race, winner);
      expect(own, `${where}: ${id} worded`).not.toBeNull();
      const text = wordsOf(own!);
      const winnerVotes = totals[winner]!;
      const rival = race.rival!;
      expect(
        text,
        `${where}: ${id} names the other side (${rival.name})`,
      ).toContain(rival.name.split(" ").at(-1)!);
      if (seats === 1)
        expect(
          text,
          `${where}: ${id} names the count (${winnerVotes} to ${rival.votes})`,
        ).toMatch(new RegExp(`\\b${winnerVotes.toLocaleString("en-US")}\\b`));
      else {
        // The other winners are named with them.
        const others = Object.entries(totals)
          .filter(([pid]) => core.people.get(pid as EntityId) && pid !== winner)
          .sort((a, b) => b[1] - a[1])
          .slice(0, seats - 1)
          .map(([pid]) => core.people.get(pid as EntityId)!.familyName);
        expect(
          others.filter((name) => text.includes(name)).length,
          `${where}: ${id} names who else won (${others.join(", ")}): ${text}`,
        ).toBeGreaterThan(0);
      }
      told.push(`${id}: ${text}`);
    }
    if (told.length) {
      process.stdout.write(`OWN WIN ${where}\n  ${told.join("\n  ")}\n`);
      if (passed.length)
        process.stdout.write(`passed over: ${passed.join("; ")}\n`);
      return;
    }
    passed.push(`${where}: no contested race a winner is told from`);
  }
  expect.fail(`no contested race in 8 draws: ${passed.join("; ")}`);
}, 900000);
