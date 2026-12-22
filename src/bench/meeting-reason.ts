// What a tap on someone opens: the scene that is the reason the player and they are together, plain talk where
// neither has one, or nothing where the reason has no scene (a person is never offered small talk in its place).
import { servingStaffOf } from "../core2/modules/staff";
import { makeIsoDate } from "../core2/kernel/dates";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { Director, MeetingAt } from "../director/ledger";

/** Where and when the player and the people around them are. */
export interface Together {
  /** Out on a campaign day, with the people it met. */
  readonly outing: boolean;
  /** The home, workplace or visited place whose room they are in, by its record. */
  readonly roomId?: string;
  readonly date: string;
  readonly minuteOfDay: number;
}

const meetingAt = (at: Together): MeetingAt => ({
  date: makeIsoDate(at.date),
  minuteOfDay: at.minuteOfDay,
  room: { recordId: at.roomId },
});

/** Why two people are together, and what that opens. */
type Reason =
  /** A scene of theirs is due here: the director opens it. */
  { opens: "scene" } | { opens: "talk" } | { opens: "none"; why: string };

/** The one reading of why the two are together. Writes nothing. */
function reasonTogether(
  core: CoreState,
  director: Director,
  personId: PersonId,
  otherId: PersonId,
  at: Together,
): Reason {
  if (director.reasonToMeet(personId, otherId, meetingAt(at)))
    return { opens: "scene" };
  // Everyone met on a campaign day was met for the campaign.
  if (at.outing)
    return { opens: "none", why: "met on the campaign day, with no scene" };
  if (
    core.people.get(personId)?.householdId ===
    core.people.get(otherId)?.householdId
  )
    return { opens: "talk" };
  // A scene of theirs is due, set somewhere else: it is said there.
  const { date, minuteOfDay } = meetingAt(at);
  if (director.reasonToMeet(personId, otherId, { date, minuteOfDay }))
    return { opens: "none", why: "their scene is set somewhere else" };
  // The player's own aide, who is there for the office's work.
  if (
    servingStaffOf(coreAPI(core), personId).some(
      (row) => row.personId === otherId,
    )
  )
    return { opens: "none", why: "their aide, with no scene" };
  return { opens: "talk" };
}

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
  return reasonTogether(core, director, personId, otherId, at).opens;
}

/** Plays the scene `tapOpens` named and returns its moment. Throws where there is none, with nothing written. */
export function openReason(
  core: CoreState,
  director: Director,
  personId: PersonId,
  otherId: PersonId,
  at: Together,
): string {
  const reason = reasonTogether(core, director, personId, otherId, at);
  if (reason.opens !== "scene")
    throw new Error(
      `No scene for ${personId} with ${otherId}: ${reason.opens === "none" ? reason.why : "they have no reason on record"}`,
    );
  const met = director.meet(personId, otherId, meetingAt(at));
  if (!met) throw new Error(`Their scene is gone: ${personId}, ${otherId}`);
  return met;
}
