/**
 * A government that keeps no treasury at its own scale in this world (the
 * federal government, another state's) as an outside party: it pays its own
 * officials and receives what escheats to it, recorded as an outside flow on
 * the journal. Stopgap
 * SG-CORE-outside-governments covers it until every government that
 * acts here keeps a treasury.
 */
import { governmentUnitDisplayName } from "./gov-rules/government-unit-names";
import { corePlaceByKey, corePlaceStateIdentities } from "./place-lookup";
import { governmentUnit } from "./reference/government-units";
import type { CoreAPI, Source } from "./types";

/**
 * A government's name from its key, as people write it: a state's or
 * territory's ("Ohio"), a recorded unit's ("Washington County"), a county's or
 * a town's. The nation's is its key ("US").
 */
function governmentName(governmentKey: string): string {
  if (governmentKey === "US") return governmentKey;
  const state = corePlaceStateIdentities().find(
    (row) => row.jurisdictionKey === governmentKey,
  );
  if (state) return state.name;
  const unit = governmentUnit(governmentKey);
  if (unit) return governmentUnitDisplayName(unit);
  const place = corePlaceByKey(governmentKey.replace(/^place:/, ""));
  if (!place) throw new Error(`No government ${governmentKey}.`);
  return place.formalName ?? place.displayName.split(",")[0]!;
}

export function outsideGovernment(api: CoreAPI, governmentKey: string): string {
  const id = `organization:outside-government:${governmentKey}`;
  if (!api.state.organizations.has(id)) {
    // stopgapId: SG-CORE-outside-governments
    api.stopgap("SG-CORE-outside-governments");
    const source: Source = {
      tag: "ESTIMATED",
      asOf: api.state.date,
      citation: `The ${governmentKey} government, whose treasury this world does not keep.`,
      estimatedFrom: "SG-CORE-outside-governments",
    };
    api.addOrganization({
      id,
      placeId: governmentKey,
      name: governmentName(governmentKey),
      kind: "government-outside",
      liquidMinor: 0,
      outsideFlow: source,
      source,
    });
  }
  return id;
}
