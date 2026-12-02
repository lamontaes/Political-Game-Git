/**
 * Congress's committees (Dec 1 wave, Congress): in a drawn place's played world,
 * every committee seats the chamber's majority party with more than half its
 * seats and its chair, and every question Congress may file on goes to a
 * subject committee its subject names, not to the fallback by omission. A
 * played year then prints the acts it made and the stage where each failed
 * bill stopped; no count of laws is asserted. The place and seed are in every
 * message; replay with CONGRESS_SEED.
 */
import { createHash, randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import questionPowers from "../../../data/research/powers-catalog/question-powers.json" with { type: "json" };
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  COMMITTEES,
  committeeForSection,
  committeeTopics,
  topicOf,
} from "../../../src/core2/legislature-committees";
import { committeeRoster } from "../../../src/core2/modules/leadership";
import {
  FEDERAL_HOUSE,
  FEDERAL_SENATE,
  LEGISLATURE_MODULE_ID,
  chambersOf,
  members,
  memberKey,
  type BillRow,
  type CommitteeRecord,
} from "../../../src/core2/modules/legislature";
import { partySide } from "../../../src/core2/party-sides";
import { coreAPI } from "../../../src/core2/state";

const base = process.env.CONGRESS_SEED ?? randomBytes(8).toString("hex");

it("every federal question reaches a committee its subject names", () => {
  const topics = new Set(COMMITTEES.flatMap((id) => [...committeeTopics(id)]));
  const questions = Object.keys(
    (questionPowers as unknown as { questions: Record<string, unknown> })
      .questions,
  ).filter(
    (id) =>
      id.startsWith("us-federal-positions:") ||
      id.startsWith("us-tax-terms:federal."),
  );
  expect(questions.length).toBeGreaterThan(20);
  const unrouted = questions.filter((id) => !topics.has(topicOf(id)));
  expect(
    unrouted,
    "federal questions whose topic no committee hears (they fall to the fallback)",
  ).toEqual([]);
  // The three subjects the Dec 1 count found every federal bill sent to the fallback.
  expect(
    committeeForSection({
      kind: "policy-question",
      question:
        "us-federal-positions:labor-commerce.raise-federal-minimum-wage",
    }),
  ).toBe("labor-commerce");
  expect(
    committeeForSection({
      kind: "policy-question",
      question: "us-federal-positions:tax.raise-top-income-tax-rate",
    }),
  ).toBe("finance");
  expect(
    committeeForSection({
      kind: "policy-question",
      question:
        "us-federal-positions:energy-environment.limit-power-plant-carbon",
    }),
  ).toBe("environment");
});

it(`Congress's committees are led by the chamber's majority, and a year ends with an act in force or names where every bill stopped (seed ${base})`, () => {
  const was = setBookkeeping(false);
  try {
    // Three drawn places; the first whose Senate is within a few seats of even is the case that matters
    // (a wide majority never runs out of members), and the others are checked all the same.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const seed = createHash("sha256")
        .update(`${base}:${attempt}`)
        .digest("hex");
      const place = drawPlace(seed, "congress-committees");
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      process.stdout.write(
        `congress-committees: ${where}, CONGRESS_SEED=${base} attempt ${attempt}\n`,
      );
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      for (const chamber of [FEDERAL_HOUSE, FEDERAL_SENATE]) {
        const seated = members(api, chamber);
        // The majority is a side (the engine groups parties into sides), not one party's name.
        const side = new Map(
          seated.map((t) => [memberKey(t), partySide(t.party)]),
        );
        const count = new Map<number, number>();
        for (const t of seated)
          count.set(
            partySide(t.party),
            (count.get(partySide(t.party)) ?? 0) + 1,
          );
        const ranked = [...count.entries()].sort((a, b) => b[1] - a[1]);
        // A chamber split evenly has no majority side to seat.
        if (ranked.length < 2 || ranked[0]![1] === ranked[1]![1]) continue;
        const majority = ranked[0]![0];
        for (const committee of COMMITTEES) {
          const roster = committeeRoster(api, chamber, committee);
          expect(roster, `${where} ${chamber} ${committee}`).not.toBeNull();
          const held = roster!.memberIds.filter(
            (id) => side.get(id) === majority,
          ).length;
          expect(
            held * 2,
            `${where}: side ${majority} (${ranked[0]![1]} of ${seated.length}) holds ${held} of ${roster!.memberIds.length} seats on ${chamber} ${committee}`,
          ).toBeGreaterThan(roster!.memberIds.length);
          expect(
            side.get(roster!.chairId),
            `${where}: chair of ${chamber} ${committee}`,
          ).toBe(majority);
        }
      }
      if (attempt > 0) continue;
      // A played year: an act of Congress in force, or the stage where every bill stopped.
      advanceCore(core, addDays(makeIsoDate(core.date), 365));
      const table = (name: string) =>
        api
          .moduleState(LEGISLATURE_MODULE_ID)
          .table(name)
          .rows() as unknown as unknown[];
      const bills = (table("bills") as BillRow[]).filter(
        (b) =>
          b.bodyOfficeId === FEDERAL_HOUSE || b.bodyOfficeId === FEDERAL_SENATE,
      );
      const committees = table("committees") as CommitteeRecord[];
      const inForce = bills.filter((b) =>
        ["signed", "overridden", "enacted"].includes(b.status),
      );
      const stopped: Record<string, number> = {};
      for (const b of bills.filter((x) => x.status === "failed")) {
        const at = chambersOf(api, b)[b.chambersPassed?.length ?? 0] ?? "?";
        const c = committees.find((x) => x.billId === b.id && x.chamber === at);
        const stage = b.moot
          ? "moot"
          : c && !c.reported
            ? `${at} committee`
            : `${at} floor`;
        stopped[stage] = (stopped[stage] ?? 0) + 1;
      }
      process.stdout.write(
        `congress-committees: ${where}: ${bills.length} federal bills formed, ${inForce.length} acts in force after a year; failed bills stopped at ${JSON.stringify(stopped)}\n`,
      );
    }
  } finally {
    setBookkeeping(was);
  }
}, 900_000);
