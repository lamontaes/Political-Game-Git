// @vitest-environment node
/** A town opens with its own world's local sales tax, beside the state's; direct writer call is not a vote. */
import { randomBytes } from "node:crypto";
import { expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { buildBenchWorld } from "../../../src/bench/world";
import { provisionFor } from "../../../src/core2/bill-catalog";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  authorityFor,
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
// Reuse the audit's draw so its failing place can be replayed here unchanged.
const place = drawPlace(replay, "starting-law-repeal-routes");
it(`a town's local sales tax is its world's own, beside the state's: ${place.name}, replay ${replay}`, () => {
  setBookkeeping(false);
  try {
    const world = buildBenchWorld(place.seed, gameStartDate(), {
      placeKey: place.key,
      twoLevel: true,
    });
    const api = coreAPI(world.core);
    const chain = lawChain(api);
    const initial = lawInForce(api, "sales-tax");
    const stateRate =
      initial.levels.find((l) => l.level === "state")?.row?.value ?? 0;
    const local = initial.levels.filter((l) =>
      ["city", "county", "township"].includes(l.level),
    );
    const opening = local.find((l) => l.row)?.row;
    // No average stands in for a place: the town's own rate, or none.
    expect(
      api
        .moduleState(LAWS_MODULE_ID)
        .table("calibrations")
        .query("bySeriesOnly", ["local-sales-tax-average"]),
    ).toEqual([]);
    // A local sales tax stands only beside a state sales tax, at a share of its rate.
    const present = stateRate > 0;
    if (!present) expect(opening).toBeUndefined();
    if (opening) {
      // Levied by a government the town lies under, whose own body can change it.
      expect(chain.levels.map((l) => l.jurisdiction)).toContain(
        opening.jurisdiction,
      );
      expect(
        townSeats(api).some(
          (s) =>
            bodyRow(s.office.kind) &&
            bodyJurisdiction(api, s.office.id) === opening.jurisdiction,
        ),
      ).toBe(true);
      expect(opening.value).toBeGreaterThan(0);
      expect(opening.value!).toBeLessThanOrEqual(stateRate * 1.2 + 0.01);
      expect(String(opening.source)).toContain("state's rate");
      expect(initial.value).toBeCloseTo(stateRate + opening.value!, 4);
    }
    const provision = provisionFor({
      policyId: "law:sales-tax",
      operation: "lower",
      amount: 0,
    });
    expect(authorityFor(api, provision).allowed).toBe(present);
    const body = townSeats(api).find(
      (s) =>
        s.holder &&
        bodyRow(s.office.kind) &&
        ["county", "city"].includes(s.office.level),
    );
    let replacement: string | undefined;
    if (present && body) {
      const bill = draftBill(api, {
        bodyOfficeId: body.office.id,
        sponsorId: memberKey(body.holder!),
        provisions: [provision],
      });
      expect(bill.authority.every((a) => a.allowed)).toBe(true);
      const row = enactLaw(api, {
        jurisdiction: bodyJurisdiction(api, body.office.id),
        level: bodyReach(api, body.office.id),
        series: "sales-tax",
        value: 0,
        unit: "percent",
        effectiveDate: api.state.date,
        measureId: "reader-local-zero-rate",
        citation: "Local sales tax reader regression, not a vote",
        terms: { enactedByBill: bill.id },
      });
      replacement = row.id;
      const after = lawInForce(api, "sales-tax");
      expect(after.levels.some((l) => l.row?.id === row.id)).toBe(true);
      // The body's own zero replaces its level's opening rate.
      expect(after.levels.find((l) => l.row?.id === row.id)?.level).toBe(
        bodyReach(api, body.office.id),
      );
    }
    console.log(
      JSON.stringify({
        place: place.name,
        placeKey: place.key,
        replay,
        worldSeed: place.seed,
        stateRate,
        initialTax: initial.value,
        opening: opening?.id,
        localReplacement: replacement,
        localBody: body?.office.id,
      }),
    );
  } finally {
    setBookkeeping(true);
  }
}, 600_000);
