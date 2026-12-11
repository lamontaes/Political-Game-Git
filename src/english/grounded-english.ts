import { tagEngineText } from "./runtime-text-origin";
import { calibratedVariants, type CalibrationTable } from "./calibration";
import { stableHash } from "../core2/kernel/ids";
import type { EntityId } from "../core2/kernel/brands";

/**
 * A small, pure realization boundary for already-recorded facts. It does not
 * discover events, decide what a person knows, or author words at runtime.
 * Each surface has its own reviewed bank and register: a Journal line is not
 * interchangeable with dialogue, a menu action, legal text, or news copy.
 */
export type EnglishSurface =
  "scene" | "menu" | "dialogue" | "journal" | "bill-document" | "news";

export interface GroundedEnglishFact {
  readonly text: string;
  /** Records that establish this value, not a prose explanation of it. */
  readonly sourceRecordIds: readonly EntityId[];
  /**
   * The value without what it adds after a name ("Jose Salgado" for "Jose
   * Salgado, the town clerk,"): said where the line itself sets the name off
   * with its own comma ("{name}, the police chief, asks"), so nothing is said twice (rule 136).
   */
  readonly bare?: string;
  /**
   * The phrases a slot said again drops where they end a sentence, or says
   * otherwise (said-as.json `slotAgain.tails`: "on the seat." is ".", "in
   * Millbrook." is "here."): the words before the slot, then the mark.
   */
  /** What a second use of the slot in one line says ("a higher minimum wage" once, then "it"). */
  readonly repeat?: string;
  readonly tails?: readonly {
    readonly after: readonly string[];
    readonly say: string;
  }[];
  /**
   * The phrases a slot said again is said by wherever they stand
   * (said-as.json `slotAgain.phrases`: "the {slot} Party" is "the party"),
   * the first letter kept as the line has it.
   */
  readonly phrases?: readonly {
    readonly for: readonly string[];
    readonly say: string;
  }[];
}

interface GroundedEnglishPerson {
  readonly personId: EntityId;
  /** Recorded personality cues may affect voice, never establish a new fact. */
  readonly traits: Readonly<Record<string, GroundedEnglishFact | undefined>>;
}

export interface GroundedEnglishKnowledge {
  readonly personId: EntityId;
  readonly factKey: string;
  /** A knowledge, direct-participation, or equivalent saved basis. */
  readonly sourceRecordIds: readonly EntityId[];
}

export interface GroundedEnglishPacket {
  readonly surface: EnglishSurface;
  /** Stable for this moment across Save/Continue. */
  readonly momentKey: string;
  readonly worldSeed: string;
  /** Pin an older saved moment to the bank version that wrote its words. */
  readonly bankVersion: string;
  readonly stage: string;
  readonly sourceRecordIds: readonly EntityId[];
  readonly facts: Readonly<Record<string, GroundedEnglishFact | undefined>>;
  readonly speaker?: GroundedEnglishPerson;
  readonly viewer?: GroundedEnglishPerson;
  readonly knowledge: readonly GroundedEnglishKnowledge[];
  /**
   * Whose voice the line is in: the speaking person's trait levels (-2 to 2)
   * and the register, so the calibration table's weights pull the pick
   * toward the length and bearing that person favors. Absent, the pick is
   * the plain stable pick.
   */
  readonly voice?: {
    readonly traits: Readonly<Record<string, number>>;
    readonly register?: string;
    /** The calibration table to read; the shipped one by default. */
    readonly calibration?: CalibrationTable;
  };
}

type EnglishHolder = "speaker" | "viewer";

interface EnglishKnowledgeRequirement {
  readonly holder: EnglishHolder;
  readonly factKey: string;
}

interface EnglishTraitRequirement {
  readonly holder: EnglishHolder;
  readonly traitKey: string;
}

interface EnglishVariantBase {
  readonly key: string;
  /** Relative frequency among eligible variants; omitted means one share. */
  readonly weight?: number;
  readonly stages?: readonly string[];
  /** Include facts implied by the sentence even when no value is interpolated. */
  readonly requiresFacts?: readonly string[];
  readonly requiresKnowledge?: readonly EnglishKnowledgeRequirement[];
  readonly requiresTraits?: readonly EnglishTraitRequirement[];
  /** The bearing the wording carries (tender, guarded, ...), for a speaker's trait pulls. */
  readonly bearing?: string;
  /** The bank part the wording comes from, for its running grade. */
  readonly pieceKey?: string;
}

