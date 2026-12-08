/**
 * Police staffing in a played world: a bench world with every module, at a
 * place drawn from all 56 by the seed, run a year. Each month, after the
 * patrol engine's row on the 5th, prints the town's police staff (heads),
 * the staff its lines in force pay for (the line's wage money for the town
 * over the staff's pay per head), the openings the departments hold, the
 * patrol hours, and the public-safety month's arrests and hours per report,
 * then the year's run time. Development tooling (the proof of
 * src/core2/modules/police-patrol.ts's hiring toward the line).
 *
 *   node --max-old-space-size=8192 --import tsx scripts/core2-year/police-staffing.ts [seed] [months] [place key]
 *
 * The place is drawn from all 56 by the seed unless a key names one (a timing
 * check on a large place).
 */
import { randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { buildBenchWorld } from "../../src/bench/world";
import { setBookkeeping } from "../../src/core2/bookkeeping";
import { gameStartDate } from "../../src/core2/game-start";
import { makeIsoDate } from "../../src/core2/kernel/dates";
import { advanceCore } from "../../src/core2/life";
import { openingsAt } from "../../src/core2/modules/jobs";
import { lawChain } from "../../src/core2/modules/laws";
import { patrolMonth } from "../../src/core2/modules/police-patrol";
import { PUBLIC_SAFETY_MODULE_ID } from "../../src/core2/public-safety";
import { coreAPI } from "../../src/core2/state";
import { drawPlace } from "./place";

const seed = process.argv[2] ?? randomBytes(8).toString("hex");
const months = Number(process.argv[3] ?? 12);
setBookkeeping(false);
const drawn = drawPlace(seed, "police-staffing");
const place = process.argv[4]
  ? {
      ...drawn,
      key: process.argv[4],
      name: `the place keyed ${process.argv[4]}`,
      state: "as named",
    }
  : drawn;
const began = performance.now();
const { core } = buildBenchWorld(place.seed, gameStartDate(), {
  twoLevel: true,
  placeKey: place.key,
});
const api = coreAPI(core);
const town = lawChain(api).townPlaceId;
console.log(
  `${place.name}, ${place.state} (key ${place.key}, seed ${seed}; town ${town}): built in ${((performance.now() - began) / 1000).toFixed(1)} s`,
);
const nextMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};
const departments = [...core.organizations.values()].filter(
  (o) => o.placeId === town && o.classification === "service:police",
);
let month = core.date.slice(0, 7);
const ran = performance.now();
for (let i = 0; i < months; i += 1) {
  month = nextMonth(month);
  const step = performance.now();
  advanceCore(core, makeIsoDate(`${month}-06`));
  const patrol = patrolMonth(api, town, month);
  const open = departments.reduce(
    (n, o) => n + openingsAt(api, o.id).length,
    0,
  );
  const safety = api
    .moduleState(PUBLIC_SAFETY_MODULE_ID)
    .table("months")
    .get(`safety:${month}`) as
    | { arrests?: number; hoursPerReport?: number; officersPer1000?: number }
    | undefined;
  const perHead =
    patrol && patrol.staff > 0 ? patrol.staffPayMinor / patrol.staff : 0;
  const payable =
    patrol?.lineWagesMinor != null && perHead > 0
      ? patrol.lineWagesMinor / perHead
      : NaN;
  console.log(
    [
      `${month} (${patrol?.id ?? "no patrol row"})`,
      `staff ${patrol?.staff.toFixed(0) ?? "-"}`,
      `payable ${payable.toFixed(0)}`,
      `open ${open}`,
      `hours ${patrol?.hours.toFixed(0) ?? "-"}`,
      `officers/1000 ${safety?.officersPer1000?.toFixed(2) ?? "-"}`,
      `arrests ${safety?.arrests?.toFixed(1) ?? "-"}`,
      `hours/report ${safety?.hoursPerReport?.toFixed(2) ?? "-"}`,
      `${((performance.now() - step) / 1000).toFixed(1)} s`,
    ].join(" | "),
  );
}
console.log(
  `${months} months ran in ${((performance.now() - ran) / 1000).toFixed(1)} s`,
);
