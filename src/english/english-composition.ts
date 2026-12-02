import { tagEngineText } from "./runtime-text-origin";
import { calibratedVariants, type CalibrationTable } from "./calibration";
import {
  heldByGrades,
  PART_GRADES,
  type PartGradeLedger,
} from "./english-grades";
import type { EntityId } from "../core2/kernel/brands";

/** The lines of a relationship a speaker reads the listener on. */
type RelationshipDimension =
  "warmth" | "trust" | "respect" | "commitment" | "tension";
/** How strongly a line reads, by magnitude. */
type StandingBand = "none" | "slight" | "marked" | "strong";
/** How the speaker reads the listener on each line. */
interface RelationshipStanding {
  readonly readings: Readonly<
    Record<
      RelationshipDimension,
      {
        readonly band: StandingBand;
        readonly adverse: boolean;
        readonly basis: readonly EntityId[];
      }
    >
  >;
}
import {
  renderGroundedEnglish,
  type AuthoredEnglishVariant,
  type EnglishSurface,
  type GroundedEnglishPacket,
} from "./grounded-english";
import {
  REGISTER_CARDS,
  deviceEarned,
  registerAllows,
  type SpeechDevice,
  type SpeechRegister,
} from "./speech-registers";

/**
 * Lines built from reviewed parts.
 *
 * The simulation decides what a person means (the speech act and its facts);
 * this module only words it. A line is an opener, the act's core, a reason and
 * a closer, in that order. Only the core is always present. Every part is a
 * small reviewed bank rendered through `renderGroundedEnglish`, so each part
 * keeps the same grounding, the same stable choice for a saved moment and the
 * same refusal when a fact is missing. Nothing here writes to the world.
 */

/**
 * The speech acts every line the simulation produces is labeled with. The list
 * is Lamontae's (English engine brief, September 26, 2026); it grows only
 * through him. He approved the last seven, for the story director's moves, on
 * October 8, 2026 (docs/design/story-director.md, answer 2).
 */
const SPEECH_ACTS = [
  "greet",
  "ask",
  "answer",
  "tell",
  "complain",
  "praise",
  "request",
  "offer",
  "agree",
  "suggest-another-way",
  "decline",
  "undecided",
  "persuade",
  "threaten",
  "deflect",
  "lie",
  "apologize",
  "comfort",
  "blame",
  "promise",
  "thank",
  "confess",
  "farewell",
  "recall",
] as const;

export type SpeechAct = (typeof SPEECH_ACTS)[number];

/** The parts of a line, in the order they are spoken. */
export const LINE_PARTS = ["opener", "core", "reason", "closer"] as const;

export type LinePart = (typeof LINE_PARTS)[number];

/**
 * A condition on how the speaker reads the listener, along one of the five
 * relationship lines. Bands, never numbers, as `relationship-standing.ts`
 * reads them.
 */
interface RelationshipCondition {
  readonly dimension: RelationshipDimension;
  readonly bands: readonly StandingBand[];
  /** When set, the reading must (or must not) be on the adverse side. */
  readonly adverse?: boolean;
}

export type LinePartVariant = AuthoredEnglishVariant & {
  readonly requiresRelationship?: readonly RelationshipCondition[];
  /** Recorded mood keys this part may be spoken in. */
  readonly requiresMood?: readonly string[];
  /** The settings this part may be spoken in; omitted means any. */
  readonly registers?: readonly SpeechRegister[];
  /**
   * The crafted device this part makes, if any. A device is spoken only where
   * the register admits it, and a disclosure only from the speaker's own
   * recorded life.
   */
  readonly device?: SpeechDevice;
  /** A core that is already a goodbye: no closer follows it. */
  readonly closesTalk?: boolean;
  /** Facts the part sets for the parts after it. */
  readonly setsFacts?: readonly string[];
};

interface LinePartBank {
  /** A required part that cannot be worded refuses the whole line. */
  readonly required?: boolean;
  readonly variants: readonly LinePartVariant[];
}

