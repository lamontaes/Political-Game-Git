import page from "../../data/english/pages/O100.json" with { type: "json" };
import controls from "./data/controls.json" with { type: "json" };
import { coreAPI } from "../core2/state";
import { filingClerkFor } from "../core2/modules/campaigns";
import { speakerVoice } from "../director/speaker-voice";
import { workSpansOf } from "../director/shift";
import officeHours from "./data/office-hours.json" with { type: "json" };
import { addDays, makeIsoDate, weekdayOf } from "../core2/kernel/dates";
import {
  filingOfficeFor,
  filingPartyFor,
  filingSideFor,
  playerContests,
  playerFilingBar,
} from "../core2/modules/elections";
import { fileForOffice } from "./government";
import { hasBackdrop } from "./backdrop-places";
import scenePlaces from "./data/scene-places.json" with { type: "json" };
import type { CoreState } from "../core2/types";
import { petitionView } from "./campaign";

/** The picture for the office that takes a contest's filings. */
export function officePlace(filedWith: string): string {
  const name = filedWith.toLowerCase();
  for (const row of scenePlaces.filingOffices)
    if (!row.match || new RegExp(row.match).test(name)) {
      const place = row.places.find((p) => hasBackdrop(p));
      if (place) return place;
    }
  return "clerk-counter";
}

/** The player files for a race at the office that takes it, under the party the record ties them to. */
export function fileAtCounter(
  core: CoreState,
  playerId: string,
  contestId: string,
) {
  const result = fileForOffice(core, playerId, contestId);
  const filing = (result as { filing?: { id: string } }).filing;
  return {
    ...result,
    petition: filing ? petitionView(coreAPI(core), filing.id) : null,
  };
}

/** A moment the counter next opens: its day and the minute of that day. */
export interface CounterOpening {
  date: string;
  minuteOfDay: number;
}

/**
 * The spans of an office with no work record for its clerk: its estimated
 * weekday hours, an ESTIMATED place row (`src/bench/data/office-hours.json`, with its
 * source and spread), so that every office has hours.
 */
function assumedSpans(
  date: string,
): { startMinute: number; endMinute: number }[] {
  const hours = officeHours.estimated;
  const weekday = weekdayOf(date);
  return hours.weekdays.includes(weekday)
    ? [{ startMinute: hours.opensMinute, endMinute: hours.closesMinute }]
    : [];
}

/**
 * When the office that takes these filings is next open (owner, Nov 1:
 * "obviously the office isn't open at 8:30 p.m."): its clerk's own work spans,
 * the record Travel's "who is there now" reads, and where the records hold no
 * hours for the clerk (or name no clerk), the estimated weekday hours of every
 * office. Null when the office is open at this minute. A day off (a weekend, a
 * holiday the spans leave out) is skipped.
 */
export function counterOpening(
  core: CoreState,
  filedWith: string,
  at: { date: string; minuteOfDay: number },
): CounterOpening | null {
  const api = coreAPI(core);
  const contest = playerContests(api).find(
    (row) =>
      filingOfficeFor(api, row.id, filingSideFor(api, row, filingPartyFor(api)))
        .filedWith === filedWith,
  );
  const clerk = contest ? filingClerkFor(api, contest.id) : null;
  // Looks a fortnight ahead: no week is without a day the office is open.
  const days = Array.from({ length: 14 }, (_, ahead) =>
    addDays(makeIsoDate(at.date), ahead),
  );
  // A clerk whose records hold no work in that fortnight has no hours on
  // record: the office keeps the assumed ones.
  const recorded =
    clerk !== null &&
    days.some(
      (date) => (workSpansOf(core, clerk.personId, date)?.length ?? 0) > 0,
    );
  for (const [ahead, date] of days.entries()) {
    const spans =
      (recorded ? workSpansOf(core, clerk!.personId, date) : null) ??
      assumedSpans(date);
    if (
      ahead === 0 &&
      spans.some(
        (span) =>
          span.startMinute <= at.minuteOfDay && at.minuteOfDay < span.endMinute,
      )
    )
      return null;
    const starts = spans
      .filter((span) => ahead > 0 || span.startMinute > at.minuteOfDay)
      .map((span) => span.startMinute);
    if (starts.length) return { date, minuteOfDay: Math.min(...starts) };
  }
  return null;
}

// Only the fixed lines of the quiet counter, with the selected office filled in.
function passage(at: number, title: string, part?: number) {
  type Line = {
    at: number;
    bits: { say?: string; note?: string; blank?: string }[];
  };
  const parts: {
    talks: {
      opens: Line[];
      picks: (Line & { then: Line[] })[];
      silence?: Line[] | null;
    }[];
  }[] = page.parts;
  for (const section of parts)
    for (const talk of section.talks) {
      const line = [
        ...talk.opens,
        ...(talk.silence ?? []),
        ...talk.picks,
        ...talk.picks.flatMap((p) => p.then),
      ].find((r) => r.at === at);
      if (line)
        return (
          part === undefined ? line.bits : line.bits.slice(part, part + 1)
        )
          .map((bit) => {
            if ("say" in bit) return bit.say;
            if ("note" in bit) return bit.note;
            if ("blank" in bit && bit.blank === "the office") return title;
            throw Error("Unknown O100 field at " + at);
          })
          .join("")
          .replace(/^"|"$/g, "")
          .trim();
    }
  throw Error("Missing O100 line " + at);
}

export function counterVisit(core: CoreState, id: string, filedWith: string) {
  const api = coreAPI(core);
  const contest = playerContests(api).find((c) => c.id === id);
  const party = filingPartyFor(api);
  const bar = playerFilingBar(api, id, undefined, false, true, party);
  if (
    bar ||
    !contest ||
    filingOfficeFor(api, id, filingSideFor(api, contest, party)).filedWith !==
      filedWith
  )
    return {
      refusal:
        (controls.localRaces.refusal as Record<string, string>)[
          bar ?? "not-your-office"
        ] ?? controls.localRaces.refusal["not-your-office"],
    };
  const clerk = filingClerkFor(api, id);
  const person = clerk && core.people.get(clerk.personId);
  // Dessa's O100 A1 and B1. A quiet clerk still owns the visit.
  const speaks = person && [6, 7, 9].includes(speakerVoice(core, person.id));
  const line = (at: number) => passage(at, contest.title);
  return {
    party,
    title: contest.title,
    hand: line(18),
    clerk:
      person && clerk
        ? {
            id: clerk.personId,
            name: person.givenName + " " + person.familyName,
            title: clerk.title,
            speech: speaks
              ? {
                  hello: line(9),
                  inquire: line(13),
                  question: line(14),
                  ask: line(10),
                  papers: line(11),
                  yes: line(12),
                  look: line(19),
                  accepted: line(138),
                  check: line(141),
                  sure: passage(142, contest.title, 0),
                  lookAgain: passage(142, contest.title, 1),
                  checked: passage(142, contest.title, 2),
                  thanks: line(145),
                  welcome: line(146),
                  silent: line(148),
                }
              : null,
          }
        : null,
  };
}
