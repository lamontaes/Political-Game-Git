/**
 * Whoever the law puts next is the President everywhere the game reads one,
 * from the day they rise: when a sitting President dies, and when a
 * President-elect dies before the oath (U.S. Const. amend. XX, § 3).
 * Replay a printed world with SUCCESSION_SEED.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { OPENING_WARMUP_DAYS, buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  latestApproval,
  presidentElection,
} from "../../../src/core2/modules/national-opinion";
import type { CoreAPI } from "../../../src/core2/types";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { officialsIn } from "../../../src/core2/modules/officials";
import { PRESS_MODULE_ID } from "../../../src/core2/modules/press";
import { successions } from "../../../src/core2/modules/succession";
import { restoreWorld, snapshotWorld } from "../../../src/core2/snapshot";
import { coreAPI } from "../../../src/core2/state";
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
function oneStory(api: CoreAPI, at: string) {
  const rose = successions(api).find((row) => row.seatId === SEAT)!;
  const wire = api.moduleState(PRESS_MODULE_ID).table("wire");
  expect(wire.get(rose.id), `${at}: the story of it`).toBeTruthy();
  expect(
    wire.get(`took-office:${rose.id}`),
    `${at}: a second story`,
  ).toBeFalsy();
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
        oneStory(early, "the weeks before day one");
      },
    });
    const api = coreAPI(fresh.core);
    const at = `${fresh.place.key} (seed ${seed})`;
    process.stdout.write(`a President-elect dies in ${at}\n`);
    expect(fresh.core.date, at).toBe(start);
    isPresident(api, rises, at);
    // Nobody is President before the term begins, so the oath is that day.
    expect(termOf(api).startDate, at).toBe(start);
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
