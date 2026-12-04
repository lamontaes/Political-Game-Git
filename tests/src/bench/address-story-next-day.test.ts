/**
 * A governor's or a mayor's yearly address is in the paper the day after it
 * is given, and the story names what was said (Dec 1 wave, Reader R3; the
 * owner's Dec 2 notes on addresses). A place drawn from all 56 is run through
 * its first spring; every address the governor or the mayor gave is found by
 * its record, and a local outlet's story of it is printed within a day and
 * carries a line the speaker said. A place whose first spring holds neither
 * address is passed over and named; draws go on until a governor's and a
 * mayor's address have both been checked. Seed from GOLDEN_PATH_SEED (random when
 * unset), printed with the place.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { wordPrintedStory } from "../../../src/bench/archive-words";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;

interface PrintedRow {
  id: string;
  kind: string;
  date: string;
  facts: Record<string, unknown>;
}

it("prints a governor's and a mayor's address the day after, naming what was said", () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  let checked = 0;
  const kindsSeen = new Set<string>();
  for (let k = 0; k < DRAWS && (checked < 2 || kindsSeen.size < 2); k += 1) {
    const place = drawPlace(`${seed}:${k}`, "address-story-next-day");
    const where = `${place.name} (${place.key}), seed ${seed}:${k}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 120));
    const api = coreAPI(core);
    const addresses = [...core.eventIds].filter((id) =>
      /^(governor|mayor)\.address:/.test(id),
    );
    if (!addresses.length) {
      passedOver.push(`${where}: no governor's or mayor's address in 120 days`);
      continue;
    }
    const printed = (
      api.moduleState("news").table("stories").rows() as unknown as PrintedRow[]
    ).filter((s) => s.kind === "press.printed");
    for (const id of addresses) {
      kindsSeen.add(id.slice(0, id.indexOf(".")));
      const date = id.slice(id.indexOf(":") + 1);
      const told = printed
        .filter(
          (s) =>
            String(s.facts.sourceRecordId) === id &&
            !s.id.includes(":national:"),
        )
        .sort((a, b) => a.date.localeCompare(b.date));
      expect(
        told.length,
        `${where}: a local outlet printed ${id}`,
      ).toBeGreaterThan(0);
      expect(
        told[0]!.date <= addDays(makeIsoDate(date), 1),
        `${where}: ${id} first printed ${told[0]!.date}, the day after is ${addDays(makeIsoDate(date), 1)}`,
      ).toBe(true);
      const worded = wordPrintedStory(core, told[0]!);
      const said = (worded?.paragraphs ?? []).join(" ");
      expect(said, `${where}: the story of ${id} names a line said`).toMatch(
        /["“]/,
      );
    }
    checked += 1;
    process.stdout.write(
      `ADDRESS NEXT DAY ${where}: ${addresses.join(", ")}\n`,
    );
  }
  expect(
    checked,
    `a place with an address in ${DRAWS} draws; passed over: ${passedOver.join("; ")}`,
  ).toBeGreaterThan(0);
  // Both kinds of address are checked across the draws, so the town's own
  // is not left to the governor's.
  expect(
    [...kindsSeen].sort(),
    `a governor's and a mayor's address both checked in ${DRAWS} draws; passed over: ${passedOver.join("; ")}`,
  ).toEqual(["governor", "mayor"]);
}, 2_400_000);
