import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

interface Month {
  at: string;
  /** Its staff at its last staffing review. */
  staff: number;
  /** Its openings filled now, which a staffing review counts later. */
  filled: number;
  /** What its outside buyers pay it a month now. */
  outsideMinor: number;
}

interface Seen {
  id: string;
  /** Openings it had posted or filled by its second month. */
  posted?: number;
  months: Month[];
}

/** A founded business's outside buyers' flows, or none where it won no outside buyers. */
const outsideFlows = (core: CoreState, id: string) =>
  [...(residentsRuntime(core)?.flows.values() ?? [])].filter(
    (flow) =>
      flow.kind === "outside-sales" && flow.payeeId === id && !flow.endedAt,
  );

/**
 * Plays a world month by month and follows every business founded in it that
 * won outside buyers: its staff, what those buyers pay it, and the openings
 * it posted. With `until`, it stops at the first month the rows satisfy it.
 */
function followFoundings(
  seed: string,
  placeKey: string,
  days: number,
  until?: (rows: Seen[]) => boolean,
) {
  setBookkeeping(false);
  const { core } = buildBenchWorld(seed, gameStartDate(), {
    twoLevel: true,
    placeKey,
  });
  const jobs = coreAPI(core).moduleState("jobs");
  const seen = new Map<string, Seen>();
  for (let day = 0; day < days; day += 30) {
    advanceCore(core, addDays(makeIsoDate(core.date), 30));
    for (const id of core.organizations.keys()) {
      if (!id.startsWith("organization:founded:")) continue;
      if (core.finance.businesses.get(id)?.closedAt) continue;
      const flows = outsideFlows(core, id);
      if (!flows.length) continue;
      let row = seen.get(id);
      if (!row) seen.set(id, (row = { id, months: [] }));
      const employer = jobs.table("employers").get(id) as
        { staffing?: { staff: number } } | undefined;
      const count = (status: string) =>
        jobs.table("positions").query("byEmployerStatus", [id, status]).length;
      const age = (Date.parse(core.date) - Date.parse(id.slice(-10))) / 864e5;
      if (employer?.staffing && row.posted === undefined && age >= 45)
        row.posted = count("open") + count("filled");
      row.months.push({
        at: core.date,
        staff: employer?.staffing?.staff ?? 0,
        filled: count("filled"),
        outsideMinor: flows.reduce((n, flow) => n + flow.amountMinor, 0),
      });
    }
    if (until?.([...seen.values()])) break;
  }
  return [...seen.values()];
}

/**
 * Each founding posts its openings by its second month; its outside buyers pay
 * it nothing before its first hire; and a month after its first hire, still
 * staffed, they pay it.
 */
function expectPaidFromFirstHire(where: string, rows: Seen[]) {
  for (const row of rows) {
    if (row.posted !== undefined)
      expect(
        row.posted,
        `${where}: ${row.id} posted no opening by its second month`,
      ).toBeGreaterThan(0);
    const hired = row.months.findIndex((month) => month.staff > 0);
    for (const month of hired < 0 ? row.months : row.months.slice(0, hired))
      expect(
        month.outsideMinor,
        `${where}: ${row.id}'s outside buyers paid it ${month.outsideMinor} a month on ${month.at}, before it had hired anyone`,
      ).toBe(0);
    const after = hired < 0 ? undefined : row.months[hired + 1];
    if (after && after.staff > 0)
      expect(
        after.outsideMinor,
        `${where}: ${row.id} hired by ${row.months[hired]!.at} but its outside buyers paid it nothing on ${after.at}`,
      ).toBeGreaterThan(0);
  }
}

const summary = (rows: Seen[]) =>
  rows
    .map((row) => {
      const hired = row.months.find((month) => month.staff > 0);
      return `${row.id}: ${hired ? `first hire seen ${hired.at}` : "not yet hired"}, ${row.months.at(-1)!.outsideMinor} a month at the end`;
    })
    .join("; ");

