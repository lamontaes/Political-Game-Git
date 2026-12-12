/**
 * An official who helps a resident with a rent notice refers the household
 * to rent assistance: the open eviction case carries the referral, and the
 * rent assistance engine serves that household first while its notice stays
 * open. The test draws places from all 56 until a town resident brings a rent
 * notice to office hours, naming every place passed over; set
 * RENT_REFERRAL_SEED to reproduce the draw.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { appliedOn } from "../../../src/core2/law-reach/applied";
import { HOUSING_LINE_KEY } from "../../../src/core2/law-reach/group-a-money";
import { townShare } from "../../../src/core2/law-reach/group-b-money";
import {
  amendBudget,
  budgetsOf,
  governments,
} from "../../../src/core2/modules/budgets";
import {
  CASES_MODULE_ID,
  handleCase,
} from "../../../src/core2/modules/constituent-cases";
import { coreAPI } from "../../../src/core2/state";
import parameters from "../../../src/core2/data/laws/reach-group-a-parameters.json" with { type: "json" };

const seed = process.env.RENT_REFERRAL_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 8;
const MONTHS = 8;

interface OfficeCase {
  id: string;
  problem: string;
  status: string;
  personId: string;
  facts: Record<string, string | number>;
}
interface EvictionCase {
  id: string;
  householdId: string;
  open?: boolean;
  referredBy?: string;
  referredByCaseId?: string;
}

describe(`a rent notice an official helps with is served first by rent assistance (seed ${seed})`, () => {
  it("refers the household on its open notice, and the next rent assistance payment reaches it first", () => {
    setBookkeeping(false);
    try {
      const passed: string[] = [];
      for (let draw = 0; draw < DRAWS; draw++) {
        const place = drawPlace(`${seed}:${draw}`, "rent-notice-referral");
        const where = `${place.name} (${place.key}), seed ${place.seed}`;
        const core = buildBenchWorld(place.seed, gameStartDate(), {
          twoLevel: true,
          placeKey: place.key,
        }).core;
        const api = coreAPI(core);
        const evictions = api.moduleState("housing").table("cases");
        const office = api.moduleState(CASES_MODULE_ID).table("cases");
        // A resident's open rent-notice case whose notice is still open.
        const openRentCase = () =>
          (office.rows() as unknown as OfficeCase[]).find((row) => {
            if (row.problem !== "rent-notice" || row.status !== "open")
              return false;
            const notice = evictions.get(String(row.facts.caseId)) as
              EvictionCase | undefined;
            return notice?.open === true;
          });
        let brought: OfficeCase | undefined;
        for (let m = 0; m < MONTHS && !brought; m++) {
          advanceCore(core, addDays(makeIsoDate(core.date), 30));
          brought = openRentCase();
        }
        if (!brought) {
          passed.push(
            `${where}: no open rent notice brought to office hours in ${MONTHS} months`,
          );
          continue;
        }
        const funding = governments(api)
          .filter((gov) => budgetsOf(api, gov.id).length > 0)
          .map((gov) => ({ gov, share: townShare(api, gov) }))
          .filter((row) => row.share > 0)
          .sort((a, b) => b.share - a.share)[0];
        if (!funding) {
          passed.push(`${where}: no government with a budget reaches the town`);
          continue;
        }
        const done = handleCase(api, brought.id, "help");
        expect(done?.outcome, `${where}: ${brought.id}`).toBe(
          "referred-to-rent-assistance",
        );
        const noticeId = String(brought.facts.caseId);
        const notice = evictions.get(noticeId) as unknown as EvictionCase;
        expect(notice.referredBy, `${where}: ${noticeId}`).toBeTruthy();
        expect(notice.referredByCaseId, `${where}: ${noticeId}`).toBe(
          brought.id,
        );
        // One household's assistance on the line: the engine serves one.
        const annual = parameters.parameters.housingAssistanceAnnualMinor.value;
        const before = new Set(
          appliedOn(api, HOUSING_LINE_KEY).map((row) => row.targetId),
        );
        amendBudget(api, {
          governmentId: funding.gov.id,
          line: "housing",
          deltaMinor: Math.ceil(annual / funding.share),
          measureId: "rent-notice-referral-test",
        });
        let served: string[] = [];
        let stillOpen = false;
        for (let day = 0; day < 40 && !served.length; day++) {
          advanceCore(core, addDays(makeIsoDate(core.date), 1));
          served = appliedOn(api, HOUSING_LINE_KEY)
            .filter(
              (row) =>
                row.what === "rent-assistance" && !before.has(row.targetId),
            )
            .map((row) => row.targetId);
          stillOpen =
            (evictions.get(noticeId) as unknown as EvictionCase).open === true;
        }
        if (!served.length) {
          passed.push(
            `${where}: no rent assistance paid in 40 days after one household's assistance was added to ${funding.gov.id}`,
          );
          continue;
        }
        if (!stillOpen) {
          passed.push(
            `${where}: notice ${noticeId} closed before the payment day`,
          );
          continue;
        }
        expect(
          served,
          `${where}: notice ${noticeId} on ${notice.householdId}, referred by case ${brought.id}; served ${served.join(", ")}; places passed over: ${passed.join("; ") || "none"}`,
        ).toContain(notice.householdId);
        process.stdout.write(
          `rent-notice-referral: ${where}: notice ${noticeId} on ${notice.householdId}, referred by case ${brought.id}, paid; places passed over: ${passed.join("; ") || "none"}\n`,
        );
        return;
      }
      throw new Error(
        `no drawn place referred a rent notice that rent assistance then paid (seed ${seed}): ${passed.join("; ")}`,
      );
    } finally {
      setBookkeeping(true);
    }
    // Limit, measured (Dec 12): 24 draws took 29 to 70 s each, the slowest
    // at South Daytona, Florida (1267325). Eight draws, doubled: 1,120 s.
  }, 1_120_000);
});
