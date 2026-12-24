/**
 * The home the player lives in never falls behind; every other home can.
 * In towns drawn at random, a player whose home has no pay coming in lives a
 * year. Its money goes to food and medicine first, then the rent, and runs
 * short; what the rent can't get is let go and written down, nobody there gets a notice, and somebody else in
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
import { playerHomeId } from "../../../src/core2/player-home";
import { worldMonthlyHouseholdLivingCosts } from "../../../src/core2/reference/living-costs-data";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const TOWNS = Number(process.env.PLAYER_HOME_TOWNS ?? 1);
const DRAWS = 12;

/** The player's rent or mortgage, when their home has one of that kind. */
const homeBill = (core: CoreState, kind: string) =>
  [...(core.finance.obligationsByHousehold.get(playerHomeId(core)!) ?? [])]
    .map((id) => core.finance.contracts.get(id)!)
    .find((row) => !row.endedAt && row.id.startsWith(kind));

it.each(["lease:", "mortgage:"])(
  `the player's home never falls behind on its %s bill, and others still do (seed ${seed})`,
  (kind) => {
    setBookkeeping(false);
    const passed: string[] = [];
    let played = 0;
    for (let draw = 0; draw < DRAWS && played < TOWNS; draw += 1) {
      const place = drawPlace(`${seed}:${kind}${draw}`, "player-home");
      const at = `${place.name} (${place.key}), seed ${seed} draw ${draw}`;
      const { core, playerId } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const bill = homeBill(core, kind);
      if (!bill) {
        passed.push(`${at}: the home has no ${kind} bill`);
        continue;
      }
      const home = playerHomeId(core)!;
      const members = core.households.get(home)!.memberIds;
      // Nobody in the home has work, or keeps any they find.
      // Months somebody found a job: the rent counted on pay they then lost.
      const worked = new Set<string>();
      const quit = () => {
        for (const id of members) {
          const jobId = core.people.get(id)?.jobId;
          if (jobId && core.jobs.get(jobId)?.endsAt === undefined) {
            api.endJob(jobId, "test:quit", true);
            worked.add(core.date.slice(0, 7));
          }
        }
      };
      quit();
      const cash = () =>
        members.reduce(
          (n, id) => n + (core.people.get(id)?.liquidMinor ?? 0),
          0,
        );
      const opening = cash();
      const end = addDays(makeIsoDate(core.date), 365);
      const receipts = new Map<
        string,
        { day: string; paid: number; letGo: number }
      >();
      let lowest = opening;
      // The home's living bill never piles up: at most this month's is unpaid.
      const bills = () => {
        const flow = residentsRuntime(core)?.flows.get(
          `residents:outside-living:${home}`,
        );
        return { owed: flow?.arrearsMinor ?? 0, one: flow?.amountMinor ?? 0 };
      };
      // A month's food and medicine for these people, from the world's basket.
      const food = Math.round(
        (worldMonthlyHouseholdLivingCosts(
          core.seed,
          core.startedAt,
          members.length,
        )
          .categories.filter((row) =>
            ["food", "drugs", "medicalSupplies"].includes(row.key),
          )
          .reduce((n, row) => n + row.annualMeanUsd, 0) *
          100) /
          12,
      );
      // What the home spent on living, by month.
      const living = new Map<string, number>();
      // What the bank is still owed; it falls by what is paid and never grows.
      const balance = () =>
        Number(
          api.moduleState("housing").table("mortgages").get(bill.id)
            ?.balanceMinor ?? 0,
        );
      let owed = balance();
      while (core.date < end) {
        advanceCore(core, addDays(makeIsoDate(core.date), 7));
        quit();
        expect(playerHomeId(core), at).toBe(home);
        const receipt = core.finance.latestReceiptsByContract.get(bill.id);
        if (receipt)
          receipts.set(receipt.date.slice(0, 7), {
            day: receipt.date.slice(8),
            paid: receipt.paidMinor,
            letGo: receipt.letGoMinor ?? 0,
          });
        expect(bill.arrearsMinor, `${at}, ${core.date}: owed`).toBe(0);
        lowest = Math.min(lowest, cash());
        const living1 = bills();
        expect(
          living1.owed,
          `${at}, ${core.date}: living bills piling up`,
        ).toBeLessThanOrEqual(living1.one);
        const month = core.date.slice(0, 7);
        const plan = core.finance.livingPlans.get(home);
        const outside = core.households.get(home)!.outsideLivingPaid;
        living.set(
          month,
          (plan?.lastAt?.startsWith(month) ? plan.lastPaidMinor : 0) +
            (outside?.month === month ? outside.minor : 0),
        );
        expect(balance(), `${at}, ${core.date}: loan`).toBeLessThanOrEqual(
          owed,
        );
        owed = balance();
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
        `${at}: ${playerId} ${bill.id.split(":")[0]}, cash ${opening} to ${lowest}, ${receipts.size} months, paid ${sum("paid")}, let go ${sum("letGo")}, food ${food} a month, living ${[...living.values()].join("/")}, cases here ${mine.length}, elsewhere ${others.length}\n`,
      );
      expect(mine, `${at}: cases on the player's home`).toEqual([]);
      if (!sum("letGo") || !others.length) {
        passed.push(
          `${at}: let go ${sum("letGo")}, others' cases ${others.length}`,
        );
        continue;
      }
      // Fed first: a month whose rent got any money was followed by a month
      // whose food and medicine were bought in full.
      let fed = 0;
      for (const [month, row] of receipts) {
        const next = addDays(makeIsoDate(`${month}-28`), 7).slice(0, 7);
        // Due on the day the home buys its food, it waits for that food too.
        if (row.paid && row.day === "01")
          expect(
            living.get(month),
            `${at}: food in ${month}, with ${row.paid} of rent the same day`,
          ).toBeGreaterThanOrEqual(food);
        if (
          worked.has(month) ||
          !row.paid ||
          !living.has(next) ||
          next === core.date.slice(0, 7)
        )
          continue;
        expect(
          living.get(next),
          `${at}: food in ${next}, after ${row.paid} of rent in ${month}`,
        ).toBeGreaterThanOrEqual(food);
        fed += 1;
      }
      if (!fed) {
        passed.push(`${at}: the rent never got any money`);
        continue;
      }
      // It always eats: what a month's food and medicine cost beyond what the
      // home had to spend is on its record as eaten, to the cent, and not as
      // unpaid.
      let ate = 0;
      for (const row of api
        .moduleState("credit")
        .table("households")
        .query("byHousehold", [home])) {
        const month = addDays(makeIsoDate(String(row.date)), -1).slice(0, 7);
        // The month the game opened in has no shopping day of its own.
        if (month <= core.startedAt.slice(0, 7)) continue;
        const spent = living.get(month);
        if (spent === undefined)
          throw new Error(`${at}: ${month} wasn't watched`);
        expect(
          Number(row.fedMinor ?? 0),
          `${at}: eaten without the money in ${month}, having spent ${spent} of ${food}`,
        ).toBe(Math.max(0, food - spent));
        ate += Number(row.fedMinor ?? 0);
      }
      process.stdout.write(`${at}: eaten without the money ${ate}\n`);
      if (!ate) {
        passed.push(`${at}: its money covered every month's food`);
        continue;
      }
      const kept = api
        .moduleState("credit")
        .table("households")
        .query("byHousehold", [home])
        .reduce((n, row) => n + Number(row.letGoMinor ?? 0), 0);
      expect(
        kept,
        `${at}: let go on the home's monthly record`,
      ).toBeGreaterThan(0);
      played += 1;
    }
    expect(played, `towns passed over: ${passed.join(" | ")}`).toBe(TOWNS);
  },
  900_000,
);
