import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  filingOfficeFor,
  playerContests,
} from "../../../src/core2/modules/elections";
import { filingClerkFor } from "../../../src/core2/modules/filing-clerk";
import { coreAPI } from "../../../src/core2/state";
import { pickContest } from "../../../src/director/filing-visit";
import { openBenchFilingVisit } from "../../../src/bench/filing";
import { buildBenchWorld } from "../../../src/bench/world";

/**
 * The clerk says which side of the filing window today is on: the check
 * carries `window` ("before-open" or "after-close"), the visit passes it as a
 * fact, and the refusal's line says "hasn't opened" or "closed". The check is
 * a fixture on a drawn place's real contest; the engine's own check is the
 * elections tests'.
 */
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
    const terms = filingOfficeFor(api, row!.id);
    const said: Record<string, string> = {};
    for (const window of ["before-open", "after-close"] as const) {
      const opened = openBenchFilingVisit(
        core,
        playerId!,
        terms.filedWith,
        600,
      );
      const visit = pickContest(core, opened.visit, row!.id, terms, [
        {
          rule: "filing-deadline",
          met: false,
          required: core.date,
          actual: core.date,
          source: "fixture",
          window,
        },
      ]);
      said[window] = visit.lines.map((line) => line.text).join(" ");
    }
    expect(said["before-open"], place.name).toMatch(
      /hasn't opened|too early|isn't open/i,
    );
    expect(said["after-close"], place.name).toMatch(
      /closed|ended|stopped taking/i,
    );
  },
);
