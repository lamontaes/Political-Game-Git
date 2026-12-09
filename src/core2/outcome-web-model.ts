/**
 * The outcome web's rules, pure (M3-04): which measures a link reads and
 * moves, how far a link moves its outcome, and whether each researched link
 * runs on the new core or waits on a named measure.
 *
 * An outcome the web keeps is its opening level in the place, made by the
 * world, times the product of its links' factors (a "level" outcome adds them
 * instead). Each factor is the link's researched size times how far its cause
 * sits from where the cause stood when the place opened, shaped by the link's
 * kind; real data sets only the sizes. Nothing here draws a level or clips a
 * factor: the research's floors and ceilings are checks on a finished run.
 */
import web from "../../data/research/outcome-web/links.json" with { type: "json" };
import awaited from "../../data/research/outcome-web/place-outcome-bases-2024.json" with { type: "json" };
import local from "./data/outcome-web/outcome-web.json" with { type: "json" };
import coverageData from "./data/outcome-web/coverage.json" with { type: "json" };
import { GOV_MEASURES } from "./gov-measure-keys";
import { OUTPUT_NUMBERS, type OutputNumber } from "./output-numbers";
import type { Source } from "./types";

export type Shape =
  | { readonly kind: "linear" }
  | { readonly kind: "elasticity" }
  | {
      readonly kind: "threshold";
      readonly at: number;
      readonly steeperAt?: number | null;
      readonly steeperExtraSize?: number | null;
    }
  | { readonly kind: "diminishing"; readonly scale: number }
  | { readonly kind: "exposure-years" }
  | { readonly kind: "acute-decay"; readonly halfLifeDays: number };

export interface WebLink {
  readonly key: string;
  readonly from: string;
  /**
   * The measure the new core reads the cause from when it is not `from` (the
   * old engine's name): an engine's own records, e.g. the victimization index.
   */
  readonly readFrom?: string;
  readonly to: string;
  readonly shape: Shape;
  readonly size: number | null;
  readonly per: string;
  readonly lagMonths: number;
  /**
   * Months over which the effect builds after its lag: the cause read is the
   * average of these months, so a step in the cause reaches its full effect
   * this many months after the lag (absent, the whole effect at once).
   */
  readonly phaseInMonths?: number;
  readonly group: string;
  /** Names what carries this effect through an engine's records; the link then does not run. */
  readonly carriedBy?: string;
  /**
   * Why an engine that reads this link's outcome still moves nothing with it
   * (the matrix then lists the link as not reaching, under a stopgap that
   * names it); absent for a link that reaches.
   */
  readonly readsNothing?: string;
  readonly evidence: string;
  readonly source: string;
  readonly moderator?: {
    readonly measure: string;
    readonly effectAtFull: number;
    readonly mode?: "scale" | "only-when";
  };
  /** How the link lands on different people, from its research (src/core2/outcome-web-reach.ts). */
  readonly varies?: readonly Varies[];
  readonly sizeByPlace?: Readonly<Record<string, { readonly size: number }>>;
  readonly floor?: number;
  readonly ceiling?: number;
}

/** The circumstance a link's effect varies by: a field an engine knows about its subject. */
export type VariesBy =
  | "incomeFifth"
  | "age"
  | "sex"
  | "householdKind"
  | "tenure"
  | "work"
  | "region";

/** One band of a moderator: who is in it, how hard the cause lands there, and the band's national share. */
export interface VariesBand {
  /** A value of the subject's field, or for a number, `min` (inclusive) to `max` (exclusive). */
  readonly is?: string | number;
  readonly min?: number;
  readonly max?: number;
  /** The effect in this band against the others' (the research's ratio, before scaling). */
  readonly weight: number;
  /** The band's share of the national population the research's average covers. */
  readonly share: number;
}

/** A researched moderator: the bands, the source and the words the weights stand on. */
export interface Varies {
  readonly by: VariesBy;
  readonly bands: readonly VariesBand[];
  readonly tag: "SOURCED" | "ESTIMATED";
  /** The paper, table and page. */
  readonly source: string;
  readonly quote: string;
  readonly estimatedFrom?: string;
}

export type Scale = "share" | "index" | "rate" | "level";

/** The web module's id; here so readers of the web need not load the module itself. */
export const OUTCOME_WEB_MODULE_ID = "core2-outcome-web-v1";
export const WEB_LINKS = (web.links as unknown as readonly WebLink[]).map(
  (link) => (link.readFrom ? { ...link, from: link.readFrom } : link),
);
export const WEB_VERSION = web.version;
export const WEB_SETTINGS = local;

