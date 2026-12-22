// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { officeTold } from "../../../src/bench/office-told";
import {
  officeHost,
  officeYearFrom,
  setStops,
  stopsOf,
} from "../../../src/core2/modules/office-day";
import type { PutOffRow } from "../../../src/core2/office-day-duties";
import { coreAPI } from "../../../src/core2/state";
import { leaveAll, playAs, playDays } from "../../support/office-play";

// A duty let go by is a row of its own each time it goes by, and nothing ever
// cleared them, so an office kept a whole career of them
// and the day's plan read them all (CTO, Dec 22). They are kept for the year
// that Your office tells.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const MONTHS = 16;

describe(`the duties an office let go by (draw ${seed})`, () => {
  it("are kept for a year, and what became of each still reads the same", () => {
    const play = playAs("mayor", seed);
    const { core, personId, where } = play;
    const api = coreAPI(core);
    // Stopped for everything and answering no duty: each goes by, and comes back to go by again.
    setStops(
      api,
      personId,
      Object.fromEntries(
        Object.keys(stopsOf(api, personId)).map((kind) => [kind, true]),
      ),
    );
    const ever = new Map<string, PutOffRow>();
    for (let month = 0; month < MONTHS; month += 1) {
      playDays(play, 30, (stops) => {
        if (!stops.includes("office-day.duty")) leaveAll(play);
      });
      const kept = officeHost.putOffs(api, personId);
      for (const row of kept) ever.set(row.id, row);
      const newest = kept
        .map((row) => row.date)
        .sort()
        .at(-1);
      if (newest)
        for (const row of kept)
          expect(
            row.date >= officeYearFrom(newest),
            `${where}: ${row.id}`,
          ).toBe(true);
    }
    const kept = officeHost.putOffs(api, personId);
    expect(kept.length, `${where}: some let go by`).toBeGreaterThan(0);
    expect(ever.size, `${where}: older ones dropped`).toBeGreaterThan(
      kept.length,
    );
    // The year told from what is kept is the year told from every row there ever was.
    const since = officeYearFrom(core.date);
    const told = officeTold(core, personId, since);
    const all = vi
      .spyOn(officeHost, "putOffs")
      .mockReturnValue([...ever.values()]);
    expect(officeTold(core, personId, since), where).toEqual(told);
    all.mockRestore();
    process.stdout.write(
      `${where}: ${core.date}, ${ever.size} let go by in all, ${kept.length} kept, ${
        told
          .filter((row) => row.came === "missed")
          .map((row) => `${row.date} ${row.line}`)
          .join("; ") || "none missed for the year"
      }\n`,
    );
  }, 900_000);
});
