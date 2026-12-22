/**
 * M2-05 campaigning and M2-06 polls, in a random place.
 *
 * After filing, each campaign activity changes what specific people know and
 * think, each change with a recorded cause; nobody's view moves without one;
 * a rival campaigns with the same tools. A poll reports what the people it
 * contacted said, with a computed margin of error; no contacts, no poll.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { advanceToFilingOpen } from "../../support/gov-test-clock";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { buildPopulation } from "../../../src/core2/population";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { lawChain, openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  fileCandidacy,
  openContests,
  openElections,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  VOLUNTEER_SHIFT_EVENT,
  askForDonation,
  askForEndorsement,
  askToVolunteer,
  campaignFor,
  canvassHoursFree,
  causeSummaryOf,
  causesFor,
  commissionPoll,
  contributionLimit,
  enlistVolunteer,
  giveSpeech,
  impressionOf,
  knockDoors,
  openCampaigns,
  campaignTurn,
  runAd,
  shiftReason,
  shiftShare,
  volunteerShifts,
  type CauseRow,
  type ImpressionRow,
  type PromiseRow,
} from "../../../src/core2/modules/campaigns";
import {
  PLATFORM_QUESTIONS,
  campaignParameter,
} from "../../../src/core2/campaign-data";
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";
import { setKeepEveryonesWhy } from "../../../src/core2/why-kept";
import { discretionaryHours } from "../../../src/core2/modules/work";
import { OPENING_CARRY } from "../../../src/core2/turnout";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import type { CoreEventInput, PersonState } from "../../../src/core2/types";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";

// Reads every reached voter's recorded cause for people outside the player's circle.
setKeepEveryonesWhy(true);

const START = "2026-01-05";
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`campaigns:${Date.now()}`).digest("hex");
const states = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .sort();
function pick<T>(list: readonly T[], salt: string, from = seed): T {
  const hash = createHash("sha256").update(`${from}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}
function randomPlace(from = seed) {
  const state = pick(states, "state", from);
  const places = [
    ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
      stateJurisdictionKey: state,
      scope: "locality",
    }),
  ].sort((a, b) => a.key.localeCompare(b.key));
  return pick(places, "place", from);
}
/** How many places a test draws (seed, seed:1, ...) before it gives up. */
const DRAWS = 12;

