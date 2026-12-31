import { fullName } from "../english/said-as";
/**
 * What the Calendar's week rows show: the calendar's own items, each with the
 * people on its record and the room the record names. Nothing is stored and no
 * item is added here; a day with no room on record has no picture, and a child
 * has a name and no face.
 */
import { calendarItems, type CalendarItem } from "./calendar";
import { addDays, makeIsoDate } from "../core2/kernel/dates";
import { filingsInContest, standing } from "../core2/modules/elections";
import { memberKey, members } from "../core2/modules/legislature";
import { officeHost } from "../core2/modules/office-day";
import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import { facePlace } from "./government";
import { bodyPicture } from "./legislature";
import { backdropFile, faceOf, officeWorkplace } from "./scene";
import scenePlaces from "./data/scene-places.json" with { type: "json" };

const NOON = 12 * 60;

export interface CalendarPerson {
  /** What a click opens: the person, or `official:<term>` for a named official. */
  cardId: string;
  name: string;
  /** The family name, for a row that holds many people. */
  short: string;
  face: ReturnType<typeof faceOf>;
}

export type CalendarWeekItem = CalendarItem & {
  people: CalendarPerson[];
  /** The picture of the room the record names, or null. */
  room: string | null;
};

/** The Sunday the date's week starts on. */
export const weekStartOf = (date: string): string =>
  addDays(makeIsoDate(date), -new Date(`${date}T00:00:00Z`).getUTCDay());

export function calendarWeek(core: CoreState, personId: string) {
  const api = coreAPI(core);
  const viewer = core.people.has(personId) ? facePlace(core, personId) : "";
  const faces = new Map<string, CalendarPerson["face"]>();
  const faceFor = (id: string) => {
    if (!faces.has(id)) faces.set(id, viewer ? faceOf(core, id, viewer) : null);
    return faces.get(id)!;
  };
  const resident = (id: string): CalendarPerson[] => {
    const person = core.people.get(id);
    return person
      ? [
          {
            cardId: person.id,
            name: fullName(person),
            short: person.familyName,
            face: faceFor(person.id),
          },
        ]
      : [];
  };
  const seated = (officeId: string): CalendarPerson[] =>
    members(api, officeId).map((term) => {
      const id = term.personId ?? term.id;
      return {
        cardId: memberKey(term),
        name: fullName(term.identity),
        short: term.identity.familyName,
        face: faceFor(id),
      };
    });
  const pictures = new Map<string, string | null>();
  const picture = (place: string | null | undefined) => {
    if (!place) return null;
    if (!pictures.has(place))
      pictures.set(place, backdropFile(place, NOON).url ?? null);
    return pictures.get(place)!;
  };
  const bodyRoom = (officeId: string) =>
    picture(bodyPicture(core, personId, officeId, true));
  const shown = (item: CalendarItem): CalendarWeekItem => {
    switch (item.kind) {
      case "birthday":
      case "your-birthday":
        return { ...item, people: resident(item.recordIds[0]!), room: null };
      case "primary":
      case "election":
        return {
          ...item,
          people: [
            ...new Set(
              item.recordIds.flatMap((contestId) =>
                filingsInContest(api, contestId)
                  .filter(standing)
                  .map((filing) => filing.personId),
              ),
            ),
          ].flatMap(resident),
          room: picture(scenePlaces.electionNight.voted),
        };
      case "party-meeting":
        return {
          ...item,
          people: (item.with ?? []).flatMap(resident),
          room: null,
        };
      case "meeting": {
        const officeId = item.recordIds[0]!;
        return { ...item, people: seated(officeId), room: bodyRoom(officeId) };
      }
      case "duty": {
        const officeId = item.at === "chamber" ? seatOf(personId) : undefined;
        return {
          ...item,
          people: (item.with ?? []).flatMap(resident),
          room: officeId
            ? bodyRoom(officeId)
            : item.at === "office"
              ? picture(officeWorkplace(core, personId))
              : null,
        };
      }
      default:
        return { ...item, people: [], room: null };
    }
  };
  const seatOf = (holder: string) =>
    officeHost
      .officesOf(api, holder)
      .find((officeId) => bodyPicture(core, holder, officeId, false));
  return {
    date: core.date,
    weekStart: weekStartOf(core.date),
    items: calendarItems(core, personId, weekStartOf(core.date)).map(shown),
  };
}
