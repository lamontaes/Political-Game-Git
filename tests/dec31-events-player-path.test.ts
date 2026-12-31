import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { drawPlace } from "../scripts/core2-year/place";
import { buildBenchWorld } from "../src/bench/world";
import { calendarWeek } from "../src/bench/calendar-week";
import { townSeats } from "../src/core2/modules/offices";
import { COMMUNITY_EVENTS_MODULE_ID } from "../src/core2/modules/community-events";
import { joinPartyAs } from "../src/bench/government";
import { setBookkeeping } from "../src/core2/bookkeeping";
import { gameStartDate } from "../src/core2/game-start";
import { applyCoreEvent, coreAPI } from "../src/core2/state";
import {
  acceptedPartyAttendance,
  actionableMeetingAgenda,
  hasPartyInvitationReason,
  setPartyMeetingAttendance,
  partyMeetingInvitationOpen,
} from "../src/core2/events-attendance-records";
import {
  PARTIES_MODULE_ID,
  PARTY_MEETING_INVITED,
  partiesHere,
  partyTie,
} from "../src/core2/modules/parties";
import type { CoreState, LogRecord } from "../src/core2/types";

const place = drawPlace("dec31-events-reproduction", "accepted-party-calendar");
const bookkeeping = setBookkeeping(false);
afterAll(() => setBookkeeping(bookkeeping));
let core: CoreState;
beforeAll(() => {
  core = buildBenchWorld(place.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: place.key,
  }).core;
}, 120_000);
function answer(invitation: LogRecord, move: string, suffix: string) {
  applyCoreEvent(core, {
    id: `dec31-events-player-reply:${suffix}:${invitation.id}`,
    date: core.date,
    kind: "scene.reply",
    personIds: [...invitation.personIds],
    placeId: core.people.get(core.playerId!)!.placeId,
    facts: { typeKey: "party-meeting-invite", causeId: invitation.id, move },
    source: {
      tag: "SOURCED",
      citation: "controlled events player-path check",
      asOf: core.date,
    },
  });
}

describe("events: actual membership/reply records and the production week reader", () => {
  it("handles both registrations without inventing an organizer and projects eligible business", () => {
    const api = coreAPI(core);
    const parties = partiesHere(api).filter((party) =>
      /democratic|republican/i.test(party.name),
    );
    expect(parties.map((party) => party.side).sort()).toEqual([-1, 1]);
    let accepted = 0;
    for (const party of parties) {
      joinPartyAs(core, core.playerId!, party.id);
      expect(partyTie(api, core.playerId!)?.partyId).toBe(party.id);
      const invitation = [...core.durableLog.values()].find(
        (row) =>
          row.kind === PARTY_MEETING_INVITED &&
          row.facts?.partyId === party.id &&
          row.facts.askedId === core.playerId,
      );
      if (!party.leaderId) {
        expect(invitation).toBeUndefined();
        continue;
      }
      expect(invitation).toBeDefined();
      expect(invitation!.facts!.chairId).toBe(party.leaderId);
      expect(invitation!.facts!.invitationReason).toBe("member");
      answer(invitation!, "agree", "accept");
      const received = acceptedPartyAttendance(core, core.playerId!).find(
        (row) => row.party.id === party.id,
      )!;
      expect(received.plan.topic.length).toBeGreaterThan(0);
      const item = calendarWeek(core, core.playerId!).items.find((row) =>
        row.recordIds.includes(invitation!.id),
      )!;
      expect(item.date).toBe(invitation!.facts!.meetingDate);
      expect(item.kind).toBe("party-meeting");
      expect(
        item.people.some((person) => person.cardId === party.leaderId),
      ).toBe(true);
      expect(item.name).toBe(party.name);
      expect(item.recordIds).toContain(received.scheduleKey);
      accepted++;
    }
    expect(accepted).toBeGreaterThan(0);
  });

  it("is read-only and a declined invitation leaves the actual Calendar", () => {
    const rows = acceptedPartyAttendance(core, core.playerId!);
    expect(rows.length).toBeGreaterThan(0);
    const invitation = core.durableLog.get(rows[0]!.invitationId)!;
    const table = coreAPI(core)
      .moduleState(PARTIES_MODULE_ID)
      .table("playerAttends");
    const before = JSON.stringify(table.rows());
    calendarWeek(core, core.playerId!);
    expect(JSON.stringify(table.rows())).toBe(before);
    expect(
      setPartyMeetingAttendance(
        coreAPI(core),
        core.playerId!,
        invitation.id,
        false,
        "cancel-from-calendar",
      ),
    ).toBe(true);
    expect(
      calendarWeek(core, core.playerId!).items.some((row) =>
        row.recordIds.includes(invitation.id),
      ),
    ).toBe(false);
  });

  it("drops cancelled scheduled work and refuses a late reply without rewriting the old yes", () => {
    const prior = [...core.durableLog.values()].find(
      (record) =>
        record.kind === PARTY_MEETING_INVITED &&
        record.facts?.askedId === core.playerId,
    )!;
    expect(
      setPartyMeetingAttendance(
        coreAPI(core),
        core.playerId!,
        prior.id,
        true,
        "reaccept-before-work-cancel",
      ),
    ).toBe(true);
    const row = acceptedPartyAttendance(core, core.playerId!)[0]!;
    expect(row).toBeDefined();
    expect(
      coreAPI(core).moduleCalendar(PARTIES_MODULE_ID).cancel(row.scheduleKey),
    ).toBe(true);
    expect(acceptedPartyAttendance(core, core.playerId!)).toHaveLength(0);
    expect(partyMeetingInvitationOpen(core, core.playerId!, prior.id)).toBe(
      false,
    );
    expect(
      setPartyMeetingAttendance(
        coreAPI(core),
        core.playerId!,
        prior.id,
        false,
        "cancel-after-closed",
      ),
    ).toBe(false);
    answer(prior, "decline", "closed-reply");
    expect(
      coreAPI(core)
        .moduleState(PARTIES_MODULE_ID)
        .table("playerAttends")
        .get(row.attendanceId)?.answer,
    ).toBe("yes");
  });

  it("requires a real named chair", () => {
    const api = coreAPI(core),
      party = partiesHere(api)[0]!;
    expect(
      hasPartyInvitationReason(
        api,
        { ...party, leaderId: null },
        core.playerId!,
        party.side,
      ),
    ).toBe(false);
  });

  it("has no actionable agenda for an empty room or an absent bill", () => {
    const api = coreAPI(core);
    expect(actionableMeetingAgenda(api, { agenda: [], takenUp: [] })).toEqual(
      [],
    );
    expect(
      actionableMeetingAgenda(api, {
        agenda: ["dec31-events-missing-bill"],
        takenUp: [],
      }),
    ).toEqual([]);
  });
  it("reads actual scheduled public events and removes a cancelled booking without changing office counts", () => {
    const api = coreAPI(core);
    const before = townSeats(api).length;
    const rows = calendarWeek(core, core.playerId!).items.filter(
      (item) => item.kind === "community-event",
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const work = api
        .moduleCalendar(COMMUNITY_EVENTS_MODULE_ID)
        .get(row.recordIds[0]!);
      expect(work?.status).toBe("pending");
      expect(work?.date).toBe(row.date);
    }
    const key = rows[0]!.recordIds[0]!;
    expect(api.moduleCalendar(COMMUNITY_EVENTS_MODULE_ID).cancel(key)).toBe(
      true,
    );
    expect(
      calendarWeek(core, core.playerId!).items.some((item) =>
        item.recordIds.includes(key),
      ),
    ).toBe(false);
    expect(townSeats(api).length).toBe(before);
  });
});
