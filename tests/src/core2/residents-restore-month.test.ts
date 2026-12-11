// @vitest-environment node
/**
 * A world restored from its snapshot on the last day of a month runs on into
 * the new month through the same engines as one never restored: the counted
 * households' monthly step reads their cash before the day opens, so the
 * restored residents runtime keeps its link to the world. A drawn place from
 * all 56; set GOLDEN_PATH_SEED to reproduce the draw.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { countedHouseholdCash } from "../../../src/core2/counted-money-moves";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { restoreWorld, snapshotWorld } from "../../../src/core2/snapshot";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

const build = (placeSeed: string, placeKey: string) =>
  buildBenchWorld(placeSeed, gameStartDate(), { twoLevel: true, placeKey })
    .core;

/** The last day of the month the world is in. */
function lastDayOfMonth(core: CoreState) {
  const [year, month] = core.date.split("-").map(Number) as [number, number];
  const next = month === 12 ? [year + 1, 1] : [year, month + 1];
  return addDays(
    makeIsoDate(`${next[0]}-${String(next[1]).padStart(2, "0")}-01`),
    -1,
  );
}

/** Every counted household's cash, by household id. */
function countedCash(core: CoreState): Map<string, number> {
  const rt = residentsRuntime(core);
  const api = coreAPI(core);
  const cash = new Map<string, number>();
  for (const id of rt?.households.keys() ?? [])
    cash.set(id, countedHouseholdCash(api, id));
  return cash;
}

describe("a restored world runs into a new month", () => {
  it("restored on a month's last day, it runs two days like the world never restored", () => {
    setBookkeeping(false);
    const place = drawPlace(seed, "residents-restore-month");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const original = build(place.seed, place.key);
    const lastDay = lastDayOfMonth(original);
    advanceCore(original, lastDay);
    const saved = JSON.parse(JSON.stringify(snapshotWorld(original)));
    const loaded = build(place.seed, place.key);
    restoreWorld(loaded, saved);
    expect(loaded.date, where).toBe(lastDay);
    const end = addDays(lastDay, 2);
    advanceCore(original, end);
    expect(() => advanceCore(loaded, end), where).not.toThrow();
    const kept = countedCash(original);
    const restored = countedCash(loaded);
    process.stdout.write(
      `residents restore: ${where}; restored on ${lastDay}, run to ${end}; ${kept.size} counted households; no place passed over\n`,
    );
    expect(kept.size, where).toBeGreaterThan(0);
    expect([...restored.keys()].sort(), where).toEqual([...kept.keys()].sort());
    for (const [id, cash] of kept)
      expect(restored.get(id), `${where}: ${id}`).toBe(cash);
  }, 900_000);
});
