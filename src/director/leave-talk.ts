/**
 * Walking away from somebody in the middle of a talk. It isn't silence, which
 * they answer. The talk ends, and the person left standing there has it in
 * what they know: where it was, the day, which talk, what it was about and
 * the last thing they said. Whoever was near enough to see knows only that
 * the player left.
 */
import { stopgap } from "../core2/stopgaps";
import { applyCoreEvent, coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";

export const TALK_LEFT = "talk.walked-out";

export interface Leaving {
  readonly playerId: PersonId;
  readonly otherId: PersonId;
  /** Which talk it was. */
  readonly talkId: string;
  /** Where in town. */
  readonly venue: string;
  /** What the two of them were on, as the talk names it. */
  readonly about?: string;
  /** The last thing the other person said. */
  readonly last?: string;
  /** The written line that was, where the talk came from a page. */
  readonly saidAt?: string;
  /** They were on the phone, and the player hung up. */
  readonly byPhone?: boolean;
  /** Who else was there. */
  readonly nearIds: readonly PersonId[];
}

export function recordLeaving(core: CoreState, left: Leaving): void {
  // stopgapId: SG-DIRECTOR-walked-out-not-said-yet
  stopgap("SG-DIRECTOR-walked-out-not-said-yet", core);
  const id = `${TALK_LEFT}:${left.playerId}:${left.otherId}:${core.date}:${left.talkId}`;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: TALK_LEFT,
    personIds: [left.playerId, left.otherId],
    placeId: core.people.get(left.playerId)!.placeId,
    facts: {
      leftBy: left.playerId,
      talk: left.talkId,
      venue: left.venue,
      ...(left.about ? { about: left.about } : {}),
      ...(left.last ? { last: left.last } : {}),
      ...(left.byPhone ? { byPhone: "yes" } : {}),
      ...(left.saidAt ? { saidAt: left.saidAt } : {}),
    },
    source: {
      tag: "SOURCED",
      citation: "Recorded talk: the player left while it was going on.",
      asOf: core.date,
    },
  });
  for (const nearId of left.nearIds)
    if (nearId !== left.playerId && nearId !== left.otherId)
      coreAPI(core).observe(nearId, {
        key: `${TALK_LEFT}:seen:${left.playerId}:${core.date}`,
        value: left.otherId,
        learnedAt: core.date,
        sourceId: id,
        access: "perceived",
      });
}
