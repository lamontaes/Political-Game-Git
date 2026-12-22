/**
 * Story's written speeches and scenes, as `scripts/words/ship-written.mjs`
 * ships them (data/english/written). Whole pieces, said as written: a line
 * may hold a `{slot}` the world fills, and nothing else in it changes.
 */
import sixInTheMorning from "../../data/english/written/speeches/crisis-democrat-six-in-the-morning.json" with { type: "json" };
import fiveSentences from "../../data/english/written/scenes/after-speech-five-sentences.json" with { type: "json" };
import source from "../../data/english/written/source.json" with { type: "json" };
import conditions from "../../data/english/written/conditions.json" with { type: "json" };
import type { AddressKind } from "../director/address-kind";
import type { OpeningLevel } from "../director/speech-outline";

/** Words that stand in place of others where a condition holds. */
interface Swap {
  readonly when: string;
  readonly text: string;
}

export interface WrittenSpeech {
  readonly id: string;
  readonly kind: AddressKind;
  readonly party: string;
  readonly needs: readonly string[];
  /** The one sentence people repeat, said in one of the boxes. */
  readonly quote: string;
  readonly boxes: readonly {
    readonly to: OpeningLevel;
    readonly text: string;
    readonly swaps?: readonly Swap[];
  }[];
  /** How ordinary people retell it: whole lines, some only from somebody it is true of. */
  readonly heard: Readonly<Record<string, readonly (string | Swap)[]>>;
}

/** A line's own words, or the retelling of the speech that was given. */
type Words =
  | { readonly text: string; readonly heard?: undefined }
  | {
      readonly heard: string;
      readonly version?: number;
      readonly text?: undefined;
    };

export type WrittenReply = Words & {
  readonly next: string;
  readonly when?: string;
  readonly lie?: string;
  readonly records?: readonly string[];
};

export type WrittenNode = Words & {
  readonly id: string;
  /** "narrator", or the id of one of the scene's people. */
  readonly who: string;
  readonly next?: string;
  readonly replies?: readonly WrittenReply[];
  readonly end?: string;
  readonly records?: readonly string[];
};

export interface WrittenScene {
  readonly id: string;
  readonly title: string;
  readonly stage: string;
  readonly needs: readonly string[];
  readonly people: readonly {
    readonly id: string;
    readonly role: string;
    readonly age: number;
    readonly label?: string;
  }[];
  readonly start: string;
  readonly nodes: readonly WrittenNode[];
}

export const WRITTEN_SPEECHES = [
  sixInTheMorning,
] as unknown as readonly WrittenSpeech[];
export const WRITTEN_SCENES = [
  fiveSentences,
] as unknown as readonly WrittenScene[];
/** Each condition in Story's own words, with the name of the check that answers it. */
export const WRITTEN_CONDITIONS = conditions;
/** The commit of Story's files these came from. */
export const WRITTEN_COMMIT = source.commit;

export function writtenSpeech(id: string): WrittenSpeech {
  const speech = WRITTEN_SPEECHES.find((row) => row.id === id);
  if (!speech) throw new Error(`No written speech is called ${id}.`);
  return speech;
}

export function writtenScene(id: string): WrittenScene {
  const scene = WRITTEN_SCENES.find((row) => row.id === id);
  if (!scene) throw new Error(`No written scene is called ${id}.`);
  return scene;
}

const BOX = "written-speech:";

/** The key a box is recorded under; `swap` names which of its replacements was said. */
export const boxKey = (speech: string, box: number, swap?: number): string =>
  `${BOX}${speech}:${box}${swap === undefined ? "" : `:${swap}`}`;

/** The speech and box a recorded key names; null for a piece of a composed address. */
function boxOf(key: string | undefined): {
  speech: WrittenSpeech;
  text: string;
} | null {
  if (!key?.startsWith(BOX)) return null;
  const [id, box, swap] = key.slice(BOX.length).split(":");
  const speech = writtenSpeech(id!);
  const row = speech.boxes[Number(box)];
  const text =
    swap === undefined ? row?.text : row?.swaps?.[Number(swap)]?.text;
  if (text === undefined) throw new Error(`No written box is kept as ${key}.`);
  return { speech, text };
}

/** A written box's words by its recorded key; null for a composed address's piece. */
export const writtenBox = (key: string | undefined): string | null =>
  boxOf(key)?.text ?? null;

/** The sentence people repeat from the speech a recorded box belongs to; null for a composed address. */
export const writtenQuote = (key: string | undefined): string | null =>
  boxOf(key)?.speech.quote ?? null;

/** The id of the speech a recorded box belongs to; null for a composed address. */
export const speechOfKey = (key: string | undefined): string | null =>
  boxOf(key)?.speech.id ?? null;

const SLOT = /\{([a-zA-Z]+)\}/g;

/** A line with its slots said. One the world gave no words for is a fault, never a blank. */
export function filled(
  text: string,
  slots: Readonly<Record<string, string>>,
): string {
  return text.replace(SLOT, (_, slot: string) => {
    const said = slots[slot];
    if (!said) throw new Error(`Nothing says {${slot}} in: ${text}`);
    return said;
  });
}
