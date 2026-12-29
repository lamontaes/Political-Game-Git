import type { EntityId } from "../../../core2/kernel/brands";
import type { PageMoment, ReaderGroup } from "../page-world";
import { geography } from "../home-record";
import { coreAPI } from "../../../core2/state";
import {
  nationalEvents,
  NATIONAL_EVENTS_MODULE_ID,
} from "../../../core2/modules/national-events";
import { corePlaceByJurisdictionId } from "../../../core2/place-lookup";
function storms(m: PageMoment) {
  const { core, playerId, at } = m;
  const county = core.people.get(playerId)?.countyId;
  const code =
    county && corePlaceByJurisdictionId(county as EntityId)?.sourceGeoid;
  if (!code || !geography(m) || !core.modules.has(NATIONAL_EVENTS_MODULE_ID))
    return;
  return nationalEvents(coreAPI(core))
    .filter(
      (r) =>
        r.date <= at.date &&
        r.date.slice(0, 4) === at.date.slice(0, 4) &&
        r.hazard === "storm" &&
        r.countyCodes.includes(code),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}
export const storm: ReaderGroup = {
  facts: {
    "storm.hit-here": (m) => {
      const rows = storms(m);
      if (rows) return rows.length > 0;
    },
  },
  fills: {
    "storm.month": (m) => {
      const r = storms(m)?.[0];
      if (r)
        return new Date(r.date + "T12:00Z").toLocaleString("en-US", {
          month: "long",
          timeZone: "UTC",
        });
    },
  },
};
