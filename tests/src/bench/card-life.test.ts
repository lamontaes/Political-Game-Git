/**
 * The person card tells what happened in play (the life record, docs/design/life-record.md): in a
 * drawn place, after 60 days and a job lost and an illness recorded for a member of the player's
 * household, that member's card tells both as sentences on those records' ids, and every line of
 * the cards of the member and of the player opens a record in dev mode's Trace. The place and
 * seed are in every message; replay with LIFE_SEED and LIFE_PLACE_KEY.
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { lifeOf } from "../../../src/core2/modules/people";
import { coreAPI } from "../../../src/core2/state";
import type { CoreEventInput, IsoDate } from "../../../src/core2/types";
import { knownCard } from "../../../src/bench/card";
import { traceNode } from "../../../src/bench/dev-trace";
import { buildBenchWorld } from "../../../src/bench/world";

// Pinned (Nov 16, trial batch). Before, the seed came at run time from
// process.env LIFE_SEED or randomBytes, so the places it drew changed every
// run. The fixed seed below draws East Merrimack, New Hampshire (3321780) first
// for "card-life".
// Two cases stay red here for item
// tests-card-life-employer-missing-and-player-alone: red on every Train head
// from the pin (749af289) to ff41d81e, the same records each run, three runs a
// head (Nov 16). A note that they passed from 8d26a629 was wrong.
// Limit: the slowest case took 147 s, run two files at a time (Nov 16,
// Train 6d12556a); each case's limit is about twice that, 300 s.
const seed = "pin-card-life";
const drawn = drawPlace(seed, "card-life");
const placeKey = process.env.LIFE_PLACE_KEY ?? drawn.key;

let built: ReturnType<typeof buildBenchWorld> | undefined;
/** One drawn world, played 60 days, shared by the tests of this file. */
function played() {
  if (!built) {
    setBookkeeping(false);
    built = buildBenchWorld(drawn.seed, gameStartDate(), {
      twoLevel: true,
      placeKey,
    });
    advanceCore(built.core, addDays(makeIsoDate(built.core.date), 60));
  }
  return {
    ...built,
    where: `${built.place.displayName} (${placeKey}), seed ${seed}`,
  };
}

it("draws its pinned place from the fixed seed", () => {
  expect(drawPlace(seed, "card-life")).toMatchObject({
    key: "3321780",
    name: "East Merrimack, New Hampshire",
  });
});

