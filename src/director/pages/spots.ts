import { raceLive } from "../../core2/campaign-day";
import { filingsOfPerson } from "../../core2/modules/elections";
import {
  campaignShiftDue,
  rememberCampaignShift,
  nextShift,
  rememberShift,
  usedShift,
} from "./next-shift";
import firstShiftOwner from "../../../data/english/exchanges/A002-owner.json" with { type: "json" };
/**
 * Opens a writer's page. The spots are rows (src/director/data/spots.json): which page,
 * which part of it, who says it and where, and when. This finds the row for a
 * moment and plays its page through the reader (page-talk.ts, page-lists.ts).
 * Nothing here knows any one page.
 */
import { meetInTalk } from "../../core2/modules/people";
import { P } from "../../core2/parameters";
import { workingNowV1 } from "../../core2/player-v1";
import { readJsonData } from "../../core2/reference/lazy-data";
import { coreAPI } from "../../core2/state";
import type { CoreState, PersonId } from "../../core2/types";
import type {
  Conversation,
  ConversationChoice,
  ConversationLine,
} from "../conversation";
import conversationRules from "../data/conversation-rules.json" with { type: "json" };
import spotList from "../data/spots.json" with { type: "json" };
import { isOnShift } from "../shift";
import { keepVoice, speakerVoice } from "../speaker-voice";
import {
  everSaid,
  heardLately,
  keepHeard,
  keepJobSpeaker,
  knowsPlayer,
  keepWorkReply,
  noteTalk,
  talkStart,
} from "../talks";
import type { PagePart, PageTalk, WrittenPage } from "./page-format";
import { paragraphOf, talkFrom, voicesOf } from "./page-lists";
import {
  answerTalk,
  holds,
  meaningsFor,
  PART,
  partNamed,
  silentTalk,
  viewTalk,
  type Answered,
  type Meanings,
  type MeaningRow,
  type PageWorld,
  type Spoken,
  type TalkView,
} from "./page-talk";
import { heardSpeech, progress } from "./world/speech";
import { pageWorld, type PageMoment } from "./page-world";

export type SpotStart =
  | "after-address"
  | "tap"
  | "party"
  | "ask"
  | "after-speech"
  | "after-vote"
  | "result-call"
  | "endorsement-ask";
export interface SpotRow {
  readonly key: string;
  readonly on: SpotStart;
  readonly does?: string;
  readonly where:
    | "square"
    | "party"
    | "their-work"
    | "our-work"
    | "meeting"
    | "phone"
    | "home";
  readonly page: string;
  readonly part: string;
  readonly opens?: string;
  readonly line?: "voice" | "page";
  readonly picks?: string;
  readonly is?: readonly string[];
  readonly when: readonly string[];
  readonly leaveOut?: readonly string[];
  readonly stopsAt?: readonly string[];
  readonly keeps?: Readonly<Record<string, readonly string[]>>;
}
export const SPOTS = spotList.spots as readonly SpotRow[];
export const SPOT_WORK: Readonly<Record<string, readonly string[]>> =
  spotList.work;

const fromPages = <T>(name: string) =>
  readJsonData(
    new URL(`../../../data/english/pages/${name}.json`, import.meta.url),
  ) as T;
const pages = new Map<string, { page: WrittenPage; meanings: Meanings }>();
function pageOf(code: string) {
  let held = pages.get(code);
  if (!held) {
    if (fromPages<{ pages: string[] }>("refused").pages.includes(code))
      throw new Error(`${code} is out.`);
    const source = fromPages<WrittenPage>(code);
    // The owner exchange was delivered separately from the page's printed lists.
    const page =
      code === "A002"
        ? {
            ...source,
            parts: source.parts.map((part) =>
              part.at === 192
                ? {
                    ...part,
                    voices: [6, 7],
                    talks: [firstShiftOwner as PageTalk],
                  }
                : part,
            ),
          }
        : source;
    held = {
      page,
      meanings: meaningsFor(
        code,
        fromPages<{ rows: MeaningRow[] }>("facts").rows,
      ),
    };
    pages.set(code, held);
  }
  return held;
}

