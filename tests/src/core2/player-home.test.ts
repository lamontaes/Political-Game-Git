/**
 * The home the player lives in never falls behind; every other home can.
 * In towns drawn at random, a player whose home has no pay coming in lives a
 * year. Its money goes to the rent first and runs out, what it can't cover is
 * let go and written down, nobody there gets a notice, and somebody else in
 * the same world still does.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { isPlayerHomeBill, playerHomeId } from "../../../src/core2/player-home";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const TOWNS = Number(process.env.PLAYER_HOME_TOWNS ?? 1);
const DRAWS = 12;

/** The player's rent or mortgage, when their home has one. */
const homeBill = (core: CoreState) =>
  [...(core.finance.obligationsByHousehold.get(playerHomeId(core)!) ?? [])]
    .map((id) => core.finance.contracts.get(id)!)
    .find((row) => !row.endedAt && isPlayerHomeBill(core, row));

it(`the player's home never falls behind, and others still do (seed ${seed})`, () => {
  setBookkeeping(false);
  const passed: string[] = [];
  let played = 0;
  for (let draw = 0; draw < DRAWS && played < TOWNS; draw += 1) {
    const place = drawPlace(`${seed}:${draw}`, "player-home");
    const at = `${place.name} (${place.key}), seed ${seed} draw ${draw}`;
    const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    const api = coreAPI(core);
    const bill = homeBill(core);
    if (!bill) {
      passed.push(`${at}: the home has no rent or mortgage`);
      continue;
    }
    const home = playerHomeId(core)!;
    const members = core.households.get(home)!.memberIds;
    // Nobody in the home has work, or keeps any they find.
    const quit = () => {
      for (const id of members) {
        const jobId = core.people.get(id)?.jobId;
        if (jobId && core.jobs.get(jobId)?.endsAt === undefined)
          api.endJob(jobId, "test:quit");
      }
    };
    quit();
    const cash = () =>
      members.reduce((n, id) => n + (core.people.get(id)?.liquidMinor ?? 0), 0);
    const opening = cash();
    const end = addDays(makeIsoDate(core.date), 365);
    const receipts = new Map<string, { paid: number; letGo: number }>();
    let lowest = opening;
    while (core.date < end) {
      advanceCore(core, addDays(makeIsoDate(core.date), 7));
      quit();
      expect(playerHomeId(core), at).toBe(home);
      const receipt = core.finance.latestReceiptsByContract.get(bill.id);
      if (receipt)
        receipts.set(receipt.id, {
          paid: receipt.paidMinor,
          letGo: receipt.letGoMinor ?? 0,
        });
      expect(bill.arrearsMinor, `${at}, ${core.date}: owed`).toBe(0);
      lowest = Math.min(lowest, cash());
    }
    const housing = api.moduleState("housing");
    const cases = [
      ...housing.table("cases").rows(),
      ...housing.table("foreclosures").rows(),
    ];
    const mine = cases.filter((row) => row.householdId === home);
    const others = cases.filter((row) => row.householdId !== home);
    const sum = (key: "paid" | "letGo") =>
      [...receipts.values()].reduce((n, row) => n + row[key], 0);
    process.stdout.write(
      `${at}: ${playerId} ${bill.id.split(":")[0]}, cash ${opening} to ${lowest}, ${receipts.size} months, paid ${sum("paid")}, let go ${sum("letGo")}, cases here ${mine.length}, elsewhere ${others.length}\n`,
    );
    expect(mine, `${at}: cases on the player's home`).toEqual([]);
    if (!sum("letGo") || !others.length) {
      passed.push(
        `${at}: let go ${sum("letGo")}, others' cases ${others.length}`,
      );
      continue;
    }
    // The home's money goes to the rent first: when it held a month's rent at
    // the start, that rent was paid.
    if (opening >= bill.amountMinor)
      expect(sum("paid"), `${at}: paid from ${opening}`).toBeGreaterThanOrEqual(
        bill.amountMinor,
      );
    for (const row of receipts.values())
      if (row.letGo) expect(row.paid, at).toBeLessThan(bill.amountMinor);
    const kept = api
      .moduleState("credit")
      .table("households")
      .query("byHousehold", [home])
      .reduce((n, row) => n + Number(row.letGoMinor ?? 0), 0);
    expect(kept, `${at}: let go on the home's monthly record`).toBeGreaterThan(
      0,
    );
    played += 1;
  }
  expect(played, `towns passed over: ${passed.join(" | ")}`).toBe(TOWNS);
}, 900_000);
