/**
 * A donor meeting (campaign-like-real-races, phase A; owner, Oct 29: "donor
 * meetings... it's not just door knocking, it's raising money"): a house
 * party at the candidate's warmest backer's home, where the candidate meets
 * the room, speaks, and, only when they choose to, asks each person there
 * for money through the engine's own ask. Run as a campaign day choice in a random place drawn
 * from all 56.
 */
import { describe, expect, it } from "vitest";
import { buildPopulation } from "../../../src/core2/population";
import { createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { setJournalTrace } from "../../../src/core2/journal-state";
import type { CoreState } from "../../../src/core2/types";
import { openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  ELECTIONS_MODULE_ID,
  fileCandidacy,
  openContests,
  openElections,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGN_MONEY_KINDS,
  askDonorRoom,
  campaignFor,
  contributionLimit,
  donorMeetingFor,
  donorMeetingInvitees,
  donorMeetingToday,
  enterDonorRoom,
  donorReason,
  giftOf,
  openCampaigns,
  recordDonorMeetingStep,
} from "../../../src/core2/modules/campaigns";
import { openParties } from "../../../src/core2/modules/parties";
import { openPress } from "../../../src/core2/modules/press";
import { viewsModule } from "../../../src/core2/modules/views";
import {
  PLATFORM_QUESTIONS,
  campaignParameter,
} from "../../../src/core2/campaign-data";
import {
  campaignDayChoices,
  takeCampaignDayChoice,
} from "../../../src/core2/campaign-day";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";
import { openRecord } from "../../support/open-modules";

const START = "2026-01-05";
/**
 * The place the test is pinned to (pinned-tests): a village whose board seat
 * is open for filing on START, so there is a contest to file for and a room
 * of people to ask.
 */
const PLACE = {
  key: "5082375",
  name: "West Rutland",
  state: "US-VT",
  seed: "bab0439bc0a3ea68b20fdb66b5bdc16d1954c78c40a8a6985742879912ec3f88",
} as const;
/** The contest the candidate files for: open for filing on START. */
const CONTEST_ID = "contest:seat:gus2025:176640:board:0:2026-03-03";

/** The candidate: the town's richest resident old enough to file at the pinned place and seed. */
const CANDIDATE_ID = "person_0537a03fd3846776";
/** Shifts of doors a candidate walks first, so the town has heard of them. */
const SHIFTS = 4;

function world() {
  const place = PLACE;
  const core = createLifeCore(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: START,
      minimumPeople: 300,
    }),
    { modules: [viewsModule] },
  ) as CoreState;
  openLaws(core);
  openOffices(core, place.seed, core.date);
  openElections(core);
  openCampaigns(core);
  openParties(core);
  openRecord(core);
  openPress(core);
  const api = coreAPI(core);
  const town = (
    api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("town")
      .get("town") as unknown as { townPlaceId: string }
  ).townPlaceId;
  const where = `${place.name}, ${place.state} (${place.key}), place seed ${place.seed}`;
  // Residents of the town old enough to file for something, richest first.
  const residents = townResidentsByCash(core, coreAPI(core)).filter(
    (p) =>
      p.alive &&
      p.placeId === town &&
      Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
  );
  return { core, api, residents, where };
}

interface CampaignPayment {
  readonly kind: string;
  readonly id: string;
  readonly postings: readonly {
    readonly accountId: string;
    readonly deltaMinor: number;
  }[];
}

/** The campaign payments the journal posts while `act` runs: each one's source and postings. */
function campaignPayments<T>(act: () => T): [T, CampaignPayment[]] {
  const payments: CampaignPayment[] = [];
  setJournalTrace((input) => {
    if (CAMPAIGN_MONEY_KINDS.includes(input.sourceRef.kind))
      payments.push({ ...input.sourceRef, postings: input.postings });
  });
  try {
    return [act(), payments];
  } finally {
    setJournalTrace(null);
  }
}

function file(
  core: CoreState,
  api: ReturnType<typeof coreAPI>,
  personId: string,
  where: string,
): FilingRow {
  core.playerId = personId;
  const contest = openContests(api).find((c) => c.id === CONTEST_ID);
  if (!contest)
    throw new Error(
      `no contest open for filing at ${PLACE.name}, ${PLACE.state} on ${START}: ${CONTEST_ID} (open: ${openContests(
        api,
      )
        .map((c) => c.id)
        .join(", ")}): ${where}`,
    );
  const filed = fileCandidacy(api, {
    personId,
    contestId: contest.id,
    platform: [`${PLATFORM_QUESTIONS[0]}=1`],
  });
  if (
    filed.status === "refused" ||
    !["petitioning", "on-ballot"].includes(filed.filing.status ?? "")
  )
    throw new Error(
      `${personId} could not file for ${CONTEST_ID} on ${START} (${filed.status}): ${where}`,
    );
  return filed.filing;
}

