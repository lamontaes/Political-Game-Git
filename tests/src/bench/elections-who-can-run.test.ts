// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { coreAPI } from "../../../src/core2/state";
import {
  allContests,
  LOCAL_LEVELS,
  playerFilingBar,
  playerRaceReachable,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import {
  CALENDAR_WINDOW_DAYS,
  calendarItems,
} from "../../../src/bench/calendar";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { localRaces } from "../../../src/bench/government";
import {
  buildBenchWorld,
  NoPlayerHereError,
  OPENING_WARMUP_DAYS,
} from "../../../src/bench/world";

// One who-can-run rule (owner, Dec 1, S55): the Elections page and the Calendar ask the
// elections engine, so a state legislature's and Congress's seats the player could run for
// are listed beside the town's, with their dates, and the Calendar offers File for it once
// a window is open. Drawn places (skill drawn-place-tests); the place and seed are printed.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

type Race = {
  contestId: string;
  contestIds: string[];
  title: string;
  officeLevel: string;
  bar: string | null;
  filingOpens: string | null;
  playerMayFile: boolean;
};

function drawnWorld() {
  setBookkeeping(false);
  for (let draw = 0; draw < 6; draw++) {
    const place = drawPlace(
      draw === 0 ? seed : `${seed}:${draw}`,
      "who-can-run",
    );
    try {
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        warmUpDays: OPENING_WARMUP_DAYS,
      });
      return {
        core,
        where: `${place.name} (${place.key}), seed ${place.seed}`,
      };
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
    }
  }
  throw new Error(`No drawn place had a player (seed ${seed})`);
}

describe("one who-can-run rule", () => {
  it("lists the state and federal races the engine says the player could run in, and offers File for it in the window", () => {
    const { core, where } = drawnWorld();
    process.stdout.write(
      `elections-who-can-run (GOLDEN_PATH_SEED=${seed}): ${where}\n`,
    );
    const api = coreAPI(core);
    const contests = allContests(api) as unknown as ContestRow[];
    const above = contests.filter(
      (c) => !LOCAL_LEVELS.has(c.level) && c.electionDate >= core.date,
    );
    const reachable = above.filter((c) => playerRaceReachable(api, c.id));
    // The engine reaches some race above the town (a legislature seat, a governor, Congress).
    expect(
      reachable.length,
      `${where}: reachable state and federal races`,
    ).toBeGreaterThan(0);

    const { races } = localRaces(core) as unknown as { races: Race[] };
    const listed = new Set(races.flatMap((r) => r.contestIds));
    // Each office's next race above the town that the engine reaches is on the page (a later
    // election of the same office waits for its turn), with its filing day; none it bars is.
    const nextOf = (c: ContestRow) =>
      reachable.every(
        (o) => o.officeId !== c.officeId || o.electionDate >= c.electionDate,
      );
    for (const c of reachable.filter(nextOf)) {
      expect(listed.has(c.id), `${where}: ${c.title} listed`).toBe(true);
    }
    for (const c of above.filter((c) => !reachable.includes(c)))
      expect(
        listed.has(c.id),
        `${where}: ${c.title} (${playerFilingBar(api, c.id)}) not listed`,
      ).toBe(false);
    for (const race of races.filter((r) => !LOCAL_LEVELS.has(r.officeLevel)))
      expect(race.filingOpens, `${where}: ${race.title} opens`).toBeTruthy();

    // The Calendar lists the same races' dates, and once a window is open offers File for it.
    // It looks 400 days ahead (calendar.ts), so a race is on it from the day its first date
    // falls inside that window; the others come on as the days pass.
    const target = reachable
      .filter((c) => c.filingOpens)
      .sort((a, b) => a.filingOpens!.localeCompare(b.filingOpens!))[0]!;
    // Today's Calendar lists every reachable race whose election falls inside its window.
    const listedBy = (day: string) => {
      const dates = calendarItems(core, core.playerId!);
      const reach = addDays(makeIsoDate(day), CALENDAR_WINDOW_DAYS);
      const inside = reachable.filter(
        (race) => race.electionDate <= reach && race.electionDate >= day,
      );
      for (const c of inside)
        expect(
          dates.some((i) => i.recordIds.includes(c.id)),
          `${where}: ${c.title} on the Calendar (today ${day}, election ${c.electionDate})`,
        ).toBe(true);
      return { dates, checked: inside.length };
    };
    const first = listedBy(core.date);
    // The soonest race comes inside the window as the days pass: advance to its filing and check
    // it is listed, with File for it offered.
    advanceToRaceFiling(core, target);
    const later = listedBy(core.date);
    expect(
      later.dates.some((i) => i.recordIds.includes(target.id)),
      `${where}: ${target.title} on the Calendar on ${core.date}`,
    ).toBe(true);
    process.stdout.write(
      `elections-who-can-run: ${first.checked} reachable races inside the Calendar window on day one, ${later.checked} on ${core.date}\n`,
    );
    // The player's Calendar says "you can start filing" only for a race the engine lets them run in.
    for (const item of calendarItems(core, core.playerId!).filter(
      (i) => i.kind === "filing-opens" || i.kind === "filing-deadline",
    ))
      for (const id of item.recordIds)
        expect(
          playerRaceReachable(api, id),
          `${where}: ${item.line} (${id})`,
        ).toBe(true);
    const open = calendarItems(core, core.playerId!).filter((i) => i.file);
    expect(
      open.length,
      `${where}: File for it on ${core.date}`,
    ).toBeGreaterThan(0);
    for (const item of open) {
      expect(item.kind).toBe("filing-deadline");
      expect(playerFilingBar(api, item.file!.contestId), where).toBeNull();
      expect(item.file!.filedWith, where).toBeTruthy();
    }
  }, 600000);
});
