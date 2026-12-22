/**
 * The hour a scene or a talk plays at, read from the player's clock, and the
 * marks it gives a line (the daytime and its half, or the evening). One reader
 * for every director file: a scene's narration and a talk's goodbye both say
 * the hour only where the clock makes it true (`scene-standard`, the
 * time-of-day marks). Thresholds live in `./data/scene-talk-rules.json`.
 */
import {
  isExplicitlyControlledPersonV1,
  playerClockFrontierV1,
} from "../core2/life";
import type { CoreState, PersonId } from "../core2/types";
import { dayLanding } from "../english/day-words";
import rulesFile from "./data/scene-talk-rules.json" with { type: "json" };

const AFTERNOON_FROM = rulesFile.timeOfDay.afternoonFromMinute.value;
const EVENING_FROM = rulesFile.timeOfDay.eveningFromMinute.value;

/** The marks a scene's hour gives its lines: the daytime and its half, or the evening. */
export function dayParts(minute: number | undefined): readonly string[] {
  if (minute === undefined) return [];
  if (minute >= EVENING_FROM) return ["evening"];
  return ["daytime", minute >= AFTERNOON_FROM ? "afternoon" : "morning"];
}

/**
 * The minute of the day a scene plays at: the player's clock, where the
 * person is the one the player controls and the clock stands on today.
 */
export function sceneMinute(
  core: Readonly<CoreState>,
  personId: PersonId,
): number | undefined {
  if (!isExplicitlyControlledPersonV1(core, personId)) return undefined;
  const now = playerClockFrontierV1(core as CoreState, personId);
  return now?.date === core.date ? now.minuteOfDay : undefined;
}

/** The marks of an hour as facts a line can be held to, each citing the record the scene stands on. */
export function hourFacts(
  minute: number,
  sourceRecordId: string,
): Record<string, { text: string; sourceRecordIds: readonly string[] }> {
  return Object.fromEntries(
    dayParts(minute).map((mark) => [
      mark,
      { text: "yes", sourceRecordIds: [sourceRecordId] },
    ]),
  );
}

/**
 * The facts every home-alone arrival line reads, from every caller (the
 * opening's landing and a later scene at home): the day as it is said after
 * "It's" (`landing`, "the evening of January 20") and the "evening" mark only
 * from the evening on, so a line that ends the day ("The day is done.") is
 * never said at 8 a.m.
 */
export function homeAloneDayFacts(
  date: string,
  minute: number,
  sourceRecordId: string,
): Record<string, { text: string; sourceRecordIds: readonly string[] }> {
  return {
    landing: {
      text: dayLanding(date, minute),
      sourceRecordIds: [sourceRecordId],
    },
    ...(dayParts(minute).includes("evening")
      ? { evening: { text: "yes", sourceRecordIds: [sourceRecordId] } }
      : {}),
  };
}
