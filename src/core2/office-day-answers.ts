/**
 * The player's answer to a local duty that stopped them: do it now, or let it
 * pass, which leaves it to the character's own judgment on the spot. Either
 * way the act is the one the day's choices take, by the same engine.
 */
import type { ActOffer, CoreState, DecisionResult } from "./types";
import { chooseAct } from "./choice";
import { actHours } from "./act-hours";
import { availableActs, perform, refreshNeeds } from "./life";
import { coreAPI } from "./state";
import {
  answerDuty,
  dutiesWaiting,
  officeHost,
  prepareAct,
} from "./modules/office-day";
import { putOff, type Duty } from "./office-day-duties";

/** The person's own offer of the duty among what they could do now. */
function offersNow(core: CoreState, duty: Duty): readonly ActOffer[] {
  const api = coreAPI(core);
  const actor = core.people.get(duty.personId)!;
  refreshNeeds(core, api, actor);
  return availableActs(core, duty.personId);
}

const isDuty = (duty: Duty) => (offer: ActOffer) =>
  offer.definition.id === duty.kind && offer.targetId === duty.targetId;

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

/** The player does the duty now: it is theirs, with whatever they prepared for it. */
export function doDuty(
  core: CoreState,
  personId: string,
  dutyId: string,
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
    chosen: true,
  });
  carryOut(core, duty, offer, {
    actorId: personId,
    date: core.date,
    selected: offer,
    selectedReasons: [],
    reasonKey: `controlled:${duty.kind}:${duty.targetId}`,
  });
}

/** The player lets the duty pass: the character weighs it now against everything else they could do. */
export function letDutyPass(
  core: CoreState,
  personId: string,
  dutyId: string,
): void {
  const duty = waiting(core, personId, dutyId);
  answerDuty(coreAPI(core), duty);
  const offers = offersNow(core, duty);
  const own = offers.find(isDuty(duty));
  const decision = own && chooseAct(core, personId, offers);
  if (own && decision?.selected && isDuty(duty)(decision.selected))
    carryOut(core, duty, decision.selected, decision);
  else putOff(coreAPI(core), officeHost, duty);
}
