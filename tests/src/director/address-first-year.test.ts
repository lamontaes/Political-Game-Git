import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { officialsIn } from "../../../src/core2/modules/officials";
import { jointAddress } from "../../../src/core2/office-day-federal-calendar";
import { daysBetweenText } from "../../../src/core2/kernel/dates";
import { saidOf } from "../../../src/director/address-render";
import {
  addressTelling,
  presidentSpeaker,
} from "../../../src/director/address-telling";
import { OPENING_ADDRESS_EVENT } from "../../../src/director/opening-story";
import { termOf } from "../../../src/director/speech-outline";
import { partsOf } from "../../../src/english/outline-planner";

// A new President's first address to Congress, about six weeks after the oath
// (SL11, Dec 3): it opens on Congress and says nothing about a year of the
// term behind it; the next year's State of the Union, past the term's first
// anniversary, is told without either rule. A drawn place, a seed the builder
// did not choose.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
setBookkeeping(false);
const place = drawPlace(`${seed}:0`, "address-first-year");
const where = `${place.name} (${place.key}), seed ${seed}:0`;
const world = buildBenchWorld(place.seed, gameStartDate(), {
  twoLevel: true,
  placeKey: place.key,
});
const { core } = world;
const year = Number(core.date.slice(0, 4));
const piece = new Map(
  partsOf("state-of-the-union").map((part) => [part.key, part]),
);

/** The President's address told today: its facts, and the pieces its record says were said. */
function told() {
  const official = officialsIn(coreAPI(core), "US:president")[0]!;
  const president = core.people.get(official.id)!;
  const { facts } = addressTelling(
    core,
    "state-of-the-union",
    presidentSpeaker(president, official),
    `${OPENING_ADDRESS_EVENT}:${core.date}`,
  );
  const record = core.durableLog.get(`${OPENING_ADDRESS_EVENT}:${core.date}`);
  const pieces = saidOf(record?.facts).flatMap((sentence) => sentence.pieces);
  const term = termOf(core, official.termId ?? null).term;
  const days = term?.startDate
    ? daysBetweenText(term.startDate, core.date)
    : undefined;
  return { facts, pieces, days };
}

describe("a new term's first address to Congress", () => {
  it("greets Congress and looks back on no year; the next year's address may", () => {
    const first = jointAddress(year);
    advanceCore(core, first.date as never);
    const early = told();
    const underAYear =
      early.days !== undefined &&
      early.days < coreAPI(core).parameter("daysPerMeanYear");
    expect(!!early.facts["term-under-a-year"], where).toBe(underAYear);
    expect(!!early.facts["first-to-congress"], where).toBe(underAYear);
    if (underAYear && early.pieces.length) {
      expect(piece.get(early.pieces[0]!)?.text ?? "", where).toMatch(
        /\b(Congress|House|Senate|Speaker)\b/,
      );
      for (const key of early.pieces)
        expect(
          piece.get(key)?.use.excludesFacts ?? [],
          `${where}: ${key}`,
        ).not.toContain("term-under-a-year");
    }
    const next = jointAddress(year + 1);
    advanceCore(core, next.date as never);
    const later = told();
    expect(later.facts["term-under-a-year"], where).toBeUndefined();
    expect(later.facts["first-to-congress"], where).toBeUndefined();
    process.stdout.write(
      `ADDRESS FIRST YEAR ${where}: ${first.date} day ${early.days} of the term, ${early.pieces.length} pieces, opened "${piece.get(early.pieces[0] ?? "")?.text}"; ${next.date} day ${later.days}\n`,
    );
  }, 300_000);
});