/** What a part, or one it sits under, needs before any of it is said; null when it can't be yet. */
function partNeeds(
  page: WrittenPage,
  part: PagePart,
  meanings: Meanings,
): readonly string[] | null {
  const path = part.id.split(" / ");
  for (let depth = path.length; depth; depth -= P.one) {
    const id = path.slice(P.zero, depth).join(" / ");
    const at = page.parts.find((row) => row.id === id)?.at;
    const meaning = at === undefined ? undefined : meanings(PART, at);
    if (meaning)
      return meaning.missing || meaning.waits ? null : (meaning.needs ?? []);
  }
  return [];
}

const partAt = (page: WrittenPage, address: string): PagePart =>
  page.parts.find((row) => row.at === paragraphOf(address))!;

/** Whether the next part of the page isn't in the game yet, so the talk ends before it. */
function stopsBefore(spot: SpotRow, name: string): boolean {
  const next = partNamed(pageOf(spot.page).page, name);
  return !!spot.stopsAt?.some((place) => paragraphOf(place) === next?.at);
}

/** Where a page is while it's being played. */
interface Playing {
  readonly spot: SpotRow;
  readonly moment: PageMoment;
  readonly world: PageWorld;
  readonly voice: number;
  readonly talk: PageTalk;
  readonly view: TalkView;
}
/** A talk that is a writer's page: where it has got to, and none once it's over. */
export interface PageConversation extends Conversation {
  readonly page: {
    readonly code: string;
    readonly moment: PageMoment;
    readonly start: ReturnType<typeof talkStart>;
    readonly now?: Playing;
    /** The player has said something in it. */
    readonly met: boolean;
  };
}
export const isPage = (talk: Conversation): talk is PageConversation =>
  "page" in talk;

/** One part of a page as it can be played now, with only the picks that lead somewhere. */
function playPart(
  spot: SpotRow,
  part: PagePart,
  moment: PageMoment,
  world: PageWorld,
  voice: number,
): Playing | null {
  const { page, meanings } = pageOf(spot.page);
  const needs = partNeeds(page, part, meanings);
  if (!needs || !holds(world, needs)) return null;
  const written = spot.opens
    ? talkFrom(
        page,
        paragraphOf(spot.opens),
        spot.picks ? partAt(page, spot.picks) : part,
        (at) =>
          everSaid(
            moment.core,
            moment.playerId,
            moment.themId!,
            `${page.code}:${at}`,
          ),
        voice,
        meanings,
        world,
      )
    : part.talks[P.zero];
  if (!written) return null;
  const out = new Set((spot.leaveOut ?? []).map(paragraphOf));
  if (written.opens.some((line) => out.has(line.at))) return null;
  const leads = (answer: Answered | null) => {
    if (!answer || !answer.goes || stopsBefore(spot, answer.goes))
      return !!answer;
    const next = partNamed(page, answer.goes);
    return !!next && !!playPart(spot, next, moment, world, voice);
  };
  const talk: PageTalk = {
    opens: written.opens,
    picks: written.picks.filter(
      (pick) =>
        ![pick, ...pick.then].some((line) => out.has(line.at)) &&
        leads(answerTalk(written, pick.at, meanings, world)),
    ),
    silence:
      written.silence &&
      !written.silence.some((line) => out.has(line.at)) &&
      leads(silentTalk(written, meanings, world))
        ? written.silence
        : null,
  };
  if (written.picks.length && !talk.picks.length) return null;
  const view = viewTalk(talk, meanings, world);
  return view && { spot, moment, world, voice, talk, view };
}

const isTheirs = (line: Spoken) => !!line.who && line.who !== "You";

