import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { benchRequest, benchWorld } from "../../../src/bench/handler";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { joinPartyAs } from "../../../src/bench/government";
import { ELECTIONS_MODULE_ID } from "../../../src/core2/modules/elections";
import { partiesHere } from "../../../src/core2/elections-reads";
import {
  PARTY_ASKED_EVENT,
  seasonedOfficeholders,
  takeUnderWing,
} from "../../../src/core2/modules/candidacy";
import { WORK_MENTORSHIP } from "../../../src/core2/modules/mentorship";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PersonId } from "../../../src/core2/types";

// Only the party's mentor plays the mentor's advice scene (CTO, Dec 3, on the owner's Nov. 24 rule:
// jobs happen in the background, with no job dialogue; Reader R7). A coworker who takes the player
// under their wing at a new job still writes its record and the tie between the two
// (`reviewMentorship`, src/core2/modules/mentorship.ts), and the director stages nothing from it: no
// scene and no journal line (the `eventImpacts` row that sized a moment from it is deleted).
//
// The case is built in the world the test draws (CTO, Dec 3, on #11355: a constructed world is
// allowed for a waiting scene): two people the player knows who live apart each take the player
// under their wing at work, written as the engine writes it (the same record and tie), one at
// seniority 1 and one at 0.57 (a month apart, since the director tells one kind at most once in 30 days), then the days are played.
// The party's side, that its mentor's advice still plays, is proved by political-asks.test.ts in
// played worlds.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
const MAX_DRAWS = 6;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function ask(
  method: string,
  route: string,
  body?: unknown,
): Promise<Json> {
  const reply = await benchRequest(
    method,
    new URL(route, "http://bench"),
    { developer: true },
    body === undefined ? "" : JSON.stringify(body),
  );
  const text =
    typeof reply.body === "string"
      ? reply.body
      : Buffer.from(reply.body ?? "").toString("utf8");
  return { status: reply.status, ...(text ? JSON.parse(text) : {}) };
}
const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

/** A stop the day makes is passed unplayed: the scene's own staging is what is read. */
async function dayPassingStops(): Promise<void> {
  let body = await ask("POST", "/api/advance?mode=day");
  for (let n = 0; n < 50; n += 1) {
    if (body.pollingPlace || body.candidateMorning) {
      await ask("POST", "/api/polling-place/leave");
      body = await ask("POST", "/api/advance?mode=day");
      continue;
    }
    const packet =
      body.status === 200 ? body.packet : benchWorld().player?.packet;
    if (packet?.kind !== "stop") return;
    body = await ask(
      "POST",
      `/api/resume?${q({ kind: "stop", pauseId: String(packet.pauseId ?? "") })}`,
    );
  }
}

/** The people the player knows who live apart, closest first. */
function friendsApart(core: CoreState, me: PersonId): PersonId[] {
  const mine = core.people.get(me)!;
  const found: { id: PersonId; strength: number }[] = [];
  for (const key of core.relationshipsByPerson.get(me) ?? []) {
    const tie = core.relationships.get(key);
    if (!tie) continue;
    const other = (tie.actorId === me ? tie.otherId : tie.actorId) as PersonId;
    const person = core.people.get(other);
    if (!person?.alive || person.householdId === mine.householdId) continue;
    found.push({ id: other, strength: Number((tie as Json).strength ?? 0) });
  }
  return found.sort((a, b) => b.strength - a.strength).map((row) => row.id);
}

