/**
 * M1-03 golden-path check, state and metro economies, in a played world. Uses
 * GOLDEN_PATH_SEED and GOLDEN_PATH_PLACE_KEY from the runner. The drawn place
 * is built as the player gets it (`buildBenchWorld`, every module installed)
 * and plays one game year from its opening month. Passes when:
 * (1) two states drawn from the seed change in jobs and in pay between the
 *     opening December and the next December, differently from each other
 *     (at the published precision). UNCHECKED (owner, Nov 8: real ranges are
 *     not targets): the 5th to 95th percentile of the real December-over-
 *     December state changes (BLS CES state series, in
 *     data/research/regional/series/stats.json) is printed beside the
 *     changes and the count of states outside it, and never tested, because
 *     the regional cycle has no recorded cause to test a value against yet
 *     (Money);
 * (2) the town sits in a region of its own state, and the prices and pay it
 *     was given (the finance conditions every engine reads) are the
 *     nation's moved by that region's own price level and pay since the
 *     opening;
 * (3) every state's and metro's opening figures in the played world are the
 *     ones its own rule makes from the world's own national opening month
 *     (regional-model.ts, openingRegionMonths; no published series is read).
 * Exits nonzero naming each failed clause.
 */
import { createHash } from "node:crypto";
import regionsData from "../../../src/core2/data/regional/regions.json" with { type: "json" };
import stats from "../../../data/research/regional/series/stats.json" with { type: "json" };
import {
  openingRegionMonths,
  stateFigures,
  REGIONS,
  type RegionMonth,
} from "../../../src/core2/regional-model";
import { type MacroMonth } from "../../../src/core2/macro-model";
import { advanceCore } from "../../../src/core2/life";
import { buildPlayedWorld, nextDay, playYear } from "./m1-played-year";

const world = buildPlayedWorld();
const { api, core } = world;
const failures: string[] = [];
// The nation and the regions open on the first day played; read them from then.
advanceCore(core, nextDay(world.start));
const regional = api.moduleState("regional");
const macro = api.moduleState("macro");
const monthsTable = regional.table("months");
const regionMonths = (month: string) =>
  monthsTable.query("byMonth", [month]) as unknown as RegionMonth[];
const macroState = macro.table("state").get("macro:state") as unknown as {
  openingMonth: string;
  placeIds: string[];
};
const opening = macroState.openingMonth;
const regionIds = new Set(
  REGIONS.filter((row) => row.kind !== "territory").map((row) => row.stateFips),
);
const fipsList = [...regionIds].sort();

const openingRows = regionMonths(opening).map((row) => ({ ...row }));
playYear(world);
const state = macro.table("state").get("macro:state") as unknown as {
  latestMonth: string;
};

// (1) Two drawn states over a year, December over December.
if (!opening.endsWith("-12"))
  failures.push(
    `opening month ${opening} is not a December: the year's change is not comparable with the real December-over-December spread`,
  );
const nextDecember = `${Number(opening.slice(0, 4)) + 1}${opening.slice(4)}`;
const closingRows = regionMonths(nextDecember);
if (!closingRows.length)
  failures.push(
    `no regional month ${nextDecember} after the year (latest ${state.latestMonth})`,
  );
// The states in the order the seed ranks them; the first two are the draw.
const rank = (fips: string) =>
  createHash("sha256").update(`M1-03:${world.seed}:${fips}`).digest("hex");
const [first, second] = [...fipsList].sort((a, b) =>
  rank(a).localeCompare(rank(b)),
) as [string, string];
const change = (fips: string) => {
  const a = stateFigures(openingRows, fips),
    b = stateFigures(closingRows, fips);
  return {
    jobsPct: (b.jobsThousands / a.jobsThousands - 1) * 100,
    payPct: (b.hourlyEarnings / a.hourlyEarnings - 1) * 100,
  };
};
const drawn = [first, second].map((fips) => ({
  fips,
  usps: REGIONS.find((row) => row.stateFips === fips)!.stateUsps,
  ...change(fips),
}));
const jobBand = stats.stateOneYearJobGrowthPct,
  payBand = stats.stateOneYearPayGrowthPct;
// The real spread is printed beside the drawn states' changes below and how
// many states sat outside it, never tested against (owner, Nov 8: real ranges
// are not targets). Each state's change is its own region's national-growth
// times its sector mix, so the cause a value could be tested against is the
// regional model's, which has none recorded yet (Money).
// BLS publishes one-year percent changes to one decimal: states that read the same there have not diverged.
const published = (value: number) => Math.round(value * 10) / 10;
if (published(drawn[0]!.jobsPct) === published(drawn[1]!.jobsPct))
  failures.push(
    `the two drawn states read the same in jobs at the published precision (${drawn[0]!.usps} ${drawn[0]!.jobsPct.toFixed(4)}%, ${drawn[1]!.usps} ${drawn[1]!.jobsPct.toFixed(4)}%)`,
  );
if (published(drawn[0]!.payPct) === published(drawn[1]!.payPct))
  failures.push(
    `the two drawn states read the same in pay at the published precision (${drawn[0]!.usps} ${drawn[0]!.payPct.toFixed(4)}%, ${drawn[1]!.usps} ${drawn[1]!.payPct.toFixed(4)}%)`,
  );
