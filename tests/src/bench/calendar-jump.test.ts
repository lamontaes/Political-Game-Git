// @vitest-environment node
// The calendar offers "Go to this day" only when the clock is free: a stop that is open holds
// it, and the server refuses a jump then (BenchPlayer.advance, "Answer the open choice or stop
// first."). The rule is the one function the calendar's plate reads.
import { describe, expect, it } from "vitest";
import {
  comingUp,
  dayOrder,
  offersJump,
} from "../../../src/bench/ui/calendar.mjs";

describe("the calendar's jump to a day", () => {
  it("is offered for a later day when no stop is open", () => {
    expect(
      offersJump({ selected: "2026-05-16", date: "2026-05-02", held: false }),
    ).toBe(true);
  });
  it("is not offered while a stop is open", () => {
    expect(
      offersJump({ selected: "2026-05-16", date: "2026-05-02", held: true }),
    ).toBe(false);
  });
  it("is never offered for today or an earlier day", () => {
    for (const held of [false, true]) {
      expect(
        offersJump({ selected: "2026-05-02", date: "2026-05-02", held }),
      ).toBe(false);
      expect(
        offersJump({ selected: "2026-04-30", date: "2026-05-02", held }),
      ).toBe(false);
    }
  });
});

describe("Coming up", () => {
  it("names a duty that comes round once, on its next day, and every other thing", () => {
    const item = (date: string, line: string, series?: string) => ({
      date,
      line,
      own: series !== undefined,
      ...(series ? { series } : {}),
    });
    const listed = comingUp(
      [
        item("2026-05-04", "Daily briefing", "brief"),
        item("2026-05-01", "Daily briefing", "brief"),
        item("2026-05-02", "A birthday"),
        item("2026-05-02", "Daily briefing", "brief"),
        item("2026-05-03", "A birthday"),
      ],
      "2026-05-02",
    );
    expect(listed.map((i) => [i.date, i.line])).toEqual([
      ["2026-05-02", "A birthday"],
      ["2026-05-02", "Daily briefing"],
      ["2026-05-03", "A birthday"],
    ]);
  });
});

describe("a day's things", () => {
  it("name what happens once before what comes round, then the player's own", () => {
    const day = [
      { line: "Committee", kind: "duty", own: true, series: "committee" },
      { line: "Floor session", kind: "duty", own: true, series: "floor" },
      { line: "County board meets", kind: "meeting", own: false },
      { line: "Election Day", kind: "election", own: false },
      { line: "Yearly address", kind: "duty", own: true, series: "address" },
    ];
    const later = day.slice(0, 2);
    expect(
      day.toSorted(dayOrder([...day, ...later])).map((item) => item.line),
    ).toEqual([
      "Yearly address",
      "Election Day",
      "Committee",
      "Floor session",
      "County board meets",
    ]);
  });
});
