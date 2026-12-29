/** The player's side of the pages' spots (director/pages/spots.ts): the buttons that open one, and the opening itself. */
import { openingArrivalMinute } from "../director/opening-evening";
import type { CoreState, PersonId } from "../core2/types";
import {
  openPage,
  pageAt,
  type PageConversation,
  type SpotStart,
} from "../director/pages/spots";
import { state, togetherNow } from "./session-state";

/** Opens the page a spot has for these two right now; none when it has nothing to say. */
export function openSpot(
  core: CoreState,
  playerId: PersonId,
  otherId: PersonId,
  on: SpotStart,
  presentIds: readonly PersonId[],
  recordId?: string,
): PageConversation | undefined {
  let at = togetherNow(core, playerId);
  if (
    on === "party" &&
    !state.player?.packet &&
    state.director?.ledger.opening?.date === core.date
  )
    at = {
      date: core.date,
      minuteOfDay: openingArrivalMinute(core, playerId),
      outing: false,
    };
  if (
    on === "party" &&
    (state.conversation ||
      state.player?.packet?.kind === "stop" ||
      state.visit ||
      state.outing)
  )
    return;
  const found = pageAt(
    {
      core,
      playerId,
      themId: otherId,
      at,
      byPhone: false,
      ...(recordId ? { recordId } : {}),
    },
    on,
  );
  return found && found !== "none"
    ? openPage(core, found, on === "party" ? [playerId, otherId] : presentIds)
    : undefined;
}
