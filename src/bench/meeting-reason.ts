// What a tap on someone opens: the scene that is the reason the player and they are together, plain talk where
// neither has one, or nothing where the reason has no scene (a person is never offered small talk in its place).
import { personLean } from "../core2/campaign-views";
import {
  askInPerson,
  askInPersonAhead,
  votesBetween,
  type VoteBetween,
} from "../core2/modules/legislature";
import { meetingOf } from "../core2/modules/office-day";
import { lookingAhead } from "../core2/trait-decisions";
import { servingStaffOf } from "../core2/modules/staff";
import { makeIsoDate } from "../core2/kernel/dates";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import type { Director, MeetingAt } from "../director/ledger";
import { voteAnswerWorded } from "../director/vote-ask-facts";

/** Where and when the player and the people around them are. */
export interface Together {
  /** Out on a campaign day, with the people it met. */
  readonly outing: boolean;
  /** The meeting in session they are both in, by its record. */
  readonly meetingId?: string;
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
  | { opens: "scene"; vote?: undefined }
  /** A vote between them nobody has raised yet, whose scene can be worded. */
  | { opens: "scene"; vote: VoteBetween }
  | { opens: "talk" }
  | { opens: "none"; why: string };

/** Whether the scene this record caused has been answered. */
const playedOut = (director: Director, personId: PersonId, causeId: string) => {
  const book = director.ledger.people.get(personId);
  return !!book?.schedule.some(
    (row) =>
      book.momentsById.get(row.momentId)?.causeId === causeId &&
      !!row.answered?.length,
  );
};

/** The one reading of why the two are together. Writes nothing. */
const reasonTogether = (...look: Parameters<typeof readReason>): Reason =>
  lookingAhead(() => readReason(...look));

function readReason(
  core: CoreState,
  director: Director,
  personId: PersonId,
  otherId: PersonId,
  at: Together,
): Reason {
  const api = coreAPI(core);
  if (at.meetingId) {
    // In session, the talk is about an item the body has not taken up yet.
    const meeting = meetingOf(api, at.meetingId)!;
    const ahead = votesBetween(api, personId, otherId).filter(
      (vote) =>
        meeting.agenda.includes(vote.bill.id) &&
        !meeting.takenUp.includes(vote.bill.id),
    );
    return (
      voteReason(core, director, personId, ahead, at) ?? {
        opens: "none",
        why: "in session, with nothing between them on the agenda",
      }
    );
  }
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
  const vote = voteReason(
    core,
    director,
    personId,
    votesBetween(api, personId, otherId),
    at,
  );
  if (vote) return vote;
  // The player's own aide, who is there for the office's work.
  if (servingStaffOf(api, personId).some((row) => row.personId === otherId))
    return { opens: "none", why: "their aide, with no scene" };
  return { opens: "talk" };
}

/**
 * What the votes between them open: the first nobody has raised yet, before
 * one already talked about; undefined where none is left to talk over.
 */
function voteReason(
  core: CoreState,
  director: Director,
  personId: PersonId,
  votes: readonly VoteBetween[],
  at: Together,
): Reason | undefined {
  const unasked = votes.filter((vote) => !vote.asked);
  if (unasked.length) {
    const why: string[] = [];
    for (const vote of unasked) {
      const missing = askUnworded(core, director, personId, vote, at);
      if (!missing) return { opens: "scene", vote };
      why.push(`${vote.bill.id}: ${missing}`);
    }
    return { opens: "none", why: why.join("; ") };
  }
  // Asked, and the scene of it has not been played: there is no other talk to have first.
  if (votes.some((vote) => !playedOut(director, personId, vote.askId)))
    return { opens: "none", why: "asked, and not answered yet" };
  return undefined;
}

/** Why the ask about a vote can't be played, read before it is put on the record; undefined when it can. */
function askUnworded(
  core: CoreState,
  director: Director,
  personId: PersonId,
  vote: VoteBetween,
  at: Together,
): string | undefined {
  // Asked, the player is at their own desk or outside the chamber: the words
  // for a colleague's ask are written there and nowhere else.
  if (vote.askedId === personId) {
    const { jobId } = core.people.get(personId)!;
    if (
      at.meetingId ||
      !at.roomId ||
      core.jobs.get(jobId!)?.organizationId !== at.roomId
    )
      return "a colleague's ask has no lines for here";
  } else if (
    // A member the player asks needs a line for the answer they would give.
    !voteAnswerWorded(
      core,
      {
        billId: vote.bill.id,
        askedId: vote.askedId,
        askerId: vote.askerId,
      },
      personLean,
    )
  )
    return NO_YES_LINE;
  return director.pressUnworded(
    core,
    personId,
    askInPersonAhead(coreAPI(core), vote),
  );
}

/** A member who would say yes, and the bank holds no yes their records support. */
export const NO_YES_LINE = "no line for a yes";

/** Why a tap on someone opens nothing, for a test or dev mode to say; undefined where it opens something. */
export function opensNothingBecause(
  core: CoreState,
  director: Director,
  personId: PersonId,
  otherId: PersonId,
  at: Together,
): string | undefined {
  const reason = reasonTogether(core, director, personId, otherId, at);
  return reason.opens === "none" ? reason.why : undefined;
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
  if (reason.vote) {
    const askId = askInPerson(coreAPI(core), reason.vote);
    const staged = director.stageOwnPress(core, personId, askId);
    if (!staged?.bindings.length)
      throw new Error(
        `The ask about ${reason.vote.bill.id} of ${otherId} read as a scene and staged none.`,
      );
    return staged.momentId;
  }
  const met = director.meet(personId, otherId, meetingAt(at));
  if (!met) throw new Error(`Their scene is gone: ${personId}, ${otherId}`);
  return met;
}
