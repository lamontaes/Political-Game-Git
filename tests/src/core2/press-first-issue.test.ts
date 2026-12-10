import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  PRESS_MODULE_ID,
  issueDays,
  outletsHere,
} from "../../../src/core2/modules/press";
import { coreAPI } from "../../../src/core2/state";
import { playTownRace } from "../../support/campaign-race-test-kit";

// The night's count runs in the paper's first issue after it (owner, Dec 2:
// "the morning after the election the result should be in the paper"; CTO,
// Dec 2: "a result is the night's news", the paper's own schedule). The
// first outlet to print the town's own race result prints it in the first
// issue after the count, within its own issue gap, not at the next weekly
// sitting, and tells the race once. Drawn places, a seed the builder did not choose; a place whose
// first year holds no town race is passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 24;

it("prints the town's race result in an outlet's first issue after the count", () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  let checked = 0;
  for (let k = 0; k < DRAWS && checked < 2; k += 1) {
    const place = drawPlace(`${seed}:${k}`, "press-first-issue");
    const where = `${place.name} (${place.key}), seed ${seed}:${k}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const played = playTownRace(core, where, 10);
    if (!played.race || !played.winnerId) {
      passedOver.push(`${where}: no town race with a count in its first year`);
      continue;
    }
    const api = coreAPI(core);
    expect(typeof issueDays, `${where}: outlets have an issue schedule`).toBe(
      "function",
    );
    // The race the player's town ran: its result is the night's news at the
    // outlet whose readers voted in it, which prints it in its first issue
    // after the count. An outlet whose readers are not on that roll (another
    // town's station) runs it as ordinary news, on the sliding scale.
    const staffed = outletsHere(api).filter((o) => o.reporterIds.length > 0);
    const wire = api
      .moduleState(PRESS_MODULE_ID)
      .table("wire")
      .rows() as unknown as { id: string; facts?: Record<string, string> }[];
    // The seats of an at-large race are one count, told once, under any seat.
    const raceOf = (wireId: string): string | undefined => {
      const row = wire.find((w) => w.id === wireId);
      return row?.facts?.race ?? row?.id;
    };
    const ours = raceOf(`election-result:${played.race.id}`);
    const printedBy = staffed
      .map((outlet) => ({
        outlet,
        story: played.printed.find((s) => {
          const prefix = `printed:${outlet.id}:`;
          return (
            s.id.startsWith(`${prefix}election-result:`) &&
            raceOf(s.id.slice(prefix.length)) === ours
          );
        }),
      }))
      .filter((row) => row.story)
      .sort((a, b) => a.story!.date.localeCompare(b.story!.date));
    const first = printedBy[0];
    if (!first) {
      passedOver.push(`${where}: no staffed outlet printed the result`);
      continue;
    }
    const gap = issueDays(api, first.outlet);
    const date = first.story!.date;
    checked += 1;
    // The morning after the count is the first issue after it: within one
    // issue gap, and never the same day or a later weekly sitting.
    expect(
      date > played.race.electionDate &&
        date <= addDays(makeIsoDate(played.race.electionDate), gap),
      `${where}: ${first.outlet.id} printed the result first, on ${date}; the count was ${played.race.electionDate} and its issue gap ${gap} days`,
    ).toBe(true);
    // A race that fills several seats is one count, told once at an outlet,
    // not again on each later issue.
    const told = played.printed.filter((s) => {
      const prefix = `printed:${first.outlet.id}:`;
      return (
        s.id.startsWith(`${prefix}election-result:`) &&
        raceOf(s.id.slice(prefix.length)) === ours
      );
    });
    expect(
      told.map((s) => `${s.id} on ${s.date}`),
      `${where}: ${first.outlet.id} told the race once`,
    ).toHaveLength(1);
    process.stdout.write(
      `FIRST ISSUE ${where}: count ${played.race.electionDate}, result printed ${date}, issue gap ${gap} days\n`,
    );
  }
  expect(
    checked,
    `a place with a town race and a printed result in ${DRAWS} draws; passed over: ${passedOver.join("; ")}`,
  ).toBeGreaterThan(0);
}, 2_700_000);
