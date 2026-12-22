/**
 * A written scene on the player's own clock: dev mode puts one on the day's
 * list (nothing in ordinary play does), the clock stops for it as it does for
 * any scene the director stages, and what the player says in it is kept.
 */
import { makeIsoDate } from "../../core2/kernel/dates";
import { registerModuleStopV1 } from "../../core2/player-stops-v1";
import { applyCoreEvent } from "../../core2/state";
import type { CoreState, PersonId } from "../../core2/types";
import { capitalized } from "../../english/plain-words.mjs";
import type { Director } from "../ledger";
import type { ScheduleEntry } from "../scheduling";
import { writtenScene } from "../../english/written-pieces";
import { writtenSpeechOf } from "./speech";
import staging from "./staging.json" with { type: "json" };
import { castScene, recordsAt, writtenTalk, type WrittenTalk } from "./talk";

const DIRECTOR = "p13-story-director";
/** The record of what the player said in a written scene. */
export const WRITTEN_REPLY_EVENT = "scene.written-reply";

export function stagingOf(sceneId: string): {
  readonly place: string;
  readonly minuteOfDay: number;
} {
  const row = (
    staging.scenes as Readonly<
      Record<string, { place: string; minuteOfDay: number }>
    >
  )[sceneId];
  if (!row) throw new Error(`Nothing says where ${sceneId} is played.`);
  return row;
}

/** The written speech the President gave in this life, and its day; null for a composed one. */
export function speechGiven(
  director: Director,
): { speechId: string; date: string } | null {
  const opening = director.ledger.opening;
  const speechId = opening ? writtenSpeechOf(opening.address.sentences) : null;
  return opening && speechId ? { speechId, date: opening.date } : null;
}

/** Puts a written scene on the player's day, or says why it can't be played. */
export function stageWritten(
  core: CoreState,
  director: Director,
  playerId: PersonId,
  sceneId: string,
): { momentId: string } | { why: string } {
  const given = speechGiven(director);
  const cast = castScene(core, playerId, sceneId, given);
  if ("why" in cast) return cast;
  const book = director.ledger.people.get(playerId);
  if (!book) throw new Error("The director doesn't follow the player.");
  const date = makeIsoDate(core.date);
  const momentId = `written:${sceneId}:${date}`;
  if (book.schedule.some((row) => row.momentId === momentId))
    return { why: "it has already been played today" };
  const at = { date, minuteOfDay: stagingOf(sceneId).minuteOfDay };
  registerModuleStopV1(core, {
    moduleId: DIRECTOR,
    recordId: momentId,
    controlledPersonId: playerId,
    at,
    kind: "interrupt",
    reasonKey: "written-scene",
    source: {
      tag: "ESTIMATED",
      citation: "Dev mode: a written scene played on the player's day.",
      asOf: core.date,
      estimatedFrom: sceneId,
    },
    hold: false,
  });
  book.schedule.push({
    momentId,
    date,
    outcome: "scene-now",
    mode: "written",
    interrupt: true,
    stopsSkip: false,
    rank: 0,
    pace: 0,
    bindings: [],
    written: { sceneId, speechId: given!.speechId, cast: cast.cast },
    stop: { recordId: momentId, at },
  });
  return { momentId };
}

/** The talk a written entry plays, in this player's town. */
export function talkOf(
  core: CoreState,
  playerId: PersonId,
  entry: ScheduleEntry,
): WrittenTalk {
  const { sceneId, speechId, cast } = entry.written!;
  return writtenTalk(core, playerId, sceneId, speechId, cast);
}

/** What the player knows someone in the scene as: Story's own words for the part, up to the comma. */
export function partName(sceneId: string, partId: string): string {
  const role = writtenScene(sceneId).people.find(
    (row) => row.id === partId,
  )!.role;
  const name = role.split(",")[0]!;
  return capitalized(name);
}

/**
 * A reply the player chose, by its path from the first box: kept with who
 * played each part and, where it reaches an ending, what Story says that
 * ending leaves behind. Null for a reply the scene doesn't offer.
 */
export function replyInWritten(
  core: CoreState,
  playerId: PersonId,
  entry: ScheduleEntry,
  path: readonly number[],
): string | null {
  const { boxes, start } = talkOf(core, playerId, entry);
  const { sceneId, speechId, cast } = entry.written!;
  /** The boxes Continue passes through, from one to the next the player answers or the last. */
  const through = (from: string): string[] => {
    const ids = [from];
    for (let box = boxes[from]!; !box.replies.length && box.next;) {
      ids.push(box.next);
      box = boxes[box.next]!;
    }
    return ids;
  };
  let reached = through(start);
  let line: string | undefined;
  for (const index of path) {
    const reply = boxes[reached.at(-1)!]!.replies[index];
    if (!reply) return null;
    line = reply.text;
    reached = through(reply.next);
  }
  if (line === undefined) return null;
  const id = `written-reply:${entry.momentId}:${path.join(".")}`;
  // Said once: the same reply again (a page reloaded) keeps the record.
  if (core.eventIds.has(id)) return id;
  const records = reached.flatMap((box) => [...recordsAt(sceneId, box)]);
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: WRITTEN_REPLY_EVENT,
    personIds: [playerId, ...Object.values(cast)],
    placeId: core.people.get(playerId)!.placeId,
    facts: {
      scene: sceneId,
      speech: speechId,
      line,
      ...Object.fromEntries(
        Object.entries(cast).map(([part, personId]) => [
          `part-${part}`,
          personId,
        ]),
      ),
      ...(records.length ? { records: JSON.stringify(records) } : {}),
    },
    source: {
      tag: "SOURCED",
      citation: "Recorded scene: the reply the player chose to say.",
      asOf: core.date,
    },
  });
  return id;
}