export interface ComposedLineBank {
  readonly key: string;
  readonly version: string;
  readonly surface: EnglishSurface;
  readonly act: SpeechAct;
  readonly parts: Readonly<Partial<Record<LinePart, LinePartBank>>> & {
    readonly core: LinePartBank;
  };
}

/** A recorded mood. The simulation records none yet, so callers omit it. */
interface RecordedMood {
  readonly key: string;
  readonly sourceRecordIds: readonly EntityId[];
}

export interface CompositionContext {
  /** How the speaker reads the listener, from `readRelationshipStanding`. */
  readonly relationship?: Pick<RelationshipStanding, "readings">;
  readonly mood?: RecordedMood;
  /**
   * Part keys this speaker used with the player before this moment, read from
   * saved records. Reading them from the record, never from memory, keeps the
   * same moment producing the same line after Save and Continue. Oldest
   * first: when every fitting wording has been used, the one used longest ago
   * is said. An entry is a part key (`bank:part:variant`) or a bare piece key,
   * which counts wherever that piece is said, under any bank.
   */
  readonly recentPartKeys?: readonly string[];
  /** Where the line is spoken. Parts limited to a register need one. */
  readonly register?: SpeechRegister;
  /**
   * Records of the speaker's own life: events they took part in and facts
   * about them. A disclosure may copy only facts sourced wholly from these.
   */
  readonly speakerOwnRecordIds?: readonly EntityId[];
  /**
   * How many addresses the speaker has given, counted from the record. A
   * crafted device (a contrast, a list of three, a callback, a quotation) is
   * spoken only once the speaker has given enough to have earned it; none
   * recorded means none earned.
   */
  readonly addressesGiven?: number;
  /** The owner's grades; a part they held back is not chosen. */
  readonly partGrades?: PartGradeLedger;
  /**
   * The speaker's trait levels (-2 to 2). With the calibration table
   * (`calibration.ts`) they move how long a line the speaker favors; they
   * never choose a line by themselves.
   */
  readonly speakerTraits?: Readonly<Record<string, number>>;
  /** The move this line makes, and the move before it, for the table's move-pair weight. */
  readonly moveName?: string;
  readonly previousMove?: string;
  /** The calibration table to read; the shipped one by default. */
  readonly calibration?: CalibrationTable;
}

interface ComposedPart {
  readonly part: LinePart;
  /** `bank:part:variant`, the key a reviewer's feedback points at. */
  readonly partKey: string;
  readonly variantKey: string;
  readonly text: string;
  readonly usedFactKeys: readonly string[];
  readonly device?: SpeechDevice;
}

export type ComposedLineResult =
  | {
      readonly kind: "rendered";
      readonly act: SpeechAct;
      readonly text: string;
      readonly parts: readonly ComposedPart[];
      readonly sourceRecordIds: readonly EntityId[];
    }
  | {
      readonly kind: "missing-context";
      /** Internal diagnostics; never expose these to a player. */
      readonly reasons: readonly string[];
    };

export function partKey(
  bank: ComposedLineBank,
  part: LinePart,
  variantKey: string,
): string {
  return `${bank.key}:${part}:${variantKey}`;
}

/**
 * Saying no takes work (Pomerantz 1984; Heritage 1984). Declining and putting
 * off an answer carry a reason, and a speaker who is not at odds with the
 * listener eases into them ("Well, ..."). Agreeing is short: it drops the
 * reason. These are rules of how people talk, not draws: whether a line
 * softens follows the recorded relationship.
 */
const REASONED_ACTS: readonly SpeechAct[] = ["decline", "undecided"];
const SOFTENED_ACTS: readonly SpeechAct[] = [
  "decline",
  "undecided",
  "suggest-another-way",
];

/**
 * The engine's own slow openers for a line that eases into a refusal. They
 * start lower case after nothing, so the engine capitalizes the first; each
 * leaves the core to follow in lower case.
 */
