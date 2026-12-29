import { addressesGivenBy, SPEECH_HEARD } from "../../core2/modules/speech";
import { squareLines } from "./first-speech";
import { pageWorld, type PageMoment } from "./page-world";
import { heardSpeech } from "./world/speech";

// B008c 3, 36 and 167. The courthouse steps are an outdoor stop.
// A building, a rally stage or a supper hall cannot stand in for one.
const places = new Set([
  "rally-town-square",
  "rally-courthouse-square",
  "courthouse-square",
  "courthouse-steps",
]);

export function laterSpeech(moment: PageMoment) {
  const speech = heardSpeech(moment);
  if (!speech || !places.has(speech.venue)) return;
  const world = pageWorld(moment);
  if (
    world.fact("race.running") !== true ||
    world.fact("race.sets-this") !== true ||
    world.fact("you.gave-speech-before") !== true ||
    world.fact("you.hold-office") !== false ||
    world.fact("audience.two") !== true ||
    world.fact("audience.more-than-one") !== true
  )
    return;

  // B008c 190. There is only one paragraph per side of these rules.
  // A repeat listener anywhere in the crowd rules out the same argument.
  // Check the actual witnesses, including anyone not on the portrait strip.
  const listeners = new Set(speech.event.witnessIds);
  const { core, playerId } = moment;
  for (const id of addressesGivenBy(speech.api, playerId)) {
    if (id === speech.id) continue;
    const prior = core.durableLog.get(id);
    if (!prior) return;
    if (
      prior.kind === SPEECH_HEARD &&
      prior.facts?.occasionKind === "speech" &&
      prior.topic === moment.subject &&
      prior.witnessIds?.some((who) => listeners.has(who))
    )
      return;
  }
  return squareLines(world, moment.subject, speech.stance.position, 36, 167);
}
