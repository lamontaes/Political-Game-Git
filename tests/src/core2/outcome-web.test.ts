import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { drawPlace } from "../../../scripts/core2-year/place";
import { advanceCore, createLifeCore } from "../../../src/core2/life";
import { gameStartDate } from "../../../src/core2/game-start";
import {
  OUTCOME_WEB_MODULE,
  OUTCOME_WEB_MODULE_ID,
  outcomeWebFactor,
  placeOutcome,
  type WebMonth,
} from "../../../src/core2/modules/outcome-web";
import {
  WORLD_MODULES,
  withWorldEconomy,
  worldCoreData,
} from "../../../src/core2/modules/world";
import {
  awaitedRateOf,
  COVERAGE_DATA,
  coverageTable,
  linkCoverage,
  linkEffect,
  openingOf,
  scaleOf,
  WEB_LINKS,
  type WebLink,
} from "../../../src/core2/outcome-web-model";
import { layOff } from "../../../src/core2/modules/jobs";
import { coreAPI } from "../../../src/core2/state";
import { generatedOpening } from "../../../src/core2/generated-world";
import type { CoreAPI, CoreState } from "../../../src/core2/types";

const seed = process.env.GOLDEN_PATH_SEED ?? randomBytes(16).toString("hex");
const link = (key: string) => WEB_LINKS.find((row) => row.key === key)!;
const months = (api: CoreAPI, placeId: string) =>
  [
    ...(api
      .moduleState(OUTCOME_WEB_MODULE_ID)
      .table("months")
      .query("byPlace", [placeId]) as unknown as WebMonth[]),
  ].sort((a, b) => a.month.localeCompare(b.month));
const monthOf = (api: CoreAPI, placeId: string, month: string) =>
  months(api, placeId).find((row) => row.month === month)!;
/** The opening year: worlds open on the game start date (late January). */
const Y = gameStartDate().slice(0, 4);

describe("the outcome web's coverage", () => {
  it("lists every researched link as wired or waiting on a named measure, and the list matches the code", () => {
    const { wired, waiting, measuresWanted } = COVERAGE_DATA;
    expect({ wired, waiting, measuresWanted }).toEqual(coverageTable());
    for (const row of WEB_LINKS) {
      const wired = COVERAGE_DATA.wired.includes(row.key);
      const waiting = COVERAGE_DATA.waiting[row.key];
      expect(wired !== !!waiting, row.key).toBe(true);
      if (waiting)
        expect(
          waiting.waitingOn.length > 0 ||
            waiting.needsSize === true ||
            waiting.carriedBy !== undefined,
          row.key,
        ).toBe(true);
    }
    expect(
      COVERAGE_DATA.wired.length + Object.keys(COVERAGE_DATA.waiting).length,
    ).toBe(WEB_LINKS.length);
  });

  it("shapes each link's effect by its kind, without limits", () => {
    const shaped = (shape: WebLink["shape"]) =>
      ({ ...link("unemployment-to-burglary"), shape }) as WebLink;
    expect(linkEffect(shaped({ kind: "linear" }), 0.03, 7, 4)).toBeCloseTo(
      0.09,
    );
    expect(
      linkEffect(shaped({ kind: "elasticity" }), -0.34, 2.2, 2),
    ).toBeCloseTo(-0.034);
    expect(linkEffect(shaped({ kind: "elasticity" }), -0.34, 2, 0)).toBe(0);
    expect(
      linkEffect(
        shaped({
          kind: "threshold",
          at: 22,
          steeperAt: 32,
          steeperExtraSize: 0.01,
        }),
        0.02,
        35,
        0,
      ),
    ).toBeCloseTo(0.02 * 13 + 0.01 * 3);
    // Far past any research range, still no clip: ranges check a finished run.
    expect(linkEffect(shaped({ kind: "linear" }), 0.03, 60, 4)).toBeCloseTo(
      1.68,
    );
  });
});

