import { inaugural } from "../inaugural-record";
import type { ReaderGroup, PageMoment } from "../page-world";
import { geography, inauguration, stateName } from "../home-record";
import { townSeats } from "../../../core2/offices-reads";
import { pastElections } from "../../../core2/modules/offices";
import { coreAPI } from "../../../core2/state";
function party(m: PageMoment) {
  if (!geography(m)) return;
  const api = coreAPI(m.core);
  const parties = townSeats(api).flatMap((s) =>
    pastElections(api, s.seat.id)
      .filter((r) => r.date < m.at.date)
      .map((r) => r.party),
  );
  if (!parties.length || parties.some((p) => !p)) return;
  return new Set(parties).size === 1 ? parties[0] : false;
}
export const town: ReaderGroup = {
  facts: {
    "town.has-paper": (moment) => inaugural(moment).facts["town.has-paper"],
    "town.one-party": (m) => {
      const p = party(m);
      if (p != null) return p !== false;
    },
    "town.one-party-is-presidents": (m) => {
      const p = party(m);
      if (p === false) return false;
      const president = inauguration(m)?.official.party;
      if (p && president) return p === president;
    },
  },
  fills: {
    "town.name": (moment) => inaugural(moment).fills["town.name"],
    "town.state-name": stateName,
  },
};
