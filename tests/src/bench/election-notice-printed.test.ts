import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { buildBenchWorld } from "../../../src/bench/world";

const SEED = "election-notice-pinned-1";
const OPENING = "2026-09-20";

describe("the printed notice of election", () => {
  it("links the day and every office on the ballot to one public notice", () => {
    setBookkeeping(false);
    const place = drawPlace(SEED, "election-notice");
    const world = buildBenchWorld(place.seed, OPENING, {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core;
    const api = coreAPI(core);
    for (let day = 0; day < 75; day += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 1));
    const stories = (
      api.moduleState("news").table("stories").rows() as unknown as {
        id: string;
        kind: string;
        date: string;
        facts: Record<string, unknown>;
      }[]
    ).filter(
      (story) =>
        story.kind === "press.printed" &&
        String(story.facts.sourceRecordId).startsWith("election-notice:"),
    );
    expect(stories.length, `${place.name}: a notice printed`).toBeGreaterThan(
      0,
    );
    // A legal notice runs once, in the town's paper of record.
    const records = stories.map((story) => story.facts.sourceRecordId);
    expect(new Set(records).size, `${place.name}: one paper`).toBe(
      records.length,
    );
    const contests = api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .rows() as unknown as ContestRow[];
    for (const story of stories) {
      const id = String(story.facts.sourceRecordId);
      const record = core.durableLog.get(id);
      const day = id.split(":").at(-1)!;
      expect(record?.kind, id).toBe("election-notice");
      expect(record?.facts?.electionDate, id).toBe(day);
      const onDay = contests.filter((c) => c.electionDate === day);
      expect(onDay.length, id).toBeGreaterThan(0);
      expect(JSON.parse(String(record?.facts?.contestIds)), id).toEqual(
        onDay.map((c) => c.id).sort(),
      );
    }
  }, 600_000);
});
