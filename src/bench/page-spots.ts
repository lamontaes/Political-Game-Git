/** The player's side of the pages' spots (director/pages/spots.ts): the buttons that open one, and the opening itself. */
import { openingArrivalMinute } from "../director/opening-evening";
import { ownerOfBusiness } from "../core2/business-reads";
import { positionOf } from "../core2/jobs-reads";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import {
  openPage,
  pageAt,
  type PageConversation,
  type SpotStart,
} from "../director/pages/spots";
import { tapOpens } from "./meeting-reason";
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

/** What the player can ask whoever does the hiring about an opening, standing in the place it's at. */
export function askAbout(core: CoreState, id: PersonId, recordId: string) {
  const visited = state.visit?.organizationId;
  if (!visited || !state.director || state.player?.personId !== id) return;
  if (positionOf(coreAPI(core), recordId)?.organizationId !== visited) return;
  const themId = ownerOfBusiness(coreAPI(core), visited);
  if (!themId || themId === id) return;
  const at = togetherNow(core, id);
  // A scene of theirs comes before a question about a job.
  if (tapOpens(core, state.director, id, themId, at) === "scene") return;
  const found = pageAt(
    { core, playerId: id, themId, at, byPhone: false, recordId },
    "ask",
  );
  if (!found || found === "none") return;
  const first = found.view.opens.lines.find((line) => line.who === "You");
  return first && { otherId: themId, text: first.text };
}
