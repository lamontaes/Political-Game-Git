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
  filingOf,
  type ContestRow,
  type FilingRow,
} from "../../../src/core2/modules/elections";
import {
  ballotOf,
  holdElection,
  VOTING_MODULE_ID,
} from "../../../src/core2/modules/voting";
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
  type PollingVisit,
} from "../../../src/director/polling-place";
import type { Ledger, PollingVisitRecord } from "../../../src/director/types";
import { BenchPlayer } from "../../../src/bench/player";
import { CAMPAIGNS_MODULE_ID } from "../../../src/core2/modules/campaigns";
import type { PersonId } from "../../../src/core2/types";
import { pollingScene } from "../../../src/bench/polling";

// An at-large election is one race on the ballot (owner, Dec 1; Elections wave, item 2): the
// body's seats up together are one block, "vote for three", with every candidate listed once,
// and a voter's marks (one per place) all count in the one count (`atLargeGroup`, as the count,
// campaigns and results already read it). Marks only fill in the paper, and can be changed; the
// count hears of them when the ballot is cast. The test draws places until one has such a race,
// with more names than seats, on its first election day, and names the ones it passed over.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");

/** A drawn town's voter at the polls, on a race with several seats and more names than seats. */
function drawn() {
  setBookkeeping(false);
  const passed: string[] = [];
  for (let draw = 0; draw < 16; draw++) {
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
    const { core, director } = world;
    const api = coreAPI(core);
    const contests = [
      ...(api
        .moduleState(ELECTIONS_MODULE_ID)
        .table("contests")
        .rows() as unknown as ContestRow[]),
    ].sort((a, b) => a.electionDate.localeCompare(b.electionDate));
    const date = makeIsoDate(contests[0]!.electionDate);
    const group = contests
      .filter((c) => c.electionDate === date)
      .map((c) => atLargeGroup(api, c))
      .find((g) => g.length > 1);
    if (!group) {
      passed.push(`${where}: no at-large body up on ${date}`);
      continue;
    }
    const playerId = core.people.get(world.playerId!)!.id;
    const voterId = [
      playerId,
      ...core.households.get(core.people.get(playerId)!.householdId)!.memberIds,
    ].find(
      (id) =>
        ageOnDate(makeIsoDate(core.people.get(id)!.birthDate), core.date) >=
        parameter("votingAge"),
    ) as PersonId;
    director.watch(core, voterId);
    advanceCore(core, addDays(date, -1));
    const visit = stagedPollingVisit(core, director.ledger, voterId, date);
    const race = visit?.contests.find((c) => c.seatIds.includes(group[0]!.id));
    if (!visit || !race || race.candidates.length <= race.seatIds.length) {
      passed.push(
        `${where}: ${race ? `${race.candidates.length} names for ${race.seatIds.length} seats` : "no visit to the polls"}`,
      );
      continue;
    }
    return { world, where, date, group, visit, race, voterId, passed };
  }
  throw new Error(
    `No drawn place had an at-large race with more names than seats (seed ${seed}):\n${passed.join("\n")}`,
  );
}

