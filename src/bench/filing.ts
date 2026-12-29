import page from "../../data/english/pages/O100.json" with { type: "json" };
import controls from "./data/controls.json" with { type: "json" };
import { coreAPI } from "../core2/state";
import { filingClerkFor } from "../core2/modules/campaigns";
import { meetInTalk } from "../core2/encounters";
import { talkHours } from "../director/conversation";
import { TALKS_MODULE_ID, knowsPlayer } from "../director/talks";
import { speakerVoice } from "../director/speaker-voice";
import { workSpansOf } from "../director/shift";
import officeHours from "./data/office-hours.json" with { type: "json" };
import { addDays, makeIsoDate, weekdayOf } from "../core2/kernel/dates";
import {
  filingsInContest,
  filingDeadlineFor,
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
function passage(at: number, title: string, part?: number, firstName?: string) {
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
            if ("blank" in bit && bit.blank === "first name" && firstName)
              return firstName;
            throw Error("Unknown O100 field at " + at);
          })
          .join("")
          .replace(/^"|"$/g, "")
          .trim();
    }
  throw Error("Missing O100 line " + at);
}

// A4 shares the existing one-person counter. There is no public queue
// count. Withhold it even for one other recorded hand-in here today.
// Require room for the whole filing visit before this clerk goes off duty.
function familiarGreeting(
  core: CoreState,
  clerkId: string,
  filedWith: string,
  at: CounterOpening | undefined,
  title: string,
) {
  const player = core.playerId;
  if (
    !at ||
    at.date !== core.date ||
    !player ||
    player === clerkId ||
    !knowsPlayer(core, player, clerkId)
  )
    return;
  const name = core.people.get(player)?.givenName;
  if (!name) return;
  const api = coreAPI(core);
  const end =
    at.minuteOfDay +
    api.parameter("filingVisitHours") * api.parameter("minutesPerHour");
  const spans = workSpansOf(core, clerkId, at.date);
  if (
    !(spans?.length ? spans : assumedSpans(at.date)).some(
      (span) => span.startMinute <= at.minuteOfDay && end <= span.endMinute,
    )
  )
    return;
  if (
    playerContests(api).some((contest) =>
      filingsInContest(api, contest.id).some(
        (row) =>
          row.personId !== player &&
          row.status !== "announced" &&
          row.filedOn === at.date &&
          row.filedWith === filedWith,
      ),
    )
  )
    return;
  const read = (n: number) => passage(n, title, undefined, name);
  return {
    hello: read(58),
    picks: [59, 61, 63, 65].map((n) => ({ text: read(n), reply: read(n + 1) })),
    silent: read(69),
  };
}

// O100 A3 is about the end of the day, not a lunch break. Use the
// recipient's own hours, with the same fallback as the open counter.
function closingSoon(core: CoreState, clerk: string, at?: CounterOpening) {
  if (!at || at.date !== core.date) return false;
  const day = (date: string) => workSpansOf(core, clerk, date);
  const recorded = Array.from({ length: 14 }, (_, n) =>
    addDays(makeIsoDate(at.date), n),
  ).some((date) => day(date)?.length);
  const spans = recorded ? (day(at.date) ?? []) : assumedSpans(at.date);
  const remaining = Math.max(...spans.map((s) => s.endMinute)) - at.minuteOfDay;
  return (
    remaining > 0 &&
    remaining <= 10 &&
    spans.some(
      (s) => s.startMinute <= at.minuteOfDay && at.minuteOfDay < s.endMinute,
    )
  );
}

function closingGreeting(title: string, last: boolean, tomorrow: boolean) {
  const line = (n: number) => passage(n, title, 0);
  const answer = (n: number) => {
    if (!last) return line(n + 1);
    // The writer's last-day answers are swaps on the questions.
    const pick = page.parts
      .find((p) => p.at === 42)!
      .talks[0]!.picks.find((p) => p.at === n)!;
    const swap = pick.bits.find((bit) => "swaps" in bit);
    if (!swap || !("swaps" in swap) || !swap.swaps)
      throw Error("Missing closing answer");
    return swap.swaps[0]!.bits[0]!.say.replace(/^"|"$/g, "");
  };
  return {
    hello: line(44),
    picks: [45, 47, ...(last || tomorrow ? [49] : []), 51].map((n) => ({
      at: String(n),
      text: line(n).replace(/"$/, ""),
      reply: n < 49 ? line(n + 1) : answer(n),
    })),
    silent: line(54),
  };
}

export function counterVisit(
  core: CoreState,
  id: string,
  filedWith: string,
  at?: CounterOpening,
) {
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
  const voice = person && speakerVoice(core, person.id);
  const closing = person && closingSoon(core, person.id, at);
  const speaks = closing ? voice === 7 : voice && [6, 7, 9].includes(voice);
  const late = () => {
    const deadline = filingDeadlineFor(
      api,
      contest,
      filingSideFor(api, contest, party),
    );
    const date = addDays(makeIsoDate(core.date), 1);
    const next = counterOpening(core, filedWith, { date, minuteOfDay: 0 });
    return closingGreeting(
      contest.title,
      deadline === core.date,
      date <= deadline && (!next || next.date === date),
    );
  };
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
                  closing: closing ? late() : undefined,
                  familiar:
                    !closing && voice === 7
                      ? familiarGreeting(
                          core,
                          clerk.personId,
                          filedWith,
                          at,
                          contest.title,
                        )
                      : undefined,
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

// Ordinary exchanges introduce the two speakers. Looking, leaving before
// answering, and an old save with no recorded answer establish nothing.
export function leftAfterReply(
  core: CoreState,
  playerId: string,
  clerk: string,
  contestId: string,
  filedWith: string,
  reply: string | null,
) {
  const player = core.people.get(playerId);
  if (
    !player ||
    !reply ||
    !["10", "12", "13", "45", "47", "49", "51"].includes(reply)
  )
    return;
  const api = coreAPI(core);
  meetInTalk(
    api,
    playerId,
    clerk,
    player.placeId,
    talkHours(1),
    `conversation:${playerId}:${clerk}:${core.date}:met`,
  );
  if (reply === "13") {
    const id = `filing-inquiry:${playerId}:${contestId}`;
    api
      .moduleState(TALKS_MODULE_ID)
      .table("heard")
      .put({ id, clerk, filedWith, date: core.date });
  }
}