describe(`unemployment moves burglary, in a generated town (seed ${seed})`, () => {
  const place = drawPlace(seed, "outcome-web-unemployment");
  it(`${place.name}, ${place.state}: layoffs raise unemployment and burglary follows by the researched 3% a point`, () => {
    // The same world twice: one loses twelve workers, the twin loses none.
    // A town opens with its own jobless stock draining toward the flows'
    // steady state (a month later it can be half what it was), so a rise is
    // read against the twin, never against the month before.
    const build = () =>
      createLifeCore(
        withWorldEconomy(
          generatedOpening(place, {
            twoLevel: true,
            settings: { population: 1500 },
          }),
        ),
        {
          data: worldCoreData(),
          modules: [...WORLD_MODULES, OUTCOME_WEB_MODULE],
        },
      );
    const twin = build();
    advanceCore(twin, `${Y}-03-05`);
    const twinApi = coreAPI(twin);
    const core = build();
    advanceCore(core, `${Y}-02-22`);
    const api = coreAPI(core);
    const town = core.people.get(core.playerId!)!.placeId;
    expect(twin.people.get(twin.playerId!)!.placeId, "the twin's town").toBe(
      town,
    );
    const twinAfter = monthOf(twinApi, town, `${Y}-03`);
    // Twelve workers are laid off by their businesses in the last week of February, so the
    // March figure (taken on March 2) reads them still looking: a month on, a
    // town with openings and a big jobless pool has hired them back and then
    // some. Not ones a public supply contract names as its qualified worker.
    const named = JSON.stringify([...core.finance.contracts.values()]);
    let laidOff = 0;
    for (const day of [23, 24, 25, 26, 27, 28]) {
      for (const job of [...core.jobs.values()]
        .filter((row) => !row.endsAt && !named.includes(row.id))
        .sort((a, b) => a.id.localeCompare(b.id))) {
        if (laidOff >= 12) break;
        try {
          // The business's own layoff, so the worker becomes a seeker and
          // files a claim as a laid-off worker does; a job worked today ends
          // at the next day's review.
          if (layOff(api, job.organizationId, [job], 1, {})) laidOff += 1;
        } catch {
          // A job that cannot end today ends another day.
        }
      }
      advanceCore(core, `${Y}-02-${String(day).padStart(2, "0")}`);
    }
    expect(laidOff, "workers laid off").toBe(12);
    advanceCore(core, `${Y}-03-05`);
    const before = monthOf(api, town, `${Y}-02`),
      after = monthOf(api, town, `${Y}-03`);
    const metrics = api
      .moduleState("world-metrics")
      .table("months")
      .get(`metrics:${town}:${Y}-03-02`) as unknown as {
      unemploymentRate: number;
    };
    // The web reads the economy's own record, as a percent.
    expect(after.values["labor.unemployment-pct"]).toBeCloseTo(
      metrics.unemploymentRate * 100,
    );
    const opening = api
      .moduleState(OUTCOME_WEB_MODULE_ID)
      .table("baselines")
      .get(town) as unknown as {
      values: Record<string, number>;
    };
    expect(after.bases["labor.unemployment-pct"]).toBe(
      opening.values["labor.unemployment-pct"],
    );
    expect(before.bases["labor.unemployment-pct"]).toBe(
      after.bases["labor.unemployment-pct"],
    );
    expect(after.engineSources["labor.unemployment-pct"]).toBe(
      `metrics:${town}:${Y}-03-02`,
    );
    // The election consumer reads the same public accessor, including its
    // opening base. Previously it received undefined and treated change as zero.
    const current = placeOutcome(api, town, "labor.unemployment-pct")!;
    expect(current.base).toBe(opening.values["labor.unemployment-pct"]);
    expect(current.value - current.base!).not.toBe(0);
    const u1 = after.values["labor.unemployment-pct"]!;
    const uTwin = twinAfter.values["labor.unemployment-pct"]!;
    // Layoffs raise unemployment over the same month with none.
    expect(u1).toBeGreaterThan(uTwin);
    const size = link("unemployment-to-burglary").size!;
    // Measured from the place's own unemployment when the web opened.
    const baseline = after.bases["labor.unemployment-pct"]!;
    for (const row of [before, after])
      expect(row.effects["unemployment-to-burglary"]).toBeCloseTo(
        size * (row.values["labor.unemployment-pct"]! - baseline),
      );
    // Burglary is its base times its links' factors; only unemployment moved.
    const factor = (row: WebMonth) =>
      Object.entries(row.effects)
        .filter(([key]) => link(key).to === "crime.burglary")
        .reduce((n, [, effect]) => n * (1 + effect), 1);
    expect(after.values["crime.burglary"]).toBeCloseTo(
      after.bases["crime.burglary"]! * factor(after),
    );
    // Burglary follows the researched 3% a point: against the twin month,
    // its ratio is the ratio of the two factors.
    expect(
      after.values["crime.burglary"]! / twinAfter.values["crime.burglary"]!,
    ).toBeCloseTo(
      (1 + size * (u1 - baseline)) / (1 + size * (uTwin - baseline)),
      10,
    );
    expect(outcomeWebFactor(api, town, "crime.burglary")).toBeCloseTo(
      factor(after),
    );
  }, 300_000);
});

