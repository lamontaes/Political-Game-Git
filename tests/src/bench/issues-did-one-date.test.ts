// @vitest-environment node
// Politics, Issues: a law page's "What this did" says no day the page already says (owner, Dec 8,
// 2026: "Fix the bug first"; a law's page says each day once). The look check found one date shown
// twice on the Issues sheet in Onenoa, American Samoa: a passed row dated "from" a day that Coming
// already named, "until" a day that In force named, and each person "stopped" on the day the row
// was replaced. In a place drawn from all 56, every law page names each day once across In force,
// Coming, Changed and What this did; under the old rules seven to nine laws a world repeat one.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { lawChanges } from "../../../src/bench/changes";
import { governmentView } from "../../../src/bench/government";
import { lawDid } from "../../../src/bench/law-did";
import { didDays, lawPageDays } from "../../../src/bench/ui/issue-filter.mjs";
import { buildBenchWorld, OPENING_WARMUP_DAYS } from "../../../src/bench/world";

const drawnSeed =
  process.env.GOLDEN_PATH_SEED ?? `issues-did-one-date-${Date.now()}`;
const drawn = drawPlace(
  createHash("sha256").update(drawnSeed).digest("hex"),
  "issues-did-one-date",
);

describe(`What this did, ${drawn.name} (${drawn.key}), seed ${drawnSeed}`, () => {
  it("names no day the law page already names", () => {
    // Built as a new life is (the bench's /api/newlife): two levels, a month of warm-up.
    const { core } = buildBenchWorld(drawn.seed, gameStartDate(), {
      twoLevel: true,
      warmUpDays: OPENING_WARMUP_DAYS,
      placeKey: drawn.key,
    });
    const id = core.playerId!;
    const changes = lawChanges(core, id);
    let passed = 0;
    for (const law of governmentView(core, id).law) {
      const did = lawDid(core, law.series);
      passed += did.length;
      const days = [
        ...lawPageDays(law, changes),
        ...didDays(law, changes, did).flatMap((d) => [
          d.from,
          d.until,
          ...d.stopped,
        ]),
      ].filter(Boolean);
      const twice = days.filter((day, i) => days.indexOf(day) !== i);
      expect(twice, `${drawn.name}: ${law.series}`).toEqual([]);
    }
    // The page has rows to say: a world whose laws passed nothing would prove nothing.
    expect(passed, drawn.name).toBeGreaterThan(0);
  }, 600_000);
});
