// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { officeActsOf } from "../../../src/core2/modules/office-day";
import { addDaysText } from "../../../src/core2/kernel/dates";
import { coreAPI } from "../../../src/core2/state";
import { playAs, playDays, type OfficeRole } from "../../support/office-play";

// The game held a mayor's meetings, office hours, address and town hall with
// nothing on the calendar (CTO's play, Dec 21; owner, Oct 29: "you look at your
// calendar and you have a bunch of stuff booked"). A month in each office, in a
// place drawn from all 56 on a seed nobody chose: every act of the office was on
// the calendar, on its own day, on a morning before that day.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ROLES: readonly OfficeRole[] = [
  "mayor",
  "council",
  "county-board",
  "legislator",
  "governor",
  "president",
];
// What comes of a bill the moment it arrives, not a day's duty.
const NOT_BOOKED = new Set(["vote", "sign", "veto", "item-veto", "speak"]);
// A duty with one person or thing: the calendar named that one, and no other.
const WITH = new Set([
  "meet-department-head",
  "talk-to-colleague",
  "cut-ribbon",
  "name-department-head",
]);

/** Whether a calendar entry's record is the one an act came from. */
function sameDuty(
  id: string,
  act: { readonly kind: string; readonly recordId: string },
): boolean {
  if (id === act.recordId) return true;
  // The cabinet's open posts are one entry while more than one waits.
  if (act.kind === "nominate")
    return id === "cabinet:US" || id.startsWith("nomination:");
  if (id.startsWith(`${act.kind}:`)) return true;
  const at = id.indexOf(`:${act.kind}:`);
  return (
    id.startsWith("duty:") &&
    at >= 0 &&
    (!WITH.has(act.kind) ||
      act.recordId.includes(id.slice(at + act.kind.length + 2)))
  );
}

describe.each(ROLES)("a %s's month", (role) => {
  it(`puts every duty on the calendar before its day, with who and what (draw ${seed})`, () => {
    const play = playAs(role, seed);
    const { core, personId, where } = play;
    const opened = core.date;
    const mornings = playDays(play, 31);
    const acts = officeActsOf(coreAPI(core), personId).filter(
      (act) => act.date > opened && !NOT_BOOKED.has(act.kind),
    );
    expect(acts.length, `${where}: acts of the office`).toBeGreaterThan(2);
    for (const act of acts) {
      const booked = [...mornings].some(
        ([morning, items]) =>
          morning < act.date &&
          items.some(
            (item) =>
              item.kind === "duty" &&
              item.date === act.date &&
              item.recordIds.some((id) => sameDuty(id, act)),
          ),
      );
      expect(
        booked,
        `${where}: ${act.kind} (${act.recordId}) on ${act.date} was on no earlier calendar`,
      ).toBe(true);
    }
    // And back: a state office's day that was on the calendar came.
    if (role === "legislator" || role === "governor")
      for (const [morning, items] of mornings)
        for (const item of items) {
          const id = item.recordIds[0]!;
          if (
            item.kind !== "duty" ||
            item.date !== addDaysText(morning, 1) ||
            item.date >= core.date ||
            !id.includes(`:${item.date}:`)
          )
            continue;
          expect(
            acts.some((act) => act.recordId === id),
            `${where}: ${item.line} on ${item.date} never happened`,
          ).toBe(true);
        }
    // Words, never an engine's key or id.
    for (const items of mornings.values())
      for (const item of items)
        if (item.kind === "duty")
          expect(item.line, where).not.toMatch(/[_{}/]|\w:\w|\d{4}-\d{2}/);
  }, 240_000);
});
