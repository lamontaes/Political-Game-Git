import { impressionOf } from "../core2/modules/campaigns";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { signatureIntroduction } from "../director/pages/signature";
import { state, togetherNow } from "./session-state";
import type { storyScene } from "./story";

// The player chooses a way to introduce the request. The resident's answer
// and any signature are still the canvass's, once, at this door.
const spoken = new WeakMap<CoreState, Map<string, number>>();
export function doorIntroduction(
  story: Omit<ReturnType<typeof storyScene>, "talk"> & {
    talk?: {
      typeKey: "door-signature";
      opening: readonly { role: string; held?: boolean }[];
      askerId: string;
    };
  },
  pick?: string,
) {
  const { player, core, director, outing, tapped } = state;
  const playerId = player?.personId;
  const talk = story?.talk;
  if (
    !core ||
    !director ||
    !playerId ||
    !talk ||
    talk.typeKey !== "door-signature" ||
    story.apart ||
    tapped?.momentId !== story.momentId ||
    outing?.kind !== "canvass" ||
    outing.date !== core.date ||
    talk.opening.length !== 1 ||
    talk.opening[0]?.role !== "asked" ||
    talk.opening[0].held
  )
    return null;
  const themId = talk.askerId as PersonId;
  if (!outing.met.includes(themId)) return null;
  const recordId = director.ledger.people
    .get(playerId)
    ?.momentsById.get(story.momentId)?.causeId;
  const contestId = impressionOf(coreAPI(core), themId, playerId)?.contestId;
  if (!recordId || !contestId) return null;
  const moment = {
    core,
    playerId,
    themId,
    recordId,
    contestId,
    byPhone: false,
    at: togetherNow(core, playerId),
  };
  const view = signatureIntroduction(moment);
  if (!view || !("picks" in view) || !view.picks.length) return null;
  const choices = spoken.get(core) ?? new Map<string, number>();
  let at = choices.get(story.momentId);
  if (pick !== undefined) {
    if (at !== undefined) return null;
    const choice = view.picks.find((p) => String(p.at) === pick);
    if (!choice || !signatureIntroduction(moment, choice.at)) return null;
    at = choice.at;
    choices.set(story.momentId, at);
    spoken.set(core, choices);
  }
  return { picks: view.picks, chosen: view.picks.find((p) => p.at === at) };
}