/**
 * How a kept outcome's opening level is made by the world (outcome-web.json
 * `openingWhy`): an engine's own record (`engine`, `own-record` and the
 * world-metrics and jobs readers in modules/outcome-web.ts), an index of 100
 * at the place's own opening where no engine keeps the outcome yet (`index`),
 * zero for a level that counts only what its causes added (`zero`), or the
 * published rate an engine still starts from (`awaited`).
 */
export type Opening =
  | "engine"
  | "own-record"
  | "homeless-per-10k"
  | "renter-share"
  | "labor-group"
  | "median-hourly"
  | "index"
  | "zero"
  | "awaited";

interface KeptDefinition {
  readonly name?: string;
  readonly scale: Scale;
  readonly unit: string;
  /** What an index stands in for, until an engine makes the outcome's level in its own unit. */
  readonly standsFor?: string;
  readonly opening: Opening;
}

const KEPT = local.keptOutcomes as unknown as Readonly<
  Record<string, KeptDefinition>
>;
const AWAITED = awaited.measures as unknown as Readonly<
  Record<
    string,
    {
      readonly unit: string;
      readonly national?: number;
      readonly places?: Readonly<Record<string, number>>;
      readonly estimatedFrom?: string;
      readonly source: string | Source;
    }
  >
>;
/**
 * Causes measured from a level that is zero by definition (a line above its
 * base, a change since the opening, a ratio a threshold reads); every other
 * cause is measured from the place's own opening reading.
 */
const BASELINES = web.baselines as Readonly<
  Record<string, { readonly value: number }>
>;
/**
 * The engine measures the web reads as causes: the registry of output numbers
 * (src/core2/output-numbers.ts) holds the list, and each row's `web` part
 * says how the web reads it (the field of a month row, world-metrics' or the
 * engine's own table; or a named reader of an engine's own record; a
 * `baselineReader` is a cause read from a law, measured from the law the day
 * before the web opened; `ownsOutcome` marks an engine's record that is the
 * kept outcome itself, so links into it do not run).
 */
const ENGINE: Readonly<Record<string, NonNullable<OutputNumber["web"]>>> =
  Object.fromEntries(
    OUTPUT_NUMBERS.flatMap((row) => (row.web ? [[row.id, row.web]] : [])),
  );
export const LAW_PREFIX = "law:";
/** An index outcome reads 100 where the place began. */
const INDEX_START = local.indexStart;

/** Derived readings of a kept outcome: how far its causes moved it. */
const SUFFIXES = [
  ":pct-of-start",
  ":moved-by-causes",
  ":pct-moved-by-causes",
] as const;
type Suffix = (typeof SUFFIXES)[number];

export function derivedOf(
  measure: string,
): { readonly measure: string; readonly suffix: Suffix } | null {
  for (const suffix of SUFFIXES)
    if (measure.endsWith(suffix)) {
      const base = measure.slice(0, -suffix.length);
      return keptOutcome(base) ? { measure: base, suffix } : null;
    }
  return null;
}

/** Outcomes the web keeps itself. */
export function keptOutcome(measure: string): boolean {
  return measure in KEPT;
}

export const KEPT_OUTCOMES: readonly string[] = Object.keys(KEPT).sort();

export function scaleOf(measure: string): Scale {
  return KEPT[measure]?.scale ?? "share";
}

/** How the world makes a kept outcome's opening level. */
export function openingOf(measure: string): Opening | undefined {
  return KEPT[measure]?.opening;
}

/**
 * Whether a kept outcome is an index standing in for a level no engine makes
 * yet: a link that reads it in its own unit waits on that engine.
 */
export function standsIn(measure: string): boolean {
  return KEPT[measure]?.standsFor !== undefined;
}

export function engineMeasure(measure: string) {
  return ENGINE[measure];
}

/** A kept outcome whose value is an engine's own record, not the web's product. */
export function engineOwned(measure: string): boolean {
  return keptOutcome(measure) && ENGINE[measure]?.ownsOutcome === true;
}

export function isLaw(measure: string): boolean {
  return measure.startsWith(LAW_PREFIX);
}

/** A cause the core can read: a kept outcome (or a reading of one), an engine record, a government measure or a law. */
export function causeAvailable(measure: string): boolean {
  return (
    isLaw(measure) ||
    measure in ENGINE ||
    (GOV_MEASURES as readonly string[]).includes(measure) ||
    keptOutcome(measure) ||
    derivedOf(measure) !== null
  );
}

/**
 * The published rate an engine still starts from, for the few kept outcomes
 * whose engines read an absolute rate and do not yet make their own (school
 * proficiency and graduation, police per 1,000, low-level arrests and youth
 * firearm deaths; stopgap SG-WEB-absolute-rates-await-engines). Every other
 * outcome's opening is made by the world (modules/outcome-web.ts).
 */
