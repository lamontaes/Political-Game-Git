/**
 * Plays an office holder in a drawn place up to the first people out of work
 * who come to their office hours, answers one of them, and plays on: what the
 * checks of a visitor who comes back share. The same seed plays the same
 * days, so two answers can be put to the same visitor.
 */
import {
  allCases,
  type CaseRow,
} from "../../src/core2/modules/constituent-cases";
import { applyCoreEvent, coreAPI } from "../../src/core2/state";
import type { PersonId } from "../../src/core2/types";
import arcs from "../../src/director/data/purpose-arcs.json" with { type: "json" };
import {
  playAs,
  playDays,
  type OfficePlay,
  type OfficeRole,
} from "./office-play";

/** How the office-hours talk can end (purpose-arcs.json), by its ending's id. */
export const VISIT_ENDINGS = arcs.purposes["constituent-help"].endings;

export interface WorkVisit {
  readonly play: OfficePlay;
  readonly approachId: string;
  readonly caseId: string;
  readonly visitorId: PersonId;
  readonly date: string;
}

/** Plays until people out of work come to the player's office hours; the visits of that day, or none in `days`. */
export function workVisits(
  role: OfficeRole,
  seed: string,
  days: number,
): { play: OfficePlay; visits: readonly WorkVisit[] } {
  const play = playAs(role, seed);
  const { core, personId } = play;
  for (let day = 0; day < days; day += 1) {
    playDays(play, 1);
    const visits = [...(core.logByKind.get("office.approached") ?? [])]
      .map((id) => core.durableLog.get(id)!)
      .filter(
        ({ facts }) =>
          facts?.officialId === personId &&
          facts.problem === "looking-for-work",
      )
      .map((visit) => ({
        play,
        approachId: visit.id,
        caseId: visit.facts!.caseId!,
        visitorId: visit.facts!.constituentId as PersonId,
        date: visit.date,
      }))
      .sort((a, b) => a.visitorId.localeCompare(b.visitorId));
    if (visits.length) return { play, visits };
  }
  return { play, visits: [] };
}

/**
 * The player's last answer in the visit, by the ending it reaches: the record
 * a played talk writes (purpose-scene.ts `replyInScene`), entered through the
 * core's one event entry because the bank has no office-hours talk to play.
 */
export function answerVisit(visit: WorkVisit, endingId: string): string {
  const ending = VISIT_ENDINGS.find((row) => row.id === endingId);
  if (!ending) throw new Error(`No office-hours ending: ${endingId}`);
  const { core, personId } = visit.play;
  const id = `scene-reply:${visit.approachId}:office-hours:0`;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [personId as PersonId, visit.visitorId],
    placeId: core.people.get(personId as PersonId)!.placeId,
    facts: {
      typeKey: "office-hours",
      causeId: visit.approachId,
      ending: ending.id,
      keeps: ending.keeps,
      ...("settles" in ending && ending.settles
        ? { settled: ending.settles }
        : {}),
    },
    source: {
      tag: "SOURCED",
      citation: "The player's answer at office hours, entered by a check.",
      asOf: core.date,
    },
  } as never);
  return id;
}

/** The case as it stands now. */
export const caseOf = (visit: WorkVisit): CaseRow =>
  allCases(coreAPI(visit.play.core)).find((row) => row.id === visit.caseId)!;

/** What the player's ledger keeps of the visitor coming back about an answer: each scene called for it, and each reason one was turned down. */
export function returnsOf(visit: WorkVisit, replyId: string) {
  const { player, personId } = visit.play;
  const book = player.director.ledger.people.get(personId as PersonId)!;
  return {
    called: book.schedule.flatMap((entry) => {
      const moment = book.momentsById.get(entry.momentId);
      return moment?.causeId === replyId
        ? [
            {
              date: entry.date,
              by: moment.label,
              who: [...moment.counterpartIds],
              cut: entry.board?.cut,
            },
          ]
        : [];
    }),
    turnedDown: [...(book.turnedDown?.values() ?? [])]
      .filter((row) => row.last.causeId === replyId)
      .map((row) => ({
        row: row.rowId,
        reason: row.fact ?? row.reason,
        days: row.days,
        last: row.last.date,
      })),
  };
}
