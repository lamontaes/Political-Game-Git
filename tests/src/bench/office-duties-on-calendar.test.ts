// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  officeActsOf,
  officeHost,
  type OfficeActRow,
} from "../../../src/core2/modules/office-day";
import type { CalendarItem } from "../../../src/bench/calendar";
import { addDaysText, makeIsoDate } from "../../../src/core2/kernel/dates";
import { appointmentsIn } from "../../../src/core2/modules/executive";
import { lawChain } from "../../../src/core2/modules/laws";
import { DUTY_ORDER, dutiesAhead } from "../../../src/core2/office-day-duties";
import type { CoreState, PersonState } from "../../../src/core2/types";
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
const DUTY_ACTS: ReadonlySet<string> = new Set(DUTY_ORDER);
// A duty with one person or thing: the calendar named that one, and no other.
const WITH = new Set([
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
  // Whoever brings a case comes to office hours, which is what the calendar shows.
  if (act.kind === "case") return id.includes(":office-hours:");
  if (id.startsWith(`${act.kind}:`)) return true;
  const at = id.indexOf(`:${act.kind}:`);
  return (
    id.startsWith("duty:") &&
    at >= 0 &&
    (!WITH.has(act.kind) ||
      act.recordId.includes(id.slice(at + act.kind.length + 2)))
  );
}

/** Each act of the month was on an earlier morning's calendar, on the day it came. */
function onAnEarlierCalendar(
  mornings: ReadonlyMap<string, readonly CalendarItem[]>,
  acts: readonly OfficeActRow[],
  where: string,
): void {
  for (const act of acts)
    expect(
      [...mornings].some(
        ([morning, items]) =>
          morning < act.date &&
          items.some(
            (item) =>
              item.date === act.date &&
              (act.kind === "attend"
                ? // A meeting they went to hear is the body's own on the calendar, not a duty of theirs.
                  item.kind === "meeting" &&
                  item.recordIds.some((id) => act.recordId.includes(`:${id}:`))
                : item.kind === "duty" &&
                  item.recordIds.some((id) => sameDuty(id, act))),
          ),
      ),
      `${where}: ${act.kind} (${act.recordId}) on ${act.date} was on no earlier calendar`,
    ).toBe(true);
}

/** The days since `opened` on which the holder weighed a duty of the office and did something else. */
const weighedAndLeft = (
  core: CoreState,
  personId: string,
  opened: string,
): number =>
  [...core.durableLog.values()].filter(
    (row) =>
      row.kind === "person.acted" &&
      row.actorId === personId &&
      row.date > opened &&
      row.actionId !== undefined &&
      !DUTY_ACTS.has(row.actionId) &&
      row.decision?.scores.some((score) => DUTY_ACTS.has(score.actionId)),
  ).length;

// A public works director moved away overnight, the job opened, and the county
// board member had filled it before any calendar showed it (Beacon Square,
// Florida, draw 1a64b46f92389c15). A death the evening before a duty's day does that.
describe("a department head gone overnight", () => {
  it(`never brings a duty on a day the calendar had not shown it (draw ${seed})`, () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 6; draw += 1) {
      const play = playAs("mayor", `${seed}:gone:${draw}`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      // Where no head's job is theirs to fill, no days are played waiting for one.
      if (
        !appointmentsIn(api, lawChain(api).townPlaceId).some(
          (row) => row.appointedBy === personId,
        )
      ) {
        passed.push(`${where}: names no head`);
        continue;
      }
      const mornings = new Map(playDays(play, 3));
      const more = (days: number) => {
        for (const [date, items] of playDays(play, days))
          mornings.set(date, items);
      };
      const alive = () => !!core.people.get(personId as never)?.alive;
      /** A head whose job is theirs to fill, the evening before a duty of the office. */
      const onTheEve = () =>
        dutiesAhead(api, officeHost, personId)[0]?.date ===
        addDaysText(core.date, 1)
          ? appointmentsIn(api, lawChain(api).townPlaceId).find(
              (row) =>
                row.appointedBy === personId &&
                core.people.get(row.holderId as never)?.alive,
            )
          : undefined;
      for (let days = 0; days < 25 && alive() && !onTheEve(); days += 1)
        more(1);
      const gone = alive() ? onTheEve() : undefined;
      if (!gone) {
        passed.push(where);
        continue;
      }
      const head = core.people.get(gone.holderId as never) as PersonState;
      head.alive = false;
      head.diedOn = makeIsoDate(core.date);
      if (head.jobId) api.endJob(head.jobId, `died:${core.date}`);
      const died = core.date;
      more(12);
      if (!alive()) {
        passed.push(where);
        continue;
      }
      const acts = officeActsOf(api, personId).filter(
        (act) => act.date >= died && !NOT_BOOKED.has(act.kind),
      );
      onAnEarlierCalendar(mornings, acts, where);
      expect(
        acts.map((act) => act.kind),
        where,
      ).toContain("name-department-head");
      return;
    }
    throw new Error(
      `No mayor had a head they name and a duty the next day: ${passed.join("; ")}`,
    );
  }, 240_000);
});

describe.each(ROLES)("a %s's days", (role) => {
  it(`puts every duty on the calendar before its day, with who and what (draw ${seed})`, () => {
    const passed: string[] = [];
    for (let draw = 0; draw < 4; draw += 1) {
      const play = playAs(role, draw ? `${seed}:${draw}` : seed);
      const { core, personId, where } = play;
      const opened = core.date;
      const mornings = new Map(playDays(play, 31));
      const booked = () =>
        officeActsOf(coreAPI(core), personId).filter(
          (act) => act.date > opened && !NOT_BOOKED.has(act.kind),
        );
      // A council's or county board's member has about two duties a month, so
      // their weeks go on until the three acts are there.
      for (
        let more = 0;
        more < 7 &&
        booked().length <= 2 &&
        core.people.get(personId as never)?.alive;
        more += 1
      )
        for (const [date, items] of playDays(play, 10))
          mornings.set(date, items);
      const acts = booked();
      onAnEarlierCalendar(mornings, acts, where);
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
      if (acts.length > 2) return;
      // Quiet weeks show too little: another holder is drawn. It is the holder's own doing, by
      // their death or by a duty they weighed on its day and left for something else.
      expect(
        !core.people.get(personId as never)?.alive ||
          weighedAndLeft(core, personId, opened) > 0,
        `${where}: ${acts.length} acts of the office, and none was ever offered`,
      ).toBe(true);
      passed.push(`${where}: ${acts.length} acts`);
    }
    throw new Error(
      `No ${role} did three acts of the office in a hundred days: ${passed.join("; ")}`,
    );
  }, 240_000);
});
