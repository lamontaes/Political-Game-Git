/**
 * Households that move into the played town find a home (stopgap
 * SG-WORLD-housing-new-home-buyers retired, built with #9117). Played in a
 * place drawn from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one;
 * the pin was Bastrop, Louisiana), on the second of March of its first year,
 * after February's arrivals and before March's housing review: every newcomer
 * to the town either buys (by the renters' rule, with its share of its
 * group's account and, when the household it was drawn like owns, that
 * home's value less its loan) or rents a home like that household's, and
 * every dollar balances. A town with no home for sale puts one owner's home
 * on the market first, as a household moving away would. A place where
 * February brought no newcomer, or none bought, none rented, or none brought
 * a sold home's money has not staged the case and is named and passed over.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { claimsInGroup, fundBalance } from "../../../src/core2/counted-money";
import { gameStartDate } from "../../../src/core2/game-start";
import { makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { weighCountedBuyers } from "../../../src/core2/modules/housing";
import { residentsRuntime } from "../../../src/core2/modules/residents";
import { coreAPI } from "../../../src/core2/state";
import { sellHome, stockOf } from "../../../src/core2/housing-writes";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
// Most of the 56 places' localities are small towns, where one February
// often brings one newcomer or none, so four draws can all pass over the case
// (seed 2f388baae9112015 drew four such towns); eight rarely do.
const DRAWS = 8;

/** One drawn place: null when its case was proved, else why it was passed over. */
function playPlace(draw: number): string | null {
  setBookkeeping(false);
  const drawn = drawPlace(seed, `housing-counted-newcomers:${draw}`);
  const PLACE = drawn.key;
  const { core } = buildBenchWorld(drawn.seed, gameStartDate(), {
    twoLevel: true,
    placeKey: PLACE,
  });
  const api = coreAPI(core);
  advanceCore(core, makeIsoDate(`${core.date.slice(0, 4)}-03-02`));
  const rt = residentsRuntime(core)!;
  const town = core.placeMetadata!.housingTown!;
  const homes = api.moduleState("housing").table("dwellings");
  type Home = {
    tenure: string;
    basis?: string;
    rentMinor?: number;
    valueMinor?: number;
  };
  // The town's newcomers waiting for March's review, each with the home of the household it was drawn like.
  const waiting = rt.newcomers
    .map((row) => ({ ...row, h: rt.store.liveHousehold(row.householdId) }))
    .filter((row) => row.h?.placeId === town && row.h.tenure === "other");
  let detail = `${drawn.name} (${PLACE}), world ${core.seed}, ${core.date}: ${waiting.length} newcomers to the town`;
  if (!waiting.length) return `${detail}: none`;
  // A small town can open with nothing for sale: no builder's new house yet
  // and no owner who has died or moved away, so a newcomer that would buy
  // finds no home and rents. Where the town has none for sale, one owner's
  // home goes on the market as a household moving away puts it (the
  // cheapest, so a newcomer can afford it), and the review has a home to sell.
  const stock = stockOf(api, town);
  const forSale =
    (stock?.newHomesForSale ?? 0) +
    (stock?.listings ?? []).reduce((n, l) => n + l.homes, 0);
  if (stock && forSale < 1) {
    const owned = (
      homes.rows() as unknown as {
        householdId: string;
        tenure: string;
        valueMinor?: number;
      }[]
    )
      .filter(
        (row) =>
          row.tenure === "own" &&
          rt.store.liveHousehold(row.householdId)?.placeId === town,
      )
      .sort(
        (x, y) =>
          (x.valueMinor ?? 0) - (y.valueMinor ?? 0) ||
          x.householdId.localeCompare(y.householdId),
      )[0];
    const seller = owned && rt.store.liveHousehold(owned.householdId);
    if (seller) {
      sellHome(api, seller.id, "moves.counted-departure", undefined, {
        placeId: town,
        weight: rt.store.weightOf(seller),
      });
      detail += ` (nothing for sale; ${seller.id}'s home put on the market)`;
    }
  }
  for (const row of waiting)
    expect(homes.get(`dwelling:${row.householdId}`), detail).toBeUndefined();
  const likeOwns = new Map(
    waiting.map((row) => [
      row.householdId,
      (homes.get(`dwelling:${row.likeId}`) as Home | undefined)?.tenure ===
        "own",
    ]),
  );
  const groupOf = new Map(
    waiting.map((row) => [row.householdId, row.h!.group]),
  );
  const perClaim = (group: number) =>
    fundBalance(api, rt, group) / claimsInGroup(rt, group);
  const perClaimBefore = new Map(
    [...groupOf.values()].map((group) => [group, perClaim(group)]),
  );

  // Every account the review can touch, before and after (see housing-counted-buy.test.ts).
  const funds = () =>
    [...rt.funds.values()].reduce((n, id) => n + api.accounts().balance(id), 0);
  const owners = [...core.organizations.keys()];
  const others = () =>
    owners.reduce(
      (n, id) => n + api.accounts().balance(api.accounts().main(id)),
      0,
    ) +
    [...core.cashJournal.externalFlowsByOwner.values()].reduce(
      (n, row) => n + row.netMinor,
      0,
    );
  const before = funds() + others();
  weighCountedBuyers(api);
  expect(funds() + others(), detail).toBe(before);
  expect(rt.newcomers.length, detail).toBe(0);

  const purchases = new Map(
    (
      api.moduleState("housing").table("purchases").rows() as unknown as {
        householdId: string;
        counted?: boolean;
        weight: number;
        downMinor: number;
        savingsMinor: number;
        broughtMinor?: number;
        leaseMonths: number;
      }[]
    )
      .filter((row) => row.counted && row.leaseMonths === 0)
      .map((row) => [row.householdId, row]),
  );
  let rented = 0;
  for (const row of waiting) {
    const h = rt.store.liveHousehold(row.householdId)!;
    const home = homes.get(`dwelling:${h.id}`) as Home | undefined;
    const bought = purchases.get(h.id);
    if (bought) {
      // It bought: an owner with a mortgage, its down payment covered by what it brought and its share.
      expect(home, `${detail}: ${h.id}`).toMatchObject({
        tenure: "own",
        basis: "purchase",
      });
      expect(h.tenure, h.id).toBe("mortgage");
      expect(
        bought.savingsMinor + (bought.broughtMinor ?? 0),
        `${detail}: ${h.id}`,
      ).toBeGreaterThanOrEqual(bought.downMinor);
      // Only a household drawn like an owner brings a sold home's money.
      if (!likeOwns.get(h.id))
        expect(bought.broughtMinor, h.id).toBeUndefined();
      // The other newcomers and residents in the group it left paid none of it.
      const group = groupOf.get(h.id)!;
      if (claimsInGroup(rt, group) > 0)
        expect(
          Math.abs(perClaim(group) - perClaimBefore.get(group)!),
          `${detail}: group ${group}`,
        ).toBeLessThanOrEqual(purchases.size);
    } else {
      // It rents a home like the one it was drawn like, at that home's rent, to the landlord, from next month.
      rented++;
      expect(home, `${detail}: ${h.id}`).toMatchObject({
        tenure: "rent",
        basis: "arrival",
      });
      expect(h.tenure, h.id).toBe("rent");
      const rent = rt.flows.get(`rent:${h.id}`);
      expect(rent && !rent.endedAt, h.id).toBe(true);
      expect(rent!.amountMinor, h.id).toBe(home!.rentMinor);
    }
  }
  const boughtHere = waiting.filter((row) => purchases.has(row.householdId));
  if (!boughtHere.length) return `${detail}: none bought`;
  if (!rented) return `${detail}: none rented`;
  // A newcomer drawn like an owner bought with what its old home sold for.
  if (
    !boughtHere.some(
      (row) => (purchases.get(row.householdId)!.broughtMinor ?? 0) > 0,
    )
  )
    return `${detail}: none brought a sold home's money`;
  return null;
}

it(`newcomers to the town buy or rent a home like the household they were drawn like, and the money balances (seed ${seed})`, () => {
  const tried: string[] = [];
  for (let draw = 0; draw < DRAWS; draw += 1) {
    const passed = playPlace(draw);
    if (passed === null) return;
    tried.push(passed);
  }
  throw new Error(
    `no drawn place staged buyers, renters and a sold home's money (seed ${seed}): ${tried.join("; ")}`,
  );
}, 600_000);
