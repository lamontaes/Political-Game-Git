/**
 * The limits and process rules a place's law opens with, as the century's bodies left them
 * (owner, Dec 7, 2026: "No real figures in my game"; "It's all simulated by the game"): the
 * most one person may give a campaign, the income under which a family has the state's child
 * care and home energy help, how many terms a governor may serve, and the hours of public notice
 * a meeting needs. Each amount is a share the century's sessions voted
 * (`century-amounts.json`), in the world's own pay where it is money; whether a state limits
 * gifts or its governor's terms at all is the century's law on a policy question. None is a
 * published figure.
 */
import type { LawRowInput } from "./laws-starting";
import centuryAmounts from "./data/laws/century-amounts.json" with { type: "json" };

/** Whether a state limits gifts to campaigns at all: the century's law on barring former officials from lobbying. */
// stopgapId: SG-HIST-century-contribution-limit-question
const LIMITS_GIFTS =
  "us-policy-positions:government-operations.ban-lobbying-after-office";
/** Whether a state limits its governor's terms: the century's law on legislative term limits. */
// stopgapId: SG-HIST-century-executive-term-limit-question
const LIMITS_TERMS =
  "us-policy-positions:government-operations.legislative-term-limits";

interface ShapeParameter {
  readonly value: number;
}
const SHAPES = centuryAmounts as unknown as {
  contributionLimitByOffice: Readonly<
    Record<"stateSenate" | "stateHouse" | "local", ShapeParameter>
  >;
  executiveTermLimit: { terms: ShapeParameter };
};

/** The law series holding a state's limit for each office, beside the governor's share of it. */
const STATE_GIFT_SERIES = [
  ["state-contribution-limit-governor", 1],
  [
    "state-contribution-limit-state-senate",
    SHAPES.contributionLimitByOffice.stateSenate.value,
  ],
  [
    "state-contribution-limit-state-house",
    SHAPES.contributionLimitByOffice.stateHouse.value,
  ],
  [
    "state-contribution-limit-local",
    SHAPES.contributionLimitByOffice.local.value,
  ],
] as const;

type RowMaker = (
  series: string,
  value: number,
  unit: string,
  effectiveDate: string,
  records: readonly string[],
  terms?: Readonly<Record<string, unknown>>,
) => LawRowInput;

/** A policy question's law the century left at the place: its record and the year it took force. */
type QuestionLaw = (
  question: string,
) => { readonly id: string; readonly changedYear: number } | null;

/**
 * The limit and process rows of a place's opening law (`openingAmountRows` hands over the
 * century's amounts, their dates and records). The nation opens with its limit on a gift to a
 * federal campaign; a state with its gift limits where its law limits gifts, its child care and
 * energy help limits, its governor's term limit (none where its law sets none) and its meeting
 * notice hours.
 */
export function openingRuleRows(
  place: string,
  startedAt: string,
  hourlyEarnings: number,
  shareOf: (series: string) => number,
  since: (...series: string[]) => string,
  ids: (...series: string[]) => string[],
  row: RowMaker,
  questionLaw: QuestionLaw,
): readonly LawRowInput[] {
  const out: LawRowInput[] = [];
  const openingYear = Number(startedAt.slice(0, 4));
  /** A law's date, or a later amount's, never after the world's first day. */
  const dated = (
    at: string,
    law: { readonly changedYear: number } | null,
  ): string => {
    const year = Math.max(Number(at.slice(0, 4)), law?.changedYear ?? 0);
    const date = `${year}-01-01`;
    return date < startedAt ? date : startedAt;
  };
  // The most one person may give a campaign in one election, in the world's own dollars.
  const giftLimit = (share: number) =>
    Math.round((share * hourlyEarnings) / 100) * 100;
  const gift = shareOf("campaign-contribution-limit");
  if (place === "US") {
    const limit = giftLimit(gift);
    if (limit > 0)
      out.push(
        row(
          "federal-campaign-contribution-limit",
          limit,
          "USD/election",
          since("campaign-contribution-limit"),
          ids("campaign-contribution-limit"),
          { basis: "per election" },
        ),
      );
    return out;
  }
  const limitsGifts = questionLaw(LIMITS_GIFTS);
  if (limitsGifts && gift > 0) {
    // stopgapId: SG-LAWS-contribution-limit-shape
    for (const [series, share] of STATE_GIFT_SERIES) {
      const limit = giftLimit(gift * share);
      if (limit > 0)
        out.push(
          row(
            series,
            limit,
            "USD/election",
            dated(since("campaign-contribution-limit"), limitsGifts),
            [...ids("campaign-contribution-limit"), limitsGifts.id],
            { basis: "per election" },
          ),
        );
    }
  }
  // The child care limit is a family of three's monthly income, as the law reach reads it.
  const childCare = Math.round(
    shareOf("child-care-income-limit") * hourlyEarnings,
  );
  if (childCare > 0)
    out.push(
      row(
        "child-care-income-limit",
        childCare,
        "USD/month",
        since("child-care-income-limit"),
        ids("child-care-income-limit"),
        { familySize: 3 },
      ),
    );
  const energy = Math.round(shareOf("energy-assistance-income-limit"));
  if (energy > 0)
    out.push(
      row(
        "energy-assistance-income-limit",
        energy,
        "percent-of-poverty-line",
        since("energy-assistance-income-limit"),
        ids("energy-assistance-income-limit"),
      ),
    );
  const limitsTerms = questionLaw(LIMITS_TERMS);
  // stopgapId: SG-LAWS-executive-term-limit-shape
  out.push(
    row(
      "executive-term-limit",
      limitsTerms ? SHAPES.executiveTermLimit.terms.value : 0,
      "terms",
      dated(`${limitsTerms?.changedYear ?? openingYear}-01-01`, null),
      limitsTerms ? [limitsTerms.id] : [],
      { kind: limitsTerms ? "consecutive" : "none" },
    ),
  );
  const notice = Math.round(shareOf("meeting-notice-hours"));
  if (notice > 0)
    out.push(
      row(
        "meeting-notice-hours",
        notice,
        "hours",
        since("meeting-notice-hours"),
        ids("meeting-notice-hours"),
      ),
    );
  return out;
}
