import { afterAll, describe, expect, it } from "vitest";
import { appendFileSync } from "node:fs";
import { drawPlace } from "../scripts/core2-year/place";
import { buildBenchWorld } from "../src/bench/world";
import { calendarItems } from "../src/bench/calendar";
import { setBookkeeping } from "../src/core2/bookkeeping";
import { gameStartDate } from "../src/core2/game-start";
import { applyCoreEvent, coreAPI } from "../src/core2/state";
import {
  joinParty,
  partiesHere,
  partyTie,
  PARTIES_MODULE_ID,
  PARTY_MEETING_INVITED,
} from "../src/core2/modules/parties";

const seed = "dec31-events-reproduction";
const place = drawPlace(seed, "accepted-party-calendar");
const bookkeeping = setBookkeeping(false);
afterAll(() => setBookkeeping(bookkeeping));

describe("events: accepted party meetings reach the player's actual Calendar", () => {
  it.each([1, 2])(
    "reproduction %i checks both registrations and every eligible invitation",
    (repetition) => {
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const playerId = core.playerId!;
      expect(
        calendarItems(core, playerId).filter(
          (item) => item.kind === "community-event",
        ).length,
        "actual town event bookings are visible on opening day",
      ).toBeGreaterThan(0);
      const parties = partiesHere(api).filter((party) =>
        /democratic|republican/i.test(party.name),
      );
      expect(parties.map((party) => party.side).sort()).toEqual([-1, 1]);
      const receipts = parties.map((party) => {
        joinParty(api, playerId, party.id);
        expect(partyTie(api, playerId)?.partyId).toBe(party.id);
        const invitation = [...core.durableLog.values()].find(
          (row) =>
            row.kind === PARTY_MEETING_INVITED &&
            row.facts?.askedId === playerId &&
            row.facts.partyId === party.id,
        );
        if (!party.leaderId) {
          // The starting records really have no organizer; an anonymous invitation is the defect, not a fixture to preserve.
          expect(
            invitation,
            `${party.name}: no invented inviter`,
          ).toBeUndefined();
          return {
            party: party.name,
            eligibility: "no-organizer",
            calendarVisible: false,
          };
        }
        expect(invitation, `${party.name}: recorded invitation`).toBeDefined();
        expect(invitation!.facts!.chairId).toBe(party.leaderId);
        applyCoreEvent(core, {
          id: `dec31-events-reply:${repetition}:${invitation!.id}`,
          date: core.date,
          kind: "scene.reply",
          personIds: [...invitation!.personIds],
          placeId: core.people.get(playerId)!.placeId,
          facts: {
            typeKey: "party-meeting-invite",
            causeId: invitation!.id,
            move: "agree",
          },
          source: {
            tag: "SOURCED",
            citation: "controlled events reproduction",
            asOf: core.date,
          },
        });
        const inviteId = String(invitation!.facts!.inviteId),
          date = String(invitation!.facts!.meetingDate);
        const answer = api
          .moduleState(PARTIES_MODULE_ID)
          .table("playerAttends")
          .get(inviteId);
        const work = api
          .moduleCalendar(PARTIES_MODULE_ID)
          .get(`party-meeting:${date}`);
        expect(answer?.answer).toBe("yes");
        expect(work?.status).toBe("pending");
        const visible = calendarItems(core, playerId).some(
          (item) =>
            item.date === date && item.recordIds.includes(invitation!.id),
        );
        return {
          party: party.name,
          eligibility: "invited",
          invitationId: invitation!.id,
          date,
          calendarVisible: visible,
        };
      });
      const accepted = receipts.filter((row) => row.eligibility === "invited");
      expect(accepted.length).toBeGreaterThan(0);
      const receipt = { repetition, place, receipts };
      if (process.env.DEC31_EVENTS_RECEIPTS)
        appendFileSync(
          process.env.DEC31_EVENTS_RECEIPTS,
          JSON.stringify(receipt) + "\n",
        );
      expect(
        accepted.every((row) => row.calendarVisible),
        JSON.stringify(receipt),
      ).toBe(true);
    },
    120_000,
  );
});
