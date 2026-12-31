/** Event Calendar projection; the existing calendarItems owner appends these rows. */
import { acceptedPartyAttendance } from "../core2/events-attendance-records";
import type { CoreState, PersonId } from "../core2/types";
import controls from "./data/controls.json" with { type: "json" };
import type { CalendarItem } from "./calendar";
import {
  communityPlaceType,
  communityEventsFor,
} from "../core2/community-events-table";
import {
  COMMUNITY_EVENTS_MODULE_ID,
  startDatesOf,
} from "../core2/modules/community-events";
import { moduleCalendar } from "../core2/module-calendar";

export function acceptedPartyCalendarItems(
  core: CoreState,
  personId: PersonId,
): CalendarItem[] {
  return acceptedPartyAttendance(core, personId).map((row) => ({
    date: row.date,
    kind: "party-meeting",
    label: controls.calendar.lines.meeting,
    name: row.party.name,
    line: [controls.calendar.lines.meeting, row.party.name].join(" · "),
    with: [row.plan.leaderId],
    own: true,
    eventAttend: {
      invitationId: row.invitationId,
      marked: true,
      date: row.date,
    },
    recordIds: [
      row.attendanceId,
      row.invitationId,
      row.plan.id,
      row.scheduleKey,
    ],
    series: `party-meeting:${row.party.id}`,
  }));
}

/** Only actual pending community work is shown; a table rule without a booking is not an event. */
export function scheduledCommunityCalendarItems(
  core: CoreState,
  from: string,
  through: string,
): CalendarItem[] {
  if (!core.modules.has(COMMUNITY_EVENTS_MODULE_ID)) return [];
  const placeKey = core.placeMetadata.placeKey;
  if (!placeKey) return [];
  const type = communityPlaceType(placeKey, core.seed);
  const calendar = moduleCalendar(core, COMMUNITY_EVENTS_MODULE_ID);
  const items: CalendarItem[] = [];
  for (
    let year = Number(from.slice(0, 4));
    year <= Number(through.slice(0, 4));
    year++
  ) {
    for (const event of communityEventsFor(type))
      for (const date of startDatesOf(event.rule, year)) {
        if (date < from || date > through) continue;
        const key = `community-event:${event.id}:${date}`;
        const work = calendar.get(key);
        if (work?.status !== "pending" || work.date !== date) continue;
        items.push({
          date,
          kind: "community-event",
          label: "",
          name: event.name,
          line: event.name,
          own: false,
          recordIds: [work.key, ...work.sourceRecordIds],
        });
      }
  }
  return items;
}