export type AuthoredEnglishVariant = EnglishVariantBase &
  (
    | {
        readonly kind: "template";
        /** Reviewed wording. Slots use {{fact-key}} and only copy packet facts. */
        readonly text: string;
      }
    | {
        readonly kind: "verbatim";
        /** Filed legal and published news copy is read from its saved record. */
        readonly factKey: string;
      }
  );

export interface AuthoredEnglishBank {
  readonly key: string;
  readonly version: string;
  readonly surface: EnglishSurface;
  readonly variants: readonly AuthoredEnglishVariant[];
}

export type GroundedEnglishResult =
  | {
      readonly kind: "rendered";
      readonly text: string;
      readonly variantKey: string;
      readonly usedFactKeys: readonly string[];
      readonly sourceRecordIds: readonly EntityId[];
    }
  | {
      readonly kind: "missing-context";
      /** Internal diagnostics; never expose these to a player. */
      readonly reasons: readonly string[];
    };

const SLOT = /\{\{([a-z][a-z0-9-]*)\}\}/g;
/** Marks a slot's words that a line's "a" stands before and that open on a vowel sound. */
const AN_MARK = "\u0001";

/**
 * A slot's words, marked when the line's own "a" stands just before them and
 * they open on a vowel sound (the CTO, Dec 2: "I came into a America"); every
 * slot fill calls it with the template and the slot's place in it, and
 * `saidArticles` then says the marked "a" as "an".
 */
export function articleMarked(
  template: string,
  at: number,
  said: string,
): string {
  return /(?:^|\s)[Aa]\s$/.test(template.slice(Math.max(0, at - 3), at)) &&
    /^[aeiou]/i.test(said) &&
    !/^(?:u[nst]|use|uni|one|once|eu)/i.test(said)
    ? `${AN_MARK}${said}`
    : said;
}

/** A filled line with each "a" that `articleMarked` marked said as "an". */
export function saidArticles(text: string): string {
  return text
    .replace(new RegExp(`\\b([Aa]) ${AN_MARK}`, "g"), "$1n ")
    .replaceAll(AN_MARK, "");
}

/**
 * A template with each phrase that ends a sentence on a slot said again
 * dropped, or said as its fact's tail row gives (`GroundedEnglishFact.tails`;
 * the CTO, Dec 2: "a slot said again in a tail phrase drops the phrase").
 */
function withoutTails(
  template: string,
  facts: Readonly<Record<string, GroundedEnglishFact | undefined>>,
): string {
  let out = template;
  for (const [key, fact] of Object.entries(facts))
    for (const tail of fact?.tails ?? [])
      out = out.replace(
        new RegExp(
          // A line that already says what the row says before the phrase
          // ("right here in {{place}}") says it once.
          `\\s+${tail.say ? `(?:${tail.say}\\s+)?` : ""}(?:${tail.after.join("|")})\\s+(?:the\\s+)?\\{\\{${key}\\}\\}(?=\\s*(?:[.!?,;:)"\u201d]|$))`,
          "gi",
        ),
        tail.say ? ` ${tail.say}` : "",
      );
  for (const [key, fact] of Object.entries(facts))
    for (const phrase of fact?.phrases ?? [])
      for (const words of phrase.for)
        out = out.replace(
          new RegExp(
            `(?<![A-Za-z])${words
              .split("{slot}")
              .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
              .join(`\\{\\{${key}\\}\\}`)}(?![A-Za-z])`,
            "gi",
          ),
          (found) =>
            /^[A-Z]/.test(found)
              ? phrase.say.charAt(0).toUpperCase() + phrase.say.slice(1)
              : phrase.say,
        );
  return out;
}

/**
 * Variant selection changes wording only. Semantic effects belong to the
 * caller's saved action or event, independent of which line was selected.
 */