const SLOW_OPENER_BANK: LinePartBank = {
  variants: [
    { key: "well", kind: "template", text: "well," },
    { key: "oh", kind: "template", text: "oh," },
    {
      key: "i-mean",
      kind: "template",
      text: "I mean,",
      stages: ["adult"],
    },
  ],
};
const SLOW_OPENER_KEY = "english.slow-opener";

export function composeGroundedLine(
  basePacket: GroundedEnglishPacket,
  bank: ComposedLineBank,
  context: CompositionContext = {},
): ComposedLineResult {
  if (!SPEECH_ACTS.includes(bank.act))
    return missing([`Speech act ${bank.act} is not on the list.`]);
  if (REASONED_ACTS.includes(bank.act) && !bank.parts.reason)
    return missing([`A ${bank.act} line needs a reason part.`]);

  // When each part was last said, by its place in the record (oldest first).
  const lastSaid = new Map<string, number>();
  for (const [at, key] of (context.recentPartKeys ?? []).entries())
    lastSaid.set(key, at);
  const parts: ComposedPart[] = [];
  const sourceRecordIds = new Set<EntityId>();
  const reasons: string[] = [];

  let closed = false;
  // A part that sets facts (a lead that fixes how its stance reads) shapes
  // the parts after it.
  let packet = basePacket;
  for (const part of LINE_PARTS) {
    if (part === "closer" && closed) continue;
    // Agreeing is short: it gives no reason.
    if (part === "reason" && bank.act === "agree") continue;
    const own = bank.parts[part];
    const slow =
      part === "opener" &&
      !own &&
      SOFTENED_ACTS.includes(bank.act) &&
      eases(context);
    const partBank = own ?? (slow ? SLOW_OPENER_BANK : undefined);
    if (!partBank) continue;
    const bankKey = own ? bank.key : SLOW_OPENER_KEY;
    const required =
      part === "core" ||
      partBank.required === true ||
      (part === "reason" && REASONED_ACTS.includes(bank.act));

    const conditioned = partBank.variants.filter((variant) => {
      const blocked = conditionProblems(variant, context, packet);
      if (blocked.length > 0)
        reasons.push(`${part}/${variant.key}: ${blocked.join(", ")}`);
      return blocked.length === 0;
    });
    // Prefer parts the owner has not held back, then parts this speaker has
    // not used with the player lately. A held or recent part is said only
    // when nothing else can say the line, because a conversation that
    // cannot word its reply cannot go on.
    const unheld = conditioned.filter(
      (variant) =>
        !heldByGrades(
          `${bankKey}:${part}:${variant.key}`,
          context.partGrades ?? PART_GRADES,
        ),
    );
    // A wording never said comes first; when every fitting one has been
    // said, the one said longest ago (no dice: the record decides).
    const saidAt = (variant: LinePartVariant) =>
      Math.max(
        lastSaid.get(`${bankKey}:${part}:${variant.key}`) ?? -1,
        lastSaid.get(variant.key) ?? -1,
      );
    const isFresh = (variant: LinePartVariant) => saidAt(variant) < 0;
    // The said wordings by when, oldest first, one tier each: a wording the
    // facts cannot say fails to render and the next oldest is tried, so the
    // one said longest ago among those that fit is the one said.
    const byAge = (variants: readonly LinePartVariant[]) => {
      const said = variants.filter((variant) => !isFresh(variant));
      return [...new Set(said.map(saidAt))]
        .sort((a, b) => a - b)
        .map((at) => said.filter((variant) => saidAt(variant) === at));
    };
    const tiers = [
      unheld.filter(isFresh),
      ...byAge(unheld),
      unheld,
      conditioned.filter(isFresh),
      ...byAge(conditioned),
      conditioned,
    ];
    // The calibration table (weights only) re-weights the pick among the
    // variants of each tier: a line far
    // from the register's target length is chosen less, a move pair that
    // read badly is arranged less. An empty table returns the tiers as they are.
    const weighted = tiers.map((tier) =>
      calibratedVariants(
        tier,
        {
          ...(context.register ? { register: context.register } : {}),
          ...(context.speakerTraits ? { traits: context.speakerTraits } : {}),
          ...(context.previousMove
            ? { previousMove: context.previousMove }
            : {}),
          ...(context.moveName ? { moveOf: () => context.moveName } : {}),
          textOf: (variant) =>
            variant.kind === "template" ? variant.text : undefined,
        },
        context.calibration,
      ),
    );
    const attempts = weighted.filter(
      (tier, at) =>
        tier.length > 0 &&
        !weighted
          .slice(0, at)
          .some(
            (earlier) =>
              earlier.length === tier.length &&
              earlier.every((variant) => tier.includes(variant)),
          ),
    );

    let rendered: ReturnType<typeof renderGroundedEnglish> | null = null;
    let chosen: LinePartVariant | null = null;
    for (const variants of attempts) {
      if (variants.length === 0) continue;
      const result = renderGroundedEnglish(
        { ...packet, momentKey: `${packet.momentKey}/${part}` },
        {
          key: `${bankKey}:${part}`,
          version: bank.version,
          surface: bank.surface,
          variants,
        },
      );
      if (result.kind === "rendered") {
        rendered = result;
        chosen = variants.find((variant) => variant.key === result.variantKey)!;
        break;
      }
      reasons.push(...result.reasons.map((reason) => `${part}: ${reason}`));
    }

    if (!rendered || rendered.kind !== "rendered" || !chosen) {
      if (required)
        return missing(reasons.length > 0 ? reasons : [`No ${part} exists.`]);
      continue;
    }

    if (part === "core" && chosen.closesTalk) closed = true;
    if (chosen.setsFacts?.length) {
      const setBy = [...rendered.sourceRecordIds];
      // What a part said, its speaker knows: a later part that needs the
      // fact it set (a tail in the opener's bearing) is theirs to say.
      const knower = packet.speaker ?? packet.viewer;
      packet = {
        ...packet,
        facts: {
          ...packet.facts,
          ...Object.fromEntries(
            chosen.setsFacts.map((key) => [
              key,
              { text: "yes", sourceRecordIds: setBy },
            ]),
          ),
        },
        knowledge: knower
          ? [
              ...packet.knowledge,
              ...chosen.setsFacts.map((factKey) => ({
                personId: knower.personId,
                factKey,
                sourceRecordIds: setBy,
              })),
            ]
          : packet.knowledge,
      };
    }
    parts.push({
      part,
      partKey: `${bankKey}:${part}:${rendered.variantKey}`,
      variantKey: rendered.variantKey,
      text: rendered.text,
      usedFactKeys: rendered.usedFactKeys,
      ...(chosen.device ? { device: chosen.device } : {}),
    });
    for (const id of rendered.sourceRecordIds) sourceRecordIds.add(id);
    for (const id of conditionSources(chosen, context)) sourceRecordIds.add(id);
  }

  // A part that follows a finished sentence starts one of its own.
  const composed = parts
    .map((part) => part.text.trim())
    .reduce(
      (line, text) =>
        line === ""
          ? sentenceStart(text)
          : `${line} ${/[.!?]["”’)]?$/.test(line) ? sentenceStart(text) : clauseStart(text)}`,
      "",
    );
  tagEngineText(composed, { bank: bank.key });
  return {
    kind: "rendered",
    act: bank.act,
    text: composed,
    parts,
    sourceRecordIds: [...sourceRecordIds],
  };
}

