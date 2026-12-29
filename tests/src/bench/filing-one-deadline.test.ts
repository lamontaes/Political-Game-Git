import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  checkEligibility,
  filingDeadlineFor,
  filingPartyFor,
  filingSideFor,
  filingOfficeFor,
  openContests,
  playerContests,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { localRaces } from "../../../src/bench/government";
import { buildBenchWorld } from "../../../src/bench/world";

// One deadline per contest (filing-clerk-deadline-differs-from-rules): for
// every race open to the player in a drawn town, the page's deadline and the
// eligibility check's deadline rule name the same day, the one
// `filingDeadlineFor` gives.
const runSeed =
  process.env.GOLDEN_PATH_SEED ??
  createHash("sha256").update(`one-deadline:${Date.now()}`).digest("hex");
const ATTEMPTS = 4;

it(`the page and the filing check give one deadline for every race (seed ${runSeed})`, () => {
  setBookkeeping(false);
  const tried: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const place = drawPlace(runSeed, `one-deadline:${attempt}`);
    const where = `${place.name} (${place.key}), run seed ${runSeed}, place seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const me = core.playerId!;
    // The weeks go by until a counter offers a race (filing opens on the
    // place's own calendar).
    for (let week = 0; week < 104 && !playerContests(api).length; week += 1)
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
    const offered = playerContests(api);
    if (!offered.length) {
      tried.push(`${where}: no race offered in two years`);
      continue;
    }
    const counters = new Set(
      offered.map((row) => filingOfficeFor(api, row.id).filedWith),
    );
    let walked = 0;
    const page = localRaces(core).races;
    const party = filingPartyFor(api);
    for (const row of offered) {
      const contest = openContests(api).find((open) => open.id === row.id)!;
      const at = `${row.id} in ${where} on ${core.date}`;
      const deadline = filingDeadlineFor(
        api,
        contest,
        filingSideFor(api, contest, party),
      );
      const rule = checkEligibility(api, me, row.id, party).find(
        (check) => check.rule === "filing-deadline",
      );
      expect(rule, at).toBeTruthy();
      expect(
        rule!.required.endsWith(deadline),
        `${at}: ${rule!.required}`,
      ).toBe(true);
      const shown = page.find((race) => race.contestIds.includes(row.id));
      if (!shown) continue;
      expect(shown.filingDeadline, at).toBe(deadline);
      walked += 1;
    }
    expect(walked, `no race walked in ${where}`).toBeGreaterThan(0);
    process.stdout.write(
      `ONE DEADLINE ${where} on ${core.date}: ${walked} races at ${counters.size} counters, one date each${tried.length ? `; passed over: ${tried.join("; ")}` : ""}\n`,
    );
    return;
  }
  expect.fail(tried.join("; "));
}, 900_000);
