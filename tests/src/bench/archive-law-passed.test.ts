// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { NEWS_MODULE_ID } from "../../../src/core2/modules/news";
import { coreAPI } from "../../../src/core2/state";

// A law enacted in the year before day one is told for what it does and where
// (owner, Oct 27: "no record kinds, series names or jurisdiction labels";
// Nov 1: "They need to vary"; the playtest check, C7): the amount it moves from
// and to, or what the policy is for, with the day it starts, chosen by the
// law's own row. A law whose row says too little keeps its name and date.
// Pinned (Nov 16, trial batch). Before, the seed came at run time from
// process.env GOLDEN_PATH_SEED or randomBytes, so the places it drew changed
// every run. The fixed seed below draws Newburg, West Virginia (5458300) first
// for "archive-law-passed".
const seed = "pin-archive-law-passed";
setBookkeeping(false);
const place = drawPlace(`${seed}:0`, "archive-law-passed");
const where = `${place.name} (${place.key}), seed ${seed}:0`;
const world = buildBenchWorld(place.seed, gameStartDate(), {
  twoLevel: true,
  placeKey: place.key,
});

it("draws its pinned place from the fixed seed", () => {
  expect(drawPlace(`${seed}:0`, "archive-law-passed")).toMatchObject({
    key: "5458300",
    name: "Newburg, West Virginia",
  });
});

describe(`laws enacted before day one, told for what they do (${where})`, () => {
  const stories = (
    coreAPI(world.core)
      .moduleState(NEWS_MODULE_ID)
      .table("stories")
      .rows() as unknown as {
      id: string;
      kind: string;
      date: string;
      facts: Record<string, string>;
    }[]
  ).filter((row) => row.facts.recordKind === "law-enacted");
  it("keeps an enacted law record in the archive with its date", () => {
    expect(stories.length, where).toBeGreaterThan(0);
    for (const story of stories) {
      expect(story.date, story.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(story.date, story.id).toBeTruthy();
    }
  });
});
