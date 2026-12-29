import { stableHash } from "../core2/kernel/ids";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { TALKS_MODULE_ID } from "./talks";
import rules from "./data/talk-record.json" with { type: "json" };

const voices = (core: Readonly<CoreState>) =>
  coreAPI(core as CoreState)
    .moduleState(TALKS_MODULE_ID)
    .table("voices");

// V001 belongs to the speaker across rooms, ages, jobs and listeners.
export function speakerVoice(core: Readonly<CoreState>, id: PersonId) {
  if (!core.people.get(id)?.alive) return;
  const row = voices(core).get(id);
  if (row) {
    const voice = row.voice;
    return typeof voice === "number" && rules.voices.includes(voice)
      ? voice
      : undefined;
  }
  return rules.voices.reduce((a, b) =>
    stableHash(`V001:${id}:${a}`) < stableHash(`V001:${id}:${b}`) ? a : b,
  );
}

// Call only after delivering the speaker's actual line, even if the player
// stays silent. The player's accepted reply still goes through noteTalk.
export function heardVoice(core: CoreState, id: PersonId, voice: number) {
  if (speakerVoice(core, id) !== voice || !rules.voices.includes(voice))
    return false;
  if (!voices(core).get(id)) voices(core).put({ id, voice });
  return true;
}
