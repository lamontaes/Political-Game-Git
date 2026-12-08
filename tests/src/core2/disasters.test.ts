/**
 * The town's disasters are the world's own (owner, Dec 7, 2026: "simulated
 * disasters replace the real FEMA ones"). A world whose county's exposure
 * builds a disaster begins it on its own day, pays the aid its law in force
 * gives on the declaration, and the money balances; with no builder open the
 * repairs go to the town's outside market.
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
  disasterRepairsPaid,
  townDisasters,
} from "../../../src/core2/modules/disasters";
import { OUTSIDE_MARKET_KIND } from "../../../src/core2/opening-outside-market";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const MONTHS = 12;

const total = (core: CoreState) =>
  [...core.people.values(), ...core.organizations.values()].reduce(
    (n, row) => n + row.liquidMinor,
    0,
  ) +
  [...core.cashJournal.externalFlowsByOwner.values()].reduce(
    (n, row) => n + row.netMinor,
    0,
  );

describe(`the world's disasters in the town (seed ${seed})`, () => {
  it("begins on the world's own day, pays the aid the law gives, and balances", () => {
    const town = drawStruckTown(seed, "core2-disasters", {
      months: MONTHS,
      maxDraws: 400,
    });
    // The player's own world: every module the bench installs, its homes
    // among them (a disaster damages the town's owned homes).
    const { core } = buildBenchWorld(town.place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: town.place.key,
    });
    const api = coreAPI(core);
    const opened = core.date;
    const start = total(core);
    const disaster = playToTownDisaster(core, MONTHS + 3, town.where);
    const where = `${town.where}: disaster ${disaster.number}`;
    const end = addDays(makeIsoDate(disaster.declared), 1);
    advanceCore(core, end);
    const due = townDisasters(api).filter(
      (row) => row.begins > opened && row.begins <= end,
    );
    const events = [...core.durableLog.values()].filter(
      (row) => row.kind === "hazard.disaster",
    );
    // One public, newsworthy event per disaster begun, on its day.
    expect(events.length, where).toBe(due.length);
    for (const row of due)
      expect(
        events.find(
          (event) => event.facts?.disasterNumber === String(row.number),
        )?.date,
        where,
      ).toBe(row.begins);
    // What was paid is the aid each disaster's record gives, and no more.
    for (const row of due.filter((one) => one.declared < end)) {
      const paid = disasterAssistancePaid(api).filter(
        (one) => one.disaster === row.number,
      );
      const households = damagedHomesOf(api, row.number).reduce(
        (n, home) => n + home.aidMinor,
        0,
      );
      const cents = paid.reduce((n, one) => n + one.cents, 0);
      // A disaster that damaged owners' homes paid their households' aid.
      if (households > 0)
        expect(
          cents,
          `${where}: disaster ${row.number}`,
        ).toBeGreaterThanOrEqual(households);
      expect(cents, `${where}: disaster ${row.number}`).toBeLessThanOrEqual(
        households +
          Math.round((row.publicCostMinor ?? 0) * (row.federalShare ?? 0)) +
          1,
      );
    }
    for (const row of disasterRepairsPaid(api)) {
      const owed = damagedHomesOf(api, row.disaster).reduce(
        (n, home) => n + home.repairsOwedMinor,
        0,
      );
      expect(row.cents, where).toBeLessThanOrEqual(owed);
    }
    expect(total(core), where).toBe(start);
    process.stdout.write(
      `town disasters: ${where}; ${events.length} begun by ${core.date}, ${disasterAssistancePaid(api).length} payments, ${disasterRepairsPaid(api).length} repairs\n`,
    );
  }, 900_000);

  it("pays repairs to the town's outside market when no builder is open", () => {
    // Draws from all 56; a town whose county builds no disaster within the
    // year is passed over unopened. In the opened town the builders are
    // closed to a trade other than building on the eve of the declaration,
    // so the repairs have only the town's outside market to go to.
    const tried: string[] = [];
    for (let skip = 0, opened = 0; opened < 6; opened++) {
      const town = drawStruckTown(seed, "core2-disasters-edge", {
        months: MONTHS,
        maxDraws: 2000,
        skip,
      });
      skip = town.draw + 1;
      // The player's own world: every module the bench installs.
      const { core } = buildBenchWorld(town.place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: town.place.key,
      });
      const api = coreAPI(core);
      const disaster = playToTownDisaster(core, MONTHS + 3, town.where);
      const where = `${town.where}: disaster ${disaster.number}`;
      const eve = addDays(makeIsoDate(disaster.declared), -1);
      if (eve > core.date) advanceCore(core, eve);
      if (!damagedHomesOf(api, disaster.number).length) {
        tried.push(`${where}: no owners' homes damaged`);
        continue;
      }
      // The repairs are paid where the player lives on the day.
      const home = core.people.get(core.playerId ?? "")?.placeId;
      const market = [...core.organizations.values()].find(
        (org) => org.kind === OUTSIDE_MARKET_KIND && org.placeId === home,
      );
      if (!market) {
        tried.push(`${where}: no outside market recorded for the town`);
        continue;
      }
      for (const org of core.organizations.values())
        if (org.classification === "enterprise:construction")
          (org as { classification?: string }).classification =
            "enterprise:other";
      advanceCore(core, addDays(makeIsoDate(disaster.declared), 1));
      const payee = api.accounts().main(market.id);
      const repairs = disasterRepairsPaid(api).filter(
        (row) => row.disaster === disaster.number && row.cents > 0,
      );
      expect(repairs.length, `${where}: paid repairs`).toBeGreaterThan(0);
      for (const row of repairs) expect(row.to, `${where}: payee`).toBe(payee);
      // The payment is in the journal: the payee's account took in at least
      // what the repairs paid.
      const credited = core.cashJournal.totalsByAccount.get(payee);
      const paid = repairs.reduce((n, row) => n + row.cents, 0);
      expect(credited?.grossCreditMinor ?? 0, where).toBeGreaterThanOrEqual(
        paid,
      );
      expect(core.cashJournal.latestByAccount.get(payee), where).toBeDefined();
      process.stdout.write(
        `disaster repairs to the outside market: ${where}; ${paid} cents to ${payee}; journal ${core.cashJournal.latestByAccount.get(payee)?.id ?? ""}; draw ${town.draw}\n`,
      );
      return;
    }
    throw new Error(
      `no town disaster paid repairs to an outside market (seed ${seed}):\n${tried.join("\n")}`,
    );
  }, 1_800_000);
});
