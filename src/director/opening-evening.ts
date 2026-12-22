/**
 * The opening's evening at home: when the game lands there, and who is there.
 * The record of who watched the address, the first talk and the people in the
 * corner all read it, so someone at work is in none of them.
 */
import { P } from "../core2/parameters";
import type { CoreState, PersonId } from "../core2/types";
import { addressAiring } from "./address-airing";
import { isOnShift, workSpansOf } from "./shift";

const MINUTES_PER_DAY = P.hoursPerDay * P.minutesPerHour;

const arrivals = new WeakMap<CoreState, Map<string, number>>();

/**
 * When the player lands at home on the opening day (owner, Oct 14: home after
 * the address): once their own shift and the household's that evening
 * have ended, from each member's own work spans, and never before the address airs at the player's
 * own clock (src/core2/data/opening/address-airing.json), the hour a household with no
 * one at work sits down to it.
 */
export function openingArrivalMinute(
  core: CoreState,
  playerId: string,
): number {
  const key = `${core.date}:${playerId}`;
  const held = arrivals.get(core)?.get(key);
  if (held !== undefined) return held;
  const household = core.households.get(
    core.people.get(playerId)?.householdId ?? "",
  );
  const airs = addressAiring(
    core,
    core.people.get(playerId)?.placeId ?? "",
  ).minuteOfDay;
  const ends = (household?.memberIds ?? [playerId])
    .filter((id) => core.people.get(id)?.alive)
    .flatMap((id) =>
      (workSpansOf(core, id, core.date) ?? [])
        // A shift that starts later that night begins from home. Someone else
        // at work through midnight isn't home that evening to wait for.
        .filter(
          (span) =>
            span.startMinute < airs &&
            (id === playerId || span.endMinute < MINUTES_PER_DAY),
        )
        .map((span) => span.endMinute),
    );
  const minute = Math.min(Math.max(airs, ...ends), MINUTES_PER_DAY - P.one);
  if (!arrivals.has(core)) arrivals.set(core, new Map());
  arrivals.get(core)!.set(key, minute);
  return minute;
}

/** The living household at home when the game lands there: whoever is on a shift at that minute is at work. */
export function openingHousehold(
  core: CoreState,
  playerId: PersonId,
): readonly PersonId[] {
  const minute = openingArrivalMinute(core, playerId);
  const householdId = core.people.get(playerId)!.householdId;
  return (core.households.get(householdId)?.memberIds ?? []).filter(
    (id) =>
      core.people.get(id)?.alive &&
      (id === playerId || !isOnShift(core, id, minute)),
  );
}
