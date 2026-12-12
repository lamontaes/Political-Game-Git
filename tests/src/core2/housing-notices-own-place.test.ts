// @vitest-environment node
/**
 * Each place's landlords weigh that place's own late leases: the played
 * town's renters (counted and full) draw notices from the town's own pull,
 * and the households that live elsewhere from theirs. A notice records why it
 * was served (months owed, days late, its score and the month's pull of its
 * place). A resident whose household holds a notice it cannot pay may bring
 * it to office hours. The test draws places from all 56 until a town holds
 * renters behind on rent, naming every place passed over; set
 * GOLDEN_PATH_SEED to reproduce the draw.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { countedLate } from "../../../src/core2/housing-homeless";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { CASES_MODULE_ID } from "../../../src/core2/modules/constituent-cases";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 4;
const MONTHS = 8;

interface NoticeCase {
  id: string;
  householdId: string;
  counted?: boolean;
  noticeAt: string;
  noticeReasons?: {
    monthsOwed: number;
    daysLate: number;
    score: number;
    placePull: number;
    lateLeasesWeighed: number;
  };
}

/** How many of the town's leases, counted and full, are behind on rent today. */
function townLate(core: CoreState, town: string) {
  let late = countedLate(coreAPI(core), town, () => false).length;
  for (const [id, row] of core.finance.contracts)
    if (
      id.startsWith("lease:") &&
      !row.endedAt &&
      row.arrearsMinor > 0 &&
      row.householdId &&
      core.households.get(row.householdId)?.placeId === town
    )
      late++;
  return late;
}

describe("rent notices are weighed among each place's own late leases", () => {
  it("serves the town's renters from the town's own pull, says why, and lets a resident bring the notice to office hours", () => {
    setBookkeeping(false);
    try {
      const passed: string[] = [];
      let found: string | undefined;
      for (let draw = 0; draw < DRAWS && !found; draw++) {
        const place = drawPlace(
          draw === 0 ? seed : `${seed}:${draw}`,
          "housing-notices-own-place",
        );
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const core = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        }).core;
        const api = coreAPI(core);
        const town = core.placeMetadata?.housingTown;
        if (!town) {
          passed.push(`${where}: no played town`);
          continue;
        }
        const notices = () =>
          api
            .moduleState("housing")
            .table("cases")
            .rows() as unknown as NoticeCase[];
        const broughtNow = () =>
          (
            api
              .moduleState(CASES_MODULE_ID)
              .table("cases")
              .rows() as unknown as {
              id: string;
              personId: string;
              problem: string;
              facts: { caseId?: string };
            }[]
          ).filter((row) => row.problem === "rent-notice");
        /** The household a person lives in today, full or counted. */
        const householdOf = (personId: string) => {
          const store = residentsRuntime(core)?.store;
          const member = store?.countedMember(personId);
          return (
            core.people.get(personId)?.householdId ??
            (member === undefined
              ? undefined
              : store!.households[store!.household[member]!]!.id)
          );
        };
        // Where each household lived on the day its notice was served, and the
        // household a resident lived in on the day they brought one: people
        // move after both (Mount Kisco, New York, seed 56a90f55…: a household
        // served at its own place on 2025-03-29 lived in the town by the run's
        // end; Camden, North Carolina, seed aa7c5cb6…: a resident who brought
        // a notice on 2025-06-19 later moved to a household of their own).
        const servedAt = new Map<string, string | undefined>();
        const broughtFrom = new Map<string, string | undefined>();
        let lateMonths = 0;
        for (let m = 0; m < MONTHS; m++) {
          for (let d = 0; d < 30; d++) {
            advanceCore(core, addDays(makeIsoDate(core.date), 1));
            for (const row of notices())
              if (!servedAt.has(row.id))
                servedAt.set(
                  row.id,
                  row.counted
                    ? town
                    : core.households.get(row.householdId)?.placeId,
                );
            for (const row of broughtNow())
              if (!broughtFrom.has(row.id))
                broughtFrom.set(row.id, householdOf(row.personId));
          }
          if (townLate(core, town) > 0) lateMonths++;
        }
        const cases = notices();
        const placeOf = (row: NoticeCase) => servedAt.get(row.id);
        // A place's notices on a day are drawn from that place's own pull.
        const served = new Map<string, NoticeCase[]>();
        for (const row of cases) {
          expect(row.noticeReasons, `${where}: ${row.id}`).toBeDefined();
          const key = `${placeOf(row)}|${row.noticeAt}`;
          served.set(key, [...(served.get(key) ?? []), row]);
        }
        for (const [key, rows] of served) {
          const pull = rows[0]!.noticeReasons!.placePull;
          for (const row of rows)
            expect(row.noticeReasons!.placePull, `${where}: ${row.id}`).toBe(
              pull,
            );
          expect(
            rows.length,
            `${where}: ${key}, pull ${pull}`,
          ).toBeLessThanOrEqual(Math.floor(pull));
        }
        if (lateMonths < 3) {
          passed.push(
            `${where}: the town's renters were behind in ${lateMonths} of ${MONTHS} months`,
          );
          continue;
        }
        const inTown = cases.filter((row) => placeOf(row) === town);
        expect(
          inTown.length,
          `${where}: the town's renters were behind in ${lateMonths} of ${MONTHS} months, and ${cases.length} notices were served elsewhere`,
        ).toBeGreaterThan(0);
        // A brought notice names a notice on the household the bringer lived
        // in the day they brought it.
        const brought = broughtNow();
        expect(
          brought.length,
          `${where}: ${inTown.length} notices served in town, none brought to office hours`,
        ).toBeGreaterThan(0);
        const byId = new Map(cases.map((row) => [row.id, row]));
        for (const row of brought) {
          const notice = byId.get(String(row.facts.caseId));
          expect(notice?.householdId, `${where}: ${row.id}`).toBe(
            broughtFrom.get(row.id),
          );
        }
        const counted = inTown.filter((row) => row.counted).length;
        found = `${where}: ${inTown.length} notices in town (${counted} counted, ${inTown.length - counted} full) and ${cases.length - inTown.length} elsewhere through ${core.date}; ${brought.length} brought to office hours`;
      }
      process.stdout.write(
        `notices own place: ${found ?? "none found"}; passed over: ${passed.length ? passed.join("; ") : "none"}\n`,
      );
      expect(
        found,
        `no town held renters behind on rent; passed over: ${passed.join("; ")}`,
      ).toBeDefined();
    } finally {
      setBookkeeping(true);
    }
    // Limit, measured (Dec 12): 24 fresh draws took 44 to 300 s each, the
    // slowest at Dothan, Alabama (0121184), 167 notices in town; Boligee,
    // Alabama took 234 s. Four draws, doubled: 2,400 s.
  }, 2_400_000);
});
