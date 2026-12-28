/**
 * What the speech screen gets: the words said so far, the talk that's going
 * on, and what can be picked. A stand is worded as the Where I Stand page
 * words it, and one with no words stops here instead of reaching a player.
 */
import type { CoreState } from "../core2/types";
import {
  squareView,
  type SquareSpeech,
  type Stand,
} from "../director/pages/square-speech";
import controls from "./data/controls.json" with { type: "json" };
import { budgetLineNames, policyNames } from "./words";

let names: Readonly<Record<string, string>> | undefined;

export function standWords({ question, position }: Stand): {
  name: string;
  side: string;
} {
  const name = (names ??= { ...policyNames(), ...budgetLineNames() })[question];
  if (!name) throw new Error(`No words for the stand on ${question}.`);
  return {
    name,
    side: position > 0 ? controls.meeting.for : controls.meeting.against,
  };
}

export function squareScreen(core: CoreState, speech: SquareSpeech) {
  const { choices, ...view } = squareView(core, speech);
  return {
    ...view,
    choices: choices.map((choice) =>
      "stand" in choice
        ? { key: choice.key, ...standWords(choice.stand) }
        : choice,
    ),
  };
}
