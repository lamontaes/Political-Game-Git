import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  listed,
  realTableReads,
  realTablesList,
  ROOT,
} from "./real-tables-scan";

/**
 * No real figures in the game (owner, Dec 7, 2026: "No real figures in my
 * game. Every number comes from the world's own simulation, run from 1925";
 * Dec 9, #11625: "Delete the rest"). No code the game runs reads a real-source
 * table (data/research, data/source, data/tables, or a generated copy of one
 * in src/core2/reference) unless real-tables-in-play.json keeps it under the
 * owner ruling that allows it: law in force, the map, a relationship's
 * strength, or words only.
 *
 * The tables still read for a real figure are on the stillRead list, each
 * with the open pull request that deletes it. That list only shrinks: its
 * length may not pass STILL_READ_CEILING, so a new real table can't be added
 * to it, and an entry whose table is still on disk but no longer read fails
 * until it is taken off. Lower the ceiling when an entry leaves; never raise
 * it. tests/src/core2/published-figures-move-nothing.test.ts checks the same
 * list from the other side, in a played world.
 */
const STILL_READ_CEILING = 36;

const reads = realTableReads();
const list = realTablesList();
const onDisk = (table: string) => existsSync(path.join(ROOT, table));

describe("the game reads no real table that no ruling keeps", () => {
  it("every real table the game reads is kept by a ruling or still being deleted", () => {
    const unlisted = [...reads]
      .filter(
        ([table]) =>
          !listed(table, list.kept) && !listed(table, list.stillRead),
      )
      .map(([table, files]) => `${table} <- ${[...files].sort().join(", ")}`)
      .sort();
    expect(unlisted).toEqual([]);
  });

  it("every kept table names its ruling", () => {
    const unruled = list.kept
      .filter((entry) => !list.rulings[entry.kind] || !entry.why.trim())
      .map((entry) => entry.table);
    expect(unruled).toEqual([]);
  });

  it("the list of real figures still read only shrinks", () => {
    expect(list.stillRead.length).toBeLessThanOrEqual(STILL_READ_CEILING);
    const twice = list.stillRead
      .map((entry) => entry.table)
      .filter((table) => list.kept.some((entry) => entry.table === table));
    expect(twice).toEqual([]);
  });

  it("no entry stands for a table the game no longer reads", () => {
    const stale = [...list.kept, ...list.stillRead]
      .filter(
        (entry) =>
          onDisk(entry.table) &&
          ![...reads.keys()].some((table) => listed(table, [entry])),
      )
      .map((entry) => entry.table);
    expect(stale).toEqual([]);
  });
});
