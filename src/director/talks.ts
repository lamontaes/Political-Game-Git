/**
 * Who the player has talked to: how many times, and the day and the minute of
 * the last one. One row for each person the player has said something to.
 *
 * A talk counts once the player says something in it. Seeing somebody, or
 * being spoken to and saying nothing back, writes nothing here.
 */
import { daysBetweenText } from "../core2/kernel/dates";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import type { CoreAPI, CoreModule, CoreState, PersonId } from "../core2/types";
import { relationFacts } from "./relation-facts";
import rules from "./data/talk-record.json" with { type: "json" };

export const TALKS_MODULE_ID = "talks";
const { zero, one } = P;

export interface TalkRow {
  readonly id: string;
  readonly playerId: PersonId;
  readonly otherId: PersonId;
  /** They already knew each other when the first of these talks started. */
  readonly knewBefore: boolean;
  /** How many talks they've had. */
  readonly times: number;
  /** When the last one started. */
  readonly lastDate: string;
  readonly lastMinute: number;
  /** How many have come one right after another, up to the last one. */
  readonly running: number;
  readonly workRecord?: string;
  readonly workReply?: string;
  readonly inquiryReply?: string;
  readonly inquiryRecord?: string;
}

/** When a talk starts. */
export interface TalkTime {
  readonly date: string;
  readonly minuteOfDay: number;
}

export const talksModule: CoreModule = {
  id: TALKS_MODULE_ID,
  state: {
    schemaVersion: one,
    tables: { talks: {}, voices: {}, heard: {}, councilVetoes: {}, councilCuts: {} },
  },
};

const table = (api: CoreAPI) => api.moduleState(TALKS_MODULE_ID).table("talks");
const rowId = (playerId: PersonId, otherId: PersonId) =>
  `talks:${playerId}:${otherId}`;

/** What's kept of the player's talks with somebody; none when they've had none. */
export function talksWith(
  core: Readonly<CoreState>,
  playerId: PersonId,
  otherId: PersonId,
): TalkRow | undefined {
  return table(coreAPI(core as CoreState)).get(
    rowId(playerId, otherId),
  ) as unknown as TalkRow | undefined;
}

/** Minutes from the start of their last talk to now. */
export function minutesSinceTalk(row: TalkRow, now: TalkTime): number {
  return (
    daysBetweenText(row.lastDate, now.date) * P.hoursPerDay * P.minutesPerHour +
    now.minuteOfDay -
    row.lastMinute
  );
}

/** Whether they were just talking, and one of them has come back. */
export const justTalked = (row: TalkRow, now: TalkTime): boolean =>
  minutesSinceTalk(row, now) <= rules.againWithinMinutes;

/** A talk as it opens: when, and whether they knew the player before it. */
export interface TalkStart {
  readonly otherId: PersonId;
  readonly at: TalkTime;
  readonly knewBefore: boolean;
}

/** Whether somebody knows the player, from their records or from a talk. */
export const knowsPlayer = (
  core: Readonly<CoreState>,
  playerId: PersonId,
  otherId: PersonId,
): boolean => relationFacts(core, playerId, otherId).acquainted;

/** Read as a talk opens, before the talk itself makes the two known. */
export const talkStart = (
  core: Readonly<CoreState>,
  playerId: PersonId,
  otherId: PersonId,
  at: TalkTime,
): TalkStart => ({
  otherId,
  at,
  knewBefore: knowsPlayer(core, playerId, otherId),
});

/** Keeps the talk, the first time the player says something in it. */
export function noteTalk(
  core: CoreState,
  playerId: PersonId,
  { otherId, at, knewBefore }: TalkStart,
): void {
  const had = talksWith(core, playerId, otherId);
  table(coreAPI(core)).put({
    id: rowId(playerId, otherId),
    playerId,
    otherId,
    knewBefore: had?.knewBefore ?? knewBefore,
    ...(had?.workReply
      ? { workRecord: had.workRecord, workReply: had.workReply }
      : {}),
    ...(had?.inquiryReply
      ? { inquiryReply: had.inquiryReply, inquiryRecord: had.inquiryRecord }
      : {}),
    times: (had?.times ?? zero) + one,
    lastDate: at.date,
    lastMinute: at.minuteOfDay,
    running: had && justTalked(had, at) ? had.running + one : one,
  });
}

/** A line said between the two of them, by its page and paragraph, and the last day it was. */
const heard = (core: Readonly<CoreState>) =>
  coreAPI(core as CoreState)
    .moduleState(TALKS_MODULE_ID)
    .table("heard");
const heardId = (playerId: PersonId, otherId: PersonId, line: string) =>
  `${rowId(playerId, otherId)}:${line}`;

/** Whether this line was ever said between them. */
export const everSaid = (
  core: Readonly<CoreState>,
  playerId: PersonId,
  otherId: PersonId,
  line: string,
): boolean => !!heard(core).get(heardId(playerId, otherId, line));

/** Whether somebody opened with this line so lately that it would sound like a recording. */
export function heardLately(
  core: Readonly<CoreState>,
  playerId: PersonId,
  otherId: PersonId,
  line: string,
): boolean {
  const row = heard(core).get(heardId(playerId, otherId, line)) as
    { readonly date: string } | undefined;
  return (
    !!row && daysBetweenText(row.date, core.date) < rules.sameLineAfterDays
  );
}

export function keepHeard(
  core: CoreState,
  playerId: PersonId,
  otherId: PersonId,
  line: string,
): void {
  heard(core).put({ id: heardId(playerId, otherId, line), date: core.date });
}

/** Who actually delivered a workplace opening on this hire, including before silence. */
export function jobSpeaker(
  core: Readonly<CoreState>,
  playerId: PersonId,
  job: string,
  line: string,
) {
  return heard(core).get(`work:${playerId}:${job}:${line}`)?.speaker;
}

export function keepJobSpeaker(
  core: CoreState,
  playerId: PersonId,
  speaker: PersonId,
  job: string,
  line: string,
) {
  heard(core).put({
    id: `work:${playerId}:${job}:${line}`,
    speaker,
    date: core.date,
  });
}

export function keepWorkReply(
  core: CoreState,
  playerId: PersonId,
  otherId: PersonId,
  workRecord: string,
  workReply: string,
) {
  const row = talksWith(core, playerId, otherId);
  if (row)
    table(coreAPI(core)).put({
      ...row,
      ...(row.workReply?.startsWith("A001:") && workReply.startsWith("A002:")
        ? { inquiryReply: row.workReply, inquiryRecord: row.workRecord }
        : {}),
      workRecord,
      workReply,
    });
}
