import type { CoreState } from "../core2/types";

/**
 * The scenes of a life the page could not open, each with why. The day went on
 * without them and nobody saw them, so they are never one the player walked out
 * of. Told by the page's own request, which the save replays.
 */
const lives = new WeakMap<CoreState, Map<string, string>>();

export function unopenedScenes(core: CoreState): Map<string, string> {
  let scenes = lives.get(core);
  if (!scenes) lives.set(core, (scenes = new Map()));
  return scenes;
}
