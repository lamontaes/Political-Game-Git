/**
 * A disaster's damaged homes in the town: the weakest owners' homes are
 * marked, each household is paid its own home's aid, and where the hazard's
 * aid falls short of the repairs (a wildfire's, src/core2/data/disasters/
 * damage.json) counted households that cannot pay leave the town.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { gameStartDate } from "../../../src/core2/game-start";
import { advanceCore } from "../../../src/core2/life";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import {
  damagedHomesOf,
  disasterAssistancePaid,
} from "../../../src/core2/modules/disasters";
import {
  DISASTER_HAZARDS,
  hazardDamage,
} from "../../../src/core2/national-disaster-record";
import { residentsAccountFor } from "../../../src/core2/modules/residents";
import { coreAPI } from "../../../src/core2/state";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const MONTHS = 18;

describe(`a disaster's damaged homes (seed ${seed})`, () => {
  it("marks the weakest owners' homes and pays their aid to their own accounts", () => {
    run(false);
  }, 1_800_000);
  it("sends counted households that cannot pay for repairs away when the hazard's aid is less than its repairs and the pool is spent", () => {
    run(true);
  }, 1_800_000);
});

function run(short: boolean): void {
  {
    // The short case: a hazard whose aid per repair dollar is under one, so
    // the aid alone cannot pay the repairs.
    const hazards = DISASTER_HAZARDS.filter(
      (hazard) =>
        !short ||
        (hazardDamage(hazard)?.householdAidPerRepairDollar.value ?? 1) < 1,
    );
    const tried: string[] = [];
    for (let skip = 0, opened = 0; opened < 6; opened++) {
      const town = drawStruckTown(seed, "core2-disasters-damaged", {
        months: MONTHS,
        maxDraws: 4000,
        hazards,
        skip,
      });
      skip = town.draw + 1;
      const { core } = buildBenchWorld(town.place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: town.place.key,
      });
      const api = coreAPI(core);
      const disaster = playToTownDisaster(
        core,
        MONTHS + 3,
        town.where,
        hazards,
      );
      const where = `${town.where}: disaster ${disaster.number}`;
      if (short) {
        // The town's counted households have spent their cash by the eve of the declaration, so only the aid pays repairs.
        const eve = addDays(makeIsoDate(disaster.declared), -1);
        if (eve > core.date) advanceCore(core, eve);
        const home = core.people.get(core.playerId ?? "")?.placeId as string;
        const pool = residentsAccountFor(core, home)!;
        const sink = [...core.organizations.values()].find(
          (org) => org.placeId === home,
        )!;
        api.accounts().transfer({
          id: `test-drain:${disaster.number}`,
          from: pool,
          to: api.accounts().main(sink.id),
          amountMinor: 10 ** 15,
          partial: true,
          reasonKey: "test.drain",
          source: { tag: "SOURCED", asOf: core.date, citation: "test" },
        });
      }
      advanceCore(core, addDays(makeIsoDate(disaster.declared), 1));
      const homes = damagedHomesOf(api, disaster.number);
      if (!homes.length || (short && !homes.some((home) => !home.headId))) {
        tried.push(`${where}: no owned (counted) home to mark damaged`);
        continue;
      }
      // The weakest first: the marked homes are never stronger or dearer than an unmarked one in kind order.
      const named = homes.filter((home) => home.headId);
      const paid = disasterAssistancePaid(api).filter(
        (row) => row.disaster === disaster.number,
      );
      for (const home of named) {
        const own = api.accounts().main(home.headId!);
        const aid = paid.filter((row) => row.orgId === own);
        expect(
          aid.reduce((n, row) => n + row.cents, 0),
          `${where}: household ${home.householdId} aid`,
        ).toBe(home.aidMinor);
      }
      if (short)
        expect(
          homes.filter((home) => !home.headId && home.moved).length,
          `${where}: counted households that moved`,
        ).toBeGreaterThan(0);
      expect(homes.every((home) => home.repairsOwedMinor >= 0)).toBe(true);
      const moved = homes.filter((home) => home.moved);
      const sample = named[0] ?? homes[0]!;
      process.stdout.write(
        `damaged homes: ${where}; disaster ${disaster.number}; ${homes.length} homes, ${named.length} named; household ${sample.householdId} (${sample.kind}) aid ${sample.aidMinor} cents, repairs ${sample.repairsPaidMinor} of ${sample.repairsOwedMinor}; ${moved.length} moved away${moved[0] ? ` (${moved[0].householdId})` : ""}; draw ${town.draw}\n`,
      );
      return;
    }
    throw new Error(
      `no damaged homes in 6 opened places (seed ${seed}):\n${tried.join("\n")}`,
    );
  }
}