describe("the ballot's at-large race", () => {
  it("is one race, marks that can be changed, counted only once cast", () => {
    const { world, where, date, group, visit, race, voterId, passed } = drawn();
    const seats = race.seatIds.length;
    process.stdout.write(
      `ballot-at-large (GOLDEN_PATH_SEED=${seed}): ${where}, ${group[0]!.title}, ${seats} seats, ${race.candidates.length} names on ${date}; passed over: ${passed.join(" | ") || "none"}\n`,
    );
    const { core, director } = world;
    const api = coreAPI(core);

    // One block for the race, whatever the number of seats; its field is every candidate of every seat, once.
    const races = visit.contests.filter((c) =>
      c.seatIds.includes(group[0]!.id),
    );
    expect(races.length, `${where}: races for ${group[0]!.title}`).toBe(1);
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

    // Each name says where they stand, as they filed, and who is the voter's own name.
    const scene = pollingScene(core, visit);
    for (const c of scene.contests.flatMap((row) => row.candidates)) {
      const { platform } = filingOf(api, c.filingId) as unknown as FilingRow;
      expect(
        c.stands.map((stand) => stand.question),
        `${where}: ${c.name}`,
      ).toEqual(platform.map((entry) => entry.split("=")[0]));
      // Said inside a sentence ("For a balanced operating budget"), never with a capital of its own.
      for (const stand of c.stands)
        expect(stand.said ?? "", where).not.toMatch(/^An? |^The /);
      expect(c.me, where).toBe(c.personId === voterId);
    }
    // One candidate said yes to backing another: each sees it on the other's card, and nobody else does.
    const [asker, backer] = race.candidates;
    api
      .moduleState(CAMPAIGNS_MODULE_ID)
      .table("endorsements")
      .put({
        id: `endorsement:${asker!.filingId}:${backer!.personId}`,
        filingId: asker!.filingId,
        contestId: race.id,
        candidateId: asker!.personId,
        speakerId: backer!.personId,
        organizationId: null,
        answer: "yes",
      });
    const cardsAs = (personId: PersonId) =>
      pollingScene(core, { ...visit, record: { ...visit.record, personId } })
        .contests.find((c) => c.id === race.id)!
        .candidates.filter((c) => c.backsMeFor || c.iBack)
        .map((c) => [c.personId, !!c.backsMeFor, c.iBack]);
    expect(cardsAs(asker!.personId), where).toEqual([
      [backer!.personId, true, false],
    ]);
    expect(cardsAs(backer!.personId), where).toEqual([
      [asker!.personId, false, true],
    ]);
    expect(cardsAs(voterId), where).toEqual([]);

    // Every place marked, at the polls as the page marks them.
    const player = new BenchPlayer(core, director);
    player.select(voterId);
    player.pollingPlace = visit;
    const mark = (candidateId: string) =>
      player.markBallot(race.id, candidateId);
    const names = race.candidates.map((c) => c.personId);
    const first = names.slice(0, seats);
    const another = names[seats]!;
    const onPaper = (record: PollingVisitRecord) =>
      race.seatIds.flatMap((id) => record.marked[id] ?? []).sort();
    const sent = () =>
      race.seatIds.filter((id) =>
        api
          .moduleState(VOTING_MODULE_ID)
          .table("chosen")
          .get(`${id}|${voterId}`),
      );

    let record = first.map(mark).at(-1)!;
    expect(onPaper(record), where).toEqual([...first].sort());
    expect(record.status, `${where}: a full race is not a cast ballot`).toBe(
      "open",
    );
    expect(sent(), `${where}: nothing reaches the count yet`).toEqual([]);
    expect(ballotOf(api, race.id, voterId), where).toBeNull();
    const shown = () =>
      pollingScene(core, player.pollingPlace!).contests.find(
        (c) => c.id === race.id,
      )!.marked;
    expect([...shown()].sort(), where).toEqual([...first].sort());

    // One name too many is refused; taking one off makes room for another.
    expect(() => mark(another), where).toThrow();
    mark(first[0]!);
    record = mark(another);
    const final = [...first.slice(1), another].sort();
    expect(onPaper(record), where).toEqual(final);

    // Cast, and the count reads exactly the names left on the paper.
    player.castVotes();
    expect(player.pollingPlace, `${where}: the visit is over`).toBeUndefined();
    expect(sent().length, where).toBe(seats);
    holdElection(api, race.id);
    const ballot = ballotOf(api, race.id, voterId)!;
    expect(ballot.voted, where).toBe(true);
    expect([...(ballot.choices ?? [ballot.choice])].sort(), where).toEqual(
      final,
    );
  }, 900000);
});

/** The paper's own rules, on a race for one and a race for two. */
describe("marking the paper", () => {
  const race = (id: string, seatIds: string[]) => ({
    id,
    seatIds,
    candidates: ["a", "b", "c"].map((personId) => ({ personId })),
  });
  const visit = {
    record: { id: "v", marked: {}, status: "open" },
    contests: [race("one", ["one"]), race("two", ["two", "too"])],
  } as unknown as PollingVisit;
  const ledger = { pollingVisits: new Map() } as unknown as Ledger;
  let now = visit;
  const mark = (contestId: string, candidateId: string) => {
    const record = markBallot(ledger, now, contestId, candidateId);
    now = { ...now, record };
    return record.marked;
  };

  it("replaces in a race for one, and fills the places of a race for two", () => {
    expect(mark("one", "a")).toEqual({ one: "a" });
    expect(mark("one", "b")).toEqual({ one: "b" });
    expect(mark("one", "b")).toEqual({});
    mark("two", "a");
    expect(mark("two", "b")).toEqual({ two: "a", too: "b" });
    expect(() => mark("two", "c")).toThrow();
    expect(mark("two", "a")).toEqual({ too: "b" });
    expect(mark("two", "c")).toEqual({ two: "c", too: "b" });
    expect(now.record.status).toBe("open");
  });
});
