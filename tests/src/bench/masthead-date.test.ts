// @vitest-environment node
// The paper's masthead prints the edition's date: the day its lead story ran, as the news row
// carries it, not the day the player opens it (stop 7: the morning-after paper that read
// today's date over yesterday's news). The function the reader's masthead calls.
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { editionDate } from "../../../src/bench/ui/newspaper.mjs";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";

for (const seed of ["masthead-a", "masthead-b"]) {
  const place = drawPlace(seed);
  describe(`masthead date, ${place.name} (${place.state}), seed ${seed}`, () => {
    // Any day: derived from the drawn seed, never a named date.
    const printed = makeIsoDate("2026-01-01");
    const day = addDays(
      printed,
      [...seed].reduce((n, c) => n + c.charCodeAt(0), 0) % 300,
    );
    const opened = addDays(day, 1);
    it("shows the lead story's print day, not the day it is opened", () => {
      expect(editionDate({ date: day }, opened)).toBe(day);
      expect(editionDate({ date: day }, opened)).not.toBe(opened);
    });
    it("falls back to the day it is read when the lead has no print day", () => {
      expect(editionDate({}, opened)).toBe(opened);
      expect(editionDate(undefined, opened)).toBe(opened);
      expect(editionDate({ date: "soon" }, opened)).toBe(opened);
    });
  });
}
