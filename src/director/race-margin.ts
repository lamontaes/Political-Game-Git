/**
 * The one margin function: how a race was decided, read from its result
 * record. The Journal says one's own race by it ("We won, but it was
 * close."), and a person bringing up a race they read about says only what it
 * allows ("won it fair" is never said of a landslide).
 */
import { coreAPI } from "../core2/state";
import { atLargeGroup, contestOf } from "../core2/modules/elections";
import { resultOf } from "../core2/modules/voting";
import { P } from "../core2/parameters";
import type { CoreState } from "../core2/types";
import type { RaceMargin } from "../english/journal-words";
import { DEFAULT_DIRECTOR_DATA } from "./ledger";

/** Read every seat behind an at-large result. A vacancy, unresolved
 * cutoff or pending recount cannot supply a last winning opponent. */
export function lastWinningPlace(core: Readonly<CoreState>, resultId: string) {
  const facts = core.durableLog.get(resultId)?.facts;
  const seats = Number(facts?.seats);
  if (!(seats > P.one) || !facts?.contestId) return null;
  const api = coreAPI(core as CoreState);
  const contest = contestOf(api, String(facts.contestId));
  if (!contest) return null;
  const group = atLargeGroup(api, contest);
  if (group.length !== seats) return null;
  const seen = new Set<string>();
  let last: { id: string; votes: number } | null = null;
  for (const seat of group) {
    const row = resultOf(api, seat.id);
    if (
      !row?.winnerId ||
      (row.recountId && !row.certifiedOn) ||
      seen.has(row.winnerId)
    )
      return null;
    seen.add(row.winnerId);
    const votes = row.totals[row.winnerCandidateId ?? row.winnerId];
    if (votes === undefined || !Number.isFinite(votes) || votes <= P.zero)
      return null;
    if (!last || votes < last.votes) last = { id: row.winnerId, votes };
  }
  return last;
}

/**
 * How a race was decided, from its result record's totals: "alone" when one
 * candidate stood, "close" or "wide" by a lead as a share of the votes cast,
 * and "middle" between them or when the totals are not on record, so no line
 * claims a margin the record does not show.
 *
 * With no person it is the winner's lead over the runner-up. With a person
 * who stood, it is that person's own gap: a winner's lead over the first who
 * missed the cut (in a race for several seats the other winners were seated
 * too, so a race with nobody who missed the cut has no rival), and a loser's
 * gap behind the last winning place.
 */
export function raceMargin(
  core: Readonly<CoreState>,
  resultId: string,
  personId?: string,
): RaceMargin {
  const facts = core.durableLog.get(resultId)?.facts;
  let totals: Record<string, number> = {};
  try {
    totals = JSON.parse(String(facts?.totals ?? "{}")) as Record<
      string,
      number
    >;
  } catch {
    totals = {};
  }
  const votes = Object.values(totals)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => b - a);
  if (votes.length === P.one) return "alone";
  const cast = votes.reduce((sum, count) => sum + count, P.zero);
  if (votes.length < P.two || !(cast > P.zero)) return "middle";
  let gap = votes[P.zero]! - votes[P.one]!;
  const multiple = Number(facts?.seats) > P.one;
  const cut = multiple ? lastWinningPlace(core, resultId) : null;
  if (multiple && !cut) return "middle";
  if (cut) {
    const next = votes[Number(facts?.seats)];
    if (next === undefined) return "alone";
    gap = cut.votes - next;
  }
  if (personId !== undefined && personId in totals) {
    let out: string[] = [];
    try {
      out = JSON.parse(String(facts?.outIds ?? "[]")) as string[];
    } catch {
      out = [];
    }
    const own = Number(totals[personId]);
    if (out.includes(personId)) gap = (cut?.votes ?? votes[P.zero]!) - own;
    else if (out.length)
      gap = own - Math.max(...out.map((id) => Number(totals[id] ?? P.zero)));
    else return "alone";
  }
  const lead = gap / cast;
  const { journalRaceCloseMargin, journalRaceWideMargin } =
    DEFAULT_DIRECTOR_DATA.parameters;
  if (lead <= journalRaceCloseMargin!.value) return "close";
  if (lead >= journalRaceWideMargin!.value) return "wide";
  return "middle";
}