/** Whether the person is where a spot is, doing what it's about. */
function isAt(spot: SpotRow, moment: PageMoment, world: PageWorld): boolean {
  const { core, playerId, themId, at, byPhone } = moment;
  const person = themId ? core.people.get(themId) : undefined;
  if (spot.where === "square") {
    const d = heardSpeech(moment);
    return (
      !!d &&
      progress(moment)?.phase === "finished" &&
      [
        "rally-town-square",
        "rally-courthouse-square",
        "courthouse-square",
      ].includes(d.venue) &&
      (!spot.is || holds(world, spot.is) === true)
    );
  }
  if (!themId || !person?.alive || at.outing || at.date !== core.date)
    return false;
  if (byPhone !== (spot.where === "phone")) return false;
  if (spot.where === "party")
    return (
      !!moment.recordId &&
      !at.meetingId &&
      (!spot.is || holds(world, spot.is) === true)
    );
  if (spot.where === "phone") return !spot.is || holds(world, spot.is) === true;
  if (spot.where === "home") {
    if (
      !at.roomId ||
      at.meetingId ||
      core.people.get(playerId)?.householdId !== at.roomId
    )
      return false;
    return !!spot.is?.length && holds(world, spot.is) === true;
  }
  if (spot.where === "meeting") {
    if (!at.meetingId) return false;
  } else {
    if (at.meetingId || !at.roomId) return false;
    if (!core.organizations.has(at.roomId)) return false;
    const job = person.jobId ? core.jobs.get(person.jobId) : undefined;
    if (
      spot.does &&
      (job?.organizationId !== at.roomId ||
        !SPOT_WORK[spot.does]!.includes(job.occupationClassification ?? ""))
    )
      return false;
    if (!isOnShift(core as CoreState, themId, at.minuteOfDay, at.roomId))
      return false;
    const own = core.people.get(playerId)?.jobId;
    const mine = own && core.jobs.get(own)?.organizationId === at.roomId;
    if (spot.where === "our-work") {
      if (!mine || !workingNowV1(core as CoreState, playerId)) return false;
    } else if (mine) return false;
  }
  return !spot.is || holds(world, spot.is) === true;
}

/**
 * What a moment opens: a page; "none" when they're at a spot and no page has
 * anything to say; undefined when it isn't a spot at all. Reads and writes nothing.
 */
export function pageAt(
  moment: PageMoment,
  on: SpotStart,
): Playing | "none" | undefined {
  // A tap at our workplace carries the job actually being worked.
  if (on === "tap" && moment.recordId === undefined && moment.at.roomId) {
    const { core, playerId } = moment;
    const job = core.people.get(playerId)?.jobId;
    if (
      job &&
      core.jobs.get(job)?.organizationId === moment.at.roomId &&
      workingNowV1(core as CoreState, playerId)
    )
      moment = { ...moment, recordId: job };
  }
  const world = pageWorld(moment);
  if (on === "tap" && moment.recordId && moment.themId && moment.at.roomId) {
    const follow: SpotRow = {
      key: "shared-shift-return",
      on,
      where: "our-work",
      page: "A002",
      part: "next-shift",
      when: [],
    };
    if (isAt(follow, moment, world)) {
      const voice = speakerVoice(moment.core, moment.themId);
      const talk = nextShift(moment, voice);
      if (talk) {
        const view = viewTalk(talk, pageOf(follow.page).meanings, world);
        if (view) return { spot: follow, moment, world, voice, talk, view };
      }
      // H121 P1 (4 or 7), Y9 (4 or 9), Q7 (all). A promised return goes first.
      const { core, playerId, themId } = moment;
      if (
        voice === 4 &&
        themId !== playerId &&
        knowsPlayer(core, playerId, themId)
      ) {
        const api = coreAPI(core as CoreState);
        const known = api.knows(themId, `candidate:${playerId}`);
        const filing =
          known &&
          filingsOfPerson(api, playerId).find(
            (row) =>
              row.contestId === known.value &&
              row.status !== "short" &&
              known.learnedAt <= moment.at.date &&
              known.learnedAt >= (row.announcedOn ?? row.filedOn) &&
              raceLive(api, row),
          );
        const returning =
          filing && everSaid(core, playerId, themId, `H121:${filing.id}`);
        const campaign = filing && {
          ...moment,
          contestId: filing.contestId,
          recordId: filing.id,
        };
        if (
          campaign &&
          (returning
            ? campaignShiftDue(campaign, voice)
            : world.fact("time.morning"))
        ) {
          const spot: SpotRow = {
            key: returning ? "coworker-campaign-return" : "coworker-running",
            on,
            where: "our-work",
            page: "H121",
            part: returning ? "Y5" : "P1",
            when: [],
          };
          const start = partNamed(pageOf(spot.page).page, spot.part)!;
          return playPart(spot, start, campaign, world, voice) ?? "none";
        }
      }
    }
  }
  const here = SPOTS.filter(
    (spot) => spot.on === on && isAt(spot, moment, world),
  );
  if (!here.length) return undefined;
  const { core, playerId, themId } = moment;
  const voice = speakerVoice(core, themId!);
  // The party list has no physical meeting room. The chair’s voice selects the opening.
  // The moment picks one row, and that row's page speaks or nobody does:
  // another row's words are never tried in its place.
  const spot = here.find((row) => {
    if (!holds(world, row.when)) return false;
    if (row.where !== "party") return true;
    const { page } = pageOf(row.page);
    return voicesOf(page, partAt(page, row.part))?.includes(voice);
  });
  if (!spot) return "none";
  const { page } = pageOf(spot.page);
  // Only somebody who talks the way the part is written says it.
  if (
    spot.line === "page" &&
    !voicesOf(page, partAt(page, spot.part))?.includes(voice)
  )
    return "none";
  const playing = playPart(spot, partAt(page, spot.part), moment, world, voice);
  const first = playing?.view.opens.lines.find(isTheirs);
  // The same line doesn't come back from the same person right away.
  if (
    !playing ||
    (first && heardLately(core, playerId, themId!, `${spot.page}:${first.at}`))
  )
    return "none";
  return playing;
}

