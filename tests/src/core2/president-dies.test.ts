/**
 * Whoever the law puts next is the President everywhere the game reads one,
 * from the day they rise: when a sitting President dies, and when a
 * President-elect dies before the oath (U.S. Const. amend. XX, § 3).
 * Replay a printed world with SUCCESSION_SEED.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { wordPrintedStory } from "../../../src/bench/archive-words";
import { knownCard } from "../../../src/bench/card";
import { namedInParts } from "../../../src/bench/montage";
import { OPENING_WARMUP_DAYS, buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  latestApproval,
  presidentElection,
} from "../../../src/core2/modules/national-opinion";
import type { CoreAPI, CoreState } from "../../../src/core2/types";
import {
  OFFICES_MODULE_ID,
  seatWinner,
  termOnSeat,
  type TermRow,
} from "../../../src/core2/modules/offices";
import {
  FEDERAL_HOUSE,
  FEDERAL_SENATE,
} from "../../../src/core2/modules/legislature";
import {
  LEADERSHIP_MODULE_ID,
  presidingOfficer,
} from "../../../src/core2/modules/leadership";
import { officialsIn } from "../../../src/core2/modules/officials";
import { PRESS_MODULE_ID } from "../../../src/core2/modules/press";
import { successions } from "../../../src/core2/modules/succession";
import { restoreWorld, snapshotWorld } from "../../../src/core2/snapshot";
import { nativityFact } from "../../../src/core2/nativity";
import { placeStateKey } from "../../../src/core2/place-map";
import { coreAPI } from "../../../src/core2/state";
import { civicFill } from "../../../src/director/civic-roles";
import { recordOpeningStory } from "../../../src/director/opening-story";

const seed =
  process.env["SUCCESSION_SEED"] ??
  `succession-${randomBytes(4).toString("hex")}`;
const SEAT = "seat:US:president";
const start = gameStartDate();

const officialIds = (api: CoreAPI, body: string) =>
  officialsIn(api, body).map((row) => row.id);

const termOf = (api: CoreAPI) =>
  api
    .moduleState(OFFICES_MODULE_ID)
    .table("terms")
    .query("bySeatStatus", [SEAT, "serving"])[0] as unknown as TermRow;

function die(api: CoreAPI, personIds: readonly string[]) {
  for (const id of personIds) api.updatePerson(id, { alive: false });
  api.emit({
    id: `test-death:${personIds.join(":")}`,
    date: api.state.date,
    kind: "life.death",
    personIds,
    placeId: api.state.people.get(personIds[0]!)!.placeId,
    source: { tag: "SOURCED", citation: "test", asOf: api.state.date },
  });
}

/**
 * The one who rose is the only President, holding the seat's own term, with
 * one record of taking office.
 */
function isPresident(api: CoreAPI, rises: string, at: string) {
  expect(
    officialsIn(api, "US:president").map((row) => [
      row.id,
      row.seatId,
      row.termId,
    ]),
    `${at}: the President`,
  ).toEqual([[rises, SEAT, termOf(api).id]]);
  const rose = successions(api).filter((row) => row.seatId === SEAT);
  expect(
    rose.map((row) => row.successorId),
    at,
  ).toEqual([rises]);
  const took = [...api.state.durableLog.values()].filter(
    (row) =>
      row.kind === "took-office" &&
      row.facts?.["seatId"] === SEAT &&
      row.date === rose[0]!.date,
  );
  expect(
    took.map((row) => row.personIds),
    `${at}: who took office`,
  ).toEqual([[rises]]);
}

/** The paper on the day tells the succession once, by its own record. */
function oneStory(api: CoreAPI, at: string, inOffice = true) {
  const rose = successions(api).find((row) => row.seatId === SEAT)!;
  const wire = api.moduleState(PRESS_MODULE_ID).table("wire");
  expect(wire.get(rose.id), `${at}: the story of it`).toBeTruthy();
  expect(
    wire.get(`took-office:${rose.id}`),
    `${at}: a second story`,
  ).toBeFalsy();
  // Nobody prints that the seat is empty: it was filled the day it was left.
  const facts = api.state.durableLog.get(rose.id)!.facts!;
  expect(
    wire.get(facts.vacatedBy!),
    `${at}: a story that the seat is empty`,
  ).toBeFalsy();
  // The story names the office they rose to, and says who died in it.
  const story = wordPrintedStory(api.state as CoreState, {
    id: "printed",
    kind: "press.printed",
    date: api.state.date,
    facts: { sourceRecordId: rose.id },
  })!;
  const name = (id: string) => {
    const { givenName, familyName } = api.state.people.get(id)!;
    return `${givenName} ${familyName}`;
  };
  const said = [story.headline, ...(story.paragraphs ?? [story.lede])].join(
    " | ",
  );
  process.stdout.write(`${at}: ${said}\n`);
  expect(said, at).toContain(name(rose.successorId));
  expect(said, at).toContain("President");
  expect(said, at).not.toContain("Vice President");
  expect(/acting President/.test(said), at).toBe(rose.acting);
  expect(/now President/.test(said), at).toBe(!rose.acting);
  if (inOffice) expect(said, at).toContain(name(rose.previousId!));
  expect(/died|dies|death/.test(said), at).toBe(inOffice);
}

