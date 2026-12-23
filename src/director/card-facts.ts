/**
 * The card's own gates and weights (docs/design/director-board.md, section 2):
 * a situation type's row, or a scene from circumstance's row, may name
 * yes-or-no facts it `requires` and `excludes`, and `weights` that move its
 * score. Facts gate; amounts weight (rule 152). A no is a record (section 3):
 * the `ended:` facts are read from the ledger's reply index, and the board's
 * default exclusion is the person told no twice by the same asker about the
 * same scene (director-two-noes-no-third-ask). The weights are read with the
 * arc-variant grammar (`readNamed`, `pullOf`), so scoring is in one place.
 * Nothing is rolled.
 */
import { daysBetweenText } from "../core2/kernel/dates";
import { historyOf } from "../core2/past";
import { workVisitNow } from "../core2/modules/constituent-cases";
import { P } from "../core2/parameters";
import { coreAPI } from "../core2/state";
import type { CoreState, PersonId } from "../core2/types";
import { pullOf, readNamed, type Term } from "./arc-variant";
import { stakeOf } from "./family-stake";
import { passedBetween } from "./relation-facts";
import type { SituationLibrary } from "./scheduling";

const { zero, one } = P;

/** A card's own gates and weights, on its situation-type row or its circumstance row. */
export interface CardFields {
  /** Yes-or-no facts that must all hold (`ended:`, `stake:`, `visit:`). */
  requires?: readonly string[];
  /** Yes-or-no facts none of which may hold. */
  excludes?: readonly string[];
  /** Terms in the arc-variant grammar: the score is multiplied by one plus their sum. */
  weights?: readonly Term[];
  /** Trait facets of the one who comes, averaged: the score is multiplied by one plus it. */
  pull?: readonly string[];
}

/** The card's cut, when one of its own gates fails, and the fact that failed it. */
export interface CardCut {
  cut: "requires" | "excludes" | "asked-twice";
  fact?: string;
}

/** What a card may ask of an office-hours visit made for work, on the day the visitor would come back. */
const VISIT_FACTS = [
  "still-looking",
  "would-come",
  "money-short",
  "helped",
  "declined",
] as const;

/** What a card's facts are read against. */
export interface CardContext {
  core: Readonly<CoreState>;
  /** The person the scene comes to. */
  personId: PersonId;
  /** The one who comes, asks or calls, where the card has one. */
  castId?: PersonId;
  /** The cause record. */
  causeId: string;
  /** The card's situation type. */
  typeKey: string;
  /**
   * How far through the days its row waits a held record is, from none to
   * one. Absent where the scene is already chosen, which is past the wait.
   */
  waited?: number;
  /** The family the reads are named for (the type's purpose). */
  family: string;
}

/**
 * Whether a fact is one a card may name: `ended:<typeKey>:<ending>` (with
 * `:any` for any counterpart), `refused:<typeKey>` (with `:any`: the person
 * said no in such a scene), `stake:<any|money|time|worked|gave>`, or
 * `visit:<still-looking|would-come|money-short|helped|declined>` (the office-hours visit
 * the cause's reply was said in, as its case and its visitor stand today).
 */
export function knownFact(fact: string): boolean {
  const [family, first, second, scope, ...more] = fact.split(":");
  if (more.length) return false;
  if (family === "ended")
    return !!first && !!second && (scope === undefined || scope === "any");
  if (family === "refused")
    return !!first && (second === undefined || second === "any") && !scope;
  if (family === "stake")
    return (
      !!first &&
      second === undefined &&
      ["any", "money", "time", "worked", "gave"].includes(first)
    );
  if (family === "visit")
    return (
      second === undefined &&
      (VISIT_FACTS as readonly (string | undefined)[]).includes(first)
    );
  return false;
}

/** Whether a fact of the office-hours visit behind the cause holds today. */
function visitHolds(ctx: CardContext, fact: string): boolean {
  const approachId = ctx.core.durableLog.get(ctx.causeId)?.facts?.causeId;
  if (!approachId)
    throw new Error(`Not a reply said in a visit: ${ctx.causeId}`);
  const visit = workVisitNow(coreAPI(ctx.core as CoreState), approachId);
  if (!visit) return false;
  switch (fact as (typeof VISIT_FACTS)[number]) {
    case "still-looking":
      return visit.outOfWork;
    case "would-come":
      return visit.wouldCome;
    // Their own money picks the day inside the days the row waits: someone
    // with none left is back on the first, someone with a cushion later.
    case "money-short":
      return visit.cushion <= (ctx.waited ?? one);
    case "helped":
    case "declined":
      return visit.status === fact;
  }
}

/**
 * The person's own played scene replies to the one who comes (or to anyone),
 * before today, from their history (no second index of replies is kept).
 */
function repliesWith(
  ctx: CardContext,
  anyone: boolean,
): { id: string; date: string }[] {
  if (!anyone && !ctx.castId) return [];
  return historyOf(
    ctx.core as CoreState,
    { person: ctx.personId },
    {
      kinds: ["scene.reply"],
      from: "played",
      ...(anyone ? {} : { with: ctx.castId }),
    },
  ).filter((reply) => reply.date < ctx.core.date);
}

/**
 * Whether a scene of this type ended this way between the person and the one
 * who comes (or anyone, with `:any`), within the library's `endedDays`, by
 * the `scene.reply` records the person's history keeps (`repliesWith`).
 */
