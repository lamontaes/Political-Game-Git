/** Party plans and accepted attendance read by the existing parties engine and Calendar. */
import { knownPeople } from "./closeness";
import { personLean } from "./campaign-views";
import { PLATFORM_QUESTIONS } from "./campaign-data";
import { PARTIES_MODULE_ID, partiesHere, partyTie } from "./elections-reads";
import { moduleCalendar } from "./module-calendar";
import type { ModuleRow } from "./module-data";
import { coreAPI } from "./state";
import { viewOn } from "./modules/views";
import { PARTY_MEETING_INVITED } from "./modules/parties";
import type { PartyRow } from "./modules/parties";
import type { CoreAPI, CoreState, PersonId } from "./types";
import { billOf } from "./modules/legislature";
import type { MeetingRow } from "./modules/office-day";

export interface PartyMeetingPlan {
  readonly id: string;
  readonly partyId: string;
  readonly date: string;
  readonly leaderId: PersonId;
  readonly topic: string;
  readonly desiredChange: "enact" | "repeal";
  readonly sourceRecordIds: readonly string[];
}

/** The same strongest recorded policy view the party's speech already uses. */
export function partyMeetingBusiness(api: CoreAPI, leaderId: PersonId) {
  const core = api.state as CoreState;
  const leader = core.people.get(leaderId);
  if (!leader?.alive) return undefined;
  const town = api.moduleState("core2-campaigns-v1").table("town").get("town");
  if (typeof town?.lean !== "number" || !Number.isFinite(town.lean))
    return undefined;
  const lean = personLean(core.people, leader, town.lean);
  return [...PLATFORM_QUESTIONS]
    .map((question) => ({
      question,
      want: viewOn(api, leaderId, question, lean),
    }))
    .filter((row) => row.want !== 0)
    .sort(
      (a, b) =>
        Math.abs(b.want) - Math.abs(a.want) ||
        a.question.localeCompare(b.question),
    )[0];
}

/** Called only by the parties writer when it books or updates its own meeting. */
export function recordPartyMeetingPlans(api: CoreAPI, date: string): void {
  const plans = api.moduleState(PARTIES_MODULE_ID).table("plans");
  for (const party of partiesHere(api)) {
    const id = `party-meeting-plan:${party.id}:${date}`;
    const topic = party.leaderId
      ? partyMeetingBusiness(api, party.leaderId as PersonId)
      : undefined;
    if (!party.leaderId || !topic) {
      plans.remove(id);
      continue;
    }
    plans.put({
      id,
      partyId: party.id,
      date,
      leaderId: party.leaderId as PersonId,
      topic: topic.question,
      desiredChange: topic.want > 0 ? "enact" : "repeal",
      sourceRecordIds: [party.id, party.leaderId],
    } satisfies PartyMeetingPlan as unknown as ModuleRow);
  }
}

export function partyMeetingPlan(
  api: CoreAPI,
  partyId: string,
  date: string,
): PartyMeetingPlan | undefined {
  return api
    .moduleState(PARTIES_MODULE_ID)
    .table("plans")
    .get(`party-meeting-plan:${partyId}:${date}`) as unknown as
    PartyMeetingPlan | undefined;
}

/** Membership is a reason; a nonmember guest must actually know the chair and share the party's side. */
export function hasPartyInvitationReason(
  api: CoreAPI,
  party: PartyRow,
  playerId: PersonId,
  ownLean: number,
): boolean {
  const core = api.state as CoreState;
  const chair = party.leaderId ? core.people.get(party.leaderId) : undefined;
  if (!chair?.alive || chair.id === playerId) return false;
  const tie = partyTie(api, playerId);
  if (tie?.partyId)
    return (
      tie.partyId === party.id &&
      core.memberships.has(`${playerId}:${party.organizationId}`)
    );
  return (
    party.side !== 0 &&
    party.side === Math.sign(ownLean) &&
    knownPeople(core, chair.id).has(playerId)
  );
}

export interface AcceptedPartyAttendance {
  readonly attendanceId: string;
  readonly invitationId: string;
  readonly scheduleKey: string;
  readonly date: string;
  readonly party: PartyRow;
  readonly plan: PartyMeetingPlan;
}