describe(`drinking-water violations wait on a count of their own before low birth weight reads them, in a generated town (seed ${seed})`, () => {
  const place = drawPlace(seed, "outcome-web-water");
  it(`${place.name}, ${place.state}: low birth weight is its base times its links, and the violations link waits on a count`, () => {
    const core = createLifeCore(
      withWorldEconomy(
        generatedOpening(place, {
          twoLevel: true,
          settings: { population: 1500 },
        }),
      ),
      {
        data: worldCoreData(),
        modules: [...WORLD_MODULES, OUTCOME_WEB_MODULE],
      },
    );
    advanceCore(core, `${Y}-02-05`);
    const api = coreAPI(core);
    const town = core.people.get(core.playerId!)!.placeId;
    advanceCore(core, `${Number(Y) + 1}-02-05`);
    const key = "water-violations-to-infant-health";
    const size = link(key).size!;
    expect(size).toBeGreaterThan(0);
    // No engine counts violations: the outcome opens as an index of 100 at
    // the place's own opening, which cannot stand for a count of violations
    // per system, so the sized link waits on the count (owner, Dec 7: no
    // published level is a value the world plays).
    expect(linkCoverage(link(key)).waitingOn).toContain(
      "level:env.drinking-water-violations",
    );
    const rows = months(api, town);
    expect(rows.length).toBeGreaterThan(6);
    for (const row of rows) {
      expect(row.effects[key], row.id).toBeUndefined();
      // Low birth weight is its base times its links' factors.
      const factor = Object.entries(row.effects)
        .filter(([other]) => link(other).to === "health.low-birthweight")
        .reduce((n, [, effect]) => n * (1 + effect), 1);
      expect(row.values["health.low-birthweight"]).toBeCloseTo(
        row.bases["health.low-birthweight"]! * factor,
      );
    }
    // Once a count exists, one more violation per system raises low birth
    // weight by the sized 6%.
    expect(linkEffect(link(key), size, 3.6 + 1, 3.6)).toBeCloseTo(size);
  }, 600_000);
});

