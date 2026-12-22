import { coreAPI } from "../core2/state";
import type { CoreState } from "../core2/types";
import { casesOpenFor, handleCase } from "../core2/modules/offices";
import { residentPerson, residentsRuntime } from "../core2/residents-reads";
import { fullName } from "../english/said-as";

/**
 * A living resident's name from whichever record keeps them: their own, the
 * counted population's, or a relative's kept apart. Nothing for someone who
 * has died or gone; an id no record ever held is a fault. Reading it makes
 * nobody a full person.
 */
export function residentName(
  core: CoreState,
  personId: string,
): string | undefined {
  const person = core.people.get(personId);
  if (person) return person.alive ? fullName(person) : undefined;
  // Someone in the town's count can also be kept as somebody's relative; only
  // the count knows whether they are still alive and here.
  const counted = residentsRuntime(core)?.store.memberOf.has(personId);
  const kept = counted
    ? residentPerson(core, personId)
    : core.husks.get(personId);
  if (kept) return fullName(kept);
  if (!counted) throw new Error(`No record holds the resident ${personId}`);
  return undefined;
}

/**
 * The cases residents brought the player's office, soonest deadline first: who, what the
 * problem is (the record's own kind) and by when it needs an answer. The cases engine's
 * records; nothing here is stored. Someone who has died or gone isn't coming back about
 * theirs, so it is not listed.
 */
export function officeCases(core: CoreState, officialId: string) {
  if (!core.modules.has("core2-constituent-cases-v1")) return [];
  return casesOpenFor(coreAPI(core), officialId).flatMap((row) => {
    const name = residentName(core, row.personId);
    if (name === undefined) return [];
    return [
      {
        id: row.id,
        personId: row.personId,
        name,
        problem: row.problem,
        respondBy: row.respondBy,
      },
    ];
  });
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