/** No guessed dates: a yes is visible only while its actual scheduled work and business survive. */
export function acceptedPartyAttendance(
  core: CoreState,
  personId: PersonId,
): readonly AcceptedPartyAttendance[] {
  if (
    core.playerId !== personId ||
    !core.people.get(personId)?.alive ||
    !core.modules.has(PARTIES_MODULE_ID)
  )
    return [];
  const api = coreAPI(core);
  const parties = new Map(partiesHere(api).map((party) => [party.id, party]));
  const out: AcceptedPartyAttendance[] = [];
  for (const row of api
    .moduleState(PARTIES_MODULE_ID)
    .table("playerAttends")
    .rows()) {
    if (
      row.personId !== personId ||
      row.answer !== "yes" ||
      typeof row.date !== "string" ||
      row.date < core.date ||
      typeof row.partyId !== "string"
    )
      continue;
    const party = parties.get(row.partyId);
    const plan = partyMeetingPlan(api, row.partyId, row.date);
    const scheduleKey = `party-meeting:${row.date}`;
    const work = moduleCalendar(core, PARTIES_MODULE_ID).get(scheduleKey);
    if (
      !party ||
      !plan ||
      !core.people.get(plan.leaderId)?.alive ||
      !work ||
      work.status !== "pending"
    )
      continue;
    const invitationId = `${PARTY_MEETING_INVITED}:${row.id}:${personId}`;
    const invitation = core.durableLog.get(invitationId);
    if (
      invitation?.kind !== PARTY_MEETING_INVITED ||
      invitation.facts?.askedId !== personId ||
      invitation.facts.partyId !== party.id ||
      invitation.facts.meetingDate !== row.date
    )
      throw new Error(
        "Accepted party attendance has no matching invitation record.",
      );
    out.push({
      attendanceId: row.id,
      invitationId,
      scheduleKey,
      date: row.date,
      party,
      plan,
    });
  }
  return out.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.party.id.localeCompare(b.party.id),
  );
}

/** The office-day owner uses this before offering attendance or registering a meeting stop. */
export function actionableMeetingAgenda(
  api: CoreAPI,
  meeting: Pick<MeetingRow, "agenda" | "takenUp">,
): readonly string[] {
  return meeting.agenda.filter(
    (id) =>
      !meeting.takenUp.includes(id) && billOf(api, id)?.status === "drafted",
  );
}

/** Human input uses the existing scene.reply handler, which remains the only attendance-answer writer. */
export function setPartyMeetingAttendance(
  api: CoreAPI,
  personId: PersonId,
  invitationId: string,
  attend: boolean,
  commandId: string,
): boolean {
  const core = api.state as CoreState;
  if (
    core.playerId !== personId ||
    !core.people.get(personId)?.alive ||
    !commandId
  )
    return false;
  const cause = core.durableLog.get(invitationId);
  if (
    cause?.kind !== PARTY_MEETING_INVITED ||
    cause.facts?.askedId !== personId
  )
    return false;
  const row = api
    .moduleState(PARTIES_MODULE_ID)
    .table("playerAttends")
    .get(String(cause.facts.inviteId));
  if (
    !row ||
    row.personId !== personId ||
    typeof row.date !== "string" ||
    row.date < core.date ||
    api.moduleCalendar(PARTIES_MODULE_ID).get(`party-meeting:${row.date}`)
      ?.status !== "pending"
  )
    return false;
  if (attend && !partyMeetingPlan(api, String(row.partyId), row.date))
    return false;
  const id = `scene-reply:events:${commandId}`;
  if (core.eventIds.has(id)) return false;
  api.emit({
    id,
    date: core.date,
    kind: "scene.reply",
    personIds: [...cause.personIds],
    placeId: core.people.get(personId)!.placeId,
    facts: {
      typeKey: "party-meeting-invite",
      causeId: cause.id,
      move: attend ? "agree" : "decline",
    },
    source: { tag: "SOURCED", citation: cause.id, asOf: core.date },
  });
  return true;
}

/** Admission hook for the existing ask list and writer-page eligibility. */
export function partyMeetingInvitationOpen(
  core: CoreState,
  personId: PersonId,
  invitationId: string,
): boolean {
  if (
    core.playerId !== personId ||
    !core.people.get(personId)?.alive ||
    !core.modules.has(PARTIES_MODULE_ID)
  )
    return false;
  const cause = core.durableLog.get(invitationId);
  if (
    cause?.kind !== PARTY_MEETING_INVITED ||
    cause.facts?.askedId !== personId
  )
    return false;
  const api = coreAPI(core);
  const row = api
    .moduleState(PARTIES_MODULE_ID)
    .table("playerAttends")
    .get(String(cause.facts.inviteId));
  if (
    !row ||
    row.personId !== personId ||
    row.answer !== "asked" ||
    typeof row.date !== "string" ||
    row.date < core.date
  )
    return false;
  const plan = partyMeetingPlan(api, String(row.partyId), row.date);
  return (
    !!plan &&
    cause.facts.chairId === plan.leaderId &&
    !!core.people.get(plan.leaderId)?.alive &&
    api.moduleCalendar(PARTIES_MODULE_ID).get(`party-meeting:${row.date}`)
      ?.status === "pending"
  );
}