describe(`a law ripples through the web and lands on people (seed ${seed})`, () => {
  const place = drawPlace(seed, "outcome-web-law");
  it(`${place.name}, ${place.state}: a behavioral health crisis response law cuts violent crime after its lag and the effect ends the day the law does`, () => {
    const core = createLifeCore(
      generatedOpening(place, {
        twoLevel: true,
        settings: { population: 1500 },
      }),
      { modules: [OUTCOME_WEB_MODULE] },
    );
    const api = coreAPI(core);
    const town = core.people.get(core.playerId!)!.placeId;
    // The grocery exemption's food-insecurity link was the example here until
    // the price review and the household's purchases carried it (links.json
    // carriedBy); any lagged law link the web runs shows the same rule.
    const exempt = link("crisis-response-to-crime");
    const series = exempt.from.slice("law:".length);
    const lawEvent = (date: string, value: string) => {
      advanceCore(core, date);
      // The event exactly as OPUS-GOV's laws module announces a law's phase.
      api.emit({
        id: `law-took-effect:test:${date}`,
        date,
        kind: "law-took-effect",
        personIds: [],
        placeId: town,
        source: { tag: "SOURCED", asOf: date, citation: "Test enactment." },
        publicRecord: true,
        facts: {
          lawId: `law:test:${date}`,
          series,
          level: "state",
          jurisdiction: `state:${place.state}`,
          tier: "standard",
          value,
          unit: "",
        },
      });
    };
    lawEvent(`${Y}-02-10`, "1");
    // Lag 6: the law reads as of six months back, so September 3 is the first month it acts.
    advanceCore(core, `${Y}-10-05`);
    const at = (month: string) => monthOf(api, town, month);
    const crimeBase = at(`${Y}-01`).bases["crime.violent"]!;
    expect(exempt.lagMonths).toBe(6);
    expect(at(`${Y}-08`).values["crime.violent"]).toBeCloseTo(crimeBase);
    expect(at(`${Y}-09`).values["crime.violent"]).toBeCloseTo(
      crimeBase * (1 + exempt.size!),
    );

    // Repeal: the lagged effect ends the day the law does, not a lag later.
    lawEvent(`${Y}-10-10`, "0");
    expect(monthOf(api, town, `${Y}-10`).values["crime.violent"]).toBeCloseTo(
      crimeBase,
    );
    advanceCore(core, `${Y}-11-05`);
    expect(monthOf(api, town, `${Y}-11`).values["crime.violent"]).toBeCloseTo(
      crimeBase,
    );
    expect((core as CoreState).modules.has(OUTCOME_WEB_MODULE_ID)).toBe(true);
  }, 300_000);
});

// The outcomes the web did not produce are kept now (pool item
// core-outcome-produced): each opens at the level the world makes it (an
// index of 100 at the place's own opening where no engine keeps it, the rate
// an engine still starts from for the few that await one) and its month
// record is that base moved by the links that run on it.
const ADDED_OUTCOMES = [
  "crime.property",
  "health.youth-firearm-deaths",
  "health.youth-firearm-suicide",
  "labor.low-wage-jobs",
  "school.hispanic-enrollment",
  "housing.rent",
  "labor.wages",
  "labor.undocumented-employment",
  "labor.us-born-employment",
  "voting.youth-turnout",
  "health.mortality-55-64",
  "justice.pretrial-detained",
  "housing.eviction",
  "justice.federal-incarcerated-per-100k",
] as const;

describe(`the outcomes the web now produces, in a generated town (seed ${seed})`, () => {
  const place = drawPlace(seed, "outcome-web-produced");
  it(`${place.name}, ${place.state}: each added outcome opens at the world's own level and is its base moved by its links`, () => {
    const core = createLifeCore(
      withWorldEconomy(
        generatedOpening(place, {
          twoLevel: true,
          settings: { population: 1500 },
        }),
      ),
      {
        data: worldCoreData(),
        modules: [...WORLD_MODULES, OUTCOME_WEB_MODULE],
      },
    );
    advanceCore(core, `${Y}-03-05`);
    const api = coreAPI(core);
    const town = core.people.get(core.playerId!)!.placeId;
    const row = monthOf(api, town, `${Y}-03`);
    const stateKey = place.stateJurisdictionKey ?? "";
    for (const outcome of ADDED_OUTCOMES) {
      const base = { value: row.bases[outcome]! };
      expect(Number.isFinite(base.value), outcome).toBe(true);
      if (openingOf(outcome) === "index") expect(base.value, outcome).toBe(100);
      if (openingOf(outcome) === "awaited")
        expect(base.value, outcome).toBe(
          awaitedRateOf(outcome, stateKey).value,
        );
      const effects = Object.entries(row.effects)
        .filter(([key]) => link(key).to === outcome)
        .map(([, effect]) => effect);
      const expected =
        scaleOf(outcome) === "level"
          ? base.value + effects.reduce((n, effect) => n + effect, 0)
          : base.value * effects.reduce((n, effect) => n * (1 + effect), 1);
      expect(row.values[outcome], outcome).toBeCloseTo(expected, 8);
      // Another engine reads it by the public accessor.
      expect(placeOutcome(api, town, outcome)?.value, outcome).toBe(
        row.values[outcome],
      );
    }
  }, 300_000);
});