describe(`the successor is the President (seed ${seed})`, () => {
  it("a sitting President dies, then with the Vice President: one President, one record, one story", () => {
    const world = buildBenchWorld(seed, start, { twoLevel: true });
    const api = coreAPI(world.core);
    const at = `${world.place.key} (seed ${seed})`;
    process.stdout.write(`a sitting President dies in ${at}\n`);
    const [dead] = officialIds(api, "US:president");
    const [vice] = officialIds(api, "US:vice-president");
    const opened = snapshotWorld(world.core);
    die(api, [dead!]);
    isPresident(api, vice!, at);
    oneStory(api, at);
    expect(officialIds(api, "US:vice-president"), at).not.toContain(vice);
    // Their page counts their years as President from the day they rose.
    const page = JSON.stringify(knownCard(world.core, world.playerId!, vice!));
    expect(page, at).toMatch(/president since 2025/i);
    expect(page, at).not.toMatch(/ president since (?!2025)/i);
    // A speech that cites the late President doesn't stand them in the room.
    expect(
      namedInParts(
        world.core,
        [{ part: 0, sourceRecordIds: [dead!, vice!] }],
        1,
        world.playerId!,
      ),
      at,
    ).toEqual([[vice]]);

    // With both gone the law passes the office further down the line.
    restoreWorld(world.core, opened);
    const again = coreAPI(world.core);
    die(again, [dead!, vice!]);
    const next = successions(again).find((row) => row.seatId === SEAT)!;
    expect(next.acting, `${at}: ${next.position}`).toBe(true);
    expect([dead, vice], at).not.toContain(next.successorId);
    isPresident(again, next.successorId, `${at}, ${next.position}`);
    oneStory(again, at);
  });

  it("the player is Vice President when the President dies: they rise, and no council is made up to swear them in", () => {
    const world = buildBenchWorld(seed, start, { twoLevel: true });
    const { core } = world;
    const api = coreAPI(core);
    const at = `${world.place.key} (seed ${seed})`;
    const playerId = core.playerId!;
    // Old enough for the office, whoever the town's player is.
    api.updatePerson(playerId, { birthDate: "1970-05-01" });
    const player = core.people.get(playerId)!;
    // The record of birth the law asks for, which the world writes for its
    // officials and for no other resident yet.
    player.pastFacts = [
      ...(player.pastFacts ?? []),
      nativityFact({
        seed: core.seed,
        personId: playerId,
        placeId: player.placeId,
        birthDate: player.birthDate,
        date: makeIsoDate(core.date),
        qualified: true,
        source: { tag: "SOURCED", citation: "test", asOf: core.date },
      }),
    ];
    seatWinner(api, {
      seatId: "seat:US:vice-president",
      officeId: termOnSeat(api, "seat:US:vice-president")!.officeId,
      personId: playerId,
      identity: {
        givenName: player.givenName,
        familyName: player.familyName,
        gender: "recorded",
        birthDate: player.birthDate,
        homeState: placeStateKey(player.placeId)!,
      },
      party: officialsIn(api, "US:president")[0]!.party,
      endDate: null,
      reached: "elected",
      resultId: "test-vice-president",
      title: "Vice President",
      winnerId: playerId,
      news: false,
    });
    advanceCore(core, addDays(start, 1));
    die(api, officialIds(api, "US:president"));
    const rose = successions(api).find((row) => row.seatId === SEAT)!;
    expect(rose.successorId, `${at}: ${JSON.stringify(rose.passedOver)}`).toBe(
      playerId,
    );
    const [giver] = civicFill(
      "oath-giver",
      core,
      {
        personId: playerId,
        causeId: `took-office:${rose.id}`,
        date: core.date,
      } as never,
      new Set(),
    );
    const giversPost = [
      presidingOfficer(api, FEDERAL_HOUSE),
      presidingOfficer(api, FEDERAL_SENATE),
    ];
    process.stdout.write(`${at}: the oath is given by ${giver}\n`);
    expect(giversPost, `${at}: who gives the oath`).toContain(giver);
    const rosesOffice = termOf(api).officeId;
    expect(rosesOffice, at).toBeTruthy();
    const madeUp = api
      .moduleState(LEADERSHIP_MODULE_ID)
      .table("posts")
      .rows()
      .filter((row) => row.chamber === rosesOffice);
    expect(madeUp, `${at}: posts at the President's own office`).toEqual([]);
  });

  it("a President-elect dies before the oath: the Vice President-elect takes it, and the game opens on their address", () => {
    let rises = "";
    const fresh = buildBenchWorld(seed, start, {
      twoLevel: true,
      warmUpDays: OPENING_WARMUP_DAYS,
      opensLater: true,
      chooseIdentity: (core) => {
        expect(core.date < start, "the weeks before day one").toBe(true);
        const early = coreAPI(core);
        rises = officialIds(early, "US:vice-president")[0]!;
        die(early, officialIds(early, "US:president"));
        oneStory(early, "the weeks before day one", false);
      },
    });
    const api = coreAPI(fresh.core);
    const at = `${fresh.place.key} (seed ${seed})`;
    process.stdout.write(`a President-elect dies in ${at}\n`);
    expect(fresh.core.date, at).toBe(start);
    isPresident(api, rises, at);
    // Nobody is President before the term begins, so the oath is that day.
    expect(termOf(api).startDate, at).toBe(start);
    expect(officialsIn(api, "US:president")[0]!.serviceStart, at).toBe(start);
    expect(
      fresh.core.durableLog.has(`inauguration:${start}`),
      `${at}: the inauguration`,
    ).toBe(true);
    expect(
      recordOpeningStory(fresh.core, fresh.playerId as never),
      `${at}: the President's address`,
    ).toBeTruthy();
    // The country is polled on them from the race their ticket won.
    advanceCore(fresh.core, addDays(start, 1));
    expect(latestApproval(api)?.sourceRecordIds, `${at}: approval`).toContain(
      presidentElection(api)!.termId,
    );
  });
}, 600_000);
