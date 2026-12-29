import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  checkEligibility,
  filingDeadlineFor,
  playerContests,
} from "../../../src/core2/modules/elections";
import { filingClerkFor } from "../../../src/core2/modules/filing-clerk";
import { coreAPI } from "../../../src/core2/state";
import { buildBenchWorld } from "../../../src/bench/world";

it(
  "a refusal for the filing window says which side of it today is on",
  { timeout: 300_000 },
  () => {
    setBookkeeping(false);
    const seed =
      process.env.GOLDEN_PATH_SEED ?? randomBytes(10).toString("hex");
    const place = drawPlace(seed, "filing-window-refusal");
    process.stdout.write(`${place.name} (${place.key}), seed ${seed}
`);
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    for (
      let week = 0;
      week < 100 && !playerContests(api).some((c) => filingClerkFor(api, c.id));
      week += 1
    )
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const row = playerContests(api).find((c) => filingClerkFor(api, c.id));
    expect(row, `${place.name}: a race with a clerk`).toBeTruthy();
    const race = row!;
    const deadline = filingDeadlineFor(api, race);
    const original = core.date;
    // Read the live eligibility rule on either side of the same filing window.
    const opens = race.filingOpens ?? addDays(makeIsoDate(deadline), -1);
    const oldOpen = race.filingOpens;
    try {
      Object.assign(race, { filingOpens: opens });
      for (const [date, window] of [
        [addDays(makeIsoDate(opens), -1), "before-open"],
        [opens, undefined],
        [deadline, undefined],
        [addDays(makeIsoDate(deadline), 1), "after-close"],
      ] as const) {
        core.date = makeIsoDate(date);
        const rule = checkEligibility(api, playerId!, race.id).find(
          (c) => c.rule === "filing-deadline",
        );
        expect(rule?.window, place.name).toBe(window);
        expect(rule?.met, place.name).toBe(window === undefined);
      }
    } finally {
      core.date = original;
      Object.assign(race, { filingOpens: oldOpen });
    }
  },
);
