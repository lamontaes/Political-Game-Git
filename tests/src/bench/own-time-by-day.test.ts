// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { officeActsOf } from "../../../src/core2/modules/office-day";
import { parameter } from "../../../src/core2/parameters";
import { coreAPI } from "../../../src/core2/state";
import { leaveAll, playAs, playDays } from "../../support/office-play";

// A new mayor's morning said they had already given an interview, and spent an
// hour with a colleague, before the day had begun. What a character does of
// their own waits for the day to open.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

it.each([1, 2, 3])(
  `nothing of a day is done before the day opens (place %i, draw ${seed})`,
  (at) => {
    const play = playAs("mayor", `${seed}:own-time:${at}`);
    const { core, personId, player, where } = play;
    const opens = parameter("playerOwnTimeStartMinute", core.data.parameters);
    const from = core.date;
    const acts = () => officeActsOf(coreAPI(core), personId);
    const early: string[] = [];
    // The days are played one press at a time, so each morning is looked at as the player sees it.
    for (let day = 0; day < 14; day += 1) {
      playDays(play, 1, () => leaveAll(play));
      const now = player.packet!.at;
      if (now.minuteOfDay < opens)
        for (const act of acts())
          if (act.date === now.date && act.date > from)
            early.push(`${act.kind} on ${act.date} at ${now.minuteOfDay}`);
    }
    expect(early, where).toEqual([]);
    // The waiting takes nothing away: the days still hold what the character does of their own.
    const own = acts().filter((act) => act.date > from);
    expect(own.length, `${where}: did nothing in two weeks`).toBeGreaterThan(0);
  },
  240_000,
);

it.each(["governor", "council"] as const)(
  `the character does nothing of their own in hours the player is out (%s, draw ${seed})`,
  (role) => {
    const play = playAs(role, `${seed}:out:${role}`);
    const { core, personId, player, where } = play;
    const hour = parameter("minutesPerHour", core.data.parameters);
    const { attendanceAction, absenceAction } = core.data.work!;
    /** Whether they go to a shift of their job is asked at its hour, and takes none of its own. */
    const shift = new Set([attendanceAction.id, absenceAction.id]);
    /** What the character began of their own, by the minute they began it. */
    const own = () =>
      player.selfChosen.filter((row) => !shift.has(row.actionId));
    const both: string[] = [];
    let out = 0;
    // Twenty mornings, seven to noon, as a visit and the trip to it would take them.
    for (let day = 0; day < 40 && out < 20; day += 1) {
      playDays(play, 1, () => leaveAll(play));
      const from = player.packet!.at;
      const before = own().length;
      if (player.spend(5)?.packet.kind !== "complete") continue;
      out += 1;
      const until = player.packet!.at;
      expect(until, where).toEqual({
        date: from.date,
        minuteOfDay: from.minuteOfDay + 5 * hour,
      });
      for (const row of own().slice(before))
        both.push(`${row.actionId} at ${row.at.date} ${row.at.minuteOfDay}`);
    }
    expect(out, `${where}: mornings out`).toBe(20);
    expect(both, where).toEqual([]);
    // The hours the player was out take nothing away for good: the afternoons still hold it.
    playDays(play, 1, () => leaveAll(play));
    expect(own().length, `${where}: did nothing of their own`).toBeGreaterThan(
      0,
    );
    expect(core.people.get(personId)?.alive, where).toBe(true);
    process.stdout.write(
      `${where}: out ${out} mornings, ${own().length} begun of their own\n`,
    );
  },
  240_000,
);
