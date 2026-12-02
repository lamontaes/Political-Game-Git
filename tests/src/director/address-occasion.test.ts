import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { jointAddress } from "../../../src/core2/office-day-federal-calendar";
import { ADDRESS_FACT } from "../../../src/director/opening-facts";
import { OPENING_ADDRESS_EVENT } from "../../../src/director/opening-story";

// The President's address carries the occasion the calendar gave it (owner,
// Dec 2: "I thought it was a presidential address, not a State of the
// Union... What is the timeline here?"): the oath on January 20, a new term's
// first-year address to Congress in its real week, then a State of the Union
// a year. A first-year address was told, and recorded, as a State of the
// Union. A drawn place, a seed the builder did not choose.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
setBookkeeping(false);
const place = drawPlace(`${seed}:0`, "address-occasion");
const where = `${place.name} (${place.key}), seed ${seed}:0`;
const world = buildBenchWorld(place.seed, gameStartDate(), {
  twoLevel: true,
  placeKey: place.key,
});
const { core } = world;
const year = Number(core.date.slice(0, 4));

describe("the President's address and its occasion", () => {
  it("is the oath on January 20, a first-year address to Congress, then a State of the Union", () => {
    const record = (date: string) => {
      advanceCore(core, date as never);
      const director = core.durableLog.get(`${OPENING_ADDRESS_EVENT}:${date}`);
      const calendar = core.durableLog.get(`joint-address:${date}`);
      return { director, calendar };
    };
    // The opening is the oath.
    const oath = core.durableLog.get(`${OPENING_ADDRESS_EVENT}:${core.date}`);
    expect(oath?.facts?.[ADDRESS_FACT.occasion], where).toBe("inaugural");
    // The first-year address, on the day the calendar sets it.
    const first = jointAddress(year);
    expect(first.kind, where).toBe("joint-address");
    const firstYear = record(first.date);
    expect(firstYear.director?.facts?.[ADDRESS_FACT.occasion], where).toBe(
      "joint-address",
    );
    expect(firstYear.calendar?.facts?.occasion, where).toBe("joint-address");
    // The year after: a State of the Union, on the calendar's day.
    const next = jointAddress(year + 1);
    expect(next.kind, where).toBe("state-of-the-union");
    const second = record(next.date);
    expect(second.director?.facts?.[ADDRESS_FACT.occasion], where).toBe(
      "state-of-the-union",
    );
    expect(second.calendar?.facts?.occasion, where).toBe("state-of-the-union");
    process.stdout.write(
      `ADDRESS OCCASION ${where}: ${core.date.slice(0, 4)} oath, ${first.date} first-year, ${next.date} State of the Union\n`,
    );
  }, 300_000);
});
