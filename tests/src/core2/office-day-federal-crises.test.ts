/**
 * The situation room (pool item office-stopgap-office-day-federal-president-
 * missing-record, SG-OFFICE-FED-situation-room): a disaster the disasters
 * engine writes when the world makes one opens the president's situation room
 * with the department that answers it, and the daily brief tells the
 * president. A random place from all 56 whose county's exposure builds a
 * disaster within the year.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  OFFICES_MODULE_ID,
  type TermRow,
} from "../../../src/core2/modules/offices";
import {
  cabinetOf,
  crisesToday,
  dailyBrief,
} from "../../../src/core2/office-day-federal-president";
import { federalParameter } from "../../../src/core2/office-day-federal";
import { coreAPI } from "../../../src/core2/state";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const MONTHS = 11;

it("opens the situation room on a disaster record, with the department that answers it", () => {
  const town = drawStruckTown(seed, "situation-room", {
    months: MONTHS,
    maxDraws: 2000,
  });
  {
    const place = town.place;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const core = world.core;
    const api = coreAPI(core);
    const where = town.where;
    const ahead = playToTownDisaster(core, MONTHS + 3, where);
    expect(crisesToday(api), where).toEqual([]);
    advanceCore(core, addDays(makeIsoDate(ahead.begins), 2));
    const crisis = crisesToday(api).find((row) =>
      row.recordId.startsWith(`disaster:${ahead.number}:`),
    );
    expect(crisis, `${where}: disaster ${ahead.number}`).toBeDefined();
    expect(crisis!.began, where).toBe(ahead.begins);
    expect(crisis!.department, where).toContain("Department of");
    expect(core.durableLog.get(crisis!.recordId)?.kind, where).toBe(
      "hazard.disaster",
    );
    // The secretary is whoever holds the post now, none while it is vacant.
    expect(crisis!.secretaryId, where).toBe(
      cabinetOf(api).find((row) => row.postId === crisis!.postId)?.holderId ??
        null,
    );
    // The president is told: the brief records the crisis with its source record.
    const president = (
      api
        .moduleState(OFFICES_MODULE_ID)
        .table("terms")
        .query("bySeatStatus", [
          "seat:US:president",
          "serving",
        ]) as unknown as TermRow[]
    )[0]!.personId;
    dailyBrief(api, president);
    expect(
      api.knows(president, `brief:crisis:${crisis!.recordId}`),
      where,
    ).toBeDefined();
    // The room closes once the days it stays open on a crisis have run.
    advanceCore(
      core,
      addDays(
        makeIsoDate(ahead.begins),
        federalParameter("situationRoomOpenDays") + 1,
      ),
    );
    expect(
      crisesToday(api).some((row) => row.recordId === crisis!.recordId),
      where,
    ).toBe(false);
  }
}, 3_600_000);
