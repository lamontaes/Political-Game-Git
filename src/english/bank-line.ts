/**
 * One call into the English engine's grounded renderer for the new core:
 * a bank of reviewed variants, the recorded facts a line may copy, and the
 * person who holds them. Returns null when a fact is missing, never text.
 * The director calls it with the variants its banks give it; the scene-talk
 * words (`scene-talk-words.ts`) call it with the pieces they pick.
 */
import { P } from "../core2/parameters";
import type { CalibrationTable } from "./calibration";
import {
  renderGroundedEnglish,
  type EnglishSurface,
  type GroundedEnglishFact,
  type GroundedEnglishPacket,
} from "./grounded-english";

export interface Fact {
  text: string;
  sourceRecordIds: readonly string[];
  /** The value without what a name's first mention adds (grounded-english.ts `bare`). */
  bare?: string;
  /** The phrases a slot said again drops where they end a sentence (grounded-english.ts `tails`). */
  tails?: GroundedEnglishFact["tails"];
  /** The phrases a slot said again is said by wherever they stand (grounded-english.ts `phrases`). */
  phrases?: GroundedEnglishFact["phrases"];
  /** What a second use of the slot in one line says (grounded-english.ts `repeat`). */
  repeat?: string;
  /** A place the scene is not set in: said again it keeps its name, never "here". */
  elsewhere?: boolean;
}
export interface Variant {
  key: string;
  text: string;
  stages?: readonly string[];
  /** The manner the wording carries, for the speaker's trait pulls. */
  bearing?: string;
  /** The bank part it comes from, for its running grade. */
  pieceKey?: string;
  /** Facts the line is said only with, though it names none of them. */
  requiresFacts?: readonly string[];
}
export interface RenderedLine {
  text: string;
  sourceRecordIds: readonly string[];
  /** The bank variant the stable pick chose, and the facts it copied. */
  variantKey?: string;
  factKeys?: readonly string[];
}

/**
 * The grounded packet for a line held by one person, from the facts the
 * director passes (record ids as plain strings): the one place a held line's
 * facts become the renderer's grounded facts, for a line picked whole
 * (`renderLine`) or composed from parts (`composeGroundedLine`). The holder's
 * own records establish every fact the line copies; the line stands on every
 * fact's records, else on the fallback.
 */
export function conversationPacket(input: {
  surface: EnglishSurface;
  momentKey: string;
  worldSeed: string;
  bankVersion: string;
  stage: string;
  holderId: string;
  facts: Readonly<Record<string, Fact>>;
  fallbackSourceId: string;
  voice?: GroundedEnglishPacket["voice"];
}): GroundedEnglishPacket {
  const ids = [
    ...new Set(
      Object.values(input.facts).flatMap((fact) => fact.sourceRecordIds),
    ),
  ];
  const holder = { personId: input.holderId, traits: {} };
  return {
    surface: input.surface,
    momentKey: input.momentKey,
    worldSeed: input.worldSeed,
    bankVersion: input.bankVersion,
    stage: input.stage,
    sourceRecordIds: ids.length ? ids : [input.fallbackSourceId],
    facts: input.facts,
    ...(input.surface === "dialogue"
      ? { speaker: holder }
      : { viewer: holder }),
    ...(input.voice ? { voice: input.voice } : {}),
    knowledge: Object.entries(input.facts).map(([factKey, fact]) => ({
      personId: input.holderId,
      factKey,
      sourceRecordIds: fact.sourceRecordIds,
    })),
  } as unknown as GroundedEnglishPacket;
}

export function renderLine(input: {
  seed: string;
  surface: EnglishSurface;
  holderId: string;
  bankKey: string;
  version: string;
  variants: readonly Variant[] | undefined;
  facts: Readonly<Record<string, Fact>>;
  momentKey: string;
  stage?: string;
  fallbackSourceId: string;
  /** The speaker's trait levels and the register, so the line is in their voice. */
  voice?: {
    traits: Readonly<Record<string, number>>;
    register?: string;
    calibration?: CalibrationTable;
  };
}): RenderedLine | null {
  if (!input.variants?.length) return null;
  const result = renderGroundedEnglish(
    conversationPacket({
      surface: input.surface,
      momentKey: input.momentKey,
      worldSeed: input.seed,
      bankVersion: input.version,
      stage: input.stage ?? "default",
      holderId: input.holderId,
      facts: input.facts,
      fallbackSourceId: input.fallbackSourceId,
      ...(input.voice ? { voice: input.voice } : {}),
    }),
    {
      key: input.bankKey,
      version: input.version,
      surface: input.surface,
      variants: input.variants.map((row) => ({
        key: row.key,
        kind: "template" as const,
        text: row.text,
        ...(row.stages ? { stages: row.stages } : {}),
        ...(row.bearing ? { bearing: row.bearing } : {}),
        ...(row.pieceKey ? { pieceKey: row.pieceKey } : {}),
        ...(row.requiresFacts?.length
          ? { requiresFacts: row.requiresFacts }
          : {}),
      })),
    },
  );
  if (result.kind !== "rendered") return null;
  return {
    text: result.text.charAt(P.zero).toUpperCase() + result.text.slice(P.one),
    sourceRecordIds: result.sourceRecordIds as unknown as string[],
    variantKey: result.variantKey,
    factKeys: result.usedFactKeys,
  };
}
