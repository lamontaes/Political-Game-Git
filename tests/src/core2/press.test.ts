/**
 * Campaign interviews (BOARD "next" item 1), in a random place: the town's
 * outlets are as many as its market's readers and advertisers keep; people follow them by their
 * own ages and habits; a candidate asks for an interview and answers
 * questions drawn from the race; the answers go on the record as promises only
 * the audience heard, each reader moved with a recorded cause; outlets seek
 * out the candidates on the ballot in the final weeks.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { govReport } from "../../../scripts/core2/gov-test-report";
import { buildPopulation } from "../../../src/core2/population";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { lawChain, openLaws } from "../../../src/core2/modules/laws";
import { openOffices } from "../../../src/core2/modules/offices";
import {
  ELECTIONS_MODULE_ID,
  standing,
  fileCandidacy,
  openContests,
  openElections,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  CAMPAIGNS_MODULE_ID,
  causesFor,
  openCampaigns,
  type PromiseRow,
} from "../../../src/core2/modules/campaigns";
import { openParties } from "../../../src/core2/modules/parties";
import { openVoting } from "../../../src/core2/modules/voting";
import {
  PRESS_MODULE_ID,
  answerInterview,
  candidateAnswers,
  followersOf,
  interviewsFor,
  openPress,
  requestInterview,
  weekCount,
  type InterviewRow,
} from "../../../src/core2/modules/press";
import type { ModuleRow } from "../../../src/core2/module-data";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { PLATFORM_QUESTIONS } from "../../../src/core2/campaign-data";
import { contestPositions } from "../../../src/core2/contest-positions";
import {
  searchCorePlaces,
  corePlaceStateIdentities,
} from "../../../src/core2/place-lookup";
import { townResidentsByCash } from "../../support/resident-adults-test-kit";
import { openRecord } from "../../support/open-modules";

const START = "2026-01-05";
const seed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`press:${Date.now()}`).digest("hex");
const states = [...corePlaceStateIdentities()]
  .map((s) => s.jurisdictionKey)
  .sort();
function pick<T>(list: readonly T[], salt: string): T {
  const hash = createHash("sha256").update(`${seed}:${salt}`).digest("hex");
  return list[parseInt(hash.slice(0, 8), 16) % list.length]!;
}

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

describe("campaign interviews", () => {
  it("outlets from real counts, an interview on the record, and outlets seeking out candidates", () => {
    const tried: string[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const state = pick(states, `state:${attempt}`);
      const places = [
        ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
          stateJurisdictionKey: state,
          scope: "locality",
        }),
      ].sort((a, b) => a.key.localeCompare(b.key));
      const key = pick(places, `place:${attempt}`).key;
      const where = `seed ${seed}, ${state} place ${key}`;
      tried.push(where);
      const core = createLifeCore(
        buildPopulation({
          seed,
          placeKey: key,
          startedAt: START,
          minimumPeople: 300,
        }),
      );
      openLaws(core);
      openOffices(core, seed, core.date);
      openElections(core);
      openCampaigns(core);
      openRecord(core);
      const outlets = openPress(core);
      const api = coreAPI(core);
      // A town with no local newspaper or news radio is a news desert; draw again.
      const print = outlets.find(
        (o) => o.tier !== "national" && o.kind !== "television",
      );
      if (!print) continue;
      // Followers are the town's adults, by their own ages and habits.
      const town = [
        ...(core.peopleByPlace.get(lawChain(api).townPlaceId) ?? []),
      ];
      for (const outlet of outlets)
        for (const id of followersOf(api, outlet.id))
          expect(town, where).toContain(id);
      // The candidates are the town's own adults: the world also keeps
      // relatives who live in other states, and the clerk turns them away.
      const townIds = new Set(town);
      const adults = townResidentsByCash(core, api).filter(
        (p) =>
          townIds.has(p.id) &&
          Number(START.slice(0, 4)) - Number(p.birthDate.slice(0, 4)) >= 35,
      );
      // The platform is drawn for the race it is filed in, from the platform
      // questions that race's seat decides (`contestPositions`): a US House
      // seat decides no state question, so a platform of two state questions
      // could never be asked about there. A seat that lists none decides
      // anything, as `seatQuestions` (press.ts) reads it.
      let platformA: string[] = [];
      let platformB: string[] = [];
      const platformsFor = (officeId: string) => {
        const decided = new Set(contestPositions(api, { officeId }));
        const pool = decided.size
          ? PLATFORM_QUESTIONS.filter((q) => decided.has(q))
          : PLATFORM_QUESTIONS;
        if (pool.length < 2) return null;
        const first = pick(pool, `q1:${officeId}`);
        const second = pick(
          pool.filter((q) => q !== first),
          `q2:${officeId}`,
        );
        const a = [`${first}=1`, `${second}=-1`];
        const b = a.map((s) =>
          s.replace("=1", "=x").replace("=-1", "=1").replace("=x", "=-1"),
        );
        return { a, b };
      };
      let you: FilingRow | null = null;
      let rival: FilingRow | null = null;
      // Every race opens its filing on its own real day, so wait in this
      // place a week at a time until a race takes both filings, up to the
      // last filing deadline its calendar holds (drawn-place-tests).
      const lastDeadline = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .rows() as unknown as ContestRow[]
      )
        .map((c) => c.filingDeadline)
        .sort()
        .at(-1);
      for (;;) {
        for (const contest of openContests(api)) {
          const platforms = platformsFor(contest.officeId);
          if (!platforms) continue;
          platformA = platforms.a;
          platformB = platforms.b;
          you = fileAndQualify(api, adults[0]!.id, contest.id, platformA);
          if (!you) continue;
          rival = fileAndQualify(api, adults[1]!.id, contest.id, platformB);
          if (rival) break;
        }
        if ((you && rival) || !lastDeadline || core.date >= lastDeadline) break;
        advanceCore(core, addDays(makeIsoDate(core.date), 7));
      }
      if (!you || !rival) {
        tried[tried.length - 1] +=
          ` (no race took both filings by ${core.date}, last deadline ${lastDeadline ?? "none"})`;
        continue;
      }
      core.playerId = you.personId;

      // You ask for an interview; the questions come from the race.
      const asked = requestInterview(api, {
        filingId: you.id,
        outletId: print.id,
      });
      expect(asked.status, where).toBe("invited");
      expect(asked.questions.length, where).toBeGreaterThan(0);
      // Where you and your rival differ is asked, on what the seat's own body
      // decides: a reporter asks a US House race nothing a state decides
      // (`seatQuestions`, press.ts), so the platform question checked is the
      // first one this seat decides. A race whose seat decides none of the
      // platform's questions cannot show it, so the draw goes on to the next
      // place.
      const office = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .get(you.contestId) as unknown as ContestRow
      ).officeId;
      const decided = new Set(contestPositions(api, { officeId: office }));
      const checked = decided.size
        ? platformA.find((s) => decided.has(s.split("=")[0]!))
        : platformA[0];
      if (!checked) {
        tried[tried.length - 1] +=
          ` (the seat of ${you.contestId} decides none of the platform's questions)`;
        continue;
      }
      expect(asked.questions, where).toContain(checked.split("=")[0]);
      const answers = asked.questions.map((question, i) => ({
        question,
        position: i === asked.questions.length - 1 && i > 0 ? null : 1,
      }));
      const published = answerInterview(api, asked.id, answers);
      expect(published.status).toBe("published");
      const readers = followersOf(api, print.id).filter(
        (id) => id !== you!.personId,
      );
      expect(published.audience, where).toBe(
        readers.filter((id) => core.people.get(id)?.alive).length,
      );
      // Each answer is a promise on the record; only the audience heard it.
      const promises = (
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("promises")
          .query("byCandidate", [you.personId]) as unknown as PromiseRow[]
      ).filter((p) => p.venue === print.id);
      expect(promises.length).toBe(
        answers.filter((a) => a.position !== null).length,
      );
      if (readers[0]) {
        expect(api.knows(readers[0], promises[0]!.id)?.value, where).toBe(
          "heard",
        );
        expect(
          causesFor(api, readers[0], you.personId).some(
            (c) => c.act === "interview",
          ),
        ).toBe(true);
      }
      const nonReader = [...core.people.keys()].find(
        (id) => id !== you!.personId && !readers.includes(id),
      );
      if (nonReader)
        expect(api.knows(nonReader, promises[0]!.id)).toBeUndefined();
      // The same outlet doesn't run you twice.
      expect(
        requestInterview(api, { filingId: you.id, outletId: print.id }).reason,
      ).toBe("already-interviewed");
      expect(interviewsFor(api, you.personId).map((r) => r.status)).toContain(
        "published",
      );

      // The press desk reads an outlet's week and a candidate's interviews
      // for one race from their own indexes: the same rows, in the same
      // order, as a walk of every interview finds.
      const interviews = api.moduleState(PRESS_MODULE_ID).table("interviews");
      const sameAsWalk = () => {
        const since = addDays(core.date, -6);
        for (const outlet of outlets)
          expect(
            weekCount(api, outlet.id),
            `${where}, ${outlet.id} on ${core.date}`,
          ).toBe(
            (
              interviews.query("byOutlet", [
                outlet.id,
              ]) as unknown as InterviewRow[]
            ).filter((i) => i.status !== "declined" && i.date >= since).length,
          );
        for (const row of interviews.rows() as unknown as InterviewRow[])
          if (row.filingId !== null)
            expect(
              interviewsFor(api, row.candidateId, row.filingId),
              `${where}, ${row.id} on ${core.date}`,
            ).toEqual(
              interviewsFor(api, row.candidateId).filter(
                (i) => i.filingId === row.filingId,
              ),
            );
      };

      // In the final weeks the outlets seek out the candidates on the ballot;
      // the last week of it is run a day at a time, each day read both ways.
      const contest = api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .get(you.contestId) as unknown as ContestRow;
      const day = makeIsoDate(
        new Date(
          Date.parse(`${contest.electionDate}T00:00:00Z`) - 3 * 86_400_000,
        )
          .toISOString()
          .slice(0, 10),
      );
      for (let back = 7; back >= 0; back -= 1) {
        advanceCore(core, addDays(day, -back));
        sameAsWalk();
      }
      const rivalRows = interviewsFor(api, rival.personId).filter(
        (r) => r.askedBy === "outlet",
      );
      // The race the interview is about: the same person may also stand in other
      // contests, which an outlet asked about on their own dates (a person who
      // stands in nine 2026 races, US-RI place 4435200, seed
      // a53c4e4bd043c0e61a62bd598cf447bc4fa96bf0fd348112c78832f2d3a63bdc).
      const yourRows = interviewsFor(api, you.personId).filter(
        (r) => r.askedBy === "outlet" && r.contestId === you.contestId,
      );
      expect(rivalRows.length + yourRows.length, where).toBeGreaterThan(0);
      for (const row of rivalRows)
        expect(["published", "declined"], where).toContain(row.status);
      for (const row of yourRows) {
        expect(["invited", "declined"], where).toContain(row.status);
        // An outlet that already ran you doesn't ask again.
        expect(row.outletId, where).not.toBe(print.id);
      }
      // The week is the last seven days: an interview asked six days back
      // still holds a place in it, one asked seven days back no longer does.
      const held = weekCount(api, print.id);
      for (const back of [6, 7])
        interviews.put({
          ...published,
          id: `${published.id}:back:${back}`,
          status: "invited",
          date: addDays(core.date, -back),
        } as unknown as ModuleRow);
      expect(weekCount(api, print.id), where).toBe(held + 1);
      sameAsWalk();
      govReport(
        "press",
        JSON.stringify({
          seed,
          state,
          place: key,
          outlets: outlets.map((o) => ({
            kind: o.kind,
            followers: followersOf(api, o.id).length,
          })),
          adults: town.length,
          questions: asked.questions,
          audience: published.audience,
          rivalInterviews: rivalRows.map((r) => `${r.outletId}:${r.status}`),
          yourInvitations: yourRows.map((r) => `${r.outletId}:${r.status}`),
          all: interviewsFor(api, you.personId).map(
            (r) => `${r.id}:${r.status}:${r.askedBy}`,
          ),
        }),
      );
      return;
    }
    throw new Error(
      `no town with a local outlet and a race: ${tried.join("; ")}`,
    );
  }, 300_000);
});

describe("a reporter who runs", () => {
  // Scotland Neck, North Carolina (seed d48dca5fc9c0): a local reporter filed
  // for council, their own paper asked them for an interview, and the paper
  // sent the candidate as their own reporter; the core refused the meeting.
  // The owner ruled on Oct 16, 2026 that "a reporter who wants to run may
  // run": press staff file like anyone, and the paper sends someone else.
  it("files and is on the ballot, and their paper never sends them to interview themselves", () => {
    const tried: string[] = [];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const state = pick(states, `rstate:${attempt}`);
      const places = [
        ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
          stateJurisdictionKey: state,
          scope: "locality",
        }),
      ].sort((a, b) => a.key.localeCompare(b.key));
      const key = pick(places, `rplace:${attempt}`).key;
      const where = `seed ${seed}, ${state} place ${key}`;
      tried.push(where);
      const core = createLifeCore(
        buildPopulation({
          seed,
          placeKey: key,
          startedAt: START,
          minimumPeople: 300,
        }),
      );
      openLaws(core);
      openOffices(core, seed, core.date);
      openElections(core);
      openCampaigns(core);
      openRecord(core);
      const outlets = openPress(core);
      const api = coreAPI(core);
      const paper = outlets.find(
        (o) => o.tier !== "national" && (o.reporterIds ?? []).length > 0,
      );
      if (!paper) continue;
      const reporter = paper.reporterIds![0]!;
      const contests = openContests(api);
      // The first contest the reporter is allowed to enter (their age and
      // residence decide that, not their job).
      for (const contest of contests) {
        const result = fileCandidacy(api, {
          personId: reporter,
          contestId: contest.id,
          platform: [`${pick(PLATFORM_QUESTIONS, "r1")}=1`],
        });
        if (result.status === "refused") {
          // Never because they work for a paper.
          expect(
            result.unmet.map((check) => check.rule),
            `${where}: ${contest.id}`,
          ).not.toContain("press-employment");
          continue;
        }
        expect(result.filing.status, where).toMatch(
          /^(petitioning|on-ballot)$/,
        );
        // Their own paper asked for an interview with them: another of its
        // reporters goes, or none; never the candidate themselves.
        const interview = requestInterview(api, {
          outletId: paper.id,
          filingId: result.filing.id,
        });
        expect(interview.reporterId, where).not.toBe(reporter);
        return;
      }
    }
    throw new Error(
      `no town with a local paper whose reporter could enter an open contest: ${tried.join("; ")}`,
    );
  }, 300_000);
});

describe("interviews with state and federal candidates", () => {
  // Regression (wire-all-modules, Oct 12): in the played world, outlets ask
  // the state and federal candidates on the town's ballot, who aren't full
  // people; publishing their interview threw on the missing person.
  it("a candidate who isn't a full person is interviewed and published", () => {
    const start = "2026-10-12";
    const tried: string[] = [];
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const state = pick(states, `official:state:${attempt}`);
      const places = [
        ...searchCorePlaces("", Number.MAX_SAFE_INTEGER, {
          stateJurisdictionKey: state,
          scope: "locality",
        }),
      ].sort((a, b) => a.key.localeCompare(b.key));
      const key = pick(places, `official:place:${attempt}`).key;
      const where = `seed ${seed}, ${state} place ${key}`;
      tried.push(where);
      const core = createLifeCore(
        buildPopulation({
          seed,
          placeKey: key,
          startedAt: start,
          minimumPeople: 120,
        }),
      );
      openLaws(core);
      openOffices(core, seed, core.date);
      openElections(core);
      openCampaigns(core);
      openParties(core);
      openVoting(core);
      openRecord(core);
      const outlets = openPress(core);
      const api = coreAPI(core);
      // A race whose filing closed before the record began gets its parties'
      // nominees on the first played day, once candidacy has weighed the
      // town's own runners (#8541, `closeAtOpening`): play that day.
      advanceCore(core, addDays(makeIsoDate(start), 1));
      const outsider = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("filings")
          .rows() as unknown as FilingRow[]
      )
        .filter((f) => standing(f) && !core.people.has(f.personId))
        .sort((a, b) => a.id.localeCompare(b.id))[0];
      if (!outsider) continue;
      // The candidate asks each outlet in turn; a television station may pass
      // on a race it finds not newsworthy enough.
      for (const outlet of outlets) {
        const row = requestInterview(api, {
          filingId: outsider.id,
          outletId: outlet.id,
        });
        if (row.status !== "invited") continue;
        const done = answerInterview(
          api,
          row.id,
          candidateAnswers(api, row.questions, outsider),
        );
        expect(done.status, where).toBe("published");
        expect(done.candidateId.startsWith("official:"), where).toBe(true);
        return;
      }
    }
    throw new Error(
      `No town interviewed an outside candidate: ${tried.join("; ")}`,
    );
  });
});
