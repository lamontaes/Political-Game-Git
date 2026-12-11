/**
 * A published figure moves nothing in the world (AGENTS.md, "Everything comes
 * from the simulation": "A line is a pin if the world's value would change when
 * the published figure changes"; owner, Dec 7, 2026: "No real figures in my
 * game. Every number comes from the world's own simulation, run from 1925").
 *
 * One place drawn from all 56 on a seed nobody chose (PUBLISHED_SEED to
 * reproduce) opens twice on the same seed: once as it is, and once with every
 * number in every real-source table the game reads changed (data/research,
 * data/source and data/tables, read through an import or the data reader),
 * except the tables tests/guards/real-tables-in-play.json keeps under an owner
 * ruling (law in force, the map, a relationship's strength, words) and the
 * ones it lists as still being deleted. The two worlds' records must be the
 * same, table for table. A world that reads a real table the list doesn't name
 * fails too, with the table named.
 *
 * tests/src/core2/realistic-not-real.test.ts checks that a world's figures
 * differ from the published ones; this checks that the world made them.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import type { RecordProof } from "../../../src/bench/dev-proof";
import { drawPlace, type DrawnPlace } from "../../../scripts/core2-year/place";
import {
  isRealTable,
  listed,
  realTableReads,
  realTablesList,
  ROOT,
} from "../../guards/real-tables-scan";

const seed = process.env.PUBLISHED_SEED ?? randomBytes(8).toString("hex");
const list = realTablesList();
/** Tables whose numbers may move the world: kept by a ruling, or still being deleted. */
const mayMove = (table: string) =>
  listed(table, list.kept) || listed(table, list.stillRead);

/** Keys that name a thing or a year rather than hold a figure. */
const NAMES = /(^|[a-z])(year|Year|id|Id|code|Code|geoid|Geoid|fips|Fips)$/;

/** A different figure in every place a number stands: a third larger, whole numbers kept whole. */
function changed(value: unknown, key = ""): unknown {
  if (typeof value === "number")
    return NAMES.test(key) || !Number.isFinite(value)
      ? value
      : Number.isInteger(value)
        ? Math.round(value * 1.3) + (value === 0 ? 0 : 1)
        : value * 1.3;
  if (Array.isArray(value)) return value.map((item) => changed(item, key));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, inner]) => [k, changed(inner, k)]),
    );
  return value;
}

/** Changes an imported table where it stands, so every reader sees the change. */
function changeInPlace(value: Record<string, unknown> | unknown[]): void {
  for (const [k, inner] of Object.entries(value)) {
    const next =
      inner && typeof inner === "object"
        ? (changeInPlace(inner as Record<string, unknown>), inner)
        : changed(inner, Array.isArray(value) ? "" : k);
    (value as Record<string, unknown>)[k] = next;
  }
}

/** The real tables the game imports whose numbers may not move the world. */
const importedToChange = [...realTableReads().keys()].filter(
  (table) => table.endsWith(".json") && !mayMove(table),
);

interface Opened {
  readonly proof: RecordProof;
  readonly read: ReadonlySet<string>;
}

/** Opens the place in a fresh copy of the game, with its real tables changed or as they are. */
async function open(
  place: DrawnPlace,
  worldSeed: string,
  change: boolean,
): Promise<Opened> {
  vi.resetModules();
  const read = new Set<string>();
  const data = await import("../../../src/core2/reference/lazy-data");
  const previous = data.setJsonDataReader((url) => {
    const table = path
      .relative(ROOT, fileURLToPath(url))
      .split(path.sep)
      .join("/");
    const rows = JSON.parse(readFileSync(url, "utf8")) as unknown;
    if (!isRealTable(table)) return rows;
    read.add(table);
    return change && !mayMove(table) ? changed(rows) : rows;
  });
  try {
    if (change)
      for (const table of importedToChange) {
        const imported = (await import(path.join(ROOT, table))) as {
          default: Record<string, unknown>;
        };
        changeInPlace(imported.default);
      }
    const { buildBenchWorld } = await import("../../../src/bench/world");
    const { recordProof } = await import("../../../src/bench/dev-proof");
    const { setBookkeeping } = await import("../../../src/core2/bookkeeping");
    const { gameStartDate } = await import("../../../src/core2/game-start");
    const { advanceCore } = await import("../../../src/core2/life");
    const { addDays, makeIsoDate } =
      await import("../../../src/core2/kernel/dates");
    setBookkeeping(false);
    const { core } = buildBenchWorld(worldSeed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 2));
    return { proof: recordProof(core, { rows: true }), read };
  } finally {
    data.setJsonDataReader(previous);
  }
}

it(`a changed published figure moves nothing in a played world (seed ${seed})`, async () => {
  // A town whose adults all live in group quarters has no one to play: a new
  // game passes over it, so this test does too, and names the places it passed.
  const passedOver: string[] = [];
  let base: Opened | undefined;
  let place = drawPlace(seed, "published-figures-move-nothing");
  for (let draw = 0; draw < 8 && !base; draw += 1) {
    place = drawPlace(
      draw ? `${seed}:${draw}` : seed,
      "published-figures-move-nothing",
    );
    try {
      base = await open(place, place.seed, false);
    } catch (error) {
      // A fresh copy of the game has its own NoPlayerHereError class.
      if (!(error instanceof Error && "adultsInQuarters" in error)) throw error;
      passedOver.push(`${place.name} (${place.key})`);
    }
  }
  if (!base)
    throw new Error(`No drawn place had a player: ${passedOver.join("; ")}`);
  const where = `${place.name} (${place.key}), seed ${place.seed}`;

  const unlisted = [...base.read].filter((table) => !mayMove(table)).sort();
  expect(unlisted, `${where}: real tables read with no entry`).toEqual([]);

  const head = await open(place, place.seed, true);
  const { compareProofs } = await import("../../../src/bench/dev-proof");
  const moved = compareProofs(base.proof, head.proof).map(
    (difference) =>
      `${difference.table}: ${difference.differingIds ?? "all"} records, first ${difference.firstId ?? "-"}`,
  );
  expect(moved, `${where}: records that moved with a published figure`).toEqual(
    [],
  );
}, 1_200_000);
