// @vitest-environment node
/** The world's opening property tax is an estimate any law replaces; direct enactment fixture is not a vote. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import centuryAmounts from "../../../src/core2/data/laws/century-amounts.json";
import { provisionFor } from "../../../src/core2/bill-catalog";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import type { LawRowInput } from "../../../src/core2/laws-starting";
import {
  bodyJurisdiction,
  bodyReach,
  bodyRow,
  draftBill,
  memberKey,
} from "../../../src/core2/modules/legislature";
import {
  enactLaw,
  LAWS_MODULE_ID,
  lawChain,
  lawInForce,
} from "../../../src/core2/modules/laws";
import { townSeats } from "../../../src/core2/modules/offices";
import { coreAPI } from "../../../src/core2/state";

const replay = process.env.GOLDEN_PATH_SEED ?? randomBytes(8).toString("hex");
const place = drawPlace(replay, "starting-law-repeal-routes");
const series = "property-tax";
it(`the opening combined tax on a home is an estimate, not county law: ${place.name}, replay ${replay}`, () => {
  setBookkeeping(false);
  try {
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      placeKey: place.key,
      twoLevel: true,
    });
    const api = coreAPI(world.core);
    const chain = lawChain(api);
    expect(
      api
        .moduleState(LAWS_MODULE_ID)
        .table("laws")
        .query("bySeriesOnly", [series]),
      "A combined opening rate is not an enacted county statute",
    ).toEqual([]);
    const facts = api
      .moduleState(LAWS_MODULE_ID)
      .table("calibrations")
      .query("bySeriesOnly", [series]) as unknown as LawRowInput[];
    const current = lawInForce(api, series);
    // The world's own opening rate on a home, for the county the town lies
    // in (the town where it has none), inside the band its draw is held to.
    const where =
      chain.levels.find((l) => l.level === "county") ??
      chain.levels.find((l) => l.level === "city");
    expect(facts.length).toBe(1);
    expect(facts[0]!.jurisdiction).toBe(where!.jurisdiction);
    const band = (
      centuryAmounts as unknown as {
        openingLocalTaxes: {
          propertyTaxPercentOfValue: { spread: [number, number] };
        };
      }
    ).openingLocalTaxes.propertyTaxPercentOfValue.spread;
    expect(current.value).toBe(facts[0]!.value);
    expect(current.value!).toBeGreaterThanOrEqual(band[0]);
    expect(current.value!).toBeLessThanOrEqual(band[1]);
    expect(current.governing?.estimate).toBe(true);
    expect(current.governing?.id.startsWith("estimate:")).toBe(true);
    expect(current.governing?.source).toBeTruthy();
    for (const fact of facts) {
      expect(
        api.moduleCalendar(LAWS_MODULE_ID).get(`effect:${fact.id}`),
      ).toBeUndefined();
      expect(
        api
          .moduleCalendar(LAWS_MODULE_ID)
          .get(
            `effect:law:${fact.jurisdiction}:${fact.level}:${series}:${fact.tier}:${fact.effectiveDate}`,
          ),
      ).toBeUndefined();
    }
    const body = townSeats(api).find(
      (s) => s.holder && bodyRow(s.office.kind) && s.office.level !== "federal",
    );
    expect(body).toBeDefined();
    const provision = provisionFor({
      policyId: "law:property-tax",
      operation: "lower",
      amount: 0,
    });
    const bill = draftBill(api, {
      bodyOfficeId: body!.office.id,
      sponsorId: memberKey(body!.holder!),
      provisions: [provision],
    });
    expect(bill.authority.every((a) => a.allowed)).toBe(true);
    const row = enactLaw(api, {
      jurisdiction: bodyJurisdiction(api, body!.office.id),
      level: bodyReach(api, body!.office.id),
      series,
      value: 0,
      unit: "percent-of-home-value",
      effectiveDate: api.state.date,
      measureId: "reader-property-zero",
      citation: "Property-tax calibration reader fixture, not a vote",
      terms: { enactedByBill: bill.id },
    });
    const after = lawInForce(api, series);
    expect(after.governing?.id).toBe(row.id);
    expect(after.value).toBe(0);
    expect(after.levels.some((l) => l.row?.id.startsWith("estimate:"))).toBe(
      false,
    );
    expect(lawInForce(api, series, "2027-01-01").governing?.id).toBe(row.id);
    console.log(
      JSON.stringify({
        place: place.name,
        placeKey: place.key,
        replay,
        worldSeed: place.seed,
        originalRate: current.value,
        originalRecord: current.governing?.id,
        body: body!.office.id,
        bill: bill.id,
        replacement: row.id,
      }),
    );
  } finally {
    setBookkeeping(true);
  }
}, 600_000);
