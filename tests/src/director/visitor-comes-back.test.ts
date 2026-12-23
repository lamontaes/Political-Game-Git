// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { workVisitNow } from "../../../src/core2/modules/constituent-cases";
import {
  searchReasonOf,
  wordsWeighedFor,
} from "../../../src/core2/modules/jobs";
import { coreAPI } from "../../../src/core2/state";
import circumstances from "../../../src/director/data/circumstances.json" with { type: "json" };
import situations from "../../../src/director/data/situation-types.json" with { type: "json" };
import { playDays, type OfficeRole } from "../../support/office-play";
import {
  answerVisit,
  caseOf,
  returnsOf,
  VISIT_ENDINGS,
  workVisits,
} from "../../support/visit-play";

// Somebody out of work came to your office hours. They come back because of how
// that visit ended: the same visitor, told two different things on the same day,
// comes back on a different day for a different reason, or doesn't and the game
// says why.
const seed = process.env.VISITOR_BACK_SEED ?? randomBytes(8).toString("hex");
const ROLES: readonly OfficeRole[] = ["council", "mayor"];
const MAX_DRAWS = 12;
// The first office hours of a new game are inside its first weeks.
const DAYS_TO_A_VISIT = 40;
// Past the last day a refused visitor can be back.
const DAYS_AFTER = 64;

/** One town played to its first visitor who would come again, one answer, and what the game did about it. */
function played(role: OfficeRole, town: string, endingId: string) {
  const { play, visits } = workVisits(role, town, DAYS_TO_A_VISIT);
  const api = coreAPI(play.core);
  const visit = visits.find(
    (row) => workVisitNow(api, row.approachId)?.wouldCome,
  );
  if (!visit) return null;
  // Asking for work is looking for it, before any answer.
  const search = searchReasonOf(api, visit.visitorId);
  const reply = answerVisit(visit, endingId);
  playDays(play, DAYS_AFTER);
  return {
    where: play.where,
    visitorId: visit.visitorId,
    date: visit.date,
    search,
    status: caseOf(visit).status,
    openings: wordsWeighedFor(api, visit.visitorId).map((row) => ({
      date: row.date,
      job: row.occupation,
      rank: row.rank,
      rankWithoutWord: row.rankWithoutWord,
      applicants: row.applicants,
    })),
    ...returnsOf(visit, reply),
  };
}

/** When they were back, or why they weren't. */
const outcome = (run: NonNullable<ReturnType<typeof played>>) =>
  run.called.length
    ? run.called.map((back) => back.date)
    : run.turnedDown.map((row) => row.reason);

it(`brings the same visitor back differently for a yes and a no, seed ${seed}`, () => {
  const passed: string[] = [];
  let towns = 0;
  let called = 0;
  let weighed = 0;
  for (let draw = 0; draw < MAX_DRAWS && (towns < 3 || !weighed); draw += 1) {
    const town = `${seed}:${draw}`;
    const role = ROLES[draw % ROLES.length]!;
    const yes = played(role, town, "will-call");
    if (!yes) {
      passed.push(town);
      continue;
    }
    const no = played(role, town, "cant-help")!;
    const told = `${yes.where}\nyes ${JSON.stringify(yes)}\nno ${JSON.stringify(no)}`;
    console.log(told);
    expect([no.visitorId, no.date], told).toEqual([yes.visitorId, yes.date]);
    expect([yes.search, no.search], told).not.toContain(null);
    // A yes puts them in front of employers; a no puts in no word.
    weighed += yes.openings.length;
    expect(no.openings, told).toEqual([]);
    // Both answers leave something different on record.
    expect([yes.status, no.status], told).toEqual(["helped", "declined"]);
    // Each is called back, or turned down with its reason; and not alike.
    for (const run of [yes, no]) {
      expect(run.called.length + run.turnedDown.length, told).toBeGreaterThan(
        0,
      );
      for (const back of run.called)
        expect(back.who, told).toEqual([yes.visitorId]);
    }
    expect(outcome(yes), told).not.toEqual(outcome(no));
    if (yes.called.length) called += 1;
    towns += 1;
  }
  expect(
    towns,
    `Seed ${seed}: visitors out of work in ${towns} towns, none in ${passed.join(", ")}`,
  ).toBeGreaterThanOrEqual(3);
  expect(
    weighed,
    `Seed ${seed}: no opening weighed anyone in ${towns} towns`,
  ).toBeGreaterThan(0);
  expect(
    called,
    `Seed ${seed}: nobody came back after a yes in ${towns} towns`,
  ).toBeGreaterThan(0);
}, 1_800_000);

it("has a return for every way the visit can end, each on its own days", () => {
  const type = situations.types.find(
    (row) => row.key === "visitor-comes-back",
  )!;
  const rows = circumstances.rows.filter((row) =>
    row.id.startsWith("visitor-back-"),
  );
  expect(type.purpose).toBe("visitor-comes-back");
  for (const { id } of VISIT_ENDINGS)
    expect(
      rows.filter((row) => JSON.stringify(row).includes(`"${id}"`)).length,
      id,
    ).toBeGreaterThan(0);
});
