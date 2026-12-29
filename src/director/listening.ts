import type { CoreState, PersonId } from "../core2/types";

// Only lives made with part tracking use it. Legacy saves have no playback commands.
const interactive = new WeakSet<CoreState>();
export const trackListening = (core: CoreState) => interactive.add(core);
export function pendingListener(
  core: CoreState,
  playerId: PersonId,
  speakerId: PersonId,
) {
  return interactive.has(core) && playerId !== speakerId ? playerId : undefined;
}
