import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  damagedHomesOf,
  disasterRepairsPaid,
  townDisasters,
} from "../../../src/core2/modules/disasters";
import {
  outsideMarketFor,
  residentsAccountFor,
  residentsRuntime,
} from "../../../src/core2/modules/residents";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState, PlaceId } from "../../../src/core2/types";
import {
  drawStruckTown,
  playToTownDisaster,
} from "../../support/town-disasters";

// A disaster declared in a town with no builder and no recorded outside
// market stopped the game: "No outside market recorded for jurisdiction_b0f9"
// (Guthrie, Oklahoma, Oct 2026). The player had moved by then to a town of
// the world with neither. The repairs are paid in the town the disaster
// damaged, and the year plays through. Draw and wait: a town whose county's
// exposure builds a disaster within the year, from a fresh seed.
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const MONTHS = 12;

const BUILDER_CLASSIFICATION = "enterprise:construction";

/** A town's open builders: the payees the repairs go to first. */
const openBuilders = (core: CoreState, placeId: PlaceId) =>
  [...core.organizations.values()].filter(
    (org) =>
      org.classification === BUILDER_CLASSIFICATION &&
      org.placeId === placeId &&
      !core.finance.closures.has(org.id),
  );

const marketAt = (core: CoreState, placeId: PlaceId): boolean => {
  try {
    outsideMarketFor(core, residentsRuntime(core)!, placeId);
    return true;
  } catch {
    return false;
  }
};

/** Who could be paid for repairs the day before a disaster is declared. */
interface Payees {
  readonly builders: number;
  readonly market: boolean;
}

/** The world's disaster records that name damaged homes, by disaster number. */
const damagedRecords = (core: CoreState) =>
  [...core.durableLog.values()]
    .filter((row) => row.kind === "hazard.disaster")
    .map((row) => ({
      row,
      number: Number(row.facts?.disasterNumber),
      damagedHomes: Number(row.facts?.damagedHomes ?? 0),
    }))
    .filter((d) => d.damagedHomes > 0);

/** The town's disasters declared after today and by `end`, in date order. */
const dueIn = (core: CoreState, end: string) =>
  townDisasters(coreAPI(core))
    .filter((d) => d.declared > core.date && d.declared <= end)
    .sort((a, b) => a.declared.localeCompare(b.declared));

/**
 * Plays to `end`, stopping the day before each disaster is declared to note
 * the town's payees as they stand then, and returns the disasters that
 * damaged homes with the payees noted.
 */
function playTo(core: CoreState, end: string) {
  const payees = new Map<number, Payees>();
  for (const disaster of dueIn(core, end)) {
    const eve = addDays(makeIsoDate(disaster.declared), -1);
    if (core.date < eve) advanceCore(core, eve);
    // The player may have moved: the repairs are paid where they live on the day.
    const town = core.people.get(core.playerId ?? "")!.placeId;
    payees.set(disaster.number, {
      builders: openBuilders(core, town).length,
      market: marketAt(core, town),
    });
  }
  advanceCore(core, end);
  return damagedRecords(core).map((d) => ({
    ...d,
    payees: payees.get(d.number),
  }));
}

/** The ledger balances. */
function checkLedger(core: CoreState, where: string): void {
  expect(core.cashJournal.totals.grossDebitMinor, where).toBe(
    core.cashJournal.totals.grossCreditMinor,
  );
}

/**
 * The first town by id, other than `besides`, where people of this world live
 * and keep a residents account: a town the player can move to, whose
 * households must not be asked to pay for repairs in the opened town.
 */
function townToMoveTo(core: CoreState, besides: PlaceId): PlaceId | undefined {
  const towns = new Set<PlaceId>();
  for (const person of core.people.values())
    if (person.alive && person.placeId !== besides) towns.add(person.placeId);
  return [...towns]
    .sort((a, b) => a.localeCompare(b))
    .find((town) => residentsAccountFor(core, town) !== undefined);
}