// For the record: how many of all states sat outside the spread (not a clause).
const allChanges = fipsList.map((fips) => change(fips));
const outside = allChanges.filter(
  (row) =>
    row.jobsPct <= jobBand.p05 ||
    row.jobsPct >= jobBand.p95 ||
    row.payPct <= payBand.p05 ||
    row.payPct >= payBand.p95,
).length;

// (2) The town follows its region.
const placesTable = regional.table("places");
const townRegion = placesTable.get(world.placeId) as unknown as
  { regionId: string } | undefined;
const townRegionRow = townRegion
  ? REGIONS.find((row) => row.id === townRegion.regionId)
  : undefined;
if (!townRegionRow) failures.push(`the town ${world.placeId} has no region`);
else if (`US-${townRegionRow.stateUsps}` !== world.stateKey)
  failures.push(
    `the town's region ${townRegionRow.id} is in ${townRegionRow.stateUsps}, not the town's state ${world.stateKey}`,
  );
const nationMonth = (month: string) =>
  macro.table("months").get(`macro-month:${month}`) as unknown as MacroMonth;
const nationOpening = nationMonth(opening),
  nationNow = nationMonth(state.latestMonth);
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.abs(b);
const followed: string[] = [];
for (const row of placesTable.rows() as unknown as {
  id: string;
  regionId: string;
}[]) {
  const was = monthsTable.get(`${row.regionId}:${opening}`) as unknown as
    RegionMonth | undefined;
  const now = monthsTable.get(
    `${row.regionId}:${state.latestMonth}`,
  ) as unknown as RegionMonth | undefined;
  const condition = (core.finance.conditionsByPlace.get(row.id) ?? [])
    .filter((entry) => entry.at <= core.date)
    .at(-1);
  if (!was || !now || !condition) {
    failures.push(
      `${row.id}: region months or a published condition are missing`,
    );
    continue;
  }
  const wantPrice =
    (nationNow.priceIndex / nationOpening.priceIndex) *
    (now.priceLevelPct / was.priceLevelPct);
  const wantPay = now.hourlyEarnings / was.hourlyEarnings;
  if (!near(condition.generalPriceFactor, wantPrice))
    failures.push(
      `${row.id}: prices ${condition.generalPriceFactor} are not the nation's times region ${row.regionId}'s price level (${wantPrice})`,
    );
  if (!near(condition.wagePriceFactor, wantPay))
    failures.push(
      `${row.id}: pay ${condition.wagePriceFactor} is not region ${row.regionId}'s own pay since the opening (${wantPay})`,
    );
  followed.push(
    `${row.id} ${row.regionId} ${condition.id}: prices x${condition.generalPriceFactor.toFixed(4)} (nation x${(nationNow.priceIndex / nationOpening.priceIndex).toFixed(4)}), pay x${condition.wagePriceFactor.toFixed(4)} (nation x${(nationNow.hourlyEarnings / nationOpening.hourlyEarnings).toFixed(4)})`,
  );
}
if (!followed.length) failures.push("no place has a region");

// (3) Opening figures against the world's own rule: every region's opening
// month is the one openingRegionMonths makes from the world's own national
// opening month (its century from 1925) and the region's makeup.
const expected = new Map(
  openingRegionMonths(nationOpening, core.startedAt, core.seed, (key) =>
    api.parameter(key),
  ).map((row) => [row.regionId, row]),
);
let statesChecked = 0,
  metrosChecked = 0;
for (const fips of fipsList) {
  const rows = openingRows.filter((row) => row.stateFips === fips);
  if (rows.length) statesChecked += 1;
  for (const row of rows) {
    const want = expected.get(row.regionId);
    if (!want) {
      failures.push(`${row.regionId}: no opening month from the world's rule`);
      continue;
    }
    if (REGIONS.find((r) => r.id === row.regionId)?.kind === "metro")
      metrosChecked += 1;
    for (const key of [
      "unemploymentPct",
      "jobsThousands",
      "hourlyEarnings",
      "priceLevelPct",
    ] as const)
      if (!near(row[key], want[key]))
        failures.push(
          `${row.regionId}: opening ${key} ${row[key]}, the world's rule gives ${want[key]}`,
        );
  }
}
if (!statesChecked) failures.push("no state opening figure was checked");

console.log(
  JSON.stringify({
    place: world.placeName,
    placeId: world.placeId,
    seed: world.seed,
    start: world.start,
    openingMonth: opening,
    comparedTo: nextDecember,
    drawnStates: drawn.map(
      (row) =>
        `${row.usps} jobs ${row.jobsPct.toFixed(2)}% pay ${row.payPct.toFixed(2)}%`,
    ),
    realSpread: {
      jobsPct: [jobBand.p05, jobBand.p95],
      payPct: [payBand.p05, payBand.p95],
      source: "data/research/regional/series/stats.json (BLS CES state series)",
    },
    statesOutsideTheSpread: `${outside} of ${fipsList.length}`,
    townRegion: townRegionRow?.id,
    townConditions: followed,
    openingFigures: {
      source: regionsData.source.citation,
      statesChecked,
      metrosChecked,
    },
  }),
);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
