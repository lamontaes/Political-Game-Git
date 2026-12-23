/** The jobs engine's front door for writes from the engines around it. */
import type { JobOfferRow, PositionRow } from "./modules/jobs";
import type { CoreAPI, CoreState } from "./types";

/** The module's id, written here (as in jobs-reads.ts) so a door writes the table without loading the engine. */
const JOBS_MODULE_ID = "jobs";

/**
 * Raise every opening in the town posted under `floorHourlyMinor`, the minimum
 * wage now in force, and every offer still unanswered, to it: whoever takes the
 * job is hired at its posted pay. The law raises it, so the owner's own raises
 * (`raisedOn`, `raises`) stay as they were. `exempt` says which jobs the law
 * leaves out.
 */
export function raiseOpeningsToFloor(
  api: CoreAPI,
  floorHourlyMinor: number,
  exempt: (templateJobId: string, organizationId: string) => boolean,
): void {
  const c = api.state as CoreState;
  if (!c.modules.has(JOBS_MODULE_ID)) return;
  const town = c.visiblePlaceIds;
  const positions = api.moduleState(JOBS_MODULE_ID).table("positions");
  const offers = api.moduleState(JOBS_MODULE_ID).table("offers");
  for (const position of positions.query("byStatus", [
    "open",
  ]) as unknown as PositionRow[]) {
    if (position.hourlyMinor >= floorHourlyMinor) continue;
    const { organizationId, templateJobId, offerId } = position;
    const employer = c.organizations.get(organizationId);
    if (!employer || (town.size && !town.has(employer.placeId))) continue;
    if (exempt(templateJobId, organizationId)) continue;
    positions.put({ ...position, hourlyMinor: floorHourlyMinor });
    const offer = offerId
      ? (offers.get(offerId) as JobOfferRow | undefined)
      : undefined;
    if (offer && offer.hourlyMinor < floorHourlyMinor)
      offers.put({ ...offer, hourlyMinor: floorHourlyMinor });
  }
}
