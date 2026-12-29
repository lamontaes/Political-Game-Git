import { inaugural } from "../inaugural-record";
import { ownerOfBusiness } from "../../../core2/business-reads";
import { hasApplied, positionOf } from "../../../core2/jobs-reads";
import { openingsAt } from "../../../core2/modules/jobs";
import { jobTitleSaid } from "../../../core2/person-work";
import { fullName } from "../../../english/said-as";

import { schoolsAttended, sharedHistory } from "../../../core2/past";
import { coreAPI } from "../../../core2/state";
import type { CoreState } from "../../../core2/types";
import { workSpansOnDateV1 } from "../../../core2/work-spans-v1";
import { isOnShift } from "../../shift";
import { speakerVoice } from "../../speaker-voice";
import { sharedHoursBetween } from "../../../core2/closeness";
import { relationFacts } from "../../relation-facts";
import { jobSpeaker, talksWith } from "../../talks";
import type { PageMoment, ReaderGroup } from "../page-world";

/** A001 TWO and THREE require the person in charge. An offer messenger
 * or a coworker with seniority is not evidence that they run the business. */
function listing({
  core,
  at,
  byPhone,
  themId,
  playerId,
  recordId,
}: PageMoment) {
  if (
    !recordId ||
    !themId ||
    !at.roomId ||
    at.outing ||
    at.meetingId ||
    byPhone ||
    at.date !== core.date ||
    core.playerId !== playerId ||
    themId === playerId ||
    !core.people.get(themId)?.alive ||
    // Somebody with a job isn't the one the page has asking.
    core.people.get(playerId)?.jobId
  )
    return;
  const api = coreAPI(core as CoreState);
  const row = positionOf(api, recordId);
  if (
    !row ||
    row.status !== "open" ||
    row.filledBy ||
    row.offeredTo ||
    row.offerId ||
    row.openedAt > at.date ||
    row.placeId !== core.people.get(playerId)?.placeId ||
    row.organizationId !== at.roomId ||
    ownerOfBusiness(api, at.roomId) !== themId ||
    !isOnShift(core as CoreState, themId, at.minuteOfDay, at.roomId) ||
    talksWith(core, playerId, themId)
  )
    return;
  // A001 requires the pay to distinguish two otherwise identical listings.
  // Don't say an ambiguous title before the page can give that distinction.
  if (
    openingsAt(api, at.roomId).some(
      (other) =>
        other.id !== row.id &&
        other.title === row.title &&
        other.hourlyMinor !== row.hourlyMinor,
    )
  )
    return;
  return {
    title: jobTitleSaid(core as CoreState, row),
    applied: hasApplied(api, row.id),
  };
}

/** A002 FIVE. Only the first scheduled span on the start date of a new
 * hire. The caller supplies the actual shift room and the person tapped.
 * A school in common belongs to the earlier parts, even in different years. */
function firstTogether(
  { core, at, playerId, themId, recordId, byPhone }: PageMoment,
  returning = false,
) {
  if (
    !themId ||
    !recordId ||
    !at.roomId ||
    themId === playerId ||
    byPhone ||
    at.meetingId ||
    at.outing ||
    at.date !== core.date
  )
    return false;
  const job = core.jobs.get(recordId);
  if (
    !job ||
    job.endsAt ||
    job.personId !== playerId ||
    job.organizationId !== at.roomId ||
    core.people.get(playerId)?.jobId !== job.id ||
    (!returning && ownerOfBusiness(coreAPI(core as CoreState), job.organizationId) === themId) ||
    !core.people.get(themId)?.alive ||
    (!returning && talksWith(core, playerId, themId))
  )
    return false;
  if (
    !isOnShift(core as CoreState, themId, at.minuteOfDay, at.roomId) ||
    !isOnShift(core as CoreState, playerId, at.minuteOfDay, at.roomId)
  )
    return false;
  const owner = workSpansOnDateV1(coreAPI(core as CoreState), {
    controlledPersonId: playerId,
    date: at.date,
  }).owners.find((o) => o.job.id === job.id);
  if (!owner) return false;
  const { commitment, spans } = owner;
  if (
    (commitment.heldSince ?? commitment.startsAt) !== at.date ||
    commitment.startsAt <= core.startedAt ||
    !spans.some(
      (s) =>
        s.originDate === at.date &&
        s.startMinute <= at.minuteOfDay &&
        at.minuteOfDay < s.endMinute,
    ) ||
    spans.some((s) => s.endMinute <= at.minuteOfDay)
  )
    return false;
  if (returning) {
    const row = talksWith(core, playerId, themId);
    return (
      !!row?.workReply?.startsWith("A001:") &&
      !!row.workRecord &&
      job.id === `job:${row.workRecord}:${playerId}` &&
      ownerOfBusiness(coreAPI(core as CoreState), job.organizationId) === themId
    );
  }
  if (
    sharedHistory(core, playerId, themId).some(
      (row) => row.kind === "schoolmate",
    )
  )
    return false;
  const schools = new Set(
    schoolsAttended(core, playerId).map((row) => row.schoolId),
  );
  return !schoolsAttended(core, themId).some((row) =>
    schools.has(row.schoolId),
  );
}
export const jobs: ReaderGroup = {
  facts: {
    "jobs.down-since-term": (moment) =>
      inaugural(moment).facts["jobs.down-since-term"],
    "jobs.up-since-term": (moment) =>
      inaugural(moment).facts["jobs.up-since-term"],

    "jobs.ask-owner": (moment) => {
      const row = listing(moment);
      return row && !row.applied;
    },
    "jobs.awaiting-owner": (moment) => listing(moment)?.applied,
    "jobs.new-coworker": firstTogether,
    // Hiring introduces the whole staff in the records before the first
    // shift. Only this hire's own introduction can stand in for a stranger.
    "jobs.first-introduction": ({ core, playerId, themId, recordId }) => {
      if (!themId || !recordId) return false;
      const tie = relationFacts(core, playerId, themId);
      if (!tie.acquainted) return true;
      if (tie.kin || tie.partners || sharedHoursBetween(core, playerId, themId))
        return false;
      const met = core.knowledgeByPerson
        .get(playerId)
        ?.get(`person:${themId}:met`);
      const other = core.knowledgeByPerson
        .get(themId)
        ?.get(`person:${playerId}:met`);
      return (
        !!met &&
        met.sourceId === `job-change:${met.learnedAt}:${recordId}:hire` &&
        other?.sourceId === met.sourceId
      );
    },
    "jobs.greets-first": ({ core, playerId, themId, recordId }) => {
      if (!themId || !recordId) return;
      const prior = jobSpeaker(core, playerId, recordId, "A002:218");
      return speakerVoice(core, themId) === 7 && (!prior || prior === themId);
    },
    "jobs.met-owner": (moment) => firstTogether(moment, true),
  },
  fills: {
    "jobs.listed-role": (moment) => listing(moment)?.title,
    "jobs.applicant-name": ({ core, playerId }) => {
      const p = core.people.get(playerId);
      return p ? fullName(p) : undefined;
    },
    "jobs.new-hire-name": ({ core, playerId }) =>
      core.people.get(playerId)?.givenName,
    "jobs.coworker-name": ({ core, themId }) =>
      themId ? core.people.get(themId)?.givenName : undefined,
  },
};