function linesOf(
  code: string,
  { playerId, themId, recordId }: PageMoment,
  rows: readonly Spoken[],
): ConversationLine[] {
  return rows.map((row) => ({
    speakerId: row.who === "You" ? playerId : themId!,
    subjectId: code,
    kind: code,
    act: "tell",
    text: row.text,
    sourceRecordIds: [`${code}:${row.at}`, ...(recordId ? [recordId] : [])],
    // Seen, not said: the page tells it.
    ...(row.who ? {} : { told: true as const }),
  }));
}
const choicesOf = (code: string, now?: Playing): ConversationChoice[] =>
  (now?.view.picks ?? []).map((pick) => ({
    key: `${code}:${pick.at}`,
    text: pick.text,
    move: "plain",
    answers: code,
    lie: pick.lie === true,
    sourceRecordIds: [`${code}:${pick.at}`],
  }));

/** Opens the page `pageAt` found. The person talks the way they do from here on, and their line is heard. */
export function openPage(
  core: CoreState,
  now: Playing,
  presentIds: readonly PersonId[],
): PageConversation {
  const { moment, spot, view } = now;
  const { playerId, themId, at } = moment;
  const start = talkStart(core, playerId, themId!, at);
  keepVoice(core, themId!);
  if (spot.key === "shared-shift-return") usedShift(moment);
  if (spot.key === "coworker-campaign-return") usedShift(moment, true);
  if (spot.key === "coworker-running") {
    keepHeard(core, playerId, themId!, `H121:${moment.recordId}`);
  }
  for (const line of view.opens.lines.filter(isTheirs)) {
    const ref = `${spot.page}:${line.at}`;
    keepHeard(core, playerId, themId!, ref);
    if (spot.where === "our-work" && moment.recordId && spot.page !== "H121")
      keepJobSpeaker(core, playerId, themId!, moment.recordId, ref);
  }
  // A page the player starts has them saying something as it opens.
  const met = view.opens.lines.some((line) => line.who === "You");
  if (met) meet(core, playerId, start);
  return {
    playerId,
    otherId: themId!,
    presentIds,
    minuteOfDay: at.minuteOfDay,
    lines: linesOf(spot.page, moment, view.opens.lines),
    choices: choicesOf(spot.page, now),
    lies: [],
    used: [],
    recorded: [],
    topics: [spot.page],
    page: { code: spot.page, moment, start, now, met },
  };
}

