import { expect, it } from "vitest";
import { createLifeCore, advanceCore } from "../../../src/core2/life";
import { coreAPI } from "../../../src/core2/state";
import { worldCoreData } from "../../../src/core2/modules/world";
import { lawInForce, openLaws } from "../../../src/core2/modules/laws";
import { incomeTaxAct } from "../../../src/core2/law-reach/group-b-money";
import { reachParameter } from "../../../src/core2/law-reach/group-b-people";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { openingAmountRows } from "../../../src/core2/laws-starting";
import { corePlaceStateIdentities } from "../../../src/core2/place-lookup";
import { placeLocalities } from "../../../src/core2/places";
import "../../../src/core2/electorate-century";

// A vote that ends a place's graduated income tax writes a flat tax at that
// place's own old top rate times the median share real conversions chose. The
// place is the first town of the first state, in a fixed order, whose income
// tax this world's own century left graduated (seed flat-repeal-1).
const SEED = "flat-repeal-1";
const STARTED = "2026-10-15";
const graduatedState = corePlaceStateIdentities()
  .map((s) => s.jurisdictionKey)
  .find(
    (key) =>
      placeLocalities(key).length > 0 &&
      openingAmountRows(SEED, key, STARTED).some(
        (r) =>
          r.series === "income-tax" &&
          (r.terms as { system?: string } | undefined)?.system === "graduated",
      ),
  );
it(
  `ending a graduated income tax writes the place's own top rate times the conversion share (${graduatedState}, seed ${SEED})`,
  { timeout: 60_000 },
  () => {
    expect(graduatedState, "no state with a graduated tax").toBeDefined();
    const placeKey = placeLocalities(graduatedState!)[0]!.key;
    const core = createLifeCore(
      {
        seed: SEED,
        startedAt: STARTED,
        people: [],
        households: [],
        organizations: [],
        jobs: [],
        focusPersonIds: [],
        focusPlaceIds: [],
        calendarDates: [],
        gaps: [],
        placeMetadata: { placeKey },
      },
      { data: worldCoreData(), modules: [], scheduledWork: false },
    );
    openLaws(core);
    const api = coreAPI(core);
    const state = () =>
      lawInForce(api, "income-tax").levels.find((l) => l.level === "state")!
        .row!;
    const old = state();
    expect(
      old.value,
      `${graduatedState} ${placeKey}: a top rate`,
    ).toBeGreaterThan(0);
    expect(old.terms?.system, "graduated at the opening").toBe("graduated");
    advanceCore(core, addDays(makeIsoDate(core.date), 1));
    incomeTaxAct(api, {
      key: "us-policy-positions:fiscal.graduated-income-tax",
      level: "state",
      lawId: "fixture:flat-repeal",
      enacting: false,
      graduated: true,
    });
    const flat = state();
    expect(flat.id).not.toBe(old.id);
    expect(flat.unit).toBe("percent-flat");
    expect(flat.terms?.schedules).toBeUndefined();
    expect(flat.value).toBe(
      Math.round(
        old.value! * reachParameter("graduatedRepealFlatShareOfTopRate") * 1000,
      ) / 1000,
    );
    // Not the one national rate every place used to get.
    expect(flat.value).not.toBe(reachParameter("stateFlatIncomeTaxPercent"));
  },
);