export function awaitedRateOf(
  measure: string,
  stateKey: string,
): { readonly value: number; readonly source: Source } {
  const row = AWAITED[measure];
  if (!row)
    throw new Error(`${measure} opens from the world, not a published rate.`);
  const cited: Source =
    typeof row.source === "string"
      ? { tag: "SOURCED", citation: row.source, asOf: awaited.calibratedAt }
      : row.source;
  const own = row.places?.[stateKey];
  if (own !== undefined) return { value: own, source: cited };
  if (row.national !== undefined)
    return {
      value: row.national,
      source: {
        ...cited,
        tag: "ESTIMATED",
        estimatedFrom:
          row.estimatedFrom ?? "The national level; no level for this place.",
      },
    };
  const values = Object.values(row.places ?? {}).sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return {
    value:
      values.length % 2
        ? values[middle]!
        : (values[middle - 1]! + values[middle]!) / 2,
    source: {
      ...cited,
      tag: "ESTIMATED",
      estimatedFrom: `The median of the ${values.length} places the source reports; ${stateKey} is not among them.`,
    },
  };
}

/**
 * The level a cause is measured from where it is fixed: zero by definition for
 * a line above its base or a change since the opening, and the start of a
 * derived reading. Undefined for every other cause, which is measured from the
 * place's own opening reading (modules/outcome-web.ts, the baselines table).
 */
export function fixedBaseline(measure: string): number | undefined {
  const derived = derivedOf(measure);
  if (derived) return derived.suffix === ":pct-of-start" ? INDEX_START : 0;
  if (keptOutcome(measure)) return undefined;
  return BASELINES[measure]?.value;
}
/** The link's size here: a per-place size where the research gives one. */
export function sizeIn(link: WebLink, stateKey: string): number {
  return link.sizeByPlace?.[stateKey]?.size ?? link.size ?? 0;
}

/**
 * How far one link moves its outcome when the cause reads `value` against
 * `baseline`: a proportional change (the factor less one), or for a level
 * outcome, the change in its own unit.
 */
export function linkEffect(
  link: WebLink,
  size: number,
  value: number,
  baseline: number,
): number {
  const delta = value - baseline;
  switch (link.shape.kind) {
    case "linear":
      return size * delta;
    case "elasticity":
      // A relative change needs a positive baseline; none means no effect.
      return baseline > 0 && Number.isFinite(value)
        ? size * (delta / baseline)
        : 0;
    case "threshold": {
      const over = Math.max(0, value - link.shape.at);
      const steeperAt = link.shape.steeperAt ?? null;
      const overSteeper =
        steeperAt === null ? 0 : Math.max(0, value - steeperAt);
      return size * over + (link.shape.steeperExtraSize ?? 0) * overSteeper;
    }
    case "diminishing":
      return (size * delta) / (1 + Math.abs(delta) / link.shape.scale);
    case "exposure-years":
    case "acute-decay":
      return 0;
  }
}

/** The moderator's hold on a link: 0 to 1 for "only-when", a scale otherwise. */
export function moderatorScale(
  moderator: NonNullable<WebLink["moderator"]>,
  level: number,
): number {
  return moderator.mode === "only-when"
    ? Math.min(1, Math.max(0, level))
    : 1 + moderator.effectAtFull * level;
}

export type Coverage =
  | { readonly key: string; readonly wired: true }
  | {
      readonly key: string;
      readonly wired: false;
      /** What carries the effect through an engine's records; a web link too would count the cause twice. */
      readonly carriedBy: string;
      readonly waitingOn: readonly [];
    }
  | {
      readonly key: string;
      readonly wired: false;
      readonly waitingOn: readonly string[];
      readonly needsSize?: true;
    };

/**
 * Whether a link runs on the new core, and if not, the measures it waits on.
 * It runs when its cause (and moderator) can be read, its outcome is one the
 * web keeps, it has a researched size, and it acts on a place's rate (a
 * person-level shape needs each person's own exposure record).
 */
export function linkCoverage(link: WebLink): Coverage {
  if (link.carriedBy)
    return {
      key: link.key,
      wired: false,
      carriedBy: link.carriedBy,
      waitingOn: [],
    };
  const waitingOn: string[] = [];
  const personShape =
    link.shape.kind === "exposure-years" || link.shape.kind === "acute-decay";
  if (personShape) waitingOn.push(`person:${link.from}`);
  else if (!causeAvailable(link.from)) waitingOn.push(link.from);
  if (link.moderator && !causeAvailable(link.moderator.measure))
    waitingOn.push(link.moderator.measure);
  // A cause kept as an index stand-in has no level in its own unit yet: a link
  // that reads it in that unit (a point, a violation) waits on the engine
  // that makes the level. A relative reading (an elasticity, a percent of the
  // start or of the change) reads the index as it is.
  const ownUnit = unitLevelWanted(link.from, link.shape.kind !== "elasticity");
  if (!personShape && ownUnit) waitingOn.push(ownUnit);
  const moderatorUnit =
    link.moderator && unitLevelWanted(link.moderator.measure, true);
  if (moderatorUnit) waitingOn.push(moderatorUnit);
  if (!keptOutcome(link.to)) waitingOn.push(link.to);
  // An outcome an engine owns (poverty) stands at the engine's record: the web
  // multiplies none of its links in (recordMonth in modules/outcome-web.ts),
  // so a link into it waits on an engine reading its cause, not on the
  // outcome, which the engine already records.
  if (engineOwned(link.to)) waitingOn.push(engineReadWanted(link));
  const needsSize = link.size === null;
  if (waitingOn.length || needsSize)
    return {
      key: link.key,
      wired: false,
      waitingOn: [...new Set(waitingOn)],
      ...(needsSize ? { needsSize: true as const } : {}),
    };
  return { key: link.key, wired: true };
}

