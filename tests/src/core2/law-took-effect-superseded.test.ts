/**
 * A scheduled law row that a repeal enacted over it never governs, so no
 * "law took effect" record is made for it (pool item
 * laws-took-effect-for-row-not-in-force), in a place drawn from all 56 where a
 * scheduled row is overridden by a statute. (The recorded Aberdeen, Ohio world
 * read real 2025 and 2026 wage rows; a world's wages are its own century's now,
 * owner, Dec 7, 2026: "No real figures in my game".)
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { enactLaw, LAWS_MODULE_ID } from "../../../src/core2/modules/laws";
import type { ModuleRow } from "../../../src/core2/module-data";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it(`a statute enacted over a scheduled row leaves no took-effect record for the row (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const place = drawPlace(seed, "took-effect-superseded");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const today = core.date;
    const day = (n: number) => addDays(makeIsoDate(today), n);
    // A scheduled rise in ten days, and a statute enacted over it, in force
    // from the day after the opening.
    // A starting-law row (not an enactment) dated ten days on, as openLaws
    // schedules them, and a statute enacted over it, in force from tomorrow.
    const lawsTable = api.moduleState(LAWS_MODULE_ID).table("laws");
    const scheduled = {
      id: "law:US:federal:minimum-wage:general:test-scheduled",
      jurisdiction: "US",
      level: "federal",
      series: "minimum-wage",
      tier: "general",
      value: 2500,
      unit: "minor/hour",
      effectiveDate: day(10),
      endDate: null,
      source: "test",
      retrieved: today,
      estimate: false,
    };
    lawsTable.put(scheduled as unknown as ModuleRow);
    api.moduleCalendar(LAWS_MODULE_ID).schedule({
      key: `effect:${scheduled.id}`,
      date: scheduled.effectiveDate,
      kind: "law-takes-effect",
      source: {
        tag: "SOURCED",
        citation: "test",
        asOf: today,
      },
      sourceRecordIds: [scheduled.id],
    });
    enactLaw(api, {
      jurisdiction: "US",
      level: "federal",
      series: "minimum-wage",
      value: 800,
      effectiveDate: day(1),
      measureId: "TEST-OVERRIDE",
      citation: "A statute over it.",
    });
    advanceCore(core, day(12));
    expect(
      core.eventIds.has(`law-took-effect:${scheduled.id}`),
      `${where}: took-effect for the overridden row ${scheduled.id}`,
    ).toBe(false);
  } finally {
    setBookkeeping(true);
  }
}, 1_500_000);
