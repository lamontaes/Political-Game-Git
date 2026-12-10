// @vitest-environment node
// Politics, Issues: a law's page says each day once (owner, Dec 8, 2026: "Fix the bug first").
// The look check found one date shown twice on the Issues sheet in Bennington, Nebraska: a phase
// still to come was dated under "Coming" and again under "Changed", and two levels starting the
// same day each repeated it. Every law page of that world, and of a place drawn from all 56, names
// each day under In force, Coming and Changed once.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { lawChanges } from "../../../src/bench/changes";
import { governmentView } from "../../../src/bench/government";
import { lawPageDays } from "../../../src/bench/ui/issue-filter.mjs";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../../src/bench/world";

const drawnSeed =
  process.env.GOLDEN_PATH_SEED ?? `issues-one-date-${Date.now()}`;
const drawn = drawPlace(
  createHash("sha256").update(drawnSeed).digest("hex"),
  "issues-one-date",
);
const worlds = [
  // The world the look check failed in (#11591, Dec 8): a new life on this seed opens in
  // Bennington, Nebraska. Pinned on the CTO's word for this pull request.
  {
    seed: "ef53b499-81d4-40ea-aefc-6ca7f0707eb5",
    where: "Bennington, Nebraska, seed ef53b499-81d4-40ea-aefc-6ca7f0707eb5",
    options: {},
  },
  {
    seed: drawn.seed,
    where: `${drawn.name} (${drawn.key}), seed ${drawnSeed}`,
    options: { placeKey: drawn.key },
  },
];

for (const world of worlds)
  describe(`Issues law pages, ${world.where}`, () => {
    it("say each day once under In force, Coming and Changed", () => {
      // Built as a new life is (the bench's /api/newlife): two levels, a month of warm-up.
      const { core, place } = buildBenchWorld(world.seed, gameStartDate(), {
        twoLevel: true,
        warmUpDays: OPENING_WARMUP_DAYS,
        ...world.options,
      });
      const where = `${world.where}, opened in ${place.displayName}`;
      const id = core.playerId!;
      const laws = governmentView(core, id).law;
      const changes = lawChanges(core, id);
      expect(laws.length, where).toBeGreaterThan(0);
      let dated = 0;
      for (const law of laws) {
        const days = lawPageDays(law, changes);
        dated += days.length;
        const twice = days.filter((day, i) => days.indexOf(day) !== i);
        expect(twice, `${where}: ${law.series}`).toEqual([]);
      }
      expect(dated, where).toBeGreaterThan(0);
    }, 600_000);
  });