/**
 * The words that open a sentence with a capital only because they open it:
 * after a lead-in joined by a comma they are said in lower case ("Because I
 * believe ..., a bill for ... gets a veto from me"). A name, "I" and
 * "Congress" keep their capital.
 */
export const SENTENCE_WORDS: ReadonlySet<string> = new Set([
  // An ask said after a belief joined by a comma ("Because I believe ...,
  // don't look for my name ..."; the Story lead's read of #9831, Alaska).
  "Don't",
  "You",
  "Here's",
  "That's",
  "A",
  "An",
  "Any",
  // A determiner or an indefinite pronoun opening an ask after a belief
  // ("Because I believe ..., anybody who wants to undo it ...").
  "Anybody",
  "Anyone",
  "Everybody",
  "Everyone",
  "Nobody",
  "Every",
  "Each",
  "Our",
  "My",
  "Some",
  "More",
  "Too",
  "The",
  "There",
  "That",
  "This",
  "It",
  "It's",
  "We",
  "We'll",
  "Let's",
  "If",
  // A span's frame after a lead-in ("Across the country, since I took this
  // office, we have seen ...").
  "Since",
  "Should",
  "Get",
  "Send",
  "So",
  // An ask that names its question first ("Since I believe ..., on more
  // passenger rail, my answer is no"; the opening evening, Nov 19).
  "On",
]);

