import { coreAPI } from "../../../core2/state";
import { raceLive } from "../../../core2/campaign-day";
import {
  campaignFor,
  causesFor,
  contestPositions,
} from "../../../core2/modules/campaigns";
import { contestOf, filingsOfPerson } from "../../../core2/modules/elections";
import { promisesOf } from "../../../core2/modules/record";
import type { PageMoment, ReaderGroup } from "../page-world";

// A direct hearing of this delivery. A public retelling, a prior speech or
// another campaign by the same candidate does not establish this reaction.
export function heardSpeech({
  core,
  at,
  byPhone,
  playerId,
  themId,
  contestId,
  recordId,
  subject,
}: PageMoment) {
  if (
    !at.outing ||
    byPhone ||
    at.date !== core.date ||
    !themId ||
    themId === playerId ||
    !recordId ||
    !contestId ||
    !subject ||
    !core.people.get(playerId)?.alive ||
    !core.people.get(themId)?.alive
  )
    return;
  const api = coreAPI(core);
  const heard = api.knows(themId, recordId);
  if (
    heard?.value !== "heard" ||
    heard.access !== "perceived" ||
    heard.learnedAt !== at.date
  )
    return;
  const promise = promisesOf(api, playerId).find(
    (row) => row.promise.id === recordId,
  )?.promise;
  if (
    !promise ||
    promise.date !== at.date ||
    promise.candidateId !== playerId ||
    promise.contestId !== contestId ||
    promise.stance.question !== subject ||
    recordId !==
      `promise:${playerId}:${at.date}:speech:${promise.venue}:${subject}`
  )
    return;
  const contest = contestOf(api, contestId);
  const filing = filingsOfPerson(api, playerId).find(
    (f) => f.contestId === contestId && raceLive(api, f),
  );
  if (!filing || !contest || !contestPositions(api, contest).includes(subject))
    return;
  const stand = campaignFor(api, filing.id).platform.find(
    (p) => p.question === subject,
  );
  if (stand?.position !== promise.stance.position) return;
  const cause = causesFor(api, themId, playerId).find(
    (c) =>
      c.id === heard.sourceId &&
      c.date === at.date &&
      c.act === "speech" &&
      c.actorId === playerId &&
      c.voterId === themId &&
      c.candidateId === playerId,
  );
  return cause && { cause, venue: promise.venue };
}

// The promise is a stance. It carries no transcript to quote.
export const speech: ReaderGroup = {
  facts: { "speech.kept": () => undefined },
  fills: { "speech.said": () => undefined },
};
