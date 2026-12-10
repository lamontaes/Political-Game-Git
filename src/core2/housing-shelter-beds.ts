/**
 * Shelter beds, a stock each place's own homelessness builds (CTO, Dec 8,
 * 2026: "have the century grow them in response to the town's own simulated
 * evictions and homelessness, so day one has beds"). The past grows day one's
 * beds (`housingPast`), each month's housing review moves them on
 * (`reviewShelterBeds` in housing-homeless.ts), and the eviction path reads
 * them. Kept apart so the past and the eviction path share it with no cycle.
 */
import type { ModuleRow } from "./module-data";
import { stopgap } from "./stopgaps";
import type { CoreAPI, CoreState } from "./types";

const HOUSING = "housing";
const table = (api: CoreAPI) => api.moduleState(HOUSING).table("shelterBeds");

/**
 * The place's shelter beds: the stock its own homelessness built. Day one's
 * come from the past's renters whose rent outran their pay (`housingPast`);
 * each month's review moves them toward the people without a home there
 * (`reviewShelterBeds`). A place with no row has none.
 */
export function shelterBeds(api: CoreAPI, placeId: string): number {
  if (!(api.state as CoreState).modules.has(HOUSING)) return 0;
  const row = table(api).get(placeId) as { beds: number } | undefined;
  // A bed is open while more than half of it stands, so one bed in a quiet
  // town is not lost to the month's first fraction of decline.
  return Math.round(row?.beds ?? 0);
}

/**
 * Beds after `months` of moving toward `need`, the people who need one: a
 * place builds while more need a bed than it has (`housingShelterBuildPerMonth`
 * of the gap closed each month) and lets beds go, more slowly, while it has
 * more than are needed (`housingShelterRetirePerMonth`).
 */
export function bedsAfter(
  api: CoreAPI,
  beds: number,
  need: number,
  months: number,
): number {
  // stopgapId: SG-WORLD-housing-shelter-pace-estimated
  stopgap("SG-WORLD-housing-shelter-pace-estimated");
  const pace = api.parameter(
    need > beds
      ? "housingShelterBuildPerMonth"
      : "housingShelterRetirePerMonth",
  );
  return need + (beds - need) * (1 - pace) ** Math.max(0, months);
}

/** Keeps a place's beds (the fraction too, so a slow month still moves them). */
export function putShelterBeds(
  api: CoreAPI,
  placeId: string,
  beds: number,
): void {
  table(api).put({
    id: placeId,
    beds,
    at: (api.state as CoreState).date,
  } as unknown as ModuleRow);
}
