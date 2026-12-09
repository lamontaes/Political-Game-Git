/**
 * The recorded policy questions a government can answer by law. Which places
 * have a law on each is the world's own: the century from 1925 enacts it and
 * play changes it (owner, Dec 7, 2026: "It's all simulated by the game").
 */
import { PLATFORM_QUESTIONS } from "./campaign-data";
import questionPowers from "../../data/research/powers-catalog/question-powers.json" with { type: "json" };
import policyQuestions from "./data/laws/policy-questions.json" with { type: "json" };

/** A recorded policy question. */
export interface PolicyQuestion {
  readonly key: string;
}

/** Every recorded policy question, by key, in the game's order. */
export const POLICY_QUESTIONS: Readonly<Record<string, PolicyQuestion>> =
  Object.fromEntries(policyQuestions.questions.map((key) => [key, { key }]));

/** Existing canonical law series for a question at a particular level. */
export const POLICY_SERIES_BY_LEVEL: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = Object.fromEntries(
  Object.entries(
    questionPowers.questions as Record<
      string,
      { seriesByLevel?: Record<string, string> }
    >,
  ).flatMap(([key, row]) =>
    row.seriesByLevel ? [[key, row.seriesByLevel]] : [],
  ),
);

export function policySeriesAtLevel(question: string, level: string): string {
  return POLICY_SERIES_BY_LEVEL[question]?.[level] ?? question;
}

/**
 * Whether a level reads this question as another platform question's rule:
 * then it is that question's label at this level, not a decision of its own
 * (the states' wage question is Congress's federal wage question at the
 * federal level). One label per rule at each level; the data decides, never a
 * list of names.
 */
export function labelOfAnotherAtLevel(
  question: string,
  level: string,
): boolean {
  const series = policySeriesAtLevel(question, level);
  return series !== question && platform().has(series);
}

/** The platform questions as a set, built on first use: a load-order cycle can leave the list unset while modules load. */
let platformSet: ReadonlySet<string> | undefined;
const platform = (): ReadonlySet<string> =>
  (platformSet ??= new Set(PLATFORM_QUESTIONS));