describe("a donor meeting", () => {
  it("asks the host's room for money only when told to, and names every gift", () => {
    const { core, api, residents, where } = world();
    {
      const candidate = residents.find((p) => p.id === CANDIDATE_ID);
      if (!candidate)
        throw new Error(`${CANDIDATE_ID} is not a resident: ${where}`);
      const filing = file(core, api, candidate.id, where);
      const id = filing.id;
      for (let shift = 0; shift < SHIFTS; shift += 1)
        takeCampaignDayChoice(api, id, "canvass");
      // The candidate's circle (family, the people they know, anyone they
      // keep a relationship with) is the host's pool. The player deals with
      // them, so their weighed decisions are kept (`initialFocusPeople` puts
      // a player's family and acquaintances in focus; the candidate was made
      // the player after the world was built).
      const circle = new Set([
        ...candidate.familyIds,
        ...candidate.knownIds,
        ...[...(core.relationshipsByPerson.get(candidate.id) ?? [])].map(
          (rel) => {
            const row = core.relationships.get(rel)!;
            return row.actorId === candidate.id ? row.otherId : row.actorId;
          },
        ),
      ]);
      for (const personId of circle) core.focusPersonIds.add(personId);
      // Reading the day's choices (the Campaigns screen reads them on every
      // load) asks nobody: two reads keep no new record, not even a weighed
      // decision for a possible host in the player's circle.
      const logBefore = new Set(core.durableLog.keys());
      campaignDayChoices(api, id);
      const offered = campaignDayChoices(api, id).find(
        (c) => c.kind === "donor-meeting",
      );
      expect(
        [...core.durableLog.keys()].filter((key) => !logBefore.has(key)),
        `records kept by reading the day's choices: ${where}`,
      ).toEqual([]);
      if (offered?.kind !== "donor-meeting")
        throw new Error(`no donor-meeting choice: ${where}`);
      if (!offered.available)
        throw new Error(`no host for ${candidate.id}: ${where}`);
      const hostId = offered.facts.hostId!;
      // The host comes from the candidate's own circle.
      expect(circle.has(hostId), `host ${hostId} known: ${where}`).toBe(true);
      const invited = new Set(
        donorMeetingInvitees(api, campaignFor(api, id), hostId),
      );
      const before = campaignFor(api, id);

      const keptBefore = new Set(core.durableLog.keys());
      const known = new Set(candidate.knownIds);
      const [day, early] = campaignPayments(() =>
        takeCampaignDayChoice(api, id, "donor-meeting"),
      );
      const meeting = day.donorMeeting;
      expect(meeting, where).not.toBeNull();
      expect(meeting!.hostId, where).toBe(hostId);
      // The host's own yes is the one decision on record for lending their
      // home, kept because the host is someone the player deals with.
      expect(core.focusPersonIds.has(hostId), where).toBe(true);
      expect(
        [...core.durableLog.values()]
          .filter(
            (r) =>
              !keptBefore.has(r.id) &&
              r.kind === "person.weighed" &&
              r.actorId === hostId &&
              r.reasonKey === "campaigns.volunteer",
          )
          .map((r) => r.actionId),
        `host ${hostId} weighed once: ${where}`,
      ).toEqual(["campaigns.volunteer:yes"]);
      // The room: the host and the guests who came, each one invited.
      for (const guest of meeting!.guestIds)
        expect(invited.has(guest), `guest ${guest} invited: ${where}`).toBe(
          true,
        );
      // Opening the evening asks nobody, moves no money and meets nobody.
      expect(early, where).toEqual([]);
      expect(day.answers, where).toEqual([]);
      expect(day.raisedMinor, where).toBe(0);
      expect(campaignFor(api, id).raisedMinor, where).toBe(before.raisedMinor);
      expect(new Set(candidate.knownIds), where).toEqual(known);
      expect(core.durableLog.get(meeting!.id), where).toBeUndefined();

      // Everyone hears the line; only whoever spoke is met.
      const present = [hostId, ...meeting!.guestIds];
      const strangers = meeting!.guestIds.filter((g) => !known.has(g));
      const [spoken, silent] = strangers;
      if (!spoken || !silent)
        throw new Error(`fewer than two strangers came: ${where}`);
      recordDonorMeetingStep(api, meeting!.id, {
        choiceId: "test-step",
        heardIds: present,
        spokeIds: [spoken],
      });
      expect(candidate.knownIds.has(spoken), where).toBe(true);
      expect(candidate.knownIds.has(silent), where).toBe(false);
      expect(() =>
        recordDonorMeetingStep(api, meeting!.id, {
          choiceId: "test-step",
          heardIds: [candidate.id],
          spokeIds: [],
        }),
      ).toThrow();

      // Saying something moves nobody: the candidate goes into the room, and
      // today's meeting is found again after they have been away.
      expect(donorMeetingToday(api, candidate.id)?.step, where).toBe("kitchen");
      expect(enterDonorRoom(api, meeting!.id).step, where).toBe("room");
      // Asking the room asks each person once, the host first, and only once.
      const [asked, payments] = campaignPayments(() =>
        askDonorRoom(api, meeting!.id),
      );
      expect(
        asked.answers.map((a) => a.personId),
        where,
      ).toEqual(present);
      expect(() => askDonorRoom(api, meeting!.id)).toThrow();
      expect(donorMeetingFor(api, meeting!.id).gifts, where).toEqual(
        asked.answers
          .filter((a) => a.givenMinor > 0)
          .map(({ personId, givenMinor }) => ({ personId, givenMinor })),
      );
      // No venue is paid.
      const after = campaignFor(api, id);
      expect(after.spentMinor, where).toBe(before.spentMinor);
      expect(after.raisedMinor - before.raisedMinor, where).toBe(
        asked.raisedMinor,
      );
      expect(after.donorMeetingHostIds, where).toContain(hostId);

      // Every giver is a named gift row, within the legal limit, on the
      // journal and in the public record.
      const limit = contributionLimit(api, filing.contestId).minor;
      const givers = asked.answers.filter((a) => a.givenMinor > 0);
      // Everyone who kept their money did so for a reason their own records
      // hold: no reason to back the candidate, or no cash past their cushion.
      const cushionDays = campaignParameter("caseCushionMonths") * 30;
      for (const answer of asked.answers) {
        expect(answer.why === "gave", where).toBe(answer.givenMinor > 0);
        const person = core.people.get(answer.personId)!;
        const reason = donorReason(api, id, answer.personId);
        if (answer.why === "not-warm")
          expect(reason, `${answer.personId}: ${where}`).toBeLessThanOrEqual(0);
        if (answer.why === "no-spare") {
          expect(reason, `${answer.personId}: ${where}`).toBeGreaterThan(0);
          expect(
            person.liquidMinor - cushionDays * person.livingCostDailyMinor,
            `${answer.personId}: ${where}`,
          ).toBeLessThanOrEqual(0);
        }
      }
      for (const gift of givers) {
        const row = giftOf(api, id, gift.personId);
        expect(row?.donorId, where).toBe(gift.personId);
        expect(row!.totalMinor, where).toBeGreaterThanOrEqual(gift.givenMinor);
        if (limit !== null)
          expect(
            row!.totalMinor,
            `${gift.personId}: ${where}`,
          ).toBeLessThanOrEqual(limit);
        const event = core.durableLog.get(
          `campaign-gift:${id}:${gift.personId}:${core.date}:${row!.totalMinor}`,
        );
        expect(event?.kind, `gift event ${gift.personId}: ${where}`).toBe(
          "campaign-gift",
        );
        expect(event?.facts?.donorId, where).toBe(gift.personId);
        expect(event?.facts?.amountMinor, where).toBe(String(gift.givenMinor));
      }
      // One entry on the cash journal a giver, each what they gave, into
      // the committee's cash.
      const donations = payments.filter((r) => r.kind === "campaigns:donation");
      expect(donations.length, where).toBe(givers.length);
      expect(
        donations.map(
          (r) =>
            r.postings.find(
              (p) => p.accountId === `cash:${after.organizationId}:residual`,
            )?.deltaMinor,
        ),
        `donations into the committee's cash: ${where}`,
      ).toEqual(givers.map((a) => a.givenMinor));

      // The meeting itself is a record a scene can read.
      const record = core.durableLog.get(meeting!.id);
      expect(record?.kind, where).toBe("campaign-donor-meeting");
      expect(record?.facts?.hostId, where).toBe(hostId);
      expect(record?.facts?.came, where).toBe(String(meeting!.guestIds.length));
      expect(record?.facts?.gave, where).toBe(String(givers.length));
      expect(record?.facts?.raisedMinor, where).toBe(String(asked.raisedMinor));
      expect(record?.facts?.donorIds, where).toBe(
        givers.map((a) => a.personId).join(","),
      );
      expect(record?.witnessIds ?? [], where).toEqual(meeting!.guestIds);

      // A host lends their home once a campaign.
      const next = campaignDayChoices(api, id).find(
        (c) => c.kind === "donor-meeting",
      );
      if (next?.kind === "donor-meeting")
        expect(next.facts.hostId, where).not.toBe(hostId);
      // The pinned room is one where the ask raised money.
      expect(givers.length, `nobody gave: ${where}`).toBeGreaterThan(0);
    }
  }, 60_000);
});