it(`pays a disaster's repairs in the damaged town when the player has moved to another town (seed ${seed})`, () => {
  setBookkeeping(false);
  try {
    const tried: string[] = [];
    for (let draw = 0, skip = 0; draw < 6; draw += 1) {
      const drawn = drawStruckTown(seed, "disasters-no-market-moved", {
        months: MONTHS,
        maxDraws: 2000,
        skip,
      });
      skip = drawn.draw + 1;
      const { core } = buildBenchWorld(drawn.place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: drawn.place.key,
      });
      const where = drawn.where;
      const api = coreAPI(core);
      const disaster = playToTownDisaster(core, MONTHS + 3, where);
      const end = addDays(makeIsoDate(disaster.declared), 30);
      const declared = makeIsoDate(disaster!.declared);
      if (addDays(declared, -1) > core.date)
        advanceCore(core, addDays(declared, -1));
      // The one forced step. On today's main the player is still in the opened
      // town on the eve, where builders are open. They move, alone, to a town
      // of this world with nobody to pay, through the writer the moves engine
      // uses when a household member leaves the others behind.
      const player = core.people.get(core.playerId!)!;
      const town = townToMoveTo(core, player.placeId);
      expect(town, `${where}: a town to move to`).toBeDefined();
      const countyId = [...core.people.values()].find(
        (person) => person.placeId === town && person.countyId,
      )?.countyId;
      // A player who holds a job in the town cannot move away alone; the next
      // drawn town is tried.
      try {
        api.relocatePeopleV1({
          personIds: [player.id],
          placeId: town!,
          ...(countyId ? { countyId } : {}),
          // A household that is only the player moves whole, under its own id; one
          // with others splits the player off under a new id (`relocatePeopleV1`).
          householdId:
            core.households.get(player.householdId)!.memberIds.length === 1
              ? player.householdId
              : `${player.householdId}:moved:${player.id}:${core.date}`,
          source: {
            tag: "ESTIMATED",
            asOf: core.date,
            citation: `The test moves the player to ${town} before disaster ${disaster!.number} is declared.`,
            estimatedFrom: "disasters-no-market.test.ts",
          },
        });
      } catch (error) {
        if (!String(error).includes("holds the live job")) throw error;
        tried.push(`${where}: the player holds a job in the town`);
        continue;
      }
      const at = `${where}: disaster ${disaster!.number} in ${town}`;
      // The declaration day: the repairs find nobody to pay, and the day ends.
      advanceCore(core, declared);
      expect(core.people.get(player.id)!.placeId, at).toBe(town);
      const record = damagedRecords(core).find(
        (d) => d.number === disaster!.number,
      );
      if (!damagedHomesOf(api, disaster.number).length) {
        tried.push(`${where}: no owners' homes damaged`);
        continue;
      }
      expect(record, `${at}: a record of the damaged homes`).toBeDefined();
      advanceCore(core, end);
      const repaired = disasterRepairsPaid(api).filter(
        (r) => r.disaster === disaster!.number,
      );
      // The repairs are paid in the town the disaster damaged (the one the
      // world opened in), whatever town the player
      // lives in on the day: to that town's own open builders, and nothing is
      // asked of the town the player moved to.
      const opened = core.placeMetadata.housingTown as PlaceId;
      const builders = openBuilders(core, opened).map((org) =>
        api.accounts().main(org.id),
      );
      expect(
        builders.length,
        `${at}: the opened town's builders`,
      ).toBeGreaterThan(0);
      expect(repaired.length, `${at} repairs`).toBeGreaterThan(0);
      for (const row of repaired)
        expect(builders, `${at}: repair paid to ${row.to}`).toContain(row.to);
      console.log(
        `${where}: disaster ${disaster!.number} (${record!.row.id}, ${record!.damagedHomes} damaged homes), declared ${declared} with the player in ${town}: ${repaired.length} repair payments, all to the opened town ${opened}'s ${builders.length} builders; journal debit ${core.cashJournal.totals.grossDebitMinor} credit ${core.cashJournal.totals.grossCreditMinor} cents`,
      );
      checkLedger(core, where);
      return;
    }
    throw new Error(
      `no drawn town let the player move before its disaster (seed ${seed}): ${tried.join("; ")}`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);

it("a place drawn from all 56 where a disaster damaged homes pays repairs to a recorded payee, or to none where none is recorded", () => {
  const drawSeed =
    process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
  setBookkeeping(false);
  try {
    for (let skip = 0, opened = 0; opened < 6; opened++) {
      const drawn = drawStruckTown(drawSeed, "disasters-no-market", {
        months: MONTHS,
        maxDraws: 2000,
        skip,
      });
      skip = drawn.draw + 1;
      // The player's own world: every module the bench installs, its homes
      // among them (a disaster damages the town's owned homes).
      const { core } = buildBenchWorld(drawn.place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: drawn.place.key,
      });
      const where = drawn.where;
      const disaster = playToTownDisaster(core, MONTHS + 3, where);
      const damaged = playTo(
        core,
        addDays(makeIsoDate(disaster.declared), 30),
      ).filter((d) => damagedHomesOf(coreAPI(core), d.number).length > 0);
      if (!damaged.length) continue;
      const payments = disasterRepairsPaid(coreAPI(core));
      const repaired = new Set(payments.map((r) => r.disaster));
      const cents = (number: number) =>
        payments
          .filter((r) => r.disaster === number)
          .reduce((sum, r) => sum + r.cents, 0);
      for (const { row, number, damagedHomes, payees } of damaged) {
        const at = `${where}: disaster ${number} (${row.id}, ${damagedHomes} damaged homes)`;
        expect(payees, `${at} payees noted`).toBeDefined();
        const payee = payees!.builders > 0 || payees!.market;
        // A payee is recorded and was paid, or none is and nothing moved.
        expect(repaired.has(number), at).toBe(payee);
      }
      console.log(
        `${where}: damaged-home disasters ${damaged.map((d) => `${d.number} (${d.row.id}, ${d.damagedHomes} homes, builders ${d.payees?.builders}, outside market ${d.payees?.market}, repairs ${payments.filter((r) => r.disaster === d.number).length} payments of ${cents(d.number)} cents)`).join(", ")}; draw ${drawn.draw}; journal debit ${core.cashJournal.totals.grossDebitMinor} credit ${core.cashJournal.totals.grossCreditMinor} cents`,
      );
      checkLedger(core, where);
      return;
    }
    throw new Error(
      `no disaster damaged homes in 6 opened places (seed ${drawSeed})`,
    );
  } finally {
    setBookkeeping(true);
  }
}, 1_800_000);
