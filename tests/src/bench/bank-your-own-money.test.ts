/**
 * The Money screen says what is yours (the CTO, Dec 22, on the Needham play:
 * a player with two roommates saw $8,160 as their cash, and the roommates'
 * loans as theirs). In towns drawn at random, for everyone who shares a home:
 * the cash is their own account's, and a loan is listed only when it is in
 * their name or is the mortgage on the home, which is marked as shared.
 */
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { bankView } from "../../../src/bench/bank";
import { buildBenchWorld } from "../../../src/bench/world";

const seed = process.env.GOLDEN_PATH_SEED ?? "your-own-money";
const PLACES = 3;

it(`shows each person at home their own money (seed ${seed})`, () => {
  setBookkeeping(false);
  const seen = { homes: 0, housemates: 0, othersLoans: 0 };
  for (let draw = 0; draw < 8; draw += 1) {
    if (draw >= PLACES && seen.housemates && seen.othersLoans) break;
    const place = drawPlace(`${seed}:${draw}`, "your-own-money");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    const { core } = buildBenchWorld(place.seed, gameStartDate(), {
      twoLevel: true,
      placeKey: place.key,
    });
    advanceCore(core, addDays(makeIsoDate(core.date), 35));
    const loans = coreAPI(core).moduleState("credit").table("loans");
    let told = "";
    for (const home of core.households.values()) {
      const members = home.memberIds
        .map((id) => core.people.get(id)!)
        .filter((person) => person?.alive);
      if (members.length < 2) continue;
      const total = members.reduce((n, person) => n + person.liquidMinor, 0);
      let counted = false;
      for (const person of members) {
        const view = bankView(core, person.id);
        if (!view) continue;
        counted = true;
        const who = `${where}: ${person.id} of ${home.id}`;
        expect(view.cash.nowMinor, who).toBe(person.liquidMinor);
        expect(view.cash.householdMinor, who).toBe(total);
        const open = (
          loans.query("byHousehold", [home.id]) as unknown as {
            id: string;
            open: boolean;
            kind: string;
            borrowerId: string;
            balanceMinor: number;
          }[]
        ).filter((loan) => loan.open && loan.balanceMinor > 0);
        for (const loan of open) {
          const debt = view.debts.find((row) => row.id === loan.id);
          if (loan.borrowerId === person.id) expect(debt?.own, who).toBe(true);
          else if (loan.kind === "mortgage") expect(debt?.own, who).toBe(false);
          else {
            seen.othersLoans += 1;
            expect(debt, `${who}: ${loan.id} is not theirs`).toBeUndefined();
          }
        }
      }
      if (!counted) continue;
      seen.homes += 1;
      if (home.shape !== "housemates") continue;
      seen.housemates += 1;
      told ||= `${home.id}: ${members.map((person) => person.liquidMinor).join(" + ")} = ${total}`;
    }
    console.log(`OWN-MONEY ${where}: housemates ${told || "none"}`);
  }
  console.log(`OWN-MONEY ${JSON.stringify(seen)}`);
  expect(seen.housemates, "a home of housemates").toBeGreaterThan(0);
  expect(seen.othersLoans, "a loan somebody else at home owes").toBeGreaterThan(
    0,
  );
}, 900_000);
