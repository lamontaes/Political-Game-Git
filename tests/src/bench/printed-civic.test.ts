import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { OUTCOME_WEB_MODULE_ID } from "../../../src/core2/outcome-web-model";
import { TERM_MEASURES } from "../../../src/core2/term-read";
import { areaName } from "../../../src/english/area-names";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
describe("civic records as news", () => {
  it("records public action and identifies the area of a rally", () => {
    setBookkeeping(false);
    const place = drawPlace(`${seed}:0`, "printed-civic");
    const where = `${place.name} (${place.key}), seed ${seed}:0`;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const { core } = world;
    const api = coreAPI(core);
    const web = api.moduleState(OUTCOME_WEB_MODULE_ID).table("months");
    const change: Record<string, number> = {
      "housing.rent": 0.3,
      "health.": -0.2,
      "env.": 0.3,
    };
    for (const [at, month] of [
      "2025-01",
      "2026-01",
      "2026-02",
      "2026-03",
    ].entries()) {
      const values: Record<string, number> = {};
      for (const key of TERM_MEASURES) {
        const factor = Object.entries(change).find(([prefix]) =>
          key.startsWith(prefix),
        )?.[1];
        values[key] = 100 * (1 + (factor ?? 0) * (Math.max(at - 1, 0) / 2));
      }
      web.put({
        id: `web:${world.placeId}:${month}`,
        placeId: world.placeId,
        month,
        date: `${month}-02`,
        values,
        bases: values,
        effects: {},
        engineSources: {},
      } as never);
    }
    advanceCore(core, "2025-07-06");
    const records = [...core.durableLog.values()].filter((row) =>
      /^(?:civic\.|governor\.address|mayor\.address)/.test(row.kind),
    );
    expect(records.length, where).toBeGreaterThan(0);
    const printed = new Set(
      (
        api.moduleState("news").table("stories").rows() as unknown as {
          kind: string;
          facts: Record<string, unknown>;
        }[]
      )
        .filter((row) => row.kind === "press.printed")
        .map((row) => String(row.facts.sourceRecordId)),
    );
    const rallies = records.filter((r) => r.kind === "civic.rally");
    expect(rallies.length, where).toBeGreaterThan(0);
    for (const rally of rallies)
      expect(areaName(rally.facts!.area!), rally.id).toBeTruthy();
    for (const record of records.filter((r) => printed.has(r.id)))
      expect(core.durableLog.get(record.id)).toEqual(record);
  }, 300_000);
});
