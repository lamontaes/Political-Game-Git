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
import type { CoreAPI } from "../../../src/core2/types";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../../src/core2/modules/offices";
import { officialsIn } from "../../../src/core2/modules/officials";
import { PRESS_MODULE_ID } from "../../../src/core2/modules/press";
import { successions } from "../../../src/core2/modules/succession";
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

function presidentDies(api: CoreAPI): string {
  const [dead] = officialIds(api, "US:president");
  const [rises] = officialIds(api, "US:vice-president");
  api.updatePerson(dead!, { alive: false });
  api.emit({
    id: `test-death:${dead}`,
    date: api.state.date,
    kind: "life.death",
    personIds: [dead!],
    placeId: api.state.people.get(dead!)!.placeId,
    source: { tag: "SOURCED", citation: "test", asOf: api.state.date },
  });
  return rises!;
}

describe(`the successor is the President (seed ${seed})`, () => {
  it("a sitting President dies: one President, one record, one story", () => {
    const world = buildBenchWorld(seed, start, { twoLevel: true });
    const api = coreAPI(world.core);
    const at = `${world.place.key} (seed ${seed})`;
    process.stdout.write(`a sitting President dies in ${at}\n`);
    const rises = presidentDies(api);
    expect(officialIds(api, "US:president"), at).toEqual([rises]);
    expect(officialIds(api, "US:vice-president"), at).not.toContain(rises);
    const [row] = officialsIn(api, "US:president");
    expect([row!.seatId, row!.termId], at).toEqual([SEAT, termOf(api).id]);
    const rose = successions(api).find(
      (r) => r.seatId === SEAT && r.successorId === rises,
    );
    const took = world.core.durableLog.get(`took-office:${rose?.id}`);
    expect(took?.personIds, `${at}: who took office`).toEqual([rises]);
    expect(
      api.moduleState(PRESS_MODULE_ID).table("wire").get(took!.id),
      `${at}: a second story of the same succession`,
    ).toBeFalsy();
  });

  it("a President-elect dies before the oath: the Vice President-elect takes it, and the game opens on their address", () => {
    let rises = "";
    const fresh = buildBenchWorld(seed, start, {
      twoLevel: true,
      warmUpDays: OPENING_WARMUP_DAYS,
      opensLater: true,
      chooseIdentity: (core) => {
        expect(core.date < start, "the weeks before day one").toBe(true);
        rises = presidentDies(coreAPI(core));
      },
    });
    const api = coreAPI(fresh.core);
    const at = `${fresh.place.key} (seed ${seed})`;
    process.stdout.write(`a President-elect dies in ${at}\n`);
    expect(fresh.core.date, at).toBe(start);
    expect(officialIds(api, "US:president"), at).toEqual([rises]);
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
  });
}, 600_000);
