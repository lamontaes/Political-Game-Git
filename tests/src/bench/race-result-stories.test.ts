import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import type { EntityId } from "../../../src/core2/kernel/brands";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { playTownRace } from "../../support/campaign-race-test-kit";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";

// Pinned places: Searsboro, Iowa (a mayor's race and an at-large council
// race with two Lowes on the ballot) and Excursion Inlet, Alaska (a borough
// whose seats mostly had one name on the ballot), drawn by
// concession-reported's purpose.
// A third place is drawn on a seed nobody chose (GOLDEN_PATH_SEED pins
// it): the first of six draws with a town race open for filing, the others
// named as passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const PLACES = [
  "de4ef0f8ff6efdfb:agree:15",
  "de4ef0f8ff6efdfb:agree:19",
  `${seed}:drawn`,
];

/** A bench world on concession-reported's draw, as the race kit plays it. */
function townWorld(draw: string) {
  const place = drawPlace(draw, "concession-reported");
  setBookkeeping(false);
  const { core } = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  });
  return { core, where: `${place.name} (${place.key}), seed ${draw}` };
}

function play(draw: string) {
  const { core, where } = townWorld(draw);
  return playTownRace(core, where, 10);
}

for (const draw of PLACES)
  it(`each outlet reports each race once (${draw})`, () => {
    let played = play(draw.endsWith(":drawn") ? `${seed}:agree:0` : draw);
    const passed: string[] = [];
    for (let n = 1; draw.endsWith(":drawn") && n < 6; n += 1) {
      if (
        played.printed.some((s) =>
          String(s.facts.sourceRecordId).startsWith("election-result:"),
        )
      )
        break;
      passed.push(`${played.where}: no race story printed`);
      played = play(`${seed}:agree:${n}`);
    }
    if (passed.length)
      process.stdout.write(`passed over: ${passed.join("; ")}\n`);
    const { core, where, printed } = played;
    const races = printed.filter((s) =>
      String(s.facts.sourceRecordId).startsWith("election-result:"),
    );
    expect(races.length, `${where}: race stories printed`).toBeGreaterThan(0);
    const byRace = new Set<string>();
    for (const story of races) {
      const record = core.durableLog.get(
        story.facts.sourceRecordId as EntityId,
      );
      const f = (record?.facts ?? {}) as Record<string, string>;
      const outlet = story.id.split(":").slice(1, 4).join(":");
      const race = f.race ?? f.contestId!;
      const here = `${where}: ${story.id}`;
      expect(record, here).toBeDefined();
      expect(race, here).toBeTruthy();
      const key = outlet + "|" + race;
      expect(byRace.has(key), here).toBe(false);
      byRace.add(key);
      const totals = JSON.parse(f.totals ?? "{}") as Record<string, number>;
      for (const count of Object.values(totals)) {
        expect(Number.isInteger(count), here).toBe(true);
        expect(count, here).toBeGreaterThanOrEqual(0);
      }
    }
  }, 300_000);
