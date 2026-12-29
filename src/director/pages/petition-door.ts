import { impressionOf } from "../../core2/modules/campaigns";
import {
  filingsOfPerson,
  petitionOf,
  petitionSigners,
} from "../../core2/modules/elections";
import { coreAPI } from "../../core2/state";
import { doorsKnocked } from "../doors";
import type { PageMoment } from "./page-world";

// Only the canvasser and the particular resident at a recorded petition
// door. The result belongs to the canvass. Reading it never adds a name.
export function petitionDoor({
  core,
  at,
  byPhone,
  playerId,
  themId,
  contestId,
  recordId,
}: PageMoment) {
  if (
    byPhone ||
    !at.outing ||
    !themId ||
    themId === playerId ||
    !contestId ||
    !recordId ||
    at.date !== core.date ||
    !core.people.get(playerId)?.alive ||
    !core.people.get(themId)?.alive
  )
    return;
  const api = coreAPI(core);
  if (impressionOf(api, themId, playerId)?.contestId !== contestId) return;
  const filing = filingsOfPerson(api, playerId).find(
    (f) => f.contestId === contestId && f.status === "petitioning",
  );
  if (!filing) return;
  const petition = petitionOf(api, filing.id);
  if (
    !petition ||
    petition.check ||
    petition.due < at.date ||
    petition.opened > at.date
  )
    return;
  const row = doorsKnocked(core, playerId).find(
    (r) => r.id === recordId && r.personIds[0] === themId,
  );
  if (
    row?.facts?.petition !== "true" ||
    !["true", "false"].includes(row.facts.signed!)
  )
    return;
  const signed = row.facts.signed === "true";
  if (
    signed &&
    !petitionSigners(api, filing.id).some(
      (s) => s.personId === themId && s.via === "door" && s.on === at.date,
    )
  )
    return;
  return { signed, filingId: filing.id, petitionId: petition.id };
}