/** What they say to one of the player's lines, by its paragraph, or (null) to nothing said. */
export const answerTo = (now: Playing, pick: number | null): Answered | null =>
  pick === null
    ? silentTalk(now.talk, pageOf(now.spot.page).meanings, now.world)
    : answerTalk(now.talk, pick, pageOf(now.spot.page).meanings, now.world);
/** Whether a line of the player's is one the spot keeps something for, by its name there. */
export const keepsAt = (now: Playing, name: string, pick: number | null) =>
  !!now.spot.keeps?.[name]?.some((place) => paragraphOf(place) === pick);

/** The player says one of the page's lines, does something, or (null) says nothing. */
export function answerPage(
  core: CoreState,
  talk: PageConversation,
  key: string | null,
): PageConversation {
  const { code, moment, now, start } = talk.page;
  const pick = now?.view.picks.find((row) => `${code}:${row.at}` === key);
  // A second press on a talk that's over says nothing more.
  if (!now && key === null) return talk;
  if (!now || (key !== null && !pick)) throw new Error("Not an offered line.");
  const { page } = pageOf(code);
  if (pick) keepHeard(core, talk.playerId, talk.otherId, `${code}:${pick.at}`);
  const met = talk.page.met || (!!pick && !pick.act);
  const over = { ...talk, choices: [], page: { code, moment, start, met } };
  // With nothing written for a silence, nothing is said and the talk is over.
  const answer = answerTo(now, pick?.at ?? null);
  if (code === "A002" && now.spot.key !== "shared-shift-return")
    rememberShift(
      moment,
      now.spot.key,
      now.voice,
      pick ? String(pick.at) : "silent",
    );
  // Only an actual reply to Y9 can lead to Y5. Respect the player's
  // request to leave the campaign out of work (458), and silence.
  if (
    answer &&
    now.spot.key === "coworker-running" &&
    pick &&
    [454, 456, 461].includes(pick.at)
  )
    rememberCampaignShift(moment, now.voice, String(pick.at));
  if (!answer) return over;
  if (now.spot.on === "party")
    for (const kept of answer.keeps)
      keepHeard(core, talk.playerId, talk.otherId, `${code}:${kept}`);
  if (met && !talk.page.met) meet(core, talk.playerId, start);
  if (
    pick &&
    met &&
    moment.recordId &&
    now.spot.key !== "shared-shift-return" &&
    (code === "A001" || code === "A002")
  )
    keepWorkReply(
      core,
      talk.playerId,
      talk.otherId,
      moment.recordId,
      code + ":" + pick.at,
    );
  const next =
    answer.goes && !stopsBefore(now.spot, answer.goes)
      ? playPart(
          now.spot,
          partNamed(page, answer.goes)!,
          moment,
          now.world,
          now.voice,
        )!
      : undefined;
  return {
    ...over,
    page: { ...over.page, ...(next ? { now: next } : {}) },
    choices: choicesOf(code, next),
    lines: [
      ...talk.lines,
      ...linesOf(code, moment, [
        ...(pick
          ? [
              {
                at: pick.at,
                text: pick.text,
                ...(pick.act ? {} : { who: "You" }),
              },
            ]
          : []),
        ...answer.lines,
        ...(next?.view.opens.lines ?? []),
      ]),
    ],
  };
}

/** The player said something: the two have met, and the talk is kept. */
function meet(
  core: CoreState,
  playerId: PersonId,
  start: ReturnType<typeof talkStart>,
): void {
  const { otherId } = start;
  meetInTalk(
    coreAPI(core),
    playerId,
    otherId,
    core.people.get(playerId)!.placeId,
    conversationRules.minutesPerExchange / P.minutesPerHour,
    `conversation:${playerId}:${otherId}:${core.date}:met`,
  );
  noteTalk(core, playerId, start);
}
