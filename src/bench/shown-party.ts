import { partyOf } from "../core2/candidate-pool";
import type { coreAPI } from "../core2/state";
import type { PersonId } from "../core2/types";

/**
 * The party a page shows beside an officeholder: the person's own, as the game
 * files them (their tie, else their record's label), so Government, Parties and
 * Elections name the same one. A seat held with no party label stays without one.
 */
export function shownParty(
  api: ReturnType<typeof coreAPI>,
  holder: { readonly personId: string | null; readonly party?: string | null },
): string | null {
  if (!holder.party) return null;
  // A term with no person of its own has only the label it was held under.
  return holder.personId
    ? partyOf(api, holder.personId as PersonId)
    : holder.party;
}