function ended(
  ctx: CardContext,
  library: SituationLibrary,
  typeKey: string,
  ending: string,
  anyone: boolean,
): boolean {
  const days = library.scheduling.endedDays?.value ?? zero;
  for (const reply of repliesWith(ctx, anyone))
    if (daysBetweenText(reply.date, ctx.core.date) <= days) {
      const facts = ctx.core.durableLog.get(reply.id)?.facts;
      if (facts?.typeKey === typeKey && facts?.ending === ending) return true;
    }
  return false;
}

/**
 * Whether the person said no in a scene of this type to the one who comes (or
 * to anyone, with `:any`) within the library's `endedDays`: a reply whose move
 * is a refusal (relation-facts.ts `passedBetween`), whichever ending the scene
 * reached, or none where the other spoke again after it.
 */
function refused(
  ctx: CardContext,
  library: SituationLibrary,
  typeKey: string,
  anyone: boolean,
): boolean {
  const days = library.scheduling.endedDays?.value ?? zero;
  const others = new Set<PersonId>(
    anyone
      ? repliesWith(ctx, true).flatMap((reply) =>
          (ctx.core.durableLog.get(reply.id)?.personIds ?? []).filter(
            (id) => id !== ctx.personId,
          ),
        )
      : ctx.castId
        ? [ctx.castId]
        : [],
  );
  return [...others].some((otherId) =>
    passedBetween(ctx.core, otherId, ctx.personId).refusedBefore.some((id) => {
      const event = ctx.core.durableLog.get(id);
      return (
        event?.facts?.typeKey === typeKey &&
        daysBetweenText(event.date, ctx.core.date) <= days
      );
    }),
  );
}

/** Whether one fact holds for the card's person, cast and cause. */
export function factHolds(
  fact: string,
  ctx: CardContext,
  library: SituationLibrary,
): boolean {
  if (!knownFact(fact)) throw new Error(`Unknown card fact: ${fact}`);
  const [family, first, second, scope] = fact.split(":") as [
    "ended" | "refused" | "stake" | "visit",
    string,
    string?,
    string?,
  ];
  if (family === "ended")
    return ended(ctx, library, first, second!, scope === "any");
  if (family === "refused")
    return refused(ctx, library, first, second === "any");
  if (family === "visit") return visitHolds(ctx, first);
  // The household's books or calendar give the one at home something to say
  // (family-stake.ts: the money against the race, a young child while the
  // person works, a race they worked or paid for).
  if (!ctx.castId) return false;
  const stake = stakeOf(ctx.core, ctx.personId, ctx.causeId, ctx.castId);
  return !!stake && (first === "any" || stake.kind === first);
}

/**
 * The card's first failed gate of its own: a fact it requires that does not
 * hold, a fact it excludes that holds, or the person told the one who comes
 * no about this scene as often as the library's `noesBeforeExcluded` (the
 * board's default exclusion: a third ask after two noes is not staged).
 */
export function cardCut(
  card: CardFields,
  ctx: CardContext,
  library: SituationLibrary,
): CardCut | undefined {
  const missing = card.requires?.find((fact) => !factHolds(fact, ctx, library));
  if (missing) return { cut: "requires", fact: missing };
  const barred = card.excludes?.find((fact) => factHolds(fact, ctx, library));
  if (barred) return { cut: "excludes", fact: barred };
  const noes = library.scheduling.noesBeforeExcluded?.value;
  if (noes && ctx.castId) {
    const refused = passedBetween(
      ctx.core,
      ctx.castId,
      ctx.personId,
    ).refusedBefore.filter(
      (id) => ctx.core.durableLog.get(id)?.facts?.typeKey === ctx.typeKey,
    );
    if (refused.length >= noes) return { cut: "asked-twice" };
  }
  return undefined;
}

/** What a card's weights read: the factor on its score, each read, and the records they came from. */
export interface CardWeight {
  factor: number;
  reads: Record<string, number>;
  recordIds: string[];
}

/**
 * The card's weights, read with the arc-variant grammar: one plus the sum of
 * each term's weight times its read (never below nothing), times one plus the
 * pull of the one who comes. A card with none weighs one.
 */
export function cardWeight(card: CardFields, ctx: CardContext): CardWeight {
  if (!card.weights?.length && !card.pull?.length)
    return { factor: one, reads: {}, recordIds: [] };
  const recordIds = new Set<string>();
  const reads: Record<string, number> = {};
  const cause = ctx.core.durableLog.get(ctx.causeId);
  const input = {
    family: ctx.family,
    askerId: ctx.castId ?? ctx.personId,
    askedId: ctx.personId,
    cause: {
      id: ctx.causeId,
      date: cause?.date ?? ctx.core.date,
      facts: (cause?.facts ?? {}) as Readonly<Record<string, string>>,
    },
  };
  const sum = (card.weights ?? []).reduce((total, term) => {
    const value = (reads[term.read] ??= readNamed(
      ctx.core,
      term.read,
      input,
      recordIds,
    ));
    return total + term.weight * (term.low ? one - value : value);
  }, zero);
  const pull = ctx.castId
    ? pullOf(ctx.core, ctx.castId, card.pull ?? [])
    : zero;
  return {
    factor: Math.max(zero, one + sum) * (one + pull),
    reads,
    recordIds: [...recordIds],
  };
}
