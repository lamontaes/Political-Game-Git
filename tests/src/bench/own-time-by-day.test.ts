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
