/**
 * The President's first address to Congress is in the local papers the day after it is given
 * (Dec 1 wave, Reader R6; the owner, Dec 2: "I thought it was a presidential address ... What is
 * the timeline here?"). A governor's or a mayor's address already ran in the first issue after it;
 * the President's did not: its record is the nation's, no local outlet's followers counted as
 * involved, and it waited behind town halls and laws for the week's first issue (Tumalo, Oregon,
 * seed road-1: given March 4, 2025, printed March 10). Places are drawn from all 56, played to the
 * calendar's address and the day after it, and a place with no local issue that day is passed over by name.
 * Seed from GOLDEN_PATH_SEED (random when unset).
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { jointAddress } from "../../../src/core2/office-day-federal-calendar";
import { coreAPI } from "../../../src/core2/state";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
const WANTED = 3;

interface Row {
  id: string;
  kind: string;
  date: string;
  tier?: string;
  facts: Record<string, unknown>;
}

it("a local paper prints the President's address the day after it is given", () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  let checked = 0;
  for (let k = 0; k < DRAWS && checked < WANTED; k += 1) {
    const place = drawPlace(`${seed}:${k}`, "address-news-next-day");
    const where = `${place.name} (${place.key}), seed ${seed}:${k}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const day = jointAddress(Number(core.date.slice(0, 4))).date;
    if (day <= core.date) {
      passedOver.push(`${where}: the game opens after ${day}`);
      continue;
    }
    const api = coreAPI(core);
    advanceCore(core, day as never);
    // The local outlets whose next issue falls the day after the address: an outlet that sits
    // days later prints it then, and is no measure of the day after.
    const next = addDays(makeIsoDate(day), 1);
    const due = (
      api
        .moduleState("core2-press-v1")
        .table("outlets")
        .rows() as unknown as (Row & { nextIssue?: string })[]
    ).filter((outlet) => outlet.tier === "local" && outlet.nextIssue === next);
    if (!due.length) {
      passedOver.push(`${where}: no local outlet has an issue on ${next}`);
      continue;
    }
    advanceCore(core, next);
    const printed = (
      api.moduleState("news").table("stories").rows() as unknown as Row[]
    ).filter(
      (story) =>
        story.kind === "press.printed" &&
        String(story.facts.sourceRecordId) === `joint-address:${day}`,
    );
    const byDue = printed.filter((story) =>
      due.some((outlet) => story.id.startsWith(`printed:${outlet.id}:`)),
    );
    expect(
      byDue.length,
      `${where}: ${due.length} local outlets issue on ${next}, the day after the address of ${day}, and by ${core.date} they printed it ${byDue.length} times (all outlets: ${printed.length})`,
    ).toBeGreaterThan(0);
    expect(
      byDue.every((story) => story.date <= next),
      `${where}: a story dated after the day after the address: ${byDue.map((story) => story.date).join(", ")}`,
    ).toBe(true);
    checked += 1;
    process.stdout.write(
      `ADDRESS NEXT DAY ${where}: given ${day}, ${byDue.length} stories from ${due.length} local outlets with an issue on ${next}\n`,
    );
  }
  process.stdout.write(
    `ADDRESS NEXT DAY passed over: ${passedOver.join("; ") || "none"}\n`,
  );
  expect(
    checked,
    `places checked in ${DRAWS} draws; passed over: ${passedOver.join("; ")}`,
  ).toBeGreaterThanOrEqual(2);
}, 1_800_000);