describe("a founded business is paid by the outside buyers it won from its first hire", () => {
  it("in Skagway, Alaska (0270760, seed 8f3ccb88...), every founding posts its openings, is paid nothing before its first hire and is paid after it", () => {
    const seed =
      "8f3ccb88950177eb7865cdf9e9309e08981110a90485863070461caa82dfce65";
    const where = `Skagway, Alaska (0270760), seed ${seed}`;
    const rows = followFoundings(seed, "0270760", 300);
    // Which firms the world founds is its own, so the rule is checked on every founding that wins
    // buyers, never a count of one seed's foundings (owner, Dec 8, 2026: "Yes, rewrite the test").
    expect(
      rows.length,
      `${where}: no founding won outside buyers`,
    ).toBeGreaterThan(0);
    expect(
      // A founding has hired once it fills an opening; it can close for its
      // losses before a staffing review counts that staff (owner, Dec 8, 2026:
      // "Change both and merge").
      rows.some((row) =>
        row.months.some((month) => month.staff > 0 || month.filled > 0),
      ),
      `${where}: no founding hired within the run`,
    ).toBe(true);
    expectPaidFromFirstHire(where, rows);
    process.stdout.write(
      `founded outside buyers: ${where}: ${summary(rows)}\n`,
    );
  }, 900_000);

  it("in a town of 10,000 to 50,000 drawn from all 56, where a founding wins outside buyers and hires, the same holds", () => {
    // GOLDEN_PATH_SEED replays one run; draw 0 is the seed itself.
    const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
    // A founding that has hired, seen a month after its first staffed month.
    const hiredAndSeenAfter = (rows: Seen[]) =>
      rows.some((row) => {
        const hired = row.months.findIndex((month) => month.staff > 0);
        return hired >= 0 && row.months[hired + 1] !== undefined;
      });
    const tried: string[] = [];
    let built = 0;
    for (let draw = 0; draw < 600 && built < 6; draw += 1) {
      const place = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "founded-outside-buyers",
      );
      const people = placePopulation(place.key, place.seed);
      // A town this size founds firms within a year and is quick to play;
      // a smaller one may found none, a larger one plays too slowly.
      if (people === null || people < 10_000 || people > 50_000) {
        tried.push(`${place.name} (${place.key}) ${people ?? "no town"}`);
        continue;
      }
      const where = `${place.name} (${place.key}), ${people} people, world seed ${place.seed}, run seed ${seed} draw ${draw}`;
      built += 1;
      let rows: Seen[];
      try {
        rows = followFoundings(place.seed, place.key, 360, hiredAndSeenAfter);
      } catch (error) {
        if (!(error instanceof NoPlayerHereError)) throw error;
        tried.push(`${where}: opens no game`);
        continue;
      }
      if (
        !rows.some((row) =>
          row.months.some((month) => month.staff > 0 || month.filled > 0),
        )
      ) {
        // The rule holds at every founding followed, in a place passed over too.
        expectPaidFromFirstHire(where, rows);
        tried.push(
          `${where}: ${rows.length} foundings won outside buyers, none hired in 12 months${rows.length ? ` (${summary(rows)})` : ""}`,
        );
        continue;
      }
      expect(
        rows.length,
        `${where}: no founding won outside buyers`,
      ).toBeGreaterThan(0);
      expect(
        // A founding has hired once it fills an opening; it can close for its
        // losses before a staffing review counts that staff (owner, Dec 8, 2026:
        // "Change both and merge").
        rows.some((row) =>
          row.months.some((month) => month.staff > 0 || month.filled > 0),
        ),
        `${where}: no founding hired within the run`,
      ).toBe(true);
      expectPaidFromFirstHire(where, rows);
      process.stdout.write(
        `founded outside buyers: ${where}: ${summary(rows)}; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no founding won outside buyers and hired in ${built} towns of 10,000 to 50,000: ${tried.join("; ")}; run seed ${seed}`,
    );
  }, 3_600_000);
});
