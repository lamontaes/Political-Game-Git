/**
 * The town's labor market a year before the start (src/core2/labor-past.ts):
 * on day one Metrics carries last year beside people at work, people looking
 * for work and jobs open, read from the year row the economy pass's months
 * wrote, out of the same labor force; and after a played year the state's
 * figures keep the month a year back. Played in a place drawn from all 56 on a
 * seed nobody chose (GOLDEN_PATH_SEED pins one; the pin was Washington, Kansas):
 * a place whose people looking for work did not move in the year before the
 * start (last year's count the same as today's) has no year of movement to
 * read and is named and passed over. The time is the game's own played days:
 * it plays fourteen months of the place that has it (a played year runs about
 * 150 seconds), because the state's year-back figures are only there from the
 * second year.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { placeReferencePopulation } from "../../../src/core2/gov-rules/place-population";
import { corePlaceByKey } from "../../../src/core2/place-lookup";
import { metricsView } from "../../../src/bench/metrics";
import { metricsRows } from "../../support/metrics-rows";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  yearRowId,
  type OutputYearRow,
} from "../../../src/core2/output-numbers";
import { preStartHistory } from "../../../src/core2/pre-start";
import { coreAPI } from "../../../src/core2/state";

const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 3;
/** The size of place the case's limit was measured at (Washington, Kansas, about 1,100 people); a played year there runs about 150 s. */
const MAX_PEOPLE = 20_000;

describe("the town's labor market a year before the start", () => {
  it("is on Metrics from day one, out of one labor force, and the state keeps its year back", () => {
    const tried: string[] = [];
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const drawn = drawPlace(SEED, `labor-past:${draw}`);
      // Fourteen months of a big place do not fit the case's limit (a played
      // year of Washington, D.C. took over 700 s): a place over the size the
      // limit was measured at is named and passed over, read from this world's own
      // population before any world is built.
      const geoid = corePlaceByKey(drawn.key)?.sourceGeoid;
      const people = geoid
        ? placeReferencePopulation(geoid, drawn.seed)?.value
        : undefined;
      if (people !== undefined && people > MAX_PEOPLE) {
        tried.push(
          `${drawn.name} (${drawn.key}): ${people} people, over ${MAX_PEOPLE}`,
        );
        continue;
      }
      const world = buildBenchWorld(drawn.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: drawn.key,
      });
      const where = `${world.place.displayName} (${drawn.key}), seed ${drawn.seed}`;
      const core = world.core;
      const api = coreAPI(core);
      advanceCore(core, "2025-01-21" as never);
      const row = (
        view: ReturnType<typeof metricsView>,
        section: string,
        key: string,
      ) => metricsRows(view, section).find((r) => r.key === key);
      const opening = metricsView(core, world.placeId);
      const employed = row(opening, "city", "employed")!;
      const seekers = row(opening, "city", "seekers")!;
      expect(employed.before, where).toBeGreaterThan(0);
      expect(seekers.before, where).toBeGreaterThanOrEqual(0);
      // A year of the economy's movement lies between them, not a copy of today.
      if (seekers.before === seekers.now) {
        tried.push(
          `${where}: the people looking for work did not move in the year before`,
        );
        continue;
      }
      expect(seekers.before, where).not.toBe(seekers.now);
      // Last year and this year are out of the same labor force.
      expect(employed.before! + seekers.before!, where).toBe(
        employed.now + seekers.now,
      );
      // The year before is the registry's closed year row, citing the economy pass's month.
      const last = api
        .moduleState("world-metrics")
        .table("years")
        .get(yearRowId(world.placeId, 2024)) as OutputYearRow | undefined;
      expect(last?.closedAt, where).toBeTruthy();
      expect(last?.residentsLooking, where).toBe(seekers.before);
      expect(last?.inputs?.["labor.residents-looking"], where).toMatchObject({
        historyRecordId: expect.stringMatching(/^economy\.conditions:/),
      });
      const cited = last?.inputs?.["labor.residents-looking"]?.historyRecordId;
      expect(
        preStartHistory(core, { kind: "economy.conditions" }).some(
          (row) => row.id === cited,
        ),
        where,
      ).toBe(true);
      // The first reading is a month row, so "of" is on screen from day one.
      expect((seekers as { of?: number }).of, where).toBe(
        employed.now + seekers.now,
      );

      advanceCore(core, "2026-03-25" as never);
      const later = metricsView(core, world.placeId);
      for (const key of ["unemployment", "pay", "jobs"])
        expect(
          row(later, "state", key)?.before,
          `${where}: state.${key}`,
        ).toBeGreaterThan(0);
      for (const key of ["employed", "seekers"])
        expect(
          row(later, "city", key)?.before,
          `${where}: city.${key}`,
        ).toBeGreaterThanOrEqual(0);
      process.stdout.write(
        `LABOR PAST ${where}; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place's labor market moved in the year before the start (seed ${SEED}): ${tried.join("; ")}`,
    );
  }, 400_000);
});
