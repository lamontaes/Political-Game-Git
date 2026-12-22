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
import { playAs, playDays } from "../../support/office-play";

// A duty let go by is a row of its own each time it goes by, and nothing ever
// cleared them, so an office kept a whole career of them
// and the day's plan read them all (CTO, Dec 22). They are kept for the year
// that Your office tells.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const MONTHS = 16;

/** Every duty let go by for sixteen months, as a mayor who holds the office for them; null for one who died or left it sooner. */
function letAllGoBy(draw: string) {
  const play = playAs("mayor", draw);
  const { core, personId, where } = play;
  const api = coreAPI(core);
  // Stopped for everything: each duty is let pass and comes back to go by again, and the bills on the
  // desk, the open posts and the votes beside it are answered, as a mayor would before going on.
  setStops(
    api,
    personId,
    Object.fromEntries(
      Object.keys(stopsOf(api, personId)).map((kind) => [kind, true]),
    ),
  );
  const ever = new Map<string, PutOffRow>();
  for (let month = 0; month < MONTHS; month += 1) {
    playDays(play, 30);
    const kept = officeHost.putOffs(api, personId);
    for (const row of kept) ever.set(row.id, row);
    const newest = kept
      .map((row) => row.date)
      .sort()
      .at(-1);
    if (newest)
      for (const row of kept)
        expect(row.date >= officeYearFrom(newest), `${where}: ${row.id}`).toBe(
          true,
        );
  }
  const days = [...ever.values()].map((row) => row.date).sort();
  const lasted = days.length > 0 && days[0]! < officeYearFrom(days.at(-1)!);
  return { play, ever, lasted, days };
}

describe(`the duties an office let go by (draw ${seed})`, () => {
  it("are kept for a year, and what became of each still reads the same", () => {
    const short: string[] = [];
    let found: ReturnType<typeof letAllGoBy> | undefined;
    for (let draw = 0; draw < 3 && !found; draw += 1) {
      const tried = letAllGoBy(draw ? `${seed}:${draw}` : seed);
      if (tried.lasted) found = tried;
      else
        short.push(
          `${tried.play.where}: ${tried.days[0]} to ${tried.days.at(-1)}, ${tried.play.core.people.get(tried.play.personId as never)?.alive ? "left office" : "died"}`,
        );
    }
    process.stdout.write(`held office too short: ${short.join("; ")}\n`);
    if (!found) throw new Error(`No mayor of a year: ${short.join("; ")}`);
    const { play, ever } = found;
    const { core, personId, where } = play;
    const api = coreAPI(core);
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