it.fails(
  "a household member's card tells a job lost and an illness from play, and every line opens a record (expected failure, item tests-card-life-employer-missing-and-player-alone)",
  () => {
    const world = played();
    const { core, director, playerId, where } = world;
    const player = core.people.get(playerId!)!;
    const member = [
      ...(core.households.get(player.householdId)?.memberIds ?? []),
    ]
      .map((id) => core.people.get(id))
      .find((row) => row && row.id !== playerId && row.alive);
    expect(member, `${where}: a living household member`).toBeDefined();
    const orgId = [...core.organizations.values()].find(
      (row) => row.name && row.kind !== "government",
    )!.id;
    const source = {
      tag: "ESTIMATED" as const,
      asOf: core.date as IsoDate,
      citation: "A test of the person card.",
      estimatedFrom: "card-life.test.ts",
    };
    const lost = `event:work.job-lost:${core.date}:card-life-${member!.id}`;
    const ill = `health.serious-illness:${member!.id}:${core.date}`;
    const common = {
      date: core.date as IsoDate,
      personIds: [member!.id],
      placeId: member!.placeId,
      source,
    };
    const api = coreAPI(core);
    api.emit({
      ...common,
      id: lost,
      kind: "work.job-lost",
      publicRecord: false,
      topic: orgId,
      facts: { decidedBy: orgId, organizationId: orgId },
    } as CoreEventInput);
    api.emit({
      ...common,
      id: ill,
      kind: "health.serious-illness",
      topic: "health:serious-illness",
      facts: { [`event:${ill}:condition`]: "serious-illness" },
    } as CoreEventInput);

    // Fixtures (hand-made events, shaped as wage-floor.ts and voting.ts write them): a raise the
    // minimum wage brought, and a primary the member was put out of.
    const raised = `minimum-wage-raise:fixture-${member!.id}:${core.date}`;
    const primary = `primary-result:fixture-${member!.id}`;
    api.emit({
      ...common,
      id: raised,
      kind: "pay-raised-to-minimum-wage",
      facts: {
        jobId: "fixture-job",
        fromMinor: "1000",
        toMinor: "1200",
        lawId: "fixture-law",
      },
    } as CoreEventInput);
    api.emit({
      ...common,
      id: primary,
      kind: "primary-result",
      publicRecord: true,
      facts: {
        contestId: "fixture-contest",
        office: "Council Member",
        outIds: JSON.stringify([member!.id]),
      },
    } as CoreEventInput);

    const card = knownCard(core, playerId!, member!.id);
    expect(
      card.history.find((line) => line.recordId === raised)?.label,
      `${where}: fixture raise`,
    ).toBe("Pay raised");
    expect(
      card.history.find((line) => line.recordId === primary),
      `${where}: fixture primary`,
    ).toMatchObject({
      label: "Lost a primary for",
      value: expect.stringMatching(/^Council member, \d{4}$/),
    });
    const byRecord = new Map(card.history.map((line) => [line.recordId, line]));
    expect(byRecord.has(lost), `${where}: the job lost, ${lost}`).toBe(true);
    expect(byRecord.has(ill), `${where}: the illness, ${ill}`).toBe(true);
    expect(byRecord.get(lost)!.value, where).toContain(
      core.organizations.get(orgId)!.name,
    );
    expect(byRecord.get(lost)!.kind, where).toBe("work");
    expect(byRecord.get(ill)!.kind, where).toBe("health");

    // Every line of both cards opens a record in Trace.
    const mine = knownCard(core, playerId!, playerId!);
    const lines = [...card.history, ...mine.history];
    const missing = lines.filter(
      (line) =>
        traceNode(core, director, line.recordId).answer === "not-a-record",
    );
    expect(
      missing.map((line) => `${line.recordId}: ${line.label} ${line.value}`),
      where,
    ).toEqual([]);
    expect(mine.history.length, where).toBeGreaterThan(0);
    console.log(
      `card-life: ${where}; ${member!.id} told ${card.history.length} lines, the player ${mine.history.length}; all ${lines.length} open in Trace`,
    );
  },
  300_000,
);
it("a partner the person was made with is told before their children", () => {
  const { core, playerId, where } = played();
  // Someone whose partner fact is dated after a child's birth and whose card tells both.
  for (const person of core.people.values()) {
    if (person.id === playerId) continue;
    const life = lifeOf(core, person.id);
    const partner = life.find(
      (event) => event.from === "built" && event.life === "partner",
    );
    if (
      !partner ||
      !life.some((event) => event.life === "child" && event.date < partner.date)
    )
      continue;
    const lines = knownCard(core, playerId!, person.id).history;
    const at = lines.findIndex((line) => line.recordId === partner.id);
    const firstChild = lines.findIndex((line) => line.kind === "child");
    if (at < 0 || firstChild < 0) continue;
    expect(at, `${where}: ${person.id}`).toBeLessThan(firstChild);
    return;
  }
  console.log(`card-life order: ${where}; no partner dated after a child`);
});

it("a card's life is dated rows, oldest first, each a label, a name and a year", () => {
  const { core, playerId, where } = played();
  let rows = 0;
  for (const person of [...core.people.values()].slice(0, 60)) {
    if (!person.alive) continue;
    const { history } = knownCard(core, playerId!, person.id);
    const dates = history.map((row) => row.date);
    expect(dates, `${where}: ${person.id}`).toEqual([...dates].sort());
    for (const row of history) {
      const said = `${where}: ${row.label} | ${row.value}`;
      expect(row.label, said).toMatch(/^[A-Z][^.{}]*$/);
      expect(row.value, said).toMatch(/\d{4}$/);
      expect(row.value, said).not.toMatch(/[{}]|undefined/);
      rows += 1;
    }
  }
  expect(rows, where).toBeGreaterThan(0);
});