/**
 * One sentence from pieces already filled, in order: the one rule every
 * sentence made of several pieces is said by (the outline planner's joined
 * clauses, and an address's record re-saying its sentences,
 * src/director/address-render.ts `sentenceText`). Each piece after a full
 * stop, and the first, begins with a capital; a piece after one that ends on
 * a comma (a clause) goes on in lower case where its first word takes a
 * capital only at a sentence's start; a comma left before a closing mark goes.
 */
export function joinPieces(filled: readonly string[]): string {
  let text = "";
  for (const piece of filled) {
    const first = /^[^\s,]+/.exec(piece)?.[0] ?? "";
    const said =
      !text || /[.!?]["”]?$/.test(text)
        ? piece.charAt(0).toUpperCase() + piece.slice(1)
        : /,$/.test(text) && SENTENCE_WORDS.has(first)
          ? piece.charAt(0).toLowerCase() + piece.slice(1)
          : piece;
    text = text ? `${text} ${said}` : said;
  }
  return text.replace(/,+(?=[.!?;:)"”])/g, "");
}

/** A joined clause's first word in the case a clause after a comma takes. */
function clauseStart(text: string): string {
  const first = /^[^\s,]+/.exec(text)?.[0] ?? "";
  return SENTENCE_WORDS.has(first)
    ? first.charAt(0).toLowerCase() + text.slice(1)
    : text;
}

/**
 * A piece of a sentence the engine joins: a bank part whose `piece` field says
 * which part of the sentence it is (`opener`, `core`, `reason`, `closer`) and
 * whether every such sentence has that part. Its text uses the renderer's
 * `{{slot}}` form.
 */
export interface JoinedPiece {
  readonly key: string;
  readonly text: string;
  readonly part: LinePart;
  readonly required?: boolean;
  readonly bearing?: string;
}

/**
 * Join one sentence from its pieces: they are grouped by part into a
 * `ComposedLineBank` and composed by `composeGroundedLine`, one stable pick
 * per part, so the same moment gives the same sentence and the pieces vary
 * the line across moments. The one joiner a scene (`wordSceneMove`) and a
 * conversation can share. A move that is a speech act names it; any other
 * move tells. Null when no core can be worded from the packet's facts.
 */
export function composeJoinedLine(
  packet: GroundedEnglishPacket,
  sentence: {
    readonly key: string;
    readonly version: string;
    readonly move: string;
    readonly pieces: readonly JoinedPiece[];
  },
): Extract<ComposedLineResult, { kind: "rendered" }> | null {
  const byPart: Partial<Record<LinePart, LinePartVariant[]>> = {};
  const required = new Set<LinePart>();
  for (const piece of sentence.pieces) {
    (byPart[piece.part] ??= []).push({
      key: piece.key,
      kind: "template",
      text: piece.text,
      ...(piece.bearing ? { bearing: piece.bearing } : {}),
    });
    if (piece.required) required.add(piece.part);
  }
  if (!byPart.core?.length) return null;
  const hasReason = !!byPart.reason?.length;
  const named = (SPEECH_ACTS as readonly string[]).includes(sentence.move)
    ? (sentence.move as SpeechAct)
    : "tell";
  // A refusal with no reason written, or a softened act, is said as a plain
  // tell: the joined pieces carry the whole sentence, never an engine opener.
  const act: SpeechAct =
    (REASONED_ACTS.includes(named) && !hasReason) ||
    SOFTENED_ACTS.includes(named)
      ? "tell"
      : named;
  // Every part that has pieces, the core among them (checked above).
  const parts: Partial<Record<LinePart, LinePartBank>> = {};
  for (const [part, variants] of Object.entries(byPart) as [
    LinePart,
    LinePartVariant[],
  ][])
    parts[part] = {
      ...(required.has(part) ? { required: true } : {}),
      variants,
    };
  const result = composeGroundedLine(packet, {
    key: sentence.key,
    version: sentence.version,
    surface: packet.surface,
    act,
    parts: { ...parts, core: parts.core! },
  });
  return result.kind === "rendered" ? result : null;
}

/**
 * Whether the speaker eases into a refusal: yes, unless the recorded
 * relationship says the two are at odds, in which case it comes out flat.
 */
function eases(context: CompositionContext): boolean {
  const tension = context.relationship?.readings.tension;
  return !(
    tension &&
    tension.basis.length > 0 &&
    (tension.band === "marked" || tension.band === "strong")
  );
}

function conditionProblems(
  variant: LinePartVariant,
  context: CompositionContext,
  packet: GroundedEnglishPacket,
): string[] {
  const problems: string[] = [];
  if (variant.registers) {
    if (!context.register) problems.push("no register");
    else if (!variant.registers.includes(context.register))
      problems.push(`register is ${context.register}`);
  }
  if (variant.device) {
    if (!context.register) problems.push("no register for a device");
    else if (!registerAllows(context.register, variant.device))
      problems.push(`${context.register} does not admit ${variant.device}`);
    if (!deviceEarned(variant.device, context.addressesGiven ?? 0))
      problems.push(`the speaker has not earned ${variant.device}`);
    if (variant.device === "disclosure") {
      const own = new Set(context.speakerOwnRecordIds ?? []);
      const keys = variantFactKeys(variant);
      if (keys.length === 0)
        problems.push("a disclosure must copy a fact from the speaker's life");
      for (const key of keys) {
        const fact = packet.facts[key];
        if (
          fact &&
          (fact.sourceRecordIds.length === 0 ||
            fact.sourceRecordIds.some((id) => !own.has(id)))
        )
          problems.push(`fact ${key} is not from the speaker's own life`);
      }
    }
  }
  for (const condition of variant.requiresRelationship ?? []) {
    const reading = context.relationship?.readings[condition.dimension];
    if (!reading || reading.basis.length === 0) {
      problems.push(`no recorded ${condition.dimension}`);
      continue;
    }
    if (!condition.bands.includes(reading.band))
      problems.push(`${condition.dimension} is ${reading.band}`);
    if (
      condition.adverse !== undefined &&
      condition.adverse !== reading.adverse
    )
      problems.push(
        `${condition.dimension} is ${reading.adverse ? "" : "not "}adverse`,
      );
  }
  if (variant.requiresMood) {
    const mood = context.mood;
    if (!mood || mood.sourceRecordIds.length === 0)
      problems.push("no recorded mood");
    else if (!variant.requiresMood.includes(mood.key))
      problems.push(`mood is ${mood.key}`);
  }
  return problems;
}

const SLOT = /\{\{([a-z][a-z0-9-]*)\}\}/g;

function variantFactKeys(variant: LinePartVariant): string[] {
  const slots =
    variant.kind === "template"
      ? [...variant.text.matchAll(SLOT)].map((match) => match[1]!)
      : [variant.factKey];
  return [...new Set([...slots, ...(variant.requiresFacts ?? [])])];
}

function conditionSources(
  variant: LinePartVariant,
  context: CompositionContext,
): EntityId[] {
  const ids: EntityId[] = [];
  for (const condition of variant.requiresRelationship ?? [])
    ids.push(
      ...(context.relationship?.readings[condition.dimension].basis ?? []),
    );
  if (variant.requiresMood && context.mood)
    ids.push(...context.mood.sourceRecordIds);
  return ids;
}

/**
 * A core written to follow an opener ("Dana, groceries are up…") starts
 * lower case; whichever part is spoken first begins the sentence.
 */
function sentenceStart(text: string): string {
  return text.charAt(0).toLocaleUpperCase("en-US") + text.slice(1);
}

function missing(reasons: readonly string[]): ComposedLineResult {
  return { kind: "missing-context", reasons };
}

/**
 * One move of an address: what the speaker is doing at that point (thanking
 * the room, naming the other candidate, telling something from their own
 * life), worded from its own bank. A move that cannot be worded from the
 * record is left out, unless the address cannot stand without it.
 */
export interface AddressMove {
  readonly key: string;
  readonly bank: ComposedLineBank;
  readonly required?: boolean;
}

export interface ComposedMove {
  readonly move: string;
  readonly text: string;
  readonly parts: readonly ComposedPart[];
  readonly devices: readonly SpeechDevice[];
}

export type ComposedAddressResult =
  | {
      readonly kind: "rendered";
      readonly register: SpeechRegister;
      readonly moves: readonly ComposedMove[];
      readonly text: string;
      readonly sourceRecordIds: readonly EntityId[];
    }
  | {
      readonly kind: "missing-context";
      /** Internal diagnostics; never expose these to a player. */
      readonly reasons: readonly string[];
    };

/**
 * A speech, a eulogy or a turn at a council microphone is a sequence of
 * moves, not one line (Research 2, register cards). Each move is composed
 * with the same grounding and the same stable choice as any line, under the
 * address's register, so devices appear only where that register admits
 * them. Only a public address is composed this way.
 */
export function composeAddress(
  packet: GroundedEnglishPacket,
  register: SpeechRegister,
  moves: readonly AddressMove[],
  context: Omit<CompositionContext, "register"> = {},
): ComposedAddressResult {
  if (REGISTER_CARDS[register].setting !== "public-address")
    return {
      kind: "missing-context",
      reasons: [`${register} is not a public address.`],
    };
  const composed: ComposedMove[] = [];
  const sources = new Set<EntityId>();
  const reasons: string[] = [];
  let previousMove: string | undefined;
  for (const move of moves) {
    // The move's name without its place in the card ("2-thank" is "thank"),
    // for the calibration table's move-pair weight.
    const moveName = move.key.replace(/^\d+-/, "");
    const line = composeGroundedLine(
      { ...packet, momentKey: `${packet.momentKey}/${move.key}` },
      move.bank,
      {
        ...context,
        register,
        moveName,
        ...(previousMove ? { previousMove } : {}),
      },
    );
    if (line.kind !== "rendered") {
      reasons.push(...line.reasons.map((reason) => `${move.key}: ${reason}`));
      if (move.required) return { kind: "missing-context", reasons };
      continue;
    }
    previousMove = moveName;
    composed.push({
      move: move.key,
      text: line.text,
      parts: line.parts,
      devices: line.parts.flatMap((part) => (part.device ? [part.device] : [])),
    });
    for (const id of line.sourceRecordIds) sources.add(id);
  }
  if (composed.length === 0)
    return {
      kind: "missing-context",
      reasons: reasons.length > 0 ? reasons : ["No move exists."],
    };
  return {
    kind: "rendered",
    register,
    moves: composed,
    text: composed.map((move) => move.text).join(" "),
    sourceRecordIds: [...sources],
  };
}
