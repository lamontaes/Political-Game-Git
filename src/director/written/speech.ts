/**
 * A written speech as the address the game already plays: one part of the
 * record per box, each said whole, so every reader of an address (the screen,
 * a hearer, the paper, dev mode) shows the writer's words.
 */
import type { CoreState } from "../../core2/types";
import type { OpeningSentence } from "../opening-story";
import {
  boxKey,
  speechOfKey,
  writtenSpeech,
} from "../../english/written-pieces";
import { asks, firstFailing, presidentOf } from "./conditions";

/** Why a speech can't be given in this world today; null when it can. */
export function speechWhyNot(core: CoreState, id: string): string | null {
  const speech = writtenSpeech(id);
  if (presidentOf(core).party !== speech.party)
    return `the President isn't ${speech.party}`;
  return firstFailing(speech.needs, { core });
}

/** The speech as an address to record, or null where the world doesn't meet its conditions. */
export function writtenAddress(core: CoreState, id: string) {
  if (speechWhyNot(core, id)) return null;
  const speech = writtenSpeech(id);
  const president = presidentOf(core);
  const reasons = speech.needs.flatMap((row) => asks(row, { core }).recordIds);
  const sentences = speech.boxes.map((box, part): OpeningSentence => {
    const swap = (box.swaps ?? []).findIndex(
      (row) => asks(row.when, { core }).holds,
    );
    return {
      level: box.to,
      part,
      text: swap < 0 ? box.text : box.swaps![swap]!.text,
      sourceRecordIds: [...new Set([president.id, ...reasons])],
      facts: [],
      pieces: [boxKey(speech.id, part, swap < 0 ? undefined : swap)],
      values: {},
    };
  });
  return {
    sentences,
    addressKind: speech.kind,
    story: speech.id,
    theme: null,
    asks: [],
    points: [],
  };
}

/** The written speech these sentences are, or null for a composed address. */
export const writtenSpeechOf = (
  sentences: readonly { readonly pieces: readonly string[] }[],
): string | null => speechOfKey(sentences[0]?.pieces[0]);