// The same outcomes move when their cause does: each state law the added
// outcomes wait on is enacted on one day, and after its lag the link's effect
// is its researched size and the outcome is its base moved by it.
const ADDED_LAW_LINKS = [
  // same-day-registration-to-youth-turnout is carried by the law reach's
  // same-day registration relief, which the voting engine takes off each
  // voter's turnout cost (links.json carriedBy), so the web no longer runs it.
  "medicaid-expansion-to-mortality",
  // end-cash-bail-to-pretrial-detention is carried by the justice engine's
  // pretrial decision (links.json carriedBy), so the web no longer runs it.
  "right-to-counsel-to-evictions",
  "child-access-law-to-youth-gun-deaths",
  "min-age-to-youth-gun-suicide",
] as const;

describe(`the outcomes the web now produces move with their laws, in a generated town (seed ${seed})`, () => {
  const place = drawPlace(seed, "outcome-web-produced-laws");
  it(`${place.name}, ${place.state}: after its lag, each law moves its outcome by the researched size`, () => {
    const core = createLifeCore(
      withWorldEconomy(
        generatedOpening(place, {
          twoLevel: true,
          settings: { population: 1500 },
        }),
      ),
      {
        data: worldCoreData(),
        modules: [...WORLD_MODULES, OUTCOME_WEB_MODULE],
      },
    );
    const api = coreAPI(core);
    const town = core.people.get(core.playerId!)!.placeId;
    advanceCore(core, `${Y}-02-09`);
    for (const key of ADDED_LAW_LINKS) {
      const series = link(key).from.replace(/^law:/, "");
      api.emit({
        id: `law-took-effect:test:${key}`,
        date: core.date,
        kind: "law-took-effect",
        personIds: [],
        placeId: town,
        source: {
          tag: "SOURCED",
          asOf: core.date,
          citation: "Test enactment.",
        },
        publicRecord: true,
        facts: {
          lawId: `law:test:${key}`,
          series,
          level: "state",
          jurisdiction: `state:${place.state}`,
          tier: "standard",
          value: "1",
          unit: "",
        },
      });
    }
    const lagged = Math.max(
      ...ADDED_LAW_LINKS.map(
        (key) => link(key).lagMonths + (link(key).phaseInMonths ?? 0),
      ),
    );
    // Law enacted in February of Y; read two months after lag and phase-in end.
    const monthIndex = 1 + lagged + 2;
    const reads = `${String(Number(Y) + Math.floor(monthIndex / 12))}-${String((monthIndex % 12) + 1).padStart(2, "0")}`;
    advanceCore(core, `${reads}-05`);
    const row = monthOf(api, town, reads);
    for (const key of ADDED_LAW_LINKS) {
      const one = link(key);
      expect(row.effects[key], key).toBeCloseTo(one.size!, 8);
      const base = row.bases[one.to]!;
      const effects = Object.entries(row.effects)
        .filter(([other]) => link(other).to === one.to)
        .map(([, effect]) => effect);
      expect(row.values[one.to], key).toBeCloseTo(
        scaleOf(one.to) === "level"
          ? base + effects.reduce((n, e) => n + e, 0)
          : base * effects.reduce((n, e) => n * (1 + e), 1),
        6,
      );
      // It moved: the outcome is not its base.
      expect(row.values[one.to], key).not.toBe(base);
    }
  }, 900_000);
});
