// @vitest-environment node
/**
 * A filled-in household pays a loan held outside the town as a flow of its
 * own. Each month its lender reads that flow as a full owner's contract is
 * read: a month it paid in full takes the loan down, and a month it left
 * unpaid counts toward the lender's patience (`missedMonths`), which the
 * foreclosure engine reads. The test draws places from all 56 and waits month
 * by month for a household that leaves its payment unpaid, naming every place
 * passed over; set GOLDEN_PATH_SEED to reproduce the draw.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore } from "../../../src/core2/life";
import { residentsRuntime } from "../../../src/core2/residents-reads";
import { coreAPI } from "../../../src/core2/state";
import type { CoreState } from "../../../src/core2/types";
import foreclosure from "../../../src/core2/data/housing/foreclosure.json" with { type: "json" };

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const DRAWS = 4;
const MONTHS = 8;

interface Loan {
  id: string;
  householdId: string;
  balanceMinor: number;
  monthsLeft: number;
  missedMonths?: number;
  foreclosedAt?: string;
  listedAt?: string;
}

/** The household each own mortgage flow belongs to (its id ends with it), by flow id. */
function ownFlows(core: CoreState) {
  const flows = new Map<
    string,
    {
      householdId: string;
      month?: string;
      asked: number;
      paid: number;
    }
  >();
  for (const flow of residentsRuntime(core)?.flows.values() ?? [])
    if (
      !flow.endedAt &&
      flow.financeKind === "household.mortgage" &&
      !flow.amountByContract
    )
      flows.set(flow.id, {
        householdId: flow.id.slice(flow.id.lastIndexOf(":") + 1),
        month: flow.lastPaidMonth,
        asked: flow.lastRequestedMinor ?? 0,
        paid: flow.lastPaidMinor ?? 0,
      });
  return flows;
}

function loans(core: CoreState): Map<string, Loan> {
  const rows = coreAPI(core)
    .moduleState("housing")
    .table("mortgages")
    .rows() as unknown as Loan[];
  return new Map(rows.map((row) => [row.householdId, { ...row }]));
}

/** The day after the housing engine's next monthly review. */
function afterNextReview(core: CoreState) {
  const day = coreAPI(core).parameter("housingReviewDay");
  const pad = String(day).padStart(2, "0");
  let review = makeIsoDate(`${core.date.slice(0, 7)}-${pad}`);
  if (review <= core.date)
    review = makeIsoDate(
      `${addDays(makeIsoDate(`${core.date.slice(0, 7)}-01`), 32).slice(0, 7)}-${pad}`,
    );
  return addDays(review, 1);
}

describe("a full household's own mortgage to a lender outside the town", () => {
  it("falls each month it is paid and counts each unpaid month toward the lender's patience", () => {
    setBookkeeping(false);
    const api = (core: CoreState) => coreAPI(core);
    const passed: string[] = [];
    let found: string | undefined;
    for (let draw = 0; draw < DRAWS && !found; draw++) {
      const place = drawPlace(
        draw === 0 ? seed : `${seed}:${draw}`,
        "housing-own-mortgage-late",
      );
      const where = `${place.name} (${place.key}), seed ${place.seed}`;
      const core = buildBenchWorld(place.seed, gameStartDate(), {
        twoLevel: true,
        placeKey: place.key,
      }).core;
      if (!ownFlows(core).size) {
        passed.push(
          `${where}: no filled-in household pays a loan held outside the town on ${core.date}`,
        );
        continue;
      }
      const days =
        api(core).parameter("jobsDaysPerYear") /
        api(core).parameter("macroMonthsPerYear");
      const patience = Math.ceil(foreclosure.federalDelinquencyDays / days);
      let unpaidMonths = 0,
        paidMonths = 0;
      for (let m = 0; m < MONTHS && unpaidMonths < 2; m++) {
        const before = loans(core);
        advanceCore(core, afterNextReview(core));
        const month = addDays(makeIsoDate(core.date), -1).slice(0, 7);
        const after = loans(core);
        const cases = api(core).moduleState("housing").table("foreclosures");
        for (const [flowId, flow] of ownFlows(core)) {
          const was = before.get(flow.householdId),
            now = after.get(flow.householdId);
          if (!was || !now || now.foreclosedAt || now.listedAt) continue;
          if (was.foreclosedAt || was.listedAt || was.monthsLeft <= 0) continue;
          if (flow.month !== month || flow.asked <= 0) continue;
          const at = `${where}, ${now.id} (${flowId}) in ${month}: asked ${flow.asked}, paid ${flow.paid}`;
          if (flow.paid < flow.asked) {
            unpaidMonths++;
            expect(now.missedMonths ?? 0, at).toBe((was.missedMonths ?? 0) + 1);
            if ((now.missedMonths ?? 0) > patience)
              expect(
                cases.rows().some((row) => row.mortgageId === now.id),
                `${at}: ${now.missedMonths} missed months, past ${patience}`,
              ).toBe(true);
          } else {
            paidMonths++;
            expect(now.missedMonths ?? 0, at).toBe(0);
            expect(now.balanceMinor, at).toBeLessThan(was.balanceMinor);
          }
        }
      }
      if (unpaidMonths > 0) {
        found = `${where}: ${unpaidMonths} unpaid and ${paidMonths} paid loan months read through ${core.date}`;
        break;
      }
      passed.push(
        `${where}: ${ownFlows(core).size} own loans, none left unpaid through ${core.date}`,
      );
    }
    process.stdout.write(
      `own mortgage late: ${found ?? "none found"}; passed over: ${passed.length ? passed.join("; ") : "none"}\n`,
    );
    expect(
      found,
      `no place left an own mortgage unpaid; passed over: ${passed.join("; ")}`,
    ).toBeDefined();
  }, 1_800_000);
});
