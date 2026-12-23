/**
 * The player's own campaign, written down as it happens: an entry in the
 * game's one history for each thing they did (`day.outing`) and one for each
 * person's answer when they asked (`day.answer`). The campaign page's log and
 * the calendar read these; nothing works them out afterward.
 *
 * An entry is private. It names only the person who filed, and on an answer
 * the person asked, so a no is never news. Why somebody said no stays in the
 * entry for the engines; the page doesn't read it out. Another candidate's
 * campaign writes none.
 */
import { campaignFor, type DonationWhy } from "./modules/campaigns";
import { historyOf, type HistoryEvent } from "./past-history";
import { playerClockFrontierV1 } from "./player-stops-v1";
import type { CoreAPI, CoreState, PersonId } from "./types";

export const OUTING_ENTRY = "day.outing";
export const ANSWER_ENTRY = "day.answer";

/** What a candidate can do that is written down. */
export type CampaignOuting =
  | "doors"
  | "calls"
  | "donor-evening"
  | "event"
  | "forum"
  | "volunteer-ask"
  | "endorsement-ask"
  | "ad"
  | "mail"
  | "poll"
  | "own-money"
  | "circulators";

/** One person's answer: what they were asked and what they said. */
export interface CampaignAnswer {
  readonly personId: string;
  readonly ask: "money" | "volunteer" | "endorse";
  readonly answer: "yes" | "no";
  /** What they gave, where they were asked for money and gave. */
  readonly givenMinor?: number;
  readonly why?: DonationWhy;
  /** The gift, volunteer or endorsement record a yes left. */
  readonly recordId?: string;
}

/** Writes down what the candidate just did, and each answer they were given, on the day it is. */
export function writeOuting(
  api: CoreAPI,
  filingId: string,
  act: CampaignOuting,
  counts: Readonly<Record<string, number | string>>,
  answers: readonly CampaignAnswer[] = [],
): string {
  const campaign = campaignFor(api, filingId);
  const candidateId = campaign.candidateId as PersonId;
  const { date, durableLog } = api.state;
  const placeId = api.state.people.get(candidateId)!.placeId;
  const at = playerClockFrontierV1(api.state as CoreState, candidateId);
  // The hour is kept where the clock is in this day; a day lived without the
  // player's clock has none.
  const minute: Record<string, string> =
    at?.date === date ? { minute: String(at.minuteOfDay) } : {};
  const source = {
    tag: "SOURCED" as const,
    citation: `Campaign ${campaign.id}`,
    asOf: date,
  };
  const day = `${OUTING_ENTRY}:${filingId}:${date}`;
  let turn = 1;
  while (durableLog.has(`${day}:${turn}`)) turn += 1;
  const outingId = `${day}:${turn}`;
  api.emit({
    id: outingId,
    date,
    kind: OUTING_ENTRY,
    personIds: [candidateId],
    placeId,
    source,
    facts: {
      act,
      filingId,
      ...minute,
      ...Object.fromEntries(
        Object.entries(counts).map(([key, value]) => [key, String(value)]),
      ),
    },
  });
  answers.forEach((row, index) =>
    api.emit({
      id: `${ANSWER_ENTRY}:${outingId}:${index + 1}`,
      date,
      kind: ANSWER_ENTRY,
      personIds: [candidateId, row.personId as PersonId],
      placeId,
      source,
      facts: {
        ask: row.ask,
        answer: row.answer,
        filingId,
        personId: row.personId,
        ...minute,
        ...(row.givenMinor ? { givenMinor: String(row.givenMinor) } : {}),
        ...(row.why ? { why: row.why } : {}),
        ...(row.recordId ? { recordId: row.recordId } : {}),
        causeId: outingId,
      },
    }),
  );
  return outingId;
}

/** One outing as the history holds it, with the answers given on it, in the order they came. */
export interface WrittenOuting {
  readonly id: string;
  readonly date: string;
  readonly minute: number | null;
  readonly facts: Readonly<Record<string, string>>;
  readonly answers: readonly {
    readonly id: string;
    readonly personId: string;
    readonly facts: Readonly<Record<string, string>>;
  }[];
}

/** What one race's candidate did, from the history: oldest first, in the order it was done. */
export function outingsOf(
  api: CoreAPI,
  filingId: string,
  person: string,
): readonly WrittenOuting[] {
  const mine = historyOf(
    api.state as CoreState,
    { person: person as PersonId },
    { kinds: [OUTING_ENTRY, ANSWER_ENTRY], from: "played" },
  ).filter((row) => row.facts?.filingId === filingId);
  const byOuting = new Map<string, HistoryEvent[]>();
  for (const row of mine)
    if (row.record === ANSWER_ENTRY) {
      const id = row.facts!.causeId!;
      byOuting.set(id, [...(byOuting.get(id) ?? []), row]);
    }
  return mine
    .filter((row) => row.record === OUTING_ENTRY)
    .map((row) => ({
      id: row.id,
      date: row.date,
      minute: row.facts?.minute === undefined ? null : Number(row.facts.minute),
      facts: row.facts!,
      answers: (byOuting.get(row.id) ?? []).map((answer) => ({
        id: answer.id,
        personId: answer.facts!.personId!,
        facts: answer.facts!,
      })),
    }));
}
