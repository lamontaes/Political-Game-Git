// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import controls from "../../../src/bench/data/controls.json" with { type: "json" };
import { deskView, ordersView } from "../../../src/bench/office";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { appointmentsIn } from "../../../src/core2/modules/executive";
import { lawChain } from "../../../src/core2/modules/laws";
import { townHallById } from "../../../src/core2/modules/bodies-reads";
import {
  dutiesAhead,
  factsOf,
  officeActsOf,
  officeHost,
  type Duty,
  type DutyFacts,
  type DutyKind,
  type FactKey,
} from "../../../src/core2/modules/office-day";
import { DUTY_ORDER, dutiesToday } from "../../../src/core2/office-day-duties";
import { coreAPI } from "../../../src/core2/state";
import {
  fileABill,
  leaveAll,
  playAs,
  playDays,
  type OfficePlay,
} from "../../support/office-play";

// A question came up as a title and two buttons: nothing said who it was
// about, why now or what a yes would do (CTO, Dec 22). Those facts are read
// from the records once, and these check them against what the duty then does.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/** Duties whose facts are not gathered yet, each with why (SG-OFFICE-duty-facts-local). */
const NOT_YET: Readonly<Record<string, string>> = Object.fromEntries([
  ...[
    "floor-session",
    "committee",
    "interim-committee",
    "caucus",
    "district-office",
    "state-of-the-state",
    "executive-order",
    "appointment",
    "budget-proposal",
    "legislative-leaders",
    "clemency",
  ].map((kind) => [kind, "a state office's day"]),
  ...[
    "chamber-session",
    "daily-brief",
    "budget-request",
    "joint-address",
    "nomination",
    "nominations",
    "nomination-vote",
  ].map((kind) => [kind, "a federal office's day"]),
]);

const of = (facts: DutyFacts, key: FactKey) =>
  [...facts.subject, ...facts.about, ...facts.why, ...facts.changes].filter(
    (row) => row.key === key,
  );

/** Who or what, and at least one thing it is about, a reason for its day or something it changes: never a bare title. */
function says(facts: DutyFacts, where: string) {
  // Office hours nobody booked are about no one yet.
  if (facts.kind !== "office-hours")
    expect(facts.subject.length, `${where}: about what`).toBeGreaterThan(0);
  expect(
    facts.about.length + facts.why.length + facts.changes.length,
    `${where}: only a title`,
  ).toBeGreaterThan(0);
  for (const row of [
    ...facts.subject,
    ...facts.about,
    ...facts.why,
    ...facts.changes,
  ])
    // A stranger the job search found has no record of work or ties to read.
    if (row.key !== "candidate")
      expect(row.recordIds.length, `${where}: ${row.key}`).toBeGreaterThan(0);
}

/** A head whose job the mayor fills dies, so the job is open. */
function openAJob({ core, personId }: OfficePlay): boolean {
  const api = coreAPI(core);
  const row = appointmentsIn(api, lawChain(api).townPlaceId).find(
    (each) =>
      each.appointedBy === personId &&
      core.people.get(each.holderId as never)?.alive,
  );
  const head = row && core.people.get(row.holderId as never);
  if (!head) return false;
  Object.assign(head, { alive: false, diedOn: makeIsoDate(core.date) });
  if (head.jobId) api.endJob(head.jobId, `died:${core.date}`);
  return true;
}

describe("what is on record about a duty", () => {
  it("covers every kind a calendar can name, or says why not yet", () => {
    const covered = new Set<string>([
      ...DUTY_ORDER,
      "office-hours-with",
      "desk",
    ]);
    for (const kind of Object.keys(controls.officeDuties.lines))
      expect(
        covered.has(kind) !== kind in NOT_YET,
        `${kind}: covered, or listed with why not`,
      ).toBe(true);
  });

  it(`says who, why and what changes, and the duty then does it (draw ${seed})`, () => {
    const seen = new Map<DutyKind | "desk", string>();
    const wanted: readonly (DutyKind | "desk")[] = [
      "town-hall",
      "state-of-the-city",
      "name-department-head",
      "talk-to-colleague",
    ];
    const passed: string[] = [];
    for (
      let draw = 0;
      draw < 4 && !wanted.every((kind) => seen.has(kind));
      draw += 1
    ) {
      const play = playAs("mayor", `${seed}:${draw}`);
      const { core, personId, where } = play;
      const api = coreAPI(core);
      fileABill(play);
      // Every kind with a day ahead of it, as the calendar would ask.
      const look = () => {
        for (const duty of dutiesAhead(api, officeHost, personId)) {
          const facts = factsOf(api, duty);
          says(facts, `${where}: ${duty.kind} on ${duty.date}`);
          if (!seen.has(duty.kind)) seen.set(duty.kind, where);
        }
        for (const bill of deskView(core)) {
          says(bill.facts, `${where}: ${bill.number}`);
          expect(of(bill.facts, "sets").length, where).toBeGreaterThan(0);
          seen.set("desk", where);
        }
      };
      look();
      openAJob(play);
      const before = new Map<string, { duty: Duty; facts: DutyFacts }>();
      for (let days = 0; days < 14; days += 1) {
        look();
        before.clear();
        for (const duty of dutiesToday(api, officeHost, personId))
          before.set(duty.kind, { duty, facts: factsOf(api, duty) });
        const today = core.date;
        playDays(play, 1, () => {
          // The stop carries the same facts the calendar had.
          for (const item of ordersView(core))
            if (item.kind === "duty")
              says(item.facts!, `${where}: the stop for ${item.order}`);
          leaveAll(play);
        });
        const acts = officeActsOf(api, personId).filter(
          (act) => act.date === today,
        );
        const hall = acts.find((act) => act.kind === "town-hall");
        const told = before.get("town-hall");
        if (hall && told) {
          const held = townHallById(api, hall.recordId)!;
          expect(
            of(told.facts, "question").map((row) => row.name),
            `${where}: what was asked`,
          ).toEqual(held.questions.map((row) => row.question));
        }
        const named = acts.find((act) => act.kind === "name-department-head");
        const asked = before.get("name-department-head");
        if (named && asked && !named.detail.includes(";"))
          expect(
            of(asked.facts, "named")[0]?.personId,
            `${where}: who was named`,
          ).toBe(named.detail);
        const spoke = acts.find((act) => act.kind === "state-of-the-city");
        const planned = before.get("state-of-the-city");
        if (spoke && planned)
          expect(spoke.detail, `${where}: the address`).toContain(
            of(planned.facts, "argues")[0]!.name!,
          );
      }
      passed.push(where);
    }
    process.stdout.write(
      `duty facts: ${[...seen].map(([kind, where]) => `${kind}: ${where}`).join("\n  ")}\n`,
    );
    for (const kind of wanted)
      expect([...seen.keys()], `${kind} in ${passed.join("; ")}`).toContain(
        kind,
      );
  }, 300_000);
});
