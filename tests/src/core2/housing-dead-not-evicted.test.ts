/**
 * The dead are not evicted (a playtest told the player of a woman put out
 * after her death). A full person who dies stays on their household's record,
 * so the eviction's record must name only those still living there. Played
 * worlds in places drawn from all 56, each printed with its seed; set
 * GOLDEN_PATH_SEED to reproduce a draw. An edge fixture for the death only: a
 * member of a household in an open eviction case dies as the health engine
 * records a death (not alive, `life.death`, the estate settled), since a
 * natural death seldom falls between a notice and its removal. The notice,
 * the case, the removal and the eviction are the played world's own.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { settleEstate } from "../../../src/core2/estates";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { HOUSING_MODULE_ID } from "../../../src/core2/modules/housing";
import { coreAPI, registerModule } from "../../../src/core2/state";
import type {
  CoreEventInput,
  CoreState,
  PersonId,
} from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 6;
const MONTHS = 18;
const ADULT = 18;

type CaseRow = {
  id: string;
  householdId: string;
  counted: boolean;
  open: boolean;
  stage: string;
};

function die(core: CoreState, id: PersonId): void {
  const api = coreAPI(core);
  const eventId = `life.death:${id}:${core.date}`;
  api.updatePerson(id, { alive: false });
  api.emit({
    id: eventId,
    date: core.date,
    kind: "life.death",
    personIds: [id],
    placeId: core.people.get(id)!.placeId,
    publicRecord: true,
    news: true,
    source: {
      tag: "ESTIMATED",
      asOf: core.date,
      citation: "Test fixture: a death in a household facing eviction.",
      estimatedFrom: "the test",
    },
  });
  settleEstate(api, id, eventId);
}

function play(placeKey: string, worldSeed: string) {
  const world = buildBenchWorld(worldSeed, gameStartDate(), {
    twoLevel: true,
    placeKey,
  });
  const { core } = world;
  const cases = coreAPI(core).moduleState(HOUSING_MODULE_ID).table("cases");
  const died = new Map<string, string>();
  // Read on the day of each eviction: someone put out alive may die later.
  const evictions: {
    event: CoreEventInput;
    living: string[];
    dead: string[];
  }[] = [];
  registerModule(core, {
    id: "test-dead-evicted-probe",
    eventKinds: ["housing.eviction", "life.death"],
    onEvent(_api, event) {
      if (event.kind === "life.death") {
        for (const id of event.personIds) died.set(id, event.date);
        return;
      }
      const caseId = String(event.facts?.caseId);
      const row = cases.get(caseId) as unknown as CaseRow;
      const living = (
        core.households.get(row.householdId)?.memberIds ?? []
      ).filter((id) => core.people.get(id)?.alive);
      evictions.push({
        event,
        living: row.counted ? [] : living,
        dead: event.personIds.filter((id) => died.has(id)),
      });
    },
  });
  // Cases the fixture's death fell in: a household with others still there,
  // and a household of one.
  const shared = new Map<string, string>();
  const alone = new Map<string, string>();
  const seen = new Set<string>();
  const done = () =>
    evictions.some((row) => shared.has(String(row.event.facts?.caseId))) &&
    [...alone.keys()].some((id) => !(cases.get(id) as unknown as CaseRow).open);
  const end = addDays(makeIsoDate(core.date), Math.round(MONTHS * 30.4));
  while (core.date < end && !done()) {
    advanceCore(core, addDays(makeIsoDate(core.date), 2));
    for (const row of [...cases.rows()] as unknown as CaseRow[]) {
      if (row.counted || !row.open || seen.has(row.id)) continue;
      seen.add(row.id);
      const living = (core.households.get(row.householdId)?.memberIds ?? [])
        .map((id) => core.people.get(id))
        .filter((person) => person?.alive)
        .map((person) => person!)
        .sort(
          (a, b) =>
            a.birthDate.localeCompare(b.birthDate) || a.id.localeCompare(b.id),
        );
      if (living.some((person) => person.id === core.playerId)) continue;
      // The youngest dies where an older adult stays to hold the lease.
      const oldest = living[0];
      if (
        !oldest ||
        ageOnDate(makeIsoDate(oldest.birthDate), makeIsoDate(core.date)) < ADULT
      )
        continue;
      const victim = living.at(-1)!.id;
      (living.length > 1 ? shared : alone).set(row.id, victim);
      die(core, victim);
    }
  }
  return { core, cases, died, evictions, shared, alone, done: done() };
}

it("an eviction names those living in the home, never a member who has died", () => {
  setBookkeeping(false);
  try {
    const passed: string[] = [];
    for (let draw = 0; draw < DRAWS; draw++) {
      const place = drawPlace(seed, `dead-evicted-${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const played = play(place.key, place.seed);
      if (!played.done) {
        passed.push(
          `${where}: ${played.shared.size} shared and ${played.alone.size} one-person cases, no eviction of a shared one`,
        );
        continue;
      }
      process.stdout.write(
        `DEAD NOT EVICTED ${where} on ${played.core.date}: ${played.evictions.length} evictions; ${played.shared.size} shared and ${played.alone.size} one-person households with a death in an open case\n`,
      );
      // A household of one that died is never put out: its case closes.
      for (const [caseId, victim] of played.alone) {
        const row = played.cases.get(caseId) as unknown as CaseRow;
        if (row.open) continue;
        expect(row.stage, `${where}: ${caseId} of ${victim}`).toBe("vacated");
      }
      for (const { event, living, dead } of played.evictions) {
        const caseId = String(event.facts?.caseId);
        const at = `${where}: ${event.id} on ${event.date}`;
        expect(dead, `${at} names the dead`).toEqual([]);
        for (const id of living)
          expect(event.personIds, `${at} leaves out ${id}`).toContain(id);
        if (played.shared.has(caseId)) {
          expect(living.length, at).toBeGreaterThan(0);
          process.stdout.write(
            `DEAD NOT EVICTED ${at}: ${played.shared.get(caseId)} died ${played.died.get(played.shared.get(caseId)!)}; named ${event.personIds.join(", ")}\n`,
          );
        }
      }
      return;
    }
    expect.fail(`No drawn place held the case:\n${passed.join("\n")}`);
  } finally {
    setBookkeeping(true);
  }
}, 1_500_000);
