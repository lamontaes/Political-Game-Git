/**
 * When a state act with no date of its own takes effect: each state's
 * researched default rule (`data/research/laws/local-starting-law/state-effective-dates.json`,
 * from constitutions and codes) through the lifted `stateStatuteOperativeAt`,
 * counting from the session's end where the rule does: the limit the
 * place's law sets (`data/research/laws/state-session-calendars.json`,
 * sessionEnds), else the end of each session the world's legislature holds
 * that year (state-session-calendar), else the median of the places whose
 * law sets one, labeled as an estimate.
 */
import rules from "../../data/research/laws/local-starting-law/state-effective-dates.json" with { type: "json" };
import sessions from "../../data/research/laws/state-session-calendars.json" with { type: "json" };
import {
  knownSessionEnds,
  medianSessionEnd,
  stateStatuteOperativeAt,
  type SessionEndRow,
  type StatuteEffectiveRule,
} from "../rules/laws/effective-date";
import { sessionYear } from "./state-session-calendar";

const ruleByState = (
  rules as unknown as {
    places: Record<
      string,
      { gameRule?: StatuteEffectiveRule & { kind: string }; cite?: string }
    >;
  }
).places;
const sessionEnds = (
  sessions as unknown as {
    sessionEnds: Record<
      string,
      Omit<SessionEndRow, "estimated"> & { estimated?: string }
    >;
  }
).sessionEnds;
const sessionEndRows = Object.values(sessionEnds).map((row): SessionEndRow => ({
  ...row,
  estimated: !!row.estimated,
}));

/** The days the world's legislature adjourns its sessions in a year; none for a body that sits all year. */
function heldSessionEnds(stateKey: string, year: number): readonly string[] {
  const row = sessionYear(stateKey, year);
  if (!row?.meets) return [];
  return row.windows
    .map((window) => window.adjournAt)
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
}

const SUPPORTED = new Set([
  "days-after-enactment",
  "next-date",
  "next-of-dates",
  "date-in-year-else-days",
  "days-after-session-end",
  "next-year-date-by-passage",
  "january-after-days",
  "first-of-month-after",
]);

/**
 * The date an act enacted on `enactedAt` takes effect, and the rule's
 * citation; null where the rule can't say. `passedAt` is its final passage,
 * which decides the session it belongs to when it is signed later.
 */
export function stateActEffectiveDate(
  stateKey: string,
  enactedAt: string,
  passedAt: string = enactedAt,
): { readonly date: string; readonly cite: string } | null {
  const row = ruleByState[stateKey];
  const rule = row?.gameRule;
  if (!rule || !SUPPORTED.has(rule.kind)) return null;
  const end = sessionEnds[stateKey];
  let estimate: string | undefined;
  const date = stateStatuteOperativeAt(rule, enactedAt, {
    sessionEnds: (year) => {
      if (!end) return [];
      const known = knownSessionEnds(
        { ...end, estimated: !!end.estimated },
        year,
      );
      if (known) return known;
      // The law sets no day: the session ends when the world's legislature
      // adjourns it.
      const held = heldSessionEnds(stateKey, year);
      if (held.length) return held;
      estimate = end.estimated;
      return medianSessionEnd(sessionEndRows, year);
    },
    finalPassageAt: () => passedAt,
  });
  const cite = row.cite ?? "state effective-date rule";
  return date
    ? {
        date,
        cite:
          rule.kind === "days-after-session-end" && estimate
            ? `${cite}; session end ${estimate}`
            : cite,
      }
    : null;
}