/**
 * `level:<outcome>` when `measure` reads a kept outcome that is an index
 * stand-in in its own unit (plain, or as the units its causes moved it);
 * null otherwise.
 */
function unitLevelWanted(measure: string, inOwnUnit: boolean): string | null {
  if (!inOwnUnit) return null;
  const derived = derivedOf(measure);
  if (derived && derived.suffix !== ":moved-by-causes") return null;
  const kept = derived?.measure ?? measure;
  return keptOutcome(kept) && standsIn(kept) ? `level:${kept}` : null;
}

/** The links that run, by the outcome they move. */
export const WIRED_INTO: ReadonlyMap<string, readonly WebLink[]> = (() => {
  const into = new Map<string, WebLink[]>();
  for (const link of WEB_LINKS) {
    if (!linkCoverage(link).wired) continue;
    const list = into.get(link.to) ?? [];
    list.push(link);
    into.set(link.to, list);
  }
  return into;
})();

/**
 * What a link into an outcome an engine owns waits on: the engine behind that
 * outcome reading the link's cause where it decides, as
 * `reader:<outcome>:<cause>` (licensing-reform-to-poverty waits on
 * `reader:household.poverty-pct:law:...`, the jobs engine reading the
 * licensing law into pay). Its owner is the outcome's.
 */
export function engineReadWanted(link: WebLink): string {
  return `reader:${link.to}:${link.from}`;
}

/** Who provides a missing measure (the longest matching prefix in the owners table). */
export function ownerOf(measure: string): string {
  const name = measure.replace(/^(person|reader|level):/, "");
  const owners = local.measureOwners.owners as Record<string, string>;
  const match = Object.keys(owners)
    .filter((prefix) => name.startsWith(prefix))
    .sort((a, b) => b.length - a.length)[0];
  return match ? owners[match]! : "OPUS-CORE";
}

/** The checked-in coverage list (data the coverage test holds to the code). */
export const COVERAGE_DATA = coverageData as unknown as {
  readonly wired: readonly string[];
  readonly waiting: Readonly<
    Record<
      string,
      {
        readonly waitingOn: readonly string[];
        readonly needsSize?: true;
        readonly carriedBy?: string;
      }
    >
  >;
  readonly measuresWanted: Readonly<
    Record<string, { readonly owner: string; readonly links: number }>
  >;
};

/** The coverage list as data, computed from the links and what the core can read. */
export function coverageTable(): typeof COVERAGE_DATA {
  const wired: string[] = [];
  const waiting: Record<
    string,
    { waitingOn: string[]; needsSize?: true; carriedBy?: string }
  > = {};
  const wanted: Record<string, { owner: string; links: number }> = {};
  for (const link of WEB_LINKS) {
    const c = linkCoverage(link);
    if (c.wired) {
      wired.push(link.key);
      continue;
    }
    waiting[link.key] = {
      waitingOn: [...c.waitingOn],
      ...("needsSize" in c && c.needsSize ? { needsSize: true as const } : {}),
      ...("carriedBy" in c ? { carriedBy: c.carriedBy } : {}),
    };
    for (const measure of c.waitingOn) {
      const row = (wanted[measure] ??= { owner: ownerOf(measure), links: 0 });
      row.links += 1;
    }
  }
  const measuresWanted = Object.fromEntries(
    Object.entries(wanted).sort(
      (a, b) => b[1].links - a[1].links || a[0].localeCompare(b[0]),
    ),
  );
  return { wired, waiting, measuresWanted };
}

/**
 * A researched link's row, for the engine that carries it (the row's
 * `carriedBy` names that engine): the engine applies the row's size to its
 * own records and the web does not run the link.
 */
export function carriedLink(key: string): WebLink {
  const link = WEB_LINKS.find((row) => row.key === key);
  if (!link?.carriedBy || link.size === null)
    throw new Error(`${key} is not a carried link with a researched size`);
  return link;
}
