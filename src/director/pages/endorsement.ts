import { coreAPI } from "../../core2/state";
import type { CoreState } from "../../core2/types";
import { raceLive } from "../../core2/campaign-day";
import { endorsementsOf } from "../../core2/modules/campaigns";
import { contestOf, filingsInContest } from "../../core2/modules/elections";
import { seatsHeldBy } from "../../core2/modules/offices";
import type { PageMoment } from "./page-world";

// The day the director delivers a request can follow the day it was made.
// A later request reuses the endorsement row, so check its date as well.
export function pendingRequest({
  core,
  playerId,
  themId,
  at,
  byPhone,
  recordId,
  contestId,
}: PageMoment) {
  const voter = core.people.get(playerId);
  if (
    !recordId ||
    !contestId ||
    !themId ||
    themId === playerId ||
    playerId !== core.playerId ||
    !voter?.alive ||
    !voter.householdId ||
    byPhone ||
    at.roomId !== voter.householdId ||
    at.date !== core.date
  )
    return;
  const event = core.durableLog.get(recordId);
  const f = event?.facts;
  if (
    event?.kind !== "endorsement-asked" ||
    event.date > at.date ||
    f?.askedId !== playerId ||
    f.candidateId !== themId ||
    f.contestId !== contestId ||
    !event.personIds.includes(playerId) ||
    !event.personIds.includes(themId)
  )
    return;
  const api = coreAPI(core as CoreState);
  const contest = contestOf(api, contestId);
  if (
    contest?.family !== "stateLegislative" ||
    seatsHeldBy(api, playerId).length
  )
    return;
  const field = filingsInContest(api, contestId);
  const filing = field.find(
    (x) => x.id === f.filingId && x.personId === themId,
  );
  if (
    !filing ||
    !["petitioning", "on-ballot"].includes(filing.status) ||
    filing.filedOn > event.date ||
    !raceLive(api, filing) ||
    field.some(
      (x) =>
        x.personId === playerId && x.status !== "short" && raceLive(api, x),
    )
  )
    return;
  const request = endorsementsOf(api, filing.id).find(
    (x) => x.id === f.endorsementId,
  );
  if (
    request?.answer !== "asked" ||
    request.date !== event.date ||
    request.speakerId !== playerId ||
    request.askerId !== themId ||
    request.candidateId !== themId ||
    request.contestId !== contestId ||
    request.obligationId
  )
    return;
  const name = (id: string) => {
    const person = core.people.get(id);
    if (person?.alive && person.givenName && person.familyName)
      return person.givenName + " " + person.familyName;
  };
  const speaker = name(themId);
  if (!speaker) return;
  if (at.date <= contest.filingDeadline) return { speaker, open: true };
  // Until every petition is settled we cannot claim the field is complete.
  if (
    !contest.filingDeadline ||
    filing.status !== "on-ballot" ||
    field.some((x) => x.status === "petitioning")
  )
    return { speaker };
  const others = [
    ...new Set(
      field
        .filter((x) => x.status === "on-ballot" && x.personId !== themId)
        .map((x) => x.personId),
    ),
  ];
  const names = others.map(name);
  if (!names.every((s): s is string => !!s)) return { speaker };
  return {
    speaker,
    open: false,
    count: names.length,
    others:
      names.length === 1
        ? names[0]
        : names.length
          ? new Intl.ListFormat("en-US").format(names) + "."
          : undefined,
  };
}
