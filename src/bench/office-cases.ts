import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import { casesOpenFor, handleCase } from "../core2/modules/offices";
import { residentPerson } from "../core2/residents-reads";
import { fullName } from "../english/said-as";

/**
 * A resident's name from whichever record keeps them: their own, a relative's
 * kept apart, or the counted population's. Reading it makes nobody a full person.
 */
export function residentName(core: CoreState, personId: string): string {
  const kept =
    core.people.get(personId) ??
    core.husks.get(personId) ??
    residentPerson(core, personId);
  if (!kept) throw new Error(`No record holds the resident ${personId}`);
  return fullName(kept);
}

/**
 * The cases residents brought the player's office, soonest deadline first: who, what the
 * problem is (the record's own kind) and by when it needs an answer. The cases engine's
 * records; nothing here is stored.
 */
export function officeCases(core: CoreState, officialId: string) {
  if (!core.modules.has("core2-constituent-cases-v1")) return [];
  return casesOpenFor(coreAPI(core), officialId).map((row) => ({
    id: row.id,
    personId: row.personId,
    name: residentName(core, row.personId),
    problem: row.problem,
    respondBy: row.respondBy,
  }));
}

/** The player's decision on one of their own cases: the cases engine's `handleCase`. */
export function decideCase(
  core: CoreState,
  officialId: string,
  caseId: string,
  decision: "help" | "decline",
) {
  const api = coreAPI(core);
  const open = casesOpenFor(api, officialId).some((c) => c.id === caseId);
  if (!open) throw new Error("That is not one of your open cases.");
  const done = handleCase(api, caseId, decision);
  return { id: caseId, status: done?.status ?? null };
}
