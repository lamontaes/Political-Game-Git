/**
 * No purchase spends the money a campaign has set aside for circulators.
 * `freeMinor` is what a campaign holds and has not set aside; an ad, mail or a
 * poll was budgeted from raised less spent, which counts the circulators' fund
 * (an evening out did the same and stopped the world at I Liyang, Northern
 * Mariana Islands, 2025-10-08; the evening was fixed in
 * campaign-event-money.test.ts). In a place drawn from all 56 on a seed nobody
 * chose (GOLDEN_PATH_SEED pins one): once a campaign holds circulators' money
 * and more besides, an ad and mail bought with everything it can leave the
 * fund covered in its account. A place where no campaign holds money beyond
 * its fund in the year is named and passed over.
 */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import {
  CAMPAIGNS_MODULE_ID,
  freeMinor,
  runAd,
  sendMail,
  type CampaignRow,
} from "../../../src/core2/modules/campaigns";
import { coreAPI } from "../../../src/core2/state";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
const DAYS = 400;

it(`an ad and mail never spend the circulators' fund (seed ${seed})`, () => {
  const was = setBookkeeping(false);
  const tried: string[] = [];
  try {
    for (let draw = 0; draw < DRAWS; draw += 1) {
      const place = drawPlace(seed, `campaign-set-aside:${draw}`);
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const { core } = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      });
      const api = coreAPI(core);
      const rows = () =>
        api
          .moduleState(CAMPAIGNS_MODULE_ID)
          .table("campaigns")
          .rows() as unknown as CampaignRow[];
      const buyersNow = () =>
        rows().filter(
          (c) =>
            (c.circulatorFundMinor ?? 0) > 0 &&
            c.raisedMinor - c.spentMinor > (c.circulatorFundMinor ?? 0),
        );
      // Play until a campaign holds a fund and money beyond it.
      let days = 0;
      while (days < DAYS && !buyersNow().length) {
        advanceCore(core, addDays(makeIsoDate(core.date), 5));
        days += 5;
      }
      const buyers = buyersNow();
      if (!buyers.length) {
        tried.push(
          `${where}: no campaign held money beyond its fund in ${DAYS} days`,
        );
        continue;
      }
      for (const buyer of buyers) {
        const fund = buyer.circulatorFundMinor ?? 0;
        runAd(api, {
          filingId: buyer.filingId,
          amountMinor: 10 ** 9,
          quiet: true,
        });
        sendMail(api, buyer.filingId, 10 ** 9, true);
        const after = rows().find((c) => c.id === buyer.id)!;
        expect(
          after.raisedMinor - after.spentMinor,
          `${where}: ${buyer.id}: the fund is still in the account`,
        ).toBeGreaterThanOrEqual(fund);
        expect(freeMinor(after), buyer.id).toBeGreaterThanOrEqual(0);
      }
      process.stdout.write(
        `SET ASIDE ${where}: ${buyers.length} campaigns bought with everything they could on ${core.date}; passed over: ${tried.join("; ") || "none"}\n`,
      );
      return;
    }
    throw new Error(
      `no drawn place had a campaign holding money beyond its circulators' fund (seed ${seed}): ${tried.join("; ")}`,
    );
  } finally {
    setBookkeeping(was);
  }
}, 1_800_000);
