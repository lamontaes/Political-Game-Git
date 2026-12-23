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
import { addMonths, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { PutOffRow } from "../../../src/core2/office-day-duties";
import { coreAPI } from "../../../src/core2/state";
import { ordersDecide, ordersView } from "../../../src/bench/office";
import { leaveAll, playAs, playDays } from "../../support/office-play";

// A duty let go by is a row of its own each time it goes by, and nothing ever
// cleared them, so an office kept a whole career of them
// and the day's plan read them all (CTO, Dec 22). They are kept for the year
// that Your office tells.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** How far back the let-goes run: past the year that is kept. */
const MONTHS = 16;

/**
 * What a mayor let go by in weeks of real play, then the same duties let go by
 * each month of the sixteen before, oldest first, through the office's own
 * writer. What is kept and told is read from these records and the date alone,
 * so the sixteen months are not lived a day at a time.
 */
function letGoForMonths(draw: string) {
  const play = playAs("mayor", draw);
  const { core, personId, where } = play;
  const api = coreAPI(core);
  setStops(
    api,
    personId,
    Object.fromEntries(
      Object.keys(stopsOf(api, personId)).map((kind) => [kind, true]),
    ),
  );
  const played: PutOffRow[] = [];
  for (
    let more = 0;
    more < 6 && new Set(played.map((r) => r.kind)).size < 2;
    more += 1
  ) {
    playDays(play, 14, () => {
      for (const item of ordersView(core))
        if (item.kind === "duty") ordersDecide(core, item.entryId, "pass");
      leaveAll(play);
    });
    played.splice(0, Infinity, ...officeHost.putOffs(api, personId));
  }
  expect(played.length, `${where}: some let go by`).toBeGreaterThan(0);
  const every: PutOffRow[] = [];
  for (let month = MONTHS; month >= 0; month -= 1)
    for (const row of played) {
      const date = addMonths(makeIsoDate(row.date), -month);
      every.push({
        ...row,
        date,
        id: `put-off:${personId}:${row.kind}:${row.targetId}:${date}`,
      });
    }
  every.sort((a, b) => a.date.localeCompare(b.date));
  for (const row of every) {
    officeHost.keepPutOff(api, row);
    for (const kept of officeHost.putOffs(api, personId))
      if (kept.date <= row.date)
        expect(
          kept.date >= officeYearFrom(row.date),
          `${where}: ${kept.id}`,
        ).toBe(true);
  }
  return { play, every };
}

describe(`the duties an office let go by (draw ${seed})`, () => {
  it("are kept for a year, and what became of each still reads the same", () => {
    const { play, every } = letGoForMonths(seed);
    const { core, personId, where } = play;
    const api = coreAPI(core);
    const kept = officeHost.putOffs(api, personId);
    expect(every.length, `${where}: older ones dropped`).toBeGreaterThan(
      kept.length,
    );
    // The year told from what is kept is the year told from every row there ever was.
    const since = officeYearFrom(core.date);
    const told = officeTold(core, personId, since);
    expect(told.length, where).toBeGreaterThan(MONTHS / 2);
    const all = vi.spyOn(officeHost, "putOffs").mockReturnValue(every);
    expect(officeTold(core, personId, since), where).toEqual(told);
    all.mockRestore();
    process.stdout.write(
      `${where}: ${core.date}, ${every.length} let go by in all, ${kept.length} kept, ${
        told
          .filter((row) => row.came === "missed")
          .map((row) => `${row.date} ${row.line}`)
          .join("; ") || "none missed for the year"
      }\n`,
    );
  }, 240_000);
});
