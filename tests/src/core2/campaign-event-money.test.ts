/**
 * A campaign's evening out is paid from money the campaign can spend (pool
 * item campaign-event-ignores-set-aside-money). A campaign sets money aside
 * for circulators and for a poll; the day's choices offered an evening
 * whenever the account held the venue's price, so a rival's evening spent the
 * circulators' money and the next circulators' payment left the account below
 * zero: "Invalid nonnegative integer journal amount: owner after" stopped the
 * world on 2025-10-08 at I Liyang, Northern Mariana Islands. In a place drawn
 * from all 56 on a seed nobody chose (GOLDEN_PATH_SEED pins one), the played
 * world gets past every day a campaign holds circulators' money and every
 * campaign's account still covers the money it has set aside for them. A
 * place where no campaign sets money aside for circulators in the year is
 * named and passed over.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { CAMPAIGNS_MODULE_ID } from "../../../src/core2/modules/campaigns";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
/** The year played looking for a campaign that sets money aside for circulators, and the days played after it does. */
const DAYS = 400;
const AFTER = 30;

interface Row {
  readonly id: string;
  readonly organizationId: string;
  readonly circulatorFundMinor?: number;
}

it(`a played world's campaigns play through the days a rival's evening could spend the circulators' money (seed ${seed})`, () => {
  const was = setBookkeeping(false);
  const tried: string[] = [];
  try {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `campaign-event-money:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const rowsOf = () =>
        coreAPI(core)
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("campaigns")
          .rows() as unknown as Row[];
      // Play until a campaign sets money aside for circulators, then a month.
      let days = 0;
      while (
        days < DAYS &&
        !rowsOf().some((row) => (row.circulatorFundMinor ?? 0) > 0)
      ) {
        advanceCore(core, addDays(makeIsoDate(core.date), 5));
        days += 5;
      }
      if (!rowsOf().some((row) => (row.circulatorFundMinor ?? 0) > 0)) {
        tried.push(
          `${where}: no campaign set money aside for circulators in ${DAYS} days`,
        );
        continue;
      }
      advanceCore(core, addDays(makeIsoDate(core.date), AFTER));
      let withFund = 0;
      for (const row of rowsOf()) {
        const fund = row.circulatorFundMinor ?? 0;
        if (fund <= 0) continue;
        withFund++;
        expect(
          core.organizations.get(row.organizationId)?.liquidMinor ?? 0,
          `${where}: ${row.id}: the account covers its circulators' fund`,
        ).toBeGreaterThanOrEqual(fund);
      }
      if (!withFund) {
        tried.push(`${where}: the fund was paid out within ${AFTER} days`);
        continue;
      }
      process.stdout.write(
        `CIRCULATORS ${where}: ${withFund} campaigns hold a fund on ${core.date}; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place had a campaign set money aside for circulators (seed ${seed}): ${tried.join("; ")}`,
    );
  } finally {
    setBookkeeping(was);
  }
}, 1_800_000);
