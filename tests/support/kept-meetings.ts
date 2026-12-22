import { daysBetween, makeIsoDate } from "../../src/core2/kernel/dates";
import { pairKey } from "../../src/core2/kernel/ids";
import { P } from "../../src/core2/parameters";
import type { CoreState } from "../../src/core2/types";

/**
 * The meetings the player said yes to (a reply whose ending keeps "meeting-set") that the game has had
 * its own time to hold (the days it gives a kept word), and the ones that never came: the two have
 * not met or talked since. Only the latest yes to each person counts, and nobody who has died.
 */
export function agreedMeetings(core: CoreState, personId: string) {
  const last = new Map<string, { id: string; date: string }>();
  for (const event of core.durableLog.values())
    if (
      event.kind === "scene.reply" &&
      event.facts?.keeps === "meeting-set" &&
      event.personIds.includes(personId as never)
    ) {
      const other = event.personIds.find((id) => id !== personId);
      if (other) last.set(other, { id: event.id, date: event.date });
    }
  const due = [...last].filter(
    ([other, reply]) =>
      core.people.get(other as never)?.alive &&
      daysBetween(makeIsoDate(reply.date), makeIsoDate(core.date)) >
        P.promiseShowAroundWindowDays,
  );
  return {
    agreed: last.size,
    due: due.length,
    neverCame: due
      .filter(([other, reply]) => {
        const met = core.relationships.get(
          pairKey(personId as never, other as never),
        );
        return !met || String(met.lastContactDate) <= reply.date;
      })
      .map(([other, reply]) => ({
        rule: "meeting-never-happened" as const,
        about: "an agreed meeting",
        said: `agreed on ${reply.date} with ${other}, not met by ${core.date} (${reply.id})`,
      })),
  };
}