it(`a job's mentor is never cast in the advice scene (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passedOver: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `advice-job-mentor:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const born = await ask(
        "POST",
        `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
      );
      if (born.status !== 200) {
        // A place with no adult living in a household (all in group quarters) cannot start a life.
        passedOver.push(`${where}: no new life: ${born.error ?? born.status}`);
        continue;
      }
      const core = () => benchWorld().core! as CoreState;
      const me = core().playerId as PersonId;
      await ask("POST", `/api/play?${q({ id: me })}`);
      await dayPassingStops();
      const mentors = friendsApart(core(), me).slice(0, 2);
      if (mentors.length < 2) {
        passedOver.push(
          `${where}: the player knows fewer than two people apart`,
        );
        continue;
      }
      const api = coreAPI(core());
      const made: { id: string; mentor: PersonId; seniority: string }[] = [];
      for (const [seniority, mentor] of [
        // The director tells a mentorship at most once in 30 days (`minDaysApart` in director.json), so
        // the second is written a month after the first.
        ["0.57", mentors[0]!],
        ["1", mentors[1]!],
      ]) {
        const recordId = `${WORK_MENTORSHIP}:${me}:${mentor}:${core().date}`;
        // As `reviewMentorship` writes it: the tie (a coworker tie, the mentorship's first hours)
        // and the record naming the new hire and the mentor.
        api.relationship(
          me,
          mentor as PersonId,
          "coworker",
          api.parameter("mentorFirstHours"),
          undefined,
          { cause: "mentorship", sourceId: recordId },
        );
        api.emit({
          id: recordId,
          date: core().date,
          kind: WORK_MENTORSHIP,
          personIds: [me, mentor as PersonId],
          placeId: core().people.get(me)!.placeId,
          publicRecord: false,
          source: {
            tag: "ESTIMATED",
            asOf: core().date,
            citation:
              "A coworker took the player under their wing at work (test case).",
            estimatedFrom:
              "A new hire's job and the eldest coworker at the same employer.",
          },
          facts: {
            organizationId: "test-employer",
            mentorId: mentor as PersonId,
            seniority: seniority as string,
          },
        });
        made.push({
          id: recordId,
          mentor: mentor as PersonId,
          seniority: seniority as string,
        });
        // Days on, so a scene that stops the day, one that waits to be met and the board's pick
        // among them have each had their chance.
        for (let n = 0; n < (seniority === "0.57" ? 33 : 3); n += 1)
          await dayPassingStops();
      }
      const book = benchWorld().director!.ledger.people.get(me)!;
      const problems: string[] = [];
      for (const row of made) {
        // The record and the tie stand: only the scene's route from it is gone.
        if (!core().durableLog.get(row.id))
          problems.push(`${row.id}: the record is gone`);
        const tied = [...(core().relationshipsByPerson.get(me) ?? [])].some(
          (key) => {
            const tie = core().relationships.get(key);
            return (
              tie && (tie.actorId === row.mentor || tie.otherId === row.mentor)
            );
          },
        );
        if (!tied) problems.push(`${row.mentor}: the tie is gone`);
        const staged = book.schedule.filter((entry) =>
          entry.momentId.includes(row.id),
        );
        // No director moment at all: not the advice scene, and not a journal line with no words
        // (CTO, Dec 3: the director's `eventImpacts` row for the job mentorship is deleted, Reader R8).
        if (staged.length)
          problems.push(
            `a job's mentor (seniority ${row.seniority}) staged ${staged.length} director moments: ${staged.map((entry) => `${entry.outcome} ${entry.date} ${entry.bindings.map((bound) => bound.typeKey).join("+") || "no scene"}`).join("; ")}`,
          );
        // A talk with the mentor is the plain talk.
        const opened = await ask(
          "POST",
          `/api/talk/open?${q({ otherId: row.mentor })}`,
        );
        if (opened.sceneMomentId)
          problems.push(
            `a talk with ${row.mentor} (seniority ${row.seniority}) opened a scene`,
          );
        await ask("POST", "/api/talk/leave");
        process.stdout.write(
          `JOB-MENTOR ${where}: seniority ${row.seniority}, ${staged.length} entries staged for it (${staged.map((entry) => `${entry.outcome} ${entry.date}, ${entry.bindings.map((bound) => bound.typeKey).join("+") || "no scene"}`).join("; ") || "none"})\n`,
        );
      }
      expect(problems, where).toEqual([]);
      return;
    }
    expect.fail(`no life held the case: ${passedOver.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);

// The party's mentor still plays the advice scene (the owner's Nov. 24 rule keeps it). A party asks the
// player to run and a seated officeholder of that party takes them under their wing, written as the
// candidacy engine writes it (`writeAsk`, `takeUnderWing`); the next day the director stages the advice
// scene from that ask, cast with that mentor, and stops the day, once. Whether it has words to play is
// the advice lines' own pull request (#11299); this proves the route the scene is called by.
it(`the party's mentor is still cast in the advice scene, once (seed ${seed})`, async () => {
  setBookkeeping(false);
  try {
    const passedOver: string[] = [];
    for (let draw = 0; draw < MAX_DRAWS; draw += 1) {
      const place = drawPlace(seed, `advice-party-mentor:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const born = await ask(
        "POST",
        `/api/newlife?${q({ seed: place.seed, placeKey: place.key })}`,
      );
      if (born.status !== 200) {
        // A place with no adult living in a household (all in group quarters) cannot start a life.
        passedOver.push(`${where}: no new life: ${born.error ?? born.status}`);
        continue;
      }
      const core = () => benchWorld().core! as CoreState;
      const me = core().playerId as PersonId;
      await ask("POST", `/api/play?${q({ id: me })}`);
      await dayPassingStops();
      const api = coreAPI(core());
      const placeId = core().people.get(me)!.placeId;
      const party = partiesHere(api).find((row) =>
        seasonedOfficeholders(api, row.id, placeId).some(
          (held) => held.id !== me,
        ),
      );
      if (!party) {
        passedOver.push(
          `${where}: no party with a seasoned officeholder in town`,
        );
        continue;
      }
      // A real contest the world holds, so the scene names a real seat.
      const contest = (
        api
          .moduleState(ELECTIONS_MODULE_ID)
          .table("contests")
          .rows() as unknown as {
          id: string;
          title: string;
          officeId: string;
        }[]
      ).find((row) => row.officeId);
      if (!contest) {
        passedOver.push(`${where}: no contest in the world`);
        continue;
      }
      joinPartyAs(core(), me, party.id);
      const recordId = `${PARTY_ASKED_EVENT}:${contest.id}:${party.id}:${me}`;
      const chairId = party.leaderId as PersonId;
      api.emit({
        id: recordId,
        date: core().date,
        kind: PARTY_ASKED_EVENT,
        personIds: [me, chairId],
        placeId,
        source: {
          tag: "SOURCED",
          citation: "The party's chair asks the player to run (test case).",
          asOf: core().date,
        },
        facts: {
          askedId: me,
          chairId,
          partyId: party.id,
          party: party.name,
          contestId: contest.id,
          office: contest.title,
          filingDeadline: core().date,
        },
      });
      const mentorId = takeUnderWing(api, me, party.id, recordId);
      if (!mentorId) {
        passedOver.push(
          `${where}: no officeholder took the player under their wing`,
        );
        continue;
      }
      for (let n = 0; n < 3; n += 1) await dayPassingStops();
      const book = benchWorld().director!.ledger.people.get(me)!;
      const advice = book.schedule.filter(
        (entry) =>
          entry.momentId.includes(recordId) &&
          entry.bindings.some((bound) => bound.typeKey === "advice"),
      );
      expect(
        advice.map((entry) => `${entry.outcome} ${entry.date}`),
        `${where}: the party's ask stages the advice scene, once`,
      ).toHaveLength(1);
      const row = advice[0]!.bindings.find(
        (bound) => bound.typeKey === "advice",
      )!;
      expect(
        JSON.stringify(row),
        `${where}: cast with the party's mentor`,
      ).toContain(mentorId);
      // A meeting with that mentor is the plain talk unless the advice scene has words to play:
      // a scene that waits on someone plays in place of the talk (Reader R9, #11360), and a scene
      // with no lines (the outcome is a journal line) never takes the talk.
      const meet = await ask(
        "POST",
        `/api/talk/open?${q({ otherId: mentorId })}`,
      );
      if (advice[0]!.outcome === "journal-line")
        expect(
          meet.sceneMomentId,
          `${where}: a meeting with the party's mentor opened a scene with no lines`,
        ).toBeUndefined();
      expect(
        (meet.lines ?? []).length + (meet.sceneMomentId ? 1 : 0),
        `${where}: the meeting opened nothing to say`,
      ).toBeGreaterThan(0);
      await ask("POST", "/api/talk/leave");
      if (advice[0]!.outcome === "scene-now") {
        // With lines in the bank the scene stops the day: its words are read as the play page reads them.
        const story = await ask(
          "GET",
          `/api/story?${q({ momentId: advice[0]!.momentId })}`,
        );
        process.stdout.write(
          `PARTY-MENTOR words: ${JSON.stringify(story.talk?.state?.text ?? story.narration ?? null)}\n`,
        );
      }
      process.stdout.write(
        `PARTY-MENTOR ${where}: ${party.name}'s ask staged advice once (${advice[0]!.outcome} ${advice[0]!.date}), mentor ${mentorId}\n`,
      );
      return;
    }
    expect.fail(`no life held the case: ${passedOver.join("; ")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