export function renderGroundedEnglish(
  packet: GroundedEnglishPacket,
  bank: AuthoredEnglishBank,
): GroundedEnglishResult {
  const structural = packetProblems(packet, bank);
  if (structural.length > 0) return missing(structural);

  const blocked: string[] = [];
  const usable = bank.variants
    .map((variant) => {
      const evaluation = evaluateVariant(packet, variant);
      if (evaluation.reasons.length > 0) {
        blocked.push(`${variant.key}: ${evaluation.reasons.join(", ")}`);
        return null;
      }
      return { variant, factKeys: evaluation.factKeys };
    })
    .filter(
      (row): row is { variant: AuthoredEnglishVariant; factKeys: string[] } =>
        row !== null,
    )
    .sort((left, right) => left.variant.key.localeCompare(right.variant.key));

  if (usable.length === 0)
    return missing(
      blocked.length > 0 ? blocked : ["No authored variant exists."],
    );

  const hash = stableHash(
    `${packet.worldSeed}:${packet.momentKey}:${bank.key}:${bank.version}`,
  );
  const weightOf = voicedWeights(packet, usable);
  const totalWeight = usable.reduce(
    (total, row) => total + weightOf(row.variant),
    0,
  );
  let draw = Number(BigInt(`0x${hash}`) % BigInt(totalWeight));
  const { variant, factKeys } = usable.find((row) => {
    draw -= weightOf(row.variant);
    return draw < 0;
  })!;
  // A slot that ends on an appositive's closing comma ("Jose Salgado, the
  // town clerk,") drops it before the sentence's own mark (said-as
  // `nameWithWhat`, rule 136): no comma ever stands before . ! ? ; : or another comma.
  // A piece that ends on its own comma is an opener ("In {year},"), said before a
  // sentence by the joiner (`framedByAge`): it keeps it.
  // A slot the line itself follows with a comma or a possessive ("{{name}}'s
  // name") takes the bare name: no appositive inside a possessive.
  const seen = new Set<string>();
  const text = saidArticles(
    (variant.kind === "verbatim"
      ? packet.facts[variant.factKey]!.text
      : withoutTails(variant.text, packet.facts).replace(
          SLOT,
          (slot, key: string, at: number, whole: string) => {
            const fact = packet.facts[key]!;
            // A slot the line names twice says its short form the second time.
            const again =
              fact.repeat !== undefined && seen.has(key) ? fact.repeat : null;
            seen.add(key);
            const named =
              fact.bare !== undefined &&
              /[,'\u2019]/.test(whole.charAt(at + slot.length))
                ? fact.bare
                : fact.text;
            const plain = again ?? named;
            // A slot that opens a sentence takes its capital ("It", "The race").
            const said = /(?:^|[.!?]["\u201d\u2019]?\s+)$/.test(
              whole.slice(0, at),
            )
              ? plain.charAt(0).toUpperCase() + plain.slice(1)
              : plain;
            // The line's own "the" before a slot whose words already open on
            // one is said once ("about the {{seat}} race" with "the Bradford
            // Township Board of Supervisors"; Story Campaign, Dec 2).
            if (/\bthe\s$/i.test(whole.slice(Math.max(0, at - 4), at)))
              return said.replace(/^the\s+/i, "");
            return articleMarked(whole, at, said);
          },
        )
    ).replace(/,+(?=[.!?;:,)"\u201d])/g, ""),
  );

  const sourceRecordIds = new Set<EntityId>(packet.sourceRecordIds);
  for (const key of factKeys)
    for (const id of packet.facts[key]!.sourceRecordIds)
      sourceRecordIds.add(id);
  for (const requirement of effectiveKnowledgeRequirements(
    packet,
    variant,
    factKeys,
  )) {
    const person = packet[requirement.holder]!;
    for (const row of packet.knowledge)
      if (
        row.personId === person.personId &&
        row.factKey === requirement.factKey
      )
        for (const id of row.sourceRecordIds) sourceRecordIds.add(id);
  }
  for (const requirement of variant.requiresTraits ?? [])
    for (const id of packet[requirement.holder]!.traits[requirement.traitKey]!
      .sourceRecordIds)
      sourceRecordIds.add(id);

  tagEngineText(text, { bank: bank.key, variant: variant.key });
  return {
    kind: "rendered",
    text,
    variantKey: variant.key,
    usedFactKeys: factKeys,
    sourceRecordIds: [...sourceRecordIds],
  };
}

/**
 * Each eligible variant's weight in the stable pick. Without a voice it is the
 * authored weight. With one, the calibration table moves it: the speaker's
 * trait pulls toward a length and a bearing, all computed by `calibratedVariants` (`src/english/calibration.ts`), the one
 * place a variant's weight factor is worked out. Weights only: the table
 * names no scene, person or place, and the draw is still the stable hash,
 * never a roll.
 */
function voicedWeights(
  packet: GroundedEnglishPacket,
  usable: readonly { variant: AuthoredEnglishVariant }[],
): (variant: AuthoredEnglishVariant) => number {
  const voice = packet.voice;
  if (!voice) return (variant) => variant.weight ?? 1;
  const weights = new Map(
    calibratedVariants(
      usable.map((row) => row.variant),
      {
        ...(voice.register ? { register: voice.register } : {}),
        traits: voice.traits,
        textOf: (variant) =>
          variant.kind === "template" ? variant.text : undefined,
      },
      voice.calibration,
    ).map((variant) => [variant.key, variant.weight ?? 1] as const),
  );
  return (variant) => weights.get(variant.key) ?? 1;
}

function packetProblems(
  packet: GroundedEnglishPacket,
  bank: AuthoredEnglishBank,
): string[] {
  const problems: string[] = [];
  if (packet.surface !== bank.surface)
    problems.push("Surface register differs from the bank.");
  if (packet.bankVersion !== bank.version)
    problems.push("Saved bank version is unavailable.");
  if (!packet.worldSeed.trim() || !packet.momentKey.trim() || !bank.key.trim())
    problems.push("Stable selection identity is missing.");
  if (packet.sourceRecordIds.length === 0)
    problems.push("The moment has no saved source record.");
  if (packet.sourceRecordIds.some((id) => !id.trim()))
    problems.push("The moment has an empty source record ID.");
  if (
    new Set(bank.variants.map((variant) => variant.key)).size !==
    bank.variants.length
  )
    problems.push("Authored variant keys are not unique.");
  if (
    bank.variants.some(
      (variant) =>
        variant.weight !== undefined &&
        (!Number.isSafeInteger(variant.weight) || variant.weight < 1),
    )
  )
    problems.push("Variant weights must be positive safe integers.");
  if (
    !Number.isSafeInteger(
      bank.variants.reduce(
        (total, variant) => total + (variant.weight ?? 1),
        0,
      ),
    )
  )
    problems.push("Combined variant weight exceeds the safe integer range.");
  return problems;
}

function evaluateVariant(
  packet: GroundedEnglishPacket,
  variant: AuthoredEnglishVariant,
): { factKeys: string[]; reasons: string[] } {
  const reasons: string[] = [];
  if (variant.stages && !variant.stages.includes(packet.stage))
    reasons.push(`stage ${packet.stage} is ineligible`);
  if (
    (packet.surface === "bill-document" || packet.surface === "news") &&
    variant.kind !== "verbatim"
  )
    reasons.push("filed or published copy must be verbatim");
  if (
    variant.kind === "template" &&
    // Any brace left outside a slot is a slot the line never fills
    // ("{last-together}"); the player never reads one.
    /[{}]/.test(variant.text.replace(SLOT, ""))
  )
    reasons.push("template has an invalid fact slot");
  const slots =
    variant.kind === "template"
      ? [...variant.text.matchAll(SLOT)].map((match) => match[1]!)
      : [variant.factKey];
  const factKeys = [...new Set([...slots, ...(variant.requiresFacts ?? [])])];
  for (const key of factKeys) {
    const fact = packet.facts[key];
    if (
      !fact?.text.trim() ||
      fact.sourceRecordIds.length === 0 ||
      fact.sourceRecordIds.some((id) => !id.trim())
    )
      reasons.push(`fact ${key} lacks saved support`);
  }
  for (const requirement of effectiveKnowledgeRequirements(
    packet,
    variant,
    factKeys,
  )) {
    const person = packet[requirement.holder];
    if (
      !person ||
      !packet.knowledge.some(
        (row) =>
          row.personId === person.personId &&
          row.factKey === requirement.factKey &&
          row.sourceRecordIds.length > 0,
      )
    )
      reasons.push(
        `${requirement.holder} lacks recorded knowledge of ${requirement.factKey}`,
      );
  }
  for (const requirement of variant.requiresTraits ?? []) {
    const trait = packet[requirement.holder]?.traits[requirement.traitKey];
    if (!trait?.text.trim() || trait.sourceRecordIds.length === 0)
      reasons.push(
        `${requirement.holder} lacks recorded trait ${requirement.traitKey}`,
      );
  }
  return { factKeys, reasons };
}

function effectiveKnowledgeRequirements(
  packet: GroundedEnglishPacket,
  variant: AuthoredEnglishVariant,
  factKeys: readonly string[],
): EnglishKnowledgeRequirement[] {
  const holder: EnglishHolder | null =
    packet.surface === "dialogue"
      ? "speaker"
      : packet.surface === "scene" ||
          packet.surface === "menu" ||
          packet.surface === "journal"
        ? "viewer"
        : null;
  const requirements = [
    ...(holder ? factKeys.map((factKey) => ({ holder, factKey })) : []),
    ...(variant.requiresKnowledge ?? []),
  ];
  return requirements.filter(
    (row, index) =>
      requirements.findIndex(
        (other) => other.holder === row.holder && other.factKey === row.factKey,
      ) === index,
  );
}

function missing(reasons: readonly string[]): GroundedEnglishResult {
  return { kind: "missing-context", reasons };
}
