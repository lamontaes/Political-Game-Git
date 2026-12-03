// @vitest-environment node
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld, NoPlayerHereError } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { campaignParameter } from "../../../src/core2/campaign-data";
import { closenessBetween } from "../../../src/core2/closeness";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  LEGISLATURE_MODULE_ID,
  billJurisdiction,
  chairHears,
  chambersOf,
  draftBill,
  memberPosition,
  type BillRow,
} from "../../../src/core2/modules/legislature";
import { officialOf } from "../../../src/core2/modules/officials";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";

// A member's bill carries the names of the colleagues who know the sponsor and
// back it, by the rule the player's own bills use; the committee chair reads
// those names (the stopgap SG-LEGISLATURE-cosponsors-player-bills, which left
// every other member's bill without any, is gone).
const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(20).toString("hex");

it(`members' bills carry co-sponsors who know the sponsor and back the bill, seed ${seed}`, () => {
  setBookkeeping(false);
  const passedOver: string[] = [];
  for (let draw = 0; draw < 8; draw++) {
    const place = drawPlace(`${seed}:${draw}`, "congress-cosponsors");
    const where = `${place.name} (${place.key}), seed ${place.seed}`;
    process.stdout.write(`congress-cosponsors: ${where}\n`);
    let built: ReturnType<typeof buildBenchWorld>;
    try {
      built = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
    } catch (error) {
      if (!(error instanceof NoPlayerHereError)) throw error;
      passedOver.push(`${where}: ${error.message}`);
      continue;
    }
    const api = coreAPI(built.core);
    const named = (
      api
        .moduleState(LEGISLATURE_MODULE_ID)
        .table("bills")
        .rows() as unknown as BillRow[]
    ).filter(
      (b) =>
        billJurisdiction(api, b) === "US" &&
        b.sponsorId !== (built.core as unknown as CoreState).playerId &&
        (b.cosponsors?.length ?? 0) > 0,
    );
    if (named.length === 0) {
      passedOver.push(`${where}: no member's bill carries a name`);
      continue;
    }
    for (const bill of named) {
      expect(bill.cosponsors!.length, bill.number).toBeLessThanOrEqual(
        campaignParameter("cosponsorsMax"),
      );
      for (const id of bill.cosponsors!) {
        // Closeness is kept inside a state's delegation: a name comes from the sponsor's own state.
        expect(
          officialOf(api, id)?.stateKey,
          `${bill.number}: ${id} sits for the sponsor's state`,
        ).toBe(officialOf(api, bill.sponsorId)?.stateKey);
        expect(
          closenessBetween(api.state as CoreState, id, bill.sponsorId),
          `${bill.number}: ${id} knows the sponsor`,
        ).toBeGreaterThan(0);
        expect(
          memberPosition(api, bill.id, id).total,
          `${bill.number}: ${id} backs the bill`,
        ).toBeGreaterThan(0);
      }
      // The chair weighs those names: their closeness to each, at the decision's weight.
      const chamber = chambersOf(api, bill)[0]!;
      const read = chairHears(api, bill, chamber);
      const expected =
        campaignParameter("cosponsorChairWeight") *
        bill.cosponsors!.reduce(
          (sum, id) =>
            sum +
            closenessBetween(
              api.state as CoreState,
              read.chair.personId ?? `official:${read.chair.id}`,
              id,
            ),
          0,
        );
      expect(
        read.cosponsorPull,
        `${bill.number}: the chair reads the names`,
      ).toBeCloseTo(expected, 6);
    }
    // The played person is never signed on to a bill they were not asked about: make a cosponsor
    // the played person, and the same sponsor's next bill leaves them off.
    const first = named[0]!;
    const played = first.cosponsors![0]!;
    (api.state as CoreState).playerId = played;
    const again = draftBill(api, {
      bodyOfficeId: first.bodyOfficeId,
      sponsorId: first.sponsorId,
      provisions: first.provisions,
    });
    expect(
      again.cosponsors ?? [],
      "the played person is not signed on",
    ).not.toContain(played);
    process.stdout.write(
      `congress-cosponsors: ${named.length} member bill(s) carry names: ${named.map((b) => `${b.number} ${b.cosponsors!.length}`).join(", ")}\n`,
    );
    return;
  }
  throw new Error(
    `no drawn place had a member's bill with co-sponsors: ${passedOver.join("; ")}`,
  );
}, 1_800_000);
