/**
 * The country's disasters come from the climate's hazard levels at every date
 * (Nation, Nov 9; owner, Dec 7: no real disasters): each county's exposure to
 * flood, storm and wildfire grows with its hazard record's rate moved by the
 * warming, and a disaster begins in a state the month one of its counties
 * holds one more whole disaster than have reached it. Two small worlds, the
 * same but for the federal power-plant rule flipped on day one in one, run to
 * early 2028 (past the rule's 24 months of lag): the disasters are the
 * exposures', and the exposures differ by the laws.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { gameStartDate } from "../../../src/core2/game-start";
import { addDays, makeIsoDate } from "../../../src/core2/kernel/dates";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { hazardFactor } from "../../../src/core2/modules/climate";
import {
  enactLaw,
  openLaws,
  stateLawInForce,
} from "../../../src/core2/modules/laws";
import {
  nationalDisasterDetail,
  nationalEvents,
} from "../../../src/core2/modules/national-events";
import { buildPopulation } from "../../../src/core2/population";
import { coreAPI } from "../../../src/core2/state";
import { openClimate, openNationalEvents } from "../../support/open-modules";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const POWER_PLANTS =
  "us-federal-positions:energy-environment.limit-power-plant-carbon";

function run(flip: boolean) {
  const place = drawPlace(`${seed}:events`, "core2-national-events");
  const core = createLifeCore(
    buildPopulation({
      seed: place.seed,
      placeKey: place.key,
      startedAt: gameStartDate(),
      minimumPeople: 30,
    }),
  );
  openLaws(core);
  openClimate(core);
  openNationalEvents(core);
  const api = coreAPI(core);
  const opened = core.date;
  let open = 0;
  if (flip) {
    open = stateLawInForce(api, "US-OH", POWER_PLANTS).value ?? 0;
    enactLaw(api, {
      jurisdiction: "US",
      level: "federal",
      series: POWER_PLANTS,
      value: open ? 0 : 1,
      effectiveDate: addDays(makeIsoDate(core.date), 2),
      measureId: "events-test-power-plants",
      citation: "Twin world for the national events test",
    });
  }
  advanceCore(core, "2028-01-20");
  const exposures = api
    .moduleState("national-events")
    .table("exposure")
    .rows() as unknown as {
    id: string;
    counties: Record<string, [number, number]>;
  }[];
  const years =
    (Date.parse("2028-01-20") - Date.parse(opened)) / (365.25 * 86_400_000);
  return { api, place, open, exposures, years, events: nationalEvents(api) };
}

describe(`the country's disasters from the climate's hazard levels (seed ${seed})`, () => {
  it("makes disasters from county exposures that move only with the laws", () => {
    const base = run(false);
    const twin = run(true);
    // Every disaster is the world's own: it comes from a hazard level, and
    // a zero count must not pass silently.
    const made = base.events;
    expect(
      made.length,
      "the world made disasters from its exposures",
    ).toBeGreaterThan(0);
    const exposureIds = new Set(base.exposures.map((row) => row.id));
    for (const e of made) {
      expect(["flood", "storm", "wildfire"]).toContain(e.hazard);
      expect(
        exposureIds.has(`exposure:${e.stateKey}:${e.hazard}`),
        `${e.id} has an exposure row`,
      ).toBe(true);
      // Opened, it shows the counties it reached and the homes it damaged.
      const detail = nationalDisasterDetail(base.api, e.id)!;
      expect(detail.counties.length).toBe(e.counties);
      expect(detail.homesDamaged).toBe(e.damagedHomes);
      // The counties it reached are its own state's.
      for (const county of e.countyCodes)
        expect(
          exposureIds.has(`exposure:${e.stateKey}:${e.hazard}`) &&
            county in
              base.exposures.find(
                (row) => row.id === `exposure:${e.stateKey}:${e.hazard}`,
              )!.counties,
          `${e.id}: ${county} is a county of ${e.stateKey}`,
        ).toBe(true);
    }
    // Every county has been struck within one whole disaster of what its
    // exposure holds: a county that crossed a whole one was reached.
    for (const row of base.exposures)
      for (const [county, [expected, fired]] of Object.entries(row.counties)) {
        expect(expected - fired, `${row.id} ${county}`).toBeLessThan(1);
        expect(expected - fired, `${row.id} ${county}`).toBeGreaterThan(-1);
      }
    const months = new Set(made.map((e) => e.date.slice(0, 7)));
    // The twin differs by the laws, and only by them: its exposures sum moves the way the rule's link says.
    const sum = (rows: typeof base.exposures) =>
      rows.reduce(
        (n, r) =>
          n +
          Object.values(r.counties).reduce((m, [expected]) => m + expected, 0),
        0,
      );
    const direction = twin.open ? 1 : -1;
    expect(Math.sign(sum(twin.exposures) - sum(base.exposures))).toBe(
      direction,
    );
    expect(
      Math.sign(
        hazardFactor(twin.api, "flood") - hazardFactor(base.api, "flood"),
      ),
    ).toBe(direction);
    process.stdout.write(
      `national events from levels: ${base.place.name}, ${base.place.state} (seed ${seed}:events); ${made.length} disasters to 2028-01-20 in ${months.size} months; exposure sum ${sum(base.exposures).toFixed(6)} baseline vs ${sum(twin.exposures).toFixed(6)} with the power-plant rule ${twin.open ? "repealed" : "enacted"}; first ${made[0]!.id}\n`,
    );
  }, 900_000);
});
