import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { issueDays, outletsHere } from "../../../src/core2/modules/press";
import { coreAPI } from "../../../src/core2/state";
import { playTownRace } from "../../support/campaign-race-test-kit";

// The night's count runs in the paper's first issue after it (owner, Dec 2:
// "the morning after the election the result should be in the paper"; CTO,
// Dec 2: "a result is the night's news", the paper's own schedule). The
// town's paper of record prints the town's own race result in the first
// issue after the count, within its own issue gap, not at the next weekly
// sitting. Drawn places, a seed the builder did not choose; a place whose
// first year holds no town race is passed over and named.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 4;

it("prints the night's results in the paper of record's first issue after the count", () => {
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
    const paper = outletsHere(api).find((o) => o.ofRecord);
    expect(paper, `${where}: a paper of record`).toBeTruthy();
    expect(typeof issueDays, `${where}: outlets have an issue schedule`).toBe(
      "function",
    );
    const gap = issueDays(api, paper!);
    // The race the player's town ran: its result is the night's news here.
    const result = played.printed.find(
      (s) =>
        s.id.startsWith(`printed:${paper!.id}:election-result:`) &&
        s.id.endsWith(`:${played.race!.id}`),
    );
    if (!result) {
      passedOver.push(`${where}: the paper of record printed no result`);
      continue;
    }
    checked += 1;
    // The morning after the count is the first issue after it: within one
    // issue gap, and never the same day or a later weekly sitting.
    expect(
      result.date > played.race.electionDate &&
        result.date <= addDays(makeIsoDate(played.race.electionDate), gap),
      `${where}: ${paper!.id} printed the result on ${result.date}, the count was ${played.race.electionDate} and its issue gap ${gap} days`,
    ).toBe(true);
    process.stdout.write(
      `FIRST ISSUE ${where}: count ${played.race.electionDate}, result printed ${result.date}, issue gap ${gap} days\n`,
    );
  }
  expect(
    checked,
    `a place with a town race and a printed result in ${DRAWS} draws; passed over: ${passedOver.join("; ")}`,
  ).toBeGreaterThan(0);
}, 1_200_000);
