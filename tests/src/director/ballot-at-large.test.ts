// @vitest-environment node
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { coreAPI } from "../../../src/core2/state";
import {
  atLargeGroup,
  ELECTIONS_MODULE_ID,
  type ContestRow,
} from "../../../src/core2/modules/elections";
import { ballotOf, holdElection } from "../../../src/core2/modules/voting";
import {
  addDays,
  ageOnDate,
  makeIsoDate,
} from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { parameter } from "../../../src/core2/parameters";
import {
  markBallot,
  stagedPollingVisit,
} from "../../../src/director/polling-place";
import { pollingScene } from "../../../src/bench/polling";

// An at-large election is one race on the ballot (owner, Dec 1; Elections wave, item 2): the
// body's seats up together are one block, "vote for three", with every candidate listed once,
// and a voter's marks (one per place) all count in the one count (`atLargeGroup`, as the count,
// campaigns and results already read it). The test draws places until one has such a race on its
// first election day and names the ones it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

function drawn() {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < 12; draw++) {
    const place = drawPlace(
      draw === 0 ? seed : `${seed}:${draw}`,
      "ballot-at-large",
    );
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    let world;
    try {
      world = buildBenchWorld(place.seed, "2025-01-20", {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passed.push(`${where}: no player can live here`);
      continue;
    }
    const api = coreAPI(world.core);
    const contests = [
      ...(api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]),
    ].sort((a, b) => a.electionDate.localeCompare(b.electionDate));
    const date = contests[0]?.electionDate;
    const group = contests
      .filter((c) => c.electionDate === date)
      .map((c) => atLargeGroup(api, c))
      .find((g) => g.length > 1);
    if (group) return { world, where, date: makeIsoDate(date!), group, passed };
    passed.push(`${where}: no at-large body up on ${date}`);
  }
  throw new Error(
    `No drawn place had an at-large race (seed ${seed}):\n${passed.join("\n")}`,
  );
}

describe("the ballot's at-large race", () => {
  it("is one race, vote for N, every candidate listed once, and every mark counts", () => {
    const { world, where, date, group, passed } = drawn();
    process.stdout.write(
      `ballot-at-large (GOLDEN_PATH_SEED=${seed}): ${where}, ${group[0]!.title}, ${group.length} seats on ${date}; passed over: ${passed.join(" | ") || "none"}\n`,
    );
    const { core, director } = world;
    const api = coreAPI(core);
    const player = core.people.get(world.playerId!)!;
    const voterId = [
      player.id,
      ...core.households.get(player.householdId)!.memberIds,
    ].find(
      (id) =>
        ageOnDate(makeIsoDate(core.people.get(id)!.birthDate), date) >=
          parameter("votingAge") &&
        ageOnDate(makeIsoDate(core.people.get(id)!.birthDate), core.date) >=
          parameter("votingAge"),
    )!;
    director.watch(core, voterId);
    advanceCore(core, addDays(date, -1));
    const visit = stagedPollingVisit(core, director.ledger, voterId, date)!;
    expect(visit, where).toBeTruthy();

    // One block for the race, whatever the number of seats; its field is every candidate of every seat, once.
    const races = visit.contests.filter((c) =>
      c.seatIds.includes(group[0]!.id),
    );
    expect(races.length, `${where}: races for ${group[0]!.title}`).toBe(1);
    const race = races[0]!;
    expect(race.seatIds, where).toEqual(group.map((g) => g.id));
    const field = new Set(
      group.flatMap((seat) =>
        (
          api
            .moduleState(ELECTIONS_MODULE_ID)
            .table("filings")
            .rows() as unknown as {
            contestId: string;
            personId: string;
            status: string;
          }[]
        )
          .filter((f) => f.contestId === seat.id && f.status !== "withdrawn")
          .map((f) => f.personId),
      ),
    );
    expect(new Set(race.candidates.map((c) => c.personId)).size, where).toBe(
      race.candidates.length,
    );
    for (const c of race.candidates)
      expect(field.has(c.personId), `${where}: ${c.name}`).toBe(true);
    expect(
      pollingScene(core, visit).contests.find((c) => c.id === race.id)!.seats,
      where,
    ).toBe(group.length);

    // Two marks take two places, one candidate is marked once, and a blank closes the rest.
    if (race.candidates.length < 2) return;
    const [a, b] = race.candidates;
    // The first mark names the race by its second seat: a save made before at-large seats were one
    // race marked each seat by its own contest id, and replays the same way (Renee's save,
    // life-1796160224962, marks seats 0, 2 and 4 of one council race).
    let record = markBallot(
      core,
      director.ledger,
      visit,
      race.seatIds[race.seatIds.length > 1 ? 1 : 0]!,
      a!.personId,
    );
    expect(
      Object.values(record.marked).filter((v) => v === a!.personId).length,
      where,
    ).toBe(1);
    expect(() =>
      markBallot(
        core,
        director.ledger,
        { ...visit, record },
        race.id,
        a!.personId,
      ),
    ).toThrow();
    record = markBallot(
      core,
      director.ledger,
      { ...visit, record },
      race.id,
      b!.personId,
    );
    const marked = race.seatIds.filter((id) => id in record.marked);
    expect(marked.length, where).toBe(2);
    // A body of two seats has none left to leave blank.
    if (race.seatIds.length > 2)
      record = markBallot(
        core,
        director.ledger,
        { ...visit, record },
        race.id,
        null,
      );
    expect(
      race.seatIds.every((id) => id in record.marked),
      where,
    ).toBe(true);

    // The count reads both marks: the voter's ballot lists them, and each is counted once more.
    holdElection(api, race.id);
    const ballot = ballotOf(api, race.id, voterId)!;
    expect(ballot.voted, where).toBe(true);
    expect(
      [
        ballot.choice,
        ...((ballot as { choices?: string[] }).choices ?? []).slice(1),
      ].sort(),
      where,
    ).toEqual([a!.personId, b!.personId].sort());
  }, 900000);
});
