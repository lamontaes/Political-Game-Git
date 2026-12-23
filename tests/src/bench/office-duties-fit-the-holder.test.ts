// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { calendarItems } from "../../../src/bench/calendar";
import { officeCases } from "../../../src/bench/office-cases";
import { addDaysText, weekdayOf } from "../../../src/core2/kernel/dates";
import { CASES_MODULE_ID } from "../../../src/core2/modules/constituent-cases";
import { officeActsOf } from "../../../src/core2/modules/office-day";
import { residentPerson, runtimes } from "../../../src/core2/residents-reads";
import { workSpansOnDateV1 } from "../../../src/core2/work-spans-v1";
import { coreAPI } from "../../../src/core2/state";
import { removeCountedPerson } from "../../../src/core2/modules/residents";
import type { ModuleRow } from "../../../src/core2/module-data";
import { playAs, playDays, type OfficePlay } from "../../support/office-play";

// The player's own time comes after the day's shifts, so a duty planned on a
// day an evening job fills is never done: a council member who works until
// midnight had weekday duties on the calendar and did none (Dec 21).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

const DAY_MINUTES = 24 * 60;
const dutiesOf = ({ core, personId }: OfficePlay) =>
  calendarItems(core, personId).filter((item) => item.kind === "duty");
const works = ({ core, personId }: OfficePlay, date: string) =>
  workSpansOnDateV1(coreAPI(core), {
    controlledPersonId: personId,
    date,
  }).totalPlannedMinutes > 0;

/** A drawn council member whose job takes some weekdays and leaves a day off. */
function memberWithAJob(): OfficePlay {
  const passed: string[] = [];
  for (let draw = 0; draw < 5; draw += 1) {
    const play = playAs("council", `${seed}:job:${draw}`);
    const week = Array.from({ length: 7 }, (_, at) =>
      addDaysText(play.core.date, at + 1),
    );
    const weekday = (date: string) => ![0, 6].includes(weekdayOf(date));
    if (
      week.some((date) => weekday(date) && works(play, date)) &&
      !week.every((date) => works(play, date)) &&
      // A shift that runs past midnight is no evening shift to move.
      [...play.core.work.commitmentsByPerson.get(play.personId)!].every((id) =>
        play.core.work.commitments
          .get(id)!
          .slots.every((s) => s.startMinute + s.minutes <= DAY_MINUTES),
      )
    )
      return play;
    passed.push(play.where);
  }
  throw new Error(`Nobody had a job with a day off: ${passed.join("; ")}`);
}

describe("the duties of an officeholder", () => {
  it(`fall on days their own job leaves them time (draw ${seed})`, () => {
    const play = memberWithAJob();
    const { core, personId, where } = play;
    // The same days and hours of work, with each shift ending at midnight.
    for (const id of core.work.commitmentsByPerson.get(personId)!) {
      const row = core.work.commitments.get(id)!;
      core.work.commitments.set(id, {
        ...row,
        slots: row.slots.map((slot) => ({
          ...slot,
          startMinute: DAY_MINUTES - slot.minutes,
        })),
      });
    }
    const opened = core.date;
    const booked = dutiesOf(play);
    expect(booked.length, where).toBeGreaterThan(0);
    for (const item of booked)
      expect(
        works(play, item.date),
        `${where}: ${item.line} on ${item.date}, a day they work to midnight`,
      ).toBe(false);
    playDays(play, 14);
    const done = officeActsOf(coreAPI(core), personId).filter(
      (act) => act.date > opened && act.kind !== "vote",
    );
    expect(done.length, `${where}: duties done`).toBeGreaterThan(0);
  }, 240_000);

  it(`name a visitor the game only counts so far (draw ${seed})`, () => {
    const play = playAs("mayor", `${seed}:visitor`);
    const { core, personId, where } = play;
    const visitorId = runtimes
      .get(core)!
      .store.ids.find(
        (id) => !core.people.has(id) && residentPerson(core, id),
      )!;
    expect(visitorId, `${where}: a counted resident`).toBeDefined();
    // Who came in the month before day one is still waiting too.
    const waiting = () =>
      officeCases(core, personId)
        .map((row) => row.name)
        .sort();
    const before = waiting();
    coreAPI(core)
      .moduleState(CASES_MODULE_ID)
      .table("cases")
      .put({
        id: `case:${visitorId}:${core.date}`,
        personId: visitorId,
        officialId: personId,
        problem: "looking-for-work",
        severity: 1,
        standing: 0,
        facts: {},
        opened: core.date,
        respondBy: "2025-02-20",
        status: "open",
        handledBy: null,
        outcome: null,
      } as unknown as ModuleRow);
    const { givenName, familyName } = residentPerson(core, visitorId)!;
    const name = `${givenName} ${familyName}`;
    expect(before, where).not.toContain(name);
    expect(waiting(), where).toEqual([...before, name].sort());
    const hours = dutiesOf(play).filter((item) =>
      item.recordIds.some((id) => id.includes("office-hours")),
    );
    expect(hours.length, where).toBeGreaterThan(0);
    for (const item of hours) expect(item.line, where).toContain(name);
    // Looking at the calendar makes nobody a full person.
    expect(core.people.has(visitorId)).toBe(false);
    // One who dies with a case open isn't coming, and the page still opens.
    removeCountedPerson(core, visitorId, "test:death");
    expect(waiting(), where).toEqual(before);
    for (const item of dutiesOf(play)) expect(item.line).not.toContain(name);
  }, 240_000);
});
