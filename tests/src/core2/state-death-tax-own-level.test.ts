// @vitest-environment node
/**
 * A state's estate and inheritance taxes are its own, owed beside the
 * federal estate tax: a state with none has none in force, and a bill that
 * creates one at 16 percent raises it from nothing. Before, a state with no
 * row read the federal rate as its own, so the same bill weighed as a cut.
 * The state is the first, in a fixed order, whose own century left it no
 * estate tax at this seed (no state opens with an inheritance tax).
 */
import { expect, it } from "vitest";
import { buildBenchWorld } from "../../../src/bench/world";
import { setBookkeeping } from "../../../src/core2/bookkeeping";
import { gameStartDate } from "../../../src/core2/game-start";
import { billValueInForce } from "../../../src/core2/laws-bill-values";
import { lawInForce } from "../../../src/core2/modules/laws";
import { provisionStance } from "../../../src/core2/modules/legislature";
import { coreAPI } from "../../../src/core2/state";
import { openingAmountRows } from "../../../src/core2/laws-starting";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import { placeLocalities } from "../../../src/core2/places";
import "../../../src/core2/electorate-century";

const SEED = "612deadbcae7ad23";
const STATE = corePlaceStateIdentities()
  .map((s) => s.jurisdictionKey)
  .find(
    (key) =>
      placeLocalities(key).length > 0 &&
      !openingAmountRows(SEED, key, gameStartDate()).some(
        (r) => r.series === "estate-tax",
      ),
  )!;
const PLACE = placeLocalities(STATE)[0]!.key;

it(
  `a state with no estate or inheritance tax has none in force, not the federal rate (${STATE} ${PLACE}, seed ${SEED})`,
  // Measured 7.9 s alone on Nov 15 (building the world is most of it); the
  // limit is about twice that, with room for a gate running two workers.
  { timeout: 20_000 },
  () => {
    const bookkeeping = setBookkeeping(false);
    try {
      const { core } = buildBenchWorld(SEED, gameStartDate(), {
        twoLevel: true,
        placeKey: PLACE,
      });
      const api = coreAPI(core);
      for (const series of ["estate-tax", "inheritance-tax"] as const) {
        const own = billValueInForce(
          api,
          { kind: "law-amount", series },
          STATE,
        );
        expect(own.value, `${series} in ${STATE}`).toBe(0);
        expect(own.recordId, `${series} in ${STATE}`).toBeNull();
      }
      // The federal estate tax is still in force at its own level.
      const federal = lawInForce(api, "estate-tax").levels.find(
        (level) => level.level === "federal",
      );
      const federalRate = openingAmountRows(SEED, "US", gameStartDate()).find(
        (r) => r.series === "estate-tax",
      )?.value;
      expect(federal?.row?.value).toBe(federalRate);
      // A state bill that creates a 16 percent estate tax raises it.
      expect(
        provisionStance(
          api,
          {
            kind: "law-amount",
            series: "estate-tax",
            value: 16,
            unit: "percent-top-rate",
          },
          "state",
          STATE,
        ),
      ).toEqual({
        question: "us-policy-positions:fiscal.graduated-income-tax",
        position: 1,
      });
    } finally {
      setBookkeeping(bookkeeping);
    }
  },
);
