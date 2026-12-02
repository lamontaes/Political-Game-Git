import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  atLargeGroup,
  seatIsAnotherDistrict,
  standing,
  type ContestRow,
  type FilingRow,
  playerMayFileFor,
} from "../../../src/core2/modules/elections";
import { coreAPI } from "../../../src/core2/state";
import { localRaces } from "../../../src/bench/government";
import { buildBenchWorld } from "../../../src/bench/world";

// Politics → Campaigns lists the town's next local ballot: after the first
// local election's filing deadline in a drawn place, every city, township
// and county seat on it with each candidate who filed, by filing record id.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const ELECTIONS = "core2-elections-v1";
const LOCAL = new Set(["city", "township", "county"]);

it("after the filing deadline, every local seat on the next ballot lists its filers by record id", () => {
  const tried: string[] = [];
  for (let draw = 0; draw < 6; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "local-races");
    const where = `${place.name} (${place.key}), seed ${seed}:${draw}`;
    setBookkeeping(false);
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const opening = localRaces(core);
    if (!opening.date) {
      tried.push(`${where}: no local election on the calendar`);
      continue;
    }
    const deadline = opening.races
      .filter((race) => LOCAL.has(race.officeLevel))
      .reduce(
        (last, race) =>
          race.filingDeadline > last ? race.filingDeadline : last,
        "",
      );
    const day = addDays(makeIsoDate(deadline), 1);
    if (day >= opening.date) {
      tried.push(`${where}: filing closes on election day ${opening.date}`);
      continue;
    }
    if (day > core.date) advanceCore(core, day);
    const everyRace = localRaces(core);
    expect(everyRace.date, where).toBe(opening.date);
    // The page lists the state and federal races the player could run in beside the town's; this
    // test is about the town's own seats (elections-who-can-run.test.ts reads the rest).
    const shown = {
      ...everyRace,
      races: everyRace.races.filter((race) => LOCAL.has(race.officeLevel)),
    };
    const elections = coreAPI(core).moduleState(ELECTIONS);
    const contests = (
      elections.table("contests").rows() as unknown as ContestRow[]
    ).filter(
      (contest) =>
        LOCAL.has(contest.level) &&
        contest.electionDate === opening.date &&
        // A body elected by district lists only the player's own district's seat (the page's rule,
        // owner Nov 16, 0.111.1).
        !seatIsAnotherDistrict(coreAPI(core), contest.id),
    );
    // Every seat is on the screen once: a body's at-large seats up together
    // as one race (atLargeGroup), its first contest's row naming them all.
    expect(
      shown.races.flatMap((race) => race.contestIds).sort(),
      `${where}: every local seat on the ${opening.date} ballot`,
    ).toEqual(contests.map((contest) => contest.id).sort());
    for (const race of shown.races)
      expect(
        race.contestIds,
        `${where}: ${race.contestId} is one race`,
      ).toEqual(
        atLargeGroup(
          coreAPI(core),
          contests.find((contest) => contest.id === race.contestId)!,
        ).map((contest) => contest.id),
      );
    // No race is told apart by whoever holds a seat now.
    expect(
      new Set(shown.races.map((race) => race.title)).size,
      `${where}: one row per race title ${shown.races.map((race) => race.title).join(", ")}`,
    ).toBe(shown.races.length);
    let filers = 0;
    let unopposed = 0;
    for (const race of shown.races) {
      expect(race.filingClosed, `${where}: ${race.contestId}`).toBe(true);
      // Everyone filed for any of the race's seats.
      const filed = race.contestIds
        .flatMap(
          (id) =>
            elections
              .table("filings")
              .query("byContest", [id]) as unknown as FilingRow[],
        )
        .filter(standing);
      expect(
        race.filers.map((f) => f.filingId).sort(),
        `${where}: ${race.contestId}`,
      ).toEqual(filed.map((row) => row.id).sort());
      for (const f of race.filers)
        expect(f.name, `${where}: ${f.filingId} named`).toMatch(/\S+ \S+/);
      // The screen offers to file only for a race the player may run for.
      expect(
        race.playerMayFile,
        `${where}: ${race.contestId} may the player file`,
      ).toBe(playerMayFileFor(coreAPI(core), race.contestId));
      filers += race.filers.length;
      if (race.filers.length === 1) unopposed += 1;
    }
    console.log(
      `${where}: ${shown.races.length} local races (${shown.races.reduce((n, race) => n + race.seats, 0)} seats) on ${shown.date}, ${filers} filers, ${unopposed} unopposed; e.g. ${shown.races
        .slice(0, 3)
        .map(
          (race) =>
            `${race.title} (${race.seats} seats): ${race.filers.map((f) => `${f.name} (${f.filingId})`).join(", ") || "no one"}`,
        )
        .join("; ")}`,
    );
    return;
  }
  throw new Error(`no drawn place had a local ballot: ${tried.join("; ")}`);
}, 1_800_000);
