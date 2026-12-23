/**
 * The player's answer to a local duty that stopped them: do it now, or let it
 * pass, which means it doesn't happen. A budget is left to the staff instead,
 * who send one from the holder's own views.
 */
import type { ActOffer, CoreState, DecisionResult } from "./types";
import { actHours } from "./act-hours";
import { perform } from "./life";
import { coreAPI } from "./state";
import {
  answerDuty,
  dutiesWaiting,
  officeHost,
  prepareAct,
} from "./modules/office-day";
import { putOff, type Duty } from "./office-day-duties";
import type { Prepared } from "./office-day-acts";

function carryOut(
  core: CoreState,
  duty: Duty,
  offer: ActOffer,
  decision: DecisionResult,
): void {
  const api = coreAPI(core);
  perform(core, api, duty.personId, offer, decision, api.parameter("one"));
  api.updatePerson(duty.personId as Parameters<typeof api.updatePerson>[0], {
    lastActDate: core.date,
  });
}

/** The duty that stopped the player, by its id; it is an error to answer one that is not waiting. */
function waiting(core: CoreState, personId: string, dutyId: string): Duty {
  const duty = dutiesWaiting(coreAPI(core), personId).find(
    (row) => row.id === dutyId,
  );
  if (!duty) throw new Error("Nothing is waiting on you.");
  return duty;
}

/** The duty is done now, by whoever `by` says took it on. */
function doNow(
  core: CoreState,
  personId: string,
  dutyId: string,
  by: Pick<Prepared, "chosen" | "staff">,
): void {
  const api = coreAPI(core);
  const duty = waiting(core, personId, dutyId);
  answerDuty(api, duty);
  const definition = core.data.actions.find((row) => row.id === duty.kind)!;
  const offer: ActOffer = {
    definition,
    targetId: duty.targetId,
    availableHours: api.parameter(definition.effortParameter),
    effortHours: actHours(
      api,
      core.people.get(personId),
      definition,
      duty.targetId,
    ),
  };
  prepareAct(api, personId, duty.kind, {
    ...officeHost.prepared(api, personId, duty.kind),
    ...by,
  });
  carryOut(core, duty, offer, {
    actorId: personId,
    date: core.date,
    selected: offer,
    reasonKey: `controlled:${duty.kind}:${duty.targetId}`,
  });
}

/** The player does the duty now: it is theirs, with whatever they prepared for it. */
export function doDuty(
  core: CoreState,
  personId: string,
  dutyId: string,
): void {
  doNow(core, personId, dutyId, { chosen: true });
}

/** The player leaves the budget to their staff, who send one from the holder's own views. */
export function leaveToStaff(
  core: CoreState,
  personId: string,
  dutyId: string,
): void {
  doNow(core, personId, dutyId, { staff: true });
}

/** The player lets the duty pass: it doesn't happen, the record says it was let go by, and that settles it until its next round. */
export function letDutyPass(
  core: CoreState,
  personId: string,
  dutyId: string,
): void {
  const duty = waiting(core, personId, dutyId);
  answerDuty(coreAPI(core), duty);
  putOff(coreAPI(core), officeHost, duty, true);
}
