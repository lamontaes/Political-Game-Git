// What a tap on someone opens: the scene that is the reason the player and they are together, plain talk where
// neither has one, or nothing where the reason has no scene (a person is never offered small talk in its place).
import { personLean } from "../core2/campaign-views";
import { askInPerson, voteBetween } from "../core2/modules/legislature";
import { servingStaffOf } from "../core2/modules/staff";
import { makeIsoDate } from "../core2/kernel/dates";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { Director, MeetingAt } from "../director/ledger";
import { purposeScene } from "../director/purpose-scene";
import { voteAnswerWorded } from "../director/vote-ask-facts";

/** Where the player and the people around them are. */
export type Whereabouts =
  /** At home, or somewhere in town with no business of its own. */
  | "home"
  /** At work, or at a place the player went to. */
  | "place"
  /** Out on a campaign day, with the people it met. */
  | "outing";

/** The kinds of setting a scene due now may play in, by where the player is. */
const SETTINGS: Readonly<Record<Whereabouts, readonly string[]>> = {
  home: ["home"],
  place: ["office", "workplace", "chamber"],
  outing: [],
};

export interface Together {
  readonly where: Whereabouts;
  readonly date: string;
  readonly minuteOfDay: number;
}

const meetingAt = (at: Together): MeetingAt => ({
  date: makeIsoDate(at.date),
  minuteOfDay: at.minuteOfDay,
  settings: SETTINGS[at.where],
});

/** Whether the scene this record caused has been answered. */
const playedOut = (director: Director, personId: PersonId, causeId: string) => {
  const book = director.ledger.people.get(personId);
  return !!book?.schedule.some(
    (row) =>
      book.momentsById.get(row.momentId)?.causeId === causeId &&
      !!row.answered?.length,
  );
};

/**
 * "scene": the reason they are together has its own scene, which plays.
 * "talk": neither has a reason on record, so they talk as people do.
 * "none": there is a reason, and no scene for it here.
 */
export function tapOpens(
  core: CoreState,
  director: Director,
  personId: PersonId,
  otherId: PersonId,
  at: Together,
): "scene" | "talk" | "none" {
  if (director.reasonToMeet(personId, otherId, meetingAt(at))) return "scene";
  // Everyone met on a campaign day was met for the campaign.
  if (at.where === "outing") return "none";
  if (
    core.people.get(personId)?.householdId ===
    core.people.get(otherId)?.householdId
  )
    return "talk";
  // A scene of theirs is due, set somewhere else: it is said there.
  const { date, minuteOfDay } = meetingAt(at);
  if (director.reasonToMeet(personId, otherId, { date, minuteOfDay }))
    return "none";
  const api = coreAPI(core);
  // A colleague before a vote one of the two sponsors: the ask's lines are
  // written for the office and the chamber, so it plays only there.
  const vote = voteBetween(api, personId, otherId);
  if (vote && !vote.asked)
    return at.where === "place" &&
      // The player answers a colleague's ask themselves.
      (vote.askedId === personId ||
        voteAnswerWorded(
          core,
          {
            billId: vote.bill.id,
            askedId: vote.askedId,
            askerId: vote.bill.sponsorId,
          },
          personLean,
        ))
      ? "scene"
      : "none";
  // Asked, and the scene of it has not been played: there is no other talk to have first.
  if (vote && !playedOut(director, personId, vote.askId)) return "none";
  // The player's own aide, who is there for the office's work.
  if (servingStaffOf(api, personId).some((row) => row.personId === otherId))
    return "none";
  return "talk";
}

/** Plays the scene `tapOpens` named: its moment, or undefined where the records cannot stage it. */
export function openReason(
  core: CoreState,
  director: Director,
  personId: PersonId,
  otherId: PersonId,
  at: Together,
): string | undefined {
  const met = director.meet(personId, otherId, meetingAt(at));
  if (met) return met;
  const askId = askInPerson(coreAPI(core), personId, otherId);
  const staged = askId
    ? director.stageOwnPress(core, personId, askId)
    : undefined;
  return staged &&
    purposeScene(core, director, personId, staged)?.kind === "composed"
    ? staged.momentId
    : undefined;
}
