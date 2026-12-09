/**
 * Homelessness calibration (OPUS-WORLD, owner Oct 14), in a random place from
 * all 56: the town as the player gets it (buildBenchWorld, two-level, every
 * module), run for a year. Two checks, never a draw and never a published
 * level (owner, Dec 7, 2026: "No real figures in my game"):
 *
 * - every household counted homeless (sheltered or unsheltered) lost its home
 *   through a court case on the housing engine's record, so the count is the
 *   world's own;
 * - the rent-burden curve (Zillow and UNH, in the outcome web): the share of
 *   renter households taken to court rises once rent passes 22 percent of
 *   income and faster past 32 percent.
 *
 * Seed and place from GOLDEN_PATH_SEED (random when unset), printed.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { drawPlace } from "../../../scripts/core2-year/place";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  householdIncome,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import { housingStatusCounts } from "../../../src/core2/housing-homeless";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");
const BANDS = [0.22, 0.32] as const;

describe("homelessness against the research", { timeout: 1_800_000 }, () => {
  // The drawn town, and Puerto Rico's place 7237336, which once read the
  // nation's rents and ended its year with 110 homeless of 2,253 (its county
  // shares are empty, so it now reads Puerto Rico's counties as a whole).
  const drawn = drawPlace(seed, "housing-calibration");
  it.each([
    {
      key: drawn.key,
      worldSeed: drawn.seed,
      where: `place ${drawn.key}, seed ${seed}`,
    },
    {
      key: "7237336",
      worldSeed:
        "63ef211a72f7f8d3519652d91152eaf5cda51a871ae2bed4e9221c537c7bd2f8",
      where:
        "place 7237336 (Puerto Rico), world seed 63ef211a72f7f8d3519652d91152eaf5cda51a871ae2bed4e9221c537c7bd2f8",
    },
  ])(
    "$where: every homeless household lost its home through a case on record, and court cases rise with rent burden past 22 and faster past 32 percent",
    ({ key, worldSeed, where }) => {
      setBookkeeping(false);
      const place = { key, seed: worldSeed };
      console.log(`housing-calibration: ${where}`);
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const rt = residentsRuntime(core)!;
      const months = api.parameter("macroMonthsPerYear");

      // Each counted renter household's burden on the first day: a year of rent over a year of income.
      const band = new Map<string, number>();
      for (const h of rt.store.liveHouseholds()) {
        if (h.gone || h.tenure !== "rent") continue;
        const rent = rt.flows.get(`rent:${h.id}`)?.amountMinor ?? 0;
        if (rent <= 0) continue;
        const income = householdIncome(rt, h);
        const burden = income > 0 ? (rent * months) / income : Infinity;
        band.set(h.id, BANDS.filter((edge) => burden > edge).length);
      }

      advanceCore(core, addDays(makeIsoDate(core.date), 365));

      const caseRows = api
        .moduleState("housing")
        .table("cases")
        .rows() as unknown as {
        id: string;
        householdId: string;
        stage: string;
        owedAtNoticeMinor: number;
      }[];
      const cases = new Set(caseRows.map((row) => row.householdId));
      const households = [0, 0, 0];
      const taken = [0, 0, 0];
      for (const [id, b] of band) {
        households[b]! += 1;
        if (cases.has(id)) taken[b]! += 1;
      }
      const rate = households.map((n, b) => (n ? taken[b]! / n : 0));
      // One household the burden reached, by record: the most burdened band's
      // first court case and, if it lost its home, its housing status row.
      const named =
        caseRows.find((row) => band.get(row.householdId) === 2) ??
        caseRows.find((row) => band.get(row.householdId) === 1);
      if (named) {
        const status = api
          .moduleState("housing")
          .table("statuses")
          .get(named.householdId) as unknown as { status: string } | undefined;
        console.log(
          `housing-calibration: case ${named.id} (household ${named.householdId}, burden band ${band.get(named.householdId)}, owed ${named.owedAtNoticeMinor} cents at notice, stage ${named.stage}); housing status ${status ? `${status.status} (statuses row ${named.householdId})` : "housed"}`,
        );
      }
      console.log(
        `housing-calibration: renter households by burden ${households.join("/")}, taken to court ${taken.join("/")}`,
      );
      // Cases gather above the 22 percent line: their share there is at least
      // the renters' share there. Past 32 percent they rise faster, checked
      // once a year's cases are enough to tell one case from a curve.
      const renters = households.reduce((n, v) => n + v, 0);
      const cased = taken.reduce((n, v) => n + v, 0);
      // (A share of two cases says nothing about where cases gather: with 10
      // renters above the line of 311, two cases fall below it most of the time.)
      if (cased >= 10)
        expect((taken[1]! + taken[2]!) / cased).toBeGreaterThanOrEqual(
          (households[1]! + households[2]!) / renters,
        );
      if (cased >= 10) {
        expect(rate[1]!).toBeGreaterThanOrEqual(rate[0]!);
        expect(rate[2]! - rate[1]!).toBeGreaterThanOrEqual(rate[1]! - rate[0]!);
      }

      // The town's homelessness is the world's own: no published rate sets or
      // bounds it (owner, Dec 7, 2026: "No real figures in my game"). What is
      // checked is where it comes from: every household counted homeless lost
      // its home through a court case on the housing engine's record.
      const town = core.placeMetadata?.housingTown ?? "";
      const counts = housingStatusCounts(api, town);
      const people =
        counts.housed +
        counts["doubled-up"] +
        counts.sheltered +
        counts.unsheltered;
      const homeless = counts.sheltered + counts.unsheltered;
      const caseIds = new Set(caseRows.map((row) => row.id));
      const rows = api
        .moduleState("housing")
        .table("statuses")
        .query("byPlace", [town]) as unknown as {
        id: string;
        status: string;
        caseId: string;
        since: string;
      }[];
      const homelessRows = rows.filter(
        (row) => row.status === "sheltered" || row.status === "unsheltered",
      );
      const uncaused = homelessRows.filter((row) => !caseIds.has(row.caseId));
      process.stdout.write(
        `housing-calibration: ${homeless} homeless of ${people} (${((homeless / people) * 10_000).toFixed(1)} per 10,000), ${homelessRows.length} homeless households, ${uncaused.length} without a case on record${uncaused.length ? ` (first ${uncaused[0]!.id}, case ${uncaused[0]!.caseId}, since ${uncaused[0]!.since})` : ""}\n`,
      );
      expect(homeless).toBeGreaterThanOrEqual(0);
      expect(homeless).toBeLessThanOrEqual(people);
      expect(
        uncaused.map((row) => `${row.id} (case ${row.caseId})`),
        `${where}: homeless households whose lost home is not on record`,
      ).toEqual([]);
    },
  );
});
