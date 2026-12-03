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
  toldSentences,
} from "../../../src/director/address-telling";
import {
  localAddressSpeaker,
  localAddressTelling,
} from "../../../src/director/local-address";
import {
  JOINT_ADDRESS_EVENT,
  OPENING_ADDRESS_EVENT,
} from "../../../src/director/opening-story";
import { OFFICES_MODULE_ID } from "../../../src/core2/modules/offices";
import { partsOf } from "../../../src/english/outline-planner";

// A new President's first address to Congress, about six weeks after the oath
// (SL11, Dec 3): it opens on Congress and says nothing about a year of the
// term behind it; the next year's State of the Union, past the term's first
// anniversary, is told without either rule. A governor's and a mayor's
// address read their own terms the same way. A drawn place, a seed the builder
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

const yearDays = () => coreAPI(core).parameter("daysPerMeanYear");
const daysOf = (termId: string | null | undefined) => {
  // The term's start, read from the offices engine's own row.
  const start = termId
    ? (
        coreAPI(core)
          .moduleState(OFFICES_MODULE_ID)
          .table("terms")
          .get(termId) as { startDate?: string } | undefined
      )?.startDate
    : undefined;
  return start ? daysBetweenText(start, core.date) : undefined;
};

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
  // The calendar's addresses are the federal engine's one record (#11345).
  const record = core.durableLog.get(`${JOINT_ADDRESS_EVENT}:${core.date}`);
  const pieces = saidOf(record?.facts).flatMap((sentence) => sentence.pieces);
  return { facts, pieces, days: daysOf(official.termId) };
}

/** A governor's and a mayor's address told today: each reads its own term. */
function localsRead(): string[] {
  return (["state", "town"] as const).map((level) => {
    const speaker = localAddressSpeaker(core, level);
    const telling = localAddressTelling(core, level);
    if (!speaker || !telling) return `${level}: no address told`;
    const days = daysOf(speaker.official?.termId ?? speaker.local?.termId);
    expect(!!telling.facts["term-under-a-year"], `${where}: ${level}`).toBe(
      days !== undefined && days < yearDays(),
    );
    expect(telling.facts["first-to-congress"], `${where}: ${level}`).toBe(
      undefined,
    );
    // The gates never leave a required section unsaid, which would hand the
    // address to the old composer's stand-in: where the planner tells it
    // without the two facts, it tells it with them.
    const facts = { ...telling.facts };
    delete facts["term-under-a-year"];
    delete facts["first-to-congress"];
    const open = toldSentences({
      ...telling,
      facts,
      input: { ...telling.input, facts },
    });
    const gated = toldSentences(telling);
    if (open)
      expect(gated, `${where}: ${level} told under the gates`).not.toBeNull();
    else
      return `${level} passed over (the planner tells it with or without the gates: no)`;
    return `${level} day ${days ?? "unknown"} of the term`;
  });
}

describe("a new term's first address to Congress", () => {
  it("greets Congress and looks back on no year; the next year's address may", () => {
    const first = jointAddress(year);
    advanceCore(core, first.date as never);
    const early = told();
    const underAYear = early.days !== undefined && early.days < yearDays();
    expect(!!early.facts["term-under-a-year"], where).toBe(underAYear);
    expect(!!early.facts["first-to-congress"], where).toBe(underAYear);
    const locals = localsRead();
    // Pieces outside the planner's bank are the old composer's stand-in
    // (SG-WORDS-addresses-await-outline), which these gates do not reach:
    // named, not checked.
    // The calendar sets the address today, so it is on the record.
    expect(
      early.pieces.length,
      `${where}: the address's record`,
    ).toBeGreaterThan(0);
    const planned = early.pieces.filter((key) => piece.has(key));
    const passedOver = early.pieces.filter((key) => !piece.has(key));
    if (underAYear && planned.length) {
      if (planned[0] === early.pieces[0])
        expect(piece.get(planned[0]!)!.text, where).toMatch(
          /\b(Congress|House|Senate|Speaker)\b/,
        );
      for (const key of planned)
        expect(
          piece.get(key)!.use.excludesFacts ?? [],
          `${where}: ${key}`,
        ).not.toContain("term-under-a-year");
    }
    const next = jointAddress(year + 1);
    advanceCore(core, next.date as never);
    const later = told();
    expect(later.facts["term-under-a-year"], where).toBeUndefined();
    expect(later.facts["first-to-congress"], where).toBeUndefined();
    const localsLater = localsRead();
    process.stdout.write(
      `ADDRESS FIRST YEAR ${where}: ${first.date} day ${early.days} of the President's term, ${planned.length} planned pieces${passedOver.length ? `, ${passedOver.length} passed over as the stand-in's (${passedOver.join(", ")})` : ""}${early.pieces.length ? "" : ", no address recorded"}, opened "${piece.get(early.pieces[0] ?? "")?.text ?? early.pieces[0]}"; ${locals.join(", ")}. ${next.date} day ${later.days}; ${localsLater.join(", ")}\n`,
    );
  }, 600_000); // 89 to 268 s at three drawn places, 310 s alone in Cottonwood Heights, Utah; limit near twice the slowest.
});
