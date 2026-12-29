import { h002 } from "../director/pages/h002";
import { orgPlace, workersAt } from "./scene";
import { speakerVoice } from "../director/speaker-voice";
import type { CoreState, PersonId } from "../core2/types";
import { pageWorld, type PageMoment } from "../director/pages/page-world";
import { relationFacts } from "../director/relation-facts";
import { isOnShift } from "../director/shift";
import { talkStart, talksWith, minutesSinceTalk } from "../director/talks";
// A shopper's ordinary tap belongs to the counter even when this person
// has no available exchange. The player's own workplace keeps its own talk.
export function shoppingAtCheckout(
  core: CoreState,
  playerId: PersonId,
  visit: { organizationId: string; date: string },
) {
  const { organizationId, date } = visit;
  if (
    date !== core.date ||
    core.organizations.get(organizationId)?.classification !==
      "enterprise:retail" ||
    orgPlace(core, organizationId) !== "grocery-store"
  )
    return false;
  const { full, counted } = workersAt(core, organizationId);
  return !full.includes(playerId) && !counted.includes(playerId);
}

// The venue supplies the current staffed checkout, not merely a retail address.
export function checkoutFacts(
  moment: PageMoment,
  visit?: {
    organizationId: string;
    date: string;
    presentIds: readonly PersonId[];
  },
) {
  const { core, playerId, themId, at, byPhone } = moment;
  if (
    !visit ||
    !themId ||
    themId === playerId ||
    byPhone ||
    at.outing ||
    at.meetingId ||
    !core.people.get(playerId)?.alive ||
    !visit.presentIds.includes(themId) ||
    !at.roomId ||
    at.roomId !== visit.organizationId ||
    !core.organizations.has(at.roomId) ||
    at.date !== core.date ||
    visit.date !== at.date ||
    !Number.isInteger(at.minuteOfDay)
  )
    return;
  if (!shoppingAtCheckout(core as CoreState, playerId, visit)) return;
  const person = core.people.get(themId);
  const job = person?.jobId && core.jobs.get(person.jobId);
  if (
    !person?.alive ||
    !job ||
    job.personId !== themId ||
    job.organizationId !== at.roomId ||
    job.occupationClassification !== "occupation:cashier" ||
    !isOnShift(core as CoreState, themId, at.minuteOfDay, at.roomId, job.id)
  )
    return;
  const previous = talksWith(core, playerId, themId);
  if (previous && minutesSinceTalk(previous, at) < 0) return;
  const voice = speakerVoice(core, themId);
  if (voice === undefined) return;
  const world = pageWorld(moment);
  return {
    voice,
    exchange: h002(world, voice, at.minuteOfDay),
    start: talkStart(core, playerId, themId, at),
    relationship: relationFacts(core, playerId, themId),
    previous,
    cameBack: world.fact("talk.came-back"),
    third: world.fact("talk.third-in-a-row"),
    metOnceOrTwice: world.fact("talk.met-once-or-twice"),
  };
}
