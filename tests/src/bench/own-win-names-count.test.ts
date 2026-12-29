import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { ownRace } from "../../../src/bench/results";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { playTownRace } from "../../support/campaign-race-test-kit";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it("the winners of a town race see the official vote counts", () => {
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
      const seats = Number(f.seats ?? 1);
      const seated = Object.entries(totals)
        .filter(([pid]) => core.people.has(pid as EntityId))
        .sort((a, b) => b[1] - a[1])
        .slice(0, seats)
        .map(([pid]) => pid);
      for (const pid of seated) {
        const mine = ownRace(core, pid);
        if (!mine || !mine.won) continue;
        if (mine.recordId !== id) continue;
        expect(mine.votes, where).toBe(totals[pid]);
        expect(mine.won, where).toBe(true);
        told.push(mine.recordId + " " + pid + " " + mine.votes);
      }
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
