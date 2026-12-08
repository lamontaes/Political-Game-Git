/**
 * A governor declares a state of emergency (pool items
 * office-declare-an-emergency-needs-opus-core-s and
 * world-governor-declares-emergency-in-play): in a played year the sitting
 * governor answers a federally declared disaster the day it is recorded, where
 * the state's law gives the power, with no hand call; the declaration cites a
 * disaster record from the disasters engine and the state's researched power,
 * and the state's budget line moves by its share of the non-federal cost of
 * the federal aid the world's disaster record gives, recorded with the
 * declaration. A random place from all 56 whose county's exposure builds a
 * disaster within the horizon.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import {
  BUDGETS_MODULE_ID,
  governments,
} from "../../../src/core2/modules/budgets";
import { federalAidFor } from "../../../src/core2/modules/disasters";
import {
  declareEmergency,
  emergencyPower,
  EXECUTIVE_MODULE_ID,
} from "../../../src/core2/modules/executive";
import { memberKey } from "../../../src/core2/modules/legislature";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const MONTHS = 18;

it("moves the state's budget line by the declaration's share of the non-federal cost", () => {
  const tried: string[] = [];
  for (let draw = 0, skip = 0; draw < 12; draw += 1) {
    const town = drawStruckTown(seed, "declare-emergency", {
      months: MONTHS,
      maxDraws: 2000,
      skip,
    });
    skip = town.draw + 1;
    const place = town.place;
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    tried.push(town.where);
    const core = world.core;
    const api = coreAPI(core);
    const sittingGovernor = () =>
      townSeats(api).find((s) => s.office.kind === "governor")?.holder;
    if (!sittingGovernor() || !emergencyPower(api)) continue;
    const ahead = playToTownDisaster(core, MONTHS + 3, town.where);
    const where = town.where;
    // The governor is not the player here: the engine answers the disaster
    // the day it is recorded (world-governor-declares-emergency-in-play).
    expect(memberKey(sittingGovernor()!), where).not.toBe(core.playerId);
    const state = governments(api).find((g) => g.level === "state")!;
    const spending = (): number =>
      (
        api
          .moduleState(BUDGETS_MODULE_ID)
          .table("budgets")
          .rows() as unknown as {
          governmentId?: string;
          id: string;
          spendingMinor: Record<string, number>;
        }[]
      )
        .filter((row) => row.id.startsWith(`budget:${state.id}:`))
        .reduce((sum, row) => sum + (row.spendingMinor.otherPrograms ?? 0), 0);
    const eve = addDays(makeIsoDate(ahead.begins), -1);
    if (eve > core.date) advanceCore(core, eve);
    const before = spending();
    advanceCore(core, addDays(makeIsoDate(ahead.begins), 1));
    // The aid the world's record gives on the day it begins.
    if (federalAidFor(api, ahead.number) <= 0) {
      tried.push(`${where}: disaster ${ahead.number} damaged no owned home`);
      continue;
    }
    // Whoever holds the office on the day it begins (an election may have
    // seated another since the world opened).
    const governor = sittingGovernor()!;
    const hazard = [...core.durableLog.values()].find(
      (row) =>
        row.kind === "hazard.disaster" &&
        row.facts?.disasterNumber === String(ahead.number),
    );
    expect(hazard, `${where}: disaster ${ahead.number}`).toBeDefined();
    const declared = (
      api
        .moduleState(EXECUTIVE_MODULE_ID)
        .table("emergencies")
        .rows() as unknown as {
        id: string;
        executiveId: string;
        hazardRecordId: string;
        basis: string;
        deltaMinor: number;
      }[]
    ).find((r) => r.hazardRecordId === hazard!.id);
    expect(
      declared,
      `${where}: no declaration for ${hazard!.id}`,
    ).toBeDefined();
    expect(declared!.executiveId, where).toBe(memberKey(governor));
    expect(declared!.basis, where).toContain("emergency");
    expect(declared!.deltaMinor, where).toBeGreaterThan(0);
    expect(spending() - before, where).toBe(declared!.deltaMinor);
    // The declaration is on the record and in the news, citing the disaster.
    const event = core.durableLog.get(`emergency-declared:${declared!.id}`);
    expect(event?.news, where).toBe(true);
    expect(event?.facts?.hazardRecordId, where).toBe(hazard!.id);
    // Only the sitting governor may declare, and once a disaster.
    expect(() =>
      declareEmergency(api, {
        executiveId: "person:nobody",
        hazardRecordId: hazard!.id,
      }),
    ).toThrow();
    expect(() =>
      declareEmergency(api, {
        executiveId: memberKey(governor),
        hazardRecordId: hazard!.id,
      }),
    ).toThrow();
    process.stdout.write(
      `EMERGENCY ${where}: ${hazard!.id} declared by ${declared!.executiveId} as ${declared!.id}, state budget line up ${declared!.deltaMinor}\n`,
    );
    return;
  }
  throw new Error(
    `No drawn town had a governor's disaster to answer: ${tried.join("; ")}`,
  );
}, 3_600_000);
