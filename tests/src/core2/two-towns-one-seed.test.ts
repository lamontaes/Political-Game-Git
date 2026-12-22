/**
 * A world is the same whatever was opened before it in the same process
 * (Cadwell, Georgia counted 1,153 votes opened alone and 1,116 opened after
 * Rohnert Park, California on one seed). The century from 1925 runs the
 * played town's own offices, its state's legislature and its last sitting, so
 * two towns on one seed are two runs. Two places drawn from all 56, in
 * different states; GOLDEN_PATH_SEED reproduces a run.
 */
import { createHash, randomBytes } from "node:crypto";
import { expect, it, vi } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { placePopulation } from "../../../src/core2/gov-rules/place-population";

const SEED = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
/** Small towns open fastest, and the rule does not turn on a town's size. */
const MOST_PEOPLE = 3_000;

function drawTown(purpose: string, not?: string) {
  for (let draw = 0; draw < 200; draw += 1) {
    const place = drawPlace(`${SEED}:${draw}`, purpose);
    const people = placePopulation(place.key, SEED) ?? 0;
    if (place.state !== not && people > 0 && people <= MOST_PEOPLE)
      return place;
  }
  throw new Error(`seed ${SEED}: no small town drawn for ${purpose}`);
}

/** The game's code loaded afresh: nothing any world left behind is in it. */
async function freshGame() {
  vi.resetModules();
  const [world, bookkeeping, start, snapshot, state, officials, policy] =
    await Promise.all([
      import("../../../src/bench/world"),
      import("../../../src/core2/bookkeeping"),
      import("../../../src/core2/game-start"),
      import("../../../src/core2/snapshot"),
      import("../../../src/core2/state"),
      import("../../../src/core2/modules/officials"),
      import("../../../src/core2/policy-answers"),
    ]);
  bookkeeping.setBookkeeping(false);
  const open = (seed: string, placeKey: string) =>
    world.buildBenchWorld(seed, start.gameStartDate(), {
      twoLevel: true,
      placeKey,
    }).core;
  type Core = ReturnType<typeof open>;
  /** Every table and record a world keeps, each as one short hash. */
  const records = (core: Core) => {
    const hash = (value: unknown) =>
      createHash("sha256")
        .update(JSON.stringify(snapshot.encode(value)))
        .digest("hex")
        .slice(0, 12);
    const kept = snapshot.worldRecords(core);
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(kept.core))
      // The log of which shortcuts ran: a price table two worlds on one seed
      // share is worked out, and its shortcuts logged, in the first alone.
      if (key !== "stopgapHits") out[`core:${key}`] = hash(value ?? null);
    for (const [id, store] of kept.modules)
      for (const [name, rows] of Object.entries(store.snapshot()))
        out[`${id}:${name}`] = hash(rows ?? null);
    for (const [id, part] of Object.entries(kept.parts))
      out[`part:${id}`] = hash(part ?? null);
    return out;
  };
  /** What the Senate's parties and wings make of a bill on two questions. */
  const senate = (core: Core, order: readonly [number, number]) => {
    const api = state.coreAPI(core);
    const stances = order.map((at) => ({
      question: Object.keys(policy.POLICY_QUESTIONS)[at]!,
      position: 1,
    }));
    return officials
      .allOfficials(api)
      .filter((row) => row.bodyKind === "us-senate" && row.ended === null)
      .sort((a, b) => a.seatId.localeCompare(b.seatId))
      .map((row) => {
        const parts = officials.officialParts(api, row, stances);
        return parts.party + parts.wing;
      });
  };
  return { open, records, senate };
}

it(`opens a town the same alone and after another town on its seed (seed ${SEED})`, async () => {
  const town = drawTown("two-towns-second");
  const first = drawTown("two-towns-first", town.state);
  const where = `${town.name} (${town.key}) after ${first.name} (${first.key}), world seed ${SEED}`;
  console.log(`two-towns-one-seed: ${where}`);
  const fresh = await freshGame();
  const alone = fresh.records(fresh.open(SEED, town.key));
  const game = await freshGame();
  game.open(SEED, first.key);
  const after = game.records(game.open(SEED, town.key));
  expect(Object.keys(alone).length, where).toBeGreaterThan(100);
  expect(
    Object.keys({ ...alone, ...after }).filter((k) => alone[k] !== after[k]),
    `${where}: these records differ`,
  ).toEqual([]);
}, 900_000);

it(`reads a chamber's parties from its own world when two worlds stand on one date (seed ${SEED})`, async () => {
  const town = drawTown("two-worlds");
  const game = await freshGame();
  const one = game.open(`${SEED}:one`, town.key);
  const two = game.open(`${SEED}:two`, town.key);
  // The same two questions in either order are one bill, read twice: the
  // first time the second world is asked first, the second time it is asked
  // after the other world has answered.
  const own = game.senate(two, [0, 1]);
  const other = game.senate(one, [1, 0]);
  const after = game.senate(two, [1, 0]);
  expect(own.length, town.name).toBeGreaterThan(50);
  expect(other, town.name).not.toEqual(own);
  after.forEach((value, i) => expect(value, town.name).toBeCloseTo(own[i]!, 9));
}, 900_000);
