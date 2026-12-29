import { applyCoreEvent } from "../core2/state";
import type { CoreState } from "../core2/types";
import type { fileAtCounter } from "./filing";
import { counterFilingReplyId } from "../director/oath-recipient";

/** A handover has an actual recipient. Looking up the current clerk later cannot prove that. */
export function recordCounterReceipt(
  core: CoreState,
  playerId: string,
  clerk: string | undefined,
  result: ReturnType<typeof fileAtCounter>,
) {
  if (!clerk || clerk === playerId || result.status === "refused") return;
  const filing = result.filing;
  if (filing.personId !== playerId || filing.filedOn !== core.date) return;
  const id = counterFilingReplyId(filing.id);
  if (core.eventIds.has(id)) return;
  applyCoreEvent(core, {
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [playerId, clerk],
    placeId: core.people.get(playerId)!.placeId,
    facts: {
      filingId: filing.id,
      contestId: filing.contestId,
      filedWith: filing.filedWith,
      recipientId: clerk,
    },
    source: { tag: "SOURCED", citation: filing.id, asOf: core.date },
  });
}