/** File and, where the place asks for signatures, gather them from neighbors. */
function fileAndQualify(
  api: ReturnType<typeof coreAPI>,
  personId: string,
  contestId: string,
  platform: readonly string[],
): FilingRow | null {
  const result = fileCandidacy(api, {
    personId,
    contestId,
    platform,
  });
  if (result.status === "refused") return null;
  const filing = result.filing;
  return ["petitioning", "on-ballot"].includes(filing.status ?? "")
    ? filing
    : null;
}
describe("M2-05 and M2-06 campaigning and polls", { timeout: 180_000 }, () => {
  it("every activity moves specific people with a recorded cause; a rival campaigns; polls report what people said", () => {
    const place = process.env.GOLDEN_PATH_PLACE_KEY ?? randomPlace().key;
    const core = createLifeCore(
      buildPopulation({
        seed,
        placeKey: place,
        startedAt: START,
        minimumPeople: 300,
      }),
    );
    openLaws(core);
    openOffices(core, seed, core.date);
    openElections(core);
    openCampaigns(core);
    advanceToFilingOpen(core);
    const api = coreAPI(core);
    const adults = townResidentsByCash(core, coreAPI(core)).filter(
      (p) => Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
    );
    const platformA = [
      `${pick(PLATFORM_QUESTIONS, "q1")}=1`,
      `${pick(PLATFORM_QUESTIONS, "q2")}=-1`,
    ];
    const platformB = platformA.map((s) =>
      s.replace("=1", "=x").replace("=-1", "=1").replace("=x", "=-1"),
    );
    // The rival lives in the town. A candidate who lives here walks its doors
    // on an ordinary day; one from elsewhere comes only as far as a threat or
    // a short petition pulls them (`rivalDay`). The richest adults can live
    // anywhere the world keeps people, so the test takes the case it needs
    // from the world, not from the draw (skill drawn-place-tests).
    const town = lawChain(api).townPlaceId;
    const rivalPerson = adults.find(
      (p) => p.id !== adults[0]!.id && p.placeId === town,
    );
    expect(
      rivalPerson,
      `no second adult of 35 or older lives in the town in ${place}`,
    ).toBeDefined();
    let you: FilingRow | null = null;
    let rival: FilingRow | null = null;
    // Filing opens on a set day (elections-filing-window-opens): the weeks go
    // by until a contest both candidates can file for is open.
    for (let week = 0; week < 104 && !rival; week += 1) {
      if (week) advanceCore(core, addDays(makeIsoDate(core.date), 7));
      for (const contest of openContests(api)) {
        you = fileAndQualify(api, adults[0]!.id, contest.id, platformA);
        if (!you) continue;
        rival = fileAndQualify(api, rivalPerson!.id, contest.id, platformB);
        if (rival) break;
      }
    }
    process.stdout.write(
      `CAMPAIGNS ${place}, seed ${seed}: filed ${you?.contestId ?? "none"} on ${core.date}\n`,
    );
    expect(
      you,
      `no open contest the two candidates could both qualify for in ${place} by ${core.date}`,
    ).not.toBeNull();
    expect(rival).not.toBeNull();
    const candidate = core.people.get(you!.personId)!;

    // Doors: specific people, each with their own reasons.
    const doors = knockDoors(api, {
      filingId: you!.id,
      canvasserId: candidate.id,
      hours: 3,
    });
    expect(doors.length).toBeGreaterThan(0);
    for (const cause of doors) {
      expect(cause.act).toBe("door");
      expect(cause.agreement).not.toBeNull();
      expect(cause.warmthAfter).not.toBe(Number.NaN);
    }
    // A volunteer: family first.
    const relative = [...candidate.familyIds].find((id) =>
      askToVolunteer(api, you!.id, id),
    );
    if (relative) {
      const volunteerDoors = knockDoors(api, {
        filingId: you!.id,
        canvasserId: relative,
        hours: 2,
      });
      expect(volunteerDoors.every((c) => c.act === "volunteer-door")).toBe(
        true,
      );
    }
    // Money within the limit.
    const limit =
      contributionLimit(api, you!.contestId).minor ?? Number.MAX_SAFE_INTEGER;
    const warm = doors.filter((c) => c.warmthAfter > 0).map((c) => c.voterId);
    const before = new Map(
      warm.map((id) => [id, core.people.get(id)!.liquidMinor]),
    );
    let raised = 0;
    for (const id of warm) {
      const gave = askForDonation(api, you!.id, id);
      expect(gave).toBeLessThanOrEqual(limit);
      if (gave)
        expect(core.people.get(id)!.liquidMinor).toBe(before.get(id)! - gave);
      raised += gave;
    }
    // A speech: listeners decide, and their words become promises. A candidate
    // who ran an earlier race while the weeks went by keeps what they promised
    // then, so what is counted is what this speech added.
    const promisesNow = () =>
      api
        .moduleState(CAMPAIGNS_MODULE_ID)
        .table("promises")
        .query("byCandidate", [
          candidate.id,
        ]) as unknown as readonly PromiseRow[];
    const promisedBefore = new Set(promisesNow().map((row) => row.id));
    const question = pick(PLATFORM_QUESTIONS, "q3");
    const speech = giveSpeech(api, {
      filingId: you!.id,
      venue: "town-hall",
      statements: [{ question, position: 1 }],
    });
    expect(speech.every((c) => c.act === "speech")).toBe(true);
    const added = promisesNow().filter((row) => !promisedBefore.has(row.id));
    expect(added.map((row) => [row.contestId, row.stance])).toEqual([
      [you!.contestId, { question, position: 1 }],
    ]);
    // An ad, if there's money for one.
    const ad =
      raised > 0 ? runAd(api, { filingId: you!.id, amountMinor: raised }) : [];
    expect(ad.every((c) => c.act === "ad")).toBe(true);
    // An endorsement attempt: yes only for the platform they agree with most.
    const endorser = doors[0]!.voterId;
    askForEndorsement(api, you!.id, endorser);
    // The rival campaigns with the same tools.
    const contestRow = api
      .moduleState("core2-elections-v1")
      .table("contests")
      .get(rival!.contestId) as unknown as { electionDate: string };
    const rivalTurn = campaignTurn(api, rival!.id, contestRow.electionDate);
    const rivalReached = rivalTurn.doors;
    expect(rivalReached).toBeGreaterThan(0);
    // Nobody's view moved without a cause: the causes still kept as rows and
    // the older ones folded into the voter's summary (`foldCauses`).
    const impressions = api
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("impressions")
      .rows() as unknown as ImpressionRow[];
    for (const impression of impressions)
      expect(
        causesFor(api, impression.voterId, impression.candidateId).length +
          Object.values(
            causeSummaryOf(api, impression.voterId, impression.candidateId)
              ?.acts ?? {},
          ).reduce((sum, act) => sum + act.reached, 0),
      ).toBe(impression.causes);
    // A poll of real people.
    const poll = commissionPoll(api, { filingId: you!.id, sampleSize: 60 });
    const total = Object.values(poll.answers).reduce((a, b) => a + b, 0);
    expect(total).toBe(poll.contacted);
    expect(poll.respondentIds.length).toBe(poll.contacted);
    if (poll.contacted) expect(poll.marginOfError).toBeGreaterThan(0);
    const none = commissionPoll(api, { filingId: you!.id, sampleSize: 0 });
    expect(none.contacted).toBe(0);
    expect(none.marginOfError).toBeNull();
    const voter = doors[0]!;
    govReport(
      "campaigns",
      JSON.stringify({
        place,
        seed,
        contest: you!.contestId,
        doorsMet: doors.length,
        volunteer: Boolean(relative),
        raisedMinor: raised,
        limitMinor: limit,
        speechListeners: speech.length,
        adReached: ad.length,
        rivalReached,
        poll: poll.answers,
        marginOfError: poll.marginOfError,
        whyOneVoter: causesFor(api, voter.voterId, candidate.id),
      }),
    );
  });

  it("volunteers walk the campaign's doors in the evening their work leaves free; one whose shift at work covers it stays home", () => {
    const year = (p: Readonly<PersonState>) =>
      Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4));
    const shiftHours = campaignParameter("volunteerShiftHours");
    // One draw: a place, its people and offices from the draw seed, the
    // wealthiest adult filed for the first contest they can enter, and who is
    // willing to walk for the campaign.
    const draw = (drawSeed: string) => {
      const picked = process.env.GOLDEN_PATH_PLACE_KEY
        ? null
        : randomPlace(drawSeed);
      const place = process.env.GOLDEN_PATH_PLACE_KEY ?? picked!.key;
      const label = `${picked ? `${picked.displayName} (${place})` : place}, draw seed ${drawSeed}`;
      const core = createLifeCore(
        buildPopulation({
          seed: drawSeed,
          placeKey: place,
          startedAt: START,
          minimumPeople: 300,
        }),
      );
      openLaws(core);
      openOffices(core, drawSeed, core.date);
      openElections(core);
      openCampaigns(core);
      advanceToFilingOpen(core);
      const api = coreAPI(core);
      const adults = townResidentsByCash(core, coreAPI(core)).filter(
        (p) => year(p) >= 35,
      );
      const platform = [`${pick(PLATFORM_QUESTIONS, "shift-q1", drawSeed)}=1`];
      let filing: FilingRow | null = null;
      for (const contest of openContests(api)) {
        filing = fileAndQualify(api, adults[0]!.id, contest.id, platform);
        if (filing) break;
      }
      if (!filing)
        return {
          place,
          drawSeed,
          label,
          core,
          api,
          filing,
          willing: [] as PersonState[],
        };
      const candidateId = filing.personId;
      const campaign = campaignFor(api, filing.id);
      // Whose own reasons send them out on the campaign's first working day
      // (their share of working days, added to an even start, makes a whole
      // evening), with the whole evening free.
      const goes = (p: Readonly<PersonState>) =>
        OPENING_CARRY + shiftShare(api, campaign, p) >= 1;
      const willing = [...core.people.values()]
        .filter(
          (p) =>
            p.alive &&
            p.id !== candidateId &&
            p.id !== core.playerId &&
            year(p) >= campaignParameter("minimumVolunteerAge") &&
            canvassHoursFree(api, p) === shiftHours &&
            goes(p),
        )
        .sort(
          (a, b) =>
            shiftReason(api, campaign, b) - shiftReason(api, campaign, a) ||
            a.id.localeCompare(b.id),
        );
      return {
        place,
        drawSeed,
        label,
        core,
        api,
        filing,
        campaign,
        goes,
        willing,
      };
    };
    // A drawn place can hold no contest to file for, or fewer than three
    // willing volunteers, so the seed is redrawn (seed, seed:1, ...) from all
    // 56 until it has both, as seat-leavings does; the place and draw seed
    // used are named, and when no draw has both, every place tried is.
    const tried: string[] = [];
    let drawn!: ReturnType<typeof draw>;
    for (let redraw = 0; redraw < DRAWS; redraw += 1) {
      drawn = draw(redraw ? `${seed}:${redraw}` : seed);
      if (drawn.filing && drawn.willing.length >= 3) break;
      tried.push(
        `${drawn.label} (${drawn.filing ? `${drawn.willing.length} willing` : "no contest"})`,
      );
    }
    const where =
      tried.length === DRAWS
        ? `every place tried: ${tried.join("; ")}`
        : tried.length
          ? `${drawn.label}; redrawn after ${tried.join("; ")}`
          : drawn.label;
    const { place, drawSeed, core, api, filing, willing } = drawn;
    expect(filing, `no open contest to file for in ${where}`).not.toBeNull();
    // The day the world stands on once a contest is open (the start day where one already is).
    const openedOn = core.date;
    const candidateId = filing!.personId;
    const campaign = drawn.campaign!;
    const goes = drawn.goes!;
    expect(
      willing.length,
      `fewer than three willing volunteers in ${where}`,
    ).toBeGreaterThanOrEqual(3);
    // A fixture for the edge case: one volunteer works an evening shift that
    // covers the canvass on this very day, once a week. The shift is also
    // weekly work, which weakens their reasons (`volunteerReason` takes the
    // week's work off), so the one chosen is the most willing whose reasons
    // still send them with the shift on their week: only the hours then keep
    // them home.
    const from = campaignParameter("canvassStartHour") * 60;
    const setShift = (p: PersonState) => {
      const shiftId = `test-evening-shift:${p.id}`;
      core.work.commitments.set(shiftId, {
        id: shiftId,
        jobId: `test-evening-job:${p.id}`,
        personId: p.id,
        organizationId: "test-evening-employer",
        startsAt: core.date,
        anchorDate: core.date,
        periodDays: 7,
        slots: [{ offsetDays: 0, startMinute: from, minutes: shiftHours * 60 }],
        expectedWeeklyMinutes: shiftHours * 60,
        hourlyMinor: 0,
        scheduleSource: {
          tag: "SOURCED",
          citation: "Test fixture: an evening shift on the canvass night",
          asOf: core.date,
        },
        paySource: {
          tag: "SOURCED",
          citation: "Test fixture: an evening shift on the canvass night",
          asOf: core.date,
        },
      });
      const held = new Set(core.work.commitmentsByPerson.get(p.id) ?? []);
      core.work.commitmentsByPerson.set(p.id, new Set([...held, shiftId]));
      return () => {
        core.work.commitments.delete(shiftId);
        core.work.commitmentsByPerson.set(p.id, held);
      };
    };
    let found: PersonState | undefined;
    for (const candidate of willing) {
      const clear = setShift(candidate);
      if (goes(candidate)) {
        found = candidate;
        break;
      }
      clear();
    }
    expect(
      found,
      `no volunteer whose reasons still send them with an evening shift on their week in ${where}`,
    ).toBeDefined();
    const busy = found!;
    const [first, second] = willing.filter((p) => p.id !== busy.id) as [
      PersonState,
      PersonState,
    ];
    expect(canvassHoursFree(api, busy)).toBe(0);
    // Their reasons would still send them: only the hours keep them home.
    expect(goes(busy)).toBe(true);
    for (const p of [busy, first, second])
      expect(enlistVolunteer(api, filing!.id, p.id)).toBe(true);
    // The second has spent all but an hour of their day already: the evening
    // gives the doors only what the day's discretionary budget has left.
    const perHour = api.parameter("minutesPerHour");
    api.recordDiscretionaryTime(
      second.id,
      (discretionaryHours(api, second.id) - 1) * perHour,
    );
    expect(canvassHoursFree(api, second)).toBeCloseTo(1, 9);
    const firstBudget = discretionaryHours(api, first.id);

    const events: CoreEventInput[] = [];
    api.subscribeEvents(
      "test-volunteer-shifts",
      [VOLUNTEER_SHIFT_EVENT],
      (_, e) => {
        events.push(e);
      },
    );
    const people = core.people.size;
    const walked = new Set<string>();
    // What their working day owes the first volunteer, read before the walk as
    // the engine reads it when it weighs them: the walk itself moves warmth
    // (someone who opened a door retells it to their family, who may be this
    // volunteer), and a share read afterwards is the next day's, not the one
    // this evening was weighed on.
    const owedFirst = OPENING_CARRY + shiftShare(api, campaign, first);
    const shifts = volunteerShifts(api, filing!.id, walked);

    // The two with the evening free went; the one at work stayed home.
    expect(shifts.map((s) => s.volunteerId).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    // Nobody was filled in: a volunteer's doors reach the counted as a count.
    expect(core.people.size).toBe(people);
    const causes = api.moduleState(CAMPAIGNS_MODULE_ID).table("causes");
    // The evening came out of the day's budget every engine reads.
    const hoursOf = new Map(shifts.map((s) => [s.volunteerId, s.hours]));
    expect(hoursOf.get(first.id)).toBe(shiftHours);
    expect(hoursOf.get(second.id)).toBeCloseTo(1, 9);
    expect(discretionaryHours(api, first.id)).toBeCloseTo(
      firstBudget - shiftHours,
      9,
    );
    expect(discretionaryHours(api, second.id)).toBeCloseTo(0, 9);
    // What their working day owed them, less the evening it sent them on.
    const held = campaignFor(api, filing!.id);
    expect(held.shiftCarries?.[first.id]).toBeCloseTo(owedFirst - 1, 9);
    expect(held.shiftCarries?.[busy.id]).toBeUndefined();
    for (const shift of shifts) {
      expect(shift.doorsKnocked).toBeGreaterThan(0);
      if (shift.volunteerId === first.id)
        expect(shift.causeIds.length).toBeGreaterThan(0);
      for (const id of shift.causeIds) {
        const cause = causes.get(id) as unknown as CauseRow;
        expect(cause.act).toBe("volunteer-door");
        expect(cause.actorId).toBe(shift.volunteerId);
        expect(cause.candidateId).toBe(candidateId);
        const impression = impressionOf(api, cause.voterId, candidateId);
        expect(impression?.heardOf).toBe(true);
        expect(causesFor(api, cause.voterId, candidateId).length).toBe(
          impression!.causes,
        );
      }
      const event = events.find(
        (e) => e.facts?.volunteerId === shift.volunteerId,
      );
      expect(event?.personIds).toContain(shift.volunteerId);
      expect(event?.facts?.doorsKnocked).toBe(String(shift.doorsKnocked));
      expect(event?.facts?.firstShift).toBe("true");
      expect(held.shiftNotedOn?.[shift.volunteerId]).toBe(openedOn);
    }
    const byCandidate = causes.query("byCandidate", [
      candidateId,
    ]) as unknown as CauseRow[];
    expect(byCandidate.some((c) => c.actorId === busy.id)).toBe(false);
    expect(campaignFor(api, filing!.id).doorsKnockedCount).toBe(
      shifts.reduce((sum, s) => sum + s.doorsKnocked, 0),
    );
    // An evening given is gone: the same day asks nothing more of them.
    expect(volunteerShifts(api, filing!.id, walked)).toEqual([]);
    // The next day they may walk again, but an evening is kept as an event
    // at most once a week: only the one who stayed home has a first to note.
    const nextDay = addDays(makeIsoDate(openedOn), 1);
    core.date = nextDay;
    const again = volunteerShifts(api, filing!.id);
    const noted = events.filter((e) => e.date === nextDay);
    expect(
      noted.every(
        (e) =>
          e.facts?.volunteerId === busy.id && e.facts?.firstShift === "true",
      ),
    ).toBe(true);
    expect(noted.length).toBe(
      again.filter((s) => s.volunteerId === busy.id).length,
    );
    // A week on, an evening of the two noted on the first day is noted again
    // (the one at work has their evening shift that day again).
    const weekOn = addDays(
      makeIsoDate(openedOn),
      campaignParameter("volunteerShiftEventDays"),
    );
    core.date = weekOn;
    const later = volunteerShifts(api, filing!.id);
    for (const shift of later.filter((s) => s.volunteerId !== busy.id))
      expect(
        events.some(
          (e) =>
            e.date === weekOn &&
            e.facts?.volunteerId === shift.volunteerId &&
            e.facts?.firstShift === "false",
        ),
      ).toBe(true);
    govReport(
      "campaigns-volunteer-shifts",
      JSON.stringify({
        place,
        seed,
        drawSeed,
        where,
        filing: filing!.id,
        shifts,
        stayedHome: busy.id,
      }),
    );
  });
});
