// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { advanceToRaceFiling } from "../../support/gov-test-clock";
import { filingNotices } from "../../../src/bench/calendar";
import { screenLineByMove } from "../../../src/english/screen-words";
import {
  announceForOffice,
  fileForOffice,
  localRaces,
} from "../../../src/bench/government";
import {
  buildBenchWorld,
  NoPlayerHereError,
  OPENING_WARMUP_DAYS,
} from "../../../src/bench/world";

// Filing you can't miss (owner, Dec 1, S35): a race the player announced for says so with a
// notice once its window opens, and again in the window's last week, until they file. The notice is
// derived from the records, so it shows whenever the state is true (a game loaded onto an open
// window shows it as well). Drawn places (skill drawn-place-tests); the place and seed are printed.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

type Race = { contestId: string; title: string; mayAnnounce: boolean };

function opening() {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < 6; draw++) {
    const place = drawPlace(
      draw === 0 ? seed : `${seed}:${draw}`,
      "filing-notices",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let core;
    try {
      ({ core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
        warmUpDays: OPENING_WARMUP_DAYS,
      }));
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${where}: no player can live here`);
      continue;
    }
    const race = (localRaces(core) as unknown as { races: Race[] }).races.find(
      (r) => r.mayAnnounce,
    );
    if (race) return { core, race, where };
    passed.push(`${where}: no race to announce for`);
  }
  throw new Error(
    `No drawn place had a race to announce for: ${passed.join("; ")}`,
  );
}

describe("the filing notice", () => {
  it("opens with the window, comes back in its last week, and goes when the player files", () => {
    const { core, race, where } = opening();
    process.stdout.write(
      `filing-notices (GOLDEN_PATH_SEED=${seed}): ${where}, ${race.title}\n`,
    );
    const api = coreAPI(core);
    const playerId = core.playerId!;
    const contest = api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .get(race.contestId) as unknown as ContestRow;

    // Before the player announces, and while the window is ahead, there is nothing to say.
    expect(filingNotices(core, playerId), where).toEqual([]);
    expect(
      announceForOffice(core, playerId, race.contestId).status,
      where,
    ).toBe("announced");
    expect(filingNotices(core, playerId), `${where}: window ahead`).toEqual([]);

    // The window opens: the notice says so in the Calendar's own words, and names the counter.
    advanceToRaceFiling(core, contest);
    const open = filingNotices(core, playerId);
    expect(open.length, `${where} on ${core.date}`).toBe(1);
    expect(open[0]!.stage, where).toBe("open");
    expect(open[0]!.line, where).toMatch(/\S+ \S+/);
    expect(open[0]!.filedWith, where).toBeTruthy();
    expect(open[0]!.contestId, where).toBe(race.contestId);

    // The window's last week (the world's own week): the closing line.
    const week = api.parameter("daysPerWeek");
    const lastWeek = addDays(makeIsoDate(contest.filingDeadline), -week);
    if (lastWeek > core.date) advanceCore(core, lastWeek);
    const closing = filingNotices(core, playerId);
    expect(closing[0]?.stage, `${where} on ${core.date}`).toBe("closing");
    expect(closing[0]!.line, where).not.toBe(open[0]!.line);

    // Filing ends the notice.
    const filed = fileForOffice(core, playerId, race.contestId);
    expect(filed.status, `${where}: ${JSON.stringify(filed)}`).not.toBe(
      "refused",
    );
    expect(filingNotices(core, playerId), `${where}: after filing`).toEqual([]);
  }, 900_000);
});

describe("a filing window that closes on an announced race", () => {
  it("no longer says it is open, and says it was missed once the Calendar has the line (S44)", () => {
    const { core, race, where } = opening();
    const api = coreAPI(core);
    const playerId = core.playerId!;
    const contest = api
      .moduleState(ELECTIONS_MODULE_ID)
      .table("contests")
      .get(race.contestId) as unknown as ContestRow;
    expect(
      announceForOffice(core, playerId, race.contestId).status,
      where,
    ).toBe("announced");
    advanceToRaceFiling(core, contest);
    expect(filingNotices(core, playerId)[0]?.stage, where).toBe("open");

    // Past the deadline with nothing filed: the race has gone by without them.
    advanceCore(core, addDays(makeIsoDate(contest.filingDeadline), 1));
    const after = filingNotices(core, playerId);
    expect(
      after.filter((n) => n.stage !== "missed"),
      `${where}: nothing still says filing is open on ${core.date}`,
    ).toEqual([]);
    // The line is the Calendar's (a bank piece Story Filing writes); with it, the notice is the
    // record's "missed" stage, and without it nothing is said in a stand-in's words.
    const group = atLargeGroup(api, contest);
    const has = !!screenLineByMove(
      "calendar",
      "filing-missed",
      group.length > 1 ? "seats" : "plain",
      { office: contest.title, count: group.length },
    );
    expect(after.length > 0, `${where}: the line exists: ${has}`).toBe(has);
  }, 900_000);
});
