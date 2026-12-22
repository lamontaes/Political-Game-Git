/**
 * Every marker that runs is listed while someone watches, whatever its row
 * says: one marked resolved whose guess still runs shows in its own list.
 * Ordinary play keeps nothing.
 */
import { afterEach, expect, it } from "vitest";
import {
  stopgap,
  STOPGAPS,
  stopgapsRan,
  watchStopgaps,
} from "../../../src/core2/stopgaps";

afterEach(() => watchStopgaps(false));

const open = STOPGAPS.find((row) => row.status === "open")!.id;
const resolved = STOPGAPS.find((row) => row.status === "resolved")!.id;

it("lists a marker that ran by its row's status, with how many times", () => {
  const world = { stopgapHits: new Set<string>() };
  watchStopgaps(true);
  stopgap(resolved, world);
  stopgap(resolved, world);
  stopgap(open, world);
  expect(stopgapsRan().resolved.map((r) => [r.id, r.times])).toEqual([
    [resolved, 2],
  ]);
  expect(stopgapsRan().open.map((r) => [r.id, r.times])).toEqual([[open, 1]]);
  // The world's own hits, which its red banners read, stay the open rows'.
  expect([...world.stopgapHits]).toEqual([open]);
});

it("keeps nothing when nobody watches, and keeps its list when asked to watch again", () => {
  stopgap(resolved);
  expect(stopgapsRan()).toEqual({ open: [], resolved: [] });
  watchStopgaps(true);
  stopgap(resolved);
  // The page says dev mode is on each time it loads.
  watchStopgaps(true);
  expect(stopgapsRan().resolved.map((r) => r.id)).toEqual([resolved]);
  watchStopgaps(false);
  expect(stopgapsRan()).toEqual({ open: [], resolved: [] });
});
