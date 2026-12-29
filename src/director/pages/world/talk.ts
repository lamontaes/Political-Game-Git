/** This talk, and the ones the two of them have had before it. */
import { addDaysText, daysBetweenText } from "../../../core2/kernel/dates";
import { P } from "../../../core2/parameters";
import rules from "../../data/talk-record.json" with { type: "json" };
import { ADDRESS_FACT } from "../../opening-facts";
import { lastContact } from "../../relation-facts";
import { justTalked, knowsPlayer, talksWith } from "../../talks";
import type { PageMoment, ReaderGroup } from "../page-world";

/** Who's talking to the player. A page that asks about them needs somebody there. */
function them({ themId }: PageMoment) {
  if (!themId)
    throw new Error("This page asks about somebody, and nobody's there.");
  return themId;
}
const kept = (moment: PageMoment) =>
  talksWith(moment.core, moment.playerId, them(moment));

/** The address the page is about, and the minute it aired, where the record has one. */
function address({ core, recordId }: PageMoment) {
  const event =
    recordId === undefined ? undefined : core.durableLog.get(recordId);
  if (!event)
    throw new Error("This page is about an address, and none was given.");
  const aired = event.facts?.[ADDRESS_FACT.airsAtMinute];
  return {
    date: event.date,
    aired: aired === undefined ? undefined : Number(aired),
  };
}

function metOnceOrTwice(moment: PageMoment): boolean | undefined {
  if (!knowsPlayer(moment.core, moment.playerId, them(moment))) return false;
  const row = kept(moment);
  // They know each other some other way, and nothing counts those times.
  if (!row || row.knewBefore) return undefined;
  return row.times <= rules.littleAtMost;
}

/** The last day the two are on record together, talking or not. */
function lastTogether(moment: PageMoment): string | undefined {
  const talked = kept(moment)?.lastDate;
  const seen = lastContact(moment.core, moment.playerId, them(moment))?.date;
  return talked && (!seen || talked > seen) ? talked : seen;
}

export const talk: ReaderGroup = {
  facts: {
    "talk.just-ended": (moment) => {
      const { date, aired } = address(moment);
      if (date !== moment.at.date) return false;
      return aired === undefined ? undefined : moment.at.minuteOfDay >= aired;
    },
    "talk.next-morning": (moment) =>
      moment.at.date === addDaysText(address(moment).date, P.one) &&
      moment.at.minuteOfDay < (P.hoursPerDay / P.two) * P.minutesPerHour,
    "talk.by-phone": (moment) => moment.byPhone,
    "talk.know-each-other": (moment) =>
      knowsPlayer(moment.core, moment.playerId, them(moment)),
    "talk.met-once-or-twice": metOnceOrTwice,
    "talk.hardly-know": (moment) => {
      const row = kept(moment);
      if (row) return !row.knewBefore && row.times <= rules.littleAtMost;
      return !knowsPlayer(moment.core, moment.playerId, them(moment));
    },
    "talk.still-here": ({ at, ...moment }) => {
      const row = kept({ at, ...moment });
      if (!row || row.lastDate !== at.date) return false;
      return at.since === undefined ? undefined : row.lastMinute >= at.since;
    },
    "talk.came-back": (moment) => {
      const row = kept(moment);
      return !!row && justTalked(row, moment.at);
    },
    "talk.third-in-a-row": (moment) => {
      const row = kept(moment);
      return !!row && justTalked(row, moment.at) && row.running >= P.two;
    },
    "talk.long-time": (moment) => {
      if (!knowsPlayer(moment.core, moment.playerId, them(moment)))
        return false;
      const last = lastTogether(moment);
      return last === undefined
        ? undefined
        : daysBetweenText(last, moment.at.date) >= rules.longAgoDays;
    },
  },
  fills: {},
};
