// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { officeActsOf } from "../../../src/core2/modules/office-day";
import { coreAPI } from "../../../src/core2/state";
import { playAs, playDays, type OfficeRole } from "../../support/office-play";

// The game held a mayor's meetings, office hours, address and town hall with
// nothing on the calendar (CTO's play, Dec 21; owner, Oct 29: "you look at your
// calendar and you have a bunch of stuff booked"). A month in each office, in a
// place drawn from all 56 on a seed nobody chose: every act of the office was on
// the calendar, on its own day, on a morning before that day.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ROLES: readonly OfficeRole[] = ["mayor", "county-board", "governor"];
// What comes of a bill or a post the moment it arrives, not a day's duty.
const NOT_BOOKED = new Set(["vote", "sign", "veto", "item-veto", "speak"]);

describe.each(ROLES)("a %s's month", (role) => {
  it("puts every duty on the calendar before its day, with who and what", () => {
    const play = playAs(role, seed);
    const { core, personId, where } = play;
    const opened = core.date;
    const mornings = playDays(play, 31);
    const acts = officeActsOf(coreAPI(core), personId).filter(
      (act) => act.date > opened && !NOT_BOOKED.has(act.kind),
    );
    expect(acts.length, `${where}: acts of the office`).toBeGreaterThan(2);
    for (const act of acts) {
      const booked = [...mornings].find(
        ([morning, items]) =>
          morning < act.date &&
          items.some(
            (item) =>
              item.kind === "duty" &&
              item.date === act.date &&
              item.recordIds.some(
                (id) => id === act.recordId || id.includes(`:${act.kind}:`),
              ),
          ),
      );
      expect(booked, `${where}: ${act.kind} on ${act.date}`).toBeDefined();
    }
    // Words, never an engine's key or id.
    for (const items of mornings.values())
      for (const item of items)
        if (item.kind === "duty")
          expect(item.line, where).not.toMatch(/[_{}]|\w:\w|\d{4}-\d{2}/);
  }, 240_000);
});
