/**
 * A later yes in the same talk counts: the asker may press after a no, and
 * the player may give it up. So a no does nothing while the talk is open. It
 * is carried out when a reply ends the talk, or when the day closes on a talk
 * left open; a yes before then drops it.
 */
import { addDays, makeIsoDate } from "./kernel/dates";
import { ACCEPTING_MOVES, REFUSING_MOVES } from "./scene-replies";
import type { CoreAPI, CoreEventInput } from "./types";

/** The calendar work that carries out a no when its day closes; its source record is the ask. */
export const NO_STANDS_WORK = "no-stands";

export function answerByReply(
  api: CoreAPI,
  moduleId: string,
  reply: Readonly<CoreEventInput>,
  askId: string,
  answer: { readonly yes: () => void; readonly no: () => void },
  /** Replies this asker takes as a no besides the shared ones. */
  alsoNo?: ReadonlySet<string>,
): void {
  const move = String(reply.facts?.move);
  const yes = ACCEPTING_MOVES.has(move);
  if (!yes && !REFUSING_MOVES.has(move) && !alsoNo?.has(move)) return;
  const calendar = api.moduleCalendar(moduleId);
  const key = `${NO_STANDS_WORK}:${askId}`;
  const waiting = calendar.get(key)?.status === "pending";
  // The talk goes on after this no.
  if (!yes && !reply.facts?.ending) {
    if (!calendar.get(key))
      calendar.schedule({
        key,
        date: addDays(makeIsoDate(api.state.date), 1),
        kind: NO_STANDS_WORK,
        source: {
          tag: "SOURCED",
          citation: `A no said in ${reply.id} stands when the day closes.`,
          asOf: api.state.date,
        },
        sourceRecordIds: [askId],
      });
    return;
  }
  if (waiting) calendar.cancel(key);
  if (yes) answer.yes();
  else answer.no();
}
